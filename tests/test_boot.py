from box_gui.boot import box_only_boot, with_box_apps

PILOT = {
    "id": "box-pilot",
    "title": "Pilot",
    "url": "http://pilot.box.localhost/",
    "logo": "http://p/favicon.svg",
}
HARBOR = {"id": "box-harbor", "title": "Harbor", "url": "http://harbor.box.localhost/", "logo": ""}


def by_type(boot, kind):
    return [row for row in boot["registry"]["contributions"] if row["type"] == kind]


def test_box_apps_become_framed_apps_in_the_desktops_own_vocabulary():
    boot = with_box_apps({"registry": {"schemaVersion": 1, "contributions": []}, "placements": []}, [PILOT])
    (app,) = by_type(boot, "app")
    assert app["payload"] == {"id": "box-pilot", "name": "Pilot", "logo": "http://p/favicon.svg"}
    (applet,) = by_type(boot, "applet")
    assert applet["payload"]["kind"] == "framed"
    assert applet["payload"]["route"] == "http://pilot.box.localhost/"
    (surface,) = by_type(boot, "default-surface")
    assert surface["payload"] == {"applet": "box-pilot-window"}


def test_site_contributions_and_pins_are_kept_after_the_box_apps():
    site_app = {"type": "app", "name": "erpnext", "order": 0}
    site_pins = [
        {"region": "dock", "ref": {"app": "erpnext"}, "position": {"order": 0}},
        {"region": "desktop", "ref": {"app": "erpnext"}, "position": {"column": 0, "row": 0}},
        {"region": "desktop", "ref": {"app": "hrms"}, "position": {"column": 0, "row": 1}},
    ]
    boot = with_box_apps(
        {"registry": {"schemaVersion": 1, "contributions": [site_app]}, "placements": site_pins},
        [PILOT, HARBOR],
    )
    assert [row["name"] for row in by_type(boot, "app")] == ["box-pilot", "box-harbor", "erpnext"]
    dock = [p for p in boot["placements"] if p["region"] == "dock"]
    assert [p["ref"]["app"] for p in sorted(dock, key=lambda p: p["position"]["order"])] == [
        "box-pilot",
        "box-harbor",
        "erpnext",
    ]
    box_desktop = [
        p["position"]["row"]
        for p in boot["placements"]
        if p["region"] == "desktop" and p["ref"]["app"].startswith("box-")
    ]
    assert box_desktop == [2, 3]


def test_a_desktop_without_a_site_has_the_box_apps_alone():
    boot = box_only_boot([PILOT])
    assert boot["user"] == "Administrator"
    assert [row["name"] for row in by_type(boot, "app")] == ["box-pilot"]
    assert boot["wallpapers"] == []  # the desktop then shows its own built-in one
