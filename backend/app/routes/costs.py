from fastapi import APIRouter

from app.routes.deps import Conn, CurrentStamp
from app.schemas import CostIn, CostUpdate, WholeNumber
from app.services import costs

router = APIRouter(tags=["costs"])


@router.get("/cars/{car_id}/costs")
def list_costs(car_id: WholeNumber, conn: Conn):
    return costs.list_costs(conn, car_id)


@router.post("/cars/{car_id}/costs", status_code=201)
def add_cost(car_id: WholeNumber, body: CostIn, conn: Conn, stamp: CurrentStamp):
    return costs.add_cost(conn, car_id, body.data(), stamp)


@router.patch("/costs/{cost_id}")
def update_cost(cost_id: WholeNumber, body: CostUpdate, conn: Conn, stamp: CurrentStamp):
    return costs.update_cost(conn, cost_id, body.data(), stamp)


@router.delete("/costs/{cost_id}", status_code=204)
def delete_cost(cost_id: WholeNumber, conn: Conn):
    costs.delete_cost(conn, cost_id)


@router.get("/cars/{car_id}/financials")
def financials(car_id: WholeNumber, conn: Conn):
    return costs.financials(conn, car_id)
