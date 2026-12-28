from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text

from app import crm

router = APIRouter(prefix="/api/v1/dealerships/{dealer_id}/team")


class Change(crm.Form):
    person: str
    prior: Literal["buyer","viewer"]
    requested: Literal["buyer","viewer","remove"]


def owner(context=Depends(crm.writer)):
    if context[2]!="owner":
        raise HTTPException(403,"Owner access required.")
    return context


@router.get("")
def team(context=Depends(owner)):
    db,d,_=context
    staff=db.execute(text("SELECT * FROM staff(:d)"),dict(d=d)).mappings().all()
    invitations=db.execute(text("""
        SELECT code,access,expires FROM invitations WHERE dealer_id=:d
          AND expires>now() ORDER BY expires DESC
    """),dict(d=d)).mappings().all()
    return dict(staff=staff,invitations=invitations)


@router.post("/access")
def change(data: Change, context=Depends(owner)):
    db,d,_=context
    if not db.scalar(text("SELECT change_staff(:d,:person,:prior,:requested)"),
                     dict(d=d,**data.model_dump())):
        raise HTTPException(409,"Access changed. Refresh team.")
    crm.activity(db,d,"staff access",**data.model_dump())
    return team(context)


@router.post("/revoke/{code}")
def revoke(code: UUID, context=Depends(owner)):
    db,d,_=context
    role=db.scalar(text("""
        DELETE FROM invitations WHERE dealer_id=:d AND code=:code AND expires>now()
        RETURNING access
    """),dict(d=d,code=code))
    if not role:
        raise HTTPException(409,"Invitation already used or expired. Refresh team.")
    crm.activity(db,d,"invitation revoked",access=role)
    return team(context)
