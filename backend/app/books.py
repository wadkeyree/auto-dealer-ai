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
DIRECTION = {**SETTLEMENTS, **dict.fromkeys(OVERHEAD, -1),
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


def owner(context):
    db, dealer, role = context
    if role != "owner":
        raise HTTPException(403, "Only owners can access accounting.")
    return db, dealer


def sale_lines(snapshot):
    o, t = snapshot["order"], snapshot["totals"]
    return {
        "Sale receipts pending": t["balance"] + o["down"],
        "Trade inventory": o["trade_value"],
        "Vehicle sales": -o["price"], "Document fees": -o["doc_fee"],
        "Trade adjustment": o["allowance"] - o["trade_value"],
        "Sales tax due": -t["tax"], "Government fees due": -o["government"],
        "Trade payoff due": -o["payoff"], "Vehicle cost": o["investment"],
        "Selling cost": o["selling"], "Deal costs due": -o["investment"] - o["selling"],
    }


def journal(db, dealer):
    # Finalized orders are immutable. Derive one entry per sale, including older orders.
    entries = []
    deals = {}
    for row in db.execute(text("""
        SELECT id, snapshot, (changed_at AT TIME ZONE 'UTC')::date AS day
        FROM deals WHERE dealer_id=:d AND status='Completed' ORDER BY changed_at,id
    """), {"d": dealer}).mappings():
        lines = sale_lines(row.snapshot)
        deals[row.id] = dict(day=row.day, vin=row.snapshot["vin"], remaining={
            k: abs(lines[k]) for k in SETTLEMENTS})
        entries.append(dict(id=row.id, day=row.day, category="Completed sale",
                            memo=row.snapshot["vin"], deal_id=row.id,
                            lines={k: v for k, v in lines.items() if v}))
    for row in db.execute(text("""
        SELECT id, day, category, cents, memo, deal_id, reverses, actor, posted_at
        FROM cash_entries WHERE dealer_id=:d ORDER BY posted_at,id
    """), {"d": dealer}).mappings():
        amount = -row.cents if row.reverses else row.cents
        if row.deal_id:
            deals[row.deal_id]["remaining"][row.category] -= amount
        cash = amount * DIRECTION[row.category]
        entries.append(dict(row, lines={"Cash": cash, row.category: -cash}))
    entries.sort(key=lambda e: e["day"], reverse=True)
    return dict(entries=entries, deals={str(k): v for k, v in deals.items()},
                income=INCOME, expenses=EXPENSE, directions=DIRECTION,
                settlements=list(SETTLEMENTS), today=datetime.now(timezone.utc).date())


@router.get("")
def books(context=Depends(crm.member)):
    return journal(*owner(context))


@router.post("")
def post(data: Posting, context=Depends(crm.writer)):
    db, dealer = owner(context)
    report = journal(db, dealer)
    if data.day > report["today"] or data.category not in DIRECTION:
        raise HTTPException(422, "Check the date and category.")
    if data.category in SETTLEMENTS:
        deal = report["deals"].get(str(data.deal_id))
        if not deal or data.day < deal["day"] or data.cents > deal["remaining"][data.category]:
            raise HTTPException(409, "Check the sale date and remaining amount.")
    elif data.deal_id:
        raise HTTPException(422, "Use a settlement category for a sale.")
    result = db.execute(text("""
        INSERT INTO cash_entries(dealer_id,id,day,category,cents,memo,deal_id)
        VALUES(:d,:id,:day,:category,:cents,:memo,:deal_id) ON CONFLICT DO NOTHING
    """), dict(data.model_dump(), d=dealer))
    if not result.rowcount:
        raise HTTPException(409, "Entry already posted. Reload accounting.")
    return journal(db, dealer)


@router.post("/{entry_id}/reverse")
def reverse(entry_id: UUID, context=Depends(crm.writer)):
    db, dealer = owner(context)
    result = db.execute(text("""
        INSERT INTO cash_entries(dealer_id,id,day,category,cents,memo,deal_id,reverses)
        SELECT dealer_id,:new,day,category,cents,memo,deal_id,id FROM cash_entries
        WHERE dealer_id=:d AND id=:id AND reverses IS NULL ON CONFLICT DO NOTHING
    """), dict(d=dealer, id=entry_id, new=uuid4()))
    if not result.rowcount:
        raise HTTPException(409, "Only unreversed cash entries can be corrected.")
    return journal(db, dealer)
