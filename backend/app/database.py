from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import create_engine


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[2] / ".env", extra="ignore"
    )
    database_url: str
    local_demo_token: str = ""
    environment: str = "production"
    auth_issuer: str = ""
    auth_audience: str = ""
    openai_api_key: str = ""
    openai_model: str = ""
    daily_ai_calls: int = 0
    enable_photo_review: bool = False
    marketcheck_api_key: str = ""
    daily_market_checks: int = 0
    redis_url: str = "redis://localhost:6379/0"


@lru_cache
def engine():
    return create_engine(Settings().database_url, pool_pre_ping=True, hide_parameters=True)


def provider_config(db, dealer):
    from sqlalchemy import text
    config = Settings()
    caps = db.execute(text("SELECT ai,market FROM provider_limits WHERE dealer_id=:d"),
                      {"d":dealer}).first()
    if caps:
        if caps.ai is not None:
            config.daily_ai_calls=min(config.daily_ai_calls,caps.ai)
        if caps.market is not None:
            config.daily_market_checks=min(config.daily_market_checks,caps.market)
    return config
