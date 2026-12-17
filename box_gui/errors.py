"""Errors the API returns as JSON, each with a stable code and a message for the screen."""

from __future__ import annotations


class BoxGUIError(Exception):
    def __init__(self, code: str, message: str, status: int = 400):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status
