# Box GUI

The desktop on a Frappe Box's own screen. It replaces the kiosk dashboard: a macOS-style desktop where Pilot, Harbor and your sites open as windows, so a Frappe Box works as a mini PC while it keeps serving the network.

Box GUI is only for the person at the box. LAN and remote users keep using `frappe.local`, `pilot.local` and custom domains, exactly as before.

## How it works

```text
cage (kiosk browser) ─▶ http://box.localhost ─▶ box-gui (Flask, 127.0.0.1:9001)
                                                  ├─ /os         the desktop (the original Frappe OS frontend)
                                                  ├─ /box-api    lock screen, default site, opening Pilot and Harbor
                                                  └─ the rest    the default site, signed in
windows frame: pilot.box.localhost, harbor.box.localhost, <app>.apps.box.localhost
```

- **The desktop** is the original Frappe OS frontend. `frontend/src/box/` holds what only Box GUI has: the lock screen, the default site setting, the Frappe mark and the app switcher.
- **The default site's apps** appear directly in the dock and on the desktop. Change the site in Settings ▸ Site. They open as native windows (sidebar, lists, forms); an app with its own frontend, such as Gameplan, opens in a framed window. Nothing is installed on the site.
- **Where the site's apps come from.** `box_gui/site_desk/` reads Desk's own page (`frappe.boot`: apps, sidebars, permissions) and the standard APIs Desk uses for doctypes and cards. Desk stays the only source of truth. This needs Frappe 16; the apps of an older site open as framed pages. See [ADR 0044](frontend/docs/adr/0044-box-gui-reads-desk-itself.md).
- **Passing through to the site.** The desktop calls the site at Box GUI's own address. The site's session (`sid`) stays on the server; its other cookies reach the browser, because apps with their own frontend read them. Socket.IO is not passed through, so there are no live updates yet.
- **Lock screen.** The Pilot admin password unlocks Box GUI, which signs in to Pilot and Harbor. Sessions are kept in memory only, so restarting Box GUI locks it. Locking ends Pilot's session; the site's session stays in Box GUI's memory, out of the browser's reach, because opening one takes over a second.
- **Opening fast.** The desktop starts from Box GUI's last copy of its data (`desk_cache.py`) and then asks `/box-api/changes`, again every 10 seconds and when the window gets focus. An app installed or removed, on the site or in Harbor, joins or leaves the desktop without a reload.
- **Harbor's apps.** A running app appears once it has a name in nginx or answers HTTP on its first published port. Its window opens `http://<app>.apps.box.localhost`, with that port when it has no name.
- **Pilot and Harbor open signed in.** `/box-api/enter/<name>` redirects to `/_box-sign-in/<name>` on that app's own name with a one-time ticket; Box GUI sets the app's cookie there and moves on to the app. The box's nginx must therefore send `/_box-sign-in/` on `pilot.box.localhost` and `harbor.box.localhost` to Box GUI.
- **Icons, recents and wallpapers** are saved by Box GUI on the box (`state.json` and the `wallpapers` folder beside it), not on the site.

## Settings

Read from the environment (`BOX_GUI_*`):

| Variable | Default | Meaning |
|---|---|---|
| `BOX_GUI_DOMAIN` | `box.localhost` | The parent name every window is framed under |
| `BOX_GUI_PILOT_ADMIN_URL` | `http://127.0.0.1:7001` | Pilot's admin API: the lock screen and site logins |
| `BOX_GUI_SITE_API_URL` | `http://127.0.0.1:8000` | The bench's web server, where the default site is reached |
| `BOX_GUI_HARBOR_API_URL` | `http://127.0.0.1:7100` | Harbor's API, for its apps |
| `BOX_GUI_SITE` | (none) | The default site until one is chosen in Settings |
| `BOX_GUI_STATE_PATH` | `/var/lib/box-gui/state.json` | The default site, icons, recents and wallpaper; uploaded wallpapers go in a folder beside it |
| `BOX_GUI_SECRET_PATH` | `/var/lib/box-gui/secret` | The session signing key, created on first start |
| `BOX_GUI_SESSION_HOURS` | `12` | How long an unlock lasts |
| `BOX_GUI_PILOT_URL`, `BOX_GUI_HARBOR_URL` | (derived) | Override a window's URL, for development without the box's nginx |

## Develop

```bash
scripts/link-framework-ui <path to a v16 frappe app>   # once: the @framework/ui package
cd frontend && yarn install && yarn build                       # builds into box_gui/static/
cd .. && scripts/dev                                             # against a running Pilot bench
```

Open `http://box.localhost:9001`. `scripts/dev` uses the dev-frappe-os bench; set `PILOT_PORT`, `SITE_PORT` and `SITE` for another one. Run one gunicorn worker with threads: an unlock's sessions live in that process's memory.

## Test

```bash
uv run --extra test pytest        # service
cd frontend && yarn test          # desktop
cd frontend && yarn typecheck
```
