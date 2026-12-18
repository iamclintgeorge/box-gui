"""Signing a site session out when the screen locks."""

from __future__ import annotations

from box_gui.http import request_json


class Sites:
    """Reaches every site through the bench's web server, picking the site by header."""

    def __init__(self, api_url: str):
        self.api_url = api_url.rstrip("/")

    def logout(self, site: str, sid: str) -> None:
        request_json(
            "POST",
            f"{self.api_url}/api/method/logout",
            {},
            {"X-Frappe-Site-Name": site, "Cookie": f"sid={sid}"},
        )
