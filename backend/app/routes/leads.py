from fastapi import APIRouter

from app.routes.deps import Conn, CurrentStamp, Now, Order, PageNo, PageSize
from app.schemas import LeadIn, WholeNumber
from app.services import people

router = APIRouter(tags=["leads"])


@router.get("/leads")
def list_(
    conn: Conn,
    now: Now,
    status: str | None = None,
    overdue: bool | None = None,
    due: bool | None = None,
    customer_id: WholeNumber | None = None,
    car_id: WholeNumber | None = None,
    q: str | None = None,
    sort: str | None = None,
    order: Order = "asc",
    page: PageNo = 1,
    page_size: PageSize = 25,
):
    return people.list_leads(
        conn, now, status, overdue, due, customer_id, car_id, q, sort, order, page, page_size
    )


@router.post("/leads", status_code=201)
def create(body: LeadIn, conn: Conn, stamp: CurrentStamp):
    return people.create_lead(conn, body.data(), stamp)


@router.get("/leads/{lead_id}")
def get(lead_id: WholeNumber, conn: Conn, now: Now):
    return people.get_lead(conn, lead_id, now)


@router.patch("/leads/{lead_id}")
def update(lead_id: WholeNumber, body: LeadIn, conn: Conn, stamp: CurrentStamp):
    return people.update_lead(conn, lead_id, body.data(), stamp)


@router.delete("/leads/{lead_id}", status_code=204)
def delete(lead_id: WholeNumber, conn: Conn):
    people.delete_lead(conn, lead_id)
