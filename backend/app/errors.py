"""Errors the services raise. The API turns them into {"error": {"code", "message", "fields"?}}."""

from app.stages import RuleError  # noqa: F401  (409)


class NotFound(Exception):
    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


class Invalid(Exception):
    """A validation error (422). `fields` maps a field name to what is wrong with it."""

    def __init__(self, message: str, fields: dict[str, str] | None = None):
        super().__init__(message)
        self.message = message
        self.fields = fields or {}
