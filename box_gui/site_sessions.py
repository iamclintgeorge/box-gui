"""The Administrator session Box GUI holds on each site, opened through Pilot on first use.

Opening one takes Pilot over a second, so it outlives a lock: it never leaves this process, and a
locked desktop cannot use it. The sessions that do reach the browser (Pilot's, Harbor's) end at lock.
"""

from __future__ import annotations

import threading


class SiteSessions:
    def __init__(self, pilot):
        self.pilot = pilot
        self._sids: dict[str, str] = {}
        # Held while a session is opened, so parallel requests share one instead of opening several.
        self._lock = threading.Lock()

    def get(self, site: str, pilot_sid: str | None, dropped: str | None = None) -> str | None:
        """The session on `site`; a new one the first time, or when the site `dropped` the last."""
        with self._lock:
            held = self._sids.get(site)
            if held and held != dropped:
                return held
            if not pilot_sid:
                return None
            self._sids[site] = self.pilot.site_session(pilot_sid, site)
            return self._sids[site]
