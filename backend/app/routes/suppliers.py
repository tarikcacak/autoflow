from fastapi import APIRouter

from app.routes.deps import Conn, CurrentStamp, Order, PageNo, PageSize
from app.schemas import SupplierIn, WholeNumber
from app.services import people

router = APIRouter(tags=["suppliers"])


@router.get("/suppliers")
def list_(
    conn: Conn,
    q: str | None = None,
    sort: str | None = None,
    order: Order = "asc",
    page: PageNo = 1,
    page_size: PageSize = 25,
):
    return people.list_suppliers(conn, q, sort, order, page, page_size)


@router.post("/suppliers", status_code=201)
def create(body: SupplierIn, conn: Conn, stamp: CurrentStamp):
    return people.create_supplier(conn, body.data(), stamp)


@router.get("/suppliers/{supplier_id}")
def get(supplier_id: WholeNumber, conn: Conn):
    return people.get_supplier(conn, supplier_id)


@router.patch("/suppliers/{supplier_id}")
def update(supplier_id: WholeNumber, body: SupplierIn, conn: Conn, stamp: CurrentStamp):
    return people.update_supplier(conn, supplier_id, body.data(), stamp)


@router.delete("/suppliers/{supplier_id}", status_code=204)
def delete(supplier_id: WholeNumber, conn: Conn):
    people.delete_supplier(conn, supplier_id)
