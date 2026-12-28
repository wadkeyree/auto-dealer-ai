import base64
import json
from typing import Annotated, Literal
from uuid import UUID

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import text

from app.modules.profit import Cents

Note = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]


class Entry(BaseModel):
    model_config = ConfigDict(extra="forbid")
    revision: int = Field(strict=True, ge=0)


class Inspection(Entry):
    kind: Literal["inspection"]
    note: Note
    inspector: Note
    outcome: Literal["pass", "attention"]
    report: str | None = Field(None, max_length=6990508)


class Repair(Entry):
    kind: Literal["repair"]
    note: Note
    estimate: Cents


class Completion(Entry):
    kind: Literal["complete"]
    order: int = Field(strict=True, gt=0)
    actual: Cents


class Expense(Entry):
    kind: Literal["expense"]
    note: Note
    amount: int = Field(strict=True, gt=0, le=10**11)


class Transition(Entry):
    kind: Literal["ready", "reopen"]


Action = Annotated[Inspection | Repair | Completion | Expense | Transition, Field(discriminator="kind")]


def summarize(vehicle):
    events = vehicle["events"]
    orders = {}
    passed = ready = False
    spent = extras = 0
    for event in events:
        kind = event["kind"]
        if kind == "inspection":
            passed = event["outcome"] == "pass"
        elif kind == "repair":
            orders[event["revision"]] = event
            passed = False
        elif kind == "complete":
            orders.pop(event["order"])
            spent += event["actual"]
            passed = False
        elif kind == "expense":
            extras += event["amount"]
        elif kind in ("ready", "reopen"):
            ready = kind == "ready"
            passed = ready
    pending = sum(x["estimate"] for x in orders.values())
    original = vehicle["result"]
    budget = original.get("repair_total", vehicle["inputs"]["repairs"])
    forecast = spent if ready else max(budget, spent + pending)
    delta = extras + forecast - budget
    stage = ("Ready for sale" if ready else "In repair" if orders else
             "Awaiting sign-off" if passed else "Needs inspection")
    return dict(vehicle, stage=stage, open_orders=list(orders.values()), repair_budget=budget,
                repair_spend=spent, outstanding=pending, expenses=extras, projected_repairs=forecast,
                revised_investment=original["investment"]+delta, revised_profit=original["profit"]-delta)


def list_stock(db, dealer_id, vehicle_id=None):
    rows = db.execute(text("""
        SELECT e.*, i.acquired_at,
          (SELECT a.id FROM vehicle_assets a WHERE a.dealer_id=i.dealer_id
             AND a.vehicle_id=i.vehicle_id AND a.kind='photo'
             ORDER BY a.position,a.created_at,a.id LIMIT 1) AS cover_id,
          EXISTS(SELECT FROM deals WHERE dealer_id=i.dealer_id AND vehicle_id=i.vehicle_id AND status='Reserved') AS reserved,
          floor(extract(epoch from (now()-i.acquired_at))/86400)::int AS age_days,
          COALESCE((SELECT jsonb_agg(w.entry || jsonb_build_object(
            'revision',w.revision,'recorded_at',w.recorded_at,'attached',w.report IS NOT NULL)
            ORDER BY w.revision) FROM vehicle_work w
            WHERE w.dealer_id=i.dealer_id AND w.vehicle_id=i.vehicle_id),'[]'::jsonb) AS events
        FROM inventory i JOIN evaluations e ON e.id=i.evaluation_id
        WHERE NOT EXISTS (SELECT FROM deals WHERE dealer_id=i.dealer_id
        AND vehicle_id=i.vehicle_id AND status='Completed') AND i.dealer_id=:d AND (CAST(:v AS uuid) IS NULL OR i.vehicle_id=:v)
        ORDER BY i.acquired_at DESC
    """), {"d":dealer_id,"v":vehicle_id}).mappings()
    return [summarize(row) for row in rows]


def record(db, dealer_id: UUID, vehicle_id: UUID, action: Action):
    params = {"d":dealer_id,"v":vehicle_id}
    if not db.scalar(text("SELECT 1 FROM memberships WHERE dealer_id=:d AND access!='viewer'"), params):
        raise HTTPException(403, "Buyer access required")
    db.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(CAST(:v AS text),8))"),params)
    vehicles = list_stock(db, dealer_id, vehicle_id)
    if vehicles and vehicles[0]["reserved"]:
        raise HTTPException(409,"Cancel the reservation before changing vehicle work.")
    if not vehicles:
        raise HTTPException(404, "Unknown inventory vehicle")
    item = vehicles[0]
    if action.revision != len(item["events"]):
        raise HTTPException(409, "Vehicle history changed. Refresh inventory before retrying.")
    if action.kind not in ("expense", "reopen") and item["stage"] == "Ready for sale":
        raise HTTPException(409, "Reopen the vehicle before recording more work.")
    if action.kind == "reopen" and item["stage"] != "Ready for sale":
        raise HTTPException(409, "Vehicle is already open.")
    if action.kind == "ready" and item["stage"] != "Awaiting sign-off":
        raise HTTPException(409, "Close every order and record a passing inspection first.")
    if isinstance(action, Completion) and action.order not in [x["revision"] for x in item["open_orders"]]:
        raise HTTPException(409, "Repair order is not open.")
    report = None
    if isinstance(action, Inspection) and action.report is not None:
        try:
            report = base64.b64decode(action.report, validate=True)
        except ValueError:
            raise HTTPException(422, "Invalid report encoding")
        if len(report) > 5242880 or not report.startswith(b"%PDF-") or b"%%EOF" not in report[-1024:]:
            raise HTTPException(422, "Attach a PDF of at most 5 MiB.")
    inserted = db.scalar(text("""
        INSERT INTO vehicle_work(dealer_id, vehicle_id, revision, entry, report)
        VALUES (:d,:v,:r,CAST(:entry AS jsonb),:report)
        ON CONFLICT DO NOTHING RETURNING revision
    """), dict(params, r=action.revision+1, report=report,
               entry=action.model_dump_json(exclude={"revision","report"})))
    if not inserted:
        raise HTTPException(409, "Concurrent edit. Refresh inventory before retrying.")
    db.execute(text("""
        INSERT INTO activity(dealer_id,event,metadata)
        VALUES(:d,:kind,CAST(:meta AS jsonb))
    """), dict(params,kind="inventory:"+action.kind,
               meta=json.dumps(dict(vehicle=str(vehicle_id),revision=inserted))))
    return list_stock(db, dealer_id, vehicle_id)[0]
