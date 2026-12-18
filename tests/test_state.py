from concurrent.futures import ThreadPoolExecutor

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
    pilot = {"app": "box-pilot"}
    state.save_placement("dock", pilot, {"position": {"order": 3}})
    state.save_placement("dock", pilot, {"label": "Servers"})
    assert list(state.placements.values()) == [
        {"region": "dock", "ref": pilot, "position": {"order": 3}, "label": "Servers"}
    ]
    state.delete_placement("dock", pilot)
    assert (state.placements, state.default_site) == ({}, "erp.local")


def test_recents_are_newest_first_once_each_per_site(tmp_path):
    state = State(str(tmp_path / "state.json"))
    for name in [*map(str, range(60)), "58"]:
        state.add_recent("a", {"doctype": "ToDo", "name": name})
    assert [ref["name"] for ref in state.recents("a")][:3] == ["58", "59", "57"]
    assert len(state.recents("a")) == 50
    assert state.recents("b") == []


def test_deleting_the_chosen_wallpaper_clears_the_choice(tmp_path):
    state = State(str(tmp_path / "state.json"))
    state.add_upload({"name": "mine"})
    state.set_wallpaper("mine")
    state.delete_upload("mine")
    assert (state.uploads, state.wallpaper) == ([], None)


def test_changes_from_several_threads_are_all_kept(tmp_path):
    state = State(str(tmp_path / "state.json"))
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda n: state.save_placement("dock", {"app": str(n)}, {}), range(40)))
    assert len(state.placements) == 40


def test_a_deleted_record_leaves_the_recents(tmp_path):
    state = State(str(tmp_path / "state.json"))
    for name in ("a", "b"):
        state.add_recent("site", {"name": name})
    state.forget_recent("site", {"name": "b"})
    assert state.recents("site") == [{"name": "a"}]
