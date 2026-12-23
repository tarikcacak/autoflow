from fastapi import APIRouter

from app.routes.deps import Conn, CurrentStamp
from app.schemas import CancelIn, DropIn, MoveIn
from app.services import pipeline

router = APIRouter(tags=["pipeline"])


@router.post("/cars/{car_id}/move")
def move(car_id: int, body: MoveIn, conn: Conn, stamp: CurrentStamp):
    return pipeline.move_car(conn, car_id, body.to_stage, body.note, stamp, body.deposit_outcome)


@router.post("/cars/{car_id}/cancel-sale")
def cancel_sale(car_id: int, body: CancelIn, conn: Conn, stamp: CurrentStamp):
    return pipeline.cancel_sale(conn, car_id, body.deposit_outcome, body.note, stamp)


@router.post("/cars/{car_id}/drop")
def drop(car_id: int, body: DropIn, conn: Conn, stamp: CurrentStamp):
    return pipeline.drop_car(conn, car_id, body.reason, stamp)


@router.post("/cars/{car_id}/restore")
def restore(car_id: int, conn: Conn, stamp: CurrentStamp):
    return pipeline.restore_car(conn, car_id, stamp)


@router.get("/cars/{car_id}/timeline")
def timeline(car_id: int, conn: Conn):
    return pipeline.timeline(conn, car_id)
