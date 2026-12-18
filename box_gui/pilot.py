"""Pilot's admin API, used with the session the unlock holds: a site login for each site window."""

from __future__ import annotations

import urllib.parse

from box_gui.errors import BoxGUIError
from box_gui.http import request_json


class PilotAdmin:
    def __init__(self, admin_url: str):
        self.admin_url = admin_url.rstrip("/")

    def site_session(self, pilot_sid: str, site: str) -> str:
        """A fresh Administrator session on `site`, from Pilot's one-time login link."""
        status, _headers, payload = request_json(
            "POST",
            f"{self.admin_url}/api/v1/sites/{urllib.parse.quote(site)}/login",
            {},
            {"Cookie": f"sid={pilot_sid}"},
        )
        url = payload.get("url") if isinstance(payload, dict) else None
        if status >= 400 or not url:
            raise BoxGUIError("site_login_failed", f"Pilot couldn't sign in to {site}.", 502)
        sid = urllib.parse.parse_qs(urllib.parse.urlparse(url).query).get("sid", [""])[0]
        if not sid:
            raise BoxGUIError("site_login_failed", f"Pilot's login link for {site} carried no session.", 502)
        return sid

    def version(self, pilot_sid: str | None) -> str | None:
        _status, _headers, payload = request_json(
            "GET", f"{self.admin_url}/api/v1/cli-updates", headers={"Cookie": f"sid={pilot_sid}"}
        )
        return payload.get("current_version") if isinstance(payload, dict) else None

    def metrics(self, pilot_sid: str | None) -> dict:
        """The machine's processor, memory and disk use, as Pilot's own dashboard shows them."""
        payload = self._ask(pilot_sid, "GET", "stats/metrics")
        return {
            "cpu_percent": payload.get("cpu_percent"),
            "memory": {"used": payload.get("memory_used"), "total": payload.get("memory_total")},
            "disk": {"used": payload.get("disk_used"), "total": payload.get("disk_total")},
        }

    def updates(self, pilot_sid: str | None, check: bool = False) -> dict:
        """What can be updated. Without `check` this is what the last check found."""
        paths = ("cli-update-checks", "app-update-checks") if check else ("cli-updates", "app-updates")
        pilot, apps = (
            self._ask(pilot_sid, "POST" if check else "GET", path, timeout=90 if check else 10)
            for path in paths
        )
        return {
            "pilot": bool(pilot.get("update_available")),
            "apps": [app["name"] for app in apps.get("apps") or [] if app.get("commits_behind")],
        }

    def notifications(self, pilot_sid: str | None) -> list[dict]:
        rows = self._ask(pilot_sid, "GET", "notifications?limit=30").get("data") or []
        kept = ("name", "title", "message", "severity", "category", "created_at", "is_read")
        return [{key: row.get(key) for key in kept} for row in rows]

    def read_notifications(self, pilot_sid: str | None, name: str | None = None) -> None:
        path = f"notifications/{urllib.parse.quote(name, safe='')}/read" if name else "notifications/read-all"
        self._ask(pilot_sid, "POST", path)

    def _ask(self, pilot_sid: str | None, method: str, path: str, timeout: float = 10) -> dict:
        status, _headers, payload = request_json(
            method,
            f"{self.admin_url}/api/v1/{path}",
            {} if method == "POST" else None,
            {"Cookie": f"sid={pilot_sid}"},
            timeout=timeout,
        )
        if status >= 400 or not isinstance(payload, dict):
            raise BoxGUIError("pilot_failed", "Pilot couldn't answer that.", 502)
        return payload

    def sites(self, pilot_sid: str) -> list[dict]:
        """The bench's sites, with the apps each has installed."""
        status, _headers, payload = request_json(
            "GET", f"{self.admin_url}/api/v1/sites", headers={"Cookie": f"sid={pilot_sid}"}
        )
        if status >= 400 or not isinstance(payload, list):
            raise BoxGUIError("sites_unavailable", "Pilot couldn't list the sites.", 502)
        return [
            {"name": site["name"], "apps": site.get("active_apps") or []}
            for site in payload
            if site.get("exists", True)
        ]
