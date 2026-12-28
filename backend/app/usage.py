from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field
from redis import Redis, RedisError
from sqlalchemy import text

from app import crm
from app.database import Settings

router = APIRouter(prefix="/api/v1/dealerships/{dealer_id}/usage")


class Limits(crm.Form):
    version: int = Field(strict=True, ge=0)
    ai: int | None = Field(strict=True, ge=0, le=2147483647)
    market: int | None = Field(strict=True, ge=0, le=2147483647)


def owner(context=Depends(crm.writer)):
    if context[2]!="owner":
        raise HTTPException(403,"Owner access required.")
    return context


@router.get("")
def usage(context=Depends(owner)):
    db,d,_=context
    config=Settings()
    day=datetime.now(timezone.utc).date()
    params=dict(d=d)
    current=db.execute(text("SELECT version,ai,market FROM provider_limits WHERE dealer_id=:d"),
                       params).mappings().first()
    market=db.scalar(text("""
        SELECT count(*) FROM price_checks WHERE dealer_id=:d
        AND created_at>=date_trunc('day',now(),'UTC')
    """),params)
    tokens=db.scalar(text("""
        SELECT COALESCE(sum((metadata->'usage'->>'total_tokens')::bigint),0)
        FROM activity WHERE dealer_id=:d AND created_at>=date_trunc('month',now(),'UTC')
        AND jsonb_typeof(metadata->'usage'->'total_tokens')='number'
    """),params)
    ai=None
    if config.daily_ai_calls>0:
        try:
            with Redis.from_url(config.redis_url,socket_connect_timeout=1,socket_timeout=1) as cache:
                ai=int(cache.get(f"review:{d}:{day}") or 0)
        except (RedisError, ValueError):
            pass
    return dict(limits=current or dict(version=0,ai=None,market=None),day=day,
                maximum=dict(ai=max(0,config.daily_ai_calls) if config.openai_api_key and config.openai_model else 0,
                             market=max(0,config.daily_market_checks) if config.marketcheck_api_key else 0),
                used=dict(ai=ai,market=market),tokens=tokens)


@router.post("")
def save(data: Limits, context=Depends(owner)):
    db,d,_=context
    prior=usage(context)
    if prior["limits"]["version"]!=data.version:
        raise HTTPException(409,"Limits changed. Refresh usage.")
    for key in ("ai","market"):
        value=getattr(data,key)
        if value is not None and value>prior["maximum"][key]:
            raise HTTPException(422,"Use a limit within the platform allowance.")
    db.execute(text("""
        INSERT INTO provider_limits(dealer_id,version,ai,market) VALUES(:d,1,:ai,:market)
        ON CONFLICT(dealer_id) DO UPDATE SET version=provider_limits.version+1,
            ai=excluded.ai,market=excluded.market
    """),dict(d=d,ai=data.ai,market=data.market))
    crm.activity(db,d,"limits",ai=data.ai,market=data.market)
    return usage(context)
