"""Request bodies. PATCH bodies are read with exclude_unset, so only the fields sent are changed."""

from datetime import date
from typing import Annotated, Literal, Self

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

Currency = Literal["EUR", "BAM", "USD"]

MAX_WHOLE_NUMBER = 2_147_483_647
CHOICE_LENGTH = 50
SHORT_TEXT_LENGTH = 50
MEDIUM_TEXT_LENGTH = 100
LONG_TEXT_LENGTH = 200
NOTES_LENGTH = 10_000
VIN_INPUT_LENGTH = 40
RATE_LENGTH = 20
WITHOUT_EXPONENT = "^[^eE]*$"
MAX_COPILOT_MESSAGES = 20
QUESTION_LENGTH = 2_000
ANSWER_LENGTH = 100_000
QUESTION_ROLE = "user"
AUTHOR_FIELDS = ("created_by", "updated_by")

WholeNumber = Annotated[int, Field(ge=-MAX_WHOLE_NUMBER, le=MAX_WHOLE_NUMBER)]
Choice = Annotated[str, Field(max_length=CHOICE_LENGTH)]
ShortText = Annotated[str, Field(max_length=SHORT_TEXT_LENGTH)]
MediumText = Annotated[str, Field(max_length=MEDIUM_TEXT_LENGTH)]
LongText = Annotated[str, Field(max_length=LONG_TEXT_LENGTH)]
NotesText = Annotated[str, Field(max_length=NOTES_LENGTH)]
VinText = Annotated[str, Field(max_length=VIN_INPUT_LENGTH)]
RateText = Annotated[str, Field(max_length=RATE_LENGTH, pattern=WITHOUT_EXPONENT)]


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @model_validator(mode="before")
    @classmethod
    def ignore_authors(cls, sent: object) -> object:
        if not isinstance(sent, dict):
            return sent
        return {name: value for name, value in sent.items() if name not in AUTHOR_FIELDS}

    def data(self) -> dict:
        out = self.model_dump(exclude_unset=True)
        return out


class MoneyIn(BaseModel):
    cents: WholeNumber
    currency: Currency
    rate: RateText | None = None


class CarCreate(Body):
    make: MediumText
    model: MediumText
    year: WholeNumber | None = None
    supplier_id: WholeNumber | None = None
    vin: VinText | None = None
    purchase_cost: MoneyIn | None = None
    mileage_km: WholeNumber | None = None
    fuel: Choice | None = None
    color: ShortText | None = None
    location: LongText | None = None
    asking_price: MoneyIn | None = None
    notes: NotesText | None = None


class CarUpdate(Body):
    vin: VinText | None = None
    make: MediumText | None = None
    model: MediumText | None = None
    year: WholeNumber | None = None
    mileage_km: WholeNumber | None = None
    fuel: Choice | None = None
    color: ShortText | None = None
    location: LongText | None = None
    supplier_id: WholeNumber | None = None
    asking_price: MoneyIn | None = None
    notes: NotesText | None = None


class MoveIn(Body):
    to_stage: Choice
    note: NotesText | None = None
    deposit_outcome: Literal["kept", "refunded"] | None = None


class CancelIn(Body):
    deposit_outcome: Literal["kept", "refunded"] | None = None
    note: NotesText | None = None


class DropIn(Body):
    reason: NotesText | None = None


class CostIn(Body):
    category: Choice
    description: NotesText | None = None
    amount: MoneyIn | None = None
    vat_reclaimable: bool | None = None
    incurred_on: date | None = None


class CostUpdate(Body):
    category: Choice | None = None
    description: NotesText | None = None
    amount: MoneyIn | None = None
    vat_reclaimable: bool | None = None
    incurred_on: date | None = None


class ReserveIn(Body):
    customer_id: WholeNumber | None = None
    deposit: MoneyIn | None = None
    reserved_on: date | None = None
    notes: NotesText | None = None
    note: NotesText | None = None


class SellIn(Body):
    sale_price: MoneyIn | None = None
    sale_vat_cents: WholeNumber | None = None
    sold_on: date | None = None
    customer_id: WholeNumber | None = None
    notes: NotesText | None = None
    note: NotesText | None = None


class DeliverIn(Body):
    delivered_on: date | None = None
    note: NotesText | None = None


class SaleUpdate(Body):
    customer_id: WholeNumber | None = None
    deposit: MoneyIn | None = None
    reserved_on: date | None = None
    sale_price: MoneyIn | None = None
    sale_vat_cents: WholeNumber | None = None
    sold_on: date | None = None
    delivered_on: date | None = None
    notes: NotesText | None = None


class SupplierIn(Body):
    name: LongText | None = None
    kind: Choice | None = None
    country: MediumText | None = None
    contact_name: LongText | None = None
    phone: ShortText | None = None
    email: LongText | None = None
    notes: NotesText | None = None


class CustomerIn(Body):
    name: LongText | None = None
    phone: ShortText | None = None
    email: LongText | None = None
    city: MediumText | None = None
    notes: NotesText | None = None


class LeadIn(Body):
    customer_id: WholeNumber | None = None
    car_id: WholeNumber | None = None
    status: Choice | None = None
    follow_up_on: date | None = None
    notes: NotesText | None = None


class ShipmentIn(Body):
    reference: ShortText | None = None
    mode: Choice | None = None
    carrier: LongText | None = None
    tracking_number: MediumText | None = None
    origin: LongText | None = None
    destination: LongText | None = None
    departed_on: date | None = None
    expected_arrival_on: date | None = None
    arrived_on: date | None = None
    stage: Choice | None = None
    notes: NotesText | None = None


class ShipmentMoveIn(Body):
    to_stage: Choice
    note: NotesText | None = None


class SettingsIn(Body):
    stage_limits: dict[str, int | None] | None = None


class CopilotMessage(Body):
    role: Literal["user", "assistant"]
    content: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=ANSWER_LENGTH)
    ]

    @model_validator(mode="after")
    def keeps_a_question_short(self) -> Self:
        if self.role == QUESTION_ROLE and len(self.content) > QUESTION_LENGTH:
            raise ValueError(f"A question can have up to {QUESTION_LENGTH} characters.")
        return self


class CopilotIn(Body):
    messages: Annotated[list[CopilotMessage], Field(min_length=1, max_length=MAX_COPILOT_MESSAGES)]

    @field_validator("messages")
    @classmethod
    def ends_with_a_question(cls, messages: list[CopilotMessage]) -> list[CopilotMessage]:
        if messages[-1].role != QUESTION_ROLE:
            raise ValueError("The last message must be a question.")
        return messages
