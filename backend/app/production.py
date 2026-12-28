"""Production entry point. The interactive local demo uses app.main instead."""
import os

from fastapi import HTTPException
from redis import Redis, RedisError
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.database import Settings, engine
from app.main import app


def validate(config):
    if (config.environment != "production" or config.local_demo_token
            or os.environ.get("MIGRATION_DATABASE_URL")
            or not config.auth_issuer.startswith("https://")
            or not config.auth_issuer.endswith("/") or not config.auth_audience):
        raise RuntimeError("Production requires managed sign-in and runtime credentials only")
    if config.daily_ai_calls and not (config.openai_model and config.openai_api_key):
        raise RuntimeError("AI quota enabled without model and key")
    if config.daily_market_checks and not config.marketcheck_api_key:
        raise RuntimeError("Market quota enabled without provider key")


def dependencies():
    config = Settings()
    validate(config)
    with engine().begin() as db:
        restricted = db.scalar(text("""
            SELECT NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb
              OR pg_has_role(current_user, 'dealer_runtime', 'USAGE')
              OR EXISTS (SELECT FROM pg_tables WHERE schemaname='public'
                         AND pg_has_role(current_user, tableowner, 'MEMBER')))
            FROM pg_roles WHERE rolname=current_user
        """))
        if not restricted:
            raise RuntimeError("Use a dedicated NOINHERIT runtime login")
        db.execute(text("SET LOCAL ROLE dealer_runtime"))
        if db.scalar(text("SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname=current_user")):
            raise RuntimeError("Unsafe runtime role")
        for table in ("memberships", "inventory", "deals", "cash_entries", "bank_lines",
                      "showroom", "inquiries", "customers", "vehicle_assets", "title_reviews",
                      "dealerships", "leads", "lead_events", "activity", "evaluations", "vehicles",
                      "dealer_terms", "vehicle_work", "listing_drafts", "price_checks", "operation_rules", "invitations", "provider_limits", "trade_resales", "obligations"):
            if not db.scalar(text("SELECT row_security_active(CAST(:name AS regclass))"),dict(name=table)):
                raise RuntimeError("Missing tenant isolation")
    with Redis.from_url(config.redis_url, socket_connect_timeout=2, socket_timeout=2) as cache:
        cache.ping()


@app.get("/ready", include_in_schema=False)
def ready():
    try:
        dependencies()
    except (SQLAlchemyError, RedisError, RuntimeError, ValueError):
        raise HTTPException(503, "Dependencies unavailable")
    return {"status":"ready"}
