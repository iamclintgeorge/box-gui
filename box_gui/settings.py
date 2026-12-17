"""Box GUI settings, read from the environment (set by the systemd unit or the dev shell)."""

from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    """Where the services Box GUI shows live, and how its own session works.

    Every service is reached under one local parent name (`box.localhost`), so a login made inside
    a Box GUI window keeps its cookie: the browser treats them all as one site.
    """

    domain: str = "box.localhost"
    pilot_admin_url: str = "http://127.0.0.1:7001"
    site: str = ""
    pilot_url: str = ""
    harbor_url: str = ""
    site_url: str = ""
    secret_path: str = "/var/lib/box-gui/secret"
    session_hours: int = 12

    @classmethod
    def from_env(cls, environ: dict[str, str] | None = None) -> Settings:
        environ = os.environ if environ is None else environ
        read = lambda name, default: environ.get(f"BOX_GUI_{name}", default)  # noqa: E731
        defaults = cls()
        return cls(
            domain=read("DOMAIN", defaults.domain),
            pilot_admin_url=read("PILOT_ADMIN_URL", defaults.pilot_admin_url),
            site=read("SITE", defaults.site),
            pilot_url=read("PILOT_URL", ""),
            harbor_url=read("HARBOR_URL", ""),
            site_url=read("SITE_URL", ""),
            secret_path=read("SECRET_PATH", defaults.secret_path),
            session_hours=int(read("SESSION_HOURS", str(defaults.session_hours))),
        )
