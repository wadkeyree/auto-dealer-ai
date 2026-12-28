from uuid import uuid4

from test_inventory import unit, pytestmark


def test_showroom(unit):
    c,path,dealer=unit
    base=path.split("/inventory")[0]
    catalog=base+"/catalog"
    url="/api/v1/showroom/"+dealer
    edit=catalog+"/vehicles/"+path.split("/")[-1]
    assert c.get(url).json()==[]
    draft=dict(revision=0,channel="Dealer website",price=1500000,mileage=6000,
               features="",disclosures="Review paperwork",body="Demo sedan")
    assert c.post(path+"/studio/draft",json=draft).status_code==200
    assert c.get(catalog).json()["cards"]==[]
    c.post(path+"/work",json=dict(kind="inspection",revision=0,inspector="Shop",note="OK",outcome="pass"))
    c.post(path+"/work",json=dict(kind="ready",revision=1))
    card=c.get(catalog).json()["cards"][0]["card"]
    assert c.post(edit,json=dict(card=dict(card,price=0))).status_code==409
    assert c.post(edit,json=dict(card=card)).status_code==200
    listing,=c.get(url).json()
    assert set(listing["card"])=={"dealer","name","title","vin","price","mileage","body","disclosures","photo"}
    assert not c.get("/api/v1/showroom/"+str(uuid4())).json()
    data=dict(contact=dict(name="Example",email="test@example.org"),note="Interested")
    assert c.post(url+"/"+listing["id"],json=data).status_code==201
    q,=c.get(catalog).json()["inbox"]
    assert c.post(catalog+"/inbox/"+q["id"]+"/accept").status_code==200
    assert c.get(base+"/crm").json()["leads"][0]["source"]=="Website"
    assert c.post(path+"/work",json=dict(kind="reopen",revision=2)).status_code==201
    assert not c.get(url).json()
    assert c.post(url+"/"+listing["id"],json=data).status_code==404
