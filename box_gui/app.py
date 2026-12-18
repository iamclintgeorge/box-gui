"""The Box GUI web service: the lock screen, the default site setting, and the desktop.

The desktop is the original Frappe OS frontend, served at /os with its files under /_box. Every
other path goes through to the default site, signed in with the session Box GUI holds, so the
desktop's native windows and the sites' own pages work at one origin.

Run it as one process with several threads (`gunicorn --threads 8`): the sessions an unlock holds
live in that process's memory, never on disk, and one slow page must not hold up the desktop.
"""

from __future__ import annotations

import hashlib
import json
import threading
from pathlib import Path
from urllib.parse import urlsplit

from flask import Flask, Response, current_app, jsonify, redirect, request, send_from_directory

from box_gui.auth import SESSION_COOKIE, PilotLogin, SessionSigner
from box_gui.boot import box_only_boot, with_box_apps
from box_gui.catalog import HARBOR_LOGO_PATH, framed_site_apps, harbor_apps, system_apps, window_url
from box_gui.desk_cache import Desk, DeskCache
from box_gui.errors import BoxGUIError
from box_gui.harbor import HARBOR_COOKIE, Harbor
from box_gui.pilot import PilotAdmin
from box_gui.proxy import SiteProxy
from box_gui.settings import Settings
from box_gui.site_sessions import SiteSessions
from box_gui.state import State
from box_gui.vault import Tickets, Unlock, Vault

STATIC_DIR = Path(__file__).parent / "static"
BOOT_METHOD = "/api/method/frappe_os.os_core.boot.boot"
APPS_PATH = "/api/method/frappe.apps.get_apps"
LOGGED_USER_PATH = "/api/method/frappe.auth.get_logged_user"
FRAPPE_OS_METHODS = "/api/method/frappe_os."
RECENTS_METHOD = "/api/method/frappe_os.os_core.recents.record_recent"
PLACEMENTS = "/api/method/frappe_os.os_core.placements."
FRAPPE_OS_APP = "frappe_os"
PUBLIC_ROUTES = {("GET", "/box-api/session"), ("POST", "/box-api/session")}
# Served on Pilot's and Harbor's own local names, where Box GUI's cookie is not sent: the one-time
# ticket in the request stands in for it.
SIGN_IN_PATH = "/_box-sign-in/"
WINDOW_COOKIES = {"pilot": "sid", "harbor": HARBOR_COOKIE}
# Cookies of the site's that say who is signed in; they go when the screen locks.
SITE_COOKIES = ("user_id", "full_name", "user_image", "system_user", "user_lang")


def create_app(settings: Settings | None = None, services: dict | None = None) -> Flask:
    """`services` replaces any of the services below by name (tests)."""
    settings = settings or Settings.from_env()
    defaults = {
        "login": lambda: PilotLogin(settings.pilot_admin_url),
        "sessions": lambda: SessionSigner.from_file(settings.secret_path, settings.session_hours * 3600),
        "vault": Vault,
        "tickets": Tickets,
        "pilot": lambda: PilotAdmin(settings.pilot_admin_url),
        "site_sessions": lambda: SiteSessions(app.extensions["box_gui_pilot"]),
        "desks": DeskCache,
        "background": lambda: lambda task: threading.Thread(target=task, daemon=True).start(),
        "harbor": lambda: Harbor(settings.harbor_api_url),
        "proxy": lambda: SiteProxy(settings.site_api_url),
        "state": lambda: State(settings.state_path, settings.site),
    }
    services = services or {}
    app = Flask(__name__, static_folder=None)
    app.extensions["box_gui_settings"] = settings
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
    app.add_url_rule("/box-api/changes", "changes", _changes, methods=["GET"])
    app.add_url_rule(f"{HARBOR_LOGO_PATH}<app_id>", "harbor_logo", _harbor_logo, methods=["GET"])
    app.add_url_rule(BOOT_METHOD, "boot", _boot, methods=["GET", "POST"])
    app.add_url_rule(f"{PLACEMENTS}save_placement_override", "save_pin", _save_pin, methods=["POST"])
    app.add_url_rule(f"{PLACEMENTS}delete_placement_override", "delete_pin", _delete_pin, methods=["POST"])
    app.add_url_rule("/<path:path>", "site", _site, methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
    return app


def _guard() -> None:
    if request.path.startswith("/box-api/"):
        if request.method not in {"GET", "HEAD"} and not request.is_json:
            # A cross-site form cannot send JSON without a CORS preflight, so this blocks CSRF.
            raise BoxGUIError("bad_request", "Send JSON with Content-Type: application/json.", 415)
        if (request.method, request.path) in PUBLIC_ROUTES:
            return
    elif request.path.startswith(("/_box/", "/os/", SIGN_IN_PATH)) or request.path in {"/", "/os"}:
        return
    if _unlock() is None:
        raise BoxGUIError("locked", "Unlock Box GUI to continue.", 401)


# ---- the lock screen -------------------------------------------------------------------------


def _get_session():
    return _ok({"unlocked": _unlock() is not None})


def _create_session():
    body = request.get_json(silent=True) or {}
    password = str(body.get("password", ""))
    result = _service("login").verify(password, str(body.get("otp", "")))
    response, status = _ok(
        {"unlocked": result.authenticated, "two_factor_required": result.two_factor_required}
    )
    if result.authenticated:
        harbor_sid = _quietly(lambda: _service("harbor").login(password), None)
        unlock = Unlock(pilot_sid=result.pilot_sid, harbor_sid=harbor_sid)
        key = _service("vault").add(unlock)
        _warm_up(unlock)
        settings = current_app.extensions["box_gui_settings"]
        response.set_cookie(
            SESSION_COOKIE,
            _service("sessions").issue(key),
            max_age=settings.session_hours * 3600,
            httponly=True,
            samesite="Strict",
        )
    return response, status


def _delete_session():
    unlock = _service("vault").pop(_service("sessions").key_of(request.cookies.get(SESSION_COOKIE)))
    if unlock:
        _sign_out(unlock)
    response, status = _ok({"unlocked": False})
    for cookie in (SESSION_COOKIE, *SITE_COOKIES):
        response.delete_cookie(cookie)
    return response, status


# ---- Pilot's and Harbor's windows ------------------------------------------------------------


def _enter(name: str):
    """Open Pilot's or Harbor's window signed in: by way of `_sign_in` on that app's own name, the
    only place its cookie can be set. With no session to hand over, its own page asks for one."""
    if name not in WINDOW_COOKIES:
        raise BoxGUIError("unknown_app", f"There is no window called {name}.", 404)
    target = window_url(current_app.extensions["box_gui_settings"], name)
    unlock = _unlock()
    sid = {"pilot": unlock.pilot_sid, "harbor": unlock.harbor_sid}[name]
    if not sid:
        return redirect(target)
    port = urlsplit(request.host_url).port
    host = f"{urlsplit(target).hostname}{f':{port}' if port else ''}"
    ticket = _service("tickets").issue(name, sid)
    return redirect(f"{request.scheme}://{host}{SIGN_IN_PATH}{name}?ticket={ticket}")


def _sign_in(name: str):
    if name not in WINDOW_COOKIES:
        raise BoxGUIError("unknown_app", f"There is no window called {name}.", 404)
    response = redirect(window_url(current_app.extensions["box_gui_settings"], name))
    sid = _service("tickets").redeem(name, request.args.get("ticket", ""))
    if sid:
        response.set_cookie(WINDOW_COOKIES[name], sid, httponly=True, samesite="Lax")
    response.headers["Cache-Control"] = "no-store"
    return response


# ---- the default site ------------------------------------------------------------------------


def _get_settings():
    unlock = _unlock()
    sites = _quietly(lambda: _service("pilot").sites(unlock.pilot_sid), [])
    return _ok(
        {
            "default_site": _service("state").default_site,
            "sites": [
                {"name": site["name"], "has_frappe_os": FRAPPE_OS_APP in site["apps"]} for site in sites
            ],
        }
    )


def _update_settings():
    site = str((request.get_json(silent=True) or {}).get("default_site", ""))
    unlock = _unlock()
    if site and site not in {s["name"] for s in _service("pilot").sites(unlock.pilot_sid)}:
        raise BoxGUIError("unknown_site", f"There is no site called {site}.", 400)
    _service("state").set_default_site(site)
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


def _boot():
    """The desktop's data, from the last copy when there is one. The desktop then asks `_changes`."""
    unlock, site = _unlock(), _service("state").default_site
    return jsonify({"message": _boot_data(_service("desks").get(site, lambda: _load_desk(site, unlock)))})


def _changes():
    """The desktop's data again if it differs from `version`: an app was installed or removed."""
    unlock, site = _unlock(), _service("state").default_site
    boot = _boot_data(_service("desks").refresh(site, lambda: _load_desk(site, unlock)))
    changed = boot["box_version"] != request.args.get("version")
    return _ok({"csrf_token": boot.get("csrf_token") or "", "boot": boot if changed else None})


def _boot_data(desk: Desk) -> dict:
    apps = system_apps(current_app.extensions["box_gui_settings"]) + desk.harbor_apps
    changes = _service("state").pins
    if desk.site_boot is not None:
        boot = with_box_apps(desk.site_boot, apps, changes)
    else:
        boot = box_only_boot(apps + desk.framed_apps, changes)
    # Recents change with every window opened, and the desktop already knows about those.
    stable = {key: value for key, value in boot.items() if key not in {"recents", "csrf_token"}}
    version = hashlib.sha256(json.dumps(stable, sort_keys=True).encode()).hexdigest()[:16]
    return {**boot, "box_version": version}


def _load_desk(site: str, unlock: Unlock) -> Desk:
    """The default site's boot data and Harbor's apps. A site without Frappe OS still shows its apps,
    as framed windows; with no site there are Box GUI's and Harbor's apps alone."""
    from_harbor = _harbor_apps(unlock)
    if not site:
        return Desk(harbor_apps=from_harbor)
    upstream = _signed_in(site, unlock, "GET", BOOT_METHOD)
    if upstream is None or upstream.status >= 500:
        return Desk(harbor_apps=from_harbor, is_complete=False)
    if upstream.status == 200:
        return Desk(json.loads(upstream.body).get("message") or {}, harbor_apps=from_harbor)
    listing = _signed_in(site, unlock, "GET", APPS_PATH)
    if listing is None or listing.status != 200:
        return Desk(harbor_apps=from_harbor, is_complete=False)
    framed = framed_site_apps(json.loads(listing.body).get("message") or [])
    return Desk(framed_apps=framed, harbor_apps=from_harbor)


def _warm_up(unlock: Unlock) -> None:
    """Load the desktop's data while the browser is still opening the desktop after an unlock."""
    app, site = current_app._get_current_object(), _service("state").default_site

    def load():
        with app.app_context():
            _service("desks").get(site, lambda: _load_desk(site, unlock))

    _service("background")(load)


def _save_pin():
    """Moving, renaming or removing an icon: Box GUI keeps its own apps', the site keeps the rest."""
    body = request.get_json(silent=True) or {}
    app_id = _box_app_id(body)
    if app_id is None:
        return _site("")
    change = {"hidden": bool(body.get("hidden"))}
    if body.get("position"):
        change["position"] = json.loads(body["position"])
    if body.get("label") is not None:
        change["label"] = body["label"]
    _service("state").save_pin(str(body.get("region")), app_id, change)
    return jsonify({"message": {"name": app_id}})


def _delete_pin():
    body = request.get_json(silent=True) or {}
    app_id = _box_app_id(body)
    if app_id is None:
        return _site("")
    _service("state").delete_pin(str(body.get("region")), app_id)
    return jsonify({"message": {"deleted": True}})


def _box_app_id(body: dict) -> str | None:
    """The Box GUI app an icon points at, or None when the icon belongs to the site."""
    try:
        app_id = json.loads(body.get("surface_ref") or "{}").get("app") or ""
    except (ValueError, AttributeError):
        return None
    return app_id if app_id.startswith("box-") else None


def _site(path: str):
    site = _service("state").default_site
    if not site:
        raise BoxGUIError("no_default_site", "Choose a default site in Settings.", 404)
    upstream = _signed_in(
        site, _unlock(), request.method, _raw_path(), dict(request.headers), request.get_data()
    )
    if upstream is None:
        raise BoxGUIError("site_unavailable", f"Couldn't sign in to {site}.", 502)
    if request.method != "GET" and _changes_desktop(request.path):
        _service("desks").forget(site)
    return Response(upstream.body, status=upstream.status, headers=upstream.headers)


def _changes_desktop(path: str) -> bool:
    """Moving an icon or choosing a wallpaper makes the remembered desktop out of date."""
    return path.startswith(FRAPPE_OS_METHODS) and path != RECENTS_METHOD


def _signed_in(
    site: str, unlock: Unlock, method: str, path: str, headers: dict | None = None, body: bytes = b""
):
    """A request sent to the site with its session. A session the site has dropped is renewed once."""
    upstream, dropped = None, None
    for _attempt in range(2):
        sid = _quietly(
            lambda dropped=dropped: _service("site_sessions").get(site, unlock.pilot_sid, dropped), None
        )
        if not sid:
            return upstream
        upstream = _forward(site, sid, method, path, headers or {}, body)
        if upstream is None or upstream.status not in (401, 403) or _is_signed_in(site, sid):
            return upstream
        dropped = sid
    return upstream


def _is_signed_in(site: str, sid: str) -> bool:
    """Whether a refusal was about this one request, not about the session."""
    answer = _forward(site, sid, "GET", LOGGED_USER_PATH, {}, b"")
    return answer is not None and answer.status == 200


def _raw_path() -> str:
    """The path and query exactly as the browser sent them: `GP%20Project` must stay encoded."""
    return request.environ.get("RAW_URI") or request.environ["REQUEST_URI"]


def _forward(site: str, sid: str, method: str, path: str, headers: dict, body: bytes):
    """The site's answer, or None when its web server cannot be reached."""
    try:
        return _service("proxy").forward(site, sid, method, path, headers, body)
    except OSError as error:
        current_app.logger.warning("Box GUI: %s did not answer: %s", site, error)
        return None


def _harbor_apps(unlock: Unlock) -> list[dict]:
    if not unlock.harbor_sid:
        return []
    deployments = _quietly(lambda: _service("harbor").web_apps(unlock.harbor_sid), [])
    return harbor_apps(current_app.extensions["box_gui_settings"], deployments)


def _harbor_logo(app_id: str):
    sid = _unlock().harbor_sid
    logo = _service("harbor").logo(sid, app_id) if sid else None
    if logo is None or not logo[0].startswith("image/"):
        raise BoxGUIError("no_logo", "This app has no logo.", 404)
    # Served as an image only: an SVG opened by itself must not run as a page of Box GUI's.
    headers = {"Cache-Control": "private, max-age=86400", "Content-Security-Policy": "sandbox"}
    return Response(logo[1], headers=headers, content_type=logo[0])


def _sign_out(unlock: Unlock) -> None:
    _quietly(lambda: _service("login").revoke(unlock.pilot_sid), None)


def _quietly(call, fallback):
    """Another service being down must not break the desktop: its part is just left out."""
    try:
        return call()
    except BoxGUIError as error:
        current_app.logger.warning("Box GUI: %s", error.message)
        return fallback


def _unlock() -> Unlock | None:
    """The unlock this request's cookie points at; a valid cookie whose sessions are gone (Box GUI
    restarted) counts as locked, so the password brings the sessions back."""
    key = _service("sessions").key_of(request.cookies.get(SESSION_COOKIE))
    return _service("vault").get(key) if key is not None else None


def _service(name: str):
    return current_app.extensions[f"box_gui_{name}"]


def _ok(data: object, status: int = 200):
    return jsonify({"data": data}), status


def _error(error: BoxGUIError):
    # frappe-ui's data layer and Box GUI's lock screen both read `exc_type` / `error.message`.
    return jsonify(
        {"error": {"code": error.code, "message": error.message}, "exc_type": error.code}
    ), error.status
