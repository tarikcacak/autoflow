from fastapi import APIRouter

from app.routes.deps import Conn, CurrentStamp
from app.schemas import DeliverIn, ReserveIn, SaleUpdate, SellIn
from app.services import sales

router = APIRouter(tags=["sales"])


@router.get("/cars/{car_id}/sales")
def list_sales(car_id: int, conn: Conn):
    return sales.list_sales(conn, car_id)


@router.post("/cars/{car_id}/reserve")
def reserve(car_id: int, body: ReserveIn, conn: Conn, stamp: CurrentStamp):
    return sales.reserve(conn, car_id, body.data(), stamp)


@router.post("/cars/{car_id}/sell")
def sell(car_id: int, body: SellIn, conn: Conn, stamp: CurrentStamp):
    return sales.sell(conn, car_id, body.data(), stamp)


@router.post("/cars/{car_id}/deliver")
def deliver(car_id: int, body: DeliverIn, conn: Conn, stamp: CurrentStamp):
    return sales.deliver(conn, car_id, body.data(), stamp)


@router.patch("/sales/{sale_id}")
def update_sale(sale_id: int, body: SaleUpdate, conn: Conn, stamp: CurrentStamp):
    return sales.update_sale(conn, sale_id, body.data(), stamp)
