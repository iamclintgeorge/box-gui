"""Reading from a site over the standard Frappe API."""

from __future__ import annotations

import json
import urllib.parse
from collections.abc import Callable

from box_gui.errors import BoxGUIError


class SiteApi:
    """`send(path)` performs a signed-in GET and returns the site's answer, or None when it is down."""

    def __init__(self, send: Callable):
        self.send = send

    def get(self, path: str, **params) -> bytes:
        if params:
            path += "?" + urllib.parse.urlencode({key: _encoded(value) for key, value in params.items()})
        answer = self.send(path)
        if answer is None or answer.status >= 500:
            raise BoxGUIError("site_unavailable", "The site did not answer.", 502)
        if answer.status != 200:
            raise BoxGUIError("site_refused", "The site refused the request.", answer.status)
        return answer.body

    def method(self, name: str, **params) -> dict:
        """The whole answer of a whitelisted method: most put it in `message`, some in `docs`."""
        return json.loads(self.get(f"/api/method/{name}", **params))

    def rows(self, doctype: str, fields: list[str], **params) -> list[dict]:
        return self.method(
            "frappe.client.get_list", doctype=doctype, fields=fields, limit_page_length=0, **params
        )["message"]


def _encoded(value: object) -> str:
    return value if isinstance(value, str) else json.dumps(value)
