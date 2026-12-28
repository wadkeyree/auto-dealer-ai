import os
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.acquisition import identity
from app.database import engine
from app.main import app
from app.modules.profit import Estimate, calculate

costs = dict(purchase=1000000, auction_fees=50000, transport=30000, repairs=80000,
             other=40000, selling=20000, resale=1460000, target_profit=200000)
client = TestClient(app)

@pytest.fixture(autouse=True)
def local_environment(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "local")


def test_profit():
    investment_result = calculate(Estimate(**costs))
    assert investment_result.items() >= dict(investment=1200000, profit=240000,
        roi_percent=20, max_bid=1040000, meets_target=True).items()
    zero = Estimate(**dict.fromkeys(costs, 0))
    assert calculate(zero)["roi_percent"] is None
    assert calculate(Estimate(**dict(costs, resale=1)))["max_bid"] is None


def test_api(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "local")
    monkeypatch.setenv("LOCAL_DEMO_TOKEN", "a"*32)
    url = "/api/v1/profit"
    headers = {"Authorization": "Bearer " + "a"*32}
    assert client.post(url, json=costs).status_code == 401
    for value in [-1, 1.1, True, "12"]:
        assert client.post(url, headers=headers, json=dict(costs, purchase=value)).status_code == 422
    assert client.post(url, headers=headers, json=costs).json()["profit"] == 240000
    monkeypatch.setenv("ENVIRONMENT", "production")
    assert client.post(url, headers=headers, json=costs).status_code == 401


@pytest.mark.skipif(not os.getenv("TEST_POSTGRES"), reason="requires migrated local database")
def test_isolation():
    a, b = uuid4(), uuid4()
    actor = str(uuid4())
    with engine().begin() as db:
        for dealer in (a, b):
            db.execute(text("INSERT INTO dealerships VALUES (:id,'Test')"), {"id": dealer})
        db.execute(text("INSERT INTO memberships VALUES (:id,:who,'buyer')"), {"id": a,"who":actor})
    app.dependency_overrides[identity] = lambda: actor
    url = f"/api/v1/dealerships/{a}/evaluations"
    data = dict(costs, vin="1hgcm82633a004352", title="clean")
    try:
        assert len(client.get("/api/v1/dealerships").json()) == 1
        assert client.post(url.replace(str(a), str(b)), json=data).status_code == 404
        first = client.post(url, json=data).json()
        assert first["vehicle_id"] == client.post(url, json=data).json()["vehicle_id"]
        assert len(client.get(url).json()) == 2
        from datetime import datetime, timezone
        today = datetime.now(timezone.utc).date().isoformat()
        market = dict(vehicle="Honda", region="Austin", mileage=50000, title="clean", basis="asking",
                      listings=[dict(reference=str(i), mileage=50100, title="clean", observed=today,
                                     price=data["resale"]+i) for i in (-1,0,1)])
        priced = dict(data, market=market, description="Honda")
        assert client.post(url, json=dict(priced, resale=123)).status_code == 422
        assert client.post(url, json=dict(priced, title="salvage")).status_code == 422
        stored = client.post(url, json=priced).json()
        assert stored["result"]["valuation"]["median"] == data["resale"]
        assert stored["inputs"]["market"] == market
        base = url.removesuffix("/evaluations")
        assert client.post(base+"/terms", json={}).status_code == 403
        assert client.post(base+"/inventory/"+first["id"]).status_code == 201
        assert client.post(base+"/inventory/"+first["id"]).status_code == 409
        app.dependency_overrides[identity] = lambda: str(b)
        assert client.get(base+"/inventory").json() == []
        assert client.get(url).json() == []
        with engine().begin() as db:
            db.execute(text("INSERT INTO memberships VALUES (:id,:who,'viewer')"), {"id": a,"who":str(b)})
        assert client.post(url, json=data).status_code == 403
        assert client.post(base+"/terms", json={}).status_code == 403
        assert client.post(base+"/inventory/"+first["id"]).status_code == 403
    finally:
        app.dependency_overrides.clear()
        with engine().begin() as db:
            for table in ("activity","invitations","evaluations","vehicles","memberships","dealerships"):
                key = "id" if table == "dealerships" else "dealer_id"
                db.execute(text(f"DELETE FROM {table} WHERE {key} IN (:a,:b)"), {"a":a,"b":b})


def test_signed_identity(monkeypatch):
    import time
    import jwt
    from types import SimpleNamespace
    from cryptography.hazmat.primitives.asymmetric import rsa
    from app import auth

    issuer = "https://login.example.test/"
    monkeypatch.setenv("AUTH_ISSUER", issuer)
    monkeypatch.setenv("AUTH_AUDIENCE", "dealer")
    monkeypatch.setenv("ENVIRONMENT", "local")
    private = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    key = SimpleNamespace(key=private.public_key())
    monkeypatch.setattr(auth, "keys", lambda _: SimpleNamespace(get_signing_key_from_jwt=lambda _: key))
    now = int(time.time())
    for overrides, expected in [({}, 200), ({"exp": now-1},401), ({"aud":"other"},401), ({"iss":"wrong"},401)]:
        claims = dict(iss=issuer, aud="dealer", iat=now, exp=now+120, sub="buyer")
        token = jwt.encode(claims | overrides, private, algorithm="RS256")
        assert client.post("/api/v1/profit", headers={"Authorization":"Bearer "+token}, json=costs).status_code == expected


def test_provider_and_scenarios(monkeypatch):
    from app import workflows
    import httpx
    app.dependency_overrides[identity] = lambda: "test"
    try:
        sample = client.get("/api/v1/lots").json()[1]
        assert sample["simulated"] and sample["title"] == "salvage"
        url = "/api/v1/vin/" + sample["vin"]
        def offline(_):
            raise httpx.ConnectTimeout("offline")
        monkeypatch.setattr(workflows, "decode", offline)
        assert client.get(url).status_code == 503
        assert client.get("/api/v1/vin/invalid").status_code == 422
        data = dict(costs, vin=sample["vin"], title="salvage")
        cases = client.post("/api/v1/scenarios",json=data).json()
        assert [v["profit"] for v in cases.values()] == [74000,240000,321000]
    finally:
        app.dependency_overrides.clear()


@pytest.mark.skipif(not os.getenv("TEST_POSTGRES"), reason="requires migrated local database")
def test_team(monkeypatch):
    monkeypatch.setenv("DAILY_AI_CALLS","0")
    owner = str(uuid4())
    app.dependency_overrides[identity] = lambda: owner
    dealer = client.post("/api/v1/dealerships", json={"name":"Pilot"}).json()["id"]
    path = "/api/v1/dealerships/" + dealer
    try:
        invite = client.post(path+"/invite?access=buyer").json()
        app.dependency_overrides[identity] = lambda: "buyer:"+owner
        assert client.post("/api/v1/join",json=invite).json()["id"] == dealer
        assert client.post("/api/v1/join",json=invite).status_code == 404
        assert client.post(path+"/invite?access=viewer").status_code == 403
        data = dict(costs,vin="1HGCM82633A004352",title="salvage")
        result = client.post(path+"/review",json=data).json()
        assert result["ai_status"] == "disabled"
        assert "rebuild" in result["checks"][-1]
        with engine().begin() as db:
            assert db.scalar(text("SELECT count(*) FROM activity WHERE dealer_id=:d"), {"d":dealer}) == 4
        team=path+"/team"
        assert client.get(team).status_code==403
        app.dependency_overrides[identity]=lambda:owner
        who=client.get(team).json()["staff"][0]
        change=dict(person=who["person"],prior="buyer",requested="viewer")
        assert client.post(team+"/access",json=change).json()["staff"][0]["permission"]=="viewer"
        assert client.post(team+"/access",json=change).status_code==409
        app.dependency_overrides[identity]=lambda:"buyer:"+owner
        assert client.post(path+"/review",json=data).status_code==403
        app.dependency_overrides[identity]=lambda:owner
        assert client.post(team+"/access",json=dict(change,prior="viewer",requested="remove")).status_code==200
        invite=client.post(path+"/invite?access=buyer").json()
        assert client.post(team+"/revoke/"+invite["code"]).status_code==200
        app.dependency_overrides[identity]=lambda:"buyer:"+owner
        assert client.post("/api/v1/join",json=invite).status_code==404
        assert client.get("/api/v1/dealerships").json()==[]
    finally:
        app.dependency_overrides.clear()
        with engine().begin() as db:
            for table in ("activity","invitations","memberships","dealerships"):
                key = "id" if table == "dealerships" else "dealer_id"
                db.execute(text(f"DELETE FROM {table} WHERE {key}=:d"), {"d":dealer})


def test_review_budget(monkeypatch):
    from app import workflows
    from app.database import Settings

    class Cache:
        count = 0
        def pipeline(self):
            return self
        def incr(self, key):
            self.count += 1
            return self
        def expire(self, key, ttl):
            return self
        def execute(self):
            return self.count, True

    cache = Cache()
    monkeypatch.setattr(workflows.redis.Redis, "from_url", lambda *a, **kw: cache)
    requests = []
    def respond(url, **kwargs):
        requests.append(kwargs["json"])
        return workflows.httpx.Response(200, request=workflows.httpx.Request("POST", url),
            json={"choices":[{"message":{"content":"Inspect frame?"}}],"usage":{"total_tokens":30}})
    monkeypatch.setattr(workflows.httpx, "post", respond)
    config = Settings(openai_api_key="test", openai_model="test", daily_ai_calls=1)
    dealer = uuid4()
    assert workflows.assistant(config, dealer, {}) == ("completed", "Inspect frame?", {"total_tokens":30})
    assert workflows.assistant(config, dealer, {})[0] == "daily limit reached"
    assert len(requests) == 1 and not requests[0]["store"]


def test_bid_boundary_and_costs():
    data = Estimate(**costs, fee_bps=500, per_mile=100, miles=100, daily=100,
                    days=365, apr_bps=1000, parts=5000, labor=2000,
                    reconditioning=3000, reserve=10000, roi_bps=2500)
    result = calculate(data)
    assert result["investment"] == 1406500
    assert result["break_even"] == 1426500
    assert result["risk_bid"] < result["max_bid"]
    for field, buffer in [("risk_bid", 10000), ("max_bid", 0)]:
        for delta in [0, 1]:
            candidate = data.model_copy(update={"purchase":result[field]+delta,"other":data.other+buffer})
            assert calculate(candidate)["meets_target"] == (delta == 0)


def test_recall_outage_preserves_specs(monkeypatch):
    import httpx
    from app.modules.providers import decode
    def fixture(url, **kwargs):
        if "recalls" in url:
            raise httpx.ReadTimeout("timeout")
        return httpx.Response(200, request=httpx.Request("GET", url),
            json={"Results":[dict(ModelYear="2003",Make="Honda",Model="Accord",Trim="EX")]})
    monkeypatch.setattr(httpx,"get",fixture)
    result = decode("1HGCM82633A004352")
    assert result["recalls"] is None and result["specs"]["Trim"] == "EX"
