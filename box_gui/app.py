"""The Box GUI web service: the lock screen, the default site setting, and the desktop.

The desktop is the original Frappe OS frontend, served at /os with its files under /_box. Every
other path goes through to the default site, signed in with the session Box GUI holds, so the
desktop's native windows and the sites' own pages work at one origin.

Run it as one process with several threads (`gunicorn --threads 8`): the sessions an unlock holds
live in that process's memory, never on disk, and one slow page must not hold up the desktop.
"""

from __future__ import annotations

import threading
from pathlib import Path
from urllib.parse import urlsplit

from flask import Flask, Response, jsonify, redirect, request, send_from_directory

from box_gui.app_icons import AppIcons
from box_gui.auth import SESSION_COOKIE, PilotLogin, SessionSigner
from box_gui.catalog import window_url
from box_gui.context import (
    current_unlock,
    end_unlock,
    locked,
    ok,
    quietly,
    renew_site_session,
    send_to_site,
    service,
    settings,
)
from box_gui.desk_cache import DeskCache
from box_gui.desktop_api import METHODS, desktop_api, warm_up
from box_gui.errors import BoxGUIError
from box_gui.harbor import HARBOR_COOKIE, Harbor
from box_gui.native_apps import close_native_apps, native_api
from box_gui.host import Host
from box_gui.pilot import PilotAdmin
from box_gui.proxy import SiteProxy
from box_gui.settings import Settings
from box_gui.site_sessions import SiteSessions
from box_gui.state import State
from box_gui.system_api import system_api
from box_gui.vault import Tickets, Unlock, Vault
from box_gui.wallpapers import Wallpapers

STATIC_DIR = Path(__file__).parent / "static"
PUBLIC_ROUTES = {("GET", "/box-api/session"), ("POST", "/box-api/session")}
# Served on Pilot's and Harbor's own local names, where Box GUI's cookie is not sent: the one-time
# ticket in the request stands in for it.
SIGN_IN_PATH = "/_box-sign-in/"
WINDOW_COOKIES = {"pilot": "sid", "harbor": HARBOR_COOKIE}
# Cookies of the site's that say who is signed in; they go when the screen locks.
SITE_COOKIES = ("user_id", "full_name", "user_image", "system_user", "user_lang")


def create_app(config: Settings | None = None, services: dict | None = None) -> Flask:
    """`services` replaces any of the services below by name (tests)."""
    config = config or Settings.from_env()
    defaults = {
        "login": lambda: PilotLogin(config.pilot_admin_url),
        "sessions": lambda: SessionSigner.from_file(config.secret_path, config.session_hours * 3600),
        "vault": Vault,
        "tickets": Tickets,
        "pilot": lambda: PilotAdmin(config.pilot_admin_url),
        "site_sessions": lambda: SiteSessions(app.extensions["box_gui_pilot"]),
        "desks": DeskCache,
        "wallpapers": lambda: Wallpapers(
            STATIC_DIR / "_box" / "wallpapers", Path(config.state_path).parent / "wallpapers"
        ),
        "app_icons": lambda: AppIcons(Path(config.state_path).parent / "app-icons"),
        "background": lambda: lambda task: threading.Thread(target=task, daemon=True).start(),
        "harbor": lambda: Harbor(config.harbor_api_url),
        "host": lambda: Host(config.host_controls),
        "proxy": lambda: SiteProxy(config.site_api_url),
        "state": lambda: State(config.state_path, config.site),
    }
    services = services or {}
    app = Flask(__name__, static_folder=None)
    app.extensions["box_gui_settings"] = config
    for name, make in defaults.items():
        app.extensions[f"box_gui_{name}"] = services[name] if name in services else make()
    app.before_request(_guard)
    app.register_error_handler(BoxGUIError, _error)
    app.add_url_rule("/box-api/session", "get_session", _get_session, methods=["GET"])
    app.add_url_rule("/box-api/session", "create_session", _create_session, methods=["POST"])
    app.add_url_rule("/box-api/session", "delete_session", _delete_session, methods=["DELETE"])
    app.add_url_rule("/box-api/settings", "get_settings", _get_settings, methods=["GET"])
    app.add_url_rule("/box-api/settings", "update_settings", _update_settings, methods=["PUT"])
    app.add_url_rule("/box-api/enter/<name>", "enter", _enter, methods=["GET"])
    app.add_url_rule(f"{SIGN_IN_PATH}<name>", "sign_in", _sign_in, methods=["GET"])
    app.add_url_rule("/_box/<path:path>", "box_files", _box_files)
    app.add_url_rule("/", "home", lambda: redirect("/os/"))
    app.add_url_rule("/os", "desktop", _desktop)
    app.add_url_rule("/os/", "desktop_home", _desktop)
    app.add_url_rule("/os/<path:path>", "desktop_path", _desktop)
    app.register_blueprint(desktop_api)
    app.register_blueprint(native_api)
    app.register_blueprint(system_api)
    app.add_url_rule("/<path:path>", "site", _site, methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
    return app


def _guard() -> None:
    if request.path.startswith(("/box-api/", METHODS)):
        if request.method not in {"GET", "HEAD"} and not request.is_json:
            # A cross-site form cannot send JSON without a CORS preflight, so this blocks CSRF.
            raise BoxGUIError("bad_request", "Send JSON with Content-Type: application/json.", 415)
        if (request.method, request.path) in PUBLIC_ROUTES:
            return
    elif request.path.startswith(("/_box/", "/os/", SIGN_IN_PATH)) or request.path in {"/", "/os"}:
        return
    if current_unlock() is None:
        raise locked()


# ---- the lock screen -------------------------------------------------------------------------


def _get_session():
    is_unlocked = current_unlock() is not None
    if not is_unlocked:
        close_native_apps()
    return ok({"unlocked": is_unlocked})


def _create_session():
    body = request.get_json(silent=True) or {}
    password = str(body.get("password", ""))
    result = service("login").verify(password, str(body.get("otp", "")))
    response, status = ok(
        {"unlocked": result.authenticated, "two_factor_required": result.two_factor_required}
    )
    if result.authenticated:
        harbor_sid = quietly(lambda: service("harbor").login(password), None)
        unlock = Unlock(pilot_sid=result.pilot_sid, harbor_sid=harbor_sid)
        key = service("vault").add(unlock)
        warm_up(unlock)
        response.set_cookie(
            SESSION_COOKIE,
            service("sessions").issue(key),
            max_age=settings().session_hours * 3600,
            httponly=True,
            samesite="Strict",
        )
    return response, status


def _delete_session():
    unlock = end_unlock()
    if unlock:
        _sign_out(unlock)
    close_native_apps()
    response, status = ok({"unlocked": False})
    for cookie in (SESSION_COOKIE, *SITE_COOKIES):
        response.delete_cookie(cookie)
    return response, status


# ---- Pilot's and Harbor's windows ------------------------------------------------------------


def _enter(name: str):
    """Open Pilot's or Harbor's window signed in: by way of `_sign_in` on that app's own name, the
    only place its cookie can be set. With no session to hand over, its own page asks for one."""
    if name not in WINDOW_COOKIES:
        raise BoxGUIError("unknown_app", f"There is no window called {name}.", 404)
    target = window_url(settings(), name)
    unlock = current_unlock()
    sid = {"pilot": unlock.pilot_sid, "harbor": unlock.harbor_sid}[name]
    if not sid:
        return redirect(target)
    port = urlsplit(request.host_url).port
    host = f"{urlsplit(target).hostname}{f':{port}' if port else ''}"
    ticket = service("tickets").issue(name, sid)
    return redirect(f"{request.scheme}://{host}{SIGN_IN_PATH}{name}?ticket={ticket}")


def _sign_in(name: str):
    if name not in WINDOW_COOKIES:
        raise BoxGUIError("unknown_app", f"There is no window called {name}.", 404)
    response = redirect(window_url(settings(), name))
    sid = service("tickets").redeem(name, request.args.get("ticket", ""))
    if sid:
        response.set_cookie(WINDOW_COOKIES[name], sid, httponly=True, samesite="Lax")
    response.headers["Cache-Control"] = "no-store"
    return response


# ---- the default site ------------------------------------------------------------------------


def _get_settings():
    unlock = current_unlock()
    sites = quietly(lambda: service("pilot").sites(unlock.pilot_sid), [])
    return ok(
        {
            "default_site": service("state").default_site,
            "sites": [{"name": site["name"]} for site in sites],
        }
    )


def _update_settings():
    site = str((request.get_json(silent=True) or {}).get("default_site", ""))
    unlock = current_unlock()
    if site and site not in {s["name"] for s in service("pilot").sites(unlock.pilot_sid)}:
        raise BoxGUIError("unknown_site", f"There is no site called {site}.", 400)
    service("state").set_default_site(site)
    return _get_settings()


# ---- the desktop -----------------------------------------------------------------------------


def _desktop(path: str = ""):
    if not (STATIC_DIR / "index.html").is_file():
        return "Box GUI's frontend is not built yet: run `yarn build` in frontend/.", 503
    return send_from_directory(STATIC_DIR, "index.html")


def _box_files(path: str):
    """The frontend's files. Those under assets/ carry a hash in their name, so they never change."""
    response = send_from_directory(STATIC_DIR / "_box", path)
    if path.startswith("assets/"):
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
    return response


def _site(path: str):
    site = service("state").default_site
    if not site:
        raise BoxGUIError("no_default_site", "Choose a default site in Settings.", 404)
    if path == "login":
        # An app's window is here because the site ended the session (or the user signed out in the
        # app). The box signs in for the user, so the site then sends the window on to the app.
        renew_site_session(site, current_unlock())
    upstream = send_to_site(
        site, current_unlock(), request.method, _raw_path(), dict(request.headers), request.get_data()
    )
    if upstream is None:
        raise BoxGUIError("site_unavailable", f"Couldn't sign in to {site}.", 502)
    return Response(upstream.body, status=upstream.status, headers=upstream.headers)


def _raw_path() -> str:
    """The path and query exactly as the browser sent them: `GP%20Project` must stay encoded."""
    return request.environ.get("RAW_URI") or request.environ["REQUEST_URI"]


def _sign_out(unlock: Unlock) -> None:
    quietly(lambda: service("login").revoke(unlock.pilot_sid), None)


def _error(error: BoxGUIError):
    # frappe-ui's data layer and Box GUI's lock screen both read `exc_type` / `error.message`.
    return jsonify(
        {"error": {"code": error.code, "message": error.message}, "exc_type": error.code}
    ), error.status
