from collections.abc import Callable
from datetime import datetime
from zoneinfo import ZoneInfo

COMPANY_TIMEZONE = ZoneInfo("Europe/Sarajevo")

Clock = Callable[[], datetime]


def company_now() -> datetime:
    return datetime.now(COMPANY_TIMEZONE).replace(tzinfo=None)
