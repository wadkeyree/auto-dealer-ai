from base64 import b64encode
import json
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import Field
from sqlalchemy import text

from app import acquisition, auth, crm
from app.modules.inventory import list_stock

router = APIRouter(prefix="/api/v1/dealerships/{dealer_id}/catalog")
public = APIRouter(prefix="/api/v1/showroom/{dealer_id}")


def visitor(request: Request, response: Response):
    auth.throttle("showroom:" + (request.client.host if request.client else "unknown"))
    response.headers["Cache-Control"] = "no-store"
    yield from acquisition.session("public:catalog")


@public.get("")
def browse(dealer_id: UUID, db=Depends(visitor)):
    return db.execute(text("""
        SELECT id,card FROM showroom WHERE dealer_id=:d ORDER BY id
    """), dict(d=dealer_id)).mappings().all()


class Inquiry(crm.Form):
    contact: crm.Contact
    note: str = Field(min_length=1, max_length=1000)


@public.post("/{listing_id}", status_code=201)
def inquire(dealer_id: UUID, listing_id: UUID, data: Inquiry, db=Depends(visitor)):
    result = db.execute(text("""
        INSERT INTO inquiries(dealer_id,vehicle_id,contact,note)
        SELECT dealer_id,vehicle_id,CAST(:contact AS jsonb),:note
        FROM showroom WHERE id=:id AND dealer_id=:d
    """),dict(id=listing_id,d=dealer_id,contact=data.contact.model_dump_json(),note=data.note))
    if not result.rowcount:
        raise HTTPException(404, "Listing no longer available.")
    return {"received": True}


def owner(context=Depends(crm.writer)):
    if context[2] != "owner":
        raise HTTPException(403, "Owner access required.")
    return context


def cards(db, d):
    name = db.scalar(text("SELECT name FROM dealerships WHERE id=:d"), dict(d=d))
    published = dict(db.execute(text("SELECT vehicle_id,id FROM showroom WHERE dealer_id=:d"),
                                dict(d=d)).all())
    for item in list_stock(db, d):
        vehicle, facts = item["vehicle_id"], item["inputs"]
        if facts["source"] != "manual" or item["reserved"] or item["stage"] != "Ready for sale":
            continue
        params = dict(d=d, v=vehicle)
        draft = db.scalar(text("""
            SELECT draft FROM listing_drafts WHERE dealer_id=:d AND vehicle_id=:v
            ORDER BY revision DESC LIMIT 1
        """), params)
        if not draft:
            continue
        photo = db.scalar(text("""
            SELECT preview FROM vehicle_assets WHERE dealer_id=:d AND vehicle_id=:v
            AND kind='photo' ORDER BY position,created_at,id LIMIT 1
        """), params)
        card = dict(dealer=name, name=facts["description"] or "Used vehicle",
                    title=facts["title"], vin=facts["vin"], price=draft["price"],
                    mileage=draft["mileage"], body=draft["body"], disclosures=draft["disclosures"],
                    photo=b64encode(photo).decode() if photo else None)
        yield dict(vehicle=vehicle, published=published.get(vehicle), card=card)


@router.get("")
def dashboard(context=Depends(owner)):
    db,d,_=context
    inbox = db.execute(text("""
        SELECT q.id,q.contact,q.note,q.submitted,e.inputs->>'vin' AS vin,
        (SELECT count(*) FROM customers c WHERE c.dealer_id=q.dealer_id AND
            ((c.phone<>'' AND c.phone=q.contact->>'phone') OR
             (c.email<>'' AND lower(c.email)=lower(q.contact->>'email')))) AS existing
        FROM inquiries q JOIN inventory i USING(dealer_id,vehicle_id)
        JOIN evaluations e ON e.id=i.evaluation_id
        WHERE q.dealer_id=:d ORDER BY q.submitted DESC
    """), dict(d=d)).mappings().all()
    return dict(cards=list(cards(db,d)),inbox=inbox)


class Publication(crm.Form):
    card: dict | None


@router.post("/vehicles/{vehicle}")
def publish(vehicle: UUID, data: Publication, context=Depends(owner)):
    db,d,_=context
    params = dict(d=d,v=vehicle)
    for key in (8,6):
        db.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(CAST(:v AS text),:key))"),
                   dict(params,key=key))
    db.execute(text("DELETE FROM showroom WHERE dealer_id=:d AND vehicle_id=:v"),params)
    if data.card is not None:
        current = next((r for r in cards(db,d) if r["vehicle"]==vehicle),None)
        if not current or data.card != current["card"]:
            raise HTTPException(409,"Listing changed. Refresh and review the latest version.")
        db.execute(text("""
            INSERT INTO showroom(dealer_id,vehicle_id,card) VALUES(:d,:v,CAST(:card AS jsonb))
        """),dict(params,card=json.dumps(current["card"])))
    crm.activity(db,d,"publish" if data.card else "withdraw",vehicle=vehicle)
    return dashboard(context)


@router.post("/inbox/{inquiry}/{action}")
def process(inquiry: UUID, action: Literal["accept","dismiss"], context=Depends(owner)):
    db,d,_=context
    row = db.execute(text("""
        DELETE FROM inquiries WHERE dealer_id=:d AND id=:id RETURNING *
    """),dict(d=d,id=inquiry)).mappings().first()
    if not row:
        raise HTTPException(409,"Already processed.")
    if action=="accept":
        customer = crm.Contact(**row.contact)
        sold = db.scalar(text("""
            SELECT 1 FROM deals WHERE dealer_id=:d AND vehicle_id=:v AND status='Completed'
        """),dict(d=d,v=row.vehicle_id))
        crm.create(crm.Lead(customer=customer,source="Website",note=row.note,
                            vehicle_id=None if sold else row.vehicle_id),context)
    crm.activity(db,d,action,inquiry=inquiry)
    return dashboard(context)
