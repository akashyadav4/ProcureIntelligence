"""Errors of the workspace API, in the problem+json shape."""
from __future__ import annotations


class Problem(Exception):
    def __init__(self, status: int, code: str, title: str, detail: str | None = None, field: str | None = None):
        super().__init__(title)
        self.status, self.code, self.title, self.detail, self.field = status, code, title, detail, field

    def body(self) -> dict:
        out = {"type": "about:blank", "title": self.title, "status": self.status, "code": self.code}
        if self.detail:
            out["detail"] = self.detail
        if self.field:
            out["errors"] = [{"field": self.field, "message": self.detail or self.title}]
        return out


def not_found(what: str) -> Problem:
    return Problem(404, "not_found", f"No such {what}")


def invalid(field: str, message: str) -> Problem:
    return Problem(422, "invalid_input", "Invalid input", message, field)


def no_data(field: str, message: str) -> Problem:
    """The request is well formed, but nothing loaded or built can serve it."""
    return Problem(422, "data_not_available", "Not available yet", message, field)


def unavailable(*pairs: tuple[str, str]) -> list[dict]:
    """What an answer could not include, and why."""
    return [{"item": item, "reason": reason} for item, reason in pairs]
