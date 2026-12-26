from uuid import UUID
from app.modules.valuation import Market
from typing import Annotated, Literal

from pydantic import field_validator, BaseModel, ConfigDict, Field, StringConstraints

Cents = Annotated[int, Field(strict=True, ge=0, le=10**11)]
Vin = Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, min_length=17, max_length=17)]


class Terms(BaseModel):
    model_config = ConfigDict(extra="forbid")
    auction: str = Field(default="", max_length=60)
    fee_bps: int = Field(0, strict=True, ge=0, le=10000)
    per_mile: Cents = 0
    daily: Cents = 0
    apr_bps: int = Field(0, strict=True, ge=0, le=10000)
    roi_bps: int = Field(0, strict=True, ge=0, le=100000)
    reserve: Cents = 0


class Estimate(Terms):
    miles: int = Field(0, strict=True, ge=0, le=20000)
    days: int = Field(0, strict=True, ge=0, le=3650)
    parts: Cents = 0
    labor: Cents = 0
    reconditioning: Cents = 0
    purchase: Cents
    auction_fees: Cents
    transport: Cents
    repairs: Cents
    other: Cents
    selling: Cents
    resale: Cents
    target_profit: Cents


def calculate(data: Estimate):
    freight = data.transport + data.miles * data.per_mile
    repairs = data.repairs + data.parts + data.labor
    holding = data.days * data.daily
    fixed = freight + repairs + holding + data.other + data.reconditioning

    def fees(bid):
        return data.auction_fees + (bid * data.fee_bps + 5000) // 10000

    def financing(bid):
        return (bid * data.apr_bps * data.days + 1825000) // 3650000

    def invested(bid):
        return bid + fixed + fees(bid) + financing(bid)

    def qualifies(cost):
        net = data.resale - data.selling - cost
        return (net >= data.target_profit and net * 10000 >= data.roi_bps * cost
                and (cost > 0 or not data.roi_bps))

    def ceiling(buffer):
        # Both fees and interest change with the bid. Search whole cents.
        low, high = 0, data.resale + 1
        while low + 1 < high:
            mid = (low + high) // 2
            if qualifies(invested(mid) + buffer):
                low = mid
            else:
                high = mid
        return low if qualifies(invested(low) + buffer) else None

    investment = invested(data.purchase)
    profit = data.resale - investment - data.selling
    return {
        "investment": investment,
        "profit": profit,
        "max_bid": ceiling(0),
        "risk_bid": ceiling(data.reserve),
        "break_even": investment + data.selling,
        "auction_total": fees(data.purchase),
        "transport_total": freight,
        "repair_total": repairs,
        "holding": holding,
        "financing": financing(data.purchase),
        "meets_target": qualifies(investment),
        "roi_percent": round(100 * profit / investment, 2) if investment else None,
    }


class Evaluation(Estimate):
    price_check_id: UUID | None = None
    market: Market | None = None
    vin: Vin
    title: Literal["clean", "salvage"]
    description: str = Field(default="", max_length=120)
    source: Literal["manual", "sample"] = "manual"

    @field_validator("vin")
    @classmethod
    def valid_vin(cls, vin):
        if any(c not in "ABCDEFGHJKLMNPRSTUVWXYZ0123456789" for c in vin):
            raise ValueError("Invalid VIN characters")
        return vin
