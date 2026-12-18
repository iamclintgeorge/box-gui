"""The data the desktop starts from: the default site's Desk, Box GUI's own apps, and the user's icons,
recents and wallpaper."""

from __future__ import annotations

import hashlib
import json

from box_gui.app_icons import with_icons
from box_gui.desk_cache import Desk
from box_gui.placements import arrange, default_placements
from box_gui.site_desk.apps import app_contributions, framed_window
from box_gui.state import State

# Before a default site is chosen, or while it is down.
NO_SITE = {"user": "Administrator", "user_fullname": "Administrator", "csrf_token": "", "roles": []}


def build_boot(desk: Desk, system_apps: list[dict], state: State, site: str, wallpapers: list[dict]) -> dict:
    box_apps = system_apps + desk.harbor_apps
    site_desk = desk.site_desk
    framed = [] if site_desk else desk.framed_apps
    contributions = [
        row for index, app in enumerate(box_apps) for row in contributions_for(app, index - len(box_apps))
    ]
    contributions += [row for index, app in enumerate(framed) for row in contributions_for(app, index)]
    site_apps = site_desk.apps if site_desk else [app["id"] for app in framed]
    contributions += site_desk.contributions if site_desk else []
    apps = {app["id"] for app in box_apps} | set(site_apps)
    readable = site_desk.readable if site_desk else frozenset()

    def can_see(ref: dict) -> bool:
        return ref["doctype"] in readable if ref.get("doctype") else ref.get("app") in apps

    pins = default_placements([app["id"] for app in box_apps], site_apps)
    boot = {
        **(site_desk.details if site_desk else NO_SITE),
        "registry": {
            "schemaVersion": 1,
            "contributions": with_icons(contributions, state.app_icons),
        },
        "permissions": site_desk.permissions if site_desk else {},
        "workspaces": site_desk.workspaces if site_desk else {},
        "placements": arrange(pins, state.placements, can_see),
        "recents": [{"ref": ref} for ref in state.recents(site) if can_see(ref)],
        "wallpapers": wallpapers + state.uploads,
        "wallpaper": state.wallpaper,
    }
    return {**boot, "box_version": version_of(boot)}


def version_of(boot: dict) -> str:
    """A fingerprint. Recents change with every window opened, and the desktop knows about those."""
    stable = {key: value for key, value in boot.items() if key not in {"recents", "csrf_token"}}
    return hashlib.sha256(json.dumps(stable, sort_keys=True).encode()).hexdigest()[:16]


def contributions_for(app: dict, order: int) -> list[dict]:
    """A Box GUI app in the desktop's own vocabulary: its identity and the framed window it opens."""
    identity = {"app_name": app["id"], "app_title": app["title"], "app_logo_url": app.get("logo")}
    return app_contributions(identity, order) + framed_window(app["id"], app["title"], app["url"])
