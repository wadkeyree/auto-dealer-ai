import base64
import os
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.auth import identity
from app.database import engine
from app.main import app

pytestmark = pytest.mark.skipif(not os.getenv("TEST_POSTGRES"), reason="requires local migrations")


@pytest.fixture
def unit(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "local")
    owner = str(uuid4())
    app.dependency_overrides[identity] = lambda: owner
    client = TestClient(app)
    dealer = client.post("/api/v1/dealerships", json={"name":"Workshop fixture"}).json()["id"]
    base = "/api/v1/dealerships/"+dealer
    try:
        inputs = dict(vin="1HGCM82633A004352", title="clean", purchase=1000000,
                      auction_fees=0, transport=0, repairs=80000, other=0, selling=0,
                      resale=1200000, target_profit=100000)
        saved = client.post(base+"/evaluations",json=inputs).json()
        assert client.post(base+"/inventory/"+saved["id"]).status_code == 201
        yield client, base+"/inventory/"+saved["vehicle_id"], dealer
    finally:
        app.dependency_overrides.clear()
        with engine().begin() as db:
            for table in ("activity","customers","evaluations","vehicles","memberships","dealerships"):
                key = "id" if table=="dealerships" else "dealer_id"
                db.execute(text(f"DELETE FROM {table} WHERE {key}=:d"), {"d":dealer})


def test_workflow(unit):
    client, path, _ = unit
    def post(revision, kind, code=201, **kwargs):
        r = client.post(path+"/work",json=dict(revision=revision,kind=kind,**kwargs))
        assert r.status_code == code, r.text
        return r.json()
    passed = dict(note="Checked",inspector="Shop",outcome="pass")
    post(0,"ready",409)
    post(0,"inspection",**passed)
    item = post(1,"repair",estimate=90000,note="Replace bumper")
    assert item["stage"]=="In repair" and item["revised_profit"]==110000
    post(1,"expense",409,note="Stale",amount=100)
    post(2,"complete",409,order=1,actual=0)
    post(2,"inspection",**passed)
    post(3,"ready",409)
    item = post(3,"complete",order=2,actual=60000)
    assert item["stage"]=="Needs inspection" and item["revised_profit"]==120000
    post(4,"complete",409,order=2,actual=1)
    post(4,"ready",409)
    post(4,"inspection",**passed)
    item = post(5,"ready")
    assert item["revised_profit"]==140000 and item["repair_spend"]==60000
    post(6,"repair",409,note="Paint",estimate=10000)
    item = post(6,"expense",note="Wash",amount=2000)
    assert item["stage"]=="Ready for sale" and item["revised_profit"]==138000
    assert item["result"]["profit"]==120000
    assert post(7,"reopen")["stage"]=="Needs inspection"


def test_report_and_access(unit):
    client,path,dealer=unit
    pdf = b"%PDF-1.4\n%%EOF"
    data = dict(kind="inspection",revision=0,note="Dent",inspector="Shop",outcome="attention")
    for report in ["invalid!", "YWJj"]:
        assert client.post(path+"/work",json=dict(data,report=report)).status_code==422
    assert client.post(path+"/work",json=dict(data,report=base64.b64encode(pdf).decode())).status_code==201
    url = path+"/reports/1"
    assert client.get(url).content==pdf
    viewer=str(uuid4())
    app.dependency_overrides[identity]=lambda:viewer
    assert client.get(url).status_code==404
    with engine().begin() as db:
        db.execute(text("INSERT INTO memberships VALUES (:d,:who,'viewer')"), {"d":dealer,"who":viewer})
    assert client.get(url).content==pdf
    assert client.post(path+"/work",json=dict(data,revision=1)).status_code==403


def test_direct_entry_and_imports(unit):
    from datetime import datetime, timezone, timedelta
    client,path,dealer=unit
    inventory=path.rsplit("/",1)[0]
    evaluations=inventory.removesuffix("/inventory")+"/evaluations"
    today=datetime.now(timezone.utc).date()
    data=dict(vin="5yj3e1ea7kf317000",description="Tesla",title="salvage",
              acquired=str(today-timedelta(days=7)),purchase=900000,resale=1300000,
              other=50000,repairs=80000)
    for invalid in [dict(acquired=str(today+timedelta(days=1))),dict(vin="I"*17),
                    dict(purchase=-1),dict(description=" ")]:
        assert client.post(inventory,json=data|invalid).status_code==422
    response=client.post(inventory,json=data)
    assert response.status_code==201,response.text
    item=next(x for x in response.json() if x["inputs"]["description"]=="Tesla")
    assert item["age_days"]==7 and item["revised_profit"]==270000
    assert client.post(inventory,json=data).status_code==409
    assert len(client.get(evaluations).json())==2
    assert client.get(inventory+"/importable").json()==[]
    inputs=dict(item["inputs"],vin="1FTFW1ET5EFA00001")
    client.post(evaluations,json=dict(inputs,source="sample"))
    saved=client.post(evaluations,json=inputs).json()
    assert [x["id"] for x in client.get(inventory+"/importable").json()]==[saved["id"]]
    assert client.post(inventory+"/"+saved["id"]).status_code==201
    assert client.get(inventory+"/importable").json()==[]
    viewer=str(uuid4())
    with engine().begin() as db:
        db.execute(text("INSERT INTO memberships VALUES (:d,:who,'viewer')"), {"d":dealer,"who":viewer})
    app.dependency_overrides[identity]=lambda:viewer
    assert client.post(inventory,json=data).status_code==403


def test_demo_loader(unit,monkeypatch):
    client,path,dealer=unit
    url=path.rsplit("/",1)[0]+"/demo/load"
    assert client.post(url).status_code==403
    with engine().begin() as db:
        db.execute(text("INSERT INTO memberships VALUES (:d,'local:demo','owner')"), {"d":dealer})
    app.dependency_overrides[identity]=lambda:"local:demo"
    first=client.post(url)
    assert first.status_code==200,first.text
    sample=[x for x in first.json() if x["inputs"]["source"]=="sample"]
    assert len(sample)==4
    assert {x["stage"] for x in sample}=={"In repair","Ready for sale","Needs inspection","Awaiting sign-off"}
    assert {x["id"] for x in client.post(url).json()}=={x["id"] for x in first.json()}
    assert len(client.get(url.removesuffix("/demo/load")).json())==5


def test_vehicle_assets(unit):
    from io import BytesIO
    from PIL import Image
    client,path,dealer=unit
    path += "/studio"
    buf = BytesIO()
    Image.new("RGB",(800,600),"blue").save(buf,"PNG")
    def upload(category, content):
        return client.post(path+"/assets",json=dict(name="example",category=category,
                                                    content=base64.b64encode(content).decode()))
    assert upload("Exterior",b"x").status_code==422
    assert upload("Title",buf.getvalue()).status_code==422
    pdf=b"%PDF-1.4\n%%EOF"
    doc=upload("Title",pdf).json()[0]["id"]
    upload("Exterior",buf.getvalue())
    rows=upload("Interior",buf.getvalue()).json()
    photos=[x["id"] for x in rows if x["kind"]=="photo"]
    url=path+"/assets/"+photos[0]
    assert Image.open(BytesIO(client.get(url+"?thumbnail=true").content)).size==(400,300)
    assert client.get(url).headers["content-type"]=="image/jpeg"
    assert client.post(path+"/order",json=photos[:1]).status_code==409
    assert client.post(path+"/order",json=photos[::-1]).status_code==200
    assert [x["id"] for x in client.get(path).json()["assets"] if x["kind"]=="photo"]==photos[::-1]
    stock_url=path.split("/inventory")[0]+"/inventory"
    assert client.get(stock_url).json()[0]["cover_id"]==photos[-1]
    assert client.post(url+"/remove").status_code==200
    assert client.get(url).status_code==404
    viewer=str(uuid4())
    app.dependency_overrides[identity]=lambda:viewer
    doc_url=path+"/assets/"+doc
    assert client.get(doc_url).status_code==404
    with engine().begin() as db:
        db.execute(text("INSERT INTO memberships VALUES (:d,:who,'viewer')"), {"d":dealer,"who":viewer})
    assert client.get(doc_url).content==pdf
    assert client.post(doc_url+"/remove").status_code==403
    assert upload("Title",pdf).status_code==403
    assert client.post(path+"/order", json=photos).status_code==403


def test_listing_draft(unit,monkeypatch):
    from app import workflows
    client,path,_=unit
    path += "/studio"
    monkeypatch.setenv("DAILY_AI_CALLS","0")
    data=dict(channel="Dealer website",price=1550000,mileage=25000,features="Rear camera",disclosures="")
    assert client.post(path+"/generate?ai=true",json=data).status_code==409
    text=client.post(path+"/generate",json=data).json()["body"]
    assert "Rear camera" in text
    draft=dict(data,revision=0,body=text)
    assert client.post(path+"/draft",json=draft).json()["revision"]==1
    assert client.post(path+"/draft",json=draft).status_code==409
    assert client.get(path).json()["draft"]["body"]==text
    monkeypatch.setenv("OPENAI_API_KEY","fixture")
    monkeypatch.setenv("OPENAI_MODEL","fixture")
    monkeypatch.setenv("DAILY_AI_CALLS","1")
    def simulate(config, dealer, facts, prompt):
        assert set(facts)=={"vehicle","title","features","channel"}
        return "simulated","Test copy",{}
    monkeypatch.setattr(workflows,"assistant",simulate)
    assert client.post(path+"/generate?ai=true",json=data).json()["body"]=="Test copy"


def test_titles(unit):
    client,path,dealer=unit
    base=path.split("/inventory")[0]+"/titles"
    file=client.post(path+"/studio/assets",json=dict(name="title.pdf",category="Title",
        content=base64.b64encode(b"%PDF-1.4\n%%EOF").decode())).json()[0]["id"]
    url=base+"/"+path.split("/")[-1]
    data=dict(asset_id=file,revision=0,note="Check",stage="Submitted")
    assert client.post(url,json=dict(data,stage="Reviewed")).status_code==409
    assert client.post(url,json=data).status_code==200
    assert client.post(url,json=data).status_code==409
    assert client.post(path+"/studio/assets/"+file+"/remove").status_code==409
    assert client.post(url,json=dict(data,revision=1,stage="Reviewed")).status_code==200
    assert client.post(url,json=dict(data,revision=2,stage="Transfer recorded")).status_code==409


def test_photo_review(unit,monkeypatch):
    from app import workflows
    from PIL import Image
    from io import BytesIO
    c,path,_=unit
    url=path+"/studio/assets"
    buf=BytesIO()
    Image.new("RGB",(50,50),"white").save(buf,"PNG")
    photo=c.post(url,json=dict(category="Damage",name="private.png",
        content=base64.b64encode(buf.getvalue()).decode())).json()[0]["id"]
    review=url+"/"+photo+"/review"
    monkeypatch.setenv("ENABLE_PHOTO_REVIEW","false")
    assert c.post(review,json={"confirmed":True}).status_code==409
    monkeypatch.setenv("ENABLE_PHOTO_REVIEW","true")
    monkeypatch.setenv("DAILY_AI_CALLS","1")
    monkeypatch.setenv("OPENAI_MODEL","fixture")
    monkeypatch.setenv("OPENAI_API_KEY","fixture")
    def simulate(config,d,facts,prompt,photo):
        assert facts=={"category":"Damage"}
        assert base64.b64decode(photo)[:2]==b"\xff\xd8"
        return "simulated","Inspect in person",{}
    monkeypatch.setattr(workflows,"assistant",simulate)
    assert c.post(review,json={"confirmed":False}).status_code==422
    assert c.post(review,json={"confirmed":True}).json()["advice"]=="Inspect in person"
