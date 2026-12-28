from datetime import datetime, timedelta, timezone
import json
import re
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, AwareDatetime, model_validator
from sqlalchemy import text

from app.acquisition import session

router = APIRouter(prefix="/api/v1/dealerships/{dealer_id}/crm")
Stage = Literal["New", "Contacted", "Qualified", "Negotiating", "Won", "Lost"]
CLOSED = ("Won", "Lost")


class Form(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Contact(Form):
    name: str = Field(min_length=1, max_length=120)
    phone: str = Field(default="", max_length=30)
    email: str = Field(default="", max_length=254)

    @model_validator(mode="after")
    def validate_contact(self):
        if not self.email and not self.phone:
            raise ValueError("Provide a phone number or email")
        if self.email and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", self.email):
            raise ValueError("Invalid email")
        if self.phone:
            if not re.fullmatch(r"[+()0-9. -]+",self.phone):
                raise ValueError("Invalid phone")
            digits = re.sub(r"\D", "", self.phone)
            if len(digits)==11 and digits.startswith("1"):
                digits = digits[1:]
            if len(digits)!=10:
                raise ValueError("Use a ten-digit US phone number")
            self.phone = digits
        return self


class Lead(Form):
    customer: Contact | UUID
    source: Literal["Walk-in","Phone","Website","Marketplace","Referral","Other"]
    vehicle_id: UUID | None = None
    note: str = Field(default="",max_length=1500)


class Update(Form):
    version: int = Field(strict=True,gt=0)


class Edit(Update):
    contact: Contact


class Move(Update):
    kind: Literal["stage"]
    stage: Stage
    vehicle_id: UUID | None


class Note(Update):
    kind: Literal["contact"]
    channel: Literal["Note","Call","Email","SMS","Visit"]
    note: str = Field(min_length=1,max_length=1500)


class Schedule(Update):
    kind: Literal["schedule"]
    task: Literal["Follow-up","Visit","Test drive"]
    due: AwareDatetime
    note: str = Field(default="",max_length=500)


class Resolve(Update):
    kind: Literal["cancel","complete"]
    task_id: int = Field(strict=True,gt=0)


Action = Annotated[Move | Note | Schedule | Resolve, Field(discriminator="kind")]


def member(dealer_id: UUID, db=Depends(session)):
    role = db.scalar(text("SELECT access FROM memberships WHERE dealer_id=:d"), {"d":dealer_id})
    if not role:
        raise HTTPException(404,"Unknown dealership")
    return db, dealer_id, role


def writer(context=Depends(member)):
    db, dealer, role = context
    if role == "viewer":
        raise HTTPException(403,"Buyer or owner access required")
    db.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(CAST(:d AS text),7))"),{"d":dealer})
    return context


def activity(db, dealer, event, **metadata):
    db.execute(text("INSERT INTO activity(dealer_id,event,metadata) VALUES(:d,:e,CAST(:m AS jsonb))"),
               {"d":dealer,"e":"crm:"+event,"m":json.dumps(metadata,default=str)})


@router.get("")
def pipeline(context=Depends(member)):
    db, dealer, _ = context
    params={"d":dealer}
    customers=db.execute(text("""
        SELECT id,name,email,phone,version FROM customers WHERE dealer_id=:d ORDER BY name
    """),params).mappings().all()
    leads=db.execute(text("""
        SELECT l.id,l.customer_id,l.vehicle_id,l.source,l.stage,l.version,l.created_at,
        (SELECT jsonb_agg(entry || jsonb_build_object('id',version,'at',created_at)
         ORDER BY version DESC) FROM lead_events WHERE dealer_id=:d AND lead_id=l.id) AS history
        FROM leads l WHERE dealer_id=:d ORDER BY l.created_at DESC
    """),params).mappings().all()
    return dict(customers=customers,leads=leads)


def check_vehicle(db,dealer,vehicle):
    if vehicle and not db.scalar(text("""
        SELECT 1 FROM inventory i JOIN evaluations e ON e.id=i.evaluation_id
        WHERE i.dealer_id=:d AND i.vehicle_id=:v AND e.inputs->>'source'='manual'
        AND NOT EXISTS (SELECT FROM deals WHERE dealer_id=:d AND vehicle_id=:v AND status='Completed')
    """),{"d":dealer,"v":vehicle}):
        raise HTTPException(422,"Choose an owned vehicle from this dealership.")


def unique(db,dealer,contact,exclude=None):
    if db.scalar(text("""
        SELECT 1 FROM customers WHERE dealer_id=:d AND id IS DISTINCT FROM CAST(:exclude AS uuid)
        AND ((:email<>'' AND lower(email)=lower(:email)) OR (:phone<>'' AND phone=:phone))
    """),dict(d=dealer,exclude=exclude,email=contact.email,phone=contact.phone)):
        raise HTTPException(409,"Phone or email already in use. Select the existing customer.")


@router.post("/customers/{customer_id}")
def edit(customer_id: UUID, data: Edit, context=Depends(writer)):
    db,dealer,_=context
    unique(db,dealer,data.contact,customer_id)
    if not db.scalar(text("""
        UPDATE customers SET name=:name,email=:email,phone=:phone,version=version+1
        WHERE dealer_id=:d AND id=:id AND version=:version RETURNING id
    """),dict(d=dealer,id=customer_id,version=data.version,**data.contact.model_dump())):
        raise HTTPException(409,"Customer changed. Refresh the pipeline.")
    activity(db,dealer,"edit customer",customer=customer_id)
    return pipeline(context)


def append(db,dealer,lead,version,entry):
    db.execute(text("""
        INSERT INTO lead_events(dealer_id,lead_id,version,entry) VALUES(:d,:id,:v,CAST(:entry AS jsonb))
    """),dict(d=dealer,id=lead,v=version,entry=json.dumps(entry,default=str)))
    activity(db,dealer,entry["kind"],lead=lead,version=version)


@router.post("/leads",status_code=201)
def create(data: Lead, context=Depends(writer)):
    db,dealer,_=context
    check_vehicle(db,dealer,data.vehicle_id)
    customer=data.customer
    if isinstance(customer,Contact):
        unique(db,dealer,customer)
        customer=db.scalar(text("""
            INSERT INTO customers(dealer_id,name,email,phone) VALUES(:d,:name,:email,:phone) RETURNING id
        """),dict(d=dealer,**customer.model_dump()))
    elif not db.scalar(text("SELECT 1 FROM customers WHERE dealer_id=:d AND id=:c"),dict(d=dealer,c=customer)):
        raise HTTPException(404,"Customer unavailable")
    lead=db.scalar(text("""
        INSERT INTO leads(dealer_id,customer_id,vehicle_id,source) VALUES(:d,:c,:v,:s) RETURNING id
    """),dict(d=dealer,c=customer,v=data.vehicle_id,s=data.source))
    append(db,dealer,lead,1,dict(kind="created",note=data.note,vehicle_id=data.vehicle_id))
    return dict(**pipeline(context),selected=lead)


@router.post("/leads/{lead_id}")
def update(lead_id: UUID, data: Action, context=Depends(writer)):
    db,dealer,_=context
    params=dict(d=dealer,id=lead_id)
    lead=db.execute(text("""
        SELECT stage,customer_id,vehicle_id,version FROM leads WHERE dealer_id=:d AND id=:id
    """),params).first()
    if not lead:
        raise HTTPException(404,"Lead unavailable")
    if lead.version!=data.version:
        raise HTTPException(409,"Lead changed. Refresh the pipeline.")
    if not isinstance(data,(Note,Resolve)) and db.scalar(text("""
        SELECT 1 FROM deals WHERE dealer_id=:d AND lead_id=:id AND status='Completed'
    """),params):
        raise HTTPException(409,"Completed sale. Create a new lead for further opportunities.")
    stage,vehicle=lead.stage,lead.vehicle_id
    entry=data.model_dump(exclude={"version"},mode="json")
    if not isinstance(data,Note):
        pending=db.execute(text("""
            SELECT l.id,l.customer_id,l.vehicle_id,e.entry,e.version FROM lead_events e
            JOIN leads l ON l.dealer_id=e.dealer_id AND l.id=e.lead_id
            WHERE l.dealer_id=:d AND e.entry->>'kind'='schedule'
            AND NOT EXISTS (SELECT FROM lead_events r WHERE r.dealer_id=:d AND r.lead_id=e.lead_id
              AND r.entry->>'kind' IN ('cancel','complete') AND r.entry->>'task_id'=e.version::text)
        """),params).all()
        own=[x for x in pending if x.id==lead_id]
        if isinstance(data,Move):
            check_vehicle(db,dealer,data.vehicle_id)
            if own and (data.stage in CLOSED or data.vehicle_id!=vehicle):
                raise HTTPException(409,"Complete or cancel scheduled items before closing or changing vehicles.")
            stage,vehicle=data.stage,data.vehicle_id
        elif isinstance(data,Schedule):
            if stage in CLOSED or data.due<=datetime.now(timezone.utc):
                raise HTTPException(409,"Select an open lead and a future time.")
            if data.task=="Test drive" and not vehicle:
                raise HTTPException(422,"Choose a vehicle before scheduling a test drive.")
            if data.task!="Follow-up":
                for other in pending:
                    if other.entry["task"]=="Follow-up":
                        continue
                    same_car = vehicle and other.vehicle_id==vehicle
                    if (same_car or other.customer_id==lead.customer_id) and abs(
                        datetime.fromisoformat(other.entry["due"])-data.due)<timedelta(minutes=30):
                        raise HTTPException(409,"This customer or vehicle has an overlapping appointment.")
        elif not any(x.version==data.task_id for x in own):
            raise HTTPException(409,"Scheduled item is no longer open.")
    db.execute(text("""
        UPDATE leads SET stage=:stage,vehicle_id=:v,version=version+1 WHERE dealer_id=:d AND id=:id
    """),dict(params,stage=stage,v=vehicle))
    append(db,dealer,lead_id,lead.version+1,entry)
    return pipeline(context)


class Batch(Form):
    leads: dict[UUID, int] = Field(min_length=1, max_length=50)


@router.post("/follow-ups")
def schedule_batch(data: Batch, context=Depends(writer)):
    db, dealer, _ = context
    current = pipeline(context)
    available = {}
    for lead in current["leads"]:
        resolved = {e.get("task_id") for e in lead.history}
        if lead.stage not in CLOSED and not any(
                e["kind"] == "schedule" and e["id"] not in resolved for e in lead.history):
            available[lead.id] = lead.version
    if any(available.get(k) != v for k,v in data.leads.items()):
        raise HTTPException(409,"Lead or schedule changed. Refresh CRM before retrying.")
    due = datetime.now(timezone.utc) + timedelta(days=1)
    for lead, version in data.leads.items():
        update(lead, Schedule(kind="schedule", task="Follow-up", version=version,
                              due=due, note="Check availability and review contact preferences."),context)
    return pipeline(context)
