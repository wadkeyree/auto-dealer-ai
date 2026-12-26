from datetime import date, timedelta

import pytest
from pydantic import ValidationError

from app.modules.valuation import Market, value_market

TODAY = date(2026, 12, 26)


def listing(i, **values):
    return dict(reference=f"Stock {i}", mileage=60000, observed=TODAY, title="clean",
                price=1000000 + i) | values


def market(rows):
    return Market(vehicle="Accord EX", region="Austin", mileage=40000,
                  title="clean", basis="sold", listings=rows)


def test_filters_and_boundaries():
    rows = [listing(1), listing(2), listing(3, observed=TODAY-timedelta(days=90)),
            listing(4, title="salvage"), listing(5, mileage=60001),
            listing(6, observed=TODAY-timedelta(days=91)), listing(7, observed=TODAY+timedelta(days=1))]
    result = value_market(market(rows), TODAY)
    assert result["count"] == 3 and result["median"] == 1000002
    assert list(map(bool, result["exclusions"])) == [False]*3 + [True]*4
    assert value_market(market(rows), TODAY+timedelta(days=2))["count"] == 3
    assert value_market(market(rows[:3]), TODAY+timedelta(days=1))["median"] is None


def test_even_prices_round_half_up_and_flag_spread():
    result = value_market(market([listing(i) for i in (900000, 0, 2, 1)]), TODAY)
    assert result["median"] == 1000002 and result["wide_spread"]
    assert result["low"] == 1000000 and result["high"] == 1900000


@pytest.mark.parametrize("bad", [dict(reference=" stock  1 "), dict(price=0),
                                 dict(price=1.2), dict(reference=" "), dict(mileage=-1)])
def test_rejects_invalid_rows(bad):
    with pytest.raises(ValidationError):
        market([listing(1), listing(2, **bad)])
