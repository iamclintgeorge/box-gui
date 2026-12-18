"""Pass the desktop's requests through to the default site, signed in with the session Box GUI holds.

The desktop's native windows call the site's API at the same origin (`/api`, `/assets`, `/files`),
and the site's session cookie stays on the server. Its other cookies (`user_id`, `full_name`, …) do
reach the browser: an app's own frontend reads them to know who is signed in.
"""

from __future__ import annotations

import http.client
import urllib.parse
from dataclasses import dataclass

# Headers that belong to one connection, plus the ones Box GUI sets itself. The browser's Host is
# kept (the site is picked by header), so a redirect the site writes stays at Box GUI's address.
SKIPPED_REQUEST = {
    "cookie",
    "connection",
    "keep-alive",
    "content-length",
    "transfer-encoding",
    "upgrade",
}
SKIPPED_RESPONSE = {"connection", "keep-alive", "transfer-encoding", "content-length"}


@dataclass(frozen=True)
class Upstream:
    status: int
    headers: list[tuple[str, str]]
    body: bytes


class SiteProxy:
    def __init__(self, api_url: str, timeout: float = 120.0):
        parsed = urllib.parse.urlparse(api_url)
        self.host = parsed.hostname or "127.0.0.1"
        self.port = parsed.port or 80
        self.timeout = timeout

    def forward(
        self, site: str, sid: str, method: str, path: str, headers: dict, body: bytes | None
    ) -> Upstream:
        """One request to `site` as the session `sid`. `path` includes the query string."""
        outgoing = {key: value for key, value in headers.items() if key.lower() not in SKIPPED_REQUEST}
        outgoing |= {"X-Frappe-Site-Name": site, "Cookie": f"sid={sid}"}
        connection = http.client.HTTPConnection(self.host, self.port, timeout=self.timeout)
        try:
            connection.request(method, path, body=body or None, headers=outgoing)
            response = connection.getresponse()
            payload = response.read()
            kept = [(key, value) for key, value in response.getheaders() if is_passed_on(key, value)]
            return Upstream(response.status, kept, payload)
        finally:
            connection.close()


def is_passed_on(header: str, value: str) -> bool:
    """Whether the browser gets this response header: not the session, nor connection details."""
    name = header.lower()
    return name not in SKIPPED_RESPONSE and not (name == "set-cookie" and value.startswith("sid="))
