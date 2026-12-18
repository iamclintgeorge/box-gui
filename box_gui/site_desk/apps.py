"""The apps Desk's app switcher shows, with Desk's title, logo and route."""

from __future__ import annotations

import re

# Earlier versions of Box GUI needed this app on the site. It is never an app of its own.
HIDDEN_APPS = {"frappe_os"}

# Desk serves its own pages under /app and /desk. Any other route is the app's own frontend
# (Gameplan's /g), which the desktop shows in a framed window.
DESK_ROUTE = re.compile(r"^/(app|desk)(/|$)")


def desk_apps(boot: dict) -> list[dict]:
    return [
        app
        for app in boot.get("app_data") or []
        if app.get("on_apps_screen") and app.get("app_name") not in HIDDEN_APPS
    ]


def dock_sidebars(app: dict) -> list[tuple[str, str]]:
    """The sidebars on an app's Desk dock, in Desk's order, as (name, title)."""
    return [
        (entry["link_to"], entry.get("title") or entry["link_to"])
        for entry in app.get("dock") or []
        if entry.get("link_type") == "Sidebar" and entry.get("link_to")
    ]


def has_own_frontend(app: dict) -> bool:
    route = app.get("app_route")
    return bool(route) and not DESK_ROUTE.match(route)


def app_contributions(app: dict, order: int) -> list[dict]:
    """An app's identity and, when it has its own frontend, the framed window it opens."""
    name, title = app["app_name"], app.get("app_title") or app["app_name"].title()
    identity = {"id": name, "name": title}
    logo = app.get("app_logo_url")
    if isinstance(logo, list):  # the hook's raw value
        logo = logo[-1] if logo else None
    if logo:
        identity["logo"] = logo
    rows = [_row(name, "app", "", name, identity, order)]
    if has_own_frontend(app):
        rows += framed_window(name, title, app["app_route"])
    return rows


def framed_window(app: str, title: str, url: str) -> list[dict]:
    applet = f"{app}-web"
    window = {
        "appletId": applet,
        "appId": app,
        "label": title,
        "kind": "framed",
        "nav": False,
        "route": url,
    }
    return [
        _row(app, "default-surface", app, "default", {"applet": applet}, 0),
        _row(app, "applet", "", applet, window, 0),
    ]


def _row(app: str, kind: str, target: str, name: str, payload: dict, order: int) -> dict:
    """One registry entry, in the desktop's own vocabulary."""
    return {
        "type": kind,
        "target": target,
        "name": name,
        "sourceApp": app,
        "payload": payload,
        "order": order,
    }
