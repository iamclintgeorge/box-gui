import json

import pytest

from box_gui.boot import build_boot
from box_gui.desk_cache import Desk
from box_gui.state import State
from tests.site_data import site_desk

PILOT = {"id": "box-pilot", "title": "Pilot", "url": "http://pilot/", "logo": "http://p/favicon.svg"}
HARBOR = {"id": "box-harbor", "title": "Harbor", "url": "http://harbor/", "logo": ""}


@pytest.fixture
def state(tmp_path):
    return State(str(tmp_path / "state.json"))


def build(desk, state, apps=(PILOT, HARBOR)):
    return build_boot(desk, list(apps), state, "mysite1", [])


def names(boot, kind="app"):
    return [row["name"] for row in boot["registry"]["contributions"] if row["type"] == kind]


def pins(boot, region):
    key = "order" if region == "dock" else "row"
    shown = [pin for pin in boot["placements"] if pin["region"] == region]
    return [pin["ref"].get("app") for pin in sorted(shown, key=lambda pin: pin["position"][key])]


def test_box_apps_become_framed_apps_in_the_desktops_own_vocabulary(state):
    boot = build(Desk(), state, [PILOT])
    app, surface, applet = boot["registry"]["contributions"]
    assert app["payload"] == {"id": "box-pilot", "name": "Pilot", "logo": "http://p/favicon.svg"}
    assert surface["payload"] == {"applet": "box-pilot-web"}
    assert (applet["payload"]["kind"], applet["payload"]["route"]) == ("framed", "http://pilot/")
    assert (boot["user"], boot["csrf_token"], boot["workspaces"]) == ("Administrator", "", {})


def test_box_apps_lead_the_dock_and_follow_the_sites_apps_on_the_desktop(state):
    boot = build(Desk(site_desk()), state)
    assert pins(boot, "dock") == ["box-pilot", "box-harbor", "frappe", "gameplan"]
    assert pins(boot, "desktop") == ["frappe", "gameplan", "box-pilot", "box-harbor"]
    assert names(boot) == ["box-pilot", "box-harbor", "frappe", "gameplan"]


def test_the_users_changes_apply_and_vanish_with_the_app(state):
    state.save_placement("dock", {"app": "gameplan"}, {"hidden": True})
    state.save_placement(
        "desktop", {"doctype": "ToDo"}, {"position": {"column": 1, "row": 0}, "label": "Jobs"}
    )
    state.add_recent("mysite1", {"doctype": "ToDo", "name": "1"})
    boot = build(Desk(site_desk()), state)
    assert pins(boot, "dock") == ["box-pilot", "box-harbor", "frappe"]
    (own,) = [pin for pin in boot["placements"] if "inherited" not in pin]
    assert own["label"] == "Jobs"
    assert boot["recents"] == [{"ref": {"doctype": "ToDo", "name": "1"}}]
    without_site = build(Desk(), state)
    assert pins(without_site, "desktop") == ["box-pilot", "box-harbor"]
    assert without_site["recents"] == []


def test_the_version_ignores_recents_but_not_icons(state):
    version = build(Desk(site_desk()), state)["box_version"]
    state.add_recent("mysite1", {"doctype": "ToDo", "name": "1"})
    assert build(Desk(site_desk()), state)["box_version"] == version
    state.save_placement("dock", {"app": "gameplan"}, {"hidden": True})
    assert build(Desk(site_desk()), state)["box_version"] != version
    json.dumps(build(Desk(site_desk()), state))
