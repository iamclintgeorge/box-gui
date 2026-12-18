"""Desk's page carries everything Desk itself starts from (`frappe.boot`): the apps in its switcher,
their sidebars, the user's permissions and translations. The desktop reads the same data."""

from __future__ import annotations

import json
import re

from box_gui.errors import BoxGUIError

BOOT_START = "frappe.boot = "
CSRF_TOKEN = re.compile(r'frappe\.csrf_token = "([0-9a-f]+)"')


def read_desk_page(html: str) -> tuple[dict, str]:
    """(Desk's boot data, the session's write token)."""
    start = html.find(BOOT_START)
    if start < 0:
        raise BoxGUIError("no_desk", "The site's Desk page has no boot data.", 502)
    try:
        boot, _end = json.JSONDecoder().raw_decode(html, start + len(BOOT_START))
    except json.JSONDecodeError:
        raise BoxGUIError("no_desk", "The site's Desk page could not be read.", 502) from None
    token = CSRF_TOKEN.search(html)
    return boot, token.group(1) if token else ""
