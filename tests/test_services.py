from email.message import Message
from unittest import mock

import pytest

from box_gui.auth import PilotLogin
from box_gui.errors import BoxGUIError
from box_gui.harbor import Harbor
from box_gui.pilot import PilotAdmin
from box_gui.proxy import SiteProxy
from box_gui.vault import Unlock, Vault


def headers(*cookies):
    message = Message()
    for cookie in cookies:
        message["Set-Cookie"] = cookie
    return message


def test_vault_holds_and_forgets_an_unlock():
    vault = Vault()
    key = vault.add(Unlock(pilot_sid="p"))
    assert vault.get(key).pilot_sid == "p"
    assert vault.pop(key).pilot_sid == "p"
    assert vault.get(key) is None
    assert vault.get(None) is None


def test_pilot_site_session_comes_from_the_login_link():
    link = {"url": "http://mysite1.local/?sid=site-session"}
    with mock.patch("box_gui.pilot.request_json", return_value=(201, headers(), link)) as request:
        assert PilotAdmin("http://pilot").site_session("pilot-session", "mysite1") == "site-session"
    method, url, _body, extra = request.call_args.args
    assert (method, url, extra) == (
        "POST",
        "http://pilot/api/v1/sites/mysite1/login",
        {"Cookie": "sid=pilot-session"},
    )


def test_pilot_refusing_a_site_login_is_an_error():
    with (
        mock.patch("box_gui.pilot.request_json", return_value=(503, headers(), {})),
        pytest.raises(BoxGUIError),
    ):
        PilotAdmin("http://pilot").site_session("pilot-session", "mysite1")


def test_pilot_lists_existing_sites_with_their_apps():
    sites = [{"name": "a", "active_apps": ["frappe", "crm"]}, {"name": "gone", "exists": False}]
    with mock.patch("box_gui.pilot.request_json", return_value=(200, headers(), sites)):
        assert PilotAdmin("http://pilot").sites("p") == [{"name": "a", "apps": ["frappe", "crm"]}]


def test_pilot_updates_name_only_what_is_behind():
    answers = [
        (200, headers(), {"update_available": True}),
        (
            200,
            headers(),
            {"apps": [{"name": "crm", "commits_behind": 2}, {"name": "hr", "commits_behind": 0}]},
        ),
    ]
    with mock.patch("box_gui.pilot.request_json", side_effect=answers) as request:
        assert PilotAdmin("http://pilot").updates("p") == {"pilot": True, "apps": ["crm"]}
    assert request.call_args.args[1] == "http://pilot/api/v1/app-updates"


def test_pilot_marks_one_or_all_notifications_read():
    with mock.patch("box_gui.pilot.request_json", return_value=(204, headers(), {})) as request:
        PilotAdmin("http://pilot").read_notifications("p", "a/b")
        assert request.call_args.args[:2] == ("POST", "http://pilot/api/v1/notifications/a%2Fb/read")
        PilotAdmin("http://pilot").read_notifications("p")
        assert request.call_args.args[1] == "http://pilot/api/v1/notifications/read-all"


def test_the_proxy_signs_requests_in_and_keeps_site_cookies_away():
    sent = {}

    class FakeConnection:
        def __init__(self, host, port, timeout):
            sent["target"] = (host, port)

        def request(self, method, path, body=None, headers=None):
            sent.update(method=method, path=path, headers=headers)

        def getresponse(self):
            response = mock.Mock(status=200)
            response.read.return_value = b"ok"
            response.getheaders.return_value = [
                ("Content-Type", "text/plain"),
                ("Set-Cookie", "sid=x"),
                ("Set-Cookie", "user_id=Administrator"),
            ]
            return response

        def close(self):
            pass

    with mock.patch("box_gui.proxy.http.client.HTTPConnection", FakeConnection):
        upstream = SiteProxy("http://127.0.0.1:8000").forward(
            "mysite1",
            "sid1",
            "GET",
            "/api/x?y=1",
            {"Cookie": "box_gui_sid=z", "X-Frappe-CSRF-Token": "t", "Host": "box.localhost"},
            b"",
        )
    assert sent["target"] == ("127.0.0.1", 8000)
    assert sent["headers"]["Cookie"] == "sid=sid1"
    assert sent["headers"]["X-Frappe-Site-Name"] == "mysite1"
    assert sent["headers"]["Host"] == "box.localhost"
    assert sent["headers"]["X-Frappe-CSRF-Token"] == "t"
    assert upstream.headers == [("Content-Type", "text/plain"), ("Set-Cookie", "user_id=Administrator")]


def test_harbor_login_is_reused_for_a_while_and_a_refusal_is_none():
    ok = (200, headers("harbor_sid=h1; Path=/"), {"data": {"authenticated": True}})
    harbor = Harbor("http://harbor")
    with mock.patch("box_gui.harbor.request_json", return_value=ok) as request:
        assert (harbor.login("secret"), harbor.login("secret")) == ("h1", "h1")
        assert request.call_count == 1
    with mock.patch("box_gui.harbor.request_json", return_value=(429, headers(), {"errors": []})):
        assert Harbor("http://harbor").login("secret") is None


def test_harbor_without_desktop_addresses_is_reported_once(caplog):
    deployments = {"data": [{"name": "immich", "status": "running", "proxy_port": 2283, "desktop_url": None}]}
    harbor = Harbor("http://harbor")
    with mock.patch("box_gui.harbor.request_json", return_value=(200, headers(), deployments)):
        assert (harbor.web_apps("h1"), harbor.web_apps("h1")) == ([], [])
    assert [record.message for record in caplog.records if "desktop_domain" in record.message] != []
    assert len(caplog.records) == 1


def test_harbor_web_apps_have_a_name_or_answer_on_their_port():
    deployments = {
        "data": [
            {"name": "immich", "status": "running", "proxy_port": 2283, "ports": []},
            {"name": "firefox", "status": "running", "proxy_port": 0, "ports": [5800]},
            {"name": "db", "status": "running", "proxy_port": 0, "ports": [5432]},
            {"name": "worker", "status": "running", "proxy_port": 0, "ports": []},
            {"name": "n8n", "status": "stopped", "proxy_port": 0, "ports": [5678]},
        ]
    }
    for app in deployments["data"]:
        app["desktop_url"] = f"http://{app['name']}.box.localhost/"
    with (
        mock.patch("box_gui.harbor.request_json", return_value=(200, headers(), deployments)),
        mock.patch("box_gui.harbor.answers_http", side_effect=lambda port: port == 5800),
    ):
        assert [app["name"] for app in Harbor("http://harbor").web_apps("h1")] == ["immich", "firefox"]


def test_only_pilot_saying_so_ends_the_session():
    def answer(status, payload):
        return mock.patch("box_gui.auth.request_json", return_value=(status, headers(), payload))

    login = PilotLogin("http://pilot")
    with answer(200, {"authenticated": True}):
        assert login.is_signed_in("p")
    with answer(503, {"error": {}}):
        assert login.is_signed_in("p")
    with answer(200, {"authenticated": False}):
        assert not login.is_signed_in("p")


def test_versions_come_from_each_service():
    with mock.patch("box_gui.pilot.request_json", return_value=(200, headers(), {"current_version": "v1"})):
        assert PilotAdmin("http://pilot").version("p") == "v1"
    agent = {"data": {"agent_version": "0.1.0"}}
    with mock.patch("box_gui.harbor.request_json", return_value=(200, headers(), agent)):
        assert Harbor("http://harbor").version("h") == "0.1.0"
    with mock.patch("box_gui.harbor.request_json", return_value=(401, headers(), {"errors": []})):
        assert Harbor("http://harbor").version(None) is None
