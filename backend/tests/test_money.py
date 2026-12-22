from decimal import Decimal

import pytest

from app.money import BAM_RATE, MoneyError, margin_percent, rate_for, to_eur_cents


def test_eur_is_unchanged():
    assert to_eur_cents(123450, "EUR", "1") == 123450


def test_bam_uses_the_fixed_peg():
    # 1,955.83 KM is exactly €1,000.00
    assert to_eur_cents(195583, "BAM", BAM_RATE) == 100000
    # 100.00 KM = 51.129188... EUR -> 5112.9188 cents -> 5113
    assert to_eur_cents(10000, "BAM", BAM_RATE) == 5113
    assert rate_for("BAM") == "0.511292"


def test_usd_uses_the_rate_entered_with_the_amount():
    assert to_eur_cents(100000, "USD", "0.92") == 92000
    assert to_eur_cents(1999, "USD", "0.923456") == 1846  # 1846.0... -> 1846


def test_rounding_is_half_up_per_line():
    # 0.5 cent rounds up, not to even
    assert to_eur_cents(1, "USD", "0.5") == 1
    assert to_eur_cents(3, "USD", "0.5") == 2  # 1.5 -> 2
    assert to_eur_cents(5, "USD", "0.5") == 3  # 2.5 -> 3 (banker's rounding would give 2)


def test_totals_are_the_sum_of_rounded_lines():
    lines = [(5, "USD", "0.5"), (5, "USD", "0.5")]
    per_line = [to_eur_cents(c, cur, r) for c, cur, r in lines]
    assert per_line == [3, 3]
    assert sum(per_line) == 6  # converting the total (10 * 0.5 = 5) would give 5


def test_usd_rate_rules():
    assert rate_for("EUR") == "1"
    assert rate_for("USD", "0.920000") == "0.92"
    with pytest.raises(MoneyError):
        rate_for("USD", None)
    with pytest.raises(MoneyError):
        rate_for("USD", "0")
    with pytest.raises(MoneyError):
        rate_for("USD", "0.1234567")
    with pytest.raises(MoneyError):
        rate_for("USD", "abc")
    with pytest.raises(MoneyError):
        rate_for("GBP")


def test_margin_one_decimal_half_up():
    assert margin_percent(184200, 1879600) == "9.8"
    assert margin_percent(-5000, 100000) == "-5.0"
    assert margin_percent(1, 0) is None
    eighth = margin_percent(1, 8)
    assert eighth is not None
    assert Decimal(eighth) == Decimal("12.5")
