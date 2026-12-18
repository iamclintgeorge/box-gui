"""An app's workspaces are the sidebars on its Desk dock. Each has the doctypes that sidebar links to
and the Number Cards of the Desk workspaces it groups."""

from __future__ import annotations

import json
from collections.abc import Callable

from box_gui.site_desk.apps import desk_apps, dock_sidebars

CARD_FIELDS = [
    "name",
    "type",
    "document_type",
    "function",
    "aggregate_function_based_on",
    "parent_document_type",
    "filters_json",
    "dynamic_filters_json",
]


def scrub(name: str) -> str:
    """Frappe's own `scrub`: the form used in ids and folder names."""
    return name.replace(" ", "_").replace("-", "_").lower()


def build_workspaces(
    boot: dict, openable: set[str], cards: dict[str, list[dict]], translate: Callable[[str], str]
) -> dict[str, list[dict]]:
    """{app: its workspaces}. `openable` are the doctypes that can be shown as a list."""
    sidebars = boot.get("module_sidebars") or {}
    result = {}
    for app in desk_apps(boot):
        names = dock_sidebars(app)
        default = default_sidebar([name for name, _title in names], app.get("app_route"))
        if names:
            result[app["app_name"]] = [
                {
                    "id": scrub(name),
                    "label": translate(title),
                    "isDefault": name == default,
                    "doctypes": sidebar_doctypes(sidebars.get(name), openable),
                    "cards": [
                        card
                        for workspace in (sidebars.get(name) or {}).get("workspaces") or []
                        for card in cards.get(workspace, [])
                    ],
                }
                for name, title in names
            ]
    return result


def default_sidebar(names: list[str], route: str | None) -> str | None:
    """The sidebar an app's Desk route lands on (`/desk/build` is Build), else the first one."""
    last = (route or "").rstrip("/").rsplit("/", 1)[-1]
    matches = [name for name in names if last in (scrub(name), name.lower().replace(" ", "-"))]
    return (matches or names or [None])[0]


def sidebar_doctypes(sidebar: dict | None, openable: set[str]) -> list[str]:
    links = [
        item.get("link_to")
        for item in (sidebar or {}).get("items") or []
        if item.get("type") == "Link" and item.get("link_type") == "DocType"
    ]
    return [doctype for doctype in dict.fromkeys(links) if doctype in openable]


def cards_by_workspace(
    links: list[dict], cards: list[dict], readable: set[str], translate: Callable[[str], str]
) -> dict[str, list[dict]]:
    """Cards that count a doctype with fixed filters. Report and Custom cards, and filters Desk
    works out in the browser, are not supported."""
    supported = {
        card["name"]: card
        for card in cards
        if card["type"] == "Document Type"
        and card["document_type"] in readable
        and not json.loads(card.get("dynamic_filters_json") or "[]")
    }
    grouped: dict[str, list[dict]] = {}
    for link in links:
        card = supported.get(link["number_card_name"])
        if card:
            grouped.setdefault(link["parent"], []).append(
                _card(card, translate(link["label"] or card["name"]))
            )
    return grouped


def _card(card: dict, label: str) -> dict:
    """What Desk's own `number_card.get_result` needs, so the desktop shows the number Desk shows."""
    return {
        "name": card["name"],
        "label": label,
        "doctype": card["document_type"],
        "function": card["function"],
        "aggregateField": card["aggregate_function_based_on"],
        "parentDoctype": card["parent_document_type"],
        "filters": json.loads(card.get("filters_json") or "[]"),
    }
