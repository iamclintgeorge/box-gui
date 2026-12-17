"""What the dock can open. Each entry is a window: a title, an icon and the local URL it frames."""

from __future__ import annotations

from box_gui.settings import Settings


def launcher_apps(settings: Settings) -> list[dict]:
    """Pilot and Harbor always, then the default site when one is set.

    Each URL is a `*.<domain>` name (pilot.box.localhost, …), so logins inside the windows keep
    their cookies. A `*_URL` setting overrides one, for development without the box's nginx.
    """
    domain = settings.domain
    apps = [
        _app("pilot", "Pilot", settings.pilot_url or f"http://pilot.{domain}/", "pilot"),
        _app("harbor", "Harbor", settings.harbor_url or f"http://harbor.{domain}/", "harbor"),
    ]
    if settings.site:
        site_url = settings.site_url or f"http://{settings.site}.{domain}/apps"
        apps.append(_app(f"site:{settings.site}", settings.site, site_url, "site"))
    return apps


def _app(app_id: str, title: str, url: str, kind: str) -> dict:
    return {"id": app_id, "title": title, "url": url, "kind": kind}
