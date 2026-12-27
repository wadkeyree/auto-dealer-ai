from datetime import date, datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.modules.profit import Cents, Evaluation, Vin


class Intake(BaseModel):
    model_config = ConfigDict(extra="forbid")
    vin: Vin
    description: str = Field(min_length=1, max_length=120, pattern=r"\S")
    title: Literal["clean", "salvage"]
    acquired: date
    purchase: Cents
    resale: Cents
    repairs: Cents = 0
    other: Cents = 0

    @field_validator("vin")
    @classmethod
    def check_vin(cls, value):
        return Evaluation.valid_vin(value)

    @field_validator("acquired")
    @classmethod
    def check_date(cls, value):
        if value > datetime.now(timezone.utc).date():
            raise ValueError("Acquisition cannot be in the future")
        return value

    def evaluation(self):
        return Evaluation(**self.model_dump(exclude={"acquired"}), auction_fees=0,
                          transport=0, selling=0, target_profit=0)


# Reserved synthetic identifiers, never sent to a provider during intake.
SAMPLES = [
    ("DEMA0000000000001", "2021 Toyota Camry SE", "clean", 14200, 18900, 600, 2),
    ("DEMA0000000000002", "2020 Honda CR-V EX", "salvage", 7800, 14500, 3200, 8),
    ("DEMA0000000000003", "2019 Ford F-150 XLT", "clean", 17400, 21800, 950, 13),
    ("DEMA0000000000004", "2022 Mazda CX-5 Touring", "clean", 16100, 20900, 850, 19),
]
