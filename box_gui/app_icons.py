"""The icons the user gave apps, kept on the box beside their wallpapers."""

from __future__ import annotations

import base64
import binascii
import re
import secrets
from pathlib import Path

from box_gui.errors import BoxGUIError

ICONS_URL = "/box-api/app-icons"
MAX_IMAGE_BYTES = 1024 * 1024
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
ICON_URL = re.compile(rf"{ICONS_URL}/([0-9a-f]{{16}}\.png)")


class AppIcons:
    def __init__(self, folder: Path):
        self.folder = folder

    def save(self, image: object) -> str:
        """Keep an icon the browser already sized, sent as base64 PNG. Returns its address, a new one
        each time, so the browser never shows an old copy."""
        content = _png(image)
        name = f"{secrets.token_hex(8)}.png"
        self.folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        (self.folder / name).write_bytes(content)
        return f"{ICONS_URL}/{name}"

    def delete(self, url: str | None) -> None:
        match = ICON_URL.fullmatch(url or "")
        if match:
            (self.folder / match[1]).unlink(missing_ok=True)


def with_icons(contributions: list[dict], icons: dict[str, str]) -> list[dict]:
    """The registry rows with the user's icons in place of the apps' own logos. `defaultLogo` is
    what the app goes back to. Rows are copied: the originals are kept between requests."""
    return [
        {**row, "payload": _with_icon(row["payload"], icons[row["name"]])}
        if row["type"] == "app" and row["name"] in icons
        else row
        for row in contributions
    ]


def _with_icon(app: dict, icon: str) -> dict:
    return {**app, "logo": icon, "customLogo": True, "defaultLogo": app.get("logo") or ""}


def _png(encoded: object) -> bytes:
    try:
        content = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError, TypeError):
        content = b""
    if not content.startswith(PNG_SIGNATURE) or len(content) > MAX_IMAGE_BYTES:
        raise BoxGUIError("bad_image", "This image can't be used as an icon.", 400)
    return content
