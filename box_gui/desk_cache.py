"""The last desktop data of each site, in memory, so the desktop opens at once.

Building it takes the site a few hundred milliseconds. The desktop starts from the last copy and then
asks for changes, which replaces the copy.
"""

from __future__ import annotations

import threading
from collections.abc import Callable
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Desk:
    """Where the desktop's apps come from: the site's boot data, or just its apps, plus Harbor's."""

    site_boot: dict | None = None
    framed_apps: list[dict] = field(default_factory=list)
    harbor_apps: list[dict] = field(default_factory=list)
    # False when the site did not answer: worth showing, not worth remembering.
    is_complete: bool = True


class DeskCache:
    def __init__(self):
        self._desks: dict[str, Desk] = {}
        self._lock = threading.Lock()

    def get(self, site: str, load: Callable[[], Desk]) -> Desk:
        """The remembered desktop, or a freshly loaded one. Parallel first requests share one load."""
        held = self._desks.get(site)
        if held:
            return held
        with self._lock:
            return self._desks.get(site) or self.refresh(site, load)

    def refresh(self, site: str, load: Callable[[], Desk]) -> Desk:
        desk = load()
        if desk.is_complete:
            self._desks[site] = desk
        return desk

    def forget(self, site: str) -> None:
        self._desks.pop(site, None)
