"""Comparable pricing for dealer-selected vehicles, in USD cents."""
from datetime import date, datetime, timezone
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Miles = Annotated[int, Field(strict=True, ge=0, le=2_000_000)]
Title = Literal["clean", "salvage"]
Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]


class Comparable(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reference: Label
    observed: date
    title: Title
    mileage: Miles
    price: int = Field(strict=True, gt=0, le=10**11)


class Market(BaseModel):
    model_config = ConfigDict(extra="forbid")
    vehicle: Label
    region: Label
    title: Title
    mileage: Miles
    basis: Literal["asking", "sold"]
    listings: list[Comparable] = Field(min_length=1, max_length=20)

    @model_validator(mode="after")
    def distinct_sources(self):
        refs = {" ".join(x.reference.casefold().split()) for x in self.listings}
        if len(refs) != len(self.listings):
            raise ValueError("Each listing needs a distinct reference")
        return self


def value_market(market: Market, today: date | None = None):
    today = today or datetime.now(timezone.utc).date()
    prices = []
    exclusions = []
    for item in market.listings:
        reasons = []
        age = (today - item.observed).days
        if age < 0:
            reasons.append("Future date")
        if age > 90:
            reasons.append("Older than 90 days")
        if item.title != market.title:
            reasons.append("Different title")
        if abs(item.mileage - market.mileage) > 20000:
            reasons.append("Mileage gap over 20,000 mi")
        exclusions.append(reasons)
        if not reasons:
            prices.append(item.price)
    prices.sort()
    n = len(prices)
    result = dict(as_of=today.isoformat(), count=n, exclusions=exclusions,
                  median=None, low=None, high=None, wide_spread=False)
    if n >= 3:
        median = (prices[(n - 1) // 2] + prices[n // 2] + 1) // 2
        result.update(median=median, low=prices[0], high=prices[-1],
                      wide_spread=(prices[-1] - prices[0]) * 4 > median)
    return result
