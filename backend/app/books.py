from datetime import date, datetime, timezone
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field
from sqlalchemy import text

from app import crm
from app.modules.profit import Cents

router = APIRouter(prefix="/api/v1/dealerships/{dealer_id}/accounting")

# Positive amounts debit the account. Every manual posting has a cash offset.
SETTLEMENTS = {"Sale receipts pending": 1, "Deal costs due": -1,
               "Sales tax due": -1, "Government fees due": -1, "Trade payoff due": -1}
OVERHEAD = ("Rent", "Utilities", "Payroll", "Advertising", "Other overhead")
INVENTORY = ("Inventory purchase", "Inventory repairs", "Inventory fees")
DIRECTION = {**dict.fromkeys(INVENTORY, -1), **SETTLEMENTS, **dict.fromkeys(OVERHEAD, -1),
             "Owner contribution": 1, "Owner draw": -1}
INCOME = ("Vehicle sales", "Document fees", "Trade adjustment")
EXPENSE = ("Vehicle cost", "Selling cost", *OVERHEAD)


class Posting(crm.Form):
    id: UUID
    day: date
    category: str
    cents: Cents = Field(gt=0)
    memo: str = Field(min_length=1, max_length=160)
    deal_id: UUID | None = None
    vehicle_id: UUID | None = None


def owner(context):
    db, dealer, role = context
    if role != "owner":
        raise HTTPException(403, "Only owners can access accounting.")
    return db, dealer


def received_trade(db, dealer, vin):
    rows=db.execute(text("""
        SELECT d.id,(d.snapshot->'order'->>'trade_value')::bigint AS basis
        FROM deals d WHERE d.dealer_id=:d AND d.status='Completed'
          AND d.snapshot->'order'->>'trade_vin'=:vin
          AND NOT EXISTS (SELECT FROM trade_resales r WHERE r.purchase_id=d.id)
    """),dict(d=dealer,vin=vin)).all()
    if len(rows)>1:
        raise HTTPException(409,"Multiple unlinked trades for this VIN. Review the prior orders.")
    return rows[0] if rows else None


def sale_lines(snapshot, paid, basis=0):
    o, t = snapshot["order"], snapshot["totals"]
    return {
        "Sale receipts pending": t["balance"] + o["down"],
        "Trade inventory": o["trade_value"] - basis,
        "Vehicle sales": -o["price"], "Document fees": -o["doc_fee"],
        "Trade adjustment": o["allowance"] - o["trade_value"],
        "Sales tax due": -t["tax"], "Government fees due": -o["government"],
        "Trade payoff due": -o["payoff"], "Vehicle cost": o["investment"],
        "Selling cost": o["selling"], "Deal costs due": paid + basis - o["investment"] - o["selling"],
        "Vehicle inventory": -paid,
    }


def assets(db, dealer):
    rows = db.execute(text("""
        SELECT i.vehicle_id, e.inputs->>'vin' AS vin, e.result,
               (i.acquired_at AT TIME ZONE 'UTC')::date AS acquired,
               COALESCE((SELECT SUM(CASE WHEN c.reverses IS NULL THEN cents ELSE -cents END)
                 FROM cash_entries c WHERE c.dealer_id=i.dealer_id
                 AND c.vehicle_id=i.vehicle_id),0)::bigint AS paid
        FROM inventory i JOIN evaluations e ON e.id=i.evaluation_id
        WHERE i.dealer_id=:d AND e.inputs->>'source'='manual'
        ORDER BY i.acquired_at DESC
    """), {"d": dealer}).mappings()
    return {str(r.vehicle_id): dict(vin=r.vin, acquired=r.acquired, paid=r.paid,
            projected=r.result["profit"], estimated=r.result["investment"]) for r in rows}


def journal(db, dealer):
    # Finalized orders are immutable. Derive one entry per sale, including older orders.
    entries = []
    deals = {}
    vehicles = assets(db, dealer)
    trades = {}
    for row in db.execute(text("""
        SELECT id, vehicle_id, snapshot,
        (SELECT r.sale_id FROM trade_resales r WHERE r.purchase_id=deals.id) AS resale,
        COALESCE((SELECT (p.snapshot->'order'->>'trade_value')::bigint
                  FROM trade_resales r JOIN deals p ON p.id=r.purchase_id
                  WHERE r.sale_id=deals.id),0) AS basis, (changed_at AT TIME ZONE 'UTC')::date AS day
        FROM deals WHERE dealer_id=:d AND status='Completed' ORDER BY changed_at,id
    """), {"d": dealer}).mappings():
        unit = vehicles[str(row.vehicle_id)]
        order = row.snapshot["order"]
        unit.update(sold=row.day, actual=row.snapshot["totals"]["profit"],
                    investment=order["investment"], selling=order["selling"])
        unit["trade_basis"]=row.basis
        if order["trade_vin"]:
            trades[str(row.id)] = dict(vin=order["trade_vin"], value=order["trade_value"],
                                        received=row.day, resale=row.resale)
        lines = sale_lines(row.snapshot, unit["paid"], row.basis)
        deals[row.id] = dict(day=row.day, vin=row.snapshot["vin"], price=order["price"],
                             allowance=order["allowance"], taxable=row.snapshot["totals"]["taxable"],
                             tax=row.snapshot["totals"]["tax"], remaining={
            k: abs(lines[k]) for k in SETTLEMENTS})
        entries.append(dict(id=row.id, day=row.day, category="Completed sale",
                            memo=row.snapshot["vin"], deal_id=row.id, vehicle_id=row.vehicle_id,
                            lines={k: v for k, v in lines.items() if v}))
    for row in db.execute(text("""
        SELECT id, day, category, cents, memo, deal_id, vehicle_id, reverses, actor, posted_at
        FROM cash_entries WHERE dealer_id=:d ORDER BY posted_at,id
    """), {"d": dealer}).mappings():
        amount = -row.cents if row.reverses else row.cents
        if row.deal_id:
            deals[row.deal_id]["remaining"][row.category] -= amount
        cash = amount * DIRECTION[row.category]
        account = "Vehicle inventory" if row.vehicle_id else row.category
        entries.append(dict(row, lines={"Cash": cash, account: -cash}))
    entries.sort(key=lambda e: e["day"], reverse=True)
    bank = db.execute(text("""
        SELECT id,day,reference,description,cents,entry_id FROM bank_lines
        WHERE dealer_id=:d ORDER BY day DESC, reference
    """), {"d": dealer}).mappings().all()
    return dict(trades=trades, bank=bank, vehicles=vehicles, inventory_categories=INVENTORY, entries=entries, deals={str(k): v for k, v in deals.items()},
                income=INCOME, expenses=EXPENSE, directions=DIRECTION,
                settlements=list(SETTLEMENTS), today=datetime.now(timezone.utc).date())


@router.get("")
def books(context=Depends(crm.writer)):
    return journal(*owner(context))


@router.post("")
def post(data: Posting, context=Depends(crm.writer)):
    db, dealer = owner(context)
    report = journal(db, dealer)
    if data.day > report["today"] or data.category not in DIRECTION:
        raise HTTPException(422, "Check the date and category.")
    if data.category in INVENTORY:
        unit = report["vehicles"].get(str(data.vehicle_id))
        if not unit or unit.get("sold") or data.deal_id or data.day < unit["acquired"]:
            raise HTTPException(409, "Choose an unsold vehicle and a date on or after intake.")
        trade=received_trade(db,dealer,unit["vin"])
        if trade and data.category=="Inventory purchase":
            raise HTTPException(409,"Trade value is already recorded. Enter only additional fees or repairs.")
        if unit["paid"] + data.cents + (trade.basis if trade else 0) > 10**11:
            raise HTTPException(422, "Vehicle payments exceed the maximum sale investment.")
    elif data.vehicle_id:
        raise HTTPException(422, "Use an inventory category for a vehicle payment.")
    elif data.category in SETTLEMENTS:
        deal = report["deals"].get(str(data.deal_id))
        if not deal or data.day < deal["day"] or data.cents > deal["remaining"][data.category]:
            raise HTTPException(409, "Check the sale date and remaining amount.")
    elif data.deal_id:
        raise HTTPException(422, "Use a settlement category for a sale.")
    result = db.execute(text("""
        INSERT INTO cash_entries(dealer_id,id,day,category,cents,memo,deal_id,vehicle_id)
        VALUES(:d,:id,:day,:category,:cents,:memo,:deal_id,:vehicle_id) ON CONFLICT DO NOTHING
    """), dict(data.model_dump(), d=dealer))
    if not result.rowcount:
        raise HTTPException(409, "Entry already posted. Reload accounting.")
    return journal(db, dealer)


@router.post("/{entry_id}/reverse")
def reverse(entry_id: UUID, context=Depends(crm.writer)):
    db, dealer = owner(context)
    if db.scalar(text("SELECT 1 FROM bank_lines WHERE dealer_id=:d AND entry_id=:id"),
                 dict(d=dealer, id=entry_id)):
        raise HTTPException(409, "Unmatch this payment in Bank reconciliation first.")
    result = db.execute(text("""
        INSERT INTO cash_entries(dealer_id,id,day,category,cents,memo,deal_id,vehicle_id,reverses)
        SELECT dealer_id,:new,day,category,cents,memo,deal_id,vehicle_id,id FROM cash_entries c
        WHERE dealer_id=:d AND id=:id AND reverses IS NULL
        AND NOT EXISTS (SELECT FROM deals d WHERE d.dealer_id=c.dealer_id
                        AND d.vehicle_id=c.vehicle_id AND d.status='Completed')
        ON CONFLICT DO NOTHING
    """), dict(d=dealer, id=entry_id, new=uuid4()))
    if not result.rowcount:
        raise HTTPException(409, "Already reversed, unavailable or locked by a completed sale.")
    return journal(db, dealer)
