from collections.abc import Generator
from contextlib import contextmanager
from contextvars import ContextVar

from app.messages import MESSAGES, PHASE_LABELS, STAGE_LABELS

LANGUAGES = ("en", "de", "es")
DEFAULT_LANGUAGE = "en"
TRANSLATED = ("de", "es")
LANGUAGE_HEADER = b"accept-language"
QUALITY_PREFIX = "q="
FULL_QUALITY = 1.0

_language: ContextVar[str] = ContextVar("language", default=DEFAULT_LANGUAGE)


def _quality(params: list[str]) -> float:
    for param in params:
        param = param.strip()
        if param.startswith(QUALITY_PREFIX):
            try:
                return float(param[len(QUALITY_PREFIX) :])
            except ValueError:
                return 0.0
    return FULL_QUALITY


def pick_language(header: str | None) -> str:
    choices: list[tuple[float, int, str]] = []
    for position, part in enumerate((header or "").split(",")):
        tag, *params = part.split(";")
        primary = tag.strip().lower().split("-")[0]
        if primary in LANGUAGES:
            choices.append((_quality(params), -position, primary))
    return max(choices)[2] if choices else DEFAULT_LANGUAGE


def current_language() -> str:
    return _language.get()


@contextmanager
def using_language(language: str) -> Generator[None]:
    token = _language.set(language if language in LANGUAGES else DEFAULT_LANGUAGE)
    try:
        yield
    finally:
        _language.reset(token)


def t(template: str, **values: object) -> str:
    language = current_language()
    text = template
    if language in TRANSLATED and template in MESSAGES:
        text = MESSAGES[template][TRANSLATED.index(language)]
    return text.format(**values) if values else text


def stage_label(stage: str) -> str:
    return STAGE_LABELS[current_language()].get(stage, stage)


def phase_label(phase: str) -> str:
    return PHASE_LABELS[current_language()].get(phase, phase)


class LanguageMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        header = dict(scope.get("headers") or []).get(LANGUAGE_HEADER, b"").decode("latin-1")
        with using_language(pick_language(header)):
            await self.app(scope, receive, send)
