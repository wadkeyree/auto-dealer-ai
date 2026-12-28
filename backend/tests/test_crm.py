import os
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.auth import identity
from app.database import engine
from app.main import app

pytestmark = pytest.mark.skipif(not os.getenv("TEST_POSTGRES"),reason="requires migrated local database")


@pytest.fixture
def crm(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT","local")
    client=TestClient(app)
    subject=str(uuid4())
    app.dependency_overrides[identity]=lambda:subject
    dealers=[client.post("/api/v1/dealerships",json={"name":"Fixture"}).json()["id"] for _ in range(2)]
    try:
        yield client, *["/api/v1/dealerships/"+d+"/crm" for d in dealers]
    finally:
        app.dependency_overrides.clear()
        with engine().begin() as db:
            for table in ("activity","customers","evaluations","vehicles","memberships","dealerships"):
                key="id" if table=="dealerships" else "dealer_id"
                db.execute(text(f"DELETE FROM {table} WHERE {key} IN (:a,:b)"),dict(a=dealers[0],b=dealers[1]))


contact=dict(name="Example",phone="(512) 555-0199",email="a@example.org")


def test_contacts_and_access(crm):
    c,a,b=crm
    create=a+"/leads"
    assert c.post(create,json=dict(customer={"name":"Test"},source="Phone")).status_code==422
    data=dict(customer=contact,source="Website")
    created=c.post(create,json=data).json()
    customer=created["customers"][0]
    assert customer["phone"]=="5125550199"
    assert c.post(create,json=dict(data,customer=dict(name="Other",phone="+1 5125550199"))).status_code==409
    assert c.post(b+"/leads",json=dict(data,customer=customer["id"])).status_code==404
    assert c.post(create,json=dict(data,customer=customer["id"])).status_code==201
    edit=a+"/customers/"+customer["id"]
    change=dict(version=1,contact=dict(contact,name="Updated"))
    assert c.post(edit,json=change).json()["customers"][0]["name"]=="Updated"
    assert c.post(edit,json=change).status_code==409
    viewer=str(uuid4())
    app.dependency_overrides[identity]=lambda:viewer
    assert c.get(a).status_code==404
    with engine().begin() as db:
        db.execute(text("INSERT INTO memberships VALUES(:id,:sub,'viewer')"),dict(id=a.split("/")[-2],sub=viewer))
    assert len(c.get(a).json()["leads"])==2
    assert c.post(create,json=data).status_code==403
    assert c.post(edit,json=change).status_code==403


def test_schedule_and_pipeline(crm):
    c,a,b=crm
    vehicle=c.post(a[:-4]+"/inventory",json=dict(vin="1HGCM82633A004352",title="clean",
        description="Accord",purchase=500000,resale=700000,acquired="2025-10-10")).json()[0]["vehicle_id"]
    lead=dict(source="Walk-in",customer=contact,vehicle_id=vehicle)
    assert c.post(b+"/leads",json=lead).status_code==422
    path=a+"/leads/"+c.post(a+"/leads",json=lead).json()["selected"]
    when=datetime.now(timezone.utc)+timedelta(days=1)
    def post(version,kind,**values):
        return c.post(path,json=dict(version=version,kind=kind,**values))
    assert post(1,"schedule",task="Test drive",due=when.isoformat()).status_code==200
    assert post(1,"contact",channel="SMS",note="stale").status_code==409
    assert post(2,"schedule",task="Visit",due=(when+timedelta(minutes=29)).isoformat()).status_code==409
    assert post(2,"stage",stage="Won",vehicle_id=vehicle).status_code==409
    assert post(2,"complete",task_id=2).status_code==200
    assert post(3,"cancel",task_id=2).status_code==409
    assert post(3,"schedule",task="Follow-up",due=when.isoformat()).status_code==200
    assert post(4,"cancel",task_id=4).status_code==200
    assert post(5,"stage",stage="Won",vehicle_id=vehicle).json()["leads"][0]["stage"]=="Won"
    assert post(6,"schedule",task="Visit",due=when.isoformat()).status_code==409
    assert post(6,"stage",stage="New",vehicle_id=None).status_code==200
    assert post(7,"schedule",task="Test drive",due=when.isoformat()).status_code==422
    assert post(7,"schedule",task="Visit",due="2025-01-01T00:00:00").status_code==422


def test_automatic_schedule(crm):
    c,a,b=crm
    data=c.post(a+"/leads",json=dict(customer=contact,source="Website")).json()
    batch=dict(leads={data["selected"]:1})
    assert c.post(b+"/follow-ups",json=batch).status_code==409
    follow=c.post(a+"/follow-ups",json=batch).json()["leads"][0]["history"][0]
    assert follow["kind"]=="schedule" and follow["task"]=="Follow-up"
    assert c.post(a+"/follow-ups",json=batch).status_code==409
    assert c.post(a+"/follow-ups",json=dict(leads={data["selected"]:2})).status_code==409
