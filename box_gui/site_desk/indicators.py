"""How a record's status pill is worked out, as rules the desktop evaluates (first match wins). The
rules follow Desk's own order: DocType states, submitted, published or public, enabled or disabled.
A condition is `field,operator,value`."""

from __future__ import annotations

# Field -> its (on, off) pill.
PUBLICATION_RULES = {
    "published": (("Published", "green"), ("Not Published", "gray")),
    "is_published": (("Published", "green"), ("Not Published", "gray")),
    "public": (("Public", "green"), ("Private", "gray")),
    "is_public": (("Public", "green"), ("Private", "gray")),
    "is_private": (("Private", "gray"), ("Public", "green")),
}
ENABLED_RULES = {
    "enabled": (("Enabled", "blue"), ("Disabled", "gray")),
    "disabled": (("Disabled", "gray"), ("Enabled", "blue")),
}


def indicator_spec(meta: dict) -> dict:
    fieldtypes = {
        field["fieldname"]: field["fieldtype"] for field in meta["fields"] if field.get("fieldname")
    }
    workflow_field, workflow_styles = _workflow(meta.get("__workflow_docs") or [])
    selects = (name for name in ("status", "stage") if fieldtypes.get(name) == "Select")
    status_field = workflow_field or next(selects, None)
    is_submittable = bool(meta.get("is_submittable"))
    rules = []
    if status_field:
        rules += [
            _rule(
                f"{status_field},=,{state['title']}", state["title"], state["color"].lower().replace(" ", "-")
            )
            for state in meta.get("states") or []
            if state.get("color")
        ]
    if is_submittable:
        rules.append(_rule("docstatus,=,1", "Submitted", "blue"))
    published = next((name for name in PUBLICATION_RULES if fieldtypes.get(name) == "Check"), None)
    enabled = next((name for name in ENABLED_RULES if name in fieldtypes), None)
    rules += _on_off_rules(published, PUBLICATION_RULES) + _on_off_rules(enabled, ENABLED_RULES)
    fields = [status_field, "docstatus" if is_submittable else None]
    fields += [rule["condition"].split(",")[0] for rule in rules]
    return {
        "statusField": status_field,
        "workflow": workflow_styles,
        "isSubmittable": is_submittable,
        "rules": rules,
        "fields": [field for field in dict.fromkeys(fields) if field],
    }


def _workflow(docs: list[dict]) -> tuple[str | None, dict[str, str]]:
    """The active workflow's state field and each state's style."""
    workflow = next((doc for doc in docs if doc.get("doctype") == "Workflow"), None)
    if not workflow:
        return None, {}
    states = (doc for doc in docs if doc.get("doctype") == "Workflow State" and doc.get("style"))
    return workflow["workflow_state_field"], {doc["name"]: doc["style"] for doc in states}


def _on_off_rules(field: str | None, pills: dict) -> list[dict]:
    if not field:
        return []
    on, off = pills[field]
    return [_rule(f"{field},=,1", *on), _rule(f"{field},=,0", *off)]


def _rule(condition: str, label: str, color: str) -> dict:
    return {"condition": condition, "label": label, "color": color}
