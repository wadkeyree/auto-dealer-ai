import csv
import io
import re
from datetime import date, datetime, timezone
from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field
from sqlalchemy import text

from app import books, crm

router = APIRouter(prefix="/api/v1/dealerships/{dealer_id}/accounting/bank")


class Statement(crm.Form):
    content: str = Field(max_length=500000, min_length=1)


class Match(crm.Form):
    entry: UUID | None
    previous: UUID | None


def parse(content):
    rows = csv.reader(io.StringIO(content.lstrip("\ufeff"), newline=""), strict=True)
    records = []
    seen = set()
    try:
        if next(rows, None) != ["date", "reference", "description", "amount"]:
            raise HTTPException(422, "Use the header date,reference,description,amount")
        for row in rows:
            if not row:
                continue
            day, ref, memo, amount = [v.strip() for v in row]
            if not re.fullmatch(r"-?[0-9]{1,10}(?:\.[0-9]{1,2})?", amount):
                raise ValueError()
            cents = int(Decimal(amount)*100)
            when = date.fromisoformat(day)
            if (when.isoformat() != day or when > datetime.now(timezone.utc).date()
                    or not cents or not 1 <= len(ref) <= 100 or ref in seen
                    or not 1 <= len(memo) <= 240 or len(records) >= 1000
                    or "\0" in ref + memo):
                raise ValueError()
            seen.add(ref)
            records.append(dict(day=when, reference=ref, description=memo, cents=cents))
    except (ValueError, csv.Error):
        raise HTTPException(422, f"Check row {rows.line_num}. Use unique references, valid dates and nonzero amounts. Limit 1,000 rows.")
    if not records:
        raise HTTPException(422, "No transactions found.")
    return records


@router.post("")
def upload(data: Statement, context=Depends(crm.writer)):
    db, d = books.owner(context)
    records = parse(data.content)
    for row in records:
        saved = db.scalar(text("""
            INSERT INTO bank_lines(dealer_id, day, reference, description, cents)
            VALUES(:d,:day,:reference,:description,:cents)
            ON CONFLICT DO NOTHING RETURNING id
        """), dict(d=d, **row))
        if not saved:
            raise HTTPException(409, "A reference already exists. No rows imported.")
    crm.activity(db, d, "bank import", count=len(records))
    return books.journal(db, d)


@router.post("/{line_id}")
def match(line_id: UUID, data: Match, context=Depends(crm.writer)):
    db, d = books.owner(context)
    report = books.journal(db, d)
    line = next((r for r in report["bank"] if r.id == line_id), None)
    if not line or line.entry_id != data.previous:
        raise HTTPException(409, "Bank line changed. Reload Accounting.")
    if data.entry:
        excluded = {r.entry_id for r in report["bank"]} | {e.get("reverses") for e in report["entries"]}
        if data.entry in excluded or not any(
            e["id"] == data.entry and not e.get("reverses") and
            e["lines"].get("Cash") == line.cents for e in report["entries"]
        ):
            raise HTTPException(409, "Choose an unmatched cash entry with the same signed amount.")
    db.execute(text("UPDATE bank_lines SET entry_id=:entry WHERE dealer_id=:d AND id=:id"),
               dict(entry=data.entry, d=d, id=line_id))
    crm.activity(db, d, "bank match", line=line_id, entry=data.entry, previous=data.previous)
    return books.journal(db, d)


@router.post("/{line_id}/remove")
def remove(line_id: UUID, context=Depends(crm.writer)):
    db, d = books.owner(context)
    removed = db.scalar(text("""
        DELETE FROM bank_lines WHERE dealer_id=:d AND id=:id AND entry_id IS NULL RETURNING id
    """), dict(d=d, id=line_id))
    if not removed:
        raise HTTPException(409, "Only unmatched transactions can be removed.")
    crm.activity(db, d, "bank removal", line=line_id)
    return books.journal(db, d)
