"""Programs such as Firefox that open as real windows on the box's screen, above the desktop.
Harbor starts them; the compositor draws them."""

from __future__ import annotations

from flask import Blueprint, Response, current_app

from box_gui.context import current_unlock, ok, quietly, service
from box_gui.errors import BoxGUIError
from box_gui.harbor import NO_DESKTOP_APPS

PATH = "/box-api/native-apps"
# The desktop opens an app with this prefix through Harbor, not in a window of its own.
ID_PREFIX = "box-native-"

native_api = Blueprint("native_apps", __name__, url_prefix=PATH)


def native_apps(installed: list[dict]) -> list[dict]:
    """Harbor's desktop apps, as apps of the desktop. They have no page, so no address."""
    return [
        {
            "id": f"{ID_PREFIX}{app['name']}",
            "title": app["title"],
            "url": "about:blank",
            "logo": f"{PATH}/{app['name']}/logo",
        }
        for app in installed
    ]


def close_native_apps() -> None:
    """Locking the desktop must not leave a browser open on top of the lock screen."""
    app = current_app._get_current_object()

    def close():
        with app.app_context():
            quietly(service("harbor").close_desktop_apps, None)

    service("background")(close)


@native_api.get("")
def list_native_apps():
    return ok(quietly(lambda: service("harbor").desktop_apps(_harbor_sid()), NO_DESKTOP_APPS))


@native_api.post("/<name>/open")
def open_native_app(name: str):
    return ok(service("harbor").open_desktop_app(_harbor_sid(), name))


@native_api.post("/hide")
def hide_native_apps():
    return ok(service("harbor").hide_desktop_apps(_harbor_sid()))


@native_api.get("/<name>/logo")
def native_app_logo(name: str):
    logo = service("harbor").desktop_logo(_harbor_sid(), name)
    if logo is None:
        raise BoxGUIError("no_logo", "This app has no logo.", 404)
    return Response(logo, headers={"Cache-Control": "private, max-age=86400"}, content_type="image/png")


def _harbor_sid() -> str:
    sid = current_unlock().harbor_sid
    if not sid:
        raise BoxGUIError("service_unavailable", "Harbor isn't running. Lock and unlock to try again.", 503)
    return sid
