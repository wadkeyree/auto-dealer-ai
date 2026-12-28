from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field
from sqlalchemy import text

from app import crm

router = APIRouter(prefix="/api/v1/dealerships/{dealer_id}/titles")


class Review(crm.Form):
    revision: int = Field(ge=0, strict=True)
    stage: Literal["Submitted", "Correction requested", "Reviewed", "Transfer recorded"]
    note: str = Field(min_length=1, max_length=500)
    asset_id: UUID


@router.get("")
def titles(context=Depends(crm.member)):
    db, d, _ = context
    return db.execute(text("""
        SELECT i.vehicle_id, e.inputs->>'vin' AS vin, e.inputs->>'title' AS title,
          EXISTS(SELECT FROM deals WHERE dealer_id=:d AND vehicle_id=i.vehicle_id
                 AND status='Completed') AS sold,
          COALESCE((SELECT jsonb_agg(jsonb_build_object('id',a.id,'name',a.name)
               ORDER BY a.created_at DESC) FROM vehicle_assets a WHERE a.dealer_id=:d
               AND a.vehicle_id=i.vehicle_id AND a.category='Title' AND a.kind='document'),'[]') AS files,
          COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.revision DESC)
               FROM title_reviews t WHERE t.dealer_id=:d AND t.vehicle_id=i.vehicle_id),'[]') AS reviews
        FROM inventory i JOIN evaluations e ON e.id=i.evaluation_id
        WHERE i.dealer_id=:d AND e.inputs->>'source'='manual' ORDER BY i.acquired_at DESC
    """),dict(d=d)).mappings().all()


@router.post("/{vehicle}")
def review(vehicle: UUID, data: Review, context=Depends(crm.writer)):
    db,d,role=context
    if role!="owner" and data.stage!="Submitted":
        raise HTTPException(403,"Owner review required.")
    params=dict(d=d,v=vehicle)
    db.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(CAST(:v AS text),6))"),params)
    unit=next((r for r in titles(context) if r.vehicle_id==vehicle),None)
    if not unit or not any(f["id"]==str(data.asset_id) for f in unit.files):
        raise HTTPException(404,"Choose a title PDF belonging to this vehicle.")
    prior=unit.reviews[0] if unit.reviews else {}
    if data.revision!=len(unit.reviews):
        raise HTTPException(409,"History changed. Refresh titles.")
    if data.stage!="Submitted":
        required="Reviewed" if data.stage=="Transfer recorded" else "Submitted"
        if prior.get("stage")!=required or prior.get("asset_id")!=str(data.asset_id):
            raise HTTPException(409,"Review the submitted document in order.")
    if data.stage=="Transfer recorded" and not unit.sold:
        raise HTTPException(409,"Record the sale before recording a transfer.")
    db.execute(text("""
        INSERT INTO title_reviews(dealer_id,vehicle_id,revision,asset_id,stage,note)
        VALUES(:d,:v,:revision+1,:asset_id,:stage,:note)
    """),dict(params,**data.model_dump()))
    crm.activity(db,d,"title review",vehicle=vehicle,stage=data.stage)
    return titles(context)
