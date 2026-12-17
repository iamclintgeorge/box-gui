"""The Box GUI web service: the lock-screen session, the app list, and the built frontend."""

from __future__ import annotations

from pathlib import Path

from flask import Flask, current_app, jsonify, request, send_from_directory

from box_gui.auth import SESSION_COOKIE, PilotLogin, SessionSigner
from box_gui.catalog import launcher_apps
from box_gui.errors import BoxGUIError
from box_gui.settings import Settings

STATIC_DIR = Path(__file__).parent / "static"
PUBLIC_ROUTES = {("GET", "/api/session"), ("POST", "/api/session")}


def create_app(settings: Settings | None = None, pilot_login=None, sessions=None) -> Flask:
    settings = settings or Settings.from_env()
    app = Flask(__name__, static_folder=None)
    app.extensions["box_gui_settings"] = settings
    app.extensions["box_gui_login"] = pilot_login or PilotLogin(settings.pilot_admin_url)
    app.extensions["box_gui_sessions"] = sessions or SessionSigner.from_file(
        settings.secret_path, settings.session_hours * 3600
    )
    app.before_request(_guard_api)
    app.register_error_handler(BoxGUIError, _error)
    app.add_url_rule("/api/session", "get_session", _get_session, methods=["GET"])
    app.add_url_rule("/api/session", "create_session", _create_session, methods=["POST"])
    app.add_url_rule("/api/session", "delete_session", _delete_session, methods=["DELETE"])
    app.add_url_rule("/api/apps", "apps", _apps, methods=["GET"])
    app.add_url_rule("/", "index", _spa)
    app.add_url_rule("/<path:path>", "spa", _spa)
    return app


def _guard_api() -> None:
    if not request.path.startswith("/api/"):
        return
    if request.method not in {"GET", "HEAD"} and not request.is_json:
        # A cross-site form cannot send JSON without a CORS preflight, so this blocks CSRF.
        raise BoxGUIError("bad_request", "Send JSON with Content-Type: application/json.", 415)
    if (request.method, request.path) in PUBLIC_ROUTES:
        return
    if not _sessions().is_valid(request.cookies.get(SESSION_COOKIE)):
        raise BoxGUIError("locked", "Unlock Box GUI to continue.", 401)


def _get_session():
    return _ok({"unlocked": _sessions().is_valid(request.cookies.get(SESSION_COOKIE))})


def _create_session():
    body = request.get_json(silent=True) or {}
    result = current_app.extensions["box_gui_login"].verify(
        str(body.get("password", "")), str(body.get("otp", ""))
    )
    response, status = _ok(
        {"unlocked": result.authenticated, "two_factor_required": result.two_factor_required}
    )
    if result.authenticated:
        settings = current_app.extensions["box_gui_settings"]
        response.set_cookie(
            SESSION_COOKIE,
            _sessions().issue(),
            max_age=settings.session_hours * 3600,
            httponly=True,
            samesite="Strict",
        )
    return response, status


def _delete_session():
    response, status = _ok({"unlocked": False})
    response.delete_cookie(SESSION_COOKIE)
    return response, status


def _apps():
    return _ok(launcher_apps(current_app.extensions["box_gui_settings"]))


def _spa(path: str = ""):
    if path.startswith("api/"):
        raise BoxGUIError("not_found", "No such API route.", 404)
    if path and (STATIC_DIR / path).is_file():
        return send_from_directory(STATIC_DIR, path)
    if not (STATIC_DIR / "index.html").is_file():
        return "Box GUI's frontend is not built yet: run `yarn build` in frontend/.", 503
    return send_from_directory(STATIC_DIR, "index.html")


def _sessions() -> SessionSigner:
    return current_app.extensions["box_gui_sessions"]


def _ok(data: object, status: int = 200):
    return jsonify({"data": data}), status


def _error(error: BoxGUIError):
    return jsonify({"error": {"code": error.code, "message": error.message}}), error.status
