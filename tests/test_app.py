import pytest

from box_gui.app import create_app
from box_gui.auth import SESSION_COOKIE, LoginResult, SessionSigner
from box_gui.settings import Settings


class FakeLogin:
    def __init__(self, result):
        self.result = result

    def verify(self, password, otp=""):
        return self.result if password == "right" else LoginResult(authenticated=False)


@pytest.fixture
def client():
    app = create_app(
        Settings(site="mysite1"), FakeLogin(LoginResult(authenticated=True)), SessionSigner("key", 3600)
    )
    return app.test_client()


def test_locked_by_default(client):
    assert client.get("/api/session").get_json() == {"data": {"unlocked": False}}
    response = client.get("/api/apps")
    assert response.status_code == 401
    assert response.get_json()["error"]["code"] == "locked"


def test_unlock_sets_a_strict_http_only_cookie_and_opens_the_api(client):
    response = client.post("/api/session", json={"password": "right"})
    assert response.get_json()["data"]["unlocked"] is True
    cookie = response.headers["Set-Cookie"]
    assert SESSION_COOKIE in cookie and "HttpOnly" in cookie and "SameSite=Strict" in cookie
    apps = client.get("/api/apps").get_json()["data"]
    assert [app["id"] for app in apps] == ["pilot", "harbor", "site:mysite1"]


def test_wrong_password_stays_locked(client):
    response = client.post("/api/session", json={"password": "wrong"})
    assert response.get_json()["data"]["unlocked"] is False
    assert "Set-Cookie" not in response.headers
    assert client.get("/api/apps").status_code == 401


def test_lock_clears_the_session(client):
    client.post("/api/session", json={"password": "right"})
    client.delete("/api/session", json={})
    assert client.get("/api/apps").status_code == 401


def test_writes_must_be_json(client):
    response = client.post("/api/session", data="password=right")
    assert response.status_code == 415
