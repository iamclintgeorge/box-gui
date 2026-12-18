"""The calls the desktop makes for itself. They answer like a Frappe method (`{"message": …}`) at
`/api/method/box_gui.<name>`, next to the site's own methods, so the desktop uses one client for both."""

from __future__ import annotations

import json

from flask import Blueprint, Response, current_app, jsonify, request, send_from_directory

from box_gui import __version__
from box_gui.app_icons import ICONS_URL
from box_gui.boot import build_boot
from box_gui.catalog import HARBOR_LOGO_PATH, framed_site_apps, harbor_apps, system_apps
from box_gui.context import (
    current_unlock,
    end_unlock,
    locked,
    ok,
    quietly,
    send_to_site,
    service,
    settings,
)
from box_gui.desk_cache import Desk
from box_gui.errors import BoxGUIError
from box_gui.native_apps import native_apps
from box_gui.site_desk.api import SiteApi
from box_gui.site_desk.desk import SiteDesk, doctype_contributions, load_site_desk
from box_gui.site_desk.doctype_meta import doctype_meta, load_meta
from box_gui.vault import Unlock
from box_gui.wallpapers import UPLOADS_URL

METHODS = "/api/method/box_gui."
APPS_PATH = "/api/method/frappe.apps.get_apps"

desktop_api = Blueprint("desktop_api", __name__)


# ---- the desktop's data ----------------------------------------------------------------------


@desktop_api.get(f"{METHODS}boot")
def boot():
    """From the last copy when there is one; the desktop then asks `changes`."""
    return jsonify({"message": _build(current_desk())})


@desktop_api.get("/box-api/changes")
def changes():
    """The desktop's data again if it differs from `version`: an app was installed or removed. The
    open desktop asks every few seconds, so this is also where it learns that Pilot signed it out."""
    site, unlock = service("state").default_site, current_unlock()
    if not quietly(lambda: service("login").is_signed_in(unlock.pilot_sid), True):
        end_unlock()
        raise locked()
    latest = _build(service("desks").refresh(site, lambda: load_desk(site, unlock)))
    changed = latest["box_version"] != request.args.get("version")
    return ok({"csrf_token": latest["csrf_token"], "boot": latest if changed else None})


@desktop_api.get("/box-api/versions")
def versions():
    """What About shows. A part that doesn't answer has no version."""
    unlock = current_unlock()
    found = {
        "Box GUI": __version__,
        "Pilot": quietly(lambda: service("pilot").version(unlock.pilot_sid), None),
        "Harbor": quietly(lambda: service("harbor").version(unlock.harbor_sid), None),
    }
    return ok([{"name": name, "version": version} for name, version in found.items()])


def warm_up(unlock: Unlock) -> None:
    """Load the desktop's data while the browser is still opening the desktop after an unlock."""
    app, site = current_app._get_current_object(), service("state").default_site

    def load():
        with app.app_context():
            service("desks").get(site, lambda: load_desk(site, unlock))

    service("background")(load)


def current_desk() -> Desk:
    site, unlock = service("state").default_site, current_unlock()
    return service("desks").get(site, lambda: load_desk(site, unlock))


def load_desk(site: str, unlock: Unlock) -> Desk:
    """The default site's Desk and Harbor's apps. A site whose Desk can't be read this way still shows
    its apps, as framed windows; with no site there are Box GUI's and Harbor's apps alone."""
    from_harbor = _harbor_apps(unlock)
    if not site:
        return Desk(harbor_apps=from_harbor)
    api = _site_api(site, unlock)
    try:
        site_desk = load_site_desk(api)
    except BoxGUIError as error:
        current_app.logger.warning("Box GUI: %s: %s", site, error.message)
        if error.code == "site_unavailable":
            return Desk(harbor_apps=from_harbor, is_complete=False)
        site_desk = None
    if site_desk:
        return Desk(site_desk, harbor_apps=from_harbor)
    listing = quietly(lambda: json.loads(api.get(APPS_PATH)).get("message") or [], None)
    framed = framed_site_apps(listing or [])
    return Desk(framed_apps=framed, harbor_apps=from_harbor, is_complete=listing is not None)


def _build(desk: Desk) -> dict:
    state = service("state")
    return build_boot(
        desk, system_apps(settings()), state, state.default_site, service("wallpapers").shipped()
    )


def _site_api(site: str, unlock: Unlock) -> SiteApi:
    app = current_app._get_current_object()

    def send(path: str):
        with app.app_context():  # the lists are read in parallel threads
            return send_to_site(site, unlock, "GET", path)

    return SiteApi(send)


def _harbor_apps(unlock: Unlock) -> list[dict]:
    if not unlock.harbor_sid:
        return []
    harbor, sid = service("harbor"), unlock.harbor_sid
    on_screen = native_apps(quietly(lambda: harbor.desktop_apps(sid)["apps"], []))
    return on_screen + harbor_apps(quietly(lambda: harbor.web_apps(sid), []))


@desktop_api.get(f"{HARBOR_LOGO_PATH}<app_id>")
def harbor_logo(app_id: str):
    sid = current_unlock().harbor_sid
    logo = service("harbor").logo(sid, app_id) if sid else None
    if logo is None or not logo[0].startswith("image/"):
        raise BoxGUIError("no_logo", "This app has no logo.", 404)
    # Served as an image only: an SVG opened by itself must not run as a page of Box GUI's.
    headers = {"Cache-Control": "private, max-age=86400", "Content-Security-Policy": "sandbox"}
    return Response(logo[1], headers=headers, content_type=logo[0])


# ---- doctypes --------------------------------------------------------------------------------


@desktop_api.get(f"{METHODS}get_doctype_meta")
def get_doctype_meta():
    desk, meta = _readable_doctype()
    if meta is None:
        raise BoxGUIError("DoesNotExistError", "There is no such doctype, or you can't read it.", 404)
    return jsonify({"message": doctype_meta(desk, meta)})


@desktop_api.get(f"{METHODS}resolve_doctype")
def resolve_doctype():
    """A doctype no Desk sidebar lists, so a link to it can still open; null when there is none."""
    desk, meta = _readable_doctype()
    if meta is None:
        return jsonify({"message": None})
    rows = doctype_contributions(desk, meta["name"], meta.get("module"))
    return jsonify({"message": {"schemaVersion": 1, "contributions": rows}})


@desktop_api.get(f"{METHODS}search_doctypes")
def search_doctypes():
    desk = current_desk().site_desk
    return jsonify({"message": desk.search_doctypes(request.args.get("text", "")) if desk else []})


def _readable_doctype() -> tuple[SiteDesk | None, dict | None]:
    doctype, desk = request.args.get("doctype", ""), current_desk().site_desk
    if desk is None or doctype not in desk.readable:
        return desk, None
    return desk, load_meta(_site_api(service("state").default_site, current_unlock()), doctype)


# ---- what the user arranged ------------------------------------------------------------------


@desktop_api.post(f"{METHODS}save_placement")
def save_placement():
    """Move, rename, remove or pin an icon. Only what is sent changes."""
    body = request.get_json()
    change: dict = {"hidden": bool(body.get("hidden"))}
    if body.get("position"):
        change["position"] = _json_object(body["position"])
    if body.get("label") is not None:
        change["label"] = str(body["label"])
    service("state").save_placement(_region(body), _json_object(body.get("surface_ref")), change)
    return jsonify({"message": {"saved": True}})


@desktop_api.post(f"{METHODS}delete_placement")
def delete_placement():
    body = request.get_json()
    service("state").delete_placement(_region(body), _json_object(body.get("surface_ref")))
    return jsonify({"message": {"deleted": True}})


@desktop_api.post(f"{METHODS}set_app_icon")
def set_app_icon():
    """Give an app an icon of the user's own; with no `image`, its original one again."""
    body, state, icons = request.get_json(), service("state"), service("app_icons")
    app = body.get("app")
    rows = _build(current_desk())["registry"]["contributions"]
    if app not in {row["name"] for row in rows if row["type"] == "app"}:
        raise BoxGUIError("DoesNotExistError", "There is no such app.", 404)
    previous = state.app_icons.get(app)
    url = icons.save(body["image"]) if body.get("image") else None
    state.set_app_icon(app, url)
    icons.delete(previous)
    return jsonify({"message": {"logo": url}})


@desktop_api.get(f"{ICONS_URL}/<file>")
def app_icon_file(file: str):
    return send_from_directory(service("app_icons").folder.absolute(), file, max_age=31536000)


@desktop_api.post(f"{METHODS}record_recent")
def record_recent():
    state = service("state")
    state.add_recent(state.default_site, _json_object(request.get_json().get("surface_ref")))
    return jsonify({"message": {"saved": True}})


@desktop_api.post(f"{METHODS}forget_recent")
def forget_recent():
    state = service("state")
    state.forget_recent(state.default_site, _json_object(request.get_json().get("surface_ref")))
    return jsonify({"message": {"saved": True}})


# ---- saved list views ------------------------------------------------------------------------


@desktop_api.get(f"{METHODS}get_views")
def get_views():
    state = service("state")
    return jsonify({"message": state.views(state.default_site, request.args.get("doctype", ""))})


@desktop_api.post(f"{METHODS}save_view")
def save_view():
    body, state = request.get_json(), service("state")
    name, doctype = str(body.get("name") or "").strip()[:80], str(body.get("doctype") or "")
    if not name or not doctype:
        raise BoxGUIError("ValidationError", "Give the view a name.", 400)
    state.save_view(state.default_site, doctype, name, _json_object(body.get("layout")))
    return jsonify({"message": state.views(state.default_site, doctype)})


@desktop_api.post(f"{METHODS}delete_view")
def delete_view():
    body, state = request.get_json(), service("state")
    doctype = str(body.get("doctype") or "")
    state.delete_view(state.default_site, doctype, str(body.get("name") or ""))
    return jsonify({"message": state.views(state.default_site, doctype)})


@desktop_api.post(f"{METHODS}set_wallpaper")
def set_wallpaper():
    state, name = service("state"), request.get_json().get("name")
    if name not in {held["name"] for held in service("wallpapers").shipped() + state.uploads}:
        raise BoxGUIError("DoesNotExistError", "There is no such wallpaper.", 404)
    state.set_wallpaper(name)
    return jsonify({"message": {"name": name}})


@desktop_api.post(f"{METHODS}upload_wallpaper")
def upload_wallpaper():
    body = request.get_json()
    wallpaper = service("wallpapers").save(
        str(body.get("label") or ""), body.get("image"), body.get("thumbnail"), bool(body.get("dark"))
    )
    service("state").add_upload(wallpaper)
    return jsonify({"message": wallpaper})


@desktop_api.post(f"{METHODS}delete_wallpaper")
def delete_wallpaper():
    name = request.get_json().get("name")
    if name not in {held["name"] for held in service("state").uploads}:
        raise BoxGUIError("PermissionError", "Only your own wallpapers can be deleted.", 403)
    service("state").delete_upload(name)
    service("wallpapers").delete(name)
    return jsonify({"message": {"deleted": True}})


@desktop_api.get(f"{UPLOADS_URL}/<file>")
def wallpaper_file(file: str):
    return send_from_directory(service("wallpapers").uploads.absolute(), file, max_age=31536000)


def _region(body: dict) -> str:
    if body.get("region") not in {"dock", "desktop"}:
        raise BoxGUIError("ValidationError", "An icon is in the dock or on the desktop.", 400)
    return body["region"]


def _json_object(value: object) -> dict:
    try:
        parsed = json.loads(value) if isinstance(value, str) else value
    except json.JSONDecodeError:
        parsed = None
    if not isinstance(parsed, dict):
        raise BoxGUIError("ValidationError", "Expected a JSON object.", 400)
    return parsed
