import json

import pytest

from box_gui.errors import BoxGUIError
from box_gui.host import Host
from tests.test_app import unlocked

SCREENS = [
    {"name": "HDMI-A-2", "enabled": False},
    {
        "name": "HDMI-A-1",
        "enabled": True,
        "scale": 1.5,
        "modes": [{"width": 1920, "height": 1080, "current": True}, {"width": 1280, "height": 720}],
    },
]
ANSWERS = {
    "wpctl get-volume": "Volume: 0.42 [MUTED]\n",
    "nmcli -t -f DEVICE": (
        "docker0:bridge:connected (externally):docker0\n"
        "wlan0:wifi:connected:Cafe\\: 5G\neth0:ethernet:unavailable:\n"
    ),
    "nmcli -t -f IN-USE": (
        " :80:WPA2:Home\n*:60:WPA2:Cafe\\: 5G\n :90:WPA2:Cafe\\: 5G\n :30::Open\n :99:WPA2:\n"
    ),
    "wlr-randr --json": json.dumps(SCREENS),
}


class FakeTools:
    def __init__(self, fail=()):
        self.ran, self.typed, self.fail = [], [], fail

    def __call__(self, command, stdin=None, timeout=10):
        line = " ".join(command)
        self.ran.append(line)
        self.typed.append(stdin)
        if any(part in line for part in self.fail):
            raise BoxGUIError("host_failed", "no", 502)
        return next((answer for start, answer in ANSWERS.items() if line.startswith(start)), "")


def host(enabled=True, missing=(), fail=()):
    tools = FakeTools(fail)
    return Host(enabled, tools, lambda name: name not in missing), tools


def test_nothing_is_read_or_changed_unless_the_box_allows_it():
    machine, tools = host(enabled=False)
    assert machine.status() == {"power": False, "volume": None, "network": None, "display": None}
    changes = (
        lambda: machine.power("shutdown"),
        lambda: machine.set_volume(10, False),
        lambda: machine.wifi_networks(),
        lambda: machine.join_wifi("Home", "x"),
    )
    for change in changes:
        with pytest.raises(BoxGUIError):
            change()
    assert tools.ran == []


def test_status_leaves_out_what_the_machine_does_not_have():
    machine, _tools = host(missing=("wlr-randr",), fail=("wpctl",))
    status = machine.status()
    assert (status["power"], status["volume"], status["display"]) == (True, None, None)
    assert status["network"] == {"kind": "wifi", "name": "Cafe: 5G", "has_wifi": True}


def test_power_runs_only_known_actions():
    machine, tools = host()
    machine.power("restart")
    assert tools.ran == ["systemctl reboot"]
    with pytest.raises(BoxGUIError):
        machine.power("halt; rm")


def test_volume_is_a_percentage():
    machine, tools = host()
    assert machine.volume() == {"level": 42, "muted": True}
    machine.set_volume(70, False)
    assert "wpctl set-volume @DEFAULT_AUDIO_SINK@ 70%" in tools.ran
    with pytest.raises(BoxGUIError):
        machine.set_volume(150, False)


def test_wifi_lists_each_name_once_with_the_one_in_use_first():
    networks = host()[0].wifi_networks()
    assert [(n["name"], n["signal"], n["secure"], n["connected"]) for n in networks] == [
        ("Cafe: 5G", 60, True, True),
        ("Home", 80, True, False),
        ("Open", 30, False, False),
    ]


def test_the_wifi_password_is_typed_not_put_on_the_command_line():
    machine, tools = host()
    machine.join_wifi("Home", "secret")
    assert not any("secret" in line for line in tools.ran)
    assert "secret\n" in tools.typed
    with pytest.raises(BoxGUIError):
        machine.join_wifi("--help")


def test_the_screen_offers_its_own_sizes():
    machine, tools = host()
    screen = machine.display()
    assert (screen["name"], screen["mode"], screen["modes"], screen["scale"]) == (
        "HDMI-A-1",
        "1920x1080",
        ["1920x1080", "1280x720"],
        1.5,
    )
    machine.set_display("1280x720", 1)
    assert "wlr-randr --output HDMI-A-1 --mode 1280x720 --scale 1" in tools.ran
    with pytest.raises(BoxGUIError):
        machine.set_display("9x9", 1)


def test_the_routes_need_an_unlock_and_refuse_host_changes_by_default():
    client, services = unlocked()
    system = client.get("/box-api/system").get_json()["data"]
    assert system["metrics"]["cpu_percent"] == 12
    assert system["host"]["power"] is False
    assert client.post("/box-api/host/power", json={"action": "shutdown"}).status_code == 403
    assert client.put("/box-api/host/volume", json={"level": "loud"}).status_code == 400
    assert client.get("/box-api/notifications").get_json()["data"][0]["title"] == "Backup failed"
    client.post("/box-api/notifications/read", json={"name": "n1"})
    assert services["pilot"].read == ["n1"]
    client.delete("/box-api/session", json={})
    assert client.get("/box-api/system").status_code == 401
