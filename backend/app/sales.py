from decimal import Decimal, ROUND_HALF_UP
from io import BytesIO
import json
from pathlib import Path
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, model_validator
from pypdf import PdfReader, PdfWriter
from pypdf.generic import NameObject, TextStringObject
from sqlalchemy import text

from app import books, crm
from app.modules.inventory import list_stock
from app.modules.profit import Cents

router = APIRouter(prefix="/api/v1/dealerships/{dealer_id}/sales")
TEMPLATE = Path(__file__).resolve().parents[2] / "Form-130-U.pdf"


class Order(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    lead_id: UUID
    vehicle_id: UUID
    price: Cents = Field(gt=0)
    doc_fee: Cents
    government: Cents
    down: Cents
    trade_vin: str = Field(default="", pattern=r"^([A-HJ-NPR-Z0-9]{17})?$")
    trade_description: str = Field(default="",max_length=100)
    allowance: Cents
    payoff: Cents
    trade_value: Cents
    months: int = Field(strict=True, ge=0, le=120)
    apr_bps: int = Field(strict=True, ge=0, le=10000)
    investment: Cents
    selling: Cents
    terms: str = Field(default="",max_length=1500)

    @model_validator(mode="after")
    def check_terms(self):
        if not self.months and self.apr_bps:
            raise ValueError("Cash deals cannot include interest")
        if self.trade_vin:
            if not self.trade_description or not self.allowance:
                raise ValueError("Trade requires a description and allowance")
        elif self.allowance or self.payoff or self.trade_value or self.trade_description:
            raise ValueError("Trade VIN required")
        return self


def calculate_order(order: Order):
    taxable = max(order.price-order.allowance,0)
    tax = (taxable+8)//16
    total = order.price+tax+order.doc_fee+order.government
    equity = order.allowance-order.payoff
    balance = total-equity-order.down
    if balance < 0 or (order.months and not balance):
        raise HTTPException(422,"Check the down payment, trade and financing amounts.")
    payment = None
    if order.months:
        rate = Decimal(order.apr_bps)/120000
        amount = (Decimal(balance)*rate/(1-(1+rate)**(-order.months))
                  if rate else Decimal(balance)/order.months)
        payment = int(amount.to_integral_value(rounding=ROUND_HALF_UP))
    profit = order.price+order.doc_fee-order.investment-order.selling+order.trade_value-order.allowance
    return dict(taxable=taxable,tax=tax,total=total,equity=equity,balance=balance,
                monthly=payment,profit=profit)


@router.get("")
def sales(context=Depends(crm.member)):
    db,d,_=context
    rows=db.execute(text("""
        SELECT id,status,snapshot,created_at,changed_at FROM deals
        WHERE dealer_id=:d ORDER BY changed_at DESC
    """),{"d":d}).mappings().all()
    return dict(orders=rows,template=TEMPLATE.is_file())


def vehicle_lock(db,d,v):
    db.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(CAST(:v AS text),8))"),{"v":v})
    rows=list_stock(db,d,v)
    if not rows or rows[0]["inputs"]["source"]!="manual":
        raise HTTPException(409,"Choose a current manual inventory vehicle.")
    return rows[0]


def buyer(db,d,lead,v):
    row=db.execute(text("""
        SELECT c.id, c.name,c.email,c.phone,l.stage,l.vehicle_id
        FROM leads l JOIN customers c USING(dealer_id)
        WHERE l.dealer_id=:d AND l.id=:l AND c.id=l.customer_id
    """),{"d":d,"l":lead}).mappings().first()
    if not row or row.stage=="Lost" or row.vehicle_id not in (None,v):
        raise HTTPException(409,"Choose an eligible CRM lead for this vehicle.")
    return dict(id=str(row.id),name=row.name,email=row.email,phone=row.phone)


@router.post("/preview")
def preview(order:Order,context=Depends(crm.writer)):
    db,d,_=context
    unit=vehicle_lock(db,d,order.vehicle_id)
    customer=buyer(db,d,order.lead_id,order.vehicle_id)
    inputs=unit["inputs"]
    if inputs["vin"]==order.trade_vin:
        raise HTTPException(422,"Trade and sale VINs must differ.")
    dealer=db.scalar(text("SELECT name FROM dealerships WHERE id=:d"),{"d":d})
    return dict(dealer=dealer,customer=customer,vin=inputs["vin"],vehicle=inputs["description"],
                title=inputs["title"],projected=unit["result"]["profit"],work=len(unit["events"]),
                order=order.model_dump(mode="json"),totals=calculate_order(order))


@router.post("",status_code=201)
def save(order:Order,context=Depends(crm.writer)):
    db,d,_=context
    snapshot=preview(order,context)
    deal=db.scalar(text("""
        INSERT INTO deals(dealer_id,vehicle_id,lead_id,snapshot)
        VALUES(:d,:v,:l,CAST(:payload AS jsonb)) RETURNING id
    """),dict(d=d,v=order.vehicle_id,l=order.lead_id,payload=json.dumps(snapshot)))
    crm.activity(db,d,"buyer order drafted",deal=deal)
    return sales(context)


class Change(BaseModel):
    action: Literal["reserve","cancel","complete"]
    confirmed: Literal[True]


@router.post("/{deal_id}/status")
def transition(deal_id:UUID,change:Change,context=Depends(crm.writer)):
    db,d,role=context
    params=dict(d=d,id=deal_id)
    row=db.execute(text("SELECT * FROM deals WHERE dealer_id=:d AND id=:id"),params).mappings().first()
    if not row:
        raise HTTPException(404,"Order unavailable")
    target={"reserve":"Reserved","complete":"Completed","cancel":"Canceled"}[change.action]
    if row.status not in ("Draft","Reserved") or target=="Reserved" and row.status!="Draft":
        raise HTTPException(409,"This order cannot change to that status.")
    if target=="Completed" and role!="owner":
        raise HTTPException(403,"Only an owner can complete a sale.")
    if target!="Canceled":
        unit=vehicle_lock(db,d,row.vehicle_id)
        if db.scalar(text("""
            SELECT 1 FROM deals WHERE dealer_id=:d AND id<>:id AND (vehicle_id=:v OR lead_id=:l)
            AND status IN ('Reserved','Completed')
        """),dict(params,v=row.vehicle_id,l=row.lead_id)):
            raise HTTPException(409,"Vehicle or lead already committed to another order.")
        if buyer(db,d,row.lead_id,row.vehicle_id)!=row.snapshot["customer"] or len(unit["events"])!=row.snapshot["work"]:
            raise HTTPException(409,"Contact or vehicle work changed. Cancel and create a new order.")
        if unit["stage"]!="Ready for sale":
            raise HTTPException(409,"Complete vehicle sign-off before reserving or selling.")
        if target=="Completed":
            paid = books.assets(db, d)[str(row.vehicle_id)]["paid"]
            trade=books.received_trade(db,d,row.snapshot["vin"])
            incoming=row.snapshot["order"]["trade_vin"]
            if incoming and (books.received_trade(db,d,incoming) or db.scalar(text("""
                SELECT 1 FROM inventory i JOIN evaluations e ON i.evaluation_id=e.id
                WHERE i.dealer_id=:d AND e.inputs->>'vin'=:vin
            """),dict(d=d,vin=incoming))):
                raise HTTPException(409,"Trade VIN already in the dealership records. Review the prior intake.")
            if paid + (trade.basis if trade else 0) > row.snapshot["order"]["investment"]:
                raise HTTPException(409, "Inventory payments plus trade basis exceed verified investment. "
                                    "Review Accounting or recreate the order with the full cost.")
            version=db.scalar(text("SELECT version FROM leads WHERE dealer_id=:d AND id=:l"),
                              dict(d=d,l=row.lead_id))
            crm.update(row.lead_id,crm.Move(version=version,kind="stage",stage="Won",
                                            vehicle_id=row.vehicle_id),context)
            db.execute(text("""
                UPDATE deals SET status='Canceled',changed_at=now() WHERE dealer_id=:d
                AND id<>:id AND status='Draft' AND (vehicle_id=:v OR lead_id=:l)
            """),dict(params,v=row.vehicle_id,l=row.lead_id))
    db.execute(text("UPDATE deals SET status=:status,changed_at=now() WHERE dealer_id=:d AND id=:id"),
               dict(params,status=target))
    if target=="Completed" and trade:
        db.execute(text("""
            INSERT INTO trade_resales(dealer_id,purchase_id,sale_id) VALUES(:d,:p,:s)
        """),dict(d=d,p=trade.id,s=deal_id))
    crm.activity(db,d,"deal "+target,deal=deal_id)
    return sales(context)


@router.get("/{deal_id}/title-form")
def title_form(deal_id:UUID,context=Depends(crm.member)):
    db,d,_=context
    s=db.scalar(text("SELECT snapshot FROM deals WHERE dealer_id=:d AND id=:id"),
                dict(d=d,id=deal_id))
    if not s or not TEMPLATE.is_file():
        raise HTTPException(404,"Template or order unavailable")
    reader=PdfReader(TEMPLATE)
    fields=reader.get_fields() or {}
    if any(f.get("/V") not in (None,"","/Off") for f in fields.values()):
        raise HTTPException(409,"Use a blank Form 130-U template.")
    customer,order,t=s["customer"],s["order"],s["totals"]
    values={"1 Vehicle Identification Number":s["vin"],
            "16 Applicant First Name or Entity Name Middle Name Last Name Suffix if any":customer["name"],
            "25 Applicant Phone Number optional":customer["phone"],"26 Email optional":customer["email"],
            "36 TradeIn if any Year Make Vehicle Identification Number":
                (order["trade_description"]+" "+order["trade_vin"]).strip(),
            "Sales Price Minus Rebate Amount":f'{order["price"]/100:.2f}',
            "Trade In Amount":f'{order["allowance"]/100:.2f}',
            "Taxable Amount":f'{t["taxable"]/100:.2f}',
            "6.25% Tax on Taxable Amount":f'{t["tax"]/100:.2f}'}
    if not values.keys()<=fields.keys():
        raise HTTPException(409,"Template fields do not match. Check Form 130-U.")
    writer=PdfWriter(clone_from=reader)
    # The source form's auto-sized Calibri clips cents in narrow tax fields.
    formatted = {k:(v, "/Helv", min(9, 72/max(1,len(v))) if k in
                    ("Sales Price Minus Rebate Amount","Trade In Amount","Taxable Amount","6.25% Tax on Taxable Amount")
                    else 10) for k,v in values.items()}
    if order["trade_vin"] and "Trade-in (if any)" in fields:
        formatted["Trade-in (if any)"]="/On"
    writer.update_page_form_field_values(writer.pages[0],formatted,auto_regenerate=False)
    for ref in writer.pages[0]["/Annots"]:
        field = ref.get_object()
        value = formatted.get("6.25% Tax on Taxable Amount") if field.get("/T")=="25% Tax on Taxable Amount" else formatted.get(field.get("/T"))
        if isinstance(value, tuple):
            field[NameObject("/DA")] = TextStringObject(f"/Helv {value[2]:g} Tf 0 g")
    stream=BytesIO()
    writer.write(stream)
    return Response(stream.getvalue(),media_type="application/pdf",headers={
        "Cache-Control":"private, no-store","Content-Disposition":'attachment; filename="draft-130-U.pdf"'})
