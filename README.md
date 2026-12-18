<p align="center">
  <img src="frontend/public/images/box.svg" alt="Box GUI" height="72">
</p>

<h1 align="center">Box GUI</h1>

<p align="center">
  <strong>The desktop on a Frappe Box's own screen</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/python-%3E=_3.11-green.svg" alt="Python >= 3.11">
  <img src="https://img.shields.io/badge/frappe-v16-blue.svg" alt="Frappe v16">
  <img src="https://img.shields.io/badge/version-0.1.0-lightgrey.svg" alt="Version 0.1.0">
</p>

Box GUI turns a Frappe Box into a mini PC. Plug in a monitor and you get a macOS-style desktop where [Pilot](https://github.com/frappe/pilot), Harbor and your Frappe apps open as windows, while the box keeps serving your network.

It is only for the person at the box. Everyone else keeps using `frappe.local`, `pilot.local` and custom domains as before.

## Key Features

- **Your site's apps on the desktop**: the default site's apps appear in the dock and on the desktop, with nothing installed on the site
- **Native windows**: sidebars, lists and forms open as desktop windows. Apps with their own frontend, such as Gameplan, open in a framed window
- **Harbor's apps**: self-hosted apps running in Harbor appear beside your Frappe apps
- **Native apps**: Firefox opens as a real window above the desktop, drawn by the box itself
- **One unlock**: the Pilot admin password unlocks the desktop and signs you in to Pilot and Harbor
- **Always up to date**: apps you install or remove join or leave the open desktop without a reload
- **Window management**: halves and quarters, an overview of all windows, and virtual desktops
- **Control Centre and notifications**: how busy the box is, what needs an update, and what Pilot and your site want you to know
- **Files and Quick Look**: browse the site's files in the Finder, and press Space to look at a record or file without opening it
- **Make it yours**: wallpapers, app icons (right-click ▸ Set App Icon), icon positions and recent items are saved on the box; widgets and window layout stay in that browser

## Requirements

- Python 3.11+ and [uv](https://docs.astral.sh/uv/)
- Node.js and Yarn, to build the desktop
- A running Pilot bench with a Frappe v16 site. Apps on older sites open as framed pages
- Harbor (optional), for self-hosted apps

## Getting Started

Run Box GUI on a development machine against a Pilot bench:

```bash
git clone https://github.com/iamclintgeorge/box-gui
cd box-gui
scripts/link-framework-ui <path to the bench's apps/frappe>   # once
(cd frontend && yarn install && yarn build)
PILOT_PORT=7001 SITE_PORT=8000 SITE=mysite.localhost scripts/dev
```

Open <http://box.localhost:9001> and unlock it with the Pilot admin password.

| Variable | Meaning |
|---|---|
| `PILOT_PORT` | The port of Pilot's admin API |
| `SITE_PORT` | The port of the bench's web server |
| `SITE` | The default site |

`scripts/link-framework-ui` links the `ui` package that ships inside Frappe v16, because it is not published on npm.

## Keyboard

Ctrl+/ on the desktop lists every shortcut. The ones used most:

| Keys | Action |
|---|---|
| Ctrl+K | Search, run any menu command, or do a sum |
| Alt+Tab | Switch window |
| F3 | Show all windows and desktops |
| Ctrl+Alt+arrows | Move the window to a half, a quarter or the full screen |
| Alt+Shift+←/→ | Go to another desktop |
| Space | Quick Look at the row, icon or file |
| Ctrl+Z | Undo a change to the desktop's icons |
| Ctrl+Shift+L | Lock the screen |

The browser does not pass keys from Pilot's and Harbor's windows to the desktop, because they are on other host names. Click the menu bar or the desktop first.

## Configuration

Box GUI reads its settings from environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `BOX_GUI_DOMAIN` | `box.localhost` | The parent name of every window's address |
| `BOX_GUI_PILOT_ADMIN_URL` | `http://127.0.0.1:7001` | Pilot's admin API, used to unlock and to sign in to sites |
| `BOX_GUI_SITE_API_URL` | `http://127.0.0.1:8000` | The bench's web server |
| `BOX_GUI_HARBOR_API_URL` | `http://127.0.0.1:7100` | Harbor's API |
| `BOX_GUI_SITE` | (none) | The default site, until you choose one in Settings ▸ Site |
| `BOX_GUI_STATE_PATH` | `/var/lib/box-gui/state.json` | The default site, icons, recents, saved list views and wallpaper. Uploaded wallpapers and app icons go in folders beside it |
| `BOX_GUI_SECRET_PATH` | `/var/lib/box-gui/secret` | The session signing key, created on first start |
| `BOX_GUI_SESSION_HOURS` | `12` | How long an unlock lasts |
| `BOX_GUI_HOST_CONTROLS` | `0` | `1` lets the desktop shut down and restart the machine and change its sound, Wi-Fi and screen. Only set it on a box |
| `BOX_GUI_PILOT_URL`, `BOX_GUI_HARBOR_URL` | (derived) | The address of the Pilot or Harbor window, for development without the box's nginx |

### Running on a box

- `BOX_GUI_HOST_CONTROLS=1` uses `systemctl`, `wpctl`, `nmcli` and `wlr-randr`. Box GUI's user needs polkit rules for power and networking, and the kiosk session's `XDG_RUNTIME_DIR` and `WAYLAND_DISPLAY` for sound and the screen. A tool that is missing hides its part of the desktop.
- Run a single gunicorn worker with threads. Sign-in sessions live in that process's memory, so a second worker would not see them.
- The box's nginx must send `/_box-sign-in/` on `pilot.box.localhost` and `harbor.box.localhost` to Box GUI. This is how Pilot and Harbor open already signed in.

## How It Works

```text
labwc (kiosk browser) ─▶ http://box.localhost ─▶ box-gui (Flask, 127.0.0.1:9001)
                                                  ├─ /os         the desktop
                                                  ├─ /box-api    lock screen, settings, opening Pilot and Harbor
                                                  └─ the rest    the default site, signed in
windows frame: pilot.box.localhost, harbor.box.localhost, <app>.box.localhost
```

- **Desk is the source of truth.** Box GUI reads apps, sidebars and permissions from Desk's own page, and uses the same APIs as Desk for lists and forms. See [ADR 0044](frontend/docs/adr/0044-box-gui-reads-desk-itself.md).
- **The site's session stays on the server.** Box GUI passes requests to the site and keeps the session ID out of the browser.
- **Locking** ends the Pilot session. The screen locks by itself after 30 idle minutes (Settings ▸ General), but not over unsaved changes. Sessions are held only in memory, so restarting Box GUI also locks it.
- **Never stuck.** The box's screen has no reload button, so the open desktop goes to the lock screen by itself when its session ends: it expired, Box GUI restarted, or Pilot signed out. A site session that ends is renewed without asking.
- **Opening fast.** The desktop starts from the last copy of its data, then checks for changes every 10 seconds and whenever the window gets focus.
- **Harbor's apps** appear once they have a hostname or answer on their first published port. Their addresses come from Harbor, which needs `desktop_domain = "box.localhost"` under `[routing]` in its `harbor.toml`.

Socket.IO is not passed through yet, so lists and forms don't update live.

## Project Layout

| Path | Contents |
|---|---|
| `box_gui` | The Flask service: unlocking, the site proxy, Pilot and Harbor clients, saved state |
| `box_gui/site_desk` | Reads apps, sidebars and doctypes from the site's Desk |
| `frontend` | The desktop, in Vue 3 and frappe-ui, based on Frappe OS |
| `frontend/src/box` | What only Box GUI has: the lock screen, site settings and app switcher |
| `frontend/docs` | Design notes and architecture decisions |
| `scripts` | Development helpers |
| `tests` | Tests for the service |

## Development

<details>
<summary>Tests and checks</summary>

```bash
uv run --extra test pytest        # service
cd frontend
yarn test                         # desktop
yarn typecheck
```

`scripts/dev` keeps its signing key and state in `.dev/`, which git ignores.

</details>

See the [frontend docs](frontend/docs/README.md) for the desktop's design and architecture decisions.
