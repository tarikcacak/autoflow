from fastapi import APIRouter

from app.routes.deps import Conn, CurrentStamp, Now, Order, PageNo, PageSize
from app.schemas import CustomerIn, WholeNumber
from app.services import people

router = APIRouter(tags=["customers"])


@router.get("/customers")
def list_(
    conn: Conn,
    q: str | None = None,
    sort: str | None = None,
    order: Order = "asc",
    page: PageNo = 1,
    page_size: PageSize = 25,
):
    return people.list_customers(conn, q, sort, order, page, page_size)


@router.post("/customers", status_code=201)
def create(body: CustomerIn, conn: Conn, stamp: CurrentStamp):
    return people.create_customer(conn, body.data(), stamp)


@router.get("/customers/{customer_id}")
def get(customer_id: WholeNumber, conn: Conn, now: Now):
    return people.get_customer(conn, customer_id, now)


@router.patch("/customers/{customer_id}")
def update(customer_id: WholeNumber, body: CustomerIn, conn: Conn, stamp: CurrentStamp):
    return people.update_customer(conn, customer_id, body.data(), stamp)


@router.delete("/customers/{customer_id}", status_code=204)
def delete(customer_id: WholeNumber, conn: Conn):
    people.delete_customer(conn, customer_id)
