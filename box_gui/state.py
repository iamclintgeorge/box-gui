"""What Box GUI itself remembers: the default site, and how the user arranged the desktop."""

from __future__ import annotations

import json
import os
import threading
from collections.abc import Callable
from pathlib import Path

from box_gui.placements import ref_key

RECENTS_KEPT = 50


class State:
    """A small JSON file, written atomically. The `BOX_GUI_SITE` setting is the starting default."""

    def __init__(self, path: str, initial_site: str = ""):
        self.path = Path(path)
        self.initial_site = initial_site
        self._lock = threading.Lock()

    @property
    def default_site(self) -> str:
        return self._read().get("default_site", self.initial_site) or ""

    def set_default_site(self, site: str) -> None:
        self._change(lambda data: data.update(default_site=site))

    @property
    def placements(self) -> dict[str, dict]:
        """The user's changes to icons, by `placements.ref_key`."""
        return self._read().get("placements") or {}

    def save_placement(self, region: str, ref: dict, change: dict) -> None:
        """Add to what is already saved for this icon, so a rename keeps an earlier move."""

        def save(data: dict) -> None:
            saved = data.setdefault("placements", {})
            key = ref_key(region, ref)
            saved[key] = {**saved.get(key, {}), "region": region, "ref": ref, **change}

        self._change(save)

    def delete_placement(self, region: str, ref: dict) -> None:
        self._change(lambda data: data.setdefault("placements", {}).pop(ref_key(region, ref), None))

    def recents(self, site: str) -> list[dict]:
        """The records last opened on a site, newest first."""
        return (self._read().get("recents") or {}).get(site) or []

    def add_recent(self, site: str, ref: dict) -> None:
        def add(data: dict) -> None:
            recents = data.setdefault("recents", {})
            others = [held for held in recents.get(site) or [] if held != ref]
            recents[site] = [ref, *others][:RECENTS_KEPT]

        self._change(add)

    def views(self, site: str, doctype: str) -> list[dict]:
        """The list layouts the user saved for a doctype, by name."""
        return ((self._read().get("views") or {}).get(site) or {}).get(doctype) or []

    def save_view(self, site: str, doctype: str, name: str, layout: dict) -> None:
        """A view with the same name is replaced where it was."""

        def save(data: dict) -> None:
            views = data.setdefault("views", {}).setdefault(site, {}).setdefault(doctype, [])
            view = next((view for view in views if view["name"] == name), None)
            if view is None:
                views.append({"name": name, "layout": layout})
            else:
                view["layout"] = layout

        self._change(save)

    def delete_view(self, site: str, doctype: str, name: str) -> None:
        def delete(data: dict) -> None:
            views = data.setdefault("views", {}).setdefault(site, {})
            views[doctype] = [view for view in views.get(doctype) or [] if view["name"] != name]

        self._change(delete)

    def forget_recent(self, site: str, ref: dict) -> None:
        """A record that was deleted."""

        def forget(data: dict) -> None:
            recents = data.setdefault("recents", {})
            recents[site] = [held for held in recents.get(site) or [] if held != ref]

        self._change(forget)

    @property
    def wallpaper(self) -> str | None:
        return self._read().get("wallpaper")

    def set_wallpaper(self, name: str | None) -> None:
        self._change(lambda data: data.update(wallpaper=name))

    @property
    def uploads(self) -> list[dict]:
        """The user's own wallpapers."""
        return self._read().get("uploads") or []

    def add_upload(self, wallpaper: dict) -> None:
        self._change(lambda data: data.setdefault("uploads", []).append(wallpaper))

    def delete_upload(self, name: str) -> None:
        def delete(data: dict) -> None:
            data["uploads"] = [held for held in data.get("uploads") or [] if held["name"] != name]
            if data.get("wallpaper") == name:
                data["wallpaper"] = None

        self._change(delete)

    @property
    def app_icons(self) -> dict[str, str]:
        """The addresses of the icons the user gave apps, by app."""
        return self._read().get("app_icons") or {}

    def set_app_icon(self, app: str, url: str | None) -> None:
        """None gives the app its own icon back."""

        def save(data: dict) -> None:
            icons = data.setdefault("app_icons", {})
            icons.pop(app, None)
            if url:
                icons[app] = url

        self._change(save)

    def _change(self, edit: Callable[[dict], object]) -> None:
        with self._lock:
            data = self._read()
            edit(data)
            self._write(data)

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
