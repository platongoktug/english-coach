import httpx
import pytest

from app.llm.base import ChatMessage, LLMError
from app.llm.http_providers import AnthropicProvider, GeminiProvider, OpenAICompatibleProvider

REPLY = 'Hi!<coach_data>{"corrections":[]}</coach_data>'


class FakeResp:
    def __init__(self, status, payload):
        self.status_code, self._p, self.text = status, payload, str(payload)

    def json(self):
        return self._p


@pytest.fixture()
def captured(monkeypatch):
    calls = {}

    def fake_post(url, headers=None, json=None, params=None, timeout=None):
        calls.update(url=url, headers=headers, json=json)
        if "googleapis" in url:
            return FakeResp(200, {"candidates": [{"content": {"parts": [{"text": REPLY}]}}]})
        if "anthropic" in url:
            return FakeResp(200, {"content": [{"type": "text", "text": REPLY}]})
        return FakeResp(200, {"choices": [{"message": {"content": REPLY}}]})

    monkeypatch.setattr(httpx, "post", fake_post)
    return calls


MSGS = [ChatMessage("user", "[APP] START"), ChatMessage("assistant", "Hello"), ChatMessage("user", "hi"),
        ChatMessage("user", "[APP] CONTEXT x")]


def test_gemini(captured):
    out = GeminiProvider("k", "gemini-x", 5).complete("SYS", MSGS, 100)
    assert out == REPLY
    body = captured["json"]
    assert body["systemInstruction"]["parts"][0]["text"] == "SYS"
    assert [c["role"] for c in body["contents"]] == ["user", "model", "user"]  # consecutive user turns merged
    assert captured["headers"]["x-goog-api-key"] == "k"


def test_anthropic(captured):
    assert AnthropicProvider("k", "claude-x", 5).complete("SYS", MSGS, 100) == REPLY
    assert captured["json"]["system"] == "SYS"
    assert captured["headers"]["anthropic-version"]


def test_openai_compatible(captured):
    p = OpenAICompatibleProvider("", "llama", "http://localhost:11434/v1/", 5)
    assert p.complete("SYS", MSGS, 100) == REPLY
    assert captured["url"] == "http://localhost:11434/v1/chat/completions"
    assert captured["json"]["messages"][0] == {"role": "system", "content": "SYS"}


def test_http_error(monkeypatch):
    monkeypatch.setattr(httpx, "post", lambda *a, **k: FakeResp(429, {"error": "quota"}))
    with pytest.raises(LLMError, match="429"):
        AnthropicProvider("k", "m", 5).complete("S", MSGS, 10)
