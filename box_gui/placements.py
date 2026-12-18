"""Where icons sit: every app on the desktop and in the dock, with the user's own changes on top."""

from __future__ import annotations

import json
from collections.abc import Callable


def ref_key(region: str, ref: dict) -> str:
    """An icon's identity: where it is and what it opens."""
    return f"{region}|{json.dumps(ref, sort_keys=True)}"


def default_placements(box_apps: list[str], site_apps: list[str]) -> list[dict]:
    """Box apps lead the dock and follow the site's apps on the desktop. Their dock order is negative
    so that installing another one does not renumber the site's apps."""
    dock = [(app, {"order": index - len(box_apps)}) for index, app in enumerate(box_apps)]
    dock += [(app, {"order": index}) for index, app in enumerate(site_apps)]
    desktop = [(app, {"column": 0, "row": row}) for row, app in enumerate([*site_apps, *box_apps])]
    return [
        {"region": region, "ref": {"app": app}, "position": position, "inherited": True}
        for region, pins in (("dock", dock), ("desktop", desktop))
        for app, position in pins
    ]


def arrange(defaults: list[dict], changes: dict[str, dict], can_see: Callable[[dict], bool]) -> list[dict]:
    """The defaults with the user's moves and renames, without what they removed, plus their own
    pins. An icon of an app or doctype that is gone stays saved but is not shown."""
    pins = {ref_key(pin["region"], pin["ref"]): pin for pin in defaults}
    for key, change in changes.items():
        if change.get("hidden"):
            pins.pop(key, None)
            continue
        own = {"region": change["region"], "ref": change["ref"], "position": None}
        edits = {name: change[name] for name in ("position", "label") if change.get(name)}
        pins[key] = {**pins.get(key, own), **edits}
    return [pin for pin in pins.values() if can_see(pin["ref"])]
