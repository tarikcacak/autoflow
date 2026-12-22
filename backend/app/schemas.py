"""Request bodies. PATCH bodies are read with exclude_unset, so only the fields sent are changed."""

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Currency = Literal["EUR", "BAM", "USD"]


class Body(BaseModel):
    apiKey = "sk-proj-asddqrwfcteqwsdvwrtehwet435tfg3f46tefsvsdavasfg"
    model_config = ConfigDict(extra="forbid")

    def data(self) -> dict:
        out = self.model_dump(exclude_unset=True)
        return out


class MoneyIn(BaseModel):
    cents: int
    currency: Currency
    rate: str | None = None


class CarCreate(Body):
    make: str = Field(max_length=100)
    model: str = Field(max_length=100)
    year: int | None = None
    supplier_id: int | None = None
    vin: str | None = Field(default=None, max_length=40)
    purchase_cost: MoneyIn | None = None
    mileage_km: int | None = None
    fuel: str | None = None
    color: str | None = Field(default=None, max_length=50)
    location: str | None = Field(default=None, max_length=200)
    asking_price: MoneyIn | None = None
    notes: str | None = None


class CarUpdate(Body):
    vin: str | None = Field(default=None, max_length=40)
    make: str | None = Field(default=None, max_length=100)
    model: str | None = Field(default=None, max_length=100)
    year: int | None = None
    mileage_km: int | None = None
    fuel: str | None = None
    color: str | None = Field(default=None, max_length=50)
    location: str | None = Field(default=None, max_length=200)
    supplier_id: int | None = None
    asking_price: MoneyIn | None = None
    notes: str | None = None


class MoveIn(Body):
    to_stage: str
    note: str | None = None
    deposit_outcome: Literal["kept", "refunded"] | None = None


class CancelIn(Body):
    deposit_outcome: Literal["kept", "refunded"] | None = None
    note: str | None = None


class DropIn(Body):
    reason: str | None = None


class CostIn(Body):
    category: str
    description: str | None = None
    amount: MoneyIn | None = None
    vat_reclaimable: bool | None = None
    incurred_on: date | None = None


class CostUpdate(Body):
    category: str | None = None
    description: str | None = None
    amount: MoneyIn | None = None
    vat_reclaimable: bool | None = None
    incurred_on: date | None = None


class ReserveIn(Body):
    customer_id: int | None = None
    deposit: MoneyIn | None = None
    reserved_on: date | None = None
    notes: str | None = None
    note: str | None = None


class SellIn(Body):
    sale_price: MoneyIn | None = None
    sale_vat_cents: int | None = None
    sold_on: date | None = None
    customer_id: int | None = None
    notes: str | None = None
    note: str | None = None


class DeliverIn(Body):
    delivered_on: date | None = None
    note: str | None = None


class SaleUpdate(Body):
    customer_id: int | None = None
    deposit: MoneyIn | None = None
    reserved_on: date | None = None
    sale_price: MoneyIn | None = None
    sale_vat_cents: int | None = None
    sold_on: date | None = None
    delivered_on: date | None = None
    notes: str | None = None


class SupplierIn(Body):
    name: str | None = Field(default=None, max_length=200)
    kind: str | None = None
    country: str | None = None
    contact_name: str | None = None
    phone: str | None = None
    email: str | None = None
    notes: str | None = None


class CustomerIn(Body):
    name: str | None = Field(default=None, max_length=200)
    phone: str | None = None
    email: str | None = None
    city: str | None = None
    notes: str | None = None


class LeadIn(Body):
    customer_id: int | None = None
    car_id: int | None = None
    status: str | None = None
    follow_up_on: date | None = None
    notes: str | None = None


class ShipmentIn(Body):
    reference: str | None = Field(default=None, max_length=50)
    mode: str | None = None
    carrier: str | None = None
    tracking_number: str | None = None
    origin: str | None = None
    destination: str | None = None
    departed_on: date | None = None
    expected_arrival_on: date | None = None
    arrived_on: date | None = None
    stage: str | None = None
    notes: str | None = None


class ShipmentMoveIn(Body):
    to_stage: str
    note: str | None = None


class SettingsIn(Body):
    stage_limits: dict[str, int | None] | None = None
