"""What the Control Centre, the notifications and the system panes of Settings ask for."""

from __future__ import annotations

from flask import Blueprint, request

from box_gui.context import current_unlock, ok, quietly, service
from box_gui.errors import BoxGUIError

system_api = Blueprint("system_api", __name__, url_prefix="/box-api")


@system_api.get("/system")
def get_system():
    sid = current_unlock().pilot_sid
    return ok(
        {"metrics": quietly(lambda: service("pilot").metrics(sid), None), "host": service("host").status()}
    )


@system_api.get("/updates")
def get_updates():
    return ok(service("pilot").updates(current_unlock().pilot_sid))


@system_api.post("/updates")
def check_updates():
    """Ask the update servers now. Installing stays in Pilot's window, which shows its progress."""
    return ok(service("pilot").updates(current_unlock().pilot_sid, check=True))


# ---- Pilot's notifications. The site's own come from the site. --------------------------------


@system_api.get("/notifications")
def get_notifications():
    return ok(quietly(lambda: service("pilot").notifications(current_unlock().pilot_sid), []))


@system_api.post("/notifications/read")
def read_notifications():
    """Mark one read by its `name`, or all of them."""
    service("pilot").read_notifications(current_unlock().pilot_sid, request.get_json().get("name"))
    return ok({"read": True})


# ---- the machine -----------------------------------------------------------------------------


@system_api.post("/host/power")
def power():
    service("host").power(str(request.get_json().get("action", "")))
    return ok({"started": True})


@system_api.put("/host/volume")
def set_volume():
    body = request.get_json()
    return ok(service("host").set_volume(_number(body, "level", int), bool(body.get("muted"))))


@system_api.get("/host/wifi")
def get_wifi():
    return ok(service("host").wifi_networks(rescan=request.args.get("rescan") == "1"))


@system_api.put("/host/wifi")
def join_wifi():
    body = request.get_json()
    return ok(service("host").join_wifi(str(body.get("name", "")), str(body.get("password", ""))))


@system_api.put("/host/display")
def set_display():
    body = request.get_json()
    return ok(service("host").set_display(str(body.get("mode", "")), _number(body, "scale", float)))


def _number(body: dict, key: str, kind: type):
    try:
        return kind(body[key])
    except (KeyError, TypeError, ValueError):
        raise BoxGUIError("bad_request", f"{key} must be a number.", 400) from None
