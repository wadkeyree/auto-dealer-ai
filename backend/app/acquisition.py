import json
from datetime import datetime, timedelta, timezone
from app.modules.intake import Intake, SAMPLES
from app.modules.inventory import Inspection, Repair, Completion, Transition
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text

from app.modules.valuation import Market, value_market
from app.auth import identity
from app.database import provider_config, Settings, engine
from app.modules.pricing import PriceRequest, get_check, predict
from fastapi.responses import JSONResponse, Response
from app.modules.inventory import Action, list_stock, record
from app.modules.profit import Estimate, Evaluation, Terms, calculate

router = APIRouter(prefix="/api/v1")




def session(subject: str = Depends(identity)):
    with engine().begin() as db:
        db.execute(text("SET LOCAL ROLE dealer_runtime"))
        db.execute(text("SELECT set_config('app.subject', :subject, true)"), {"subject": subject})
        yield db


@router.get("/dealerships")
def dealerships(db=Depends(session)):
    config = Settings()
    enabled = bool(config.marketcheck_api_key and config.daily_market_checks > 0)
    return db.execute(text("""
        SELECT id, name, access, :enabled AS market_enabled,
          (:local AND subject='local:demo' AND access='owner') AS demo_enabled FROM dealerships JOIN memberships ON id=dealer_id
        ORDER BY name
    """), {"enabled": enabled, "local": config.environment == "local"}).mappings().all()


@router.post("/valuation")
def valuation(data: Market, subject=Depends(identity)):
    return value_market(data)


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
    if data.price_check_id:
        result["price_check"] = get_check(db, dealer_id, data)
    if data.market:
        quote = value_market(data.market)
        if (data.market.title != data.title or data.market.vehicle != data.description.strip()
                or quote["median"] != data.resale):
            raise HTTPException(422, "Market inputs changed. Recheck the comparable prices.")
        result["valuation"] = quote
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
        SELECT e.*,EXISTS(SELECT FROM inventory i WHERE i.dealer_id=e.dealer_id AND i.vehicle_id=e.vehicle_id) AS acquired FROM evaluations e WHERE dealer_id=:dealer ORDER BY created_at DESC LIMIT 50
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
    return list_stock(db, dealer_id)


@router.post("/dealerships/{dealer_id}/inventory/{vehicle_id}/work", status_code=201)
def add_work(dealer_id: UUID, vehicle_id: UUID, action: Action, db=Depends(session)):
    return record(db, dealer_id, vehicle_id, action)


@router.get("/dealerships/{dealer_id}/inventory/{vehicle_id}/reports/{revision}")
def report_file(dealer_id: UUID, vehicle_id: UUID, revision: int, db=Depends(session)):
    report = db.scalar(text("""
        SELECT report FROM vehicle_work WHERE dealer_id=:d AND vehicle_id=:v AND revision=:r
    """), {"d": dealer_id, "v": vehicle_id, "r": revision})
    if report is None:
        raise HTTPException(404, "Inspection report unavailable")
    return Response(content=report, media_type="application/pdf", headers={
        "Content-Disposition": f'attachment; filename="inspection-{revision}.pdf"',
        "X-Content-Type-Options":"nosniff", "Cache-Control":"private, no-store"})


def add_snapshot(db, dealer_id, evaluation_id, acquired_at=None, sample=False):
    params = {"d": dealer_id, "e": evaluation_id, "at": acquired_at,
              "source": "sample" if sample else "manual"}
    if not db.scalar(text("SELECT 1 FROM memberships WHERE dealer_id=:d AND access!='viewer'"), params):
        raise HTTPException(403, "Buyer access required")
    added = db.scalar(text("""
        INSERT INTO inventory(dealer_id, vehicle_id, evaluation_id, acquired_at)
        SELECT dealer_id,vehicle_id,id,COALESCE(CAST(:at AS timestamptz),now()) FROM evaluations
        WHERE dealer_id=:d AND id=:e AND inputs->>'source'=:source
        ON CONFLICT DO NOTHING RETURNING vehicle_id
    """), params)
    if not added:
        raise HTTPException(409, "Vehicle already in stock or evaluation unavailable.")
    db.execute(text("""
        INSERT INTO activity(dealer_id,event,metadata)
        VALUES(:d,'inventory intake',jsonb_build_object('evaluation',CAST(:e AS uuid)))
    """), params)
    return added


@router.get("/dealerships/{dealer_id}/inventory/importable")
def candidates(dealer_id: UUID, db=Depends(session)):
    return db.execute(text("""
        SELECT e.id, e.inputs->>'vin' AS vin, e.inputs->>'description' AS description,
               e.inputs->>'title' AS title, (e.inputs->>'purchase')::bigint AS purchase, e.created_at
        FROM evaluations e WHERE e.dealer_id=:d AND e.inputs->>'source'='manual'
        AND NOT EXISTS (SELECT FROM inventory i WHERE i.dealer_id=e.dealer_id AND i.vehicle_id=e.vehicle_id)
        ORDER BY e.created_at DESC
    """), {"d":dealer_id}).mappings().all()


@router.post("/dealerships/{dealer_id}/inventory", status_code=201)
def direct(dealer_id: UUID, data: Intake, db=Depends(session)):
    snapshot = save(dealer_id, data.evaluation(), db)
    now = datetime.now(timezone.utc)
    acquired_at = now if data.acquired == now.date() else datetime.combine(
        data.acquired, datetime.min.time(), tzinfo=timezone.utc)
    add_snapshot(db, dealer_id, snapshot["id"], acquired_at)
    return inventory(dealer_id, db)


@router.post("/dealerships/{dealer_id}/inventory/demo/load")
def load_demo(dealer_id: UUID, db=Depends(session)):
    if Settings().environment != "local" or not db.scalar(text("""
        SELECT 1 FROM memberships WHERE dealer_id=:d AND subject='local:demo' AND access='owner'
    """), {"d":dealer_id}):
        raise HTTPException(403, "Local demo owner only")
    db.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(CAST(:d AS text), 5))"), {"d":dealer_id})
    for index, (vin, name, title, price, resale, budget, age) in enumerate(SAMPLES):
        if db.scalar(text("SELECT 1 FROM vehicles WHERE dealer_id=:d AND vin=:vin"),
                     {"d":dealer_id,"vin":vin}):
            continue
        snapshot = save(dealer_id, Evaluation(vin=vin, description=name, title=title,
            source="sample", purchase=price*100, resale=resale*100, repairs=budget*100,
            auction_fees=35000, transport=25000, other=0, selling=15000, target_profit=120000), db)
        vehicle = add_snapshot(db, dealer_id, snapshot["id"],
                               datetime.now(timezone.utc)-timedelta(days=age), sample=True)
        if index == 1:
            record(db, dealer_id, vehicle, Inspection(kind="inspection", revision=0, inspector="Demo shop",
                   outcome="attention", note="Front body damage. Verify structural condition."))
            record(db, dealer_id, vehicle, Repair(kind="repair", revision=1, estimate=315000,
                   note="Replace bumper and headlamp assembly"))
        if index >= 2:
            record(db, dealer_id, vehicle, Repair(kind="repair", revision=0, estimate=75000,
                   note="Tires and alignment"))
            record(db, dealer_id, vehicle, Completion(kind="complete", revision=1, order=1, actual=72500))
            record(db, dealer_id, vehicle, Inspection(kind="inspection", revision=2, inspector="Demo shop",
                   outcome="pass", note="Simulated final inspection passed."))
        if index == 3:
            record(db, dealer_id, vehicle, Transition(kind="ready", revision=3))
    return inventory(dealer_id, db)


@router.post("/dealerships/{dealer_id}/inventory/{evaluation_id}", status_code=201)
def acquire(dealer_id: UUID, evaluation_id: UUID, db=Depends(session)):
    add_snapshot(db, dealer_id, evaluation_id)
    return inventory(dealer_id, db)


@router.post("/dealerships/{dealer_id}/price-check")
def price_check(dealer_id: UUID, request: PriceRequest, db=Depends(session)):
    config = provider_config(db,dealer_id)
    if not db.scalar(text("SELECT 1 FROM memberships WHERE dealer_id=:d AND access!='viewer'"),
                     {"d": dealer_id}):
        raise HTTPException(403, "Buyer access required")
    if not config.marketcheck_api_key or config.daily_market_checks <= 0:
        raise HTTPException(503, "MarketCheck is disabled. Use dealer-entered comparisons.")
    # Serialize reservations per dealer. Reject concurrent calls instead of queuing charges.
    params = {"d": dealer_id, **request.model_dump()}
    if not db.scalar(text("SELECT pg_try_advisory_xact_lock(hashtextextended(CAST(:d AS text), 0))"), params):
        raise HTTPException(409, "A lookup is already running for this dealership.")
    used = db.scalar(text("""
        SELECT count(*) FROM price_checks WHERE dealer_id=:d
          AND created_at >= date_trunc('day',now(),'UTC')
    """), params)
    if used >= config.daily_market_checks:
        raise HTTPException(429, "Dealership daily lookup limit reached.")
    price = predict(request, config.marketcheck_api_key)
    row = db.execute(text("""
        INSERT INTO price_checks(dealer_id, vin, miles, zip, price)
        VALUES(:d,:vin,:miles,:zip,:price)
        RETURNING id, provider, price, miles, zip, created_at
    """), dict(params, price=price)).mappings().one()
    if price is None:
        return JSONResponse(status_code=502, content={"detail": "No usable MarketCheck price. This attempt counts toward the daily limit."})
    return row
