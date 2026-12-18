import base64
import json
import tempfile
from pathlib import Path

from box_gui import __version__
from box_gui.app import create_app
from box_gui.app_icons import AppIcons
from box_gui.auth import SESSION_COOKIE, LoginResult, SessionSigner
from box_gui.errors import BoxGUIError
from box_gui.proxy import Upstream
from box_gui.settings import Settings
from box_gui.state import State
from box_gui.vault import Vault
from box_gui.wallpapers import Wallpapers
from tests.site_data import CARD_LINKS, CARDS, DESK_PAGE, DOCTYPES


class FakeLogin:
    def __init__(self):
        self.revoked = []
        self.signed_in = True

    def verify(self, password, otp=""):
        if password == "right":
            return LoginResult(authenticated=True, pilot_sid="pilot-1")
        return LoginResult(authenticated=False)

    def is_signed_in(self, sid):
        return self.signed_in

    def revoke(self, sid):
        self.revoked.append(sid)


class FakePilot:
    def __init__(self):
        self.logins = 0
        self.read = []

    def metrics(self, pilot_sid):
        return {"cpu_percent": 12, "memory": {"used": 1, "total": 2}, "disk": {"used": 1, "total": 4}}

    def notifications(self, pilot_sid):
        return [{"name": "n1", "title": "Backup failed", "is_read": False}]

    def read_notifications(self, pilot_sid, name=None):
        self.read.append(name)

    def site_session(self, pilot_sid, site):
        self.logins += 1
        return f"site-{self.logins}"

    def sites(self, pilot_sid):
        return [{"name": "mysite1", "apps": ["frappe"]}, {"name": "other", "apps": ["frappe"]}]

    def version(self, pilot_sid):
        return "v1.0.0"


class FakeHarbor:
    def close_desktop_apps(self):
        raise BoxGUIError("service_unavailable", "Harbor is down.", 503)

    def login(self, password):
        raise BoxGUIError("service_unavailable", "Harbor is down.", 503)

    def version(self, sid):
        raise BoxGUIError("service_unavailable", "Harbor is down.", 503)


class RunningHarbor:
    def __init__(self):
        self.apps = []
        self.on_screen = []
        self.calls = []

    def login(self, password):
        return "harbor-1"

    def web_apps(self, sid):
        return self.apps

    def desktop_apps(self, sid):
        return {"apps": self.on_screen, "in_use": True}

    def open_desktop_app(self, sid, name):
        self.calls.append(("open", sid, name))
        return {"name": name, "running": True}

    def close_desktop_apps(self):
        self.calls.append(("close",))

    def logo(self, sid, app_id):
        return {"n8n": ("image/jpeg", b"jpg"), "odd": ("text/html", b"<script>")}.get(app_id)


class FakeProxy:
    """Answers like the site: Desk's page and the lists behind it; `site-1` expires when asked."""

    def __init__(self, expire_first=False, has_desk=True, down=False):
        self.expire_first = expire_first
        self.has_desk = has_desk
        self.down = down
        self.calls = []

    def forward(self, site, sid, method, path, headers, body):
        self.calls.append((site, sid, method, path))
        if self.down:
            raise ConnectionRefusedError("down")
        if self.expire_first and sid == "site-1":
            return Upstream(403, [], b'{"exc_type": "SessionExpired"}')
        if path == "/desk" and self.has_desk:
            return Upstream(200, [], DESK_PAGE.encode())
        for part, data in self.answers().items():
            if part in path:
                return Upstream(200, [], json.dumps(data).encode())
        return Upstream(200, [("Content-Type", "text/plain")], f"{site} {path}".encode())

    def answers(self):
        crm = {"name": "crm", "title": "CRM", "route": "/crm", "logo": "/assets/crm/logo.svg"}
        meta = {"name": "ToDo", "module": "Desk", "fields": []}
        return {
            "frappe.apps.get_apps": {"message": [crm]},
            "get_list?doctype=DocType": {"message": DOCTYPES},
            "get_list?doctype=Workspace+Number+Card": {"message": CARD_LINKS},
            "get_list?doctype=Number+Card": {"message": CARDS},
            "getdoctype?doctype=ToDo": {"docs": [meta]},
        }


def make(site="mysite1", proxy=None, harbor=None):
    folder = Path(tempfile.mkdtemp())
    services = {
        "login": FakeLogin(),
        "sessions": SessionSigner("key", 3600),
        "vault": Vault(),
        "pilot": FakePilot(),
        "harbor": harbor or FakeHarbor(),
        "proxy": proxy or FakeProxy(),
        "state": State(str(folder / "state.json"), site),
        "wallpapers": Wallpapers(folder / "photos", folder / "uploads"),
        "app_icons": AppIcons(folder / "app-icons"),
        "background": lambda task: task() if task.__name__ == "close" else None,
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
    assert client.get("/api/method/box_gui.boot").status_code == 401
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
    assert app_names(client.get("/api/method/box_gui.boot")) == [
        "box-pilot",
        "box-harbor",
        "frappe",
        "gameplan",
    ]


def test_without_a_default_site_the_desktop_has_the_box_apps_alone():
    client, services = unlocked(site="")
    assert app_names(client.get("/api/method/box_gui.boot")) == ["box-pilot", "box-harbor"]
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
        {"name": "mysite1"},
        {"name": "other"},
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


BOOT = "/api/method/box_gui.boot"
SAVE_PLACEMENT = "/api/method/box_gui.save_placement"


def test_a_site_whose_desk_cannot_be_read_shows_its_apps_as_framed_windows():
    client, _services = unlocked(proxy=FakeProxy(has_desk=False))
    response = client.get(BOOT)
    assert app_names(response) == ["box-pilot", "box-harbor", "crm"]
    routes = [r["payload"].get("route") for r in response.get_json()["message"]["registry"]["contributions"]]
    assert "/crm" in routes


def test_an_unreachable_site_still_gives_a_desktop():
    client, _services = unlocked(proxy=FakeProxy(down=True))
    assert app_names(client.get(BOOT)) == ["box-pilot", "box-harbor"]
    assert client.get("/desk").status_code == 502


def test_icons_are_remembered_by_box_gui_and_nothing_is_written_to_the_site():
    client, services = unlocked()
    for app in ("box-harbor", "gameplan"):
        pin = {"region": "dock", "surface_ref": json.dumps({"app": app}), "hidden": 1}
        assert client.post(SAVE_PLACEMENT, json=pin).status_code == 200
    placements = client.get(BOOT).get_json()["message"]["placements"]
    assert [p["ref"]["app"] for p in placements if p["region"] == "dock"] == ["box-pilot", "frappe"]
    assert {method for _site, _sid, method, _path in services["proxy"].calls} == {"GET"}
    client.post("/api/method/box_gui.delete_placement", json=pin)
    placements = client.get(BOOT).get_json()["message"]["placements"]
    assert "gameplan" in [p["ref"]["app"] for p in placements if p["region"] == "dock"]
    assert client.post(SAVE_PLACEMENT, json={"region": "dock", "surface_ref": "oops"}).status_code == 400
    assert client.post(SAVE_PLACEMENT, data=pin).status_code == 415


def test_doctypes_are_described_found_and_refused():
    client, _services = unlocked()
    call = lambda name, **q: client.get(f"/api/method/box_gui.{name}", query_string=q)  # noqa: E731
    assert call("get_doctype_meta", doctype="ToDo").get_json()["message"]["can_create"] is True
    assert call("get_doctype_meta", doctype="Secret").status_code == 404
    envelope = call("resolve_doctype", doctype="ToDo").get_json()["message"]
    assert {row["target"] for row in envelope["contributions"]} == {"ToDo"}
    assert call("resolve_doctype", doctype="Secret").get_json() == {"message": None}
    assert call("search_doctypes", text="todo").get_json() == {"message": ["ToDo"]}


def test_a_wallpaper_is_uploaded_chosen_and_deleted():
    client, _services = unlocked()
    post = lambda method, **body: client.post(f"/api/method/box_gui.{method}", json=body)  # noqa: E731
    image = base64.b64encode(b"RIFF\x00\x00\x00\x00WEBPdata").decode()
    mine = post("upload_wallpaper", label="Beach", image=image, thumbnail=image).get_json()["message"]
    assert client.get(mine["image"]).data.startswith(b"RIFF")
    assert post("set_wallpaper", name=mine["name"]).status_code == 200
    assert client.get(BOOT).get_json()["message"]["wallpaper"] == mine["name"]
    assert post("set_wallpaper", name="nope").status_code == 404
    assert post("delete_wallpaper", name="duotone").status_code == 403
    assert post("delete_wallpaper", name=mine["name"]).status_code == 200
    assert client.get(mine["image"]).status_code == 404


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
    harbor.apps = [{"name": "firefox", "ports": [5800], "desktop_url": "http://firefox.box.localhost:5800/"}]
    boot = client.get(f"/box-api/changes?version={version}").get_json()["data"]["boot"]
    assert "box-app-firefox" in [row["name"] for row in boot["registry"]["contributions"]]
    assert "box-app-firefox" in app_names(client.get(BOOT))


def test_the_desktop_reopens_from_memory():
    client, services = unlocked()
    client.get(BOOT)
    client.get(BOOT)
    assert [path for _site, _sid, _method, path in services["proxy"].calls].count("/desk") == 1


def test_harbor_logos_are_served_as_images_only():
    client, _services = unlocked(harbor=RunningHarbor())
    logo = client.get("/box-api/harbor-logo/n8n")
    assert (logo.data, logo.headers["Content-Security-Policy"]) == (b"jpg", "sandbox")
    assert client.get("/box-api/harbor-logo/odd").status_code == 404


CHANGES = "/box-api/changes?version="


def test_the_open_desktop_locks_when_pilot_ends_the_session():
    client, services = unlocked()
    assert client.get(CHANGES).status_code == 200
    services["login"].signed_in = False
    response = client.get(CHANGES)
    assert (response.status_code, response.get_json()["error"]["code"]) == (401, "locked")
    assert client.get("/box-api/session").get_json()["data"]["unlocked"] is False


class SignedOutProxy(FakeProxy):
    """The site ended session `site-1`. Its login page answers 200 to a guest, as Frappe's does."""

    def forward(self, site, sid, method, path, headers, body):
        if sid == "site-1" and "get_logged_user" in path:
            return Upstream(403, [], b"{}")
        if path.startswith("/login"):
            self.login_sid = sid
        return super().forward(site, sid, method, path, headers, body)


def test_a_window_sent_to_the_sites_login_page_is_signed_in_again():
    proxy = SignedOutProxy()
    client, _services = unlocked(proxy=proxy)
    assert client.get("/login?redirect-to=/g").status_code == 200
    assert proxy.login_sid == "site-2"


def test_versions_leave_out_a_part_that_is_down():
    client, _services = unlocked()
    assert client.get("/box-api/versions").get_json()["data"] == [
        {"name": "Box GUI", "version": __version__},
        {"name": "Pilot", "version": "v1.0.0"},
        {"name": "Harbor", "version": None},
    ]


SET_ICON = "/api/method/box_gui.set_app_icon"
PNG = base64.b64encode(b"\x89PNG\r\n\x1a\ndata").decode()


def app_payload(client, app):
    rows = client.get(BOOT).get_json()["message"]["registry"]["contributions"]
    return next(row["payload"] for row in rows if row["type"] == "app" and row["name"] == app)


def test_an_app_gets_its_own_icon_and_the_original_back():
    client, services = unlocked()
    original = app_payload(client, "frappe")
    first = client.post(SET_ICON, json={"app": "frappe", "image": PNG}).get_json()["message"]["logo"]
    second = client.post(SET_ICON, json={"app": "frappe", "image": PNG}).get_json()["message"]["logo"]
    shown = app_payload(client, "frappe")
    assert (shown["logo"], shown["defaultLogo"]) == (second, original["logo"])
    assert client.get(second).data.startswith(b"\x89PNG")
    assert client.get(first).status_code == 404
    client.post(SET_ICON, json={"app": "frappe"})
    assert app_payload(client, "frappe") == original
    assert list(services["app_icons"].folder.iterdir()) == []


def test_icons_are_png_images_of_apps_on_the_desktop():
    client, _services = unlocked()
    svg = base64.b64encode(b"<svg>").decode()
    assert client.post(SET_ICON, json={"app": "frappe", "image": svg}).status_code == 400
    assert client.post(SET_ICON, json={"app": "nope", "image": PNG}).status_code == 404
    assert client.post(SET_ICON, data={"app": "frappe"}).status_code == 415


def test_native_apps_join_the_desktop_and_open_through_harbor():
    harbor = RunningHarbor()
    harbor.on_screen = [{"name": "firefox", "title": "Firefox", "running": False}]
    client, _services = unlocked(harbor=harbor)
    assert "box-native-firefox" in app_names(client.get("/api/method/box_gui.boot"))
    assert client.post("/box-api/native-apps/firefox/open", json={}).status_code == 200
    assert harbor.calls[-1] == ("open", "harbor-1", "firefox")


def test_locking_closes_native_apps_also_when_the_unlock_has_already_ended():
    harbor = RunningHarbor()
    client, _services = unlocked(harbor=harbor)
    harbor.calls.clear()
    assert client.get("/box-api/session").json["data"]["unlocked"] is True
    assert harbor.calls == []
    client.delete("/box-api/session", json={})
    assert harbor.calls == [("close",)]
    client.get("/box-api/session")
    assert harbor.calls == [("close",)] * 2
    assert client.post("/box-api/native-apps/firefox/open", json={}).status_code == 401


def test_list_views_are_saved_by_name_for_each_doctype():
    client, _services = unlocked()

    def save(name, layout, doctype="ToDo"):
        body = {"doctype": doctype, "name": name, "layout": layout}
        return client.post("/api/method/box_gui.save_view", json=body)

    save("Mine", {"sort": [1]})
    save("Urgent", {"sort": []})
    save("Mine", {"sort": [2]})
    assert save("  ", {}).status_code == 400
    views = client.get("/api/method/box_gui.get_views?doctype=ToDo").get_json()["message"]
    assert views == [{"name": "Mine", "layout": {"sort": [2]}}, {"name": "Urgent", "layout": {"sort": []}}]
    assert client.get("/api/method/box_gui.get_views?doctype=User").get_json()["message"] == []
    left = client.post("/api/method/box_gui.delete_view", json={"doctype": "ToDo", "name": "Mine"})
    assert [view["name"] for view in left.get_json()["message"]] == ["Urgent"]
