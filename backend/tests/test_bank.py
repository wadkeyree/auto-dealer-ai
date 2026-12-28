from uuid import uuid4
from test_inventory import unit, pytestmark


def test_bank(unit):
    c,path,_ = unit
    books = path.split("/inventory")[0]+"/accounting"
    url = books+"/bank"
    head = "date,reference,description,amount\n"
    def upload(rows):
        return c.post(url,json=dict(content=head+rows))
    row = '2025-01-01,abc,"Rent, office",-12.34'
    assert upload(row+"5").status_code==422
    assert upload(row+"\n"+row).status_code==422
    line, = upload(row).json()["bank"]
    assert upload(row.replace("abc","def")+"\n"+row).status_code==409
    assert len(c.get(books).json()["bank"])==1
    target=url+"/"+line["id"]
    def link(entry,previous=None):
        return c.post(target,json=dict(entry=entry,previous=previous))
    data=dict(day="2025-01-01",cents=1234,category="Rent",memo="Rent",id=str(uuid4()))
    other=str(uuid4())
    c.post(books,json=dict(data,category="Owner contribution",id=other))
    assert link(other).status_code==409
    assert c.post(books,json=data).status_code==200
    assert link(data["id"]).status_code==200
    assert link(None).status_code==409
    assert c.post(target+"/remove").status_code==409
    undo=books+"/"+data["id"]+"/reverse"
    assert c.post(undo).status_code==409
    assert link(None,data["id"]).status_code==200
    assert c.post(undo).status_code==200
    assert link(data["id"]).status_code==409
    assert not c.post(target+"/remove").json()["bank"]
