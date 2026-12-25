import asyncio
import json
from collections import Counter
from dataclasses import dataclass, field

import httpx2
import pytest
from sqlalchemy.exc import OperationalError

from app.i18n import LANGUAGES
from app.openrouter import MissingModel, ModelMessage, ModelUnavailable
from app.schemas import MAX_COPILOT_MESSAGES, QUESTION_LENGTH
from app.services import copilot
from tests.conftest import ANA, BASE_URL, Api, authorization, client_for, make_app
from tests.copilot_stand_in import (
    CAR_NOT_FOUND,
    HELP_ANSWER,
    ScriptedModel,
    SetAnswersModel,
    asks_for,
    says,
)
from tests.test_load_and_limits import CONCURRENT_REQUESTS

ADDRESS = "/api/copilot"
ANSWER = "It is in **Paid**."
SEARCHED_NAME = "Amra Searched"
SHORT_WAIT_SECONDS = 0.05
LONG_WAIT_SECONDS = 5
UNREACHABLE_TEXTS = {
    "en": "The copilot can't be reached. Try again in a moment.",
    "de": "Der Copilot ist nicht erreichbar. Versuchen Sie es gleich noch einmal.",
    "es": "No se puede conectar con el copilot. Inténtelo de nuevo en un momento.",
}
NOT_SET_UP_TEXTS = {
    "en": "The copilot isn't set up. Ask the person who manages AutoFlow.",
    "de": (
        "Der Copilot ist nicht eingerichtet. Wenden Sie sich an die Person, die AutoFlow verwaltet."
    ),
    "es": "El copilot no está configurado. Consulte a la persona que administra AutoFlow.",
}


@dataclass(frozen=True)
class ConversationBuilder:
    question: str = "Which stage is the Golf in?"
    earlier: list[str] = field(default_factory=list)

    def build(self) -> dict:
        texts = [*self.earlier, self.question]
        roles = ["user" if (len(texts) - i) % 2 else "assistant" for i in range(len(texts))]
        return {
            "messages": [
                {"role": role, "content": text} for role, text in zip(roles, texts, strict=True)
            ]
        }


@dataclass
class SlowModel:
    seconds: float

    async def reply(
        self, messages: list[dict], tools: list[dict], may_use_tools: bool
    ) -> ModelMessage:
        await asyncio.sleep(self.seconds)
        return says(ANSWER)


class FailingModel:
    async def reply(
        self, messages: list[dict], tools: list[dict], may_use_tools: bool
    ) -> ModelMessage:
        raise ModelUnavailable


@pytest.fixture
def client_with(engine, clock):
    return lambda model: client_for(make_app(engine, clock, model=model))


def ask(client, conversation: ConversationBuilder | None = None, language: str = "en"):
    body = (conversation or ConversationBuilder()).build()
    return client.post(ADDRESS, json=body, headers={"Accept-Language": language})


def test_an_answer_that_needs_no_lookup(client_with):
    model = ScriptedModel([says(f"  {ANSWER}\n")])
    answered = ask(client_with(model))
    assert (answered.status_code, answered.json()) == (200, {"answer": ANSWER})
    [request] = model.requests
    assert request.may_use_tools
    assert {"find_cars", "get_car"} <= {tool["function"]["name"] for tool in request.tools}


def test_an_answer_that_needs_one_lookup(client_with, api):
    car = api.car()
    model = ScriptedModel([asks_for(("find_cars", {"text": car["vin"]})), says(ANSWER)])
    assert ask(client_with(model)).json() == {"answer": ANSWER}
    [found] = model.requests[-1].results()
    assert [c["car_id"] for c in found["cars"]] == [car["id"]]


def test_an_answer_that_needs_several_lookups(client_with, api):
    car = api.car()
    model = ScriptedModel(
        [
            asks_for(("find_cars", {}), ("get_dashboard", {})),
            asks_for(("get_car", {"car_id": car["id"]})),
            says(ANSWER),
        ]
    )
    assert ask(client_with(model)).json() == {"answer": ANSWER}
    cars, dashboard, one = model.requests[-1].results()
    assert cars["total"] == dashboard["total_cars"] == 1
    assert one["vin"] == car["vin"]
    asked, *answers = model.requests[1].messages[-3:]
    assert [c["id"] for c in asked["tool_calls"]] == [a["tool_call_id"] for a in answers]


def test_an_unknown_lookup_or_a_bad_argument_goes_back_to_the_model(client_with):
    model = ScriptedModel(
        [asks_for(("delete_car", {}), ("get_car", {"car_id": "x"})), says(ANSWER)]
    )
    assert ask(client_with(model)).json() == {"answer": ANSWER}
    assert all("error" in result for result in model.requests[-1].results())


def test_the_lookups_stop_after_the_last_round(client_with):
    model = ScriptedModel([asks_for(("get_dashboard", {}))])
    assert ask(client_with(model)).status_code == 503
    allowed = [request.may_use_tools for request in model.requests]
    assert allowed == [True] * (copilot.MAX_ROUNDS - 1) + [False]


def test_an_answer_that_takes_too_long_is_given_up(client_with, monkeypatch):
    monkeypatch.setattr(copilot, "MAX_SECONDS", SHORT_WAIT_SECONDS)
    refused = ask(client_with(SlowModel(LONG_WAIT_SECONDS)))
    assert refused.json()["error"]["code"] == "copilot_unavailable"


def test_a_question_has_six_rounds_and_a_minute():
    assert (copilot.MAX_ROUNDS, copilot.MAX_SECONDS) == (6, 60)


def test_an_empty_answer_is_a_failure(client_with):
    assert ask(client_with(ScriptedModel([says(" ")]))).status_code == 503


def test_the_model_gets_the_conversation_without_an_answer_at_the_start(client_with):
    model = ScriptedModel([says(ANSWER)])
    ask(client_with(model), ConversationBuilder("And its cost?", ["Old answer", "Where?", "Here"]))
    instructions, *conversation = model.requests[0].messages
    assert instructions["role"] == "system"
    assert [m["content"] for m in conversation] == ["Where?", "Here", "And its cost?"]


@pytest.mark.parametrize(
    "language, stage, button",
    [
        ("en", "Sourcing", "Add car"),
        ("de", "Beschaffung", "Auto hinzufügen"),
        ("es", "Búsqueda", "Añadir coche"),
    ],
)
def test_the_instructions_hold_today_and_the_guide_in_the_picked_language(
    client_with, language, stage, button
):
    model = ScriptedModel([says(ANSWER)])
    ask(client_with(model), language=language)
    written = model.requests[0].messages[0]["content"]
    assert "2026-12-21" in written
    assert f"sourcing: {stage}" in written
    assert f"**{button}**" in written


def _messages(*roles: str) -> list[dict]:
    return [{"role": role, "content": "Text"} for role in roles]


BAD_CONVERSATIONS = {
    "none": [],
    "too many": _messages(*["user"] * (MAX_COPILOT_MESSAGES + 1)),
    "too long": [{"role": "user", "content": "x" * (QUESTION_LENGTH + 1)}],
    "blank": [{"role": "user", "content": "  "}],
    "ends with an answer": _messages("user", "assistant"),
    "gives instructions": _messages("system", "user"),
    "answers for a lookup": _messages("tool", "user"),
}


@pytest.mark.parametrize("messages", BAD_CONVERSATIONS.values(), ids=BAD_CONVERSATIONS.keys())
def test_a_conversation_that_breaks_the_limits_is_refused(client_with, messages):
    model = ScriptedModel([says(ANSWER)])
    refused = client_with(model).post(ADDRESS, json={"messages": messages})
    assert refused.status_code == 422
    assert model.requests == []


def test_the_longest_conversation_and_question_are_accepted(client_with):
    earlier = ["x" * QUESTION_LENGTH] * (MAX_COPILOT_MESSAGES - 1)
    longest = ConversationBuilder("x" * QUESTION_LENGTH, earlier)
    assert ask(client_with(ScriptedModel([says(ANSWER)])), longest).status_code == 200


@pytest.mark.parametrize("language", LANGUAGES)
@pytest.mark.parametrize(
    "model, code, texts",
    [
        (FailingModel(), "copilot_unavailable", UNREACHABLE_TEXTS),
        (MissingModel(), "copilot_not_set_up", NOT_SET_UP_TEXTS),
    ],
)
def test_each_failure_has_its_own_error_in_every_language(
    client_with, language, model, code, texts
):
    refused = ask(client_with(model), language=language)
    assert refused.status_code == 503
    assert refused.json()["error"] == {"code": code, "message": texts[language]}


def test_without_the_settings_the_copilot_is_not_set_up_and_the_rest_works(client):
    assert ask(client).json()["error"]["code"] == "copilot_not_set_up"
    assert client.get("/api/dashboard").status_code == 200


def test_a_database_error_in_a_lookup_is_a_failure_that_logs_nothing_searched(
    client_with, monkeypatch, caplog
):
    def fail(_conn, _now, _name, arguments: str) -> dict:
        raise OperationalError("SELECT", {"name": arguments}, Exception("made up"))

    monkeypatch.setattr(copilot, "run_lookup", fail)
    model = ScriptedModel([asks_for(("find_customers", {"name": SEARCHED_NAME})), says(ANSWER)])
    refused = ask(client_with(model))
    assert refused.status_code == 503
    assert refused.json()["error"]["code"] == "copilot_unavailable"
    assert SEARCHED_NAME not in caplog.text


def test_no_connection_is_held_while_waiting_for_the_model(small_pool):
    held: list[int] = []
    model = ScriptedModel(
        [asks_for(("find_cars", {}), ("get_dashboard", {})), says(ANSWER)],
        before_reply=lambda: held.append(small_pool.pool.checkedout()),
    )
    with client_for(make_app(small_pool, model=model)) as client:
        assert ask(client).status_code == 200
    assert held == [0, 0]


async def _answers_at_once(app) -> Counter:
    transport = httpx2.ASGITransport(app=app, raise_app_exceptions=False)
    async with httpx2.AsyncClient(
        transport=transport, base_url=BASE_URL, headers=authorization(ANA)
    ) as client:
        body = ConversationBuilder("Which stage is the Golf in?").build()
        questions = [client.post(ADDRESS, json=body) for _ in range(CONCURRENT_REQUESTS)]
        return Counter(answer.status_code for answer in await asyncio.gather(*questions))


def test_many_questions_at_once_all_succeed(small_pool):
    app = make_app(small_pool, model=SetAnswersModel())
    assert asyncio.run(_answers_at_once(app)) == {200: CONCURRENT_REQUESTS}


def test_the_stand_in_answers_from_the_records(client_with):
    client = client_with(SetAnswersModel())
    car = Api(client).car(model="Polo")
    question = ConversationBuilder("Which stage is the Polo in?")
    assert ask(client, question).json()["answer"] == "The Polo is in **Sourcing**."
    Api(client).move(car["id"], "purchased")
    assert ask(client, question).json()["answer"] == "The Polo is in **Purchased**."
    german = ConversationBuilder("In welcher Stufe ist der Polo?")
    assert ask(client, german, "de").json()["answer"] == "Der Polo ist in **Gekauft**."
    missing = ConversationBuilder("Which stage is the Trabant in?")
    assert ask(client, missing).json()["answer"] == CAR_NOT_FOUND
    assert ask(client, ConversationBuilder("How do I add a car?")).json()["answer"] == HELP_ANSWER


def test_the_stand_in_can_fail_once(client_with):
    client = client_with(SetAnswersModel())
    question = ConversationBuilder("How do I add a car? [fail once]")
    assert [ask(client, question).status_code for _ in range(2)] == [503, 200]


def test_the_results_keep_letters_as_they_are_written(client_with, api):
    api.customer("Đorđe Šarić")
    model = ScriptedModel([asks_for(("find_customers", {"name": "đorđe"})), says(ANSWER)])
    ask(client_with(model))
    sent = model.requests[-1].messages[-1]["content"]
    assert "Đorđe Šarić" in sent
    assert json.loads(sent)["total"] == 1
