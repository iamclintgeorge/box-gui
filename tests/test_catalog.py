from box_gui.catalog import launcher_apps
from box_gui.settings import Settings


def test_pilot_and_harbor_under_the_box_domain():
    apps = launcher_apps(Settings())
    assert [(app["id"], app["url"]) for app in apps] == [
        ("pilot", "http://pilot.box.localhost/"),
        ("harbor", "http://harbor.box.localhost/"),
    ]


def test_default_site_opens_its_apps_screen():
    apps = launcher_apps(Settings(site="mysite1"))
    assert apps[-1] == {
        "id": "site:mysite1",
        "title": "mysite1",
        "url": "http://mysite1.box.localhost/apps",
        "kind": "site",
    }


def test_urls_can_be_overridden_for_development():
    apps = launcher_apps(
        Settings(site="dev", pilot_url="http://pilot.box.localhost:7000/", site_url="http://x/apps")
    )
    assert apps[0]["url"] == "http://pilot.box.localhost:7000/"
    assert apps[-1]["url"] == "http://x/apps"


def test_settings_read_from_environment():
    settings = Settings.from_env(
        {"BOX_GUI_SITE": "mysite1", "BOX_GUI_SESSION_HOURS": "2", "BOX_GUI_DOMAIN": "b.localhost"}
    )
    assert (settings.site, settings.session_hours, settings.domain) == ("mysite1", 2, "b.localhost")
    assert settings.pilot_admin_url == "http://127.0.0.1:7001"
