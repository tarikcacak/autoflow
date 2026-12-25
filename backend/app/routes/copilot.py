from fastapi import APIRouter

from app.routes.deps import Model, Records
from app.schemas import CopilotIn
from app.services import copilot

router = APIRouter(tags=["copilot"])


@router.post("/copilot")
async def ask(body: CopilotIn, model: Model, records: Records):
    return {"answer": await copilot.answer(model, records, body.data()["messages"])}
