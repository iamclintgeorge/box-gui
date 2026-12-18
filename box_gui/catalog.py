"""Box GUI's own apps: Pilot, Harbor, and the apps Harbor runs. Each opens as a framed window.

Every URL is a `*.<domain>` name (pilot.box.localhost, …), so logins inside the windows keep their
cookies. A `*_URL` setting overrides one, for development without the box's nginx. The default
site's apps are not here: the site's Desk lists them, through the desktop's boot data.
"""

from __future__ import annotations

from box_gui.settings import Settings

ENTER_PATH = "/box-api/enter/"
HARBOR_LOGO_PATH = "/box-api/harbor-logo/"


def window_url(settings: Settings, name: str) -> str:
    """Where Pilot's or Harbor's own page is, as the box's screen reaches it."""
    override = {"pilot": settings.pilot_url, "harbor": settings.harbor_url}[name]
    return override or f"http://{name}.{settings.domain}/"


def system_apps(settings: Settings) -> list[dict]:
    """Pilot and Harbor, always there. Their windows open through Box GUI, which signs them in."""
    pilot_url = window_url(settings, "pilot")
    return [
        _app("box-pilot", "Pilot", f"{ENTER_PATH}pilot", logo=f"{pilot_url.rstrip('/')}/favicon.svg"),
        # Harbor draws its logo inline and serves no file of it, so Box GUI ships a copy.
        _app("box-harbor", "Harbor", f"{ENTER_PATH}harbor", logo="/_box/images/harbor-logo.svg"),
    ]


def harbor_apps(settings: Settings, deployments: list[dict]) -> list[dict]:
    """One window per Harbor app that serves a web page, at `<app>.apps.<domain>`: through nginx when
    Harbor gave it a name, otherwise straight to the port it publishes."""
    return [
        _app(
            f"box-app-{app['name']}",
            app["name"],
            f"http://{app['name']}.apps.{settings.domain}{_port(app)}/",
            logo=f"{HARBOR_LOGO_PATH}{app['catalog_app']}" if app.get("catalog_app") else "",
            icon="lucide-box",
        )
        for app in deployments
    ]


def _port(app: dict) -> str:
    return "" if app.get("proxy_port") else f":{app['ports'][0]}"


def framed_site_apps(apps: list[dict]) -> list[dict]:
    """The default site's apps when Frappe OS is not installed on it: each opens on its own page,
    at Box GUI's own address, which passes through to the site."""
    return [
        _app(app["name"], app.get("title") or app["name"], app["route"], logo=app.get("logo") or "")
        for app in apps
        if app.get("route")
    ]


def _app(app_id: str, title: str, url: str, logo: str = "", icon: str = "") -> dict:
    return {"id": app_id, "title": title, "url": url, "logo": logo, "icon": icon}
