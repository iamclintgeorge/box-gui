"""The desktop's boot data: the default site's (from Frappe OS on that site) with Box GUI's own apps
added, or Box GUI's own apps alone when no default site is set yet.

Box GUI's apps are written in the desktop's own vocabulary, so the original desktop needs no special
case for them: an `app` identity, a `framed` applet over the app's URL, a default surface that opens
that applet, and dock and desktop pins.
"""

from __future__ import annotations


def with_box_apps(boot: dict, apps: list[dict], changes: dict[str, dict] | None = None) -> dict:
    """The site's boot data with Box GUI's apps added, arranged by the user's own `changes`."""
    registry = boot.get("registry") or {"schemaVersion": 1, "contributions": []}
    contributions = [
        row for index, app in enumerate(apps) for row in contributions_for(app, index - len(apps))
    ]
    placements = boot.get("placements") or []
    return {
        **boot,
        "registry": {**registry, "contributions": contributions + list(registry.get("contributions") or [])},
        "placements": arranged(pins_for(apps, placements), changes or {}) + placements,
    }


def box_only_boot(apps: list[dict], changes: dict[str, dict] | None = None) -> dict:
    """The desktop with Box GUI's apps alone: before a default site is chosen, or while it is down."""
    return with_box_apps(
        {
            "user": "Administrator",
            "user_fullname": "Administrator",
            "csrf_token": "",
            "roles": [],
            "registry": {"schemaVersion": 1, "contributions": []},
            "permissions": {},
            "placements": [],
            "recents": [],
            "workspaces": {},
            "wallpapers": [],
            "wallpaper": None,
        },
        apps,
        changes,
    )


def contributions_for(app: dict, order: int) -> list[dict]:
    applet_id = f"{app['id']}-window"
    identity = {"id": app["id"], "name": app["title"]}
    if app.get("logo"):
        identity["logo"] = app["logo"]
    envelope = {"sourceApp": app["id"]}
    return [
        {**envelope, "type": "app", "target": "", "name": app["id"], "payload": identity, "order": order},
        {
            **envelope,
            "type": "default-surface",
            "target": app["id"],
            "name": "default",
            "payload": {"applet": applet_id},
            "order": 0,
        },
        {
            **envelope,
            "type": "applet",
            "target": "",
            "name": applet_id,
            "payload": {
                "appletId": applet_id,
                "appId": app["id"],
                "label": app["title"],
                "kind": "framed",
                "nav": False,
                "route": app["url"],
            },
            "order": 0,
        },
    ]


def pins_for(apps: list[dict], placements: list[dict]) -> list[dict]:
    """Dock pins ahead of the site's apps, desktop icons below the site's first column."""
    taken_rows = [
        p["position"].get("row", 0)
        for p in placements
        if p.get("region") == "desktop" and (p.get("position") or {}).get("column", 0) == 0
    ]
    first_row = max(taken_rows, default=-1) + 1
    dock = [
        {
            "region": "dock",
            "ref": {"app": app["id"]},
            "position": {"order": index - len(apps)},
            "inherited": True,
        }
        for index, app in enumerate(apps)
    ]
    desktop = [
        {
            "region": "desktop",
            "ref": {"app": app["id"]},
            "position": {"column": 0, "row": first_row + index},
            "inherited": True,
        }
        for index, app in enumerate(apps)
    ]
    return dock + desktop


def arranged(pins: list[dict], changes: dict[str, dict]) -> list[dict]:
    """The pins with the user's moves and renames applied, and the ones they removed left out."""
    kept = []
    for pin in pins:
        change = changes.get(f"{pin['region']}:{pin['ref']['app']}", {})
        if not change.get("hidden"):
            kept.append({**pin, **{key: change[key] for key in ("position", "label") if change.get(key)}})
    return kept
