"""The lock screen: the Pilot admin password unlocks Box GUI.

The password is checked by Pilot's session API. Pilot's session is kept, in memory only, for as
long as Box GUI stays unlocked: it is what lets Box GUI list the sites' apps and open them signed
in. Locking the screen revokes it.
"""

from __future__ import annotations

import os
import secrets
from dataclasses import dataclass
from pathlib import Path

from itsdangerous import BadSignature, URLSafeTimedSerializer

from box_gui.errors import BoxGUIError
from box_gui.http import cookie_from, request_json

SESSION_COOKIE = "box_gui_sid"
PILOT_SESSION_PATH = "/api/v1/auth/session"


@dataclass(frozen=True)
class LoginResult:
    authenticated: bool
    two_factor_required: bool = False
    pilot_sid: str | None = None


class PilotLogin:
    """Signs in to Pilot's admin with the password, and signs out again on lock."""

    def __init__(self, admin_url: str, timeout: float = 10.0):
        self.admin_url = admin_url.rstrip("/")
        self.timeout = timeout

    def verify(self, password: str, otp: str = "") -> LoginResult:
        status, headers, payload = request_json(
            "POST",
            self.admin_url + PILOT_SESSION_PATH,
            {"password": password, "otp": otp},
            timeout=self.timeout,
        )
        if status >= 400:
            error = payload.get("error") or {}
            raise BoxGUIError(
                error.get("code", "login_failed"), error.get("message", "Sign-in failed."), status
            )
        if payload.get("authenticated"):
            return LoginResult(authenticated=True, pilot_sid=cookie_from(headers, "sid"))
        return LoginResult(authenticated=False, two_factor_required=bool(payload.get("two_factor_required")))

    def is_signed_in(self, pilot_sid: str | None) -> bool:
        """False only when Pilot itself says the session is over (it expired, or the user signed out
        inside Pilot's window), not when Pilot can't answer."""
        if not pilot_sid:
            return True
        status, _headers, payload = request_json(
            "GET", self.admin_url + PILOT_SESSION_PATH, headers={"Cookie": f"sid={pilot_sid}"}
        )
        return status != 200 or payload.get("authenticated") is not False

    def revoke(self, pilot_sid: str | None) -> None:
        if pilot_sid:
            request_json(
                "DELETE", self.admin_url + PILOT_SESSION_PATH, headers={"Cookie": f"sid={pilot_sid}"}
            )


class SessionSigner:
    """A stateless signed session cookie. The key lives in a file only Box GUI's user can read."""

    def __init__(self, secret: str, max_age_seconds: int):
        self.serializer = URLSafeTimedSerializer(secret, salt="box-gui-session")
        self.max_age_seconds = max_age_seconds

    @classmethod
    def from_file(cls, path: str, max_age_seconds: int) -> SessionSigner:
        return cls(_load_or_create_secret(Path(path)), max_age_seconds)

    def issue(self, key: str = "") -> str:
        """A signed token; `key` names the in-memory sessions this unlock holds."""
        return self.serializer.dumps({"user": "admin", "key": key or secrets.token_hex(8)})

    def is_valid(self, token: str | None) -> bool:
        return self.key_of(token) is not None

    def key_of(self, token: str | None) -> str | None:
        """The unlock's key, or None for a missing, forged or expired token."""
        if not token:
            return None
        try:
            return self.serializer.loads(token, max_age=self.max_age_seconds).get("key") or ""
        except BadSignature:
            return None


def _load_or_create_secret(path: Path) -> str:
    if path.exists():
        return path.read_text().strip()
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    secret = secrets.token_urlsafe(48)
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, "w") as file:
        file.write(secret)
    return secret
