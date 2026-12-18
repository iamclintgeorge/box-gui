"""The machine itself: power, sound, network and screen, through the system's own tools.

Off unless `BOX_GUI_HOST_CONTROLS=1`, which the box sets: on a development machine "Shut Down" must not
turn off the developer's laptop. A tool that isn't installed leaves its part out of the desktop.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess

from box_gui.errors import BoxGUIError

POWER_ACTIONS = {"restart": "reboot", "shutdown": "poweroff", "sleep": "suspend"}
SINK = "@DEFAULT_AUDIO_SINK@"
SCALES = (1, 1.25, 1.5, 1.75, 2)


class Host:
    def __init__(self, enabled: bool, run=None, has_tool=None):
        self.enabled = enabled
        self._run = run or run_tool
        self._has_tool = has_tool or (lambda name: shutil.which(name) is not None)

    def status(self) -> dict:
        """What the menu bar and Settings can show; None for a part this machine doesn't have."""
        if not self.enabled:
            return {"power": False, "volume": None, "network": None, "display": None}
        return {
            "power": self._has_tool("systemctl"),
            "volume": self._try("wpctl", self.volume),
            "network": self._try("nmcli", self.network),
            "display": self._try("wlr-randr", self.display),
        }

    def power(self, action: str) -> None:
        if action not in POWER_ACTIONS:
            raise BoxGUIError("bad_request", "Choose restart, shutdown or sleep.", 400)
        self._change("systemctl", POWER_ACTIONS[action])

    # ---- sound ----

    def volume(self) -> dict:
        answer = self._run(["wpctl", "get-volume", SINK])
        level = re.search(r"([\d.]+)", answer)
        if not level:
            raise BoxGUIError("no_sound", "This machine has no sound output.", 404)
        return {"level": min(100, round(float(level[1]) * 100)), "muted": "MUTED" in answer}

    def set_volume(self, level: int, muted: bool) -> dict:
        if not 0 <= level <= 100:
            raise BoxGUIError("bad_request", "The volume is from 0 to 100.", 400)
        self._change("wpctl", "set-volume", SINK, f"{level}%")
        self._change("wpctl", "set-mute", SINK, "1" if muted else "0")
        return self.volume()

    # ---- network ----

    def network(self) -> dict:
        """The connection in use, and whether there is Wi-Fi. Cable comes before Wi-Fi, as it does
        for the traffic. Docker's bridges are not connections of the user's."""
        rows = [
            _fields(line) for line in self._run(_nmcli("DEVICE,TYPE,STATE,CONNECTION", "device")).splitlines()
        ]
        real = [row for row in rows if len(row) == 4 and row[1] in ("ethernet", "wifi")]
        online = sorted((row for row in real if row[2] == "connected"), key=lambda row: row[1])
        kind, name = (online[0][1], online[0][3]) if online else (None, None)
        return {"kind": kind, "name": name, "has_wifi": any(row[1] == "wifi" for row in real)}

    def wifi_networks(self, rescan: bool = False) -> list[dict]:
        """One entry for each name, its strongest signal, strongest first."""
        self._check("nmcli")
        listing = _nmcli(
            "IN-USE,SIGNAL,SECURITY,SSID", "device", "wifi", "list", "--rescan", "yes" if rescan else "auto"
        )
        found: dict[str, dict] = {}
        for in_use, signal, security, ssid in (_fields(line) for line in self._run(listing).splitlines()):
            known = found.get(ssid)
            if not ssid or (
                known and (known["connected"] or known["signal"] >= int(signal)) and in_use != "*"
            ):
                continue
            found[ssid] = {
                "name": ssid,
                "signal": int(signal),
                "secure": security not in ("", "--"),
                "connected": in_use == "*",
            }
        return sorted(found.values(), key=lambda network: (not network["connected"], -network["signal"]))

    def join_wifi(self, name: str, password: str = "") -> dict:
        if name not in {network["name"] for network in self.wifi_networks()}:
            raise BoxGUIError("unknown_network", f"{name} is not in range.", 404)
        # The password goes in on stdin: on the command line every user of the machine could read it.
        command = ["nmcli", "--ask", "--wait", "30", "device", "wifi", "connect", name]
        try:
            self._run(command, stdin=f"{password}\n", timeout=40)
        except BoxGUIError:
            raise BoxGUIError("wifi_failed", f"Couldn't join {name}. Check the password.", 502) from None
        return self.network()

    # ---- screen ----

    def display(self) -> dict:
        """The screen the kiosk is on: the first one that is switched on."""
        screens = json.loads(self._run(["wlr-randr", "--json"]))
        screen = next((screen for screen in screens if screen.get("enabled")), None)
        if screen is None:
            raise BoxGUIError("no_display", "No screen is switched on.", 404)
        modes = {f"{mode['width']}x{mode['height']}": mode for mode in screen.get("modes") or []}
        current = next((name for name, mode in modes.items() if mode.get("current")), None)
        return {
            "name": screen["name"],
            "mode": current,
            "modes": list(modes),
            "scale": screen.get("scale") or 1,
            "scales": SCALES,
        }

    def set_display(self, mode: str, scale: float) -> dict:
        now = self.display()
        if mode not in now["modes"] or scale not in SCALES:
            raise BoxGUIError("bad_request", "This screen can't do that.", 400)
        self._change("wlr-randr", "--output", now["name"], "--mode", mode, "--scale", str(scale))
        return self.display()

    # ---- helpers ----

    def _try(self, tool: str, read):
        if not self._has_tool(tool):
            return None
        try:
            return read()
        except (BoxGUIError, ValueError, KeyError):
            return None

    def _change(self, tool: str, *arguments: str) -> None:
        self._check(tool)
        self._run([tool, *arguments])

    def _check(self, tool: str) -> None:
        if not self.enabled or not self._has_tool(tool):
            raise BoxGUIError("not_available", "This box doesn't allow that.", 403)


def run_tool(command: list[str], stdin: str | None = None, timeout: float = 10) -> str:
    environment = {**os.environ, "LC_ALL": "C.UTF-8"}
    try:
        done = subprocess.run(
            command, input=stdin, capture_output=True, text=True, timeout=timeout, env=environment
        )
    except (OSError, subprocess.TimeoutExpired):
        raise BoxGUIError("host_failed", f"{command[0]} did not answer.", 502) from None
    if done.returncode:
        raise BoxGUIError("host_failed", done.stderr.strip() or f"{command[0]} failed.", 502)
    return done.stdout


def _nmcli(fields: str, *command: str) -> list[str]:
    return ["nmcli", "-t", "-f", fields, *command]


def _fields(line: str) -> list[str]:
    """nmcli's terse columns: split at ":", where a ":" inside a name is written "\\:"."""
    return [re.sub(r"\\(.)", r"\1", part) for part in re.split(r"(?<!\\):", line)]
