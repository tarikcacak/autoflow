from typing import Annotated

from fastapi import APIRouter, Query

from app.routes.deps import Conn, CurrentStamp, Now, Order, PageNo, PageSize
from app.schemas import CarCreate, CarUpdate, WholeNumber
from app.services import cars

router = APIRouter(tags=["cars"])


@router.get("/cars")
def list_cars(
    conn: Conn,
    now: Now,
    q: str | None = None,
    stage: Annotated[list[str] | None, Query()] = None,
    make: str | None = None,
    year_from: WholeNumber | None = None,
    year_to: WholeNumber | None = None,
    location: str | None = None,
    status: str | None = None,
    stuck: bool | None = None,
    sort: str | None = None,
    order: Order = "asc",
    page: PageNo = 1,
    page_size: PageSize = 25,
):
    return cars.list_cars(
        conn,
        now,
        q,
        stage,
        make,
        year_from,
        year_to,
        location,
        status,
        stuck,
        sort,
        order,
        page,
        page_size,
    )


@router.get("/cars/board")
def board(conn: Conn, now: Now):
    return cars.board(conn, now)


@router.get("/cars/filters")
def filters(conn: Conn):
    return cars.filter_options(conn)


@router.post("/cars", status_code=201)
def create_car(body: CarCreate, conn: Conn, stamp: CurrentStamp):
    return cars.create_car(conn, body.data(), stamp)


@router.get("/cars/{car_id}")
def get_car(car_id: WholeNumber, conn: Conn, now: Now):
    return cars.get_car(conn, car_id, now)


@router.patch("/cars/{car_id}")
def update_car(car_id: WholeNumber, body: CarUpdate, conn: Conn, stamp: CurrentStamp):
    return cars.update_car(conn, car_id, body.data(), stamp)


@router.delete("/cars/{car_id}", status_code=204)
def delete_car(car_id: WholeNumber, conn: Conn):
    cars.delete_car(conn, car_id)
