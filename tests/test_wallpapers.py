import base64

import pytest

from box_gui.errors import BoxGUIError
from box_gui.wallpapers import Wallpapers

WEBP = base64.b64encode(b"RIFF\x00\x00\x00\x00WEBPdata").decode()


def test_photos_come_with_a_readable_name_and_one_colour_is_the_default(tmp_path):
    (tmp_path / "casey-horner-O0R5XZfKUGQ-unsplash.webp").touch()
    photo, *colours = Wallpapers(tmp_path, tmp_path / "uploads").shipped()
    assert (photo["label"], photo["category"]) == ("Casey Horner", "Photos")
    assert photo["thumbnail"] == "/_box/wallpapers/thumbnails/casey-horner-O0R5XZfKUGQ-unsplash.webp"
    assert [held["name"] for held in colours if held["isDefault"]] == ["duotone"]


def test_an_upload_is_kept_as_two_files_until_it_is_deleted(tmp_path):
    wallpapers = Wallpapers(tmp_path, tmp_path / "uploads")
    saved = wallpapers.save("Beach", WEBP, WEBP, dark=True)
    assert (saved["isGlobal"], saved["label"]) == (False, "Beach")
    assert len(list((tmp_path / "uploads").iterdir())) == 2
    wallpapers.delete("../../etc/passwd")
    wallpapers.delete(saved["name"])
    assert list((tmp_path / "uploads").iterdir()) == []


@pytest.mark.parametrize("image", [None, "not base64!", base64.b64encode(b"<svg>").decode()])
def test_only_webp_images_are_kept(tmp_path, image):
    with pytest.raises(BoxGUIError):
        Wallpapers(tmp_path, tmp_path / "uploads").save("x", image, WEBP, dark=False)
    assert not (tmp_path / "uploads").exists()
