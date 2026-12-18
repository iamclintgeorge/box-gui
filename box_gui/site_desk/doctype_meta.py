"""What a doctype's list and form windows need, from the same meta Desk's own form loads."""

from __future__ import annotations

import json
from pathlib import Path

from box_gui.errors import BoxGUIError
from box_gui.site_desk.api import SiteApi
from box_gui.site_desk.desk import SiteDesk
from box_gui.site_desk.indicators import indicator_spec
from box_gui.site_desk.workspaces import scrub

MANIFESTS = Path(__file__).parent.parent / "manifests"
LAYOUT_FIELDTYPES = {"Column Break", "Tab Break", "HTML", "Button", "Fold", "Heading"}
OPTIONAL_ACTION_KEYS = ("when", "order", "priority", "group", "layer", "commandPatch", "removed")


def load_meta(api: SiteApi, doctype: str) -> dict | None:
    """The doctype's meta, or None when there is no such doctype."""
    try:
        docs = api.method("frappe.desk.form.load.getdoctype", doctype=doctype).get("docs") or []
    except BoxGUIError as error:
        if error.status in (403, 404):
            return None
        raise
    return next((doc for doc in docs if doc.get("name") == doctype), None)


def doctype_meta(desk: SiteDesk, meta: dict) -> dict:
    doctype = meta["name"]
    manifest = bundled_manifest(doctype)
    return {
        "doctype": doctype,
        "title_field": meta.get("title_field") or "name",
        "indicator": indicator_spec(meta),
        "can_create": doctype in desk.creatable,
        "can_write": doctype in desk.writable,
        "can_delete": doctype in desk.deletable,
        "fields": _fields(meta["fields"]),
        "manifest": manifest,
        "contributions": _verbs(doctype, desk.app_of(meta.get("module")), manifest),
    }


def _fields(fields: list[dict]) -> list[dict]:
    section, kept = "", []
    for field in fields:
        if field["fieldtype"] == "Section Break":
            section = field.get("label") or ""
        elif field["fieldtype"] not in LAYOUT_FIELDTYPES and not field.get("hidden"):
            flags = {key: bool(field.get(key)) for key in ("reqd", "read_only", "in_list_view", "no_copy")}
            names = {key: field.get(key) for key in ("fieldname", "label", "fieldtype", "options")}
            kept.append({**names, "section": section, **flags})
    return kept


def bundled_manifest(doctype: str) -> dict:
    """The columns and verbs Box GUI adds to a doctype (ToDo's "Set as Open"), by view."""
    folder = MANIFESTS / scrub(doctype)
    if folder.parent != MANIFESTS or not folder.is_dir():
        return {}
    return {file.stem: json.loads(file.read_text()) for file in sorted(folder.glob("*.json"))}


def _verbs(doctype: str, app: str, manifest: dict) -> list[dict]:
    rows = []
    for view, config in manifest.items():
        scope = {"tier": "view", "doctype": doctype, "view": view}
        for order, action in enumerate(config.get("actions") or []):
            payload = {
                "command": action["command"],
                "region": action["region"],
                "sourceApp": app,
                "scope": scope,
            }
            payload |= {key: action[key] for key in OPTIONAL_ACTION_KEYS if action.get(key) is not None}
            rows.append(_verb(app, "action", action["region"], action["command"], payload, order))
        for order, command in enumerate(config.get("commands") or []):
            payload = {
                "id": command["id"],
                "sourceApp": app,
                "title": command["title"],
                "handler": command["handler"],
            }
            rows.append(_verb(app, "command", "", command["id"], payload, order))
    return rows


def _verb(app: str, kind: str, target: str, name: str, payload: dict, order: int) -> dict:
    return {
        "type": kind,
        "target": target,
        "name": name,
        "sourceApp": app,
        "payload": payload,
        "order": order,
    }
