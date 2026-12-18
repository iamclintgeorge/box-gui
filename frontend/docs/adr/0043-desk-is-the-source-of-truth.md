# Desk is the single source of truth; Frappe OS is a viewer over it

> **Status:** Accepted (2026-12-17). Slices 1 (apps) and 2 (workspaces) implemented.
> **Supersedes** the opt-in half of ADR-0021 and ADR-0030 (an app is an OS app because it ships
> `os/app.json`) and ADR-0042's `OS Workspace` seeding. A later slice will retire the OS-owned
> doctype-display copies (`config/*`).

Frappe OS kept its own copy of things Desk already owns: which apps exist (`os/app.json`, the
hardcoded frappe/crm/erpnext in `config/apps.ts` and the placement baseline), each app's workspaces
(the seeded `OS Workspace` rows), and doctype display (`config/doctypes.ts`). Copies drift. An app
installed from Pilot that ships no `os/` folder (Gameplan) never appeared, and a site where the
`OS Workspace` seed never ran shows apps with no workspaces.

## Decision

Desk is the only source of truth. Frappe OS reads Desk and never keeps a parallel list, and it
does not change Desk: every change lives in `frappe/os_core/` and `frappe-os/`.

- **Which apps, and who sees them:** exactly the apps Desk's own app switcher shows the user,
  in Desk's order, read by calling Desk's boot code (`frappe.boot.load_desktop_data`,
  `on_apps_screen`). Desk's `add_to_apps_screen` `has_permission` gate applies unchanged.
- **App identity:** title and logo come from Desk (`add_to_apps_screen`, `app_title`,
  `app_logo_url`). `os/app.json` may still add OS-only extras (`color`, `glyph`,
  `default_surface`), but never decides membership, title or logo.
- **Apps with their own frontend:** an app whose Desk route is not a Desk page (`/g`, `/raven`)
  gets a generated **framed applet** (`<app>-web`, ADR-0020) carrying the route, rendered by the
  bundled `FramedRoute` iframe. No app has to ship an applet file to be openable. An app whose
  `os/app.json` declares a `default_surface` keeps it and gets no generated applet.
- **Default desktop and dock:** the placement baseline (ADR-0023) pins every Desk app, in Desk's
  order. User and site placements still layer on top.
- **Workspaces:** an app's workspaces are Desk's (`app_data.workspaces`), in Desk's order, and a
  workspace's doctypes are the doctype links of Desk's own permission-filtered sidebar for it
  (`workspace_sidebar_item`). The default is the workspace the app's Desk route opens
  (`/app/build` → Build). The `OS Workspace` doctype and its seeding are gone; a patch drops the
  table. Singles and child tables are left out until the OS can open them.
- **Boot registry doctypes:** the doctypes in the user's Desk sidebars, not a fixed list. Any other
  doctype still resolves on demand.
- **Dashboard cards:** a workspace's cards are Desk's Number Cards for it, permission-checked like
  Desk, valued by Desk's `number_card.get_result`. Report and Custom cards and cards with dynamic
  filters (JavaScript Desk evaluates in the browser) are left out for now.

## What the OS still owns

State Desk has no notion of, stored as **references only** (an app or doctype name, never a copied
title, logo or label): window geometry, placements, recents, wallpapers, dock position, the
command/action model, indicator rules and applets. A reference to something Desk no longer shows
is dropped, so it can never go stale.

## Consequences

- Installing an app with `add_to_apps_screen` is enough for it to appear in Frappe OS.
- `manifest.installed_os_apps` is gone; `desk_apps.app_names()` is the one membership list.
- The OS boot builds Desk's `app_data` once per request, the same work Desk does on every load.
