import csv
import io
import re
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field, ValidationError

from app import crm
from app.modules.profit import Evaluation
from app.workflows import scenarios

router = APIRouter(prefix="/api/v1/dealerships/{dealer_id}/opportunities")
MONEY = ("purchase","auction_fees","transport","repairs","other","selling","resale","target_profit","reserve")
HEADER = ["vin","description","title",*MONEY]


class Upload(crm.Form):
    content: str = Field(min_length=1,max_length=250000)


def dollars(value):
    if not re.fullmatch(r"[0-9]{1,10}(?:\.[0-9]{1,2})?",value):
        raise ValueError()
    return int(Decimal(value)*100)


@router.post("")
def rank(data: Upload, context=Depends(crm.member)):
    reader=csv.reader(io.StringIO(data.content.lstrip("\ufeff"),newline=""),strict=True)
    result=[]
    seen=set()
    try:
        if next(reader,None)!=HEADER:
            raise HTTPException(422,"Use the exact header from the CSV template.")
        for row in reader:
            if not row:
                continue
            values=dict(zip(HEADER,(v.strip() for v in row),strict=True))
            if len(result)>=250 or not values["description"] or "\0" in values["description"]:
                raise ValueError()
            for name in MONEY:
                values[name]=dollars(values[name])
            item=Evaluation(**values)
            if item.vin in seen:
                raise ValueError()
            seen.add(item.vin)
            cases=scenarios(item)
            expected=cases["expected"]
            downside=cases["conservative"]["profit"]
            result.append(dict(inputs=item.model_dump(),expected=expected["profit"],
                               conservative=downside,ceiling=expected["risk_bid"],
                               buffered=downside-item.reserve))
    except (ValueError,ValidationError,csv.Error):
        raise HTTPException(422,f"Check row {reader.line_num}. Use unique VINs, clean or salvage titles, explicit USD amounts and at most 250 vehicles.")
    if not result:
        raise HTTPException(422,"No vehicles found.")
    return sorted(result,key=lambda r:(-r["buffered"],-r["expected"],r["inputs"]["vin"]))
