from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol


class LLMError(RuntimeError):
    """Raised when the model provider fails; the message is shown to the learner."""


@dataclass
class ChatMessage:
    role: str  # "user" | "assistant"
    content: str


class LLMProvider(Protocol):
    name: str
    model: str

    def complete(self, system: str, messages: list[ChatMessage], max_tokens: int) -> str: ...


def merge_consecutive(messages: list[ChatMessage]) -> list[ChatMessage]:
    """Some APIs reject two user turns in a row; join them."""
    out: list[ChatMessage] = []
    for m in messages:
        if out and out[-1].role == m.role:
            out[-1] = ChatMessage(m.role, out[-1].content + "\n\n" + m.content)
        else:
            out.append(ChatMessage(m.role, m.content))
    if out and out[0].role != "user":
        out.insert(0, ChatMessage("user", "[APP] START"))
    return out
