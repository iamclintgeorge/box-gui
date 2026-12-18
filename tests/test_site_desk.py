import json

import pytest

from box_gui.errors import BoxGUIError
from box_gui.proxy import Upstream
from box_gui.site_desk.api import SiteApi
from box_gui.site_desk.desk import load_site_desk
from box_gui.site_desk.doctype_meta import bundled_manifest, doctype_meta, load_meta
from box_gui.site_desk.indicators import indicator_spec
from box_gui.site_desk.page import read_desk_page
from tests.site_data import CARD_LINKS, CARDS, DESK_PAGE, DOCTYPES, site_desk


def test_apps_are_the_ones_desk_shows_and_one_with_its_own_frontend_is_framed():
    desk = site_desk()
    assert desk.apps == ["frappe", "gameplan"]
    rows = {(row["type"], row["name"]): row["payload"] for row in desk.contributions}
    assert rows["app", "frappe"] == {"id": "frappe", "name": "Framework", "logo": "/assets/frappe/logo.svg"}
    assert rows["applet", "gameplan-web"]["route"] == "/g"
    assert ("applet", "frappe-web") not in rows


def test_workspaces_are_the_docks_sidebars_with_their_list_doctypes_and_cards():
    users, build = site_desk().workspaces["frappe"]
    assert (users["id"], users["isDefault"], build["isDefault"]) == ("users", False, True)
    assert users["doctypes"] == ["User", "Activity Log"]
    (card,) = users["cards"]
    assert (card["label"], card["doctype"], card["filters"]) == (
        "Everyone",
        "User",
        [["User", "enabled", "=", 1]],
    )


def test_doctypes_carry_desks_labels_and_permissions():
    desk = site_desk()
    (label,) = [r for r in desk.contributions if r["type"] == "display-config" and r["target"] == "User"]
    assert (label["payload"]["label"], label["sourceApp"]) == ("Person", "frappe")
    assert desk.permissions["User"] == {"read": True, "write": True, "create": True, "delete": False}
    assert desk.permissions["Activity Log"]["create"] is False
    assert desk.details["user_fullname"] == "Admin"
    assert desk.details["csrf_token"] == "abc123"


def test_doctype_search_puts_the_earliest_match_first():
    assert site_desk().search_doctypes("s") == ["System Settings", "User"]
    assert site_desk().search_doctypes(" LOG ") == ["Activity Log"]
    assert site_desk().search_doctypes("") == []


def answers(pages):
    def send(path):
        for part, (status, body) in pages.items():
            if part in path:
                return Upstream(status, [], body.encode())
        return None

    return SiteApi(send)


def rows(data):
    return (200, json.dumps({"message": data}))


def test_a_site_is_read_from_its_desk_page_and_three_lists():
    api = answers(
        {
            "doctype=DocType": rows(DOCTYPES),
            "doctype=Workspace+Number+Card": rows(CARD_LINKS),
            "doctype=Number+Card": rows(CARDS),
            "/desk": (200, DESK_PAGE),
        }
    )
    assert load_site_desk(api) == site_desk()


def test_a_site_that_is_down_or_has_no_readable_desk_is_an_error():
    with pytest.raises(BoxGUIError) as down:
        load_site_desk(answers({}))
    assert down.value.code == "site_unavailable"
    with pytest.raises(BoxGUIError) as other:
        read_desk_page("<html>something else</html>")
    assert other.value.code == "no_desk"


TODO = {
    "name": "ToDo",
    "module": "Desk",
    "title_field": "description",
    "is_submittable": 0,
    "states": [{"title": "Open", "color": "Light Blue"}, {"title": "Closed", "color": ""}],
    "fields": [
        {
            "fieldname": "status",
            "label": "Status",
            "fieldtype": "Select",
            "options": "Open\nClosed",
            "reqd": 1,
        },
        {"fieldname": "more", "label": "More", "fieldtype": "Section Break"},
        {"fieldname": "column", "fieldtype": "Column Break"},
        {"fieldname": "secret", "fieldtype": "Data", "hidden": 1},
        {"fieldname": "date", "label": "Due", "fieldtype": "Date", "in_list_view": 1},
    ],
}


def test_doctype_meta_has_the_visible_fields_by_section_and_the_bundled_verbs():
    meta = doctype_meta(site_desk(), TODO)
    assert [(f["fieldname"], f["section"], f["reqd"]) for f in meta["fields"]] == [
        ("status", "", True),
        ("date", "More", False),
    ]
    assert (meta["title_field"], meta["can_create"]) == ("description", True)
    assert meta["indicator"]["rules"] == [
        {"condition": "status,=,Open", "label": "Open", "color": "light-blue"}
    ]
    action, command = meta["contributions"]
    assert action["payload"]["scope"] == {"tier": "view", "doctype": "ToDo", "view": "list"}
    assert command["payload"]["handler"] == {"kind": "run", "ref": "todo-set-open"}


def test_a_doctype_name_cannot_reach_outside_the_manifests():
    assert bundled_manifest("../manifests/todo") == {}
    assert bundled_manifest("Sales Invoice") == {}


def test_a_missing_doctype_has_no_meta():
    assert load_meta(answers({"getdoctype": (404, "{}")}), "Nope") is None


def test_status_pills_follow_the_workflow_then_submitted_published_and_enabled():
    meta = {
        "is_submittable": 1,
        "fields": [
            {"fieldname": "published", "fieldtype": "Check"},
            {"fieldname": "disabled", "fieldtype": "Check"},
        ],
        "__workflow_docs": [
            {"doctype": "Workflow", "workflow_state_field": "workflow_state"},
            {"doctype": "Workflow State", "name": "Approved", "style": "Success"},
            {"doctype": "Workflow State", "name": "Pending", "style": ""},
        ],
    }
    spec = indicator_spec(meta)
    assert (spec["statusField"], spec["workflow"]) == ("workflow_state", {"Approved": "Success"})
    assert [rule["label"] for rule in spec["rules"]] == [
        "Submitted",
        "Published",
        "Not Published",
        "Disabled",
        "Enabled",
    ]
    assert spec["fields"] == ["workflow_state", "docstatus", "published", "disabled"]
