from box_gui.state import State


def test_starts_from_the_configured_site_then_remembers_the_choice(tmp_path):
    state = State(str(tmp_path / "box" / "state.json"), initial_site="mysite1")
    assert state.default_site == "mysite1"
    state.set_default_site("erp.local")
    assert State(str(tmp_path / "box" / "state.json"), initial_site="mysite1").default_site == "erp.local"


def test_a_broken_state_file_falls_back_to_the_configured_site(tmp_path):
    path = tmp_path / "state.json"
    path.write_text("{ not json")
    assert State(str(path), initial_site="mysite1").default_site == "mysite1"


def test_icon_changes_add_up_and_can_be_undone(tmp_path):
    state = State(str(tmp_path / "state.json"))
    state.set_default_site("erp.local")
    state.save_pin("dock", "box-pilot", {"position": {"order": 3}})
    state.save_pin("dock", "box-pilot", {"label": "Servers"})
    assert state.pins == {"dock:box-pilot": {"position": {"order": 3}, "label": "Servers"}}
    state.delete_pin("dock", "box-pilot")
    assert (state.pins, state.default_site) == ({}, "erp.local")
