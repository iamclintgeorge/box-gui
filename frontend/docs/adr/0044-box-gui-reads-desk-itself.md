# Box GUI reads Desk itself

Status: accepted. Amends ADR-0043, and replaces the server half of ADR-0023, 0024, 0030, 0031 and 0036.

## Context

The desktop's data came from a Frappe app, `frappe_os`, installed on the default site. That meant two repositories for one product, an app to install on every site, and doctypes on the site for what is really the box's own state.

## Decision

Box GUI's service builds the same data from standard Frappe, and no app is installed on the site.

- **Apps, sidebars, permissions, translations:** read from Desk's own page. `/desk` carries `frappe.boot`, the data Desk itself starts from (`box_gui/site_desk/`).
- **Doctypes, meta, cards:** `frappe.client.get_list`, `frappe.desk.form.load.getdoctype` and `number_card.get_result`, the calls Desk makes.
- **Icons, recents, wallpapers:** stored by Box GUI on the box, not on the site. They belong to the person at the screen.
- **Permissions are Desk's:** what `frappe.boot` says the user can create, write and delete. Desk leaves out read-only doctypes such as logs, so the desktop no longer offers "New" for them.

## Consequences

- Any Frappe 16 site gets native windows with nothing installed.
- An app can no longer ship an `os/` folder with applets, menus, actions or indicator rules: those files are not served over HTTP. No released app had one. Box GUI's own additions live in `box_gui/manifests/`.
- Site-wide default placements and per-site indicator overrides are gone with their doctypes.
- `frappe.boot` is Desk's internal format. If it changes, `site_desk/` is the one place to adapt; until then the site's apps open as framed pages.
