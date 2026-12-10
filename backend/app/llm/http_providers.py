"""Thin HTTP clients for hosted/local models. No vendor SDKs needed."""

from __future__ import annotations

import httpx

from .base import ChatMessage, LLMError, merge_consecutive


def _post(url: str, *, headers: dict, json: dict, timeout: float, params: dict | None = None) -> dict:
    try:
        r = httpx.post(url, headers=headers, json=json, params=params, timeout=timeout)
    except httpx.HTTPError as e:  # network, timeout
        raise LLMError(f"Model sağlayıcısına ulaşılamadı: {e.__class__.__name__}") from e
    if r.status_code >= 400:
        detail = r.text[:300]
        raise LLMError(f"Model sağlayıcısı hata döndürdü ({r.status_code}): {detail}")
    return r.json()


class GeminiProvider:
    name = "gemini"

    def __init__(self, api_key: str, model: str, timeout: float):
        if not api_key:
            raise LLMError("GEMINI_API_KEY tanımlı değil.")
        self.api_key, self.model, self.timeout = api_key, model, timeout

    def complete(self, system: str, messages: list[ChatMessage], max_tokens: int) -> str:
        msgs = merge_consecutive(messages)
        body = {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": [
                {"role": "model" if m.role == "assistant" else "user", "parts": [{"text": m.content}]} for m in msgs
            ],
            "generationConfig": {"maxOutputTokens": max_tokens, "temperature": 0.7},
        }
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
        data = _post(url, headers={"x-goog-api-key": self.api_key}, json=body, timeout=self.timeout)
        try:
            parts = data["candidates"][0]["content"]["parts"]
            return "".join(p.get("text", "") for p in parts if not p.get("thought"))
        except (KeyError, IndexError) as e:
            reason = data.get("promptFeedback", {}).get("blockReason") or data.get("candidates", [{}])[0].get("finishReason")
            raise LLMError(f"Gemini boş cevap döndürdü ({reason or 'bilinmiyor'}).") from e


class AnthropicProvider:
    name = "anthropic"

    def __init__(self, api_key: str, model: str, timeout: float):
        if not api_key:
            raise LLMError("ANTHROPIC_API_KEY tanımlı değil.")
        self.api_key, self.model, self.timeout = api_key, model, timeout

    def complete(self, system: str, messages: list[ChatMessage], max_tokens: int) -> str:
        msgs = merge_consecutive(messages)
        body = {
            "model": self.model,
            "max_tokens": max_tokens,
            "system": system,
            "messages": [{"role": m.role, "content": m.content} for m in msgs],
        }
        headers = {"x-api-key": self.api_key, "anthropic-version": "2023-06-01"}
        data = _post("https://api.anthropic.com/v1/messages", headers=headers, json=body, timeout=self.timeout)
        return "".join(b.get("text", "") for b in data.get("content", []) if b.get("type") == "text")


class OpenAICompatibleProvider:
    """OpenAI, Ollama, LM Studio, OpenRouter, vLLM… anything with /chat/completions."""

    name = "openai"

    def __init__(self, api_key: str, model: str, base_url: str, timeout: float):
        self.api_key, self.model, self.timeout = api_key, model, timeout
        self.base_url = base_url.rstrip("/")

    def complete(self, system: str, messages: list[ChatMessage], max_tokens: int) -> str:
        msgs = merge_consecutive(messages)
        body = {
            "model": self.model,
            "max_tokens": max_tokens,
            "messages": [{"role": "system", "content": system}]
            + [{"role": m.role, "content": m.content} for m in msgs],
        }
        headers = {"Authorization": f"Bearer {self.api_key}"} if self.api_key else {}
        data = _post(f"{self.base_url}/chat/completions", headers=headers, json=body, timeout=self.timeout)
        try:
            return data["choices"][0]["message"]["content"] or ""
        except (KeyError, IndexError) as e:
            raise LLMError("Model boş cevap döndürdü.") from e
