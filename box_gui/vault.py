"""The sessions one unlock holds, in memory only. Box GUI runs as a single process, so a lock or a
restart forgets them all; nothing is written to disk."""

from __future__ import annotations

import secrets
import threading
import time
from dataclasses import dataclass, field

TICKET_SECONDS = 30


@dataclass
class Unlock:
    pilot_sid: str | None = None
    harbor_sid: str | None = None
    site_sids: dict[str, str] = field(default_factory=dict)
    # Held while a site session is opened, so parallel requests share one instead of opening several.
    opening: threading.Lock = field(default_factory=threading.Lock)


class Vault:
    def __init__(self):
        self._unlocks: dict[str, Unlock] = {}
        self._lock = threading.Lock()

    def add(self, unlock: Unlock) -> str:
        key = secrets.token_urlsafe(16)
        with self._lock:
            self._unlocks[key] = unlock
        return key

    def get(self, key: str | None) -> Unlock | None:
        with self._lock:
            return self._unlocks.get(key or "")

    def pop(self, key: str | None) -> Unlock | None:
        with self._lock:
            return self._unlocks.pop(key or "", None)


class Tickets:
    """One-time tickets that carry a session to another local name, so it never sits in a URL."""

    def __init__(self):
        self._tickets: dict[str, tuple[str, str, float]] = {}
        self._lock = threading.Lock()

    def issue(self, app: str, sid: str) -> str:
        ticket = secrets.token_urlsafe(24)
        now = time.monotonic()
        with self._lock:
            self._tickets = {key: held for key, held in self._tickets.items() if held[2] > now}
            self._tickets[ticket] = (app, sid, now + TICKET_SECONDS)
        return ticket

    def redeem(self, app: str, ticket: str) -> str | None:
        """The session the ticket carries: once, in time, and only for the app it was issued for."""
        with self._lock:
            held_app, sid, expires = self._tickets.pop(ticket, ("", "", 0.0))
        return sid if held_app == app and expires > time.monotonic() else None
