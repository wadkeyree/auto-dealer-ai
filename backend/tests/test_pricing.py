import os
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.auth import identity
from app.database import engine
from app.main import app
from app.modules.pricing import PriceRequest, predict

vehicle = dict(vin="1HGCM82633A004352", miles=60000, zip="02110")


@pytest.mark.parametrize("price, expected", [(13000.005,1300001), (None,None), (-1,None), ("100",None)])
def test_provider_contract(monkeypatch, price, expected):
    def get(url, **kwargs):
        assert url == "https://api.marketcheck.com/v2/predict/car/us/marketcheck_price"
        assert kwargs["params"] == dict(vehicle, dealer_type="independent", api_key="fixture")
        return httpx.Response(200, request=httpx.Request("GET",url), json={"marketcheck_price":price})
    monkeypatch.setattr(httpx,"get",get)
    assert predict(PriceRequest(**vehicle),"fixture") == expected


@pytest.mark.skipif(not os.getenv("TEST_POSTGRES"), reason="requires migrated local database")
def test_price_check_and_review(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT","local")
    monkeypatch.setenv("MARKETCHECK_API_KEY","fixture")
    monkeypatch.setenv("DAILY_MARKET_CHECKS","0")
    monkeypatch.setenv("DAILY_AI_CALLS","0")
    requests = []
    def simulate(url, **kwargs):
        requests.append(url)
        if len(requests)==1:
            raise httpx.ReadTimeout("fixture")
        return httpx.Response(200, request=httpx.Request("GET",url), json={"marketcheck_price":13000})
    monkeypatch.setattr(httpx,"get",simulate)
    owner = str(uuid4())
    app.dependency_overrides[identity] = lambda: owner
    client = TestClient(app)
    a,b = [client.post("/api/v1/dealerships", json={"name":"Price fixture"}).json()["id"] for _ in range(2)]
    base = "/api/v1/dealerships/"+a
    path = base+"/price-check"
    try:
        assert client.post(path,json=vehicle).status_code == 503
        monkeypatch.setenv("DAILY_MARKET_CHECKS","2")
        assert client.post(path,json=dict(vehicle, zip="1")).status_code == 422
        assert client.post(path,json=vehicle).status_code == 502
        quote = client.post(path,json=vehicle).json()
        assert quote["price"] == 1300000
        assert client.post(path,json=vehicle).status_code == 429
        assert len(requests)==2
        data = dict(purchase=1000000, auction_fees=50000, transport=30000, repairs=80000,
                    other=40000, selling=20000, resale=1460000, target_profit=200000,
                    vin=vehicle["vin"], title="clean", price_check_id=quote["id"])
        result = client.post(base+"/review",json=data).json()["assessment"]
        assert result["comparisons"][0]["gap"] == 160000
        assert result["comparisons"][0]["benchmark_profit"] == 80000
        assert result["headroom"] == 40000 and result["above_market"]
        saved = client.post(base+"/evaluations",json=data).json()
        assert saved["result"]["price_check"]["id"] == quote["id"]
        for changes in [dict(title="salvage"),dict(source="sample"),dict(vin="5YJ3E1EA7KF317000")]:
            assert client.post(base+"/review",json=data|changes).status_code == 422
        assert client.post(base.replace(a,b)+"/review",json=data).status_code == 422
        with engine().begin() as db:
            db.execute(text("UPDATE price_checks SET created_at=now()-interval '25 hours' WHERE dealer_id=:a"),{"a":a})
            db.execute(text("UPDATE memberships SET access='viewer' WHERE dealer_id=:b"),{"b":b})
        assert client.post(base+"/review",json=data).status_code == 422
        assert client.post(path.replace(a,b),json=vehicle).status_code == 403
        assert len(requests)==2
    finally:
        app.dependency_overrides.clear()
        with engine().begin() as db:
            for table in ("activity","evaluations","vehicles","memberships","dealerships"):
                key = "id" if table=="dealerships" else "dealer_id"
                db.execute(text(f"DELETE FROM {table} WHERE {key} IN (:a,:b)"),{"a":a,"b":b})


@pytest.mark.skipif(not os.getenv("TEST_POSTGRES"), reason="requires migrated local database")
def test_usage(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT","local")
    monkeypatch.setenv("DAILY_AI_CALLS","0")
    monkeypatch.setenv("MARKETCHECK_API_KEY","fixture")
    monkeypatch.setenv("DAILY_MARKET_CHECKS","5")
    subject=str(uuid4())
    app.dependency_overrides[identity]=lambda:subject
    c=TestClient(app)
    d=c.post("/api/v1/dealerships",json={"name":"Test limits"}).json()["id"]
    base="/api/v1/dealerships/"+d
    try:
        data=dict(version=0,ai=None,market=0)
        assert c.post(base+"/usage",json=dict(data,market=6)).status_code==422
        assert c.post(base+"/usage",json=data).json()["limits"]["market"]==0
        assert c.post(base+"/usage",json=data).status_code==409
        assert c.post(base+"/price-check",json=vehicle).status_code==503
    finally:
        app.dependency_overrides.clear()
        with engine().begin() as db:
            for table in ("activity","memberships","dealerships"):
                key="id" if table=="dealerships" else "dealer_id"
                db.execute(text(f"DELETE FROM {table} WHERE {key}=:d"),dict(d=d))
