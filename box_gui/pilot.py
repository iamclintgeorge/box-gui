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
