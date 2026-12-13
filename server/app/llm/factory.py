from __future__ import annotations

from .. import config
from .base import LLMError, LLMProvider
from .http_providers import AnthropicProvider, GeminiProvider, OpenAICompatibleProvider
from .mock import MockProvider

PROVIDERS = ("mock", "gemini", "anthropic", "openai")


def resolve(provider: str | None = None, model: str | None = None) -> tuple[str, str]:
    s = config.settings
    p = (provider or s.llm_provider or "mock").lower()
    if p not in PROVIDERS:
        raise LLMError(f"Bilinmeyen sağlayıcı: {p}")
    m = model or (s.llm_model if p == s.llm_provider else "") or config.DEFAULT_MODELS[p]
    return p, m


def get_provider(provider: str | None = None, model: str | None = None) -> LLMProvider:
    s = config.settings
    p, m = resolve(provider, model)
    if p == "gemini":
        return GeminiProvider(s.gemini_api_key, m, s.llm_timeout)
    if p == "anthropic":
        return AnthropicProvider(s.anthropic_api_key, m, s.llm_timeout)
    if p == "openai":
        return OpenAICompatibleProvider(s.openai_api_key, m, s.openai_base_url, s.llm_timeout)
    return MockProvider()


def available() -> dict[str, bool]:
    s = config.settings
    return {
        "mock": True,
        "gemini": bool(s.gemini_api_key),
        "anthropic": bool(s.anthropic_api_key),
        "openai": bool(s.openai_api_key) or "localhost" in s.openai_base_url or "ollama" in s.openai_base_url,
    }
