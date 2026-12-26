from decimal import Decimal, ROUND_HALF_UP

import httpx
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text


class PriceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    vin: str = Field(pattern=r"^[A-HJ-NPR-Z0-9]{17}$")
    miles: int = Field(strict=True, ge=0, le=2_000_000)
    zip: str = Field(pattern=r"^[0-9]{5}$")


def predict(request: PriceRequest, key: str):
    try:
        response = httpx.get(
            "https://api.marketcheck.com/v2/predict/car/us/marketcheck_price",
            params={**request.model_dump(), "api_key": key, "dealer_type": "independent"},
            headers={"Accept": "application/json"}, timeout=8, follow_redirects=False,
        )
        response.raise_for_status()
        body = response.json()
        if not isinstance(body, dict) or body.get("vin", request.vin) != request.vin:
            return None
        price = body.get("marketcheck_price")
        if type(price) not in (float, int) or not 0.01 <= price <= 10**9:
            return None
        return int((Decimal(str(price)) * 100).to_integral_value(rounding=ROUND_HALF_UP))
    except (ValueError, httpx.HTTPError):
        # Provider request URLs contain credentials. Never forward the exception.
        return None


def get_check(db, dealer_id, data):
    if data.price_check_id is None:
        return None
    row = db.execute(text("""
        SELECT id, provider, price, miles, zip, created_at
        FROM price_checks WHERE dealer_id=:d AND id=:id AND vin=:vin
        AND price IS NOT NULL AND created_at >= now() - interval '24 hours'
    """), {"d": dealer_id, "id": data.price_check_id, "vin": data.vin}).mappings().first()
    if not row or data.title != "clean" or data.source != "manual":
        raise HTTPException(422, "Price check expired or mismatched. Detach it or request a new one.")
    return dict(row, id=str(row.id), created_at=row.created_at.isoformat())
