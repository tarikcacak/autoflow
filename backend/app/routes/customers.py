from fastapi import APIRouter

from app.routes.deps import Conn, Now, Order, PageNo, PageSize
from app.schemas import CustomerIn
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
def create(body: CustomerIn, conn: Conn, now: Now):
    return people.create_customer(conn, body.data(), now)


@router.get("/customers/{customer_id}")
def get(customer_id: int, conn: Conn, now: Now):
    return people.get_customer(conn, customer_id, now)


@router.patch("/customers/{customer_id}")
def update(customer_id: int, body: CustomerIn, conn: Conn, now: Now):
    return people.update_customer(conn, customer_id, body.data(), now)


@router.delete("/customers/{customer_id}", status_code=204)
def delete(customer_id: int, conn: Conn):
    people.delete_customer(conn, customer_id)
