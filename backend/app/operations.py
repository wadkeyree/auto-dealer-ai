import json
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field
from sqlalchemy import text

from app import bank, books, crm, titles, workflows
from app.database import provider_config

router = APIRouter(prefix="/api/v1/dealerships/{dealer_id}/operations")
Rule = Literal["Sales", "Bank", "Titles"]


class Rules(crm.Form):
    version: int = Field(ge=0, strict=True)
    enabled: list[Rule] = Field(max_length=3)


class Decision(crm.Form):
    version: int = Field(ge=1, strict=True)
    key: str = Field(max_length=200)
    approve: bool = Field(strict=True)


def owner(context=Depends(crm.writer)):
    if context[2]!="owner":
        raise HTTPException(403,"Only owners can configure or approve operations.")
    return context


def proposals(context, enabled):
    db,d,_=context
    if "Sales" in enabled:
        data=crm.pipeline(context)
        customers={c.id:c.name for c in data["customers"]}
        for lead in data["leads"]:
            resolved={e.get("task_id") for e in lead.history}
            if lead.stage in crm.CLOSED or any(
                    e["kind"]=="schedule" and e["id"] not in resolved for e in lead.history):
                continue
            yield dict(rule="Sales", key=f"sales/{lead.id}/{lead.version}",
                       description=f"Schedule an internal follow-up in 24 hours for {customers[lead.customer_id]} · {lead.source} · {lead.stage}")
    if "Bank" in enabled:
        report=books.journal(db,d)
        skip={r.entry_id for r in report["bank"]} | {e.get("reverses") for e in report["entries"]}
        candidates={}
        for e in report["entries"]:
            if e["id"] not in skip and not e.get("reverses") and "Cash" in e["lines"]:
                candidates.setdefault((e["day"],e["lines"]["Cash"]),[]).append(e)
        unmatched={}
        for r in report["bank"]:
            if not r.entry_id:
                unmatched.setdefault((r.day,r.cents),[]).append(r)
        for pair, rows in unmatched.items():
            if len(rows)==1 and len(candidates.get(pair,[]))==1:
                r,e=rows[0],candidates[pair][0]
                yield dict(rule="Bank",key=f'bank/{r.id}/{e["id"]}',
                           description=f'Match {r.reference} · {r.description} to {e["memo"]} · {r.day} · USD {r.cents/100:,.2f}')
    if "Titles" in enabled:
        for row in titles.titles(context):
            if len(row.files)==1 and not row.reviews:
                f=row.files[0]
                yield dict(rule="Titles",key=f'title/{row.vehicle_id}/{f["id"]}',
                           description=f'Submit {f["name"]} for {row.vin} for internal review. Retains the PDF permanently.')


def audit(db,d,action,metadata):
    db.execute(text("""
        INSERT INTO activity(dealer_id,event,metadata) VALUES(:d,:event,CAST(:m AS jsonb))
    """),dict(d=d,event="operations "+action,m=json.dumps(metadata)))


@router.get("")
def queue(context=Depends(owner)):
    db,d,_=context
    rules=db.execute(text("SELECT version,enabled FROM operation_rules WHERE dealer_id=:d"),
                     dict(d=d)).first()
    history=db.execute(text("""
        SELECT created_at,actor,event,metadata FROM activity WHERE dealer_id=:d
        AND event LIKE 'operations %' ORDER BY created_at DESC LIMIT 100
    """),dict(d=d)).mappings().all()
    rejected=set(db.scalars(text("""
        SELECT metadata->>'key' FROM activity WHERE dealer_id=:d AND event='operations dismissed'
    """),dict(d=d)))
    enabled=rules.enabled if rules else []
    config=provider_config(db,d)
    return dict(enabled=enabled,version=rules.version if rules else 0,history=history,
                items=[p for p in proposals(context,enabled) if p["key"] not in rejected],
                ai=bool(config.openai_model and config.openai_api_key and config.daily_ai_calls>0))


@router.post("/rules")
def configure(data: Rules, context=Depends(owner)):
    db,d,_=context
    if queue(context)["version"]!=data.version:
        raise HTTPException(409,"Settings changed. Refresh operations.")
    enabled=sorted(set(data.enabled))
    db.execute(text("""
        INSERT INTO operation_rules(dealer_id,version,enabled) VALUES(:d,1,CAST(:rules AS jsonb))
        ON CONFLICT(dealer_id) DO UPDATE SET version=operation_rules.version+1,enabled=excluded.enabled
    """),dict(d=d,rules=json.dumps(enabled)))
    audit(db,d,"configured",dict(enabled=enabled))
    return queue(context)


@router.post("/decision")
def decide(data: Decision, context=Depends(owner)):
    db,d,_=context
    report=queue(context)
    item=next((p for p in report["items"] if p["key"]==data.key),None)
    if not item or data.version!=report["version"]:
        raise HTTPException(409,"Proposal changed. Refresh operations.")
    if data.approve:
        rule,a,b=data.key.split("/")
        if rule=="sales":
            crm.schedule_batch(crm.Batch(leads={UUID(a):int(b)}),context)
        elif rule=="bank":
            bank.match(UUID(a),bank.Match(entry=UUID(b),previous=None),context)
        elif rule=="title":
            titles.review(UUID(a),titles.Review(stage="Submitted",asset_id=UUID(b),revision=0,
                          note="Submitted from owner-approved operations queue."),context)
    audit(db,d,"approved" if data.approve else "dismissed",item)
    return queue(context)


@router.post("/brief")
def brief(context=Depends(owner)):
    db,d,_=context
    report=queue(context)
    if not report["ai"] or not report["items"]:
        raise HTTPException(409,"No pending items or AI unavailable.")
    counts={r:sum(p["rule"]==r for p in report["items"]) for r in report["enabled"]}
    state,answer,usage=workflows.assistant(provider_config(db,d),d,counts,
        prompt="Summarize pending internal review counts for the dealership owner. Suggest a review order. No executions, advice about transactions or invented facts. Under 80 words.")
    audit(db,d,"brief",dict(status=state,usage=usage))
    return dict(text=answer or "Brief unavailable.",status=state)
