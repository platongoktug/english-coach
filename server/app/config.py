"""Runtime configuration, read from environment variables (see .env.example)."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
CONTENT_DIR = Path(os.environ.get("CONTENT_DIR", str(BACKEND_DIR.parent / "content")))


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


@dataclass
class Settings:
    data_dir: Path = field(default_factory=lambda: Path(_env("DATA_DIR", str(BACKEND_DIR.parent / "data"))))
    database_url: str = field(default_factory=lambda: _env("DATABASE_URL"))

    # LLM
    llm_provider: str = field(default_factory=lambda: _env("LLM_PROVIDER", "mock").lower())
    llm_model: str = field(default_factory=lambda: _env("LLM_MODEL"))
    llm_max_tokens: int = field(default_factory=lambda: int(_env("LLM_MAX_TOKENS", "1500")))
    llm_timeout: float = field(default_factory=lambda: float(_env("LLM_TIMEOUT", "90")))
    gemini_api_key: str = field(default_factory=lambda: _env("GEMINI_API_KEY"))
    anthropic_api_key: str = field(default_factory=lambda: _env("ANTHROPIC_API_KEY"))
    openai_api_key: str = field(default_factory=lambda: _env("OPENAI_API_KEY"))
    openai_base_url: str = field(default_factory=lambda: _env("OPENAI_BASE_URL", "http://localhost:11434/v1"))

    # Optional services
    languagetool_url: str = field(default_factory=lambda: _env("LANGUAGETOOL_URL"))
    whisper_model: str = field(default_factory=lambda: _env("WHISPER_MODEL"))  # e.g. "base.en"; empty = off
    whisper_device: str = field(default_factory=lambda: _env("WHISPER_DEVICE", "cpu"))
    piper_voice: str = field(default_factory=lambda: _env("PIPER_VOICE"))  # path to .onnx voice; empty = off
    piper_cmd: str = field(default_factory=lambda: _env("PIPER_CMD", "piper --model {voice} --output_file {out}"))

    # Security: if set, every /api request must carry "Authorization: Bearer <token>"
    app_token: str = field(default_factory=lambda: _env("APP_TOKEN"))

    # Static frontend build
    static_dir: Path = field(default_factory=lambda: Path(_env("STATIC_DIR", str(BACKEND_DIR.parent / "frontend" / "dist"))))

    @property
    def db_url(self) -> str:
        if self.database_url:
            return self.database_url
        self.data_dir.mkdir(parents=True, exist_ok=True)
        return f"sqlite:///{self.data_dir / 'coach.db'}"

    @property
    def cmudict_path(self) -> Path:
        return Path(_env("CMUDICT_PATH", str(self.data_dir / "cmudict.dict")))

    @property
    def cefrj_path(self) -> Path:
        return Path(_env("CEFRJ_PATH", str(self.data_dir / "cefrj-vocabulary-profile-1.5.csv")))

    @property
    def tatoeba_path(self) -> Path:
        return Path(_env("TATOEBA_PATH", str(self.data_dir / "tatoeba.sqlite")))


DEFAULT_MODELS = {
    "gemini": "gemini-3.5-flash-lite",
    "anthropic": "claude-haiku-5-5",
    "openai": "llama3.1",
    "mock": "mock",
}

settings = Settings()


def reload_settings() -> Settings:
    global settings
    settings = Settings()
    return settings
