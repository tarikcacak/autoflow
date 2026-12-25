from typing import Literal, Protocol

import httpx2
from pydantic import BaseModel, ConfigDict, Field

from app.config import Settings

API_URL = "https://openrouter.ai/api/v1"
CHAT_PATH = "/chat/completions"
TIMEOUT_SECONDS = 60.0
DATA_RULES = {"data_collection": "deny", "zdr": True}
MAY_USE_TOOLS = "auto"
NO_TOOLS = "none"


class ModelNotSetUp(Exception):
    pass


class ModelUnavailable(Exception):
    def __init__(self) -> None:
        super().__init__("The AI model can't be reached.")


class FunctionCall(BaseModel):
    name: str
    arguments: str = ""


class ToolCall(BaseModel):
    id: str
    type: Literal["function"] = "function"
    function: FunctionCall


class ModelMessage(BaseModel):
    model_config = ConfigDict(extra="allow")

    role: Literal["assistant"] = "assistant"
    content: str | None = None
    tool_calls: list[ToolCall] | None = None


class _Choice(BaseModel):
    message: ModelMessage
    error: object = None


class _Completion(BaseModel):
    choices: list[_Choice] = Field(min_length=1)
    error: object = None


class ChatModel(Protocol):
    async def reply(
        self, messages: list[dict], tools: list[dict], may_use_tools: bool
    ) -> ModelMessage: ...


class MissingModel:
    async def reply(
        self, messages: list[dict], tools: list[dict], may_use_tools: bool
    ) -> ModelMessage:
        raise ModelNotSetUp


def _message_in(response: httpx2.Response) -> ModelMessage:
    completion = _Completion.model_validate(response.raise_for_status().json())
    choice = completion.choices[0]
    if completion.error or choice.error:
        raise ModelUnavailable
    return choice.message


class OpenRouterModel:
    def __init__(
        self, api_key: str, model: str, transport: httpx2.AsyncBaseTransport | None = None
    ):
        self._api_key = api_key
        self._model = model
        self._client = httpx2.AsyncClient(
            base_url=API_URL, timeout=TIMEOUT_SECONDS, transport=transport
        )

    async def reply(
        self, messages: list[dict], tools: list[dict], may_use_tools: bool
    ) -> ModelMessage:
        body = {
            "model": self._model,
            "provider": DATA_RULES,
            "messages": messages,
            "tools": tools,
            "tool_choice": MAY_USE_TOOLS if may_use_tools else NO_TOOLS,
        }
        try:
            return _message_in(await self._send(body))
        except (httpx2.HTTPError, ValueError):
            raise ModelUnavailable from None

    async def _send(self, body: dict) -> httpx2.Response:
        headers = {"Authorization": f"Bearer {self._api_key}"}
        return await self._client.post(CHAT_PATH, json=body, headers=headers)


def chat_model(settings: Settings) -> ChatModel:
    if not (settings.openrouter_api_key and settings.openrouter_model):
        return MissingModel()
    return OpenRouterModel(settings.openrouter_api_key, settings.openrouter_model)
