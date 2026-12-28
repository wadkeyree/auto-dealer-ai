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
