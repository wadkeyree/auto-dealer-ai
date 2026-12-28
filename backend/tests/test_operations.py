from uuid import uuid4
import base64
from test_inventory import unit, pytestmark


def test_operations(unit):
    c,path,d=unit
    base=path.split("/inventory")[0]
    ops=base+"/operations"
    assert c.get(ops).json()["items"]==[]
    cash=dict(id=str(uuid4()),day="2025-01-01",category="Rent",cents=200,memo="Office")
    assert c.post(base+"/accounting",json=cash).status_code==200
    csv="date,reference,description,amount\n2025-01-01,123,Rental,-2"
    assert c.post(base+"/accounting/bank",json=dict(content=csv)).status_code==200
    assert c.post(path+"/studio/assets",json=dict(name="title.pdf",category="Title",
        content=base64.b64encode(b"%PDF-1.4\n%%EOF").decode())).status_code==201
    assert c.post(base+"/crm/leads",json=dict(customer=dict(name="Test",email="test@example.com"),
                  source="Website")).status_code==201
    rules=dict(version=0,enabled=["Bank","Sales","Titles"])
    proposals=c.post(ops+"/rules",json=rules).json()["items"]
    assert len(proposals)==3
    assert c.post(ops+"/rules",json=rules).status_code==409
    for p in proposals:
        action=dict(key=p["key"],version=1,approve=p["rule"]!="Sales")
        assert c.post(ops+"/decision",json=action).status_code==200
        assert c.post(ops+"/decision",json=action).status_code==409
    assert c.get(base+"/accounting").json()["bank"][0]["entry_id"]==cash["id"]
    assert c.get(base+"/titles").json()[0]["reviews"][0]["stage"]=="Submitted"
    assert len(c.get(base+"/crm").json()["leads"][0]["history"])==1
    assert c.get(ops).json()["items"]==[]


def test_compliance(unit):
    c,path,d=unit
    url=path.split("/inventory")[0]+"/compliance"
    data=dict(id=str(uuid4()),label="Review renewal",kind="Dealer license",jurisdiction="TX",
              assigned="Manager",due="2026-01-01")
    assert c.post(url,json=data).status_code==200
    assert c.post(url,json=data).status_code==409
    item=url+"/"+data["id"]
    result=dict(outcome="Completed",evidence="Office file 12")
    assert c.post(item,json=dict(result,evidence="  ")).status_code==422
    assert c.post(item,json=result).json()["records"][0]["outcome"]=="Completed"
    assert c.post(item,json=result).status_code==409


def test_staff_boundaries(unit):
    from sqlalchemy import text
    from app.auth import identity
    from app.database import engine
    from app.main import app
    c,path,d=unit
    base=path.split("/inventory")[0]
    for role in ("buyer","viewer"):
        subject=str(uuid4())
        app.dependency_overrides[identity]=lambda:subject
        with engine().begin() as db:
            db.execute(text("INSERT INTO memberships VALUES (:d,:s,:role)"),dict(d=d,s=subject,role=role))
        for name in ("operations","compliance","usage","team","accounting","catalog"):
            assert c.get(base+"/"+name).status_code==403
        assert c.get(base+"/titles").status_code==200
        assert c.post(base+"/operations/rules",json=dict(version=0,enabled=["Sales"])).status_code==403
        assert c.post(base+"/titles/"+path.split("/")[-1],json=dict(stage="Reviewed",asset_id=str(uuid4()),note="Check",revision=0)).status_code==403
