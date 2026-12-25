import json
import re
from collections.abc import Callable
from dataclasses import dataclass, field

from app.openrouter import FunctionCall, ModelMessage, ModelUnavailable, ToolCall

USER = "user"
TOOL = "tool"
FAIL_ONCE = "[fail once]"
HELP_ANSWER = "To add a car:\n\n- Click **Add car**.\n- Fill in the make and model."
STAGE_QUESTIONS = (
    (re.compile(r"which stage is the (.+?) in\?", re.IGNORECASE), "The {car} is in **{stage}**."),
    (
        re.compile(r"in welcher stufe ist der (.+?)\?", re.IGNORECASE),
        "Der {car} ist in **{stage}**.",
    ),
    (re.compile(r"en qué etapa está el (.+?)\?", re.IGNORECASE), "El {car} está en **{stage}**."),
)
CAR_NOT_FOUND = "I can't find that car in AutoFlow."


def asks_for(*calls: tuple[str, dict]) -> ModelMessage:
    return ModelMessage(
        tool_calls=[
            ToolCall(
                id=f"call-{position}",
                function=FunctionCall(name=name, arguments=json.dumps(arguments)),
            )
            for position, (name, arguments) in enumerate(calls)
        ]
    )


def says(text: str) -> ModelMessage:
    return ModelMessage(content=text)


@dataclass(frozen=True)
class SentRequest:
    messages: list[dict]
    tools: list[dict]
    may_use_tools: bool

    def results(self) -> list[dict]:
        return [json.loads(m["content"]) for m in self.messages if m["role"] == TOOL]


@dataclass
class ScriptedModel:
    replies: list[ModelMessage]
    before_reply: Callable[[], None] = lambda: None
    requests: list[SentRequest] = field(default_factory=list)

    async def reply(
        self, messages: list[dict], tools: list[dict], may_use_tools: bool
    ) -> ModelMessage:
        self.before_reply()
        self.requests.append(SentRequest(list(messages), tools, may_use_tools))
        return self.replies[min(len(self.requests), len(self.replies)) - 1]


@dataclass
class SetAnswersModel:
    failed: set[str] = field(default_factory=set)

    async def reply(
        self, messages: list[dict], tools: list[dict], may_use_tools: bool
    ) -> ModelMessage:
        question = [m["content"] for m in messages if m["role"] == USER][-1]
        self._fail_the_first_time(question)
        for asked, answer in STAGE_QUESTIONS:
            if found := asked.search(question):
                return self._stage_reply(messages[-1], found[1], answer)
        return says(HELP_ANSWER)

    def _fail_the_first_time(self, question: str) -> None:
        if FAIL_ONCE in question and question not in self.failed:
            self.failed.add(question)
            raise ModelUnavailable

    def _stage_reply(self, latest: dict, car_name: str, answer: str) -> ModelMessage:
        if latest["role"] != TOOL:
            return asks_for(("find_cars", {"text": car_name, "status": "all"}))
        cars = json.loads(latest["content"])["cars"]
        if not cars:
            return says(CAR_NOT_FOUND)
        return says(answer.format(car=car_name, stage=cars[0]["stage"]))
