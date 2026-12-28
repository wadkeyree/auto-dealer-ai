import json
from datetime import datetime, timezone
from typing import Literal
from uuid import UUID

import httpx
import redis
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text

from app.acquisition import session
from app.auth import identity
from app.modules.advisor import assess
from app.modules.pricing import get_check
from app.database import provider_config
from app.modules.profit import Evaluation, calculate
from app.modules.providers import SampleAuction, SampleHistory, decode

router = APIRouter(prefix="/api/v1")


class Dealer(BaseModel):
    name: str = Field(min_length=1, max_length=100, pattern=r"\S")


@router.post("/dealerships", status_code=201)
def create(data: Dealer, db=Depends(session)):
    return {"id": db.scalar(text("SELECT new_dealer(:name)"), {"name": data.name.strip()})}


@router.post("/dealerships/{dealer_id}/invite")
def invite(dealer_id: UUID, access: Literal["viewer", "buyer"], db=Depends(session)):
    code = db.scalar(text("SELECT invite(:dealer,:access)"), {"dealer": dealer_id, "access": access})
    if not code:
        raise HTTPException(403, "Owner access required")
    return {"code": code}


class Ticket(BaseModel):
    code: UUID


@router.post("/join")
def join(ticket: Ticket, db=Depends(session)):
    dealer = db.scalar(text("SELECT redeem(:ticket)"), {"ticket": ticket.code})
    if not dealer:
        raise HTTPException(404, "Invalid or expired invitation")
    return {"id": dealer}


@router.get("/lots")
def lots(subject=Depends(identity)):
    return SampleAuction().lots()


@router.get("/vin/{vin}")
def vin_lookup(vin: str, subject=Depends(identity)):
    import re
    if not re.fullmatch("[A-HJ-NPR-Z0-9]{17}", vin):
        raise HTTPException(422, "Check VIN format")
    try:
        return decode(vin)
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
        raise HTTPException(503, "VIN service unavailable. Continue with manual details.")


def scenarios(data):
    data = data.model_copy(update={"repairs": data.repairs + data.parts + data.labor, "parts": 0, "labor": 0})
    # Lower resale rounds down and higher repair allowances round up.
    return {
        "conservative": calculate(data.model_copy(update={
            "resale": data.resale * 90 // 100, "repairs": (data.repairs * 125 + 99) // 100})),
        "expected": calculate(data),
        "optimistic": calculate(data.model_copy(update={
            "resale": data.resale * 105 // 100, "repairs": data.repairs * 90 // 100})),
    }


@router.post("/scenarios")
def compare(data: Evaluation, subject=Depends(identity)):
    return scenarios(data)


def assistant(config, dealer_id, facts, prompt=None, *, photo=None):
    if not (config.openai_api_key and config.openai_model and config.daily_ai_calls > 0):
        return "disabled", None, {}
    try:
        cache = redis.Redis.from_url(config.redis_url, socket_timeout=2, socket_connect_timeout=2)
        key = f"review:{dealer_id}:{datetime.now(timezone.utc).date()}"
        count, _ = cache.pipeline().incr(key).expire(key, 172800).execute()
        if count > config.daily_ai_calls:
            return "daily limit reached", None, {}
        content = json.dumps(facts)
        if photo:
            content = [{"type":"text","text":content},
                       {"type":"image_url","image_url":{"url":"data:image/jpeg;base64,"+photo}}]
        response = httpx.post("https://api.openai.com/v1/chat/completions",
            headers={"Authorization": "Bearer " + config.openai_api_key},
            json={"model": config.openai_model, "max_completion_tokens": 250, "store": False,
                  "messages": [
                      {"role": "system", "content": prompt or "Act as a used-vehicle acquisition advisor. Explain the main margin and market risks from these flags in plain language, then suggest two specific verification questions. No numbers, invented facts, valuations or bidding instructions. Keep under 90 words."},
                      {"role": "user", "content": content}]}, timeout=12)
        response.raise_for_status()
        body = response.json()
        return "completed", body["choices"][0]["message"]["content"], body.get("usage", {})
    except (redis.RedisError, httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
        return "unavailable", None, {}


@router.post("/dealerships/{dealer_id}/review")
def review(dealer_id: UUID, data: Evaluation, db=Depends(session)):
    if not db.scalar(text("SELECT 1 FROM memberships WHERE dealer_id=:d AND access!='viewer'"), {"d": dealer_id}):
        raise HTTPException(403, "Buyer access required")
    results = scenarios(data)
    assessment = assess(data, results, get_check(db, dealer_id, data))
    facts = dict(outcome=assessment["outcome"], above_benchmark=assessment["above_market"],
                 evidence=[row["label"] for row in assessment["comparisons"]],
                 cautions=assessment["warnings"], title=data.title, repairs_missing=results["expected"]["repair_total"] == 0,
                 target_met=results["expected"]["meets_target"],
                 downside_loss=results["conservative"]["profit"] < 0)
    checks = ["Verify title history and local resale comparables."]
    if data.source == "sample":
        checks.append(SampleHistory().lookup(data.vin))
    else:
        checks.append("No licensed vehicle history connected.")
    if facts["title"] == "salvage":
        checks.append("Confirm rebuild eligibility, structural damage and parts availability.")
    if facts["repairs_missing"]:
        checks.append("No repair allowance. Confirm with a mechanic.")
    if facts["downside_loss"]:
        checks.append("The conservative case projects a loss.")
    if not facts["target_met"]:
        checks.append("The expected case misses your target.")
    config = provider_config(db,dealer_id)
    state, advice, usage = assistant(config, dealer_id, facts)
    db.execute(text("INSERT INTO activity(dealer_id,event,metadata) VALUES(:d,'review',CAST(:m AS jsonb))"),
               {"d": dealer_id, "m": json.dumps(dict(status=state, model=config.openai_model, usage=usage, facts=facts))})
    return dict(checks=checks, ai_status=state, questions=advice, assessment=assessment)
