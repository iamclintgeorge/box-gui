"""The desktop's wallpapers: the shipped colours and photos, and the user's own uploads."""

from __future__ import annotations

import base64
import binascii
import re
import secrets
from pathlib import Path

from box_gui.errors import BoxGUIError

PHOTOS_URL = "/_box/wallpapers"
UPLOADS_URL = "/box-api/wallpapers"
MAX_IMAGE_BYTES = 20 * 1024 * 1024
UPLOAD_NAME = re.compile(r"[0-9a-f]{16}(-thumbnail)?\.webp")

# (name, CSS background, is dark). The first is shown until the user picks one.
COLOURS = [
    ("Duotone", "radial-gradient(150% 130% at 12% -10%, #5b54e6 0%, #2c3a9e 42%, #0f7d78 100%)", True),
    ("Dusk", "linear-gradient(155deg, #6c7fdb 0%, #5160ad 52%, #3c4884 100%)", True),
    ("Frappe", "linear-gradient(155deg, #38a6fb 0%, #0d8ef8 42%, #0a62b6 100%)", True),
    ("Graphite", "radial-gradient(140% 130% at 0% 0%, #34383e 0%, #25282d 54%, #191b1e 100%)", True),
    ("Ink", "radial-gradient(130% 130% at 100% 0%, #2c3050 0%, #1d2032 58%, #14161f 100%)", True),
    ("Linen", "radial-gradient(140% 130% at 0% 0%, #faf7f3 0%, #f2ece4 50%, #e8ddd0 100%)", False),
    ("Mist", "radial-gradient(140% 130% at 0% 0%, #f8fafc 0%, #eef1f5 46%, #e1e6ec 100%)", False),
    ("Sage", "radial-gradient(130% 130% at 0% 100%, #eef6f0 0%, #d9e9dd 54%, #c6dccc 100%)", False),
    ("Sky", "radial-gradient(130% 130% at 100% 0%, #ecf5fe 0%, #d6e8fb 54%, #bdd6f3 100%)", False),
]


class Wallpapers:
    """`photos` is the shipped folder; a photo dropped there with a thumbnail joins the list."""

    def __init__(self, photos: Path, uploads: Path):
        self.photos = photos
        self.uploads = uploads

    def shipped(self) -> list[dict]:
        colours = [
            _wallpaper(name.lower(), name, category="Colors", background=css, dark=dark, isDefault=index == 0)
            for index, (name, css, dark) in enumerate(COLOURS)
        ]
        photos = [
            _wallpaper(
                file.stem,
                photo_label(file.stem),
                category="Photos",
                image=f"{PHOTOS_URL}/{file.name}",
                thumbnail=f"{PHOTOS_URL}/thumbnails/{file.name}",
                dark=True,
            )
            for file in sorted(self.photos.glob("*.webp"))
        ]
        return photos + colours

    def save(self, label: str, image: str, thumbnail: str, dark: bool) -> dict:
        """Keep an upload the browser already sized and converted to WebP, sent as base64."""
        files = {"": _webp(image), "-thumbnail": _webp(thumbnail)}
        name = secrets.token_hex(8)
        self.uploads.mkdir(mode=0o700, parents=True, exist_ok=True)
        for suffix, content in files.items():
            (self.uploads / f"{name}{suffix}.webp").write_bytes(content)
        urls = {
            key: f"{UPLOADS_URL}/{name}{s}.webp" for key, s in (("image", ""), ("thumbnail", "-thumbnail"))
        }
        return _wallpaper(name, label[:80] or "My wallpaper", dark=dark, isGlobal=False, **urls)

    def delete(self, name: str) -> None:
        for suffix in ("", "-thumbnail"):
            if UPLOAD_NAME.fullmatch(f"{name}{suffix}.webp"):
                (self.uploads / f"{name}{suffix}.webp").unlink(missing_ok=True)


def photo_label(stem: str) -> str:
    """`casey-horner-O0R5XZfKUGQ-unsplash` is by Casey Horner."""
    words = []
    for word in stem.split("-"):
        if word == "unsplash" or not (word.isalpha() and word.islower()):
            break
        words.append(word.capitalize())
    return " ".join(words) or stem


def _wallpaper(name: str, label: str, **values) -> dict:
    blank = {"image": None, "thumbnail": None, "background": None, "category": None}
    return {
        "name": name,
        "label": label,
        **blank,
        "dark": False,
        "isGlobal": True,
        "isDefault": False,
        **values,
    }


def _webp(encoded: str) -> bytes:
    try:
        content = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError, TypeError):
        content = b""
    if not (content[:4] == b"RIFF" and content[8:12] == b"WEBP") or len(content) > MAX_IMAGE_BYTES:
        raise BoxGUIError("bad_image", "This image can't be used as a wallpaper.", 400)
    return content
