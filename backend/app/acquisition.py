import json
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text

from app.auth import identity
from app.database import engine
from app.modules.profit import Estimate, Evaluation, Terms, calculate

router = APIRouter(prefix="/api/v1")




def session(subject: str = Depends(identity)):
    with engine().begin() as db:
        db.execute(text("SET LOCAL ROLE dealer_runtime"))
        db.execute(text("SELECT set_config('app.subject', :subject, true)"), {"subject": subject})
        yield db


@router.get("/dealerships")
def dealerships(db=Depends(session)):
    return db.execute(text("""
        SELECT id, name, access FROM dealerships JOIN memberships ON id=dealer_id
        ORDER BY name
    """)).mappings().all()


@router.post("/profit")
def preview(data: Estimate, subject=Depends(identity)):
    return calculate(data)


@router.post("/dealerships/{dealer_id}/evaluations", status_code=201)
def save(dealer_id: UUID, data: Evaluation, db=Depends(session)):
    params = {"dealer": dealer_id, "vin": data.vin}
    access = db.scalar(text("SELECT access FROM memberships WHERE dealer_id=:dealer"), params)
    if not access:
        raise HTTPException(404, "Unknown dealership")
    if access == "viewer":
        raise HTTPException(403, "Read-only membership")
    db.execute(text("""
        INSERT INTO vehicles(dealer_id, vin) VALUES (:dealer, :vin)
        ON CONFLICT (dealer_id, vin) DO NOTHING
    """), params)
    result = calculate(data)
    return db.execute(text("""
        INSERT INTO evaluations(dealer_id, vehicle_id, actor, inputs, result)
        SELECT dealer_id, id, current_setting('app.subject'), CAST(:inputs AS jsonb),
               CAST(:result AS jsonb)
        FROM vehicles WHERE dealer_id=:dealer AND vin=:vin
        RETURNING *
    """), dict(params, inputs=data.model_dump_json(), result=json.dumps(result))).mappings().one()


@router.get("/dealerships/{dealer_id}/evaluations")
def recent(dealer_id: UUID, db=Depends(session)):
    return db.execute(text("""
        SELECT * FROM evaluations WHERE dealer_id=:dealer ORDER BY created_at DESC LIMIT 50
    """), {"dealer": dealer_id}).mappings().all()


@router.get("/dealerships/{dealer_id}/terms")
def terms(dealer_id: UUID, db=Depends(session)):
    return db.scalar(text("SELECT terms FROM dealer_terms WHERE dealer_id=:d"),
                     {"d": dealer_id}) or Terms()


@router.post("/dealerships/{dealer_id}/terms")
def save_terms(dealer_id: UUID, data: Terms, db=Depends(session)):
    if not db.scalar(text("SELECT 1 FROM memberships WHERE dealer_id=:d AND access='owner'"),
                     {"d": dealer_id}):
        raise HTTPException(403, "Owner access required")
    db.execute(text("""
        INSERT INTO dealer_terms VALUES (:d, CAST(:terms AS jsonb))
        ON CONFLICT (dealer_id) DO UPDATE SET terms=excluded.terms
    """), {"d": dealer_id, "terms": data.model_dump_json()})
    db.execute(text("INSERT INTO activity(dealer_id,event) VALUES(:d,'terms updated')"),
               {"d": dealer_id})
    return data


@router.get("/dealerships/{dealer_id}/inventory")
def inventory(dealer_id: UUID, db=Depends(session)):
    return db.execute(text("""
        SELECT e.*, i.acquired_at FROM inventory i JOIN evaluations e ON e.id=i.evaluation_id
        WHERE i.dealer_id=:d ORDER BY i.acquired_at DESC
    """), {"d": dealer_id}).mappings().all()


@router.post("/dealerships/{dealer_id}/inventory/{evaluation_id}", status_code=201)
def acquire(dealer_id: UUID, evaluation_id: UUID, db=Depends(session)):
    params = {"d": dealer_id, "e": evaluation_id}
    if not db.scalar(text("SELECT 1 FROM memberships WHERE dealer_id=:d AND access!='viewer'"), params):
        raise HTTPException(403, "Buyer access required")
    if not db.scalar(text("""
        INSERT INTO inventory(dealer_id, vehicle_id, evaluation_id)
        SELECT dealer_id,vehicle_id,id FROM evaluations
        WHERE dealer_id=:d AND id=:e AND inputs->>'source'='manual'
        ON CONFLICT DO NOTHING RETURNING vehicle_id
    """), params):
        raise HTTPException(409, "Select a manual evaluation for a vehicle outside inventory.")
    db.execute(text("""
        INSERT INTO activity(dealer_id,event,metadata)
        VALUES(:d,'inventory intake',jsonb_build_object('evaluation',CAST(:e AS uuid)))
    """), params)
    return inventory(dealer_id, db)
