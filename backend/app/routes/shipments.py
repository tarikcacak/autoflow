from fastapi import APIRouter

from app.routes.deps import Conn, CurrentStamp, Order, PageNo, PageSize
from app.schemas import ShipmentIn, ShipmentMoveIn, WholeNumber
from app.services import shipments

router = APIRouter(tags=["shipments"])


@router.get("/shipments")
def list_(
    conn: Conn,
    q: str | None = None,
    stage: str | None = None,
    sort: str | None = None,
    order: Order = "desc",
    page: PageNo = 1,
    page_size: PageSize = 25,
):
    return shipments.list_shipments(conn, q, stage, sort, order, page, page_size)


@router.post("/shipments", status_code=201)
def create(body: ShipmentIn, conn: Conn, stamp: CurrentStamp):
    return shipments.create_shipment(conn, body.data(), stamp)


@router.get("/shipments/{shipment_id}")
def get(shipment_id: WholeNumber, conn: Conn):
    return shipments.get_shipment(conn, shipment_id)


@router.get("/shipments/{shipment_id}/candidates")
def candidates(shipment_id: WholeNumber, conn: Conn):
    return shipments.candidate_cars(conn, shipment_id)


@router.patch("/shipments/{shipment_id}")
def update(shipment_id: WholeNumber, body: ShipmentIn, conn: Conn, stamp: CurrentStamp):
    return shipments.update_shipment(conn, shipment_id, body.data(), stamp)


@router.delete("/shipments/{shipment_id}", status_code=204)
def delete(shipment_id: WholeNumber, conn: Conn):
    shipments.delete_shipment(conn, shipment_id)


@router.post("/shipments/{shipment_id}/cars/{car_id}")
def add_car(shipment_id: WholeNumber, car_id: WholeNumber, conn: Conn, stamp: CurrentStamp):
    return shipments.add_car(conn, shipment_id, car_id, stamp)


@router.delete("/shipments/{shipment_id}/cars/{car_id}")
def remove_car(shipment_id: WholeNumber, car_id: WholeNumber, conn: Conn, stamp: CurrentStamp):
    return shipments.remove_car(conn, shipment_id, car_id, stamp)


@router.post("/shipments/{shipment_id}/move")
def move(shipment_id: WholeNumber, body: ShipmentMoveIn, conn: Conn, stamp: CurrentStamp):
    return shipments.move_shipment(conn, shipment_id, body.to_stage, body.note, stamp)
