import os
import shutil
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    monkeypatch.setenv("LLM_PROVIDER", "mock")
    monkeypatch.delenv("APP_TOKEN", raising=False)
    for name in ("cmudict.dict", "cefrj-vocabulary-profile-1.5.csv"):
        src = ROOT / "data" / name
        if src.exists():
            shutil.copy(src, tmp_path / name)
    from app import config, db
    from app.services import pronunciation, vocab

    config.reload_settings()
    db.reset_engine()
    pronunciation._dict.cache_clear()
    vocab._table.cache_clear()
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as c:
        yield c
    db.reset_engine()
