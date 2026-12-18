"""JSON over HTTP to the services on this box (Pilot, the sites, Harbor), with plain urllib."""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from http.cookies import SimpleCookie

from box_gui.errors import BoxGUIError


def request_json(
    method: str, url: str, body: dict | None = None, headers: dict | None = None, timeout: float = 10.0
) -> tuple[int, object, dict]:
    """(status, headers, JSON body). A service that cannot be reached is a 503 BoxGUIError."""
    request = urllib.request.Request(
        url,
        data=None if body is None else json.dumps(body).encode(),
        method=method,
        headers={"Content-Type": "application/json", "Accept": "application/json", **(headers or {})},
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.status, response.headers, _json(response.read())
    except urllib.error.HTTPError as error:
        return error.code, error.headers, _json(error.read())
    except (urllib.error.URLError, TimeoutError):
        raise BoxGUIError("service_unavailable", f"Couldn't reach {url.split('/api')[0]}.", 503) from None


def cookie_from(headers: object, name: str) -> str | None:
    """A cookie's value from a response's Set-Cookie headers."""
    cookie = SimpleCookie()
    for header in headers.get_all("Set-Cookie") or []:
        cookie.load(header)
    return cookie[name].value if name in cookie else None


def _json(raw: bytes) -> dict | list:
    try:
        payload = json.loads(raw or b"{}")
    except json.JSONDecodeError:
        return {}
    return payload if isinstance(payload, dict | list) else {}
