from sqlalchemy import ColumnElement, Text, or_
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.sql.functions import FunctionElement

from app import db

ANY_LANGUAGE_COLLATION = "und-x-icu"

CAR_TEXTS = (db.cars.c.vin, db.cars.c.make + " " + db.cars.c.model)
SHIPMENT_TEXTS = (
    db.shipments.c.reference,
    db.shipments.c.carrier,
    db.shipments.c.tracking_number,
)
CUSTOMER_TEXTS = (db.customers.c.name, db.customers.c.phone, db.customers.c.email)
SUPPLIER_TEXTS = (db.suppliers.c.name, db.suppliers.c.phone, db.suppliers.c.email)
LEAD_TEXTS = (db.customers.c.name, db.leads.c.notes)


class _Lowercase(FunctionElement[str]):
    inherit_cache = True
    type = Text()


@compiles(_Lowercase)
def _lowercase(element: _Lowercase, compiler, **options) -> str:
    return f"lower({compiler.process(element.clauses, **options)})"


@compiles(_Lowercase, db.POSTGRES)
def _lowercase_whatever_the_locale(element: _Lowercase, compiler, **options) -> str:
    text = compiler.process(element.clauses, **options)
    return f'lower(({text}) COLLATE "{ANY_LANGUAGE_COLLATION}")'


def _typed(text: str) -> str:
    return text.strip().lower()


def contains(text: str, *searched: ColumnElement[str]) -> ColumnElement[bool]:
    typed = _typed(text)
    return or_(*[_Lowercase(column).contains(typed, autoescape=True) for column in searched])


def equals(text: str, searched: ColumnElement[str]) -> ColumnElement[bool]:
    return _Lowercase(searched) == _typed(text)
