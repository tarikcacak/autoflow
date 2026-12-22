"""Currencies, rates and conversion to EUR.

Rules (spec §2.5):
- Amounts are whole cents with a currency (EUR, BAM or USD) and a rate to EUR.
- EUR's rate is 1. BAM is pegged at 1.95583 BAM = 1 EUR. USD rates are typed in with the amount.
- Each line converts to EUR cents with Decimal and rounds half-up to whole cents.
  Totals are sums of converted lines. Floats are never used for money.
"""

from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

from app.i18n import t

CURRENCIES = ("EUR", "BAM", "USD")
BAM_PER_EUR = Decimal("1.95583")
# Stored with each BAM amount for reference. Conversion divides by the peg exactly.
BAM_RATE = str((Decimal(1) / BAM_PER_EUR).quantize(Decimal("0.000001"), rounding=ROUND_HALF_UP))
MAX_RATE_PLACES = 6
UNKNOWN_CURRENCY = "Unknown currency {currency}. Use EUR, BAM or USD."


class MoneyError(ValueError):
    pass


def parse_rate(value) -> Decimal:
    """A USD rate typed in by a person: positive, at most 6 decimal places."""
    try:
        rate = Decimal(str(value).strip())
    except (InvalidOperation, AttributeError):
        raise MoneyError(t("Enter the rate as a number, for example 0.92.")) from None
    if not rate.is_finite() or rate <= 0:
        raise MoneyError(t("The rate must be more than 0."))
    exponent = rate.as_tuple().exponent
    if isinstance(exponent, int) and -exponent > MAX_RATE_PLACES:
        raise MoneyError(t("Use at most 6 decimal places for the rate."))
    return rate


def rate_for(currency: str, usd_rate=None) -> str:
    """The rate_to_eur to store with a new amount."""
    if currency == "EUR":
        return "1"
    if currency == "BAM":
        return BAM_RATE
    if currency == "USD":
        if usd_rate is None or str(usd_rate).strip() == "":
            raise MoneyError(t("Enter the USD to EUR rate for this amount."))
        return format(parse_rate(usd_rate).normalize(), "f")
    raise MoneyError(t(UNKNOWN_CURRENCY, currency=currency))


def known_currency(currency: object) -> str:
    if not isinstance(currency, str) or currency not in CURRENCIES:
        raise MoneyError(t(UNKNOWN_CURRENCY, currency=currency))
    return currency


def round_cents(value: Decimal) -> int:
    return int(value.quantize(Decimal(1), rounding=ROUND_HALF_UP))


def to_eur_cents(cents: int, currency: str, rate: str | Decimal | None = None) -> int:
    """Convert one line to EUR cents, rounded half-up."""
    if cents is None:
        return 0
    amount = Decimal(int(cents))
    if currency == "EUR":
        return int(cents)
    if currency == "BAM":
        return round_cents(amount / BAM_PER_EUR)
    if currency == "USD":
        if rate is None:
            raise MoneyError(t("A USD amount needs its rate."))
        return round_cents(amount * Decimal(str(rate)))
    raise MoneyError(t(UNKNOWN_CURRENCY, currency=currency))


def money(cents: int | None, currency: str | None = "EUR") -> dict | None:
    if cents is None:
        return None
    return {"cents": int(cents), "currency": currency or "EUR"}


def eur(cents: int) -> dict:
    return {"cents": int(cents), "currency": "EUR"}


def margin_percent(profit_cents: int, net_sale_cents: int) -> str | None:
    """Profit ÷ net sale as a percentage with one decimal place, e.g. "9.8"."""
    if not net_sale_cents:
        return None
    pct = Decimal(profit_cents) * 100 / Decimal(net_sale_cents)
    return str(pct.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))
