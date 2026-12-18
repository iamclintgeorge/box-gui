"""Everything the desktop needs of a site, built from Desk's page and three small lists."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

from box_gui.site_desk.api import SiteApi
from box_gui.site_desk.apps import app_contributions, desk_apps
from box_gui.site_desk.page import read_desk_page
from box_gui.site_desk.workspaces import CARD_FIELDS, build_workspaces, cards_by_workspace, scrub

DOCTYPE_LIMIT = 6


@dataclass(frozen=True)
class SiteDesk:
    apps: list[str]
    contributions: list[dict]
    permissions: dict[str, dict]
    workspaces: dict[str, list[dict]]
    # The user's name, the site's version and so on: passed to the desktop as they are.
    details: dict
    readable: frozenset[str]
    creatable: frozenset[str]
    writable: frozenset[str]
    deletable: frozenset[str]
    # Scrubbed module name -> the app that ships it.
    module_apps: dict[str, str]
    messages: dict[str, str]

    def app_of(self, module: str | None) -> str:
        return self.module_apps.get(scrub(module or ""), "frappe")

    def translate(self, text: str) -> str:
        return self.messages.get(text) or text

    def search_doctypes(self, text: str, limit: int = DOCTYPE_LIMIT) -> list[str]:
        """Readable doctypes whose name contains `text`, the earliest match first."""
        needle = text.strip().lower()
        found = [(name.lower().find(needle), name) for name in self.readable] if needle else []
        return [name for position, name in sorted(found) if position >= 0][:limit]


def load_site_desk(api: SiteApi) -> SiteDesk | None:
    """None when the site's Desk does not list its apps this way (before Frappe 16)."""
    with ThreadPoolExecutor(max_workers=3) as pool:
        doctypes = pool.submit(api.rows, "DocType", ["name", "module"], filters={"istable": 0, "issingle": 0})
        links = pool.submit(
            api.rows,
            "Workspace Number Card",
            ["parent", "number_card_name", "label"],
            parent="Workspace",
            order_by="idx asc",
        )
        cards = pool.submit(api.rows, "Number Card", CARD_FIELDS)
        boot, csrf_token = read_desk_page(api.get("/desk").decode())
        if "app_data" not in boot:
            return None
        return build_site_desk(boot, csrf_token, doctypes.result(), links.result(), cards.result())


def build_site_desk(
    boot: dict, csrf_token: str, doctypes: list[dict], links: list[dict], cards: list[dict]
) -> SiteDesk:
    user = boot.get("user") or {}
    desk = SiteDesk(
        apps=[app["app_name"] for app in desk_apps(boot)],
        contributions=[],
        permissions={},
        workspaces={},
        details=_details(boot, csrf_token),
        readable=frozenset(user.get("can_read") or []),
        creatable=frozenset(user.get("can_create") or []),
        writable=frozenset(user.get("can_write") or []),
        deletable=frozenset(user.get("can_delete") or []),
        module_apps=boot.get("module_app") or {},
        messages=boot.get("__messages") or {},
    )
    modules = {row["name"]: row["module"] for row in doctypes if row["name"] in desk.readable}
    by_workspace = cards_by_workspace(links, cards, set(desk.readable), desk.translate)
    desk.workspaces.update(build_workspaces(boot, set(modules), by_workspace, desk.translate))
    for order, app in enumerate(desk_apps(boot)):
        desk.contributions.extend(app_contributions(app, order))
    shown = [doctype for app in desk.workspaces.values() for space in app for doctype in space["doctypes"]]
    for doctype in dict.fromkeys(shown):
        desk.contributions.extend(doctype_contributions(desk, doctype, modules[doctype]))
        desk.permissions[doctype] = {
            "read": True,
            "write": doctype in desk.writable,
            "create": doctype in desk.creatable,
            "delete": doctype in desk.deletable,
        }
    return desk


def doctype_contributions(desk: SiteDesk, doctype: str, module: str | None) -> list[dict]:
    """A doctype's label and its list and form views."""
    shared = {"target": doctype, "sourceApp": desk.app_of(module)}
    views = [
        {
            **shared,
            "type": "doctype-view",
            "name": view,
            "payload": {"view": view, "label": view.title(), "builtin": True},
            "order": order,
        }
        for order, view in enumerate(("list", "form"))
    ]
    label = {"label": desk.translate(doctype)}
    return [{**shared, "type": "display-config", "name": "display", "payload": label}, *views]


def _details(boot: dict, csrf_token: str) -> dict:
    user = boot.get("user") or {}
    name = user.get("name") or "Administrator"
    info = (boot.get("user_info") or {}).get(name) or {}
    return {
        "user": name,
        "user_fullname": info.get("fullname") or name,
        "csrf_token": csrf_token,
        "roles": user.get("roles") or [],
        "sitename": boot.get("sitename"),
        "socketio_port": boot.get("socketio_port"),
        "developer_mode": bool(boot.get("developer_mode")),
        "version": (boot.get("versions") or {}).get("frappe"),
    }
