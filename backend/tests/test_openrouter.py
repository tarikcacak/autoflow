import asyncio
import json
import traceback
from dataclasses import dataclass, field, replace

import httpx2
import pytest

from app.openrouter import (
    MissingModel,
    ModelMessage,
    ModelNotSetUp,
    ModelUnavailable,
    OpenRouterModel,
    chat_model,
)
from tests.conftest import MADE_UP_SETTINGS

API_KEY = "made-up-openrouter-key"
MODEL_NAME = "made-up/model"
CHAT_URL = "https://openrouter.ai/api/v1/chat/completions"
QUESTION = [{"role": "user", "content": "Where is the Golf?"}]
TOOLS = [{"type": "function", "function": {"name": "find_cars", "parameters": {}}}]
NO_PROVIDER = {"error": {"code": 404, "message": "No endpoints found matching your data policy"}}
LEAKING_ERROR = f"Illegal header value b'Bearer {API_KEY}'"


@dataclass(frozen=True)
class ReplyBuilder:
    message: dict = field(default_factory=lambda: {"role": "assistant", "content": "In transit."})
    choice_extra: dict = field(default_factory=dict)
    extra: dict = field(default_factory=dict)

    def build(self) -> dict:
        return {"choices": [{"message": self.message, **self.choice_extra}], **self.extra}


@dataclass
class FakeOpenRouter:
    answer: httpx2.Response | httpx2.HTTPError
    requests: list[httpx2.Request] = field(default_factory=list)

    def __call__(self, request: httpx2.Request) -> httpx2.Response:
        self.requests.append(request)
        if isinstance(self.answer, httpx2.HTTPError):
            raise self.answer
        return self.answer


def ask(router: FakeOpenRouter, key: str = API_KEY, may_use_tools: bool = True) -> ModelMessage:
    model = OpenRouterModel(key, MODEL_NAME, transport=httpx2.MockTransport(router))
    return asyncio.run(model.reply(QUESTION, TOOLS, may_use_tools))


def answering(reply: ReplyBuilder) -> FakeOpenRouter:
    return FakeOpenRouter(httpx2.Response(200, json=reply.build()))


@pytest.mark.parametrize("may_use_tools, choice", [(True, "auto"), (False, "none")])
def test_every_request_carries_the_data_rules_the_model_and_the_key(may_use_tools, choice):
    router = answering(ReplyBuilder())
    assert ask(router, may_use_tools=may_use_tools).content == "In transit."
    [request] = router.requests
    assert (request.method, str(request.url)) == ("POST", CHAT_URL)
    assert request.headers["Authorization"] == f"Bearer {API_KEY}"
    assert json.loads(request.content) == {
        "model": MODEL_NAME,
        "provider": {"data_collection": "deny", "zdr": True},
        "messages": QUESTION,
        "tools": TOOLS,
        "tool_choice": choice,
    }


def test_the_lookups_the_model_asks_for_are_read_and_the_rest_is_kept():
    call = {"id": "call-1", "type": "function", "function": {"name": "find_cars"}}
    message = {"role": "assistant", "content": None, "tool_calls": [call], "reasoning_details": [1]}
    reply = ask(answering(ReplyBuilder(message=message)))
    assert reply.tool_calls
    assert reply.tool_calls[0].function.name == "find_cars"
    assert reply.model_dump()["reasoning_details"] == [1]


FAILURES = {
    "refused": httpx2.Response(401, json={"error": {"code": 401, "message": API_KEY}}),
    "out of credit": httpx2.Response(402, json={"error": {"code": 402, "message": "Credits"}}),
    "no provider that keeps to the data rules": httpx2.Response(404, json=NO_PROVIDER),
    "moved": httpx2.Response(302, headers={"Location": "https://elsewhere.example"}),
    "timeout": httpx2.ReadTimeout("no answer"),
    "unreachable": httpx2.ConnectError("no route"),
    "an error that names the key": httpx2.LocalProtocolError(LEAKING_ERROR),
    "not JSON": httpx2.Response(200, text="<html>"),
    "not an object": httpx2.Response(200, json=[]),
    "no choices": httpx2.Response(200, json={"choices": []}),
    "no message": httpx2.Response(200, json={"choices": [{}]}),
    "an error in place of an answer": httpx2.Response(
        200, json=ReplyBuilder(extra={"error": {"code": 502}}).build()
    ),
    "an error halfway through": httpx2.Response(
        200, json=ReplyBuilder(choice_extra={"error": {"code": 502}}).build()
    ),
}


@pytest.mark.parametrize("answer", FAILURES.values(), ids=FAILURES.keys())
def test_every_failure_gives_the_same_error_without_the_key(answer):
    with pytest.raises(ModelUnavailable) as failure:
        ask(FakeOpenRouter(answer))
    assert str(failure.value) == str(ModelUnavailable())
    assert API_KEY not in "".join(traceback.format_exception(failure.value))


def test_a_key_that_cannot_be_sent_gives_the_same_error():
    with pytest.raises(ModelUnavailable):
        ask(answering(ReplyBuilder()), key="schlüssel-ž")


def test_the_model_needs_both_settings():
    complete = replace(MADE_UP_SETTINGS, openrouter_api_key=API_KEY, openrouter_model=MODEL_NAME)
    assert isinstance(chat_model(complete), OpenRouterModel)
    for incomplete in (
        MADE_UP_SETTINGS,
        replace(complete, openrouter_api_key=""),
        replace(complete, openrouter_model=""),
    ):
        assert isinstance(chat_model(incomplete), MissingModel)


def test_a_missing_model_says_it_is_not_set_up():
    with pytest.raises(ModelNotSetUp):
        asyncio.run(MissingModel().reply(QUESTION, TOOLS, True))
