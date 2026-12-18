"""Harbor's API: signed in with the same Pilot admin password, it lists the apps Harbor runs."""

from __future__ import annotations

import http.client
import logging
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from box_gui.errors import BoxGUIError
from box_gui.http import cookie_from, request_json

log = logging.getLogger(__name__)
HARBOR_COOKIE = "harbor_sid"
REUSE_SECONDS = 600
NO_DESKTOP_APPS = {"apps": [], "in_use": False}


class Harbor:
    def __init__(self, api_url: str):
        self.api_url = api_url.rstrip("/")
        self._answered: set[tuple] = set()
        self._warned = False
        self._sid: str | None = None
        self._signed_in_at = 0.0

    def login(self, password: str) -> str | None:
        """Harbor's session cookie, or None when Harbor refuses the password. Harbor has Pilot check
        it, and Pilot allows five checks a minute, so a recent session is used again: Box GUI only
        asks after Pilot accepted the same password."""
        if self._sid and time.monotonic() - self._signed_in_at < REUSE_SECONDS:
            return self._sid
        status, headers, payload = request_json(
            "POST", f"{self.api_url}/api/v1/session", {"password": password}
        )
        if status >= 400 or not (payload.get("data") or {}).get("authenticated"):
            return None
        self._sid, self._signed_in_at = cookie_from(headers, HARBOR_COOKIE), time.monotonic()
        return self._sid

    def version(self, harbor_sid: str | None) -> str | None:
        _status, _headers, payload = request_json(
            "GET", f"{self.api_url}/api/v1/agent", headers={"Cookie": f"{HARBOR_COOKIE}={harbor_sid}"}
        )
        info = payload.get("data") if isinstance(payload, dict) else None
        return info.get("agent_version") if isinstance(info, dict) else None

    def web_apps(self, harbor_sid: str) -> list[dict]:
        """Running apps that serve a web page: the ones a window can show."""
        _status, _headers, payload = request_json(
            "GET", f"{self.api_url}/api/v1/deployments", headers={"Cookie": f"{HARBOR_COOKIE}={harbor_sid}"}
        )
        deployments = payload.get("data") if isinstance(payload, dict) else None
        running = [
            app for app in deployments or [] if isinstance(app, dict) and app.get("status") == "running"
        ]
        running = self._with_address(running)
        if not running:
            return []
        with ThreadPoolExecutor(max_workers=8) as pool:
            return [
                app for app, is_web in zip(running, pool.map(self.is_web_app, running), strict=True) if is_web
            ]

    def _with_address(self, apps: list[dict]) -> list[dict]:
        """Only Harbor knows an app's address. Without one the app can't open, so say why, once."""
        found = [app for app in apps if app.get("desktop_url")]
        if apps and not found and not self._warned:
            log.warning(
                "Harbor gives no address for this screen. "
                "Set desktop_domain under [routing] in its harbor.toml."
            )
            self._warned = True
        return found

    def is_web_app(self, app: dict) -> bool:
        """Served by name through nginx, or answering HTTP on its own port. Asked until it answers
        once: an app that is still starting joins the desktop when it is ready."""
        if app.get("proxy_port"):
            return True
        if not app.get("ports"):
            return False
        key = (app.get("name"), app["ports"][0], app.get("updated_at"))
        if key not in self._answered and answers_http(app["ports"][0]):
            self._answered.add(key)
        return key in self._answered

    def desktop_apps(self, harbor_sid: str) -> dict:
        """Programs Harbor can open on the box's own screen, and whether somebody is using that screen.
        An older Harbor has none."""
        status, _headers, payload = self._call("GET", "/desktop/apps", harbor_sid)
        return payload["data"] if status == 200 else NO_DESKTOP_APPS

    def open_desktop_app(self, harbor_sid: str, name: str) -> dict:
        path = f"/desktop/apps/{urllib.parse.quote(name, safe='')}/open"
        status, _headers, payload = self._call("POST", path, harbor_sid, {})
        if status >= 400:
            message = next((error.get("message") for error in payload.get("errors") or []), None)
            raise BoxGUIError("open_failed", message or "Harbor couldn't open this app.", status)
        return payload["data"]

    def hide_desktop_apps(self, harbor_sid: str) -> list[dict]:
        return self._call("POST", "/desktop/hide", harbor_sid, {})[2].get("data") or []

    def close_desktop_apps(self) -> None:
        """Needs no session: the screen also locks because the session ended."""
        self._call("POST", "/desktop/close", None, {})

    def desktop_logo(self, harbor_sid: str, name: str) -> bytes | None:
        logo = self._image(harbor_sid, f"/desktop/apps/{urllib.parse.quote(name, safe='')}/logo")
        return logo[1] if logo else None

    def logo(self, harbor_sid: str, app_id: str) -> tuple[str, bytes] | None:
        """An app store app's logo, as (content type, image)."""
        return self._image(harbor_sid, f"/catalog/apps/{urllib.parse.quote(app_id, safe='')}/logo")

    def _call(self, method: str, path: str, harbor_sid: str | None, body: dict | None = None) -> tuple:
        headers = {"Cookie": f"{HARBOR_COOKIE}={harbor_sid}"} if harbor_sid else {}
        status, response_headers, payload = request_json(
            method, f"{self.api_url}/api/v1{path}", body, headers=headers
        )
        return status, response_headers, payload if isinstance(payload, dict) else {}

    def _image(self, harbor_sid: str, path: str) -> tuple[str, bytes] | None:
        url = f"{self.api_url}/api/v1{path}"
        request = urllib.request.Request(url, headers={"Cookie": f"{HARBOR_COOKIE}={harbor_sid}"})
        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                return response.headers.get("Content-Type", ""), response.read()
        except OSError:
            return None


def answers_http(port: int) -> bool:
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=1.5)
    try:
        connection.request("GET", "/")
        connection.getresponse()
        return True
    except (OSError, http.client.HTTPException):
        return False
    finally:
        connection.close()
