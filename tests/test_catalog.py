from box_gui.catalog import harbor_apps, system_apps
from box_gui.settings import Settings


def test_pilot_and_harbor_under_the_box_domain_with_their_logos():
    pilot, harbor = system_apps(Settings())
    assert (pilot["id"], pilot["url"], pilot["logo"]) == (
        "box-pilot",
        "/box-api/enter/pilot",
        "http://pilot.box.localhost/favicon.svg",
    )
    assert (harbor["id"], harbor["logo"]) == ("box-harbor", "/_box/images/harbor-logo.svg")


def test_harbor_apps_under_the_apps_subdomain():
    immich, n8n = harbor_apps(
        Settings(),
        [{"name": "immich", "proxy_port": 2283}, {"name": "n8n", "ports": [5678], "catalog_app": "n8n-2"}],
    )
    assert (immich["id"], immich["url"]) == ("box-app-immich", "http://immich.apps.box.localhost/")
    assert (n8n["url"], n8n["logo"]) == (
        "http://n8n.apps.box.localhost:5678/",
        "/box-api/harbor-logo/n8n-2",
    )


def test_settings_read_from_environment():
    settings = Settings.from_env(
        {"BOX_GUI_SITE": "mysite1", "BOX_GUI_SESSION_HOURS": "2", "BOX_GUI_STATE_PATH": "/s"}
    )
    assert (settings.site, settings.session_hours, settings.state_path) == ("mysite1", 2, "/s")
    assert settings.pilot_admin_url == "http://127.0.0.1:7001"
