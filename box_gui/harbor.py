"""Harbor's API: signed in with the same Pilot admin password, it lists the apps Harbor runs."""

from __future__ import annotations

from box_gui.http import cookie_from, request_json

HARBOR_COOKIE = "harbor_sid"


class Harbor:
    def __init__(self, api_url: str):
        self.api_url = api_url.rstrip("/")

    def login(self, password: str) -> str | None:
        """Harbor's session cookie, or None when Harbor is not running or refuses the password."""
        status, headers, payload = request_json(
            "POST", f"{self.api_url}/api/v1/session", {"password": password}
        )
        if status >= 400 or not (payload.get("data") or {}).get("authenticated"):
            return None
        return cookie_from(headers, HARBOR_COOKIE)

    def web_apps(self, harbor_sid: str) -> list[dict]:
        """Running apps that serve a web page: the ones a window can show."""
        _status, _headers, payload = request_json(
            "GET", f"{self.api_url}/api/v1/deployments", headers={"Cookie": f"{HARBOR_COOKIE}={harbor_sid}"}
        )
        deployments = payload.get("data") if isinstance(payload, dict) else None
        return [
            app
            for app in deployments or []
            if isinstance(app, dict) and app.get("status") == "running" and app.get("proxy_port")
        ]

    def logout(self, harbor_sid: str) -> None:
        request_json(
            "DELETE", f"{self.api_url}/api/v1/session", {}, {"Cookie": f"{HARBOR_COOKIE}={harbor_sid}"}
        )
