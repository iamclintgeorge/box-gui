import json

from box_gui.app import create_app
from box_gui.auth import SESSION_COOKIE, LoginResult, SessionSigner
from box_gui.errors import BoxGUIError
from box_gui.proxy import Upstream
from box_gui.settings import Settings
from box_gui.vault import Vault


class FakeLogin:
    def __init__(self):
        self.revoked = []

    def verify(self, password, otp=""):
        if password == "right":
            return LoginResult(authenticated=True, pilot_sid="pilot-1")
        return LoginResult(authenticated=False)

    def revoke(self, sid):
        self.revoked.append(sid)


class FakePilot:
    def __init__(self):
        self.logins = 0

    def site_session(self, pilot_sid, site):
        self.logins += 1
        return f"site-{self.logins}"

    def sites(self, pilot_sid):
        return [{"name": "mysite1", "apps": ["frappe", "frappe_os"]}, {"name": "other", "apps": ["frappe"]}]


class FakeHarbor:
    def login(self, password):
        raise BoxGUIError("service_unavailable", "Harbor is down.", 503)


class RunningHarbor:
    def __init__(self):
        self.apps = []

    def login(self, password):
        return "harbor-1"

    def web_apps(self, sid):
        return self.apps

    def logo(self, sid, app_id):
        return {"n8n": ("image/jpeg", b"jpg"), "odd": ("text/html", b"<script>")}.get(app_id)


class FakeProxy:
    """Answers like the site: the boot method returns boot data; `site-1` expires when asked."""

    def __init__(self, expire_first=False, frappe_os=True, down=False):
        self.expire_first = expire_first
        self.frappe_os = frappe_os
        self.down = down
        self.calls = []

    def forward(self, site, sid, method, path, headers, body):
        self.calls.append((site, sid, method, path))
        if self.down:
            raise ConnectionRefusedError("down")
        if path == "/api/method/frappe.apps.get_apps":
            apps = [{"name": "crm", "title": "CRM", "route": "/crm", "logo": "/assets/crm/logo.svg"}]
            return Upstream(200, [], json.dumps({"message": apps}).encode())
        if not self.frappe_os and "frappe_os" in path:
            return Upstream(417, [], b"{}")
        if self.expire_first and sid == "site-1":
            return Upstream(403, [], b'{"exc_type": "SessionExpired"}')
        if path.startswith("/api/method/frappe_os.os_core.boot.boot"):
            boot = {
                "user": "Administrator",
                "registry": {"schemaVersion": 1, "contributions": [{"type": "app", "name": "erpnext"}]},
                "placements": [],
            }
            return Upstream(
                200, [("Content-Type", "application/json")], json.dumps({"message": boot}).encode()
            )
        return Upstream(200, [("Content-Type", "text/plain")], f"{site} {path}".encode())


class FakeState:
    def __init__(self, site=""):
        self.default_site = site
        self.pins = {}

    def set_default_site(self, site):
        self.default_site = site

    def save_pin(self, region, app_id, change):
        self.pins[f"{region}:{app_id}"] = change

    def delete_pin(self, region, app_id):
        self.pins.pop(f"{region}:{app_id}", None)


def make(site="mysite1", proxy=None, harbor=None):
    services = {
        "login": FakeLogin(),
        "sessions": SessionSigner("key", 3600),
        "vault": Vault(),
        "pilot": FakePilot(),
        "harbor": harbor or FakeHarbor(),
        "proxy": proxy or FakeProxy(),
        "state": FakeState(site),
        "background": lambda task: None,
    }
    app = create_app(Settings(), services)
    return app.test_client(), services


def unlocked(site="mysite1", proxy=None, harbor=None):
    client, services = make(site, proxy, harbor)
    client.post("/box-api/session", json={"password": "right"})
    return client, services


def app_names(response):
    return [
        row["name"]
        for row in response.get_json()["message"]["registry"]["contributions"]
        if row["type"] == "app"
    ]


def test_everything_but_the_lock_screen_is_locked_at_first():
    client, _services = make()
    assert client.get("/box-api/session").get_json() == {"data": {"unlocked": False}}
    assert client.get("/api/method/frappe_os.os_core.boot.boot").status_code == 401
    assert client.get("/desk").status_code == 401
    assert client.get("/box-api/settings").status_code == 401


def test_the_desktop_page_itself_loads_while_locked():
    client, _services = make()
    assert client.get("/").status_code == 302
    assert client.get("/os/").status_code in (200, 503)


def test_unlock_sets_a_strict_http_only_cookie():
    client, _services = make()
    response = client.post("/box-api/session", json={"password": "right"})
    assert response.get_json()["data"]["unlocked"] is True
    cookie = response.headers["Set-Cookie"]
    assert SESSION_COOKIE in cookie and "HttpOnly" in cookie and "SameSite=Strict" in cookie


def test_wrong_password_stays_locked():
    client, _services = make()
    assert client.post("/box-api/session", json={"password": "wrong"}).get_json()["data"]["unlocked"] is False
    assert client.get("/box-api/settings").status_code == 401


def test_boot_is_the_sites_with_the_box_apps_added_first():
    client, _services = unlocked()
    assert app_names(client.get("/api/method/frappe_os.os_core.boot.boot")) == [
        "box-pilot",
        "box-harbor",
        "erpnext",
    ]


def test_without_a_default_site_the_desktop_has_the_box_apps_alone():
    client, services = unlocked(site="")
    assert app_names(client.get("/api/method/frappe_os.os_core.boot.boot")) == ["box-pilot", "box-harbor"]
    assert services["proxy"].calls == []
    assert client.get("/desk").get_json()["error"]["code"] == "no_default_site"


def test_other_paths_go_to_the_default_site_signed_in_once_per_unlock():
    client, services = unlocked()
    assert client.get("/desk/home?x=1").data == b"mysite1 /desk/home?x=1"
    client.get("/assets/erpnext/logo.svg")
    assert services["pilot"].logins == 1
    assert {sid for _site, sid, _method, _path in services["proxy"].calls} == {"site-1"}


def test_a_dropped_site_session_is_renewed_once():
    client, services = unlocked(proxy=FakeProxy(expire_first=True))
    assert client.get("/desk").status_code == 200
    assert [sid for _site, sid, _method, _path in services["proxy"].calls] == ["site-1", "site-1", "site-2"]


def test_settings_list_the_sites_and_save_the_default():
    client, services = unlocked()
    data = client.get("/box-api/settings").get_json()["data"]
    assert data["default_site"] == "mysite1"
    assert data["sites"] == [
        {"name": "mysite1", "has_frappe_os": True},
        {"name": "other", "has_frappe_os": False},
    ]
    client.put("/box-api/settings", json={"default_site": "other"})
    assert services["state"].default_site == "other"
    assert client.put("/box-api/settings", json={"default_site": "nope"}).status_code == 400


def test_lock_ends_pilots_session_and_closes_the_site():
    client, services = unlocked()
    client.get("/desk")
    client.delete("/box-api/session", json={})
    assert client.get("/desk").status_code == 401
    assert services["login"].revoked == ["pilot-1"]


def test_unlocking_again_reuses_the_sites_session():
    client, services = unlocked()
    client.get("/desk")
    client.delete("/box-api/session", json={})
    client.post("/box-api/session", json={"password": "right"})
    assert client.get("/desk").status_code == 200
    assert services["pilot"].logins == 1


def test_a_restart_forgets_the_sessions_so_the_desktop_locks():
    client, services = unlocked()
    services["vault"]._unlocks.clear()
    assert client.get("/box-api/session").get_json()["data"]["unlocked"] is False


def test_box_api_writes_must_be_json():
    client, _services = make()
    assert client.post("/box-api/session", data="password=right").status_code == 415


BOOT = "/api/method/frappe_os.os_core.boot.boot"
SAVE_PIN = "/api/method/frappe_os.os_core.placements.save_placement_override"


def test_a_site_without_frappe_os_shows_its_apps_as_framed_windows():
    client, _services = unlocked(proxy=FakeProxy(frappe_os=False))
    response = client.get(BOOT)
    assert app_names(response) == ["box-pilot", "box-harbor", "crm"]
    routes = [r["payload"].get("route") for r in response.get_json()["message"]["registry"]["contributions"]]
    assert "/crm" in routes


def test_an_unreachable_site_still_gives_a_desktop():
    client, _services = unlocked(proxy=FakeProxy(down=True))
    assert app_names(client.get(BOOT)) == ["box-pilot", "box-harbor"]
    assert client.get("/desk").status_code == 502


def test_box_icons_are_remembered_by_box_gui_and_the_sites_by_the_site():
    client, services = unlocked()
    pin = {"region": "dock", "surface_ref": '{"app": "box-harbor"}', "hidden": 1}
    assert client.post(SAVE_PIN, json=pin).status_code == 200
    dock = [
        p["ref"]["app"] for p in client.get(BOOT).get_json()["message"]["placements"] if p["region"] == "dock"
    ]
    assert dock == ["box-pilot"]
    client.post(SAVE_PIN, json={"region": "dock", "surface_ref": '{"app": "erpnext"}', "hidden": 1})
    assert services["proxy"].calls[-1][3] == SAVE_PIN
    assert list(services["state"].pins) == ["dock:box-harbor"]


def test_encoded_paths_reach_the_site_unchanged():
    client, services = unlocked()
    client.get("/api/v2/document/GP%20Project?fields=%5B%22name%22%5D")
    assert services["proxy"].calls[-1][3] == "/api/v2/document/GP%20Project?fields=%5B%22name%22%5D"


def test_pilots_window_opens_signed_in_through_a_one_time_ticket():
    client, _services = unlocked()
    hop = client.get("/box-api/enter/pilot", base_url="http://localhost:9001").headers["Location"]
    assert hop.startswith("http://pilot.box.localhost:9001/_box-sign-in/pilot?ticket=")
    path = hop.removeprefix("http://pilot.box.localhost:9001")
    landed = client.get(path)
    assert landed.headers["Location"] == "http://pilot.box.localhost/"
    assert landed.headers["Set-Cookie"].startswith("sid=pilot-1; HttpOnly")
    assert "Set-Cookie" not in client.get(path).headers


def test_a_ticket_for_one_window_does_not_open_another():
    client, _services = unlocked()
    hop = client.get("/box-api/enter/pilot").headers["Location"]
    ticket = hop.split("ticket=")[1]
    assert "Set-Cookie" not in client.get(f"/_box-sign-in/harbor?ticket={ticket}").headers


def test_windows_need_an_unlocked_screen():
    client, _services = make()
    assert client.get("/box-api/enter/pilot").status_code == 401
    assert client.get("/osomething").status_code == 401


def test_harbors_own_page_opens_when_there_is_no_session_for_it():
    client, _services = unlocked()
    assert client.get("/box-api/enter/harbor").headers["Location"] == "http://harbor.box.localhost/"


def test_an_app_installed_later_shows_up_as_a_change():
    harbor = RunningHarbor()
    client, _services = unlocked(harbor=harbor)
    version = client.get(BOOT).get_json()["message"]["box_version"]
    assert client.get(f"/box-api/changes?version={version}").get_json()["data"]["boot"] is None
    harbor.apps = [{"name": "firefox", "ports": [5800]}]
    boot = client.get(f"/box-api/changes?version={version}").get_json()["data"]["boot"]
    assert "box-app-firefox" in [row["name"] for row in boot["registry"]["contributions"]]
    assert "box-app-firefox" in app_names(client.get(BOOT))


def test_the_desktop_reopens_from_memory_until_something_on_it_changes():
    client, services = unlocked()
    boots = lambda: [c[3] for c in services["proxy"].calls].count(BOOT)  # noqa: E731
    client.get(BOOT)
    client.get(BOOT)
    assert boots() == 1
    client.post("/api/method/frappe_os.os_core.recents.record_recent", json={})
    client.get(BOOT)
    assert boots() == 1
    client.post("/api/method/frappe_os.os_core.wallpapers.set_wallpaper", json={"name": "x"})
    client.get(BOOT)
    assert boots() == 2


def test_harbor_logos_are_served_as_images_only():
    client, _services = unlocked(harbor=RunningHarbor())
    logo = client.get("/box-api/harbor-logo/n8n")
    assert (logo.data, logo.headers["Content-Security-Policy"]) == (b"jpg", "sandbox")
    assert client.get("/box-api/harbor-logo/odd").status_code == 404
