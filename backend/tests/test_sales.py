from io import BytesIO
from uuid import uuid4

from pypdf import PdfReader
from sqlalchemy import text

from app.auth import identity
from app.main import app
from app.database import engine
from app.sales import Order, calculate_order, TEMPLATE
from test_inventory import unit, pytestmark


def order(lead,vehicle):
    return dict(lead_id=str(lead),vehicle_id=str(vehicle),price=2000000,doc_fee=10000,
                government=15000,down=200000,trade_vin="5YJ3E1EA7KF317000",
                trade_description="2019 Tesla",allowance=500000,payoff=600000,
                trade_value=480000,months=60,apr_bps=0,investment=1550000,selling=40000)


def test_math():
    data=Order(**order(uuid4(),uuid4()))
    totals=calculate_order(data)
    assert totals==dict(taxable=1500000,tax=93750,total=2118750,equity=-100000,
                        balance=2018750,monthly=33646,profit=400000)
    assert calculate_order(data.model_copy(update={"apr_bps":600}))["monthly"]==39028
    assert calculate_order(data.model_copy(update={"months":0}))["monthly"] is None


def test_sale(unit):
    c,path,dealer=unit
    base=path.split("/inventory")[0]
    sales=base+"/sales"
    vehicle=path.split("/")[-1]
    lead=c.post(base+"/crm/leads",json=dict(customer=dict(name="Demo Buyer",phone="5125550111"),
                source="Website",vehicle_id=vehicle)).json()["selected"]
    data=order(lead,vehicle)
    assert c.post(sales+"/preview",json=data).json()["totals"]["profit"]==400000
    assert c.post(sales,json=dict(data,down=9999999)).status_code==422
    assert c.post(sales,json=dict(data,trade_vin=vehicle)).status_code==422
    def draft():
        return sales+"/"+c.post(sales,json=data).json()["orders"][0]["id"]
    def act(url,action):
        return c.post(url+"/status",json=dict(action=action,confirmed=True))
    stale=draft()
    assert act(stale,"reserve").status_code==409
    c.post(path+"/work",json=dict(kind="inspection",revision=0,inspector="Shop",note="OK",outcome="pass"))
    c.post(path+"/work",json=dict(kind="ready",revision=1))
    assert act(stale,"complete").status_code==409
    first=draft()
    second=draft()
    if TEMPLATE.is_file():
        pdf=c.get(first+"/title-form")
        assert pdf.status_code==200,pdf.text[:200]
        fields=PdfReader(BytesIO(pdf.content)).get_fields()
        assert fields["Taxable Amount"]["/V"]=="15000.00"
        assert fields["6.25% Tax on Taxable Amount"]["/V"]=="937.50"
        assert fields["Trade-in (if any)"]["/V"]=="/On"
        assert fields["1 Vehicle Identification Number"]["/V"]=="1HGCM82633A004352"
    assert act(first,"reserve").status_code==200
    assert act(second,"reserve").status_code==409
    assert c.post(path+"/work",json=dict(kind="reopen",revision=2)).status_code==409
    assert act(first,"cancel").status_code==200
    assert act(second,"reserve").status_code==200
    original=app.dependency_overrides[identity]
    who=str(uuid4())
    app.dependency_overrides[identity]=lambda:who
    assert c.get(sales).status_code==404
    with engine().begin() as db:
        db.execute(text("INSERT INTO memberships VALUES(:d,:s,'buyer')"),dict(d=dealer,s=who))
    assert act(second,"complete").status_code==403
    app.dependency_overrides[identity]=original
    books=base+"/accounting"
    report=c.get(books).json()
    asset=report["vehicles"][vehicle]
    assert asset["paid"]==0 and asset["estimated"]==1080000
    cost=dict(id=str(uuid4()),day=asset["acquired"],category="Inventory purchase",
              vehicle_id=vehicle,cents=1000000,memo="Purchase")
    for invalid in (dict(vehicle_id=str(uuid4())),dict(day="2000-01-01"),dict(deal_id=str(uuid4()))):
        assert c.post(books,json=dict(cost,**invalid)).status_code==409
    assert c.post(books,json=cost).json()["entries"][0]["lines"]=={
        "Cash":-1000000,"Vehicle inventory":1000000}
    extra=dict(cost,id=str(uuid4()),category="Inventory repairs",cents=550001)
    assert c.post(books,json=extra).status_code==200
    assert act(second,"complete").status_code==409
    assert c.post(books+"/"+extra["id"]+"/reverse").status_code==200
    assert act(second,"complete").status_code==200
    assert c.post(books+"/"+cost["id"]+"/reverse").status_code==409
    assert c.post(books,json=dict(cost,id=str(uuid4()))).status_code==409
    assert act(second,"cancel").status_code==409
    assert c.get(base+"/inventory").json()==[]
    assert c.get(base+"/crm").json()["leads"][0]["stage"]=="Won"
    assert c.post(sales,json=data).status_code==409
    books=base+"/accounting"
    report=c.get(books).json()
    sale=next(e for e in report["entries"] if e["category"]=="Completed sale")
    assert report["vehicles"][vehicle]["actual"]==400000
    assert report["deals"][sale["id"]]["taxable"]==1500000
    assert report["deals"][sale["id"]]["remaining"]["Deal costs due"]==590000
    assert sum(e["lines"].get("Vehicle inventory",0) for e in report["entries"])==0
    assert all(sum(e["lines"].values())==0 for e in report["entries"])
    assert sum(sale["lines"].values())==0
    assert -sum(sale["lines"].get(k,0) for k in report["income"]+report["expenses"])==400000
    payment=dict(id=str(uuid4()),category="Sale receipts pending",day=sale["day"],
                 cents=2218750,memo="Funding",deal_id=sale["id"])
    assert c.post(books,json=dict(payment,day="2000-01-01")).status_code==409
    assert c.post(books,json=payment).status_code==200
    assert c.post(books,json=dict(payment,id=str(uuid4()))).status_code==409
    undo=books+"/"+payment["id"]+"/reverse"
    assert c.post(undo).json()["deals"][sale["id"]]["remaining"]["Sale receipts pending"]==2218750
    assert c.post(undo).status_code==409
    assert c.post(books+"/"+sale["id"]+"/reverse").status_code==409
    incoming = c.post(base+"/evaluations", json=dict(vin=data["trade_vin"],title="clean",purchase=480000,
        auction_fees=0,transport=0,repairs=0,other=0,selling=0,resale=800000,target_profit=100000)).json()
    v=incoming["vehicle_id"]
    assert c.post(base+"/inventory/"+incoming["id"]).status_code==201
    assert c.post(books,json=dict(cost,id=str(uuid4()),vehicle_id=v)).status_code==409
    work=base+"/inventory/"+v+"/work"
    assert c.post(work,json=dict(kind="inspection",revision=0,inspector="Shop",note="OK",outcome="pass")).status_code==201
    assert c.post(work,json=dict(kind="ready",revision=1)).status_code==201
    buyer=c.post(base+"/crm/leads",json=dict(customer=dict(name="Trade buyer",phone="5125550222"),
                 source="Phone",vehicle_id=v)).json()["selected"]
    resale=dict(data,vehicle_id=v,lead_id=buyer,trade_vin="",trade_description="",allowance=0,payoff=0,
                trade_value=0,investment=500000)
    target=c.post(sales,json=resale).json()["orders"][0]["id"]
    assert act(sales+"/"+target,"complete").status_code==200
    after=c.get(books).json()
    assert after["trades"][sale["id"]]["resale"]==target
    assert after["deals"][target]["remaining"]["Deal costs due"]==60000
    assert sum(e["lines"].get("Trade inventory",0) for e in after["entries"])==0
    assert all(sum(e["lines"].values())==0 for e in after["entries"])
    app.dependency_overrides[identity]=lambda:who
    assert c.get(books).status_code==403
    assert c.post(books,json=payment).status_code==403


def test_cash(unit):
    c,path,dealer=unit
    url=path.split("/inventory")[0]+"/accounting"
    entry=dict(id=str(uuid4()),day="2025-01-01",category="Rent",cents=200,memo="Office")
    for invalid in (dict(cents=0),dict(cents=1.1),dict(category="Cash"),dict(day="2999-01-01")):
        assert c.post(url,json=dict(entry,**invalid)).status_code==422
    assert c.post(url,json=entry).json()["entries"][0]["lines"]=={"Cash":-200,"Rent":200}
    assert c.post(url,json=entry).status_code==409
    other=c.post("/api/v1/dealerships",json={"name":"Separate books"}).json()["id"]
    try:
        separate="/api/v1/dealerships/"+other+"/accounting"
        assert not c.get(separate).json()["entries"]
        assert c.post(separate+"/"+entry["id"]+"/reverse").status_code==409
    finally:
        with engine().begin() as db:
            for table in ("activity","memberships","dealerships"):
                key = "id" if table=="dealerships" else "dealer_id"
                db.execute(text(f"DELETE FROM {table} WHERE {key}=:d"), {"d":other})
