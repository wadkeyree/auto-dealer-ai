import pytest
from fastapi import HTTPException

from app import production
from app.database import Settings


def test_production_guard(monkeypatch):
    monkeypatch.delenv("MIGRATION_DATABASE_URL", raising=False)
    config = Settings(_env_file=None, database_url="postgresql://localhost/fixture",
                      environment="production", local_demo_token="", auth_audience="dealer",
                      auth_issuer="https://issuer.example/", daily_ai_calls=0, daily_market_checks=0)
    production.validate(config)
    for overrides in (dict(environment="local"), dict(local_demo_token="demo"),
                      dict(auth_issuer="http://unsafe/"),dict(auth_audience=""),
                      dict(daily_market_checks=5, marketcheck_api_key="")):
        with pytest.raises(RuntimeError):
            production.validate(config.model_copy(update=overrides))
    monkeypatch.setenv("MIGRATION_DATABASE_URL","fixture")
    with pytest.raises(RuntimeError):
        production.validate(config)


def test_ready_failure(monkeypatch):
    def unavailable():
        raise RuntimeError("details")
    monkeypatch.setattr(production,"dependencies",unavailable)
    with pytest.raises(HTTPException) as err:
        production.ready()
    assert err.value.status_code==503 and "details" not in err.value.detail


def test_no_cache():
    from fastapi.testclient import TestClient
    response = TestClient(production.app).get("/api/v1/dealerships")
    assert response.status_code == 401
    assert response.headers["cache-control"] == "private, no-store"
