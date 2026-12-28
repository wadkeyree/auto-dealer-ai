from datetime import date, datetime, timezone
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field
from sqlalchemy import text

from app import crm

router = APIRouter(prefix="/api/v1/dealerships/{dealer_id}/compliance")


class Obligation(crm.Form):
    id: UUID
    kind: Literal["Dealer license","Insurance","Tax review","Registration","Record retention","Other"]
    jurisdiction: str = Field(min_length=2,max_length=50)
    label: str = Field(min_length=1,max_length=120)
    assigned: str = Field(min_length=1,max_length=80)
    due: date


class Resolution(crm.Form):
    outcome: Literal["Completed","Canceled"]
    evidence: str = Field(min_length=1,max_length=250)


def owner(context=Depends(crm.writer)):
    if context[2]!="owner":
        raise HTTPException(403,"Owner access required.")
    return context


@router.get("")
def register(context=Depends(owner)):
    db,d,_=context
    rows=db.execute(text("""
        SELECT * FROM obligations WHERE dealer_id=:d
        ORDER BY closed_at DESC NULLS FIRST,due,created_at DESC
    """), dict(d=d)).mappings().all()
    events=db.execute(text("""
        SELECT id,actor,event,created_at FROM activity WHERE dealer_id=:d
        ORDER BY created_at DESC,id LIMIT 200
    """),dict(d=d)).mappings().all()
    return dict(today=datetime.now(timezone.utc).date(),records=rows,events=events)


@router.post("")
def create(data: Obligation, context=Depends(owner)):
    db,d,_=context
    result=db.execute(text("""
        INSERT INTO obligations(dealer_id,id,kind,jurisdiction,label,due,assigned)
        VALUES(:d,:id,:kind,:jurisdiction,:label,:due,:assigned)
        ON CONFLICT DO NOTHING
    """),dict(d=d,**data.model_dump()))
    if not result.rowcount:
        raise HTTPException(409,"Already recorded. Refresh the register.")
    crm.activity(db,d,"reminder created",item=data.id)
    return register(context)


@router.post("/{record_id}")
def resolve(record_id: UUID, data: Resolution, context=Depends(owner)):
    db,d,_=context
    if not db.scalar(text("""
        UPDATE obligations SET outcome=:outcome,evidence=:evidence,closed_at=now()
        WHERE dealer_id=:d AND id=:id AND closed_at IS NULL RETURNING id
    """),dict(d=d,id=record_id,**data.model_dump())):
        raise HTTPException(409,"Record unavailable or already closed.")
    crm.activity(db,d,"reminder "+data.outcome,item=record_id)
    return register(context)
