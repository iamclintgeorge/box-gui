"""What every route needs from the running app: its services, the current unlock, and the default site."""

from __future__ import annotations

from flask import current_app, jsonify, request

from box_gui.auth import SESSION_COOKIE
from box_gui.errors import BoxGUIError
from box_gui.settings import Settings
from box_gui.vault import Unlock

LOGGED_USER_PATH = "/api/method/frappe.auth.get_logged_user"


def service(name: str):
    return current_app.extensions[f"box_gui_{name}"]


def settings() -> Settings:
    return current_app.extensions["box_gui_settings"]


def current_unlock() -> Unlock | None:
    """The unlock this request's cookie points at; a valid cookie whose sessions are gone (Box GUI
    restarted) counts as locked, so the password brings the sessions back."""
    key = service("sessions").key_of(request.cookies.get(SESSION_COOKIE))
    return service("vault").get(key) if key is not None else None


def end_unlock() -> Unlock | None:
    """Forget the sessions this request's cookie points at: the desktop is locked from here on."""
    return service("vault").pop(service("sessions").key_of(request.cookies.get(SESSION_COOKIE)))


def locked() -> BoxGUIError:
    return BoxGUIError("locked", "Unlock Frappe Box to continue.", 401)


def ok(data: object, status: int = 200):
    return jsonify({"data": data}), status


def quietly(call, fallback):
    """Another service being down must not break the desktop: its part is just left out."""
    try:
        return call()
    except BoxGUIError as error:
        current_app.logger.warning("Box GUI: %s", error.message)
        return fallback


def send_to_site(
    site: str, unlock: Unlock, method: str, path: str, headers: dict | None = None, body: bytes = b""
):
    """A request sent to the site with its session, or None when the site can't be reached. A session
    the site has dropped is renewed once."""
    upstream, dropped = None, None
    for _attempt in range(2):
        sid = quietly(
            lambda dropped=dropped: service("site_sessions").get(site, unlock.pilot_sid, dropped), None
        )
        if not sid:
            return upstream
        upstream = _forward(site, sid, method, path, headers or {}, body)
        if upstream is None or upstream.status not in (401, 403) or _is_signed_in(site, sid):
            return upstream
        dropped = sid
    return upstream


def renew_site_session(site: str, unlock: Unlock) -> None:
    """Open a new session on the site if it ended the one Box GUI holds."""
    sid = quietly(lambda: service("site_sessions").get(site, unlock.pilot_sid), None)
    if sid and not _is_signed_in(site, sid):
        quietly(lambda: service("site_sessions").get(site, unlock.pilot_sid, dropped=sid), None)


def _is_signed_in(site: str, sid: str) -> bool:
    """Whether a refusal was about this one request, not about the session."""
    answer = _forward(site, sid, "GET", LOGGED_USER_PATH, {}, b"")
    return answer is not None and answer.status == 200


def _forward(site: str, sid: str, method: str, path: str, headers: dict, body: bytes):
    try:
        return service("proxy").forward(site, sid, method, path, headers, body)
    except OSError as error:
        current_app.logger.warning("Box GUI: %s did not answer: %s", site, error)
        return None
