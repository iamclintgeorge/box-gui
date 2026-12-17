# Box GUI

The desktop on a Frappe Box's own screen. It replaces the kiosk dashboard: a macOS-style desktop where Pilot, Harbor and your sites open as windows, so a Frappe Box works as a mini PC while it keeps serving the network.

Box GUI is only for the person at the box. LAN and remote users keep using `frappe.local`, `pilot.local` and custom domains, exactly as before.

## How it works

```text
cage (kiosk browser) ─▶ http://box.localhost ─▶ box-gui (Flask, 127.0.0.1:9001)
                                                  ├─ lock screen: Pilot admin password, checked by Pilot
                                                  └─ windows frame local names:
                                                       pilot.box.localhost   → Pilot admin
                                                       harbor.box.localhost  → Harbor
                                                       <site>.box.localhost  → a Frappe site
```

- **One local parent name.** Every service is framed under `*.box.localhost`, so a login inside a window keeps its cookie: the browser treats them all as one site. Browsers send any `*.localhost` name to the box itself, so no DNS or `/etc/hosts` entry is needed. The box's nginx routes each name, listening on loopback only.
- **Lock screen.** The Pilot admin password unlocks Box GUI. Box GUI asks Pilot to check it, the same way Harbor signs in, and keeps none of Pilot's tokens.

## Settings

Read from the environment (`BOX_GUI_*`):

| Variable | Default | Meaning |
|---|---|---|
| `BOX_GUI_DOMAIN` | `box.localhost` | The parent name every window is framed under |
| `BOX_GUI_PILOT_ADMIN_URL` | `http://127.0.0.1:7001` | Pilot's admin, used to check the lock screen password |
| `BOX_GUI_SITE` | (none) | The default site, shown in the dock |
| `BOX_GUI_SECRET_PATH` | `/var/lib/box-gui/secret` | The session signing key, created on first start |
| `BOX_GUI_SESSION_HOURS` | `12` | How long an unlock lasts |
| `BOX_GUI_PILOT_URL`, `BOX_GUI_HARBOR_URL`, `BOX_GUI_SITE_URL` | (derived) | Override a window's URL, for development without the box's nginx |

## Develop

```bash
cd frontend && yarn install && yarn build      # builds into box_gui/static/
cd .. && BOX_GUI_PILOT_ADMIN_URL=http://127.0.0.1:7000 \
  BOX_GUI_PILOT_URL=http://pilot.box.localhost:7000/ \
  BOX_GUI_SECRET_PATH=/tmp/box-gui-secret \
  uv run gunicorn -b 127.0.0.1:9001 box_gui.wsgi:app
```

Open `http://box.localhost:9001`. For live frontend reloads, run `yarn dev` in `frontend/` (port 5373; `/api` is proxied to 9001).

## Test

```bash
uv run --extra test pytest        # service
cd frontend && yarn test          # window manager
cd frontend && yarn typecheck
```
