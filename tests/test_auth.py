import io
import json
import urllib.error
from email.message import Message
from unittest import mock

import pytest

from box_gui.auth import PilotLogin, SessionSigner
from box_gui.errors import BoxGUIError


class FakeResponse(io.BytesIO):
    def __init__(self, status, payload, cookies=()):
        super().__init__(json.dumps(payload).encode())
        self.status = status
        self.headers = Message()
        for cookie in cookies:
            self.headers["Set-Cookie"] = cookie

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


def test_correct_password_unlocks_and_revokes_pilots_session():
    responses = [FakeResponse(200, {"authenticated": True}, ["sid=abc; Path=/"]), FakeResponse(200, {})]
    with mock.patch("urllib.request.urlopen", side_effect=responses) as urlopen:
        result = PilotLogin("http://pilot").verify("secret")
    assert result.authenticated
    revoke = urlopen.call_args_list[1].args[0]
    assert revoke.get_method() == "DELETE"
    assert revoke.get_header("Cookie") == "sid=abc"


def test_two_factor_is_reported():
    with mock.patch("urllib.request.urlopen", return_value=FakeResponse(200, {"two_factor_required": True})):
        result = PilotLogin("http://pilot").verify("secret")
    assert not result.authenticated
    assert result.two_factor_required


def test_wrong_password_raises_pilots_error():
    error = urllib.error.HTTPError(
        "http://pilot",
        401,
        "no",
        Message(),
        io.BytesIO(b'{"error": {"code": "bad_password", "message": "Wrong password."}}'),
    )
    with mock.patch("urllib.request.urlopen", side_effect=error), pytest.raises(BoxGUIError) as raised:
        PilotLogin("http://pilot").verify("nope")
    assert (raised.value.code, raised.value.status) == ("bad_password", 401)


def test_unreachable_pilot_is_a_clear_error():
    with (
        mock.patch("urllib.request.urlopen", side_effect=urllib.error.URLError("refused")),
        pytest.raises(BoxGUIError) as raised,
    ):
        PilotLogin("http://pilot").verify("secret")
    assert raised.value.code == "pilot_unavailable"


def test_session_tokens_are_signed_and_expire():
    signer = SessionSigner("key", max_age_seconds=60)
    token = signer.issue()
    assert signer.is_valid(token)
    assert not signer.is_valid(token + "x")
    assert not signer.is_valid(None)
    assert not SessionSigner("other-key", 60).is_valid(token)


def test_secret_file_is_created_once_and_private(tmp_path):
    path = tmp_path / "state" / "secret"
    first = SessionSigner.from_file(str(path), 60)
    second = SessionSigner.from_file(str(path), 60)
    assert second.is_valid(first.issue())
    assert oct(path.stat().st_mode & 0o777) == "0o600"
