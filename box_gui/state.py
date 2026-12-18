"""What Box GUI itself remembers: the default site, and how the user arranged its own icons."""

from __future__ import annotations

import json
import os
from pathlib import Path


class State:
    """A small JSON file, written atomically. The `BOX_GUI_SITE` setting is the starting default."""

    def __init__(self, path: str, initial_site: str = ""):
        self.path = Path(path)
        self.initial_site = initial_site

    @property
    def default_site(self) -> str:
        return self._read().get("default_site", self.initial_site) or ""

    def set_default_site(self, site: str) -> None:
        self._write({**self._read(), "default_site": site})

    @property
    def pins(self) -> dict[str, dict]:
        """Changes to Pilot's, Harbor's and Harbor apps' icons, by `<region>:<app id>`. The site
        stores its own apps' changes; it does not know these apps, so they are kept here."""
        return self._read().get("pins") or {}

    def save_pin(self, region: str, app_id: str, change: dict) -> None:
        key = f"{region}:{app_id}"
        pins = self.pins
        self._write({**self._read(), "pins": {**pins, key: {**pins.get(key, {}), **change}}})

    def delete_pin(self, region: str, app_id: str) -> None:
        pins = {key: value for key, value in self.pins.items() if key != f"{region}:{app_id}"}
        self._write({**self._read(), "pins": pins})

    def _read(self) -> dict:
        try:
            data = json.loads(self.path.read_text())
        except (FileNotFoundError, json.JSONDecodeError):
            return {}
        return data if isinstance(data, dict) else {}

    def _write(self, data: dict) -> None:
        self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        partial = self.path.with_suffix(".tmp")
        partial.write_text(json.dumps(data, indent=2))
        os.replace(partial, self.path)
