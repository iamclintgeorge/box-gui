from email.message import Message
from unittest import mock

import pytest

from box_gui.auth import PilotLogin, SessionSigner
from box_gui.errors import BoxGUIError


def headers(*cookies):
    message = Message()
    for cookie in cookies:
        message["Set-Cookie"] = cookie
    return message


def test_correct_password_unlocks_and_keeps_pilots_session():
    with mock.patch(
        "box_gui.auth.request_json", return_value=(200, headers("sid=abc; Path=/"), {"authenticated": True})
    ):
        result = PilotLogin("http://pilot").verify("secret")
    assert result.authenticated
    assert result.pilot_sid == "abc"


def test_two_factor_is_reported():
    with mock.patch(
        "box_gui.auth.request_json", return_value=(200, headers(), {"two_factor_required": True})
    ):
        result = PilotLogin("http://pilot").verify("secret")
    assert not result.authenticated and result.two_factor_required


def test_wrong_password_raises_pilots_error():
    payload = {"error": {"code": "bad_password", "message": "Wrong password."}}
    with (
        mock.patch("box_gui.auth.request_json", return_value=(401, headers(), payload)),
        pytest.raises(BoxGUIError) as raised,
    ):
        PilotLogin("http://pilot").verify("nope")
    assert (raised.value.code, raised.value.status) == ("bad_password", 401)


def test_revoke_signs_pilots_session_out():
    with mock.patch("box_gui.auth.request_json") as request:
        PilotLogin("http://pilot").revoke("abc")
        PilotLogin("http://pilot").revoke(None)
    request.assert_called_once_with(
        "DELETE", "http://pilot/api/v1/auth/session", headers={"Cookie": "sid=abc"}
    )


def test_session_tokens_are_signed_carry_their_key_and_expire():
    signer = SessionSigner("key", max_age_seconds=60)
    token = signer.issue("unlock-1")
    assert signer.key_of(token) == "unlock-1"
    assert signer.is_valid(token)
    assert signer.key_of(token + "x") is None
    assert signer.key_of(None) is None
    assert SessionSigner("other-key", 60).key_of(token) is None


def test_secret_file_is_created_once_and_private(tmp_path):
    path = tmp_path / "state" / "secret"
    first = SessionSigner.from_file(str(path), 60)
    second = SessionSigner.from_file(str(path), 60)
    assert second.is_valid(first.issue())
    assert oct(path.stat().st_mode & 0o777) == "0o600"
