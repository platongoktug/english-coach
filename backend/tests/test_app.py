import io
import json

from app.llm.mock import detect


def test_mock_detector():
    codes = {c["code"] for c in detect("i am agree, she work in a bank since two night")}
    assert {"TENSE", "AGREEMENT", "PLURAL"} <= codes


def test_full_learning_loop(client):
    r = client.put("/api/profile", json={"goal": "iş mülakatı", "daily_minutes": 20, "self_level": "B1"})
    assert r.json()["onboarded"] is True

    meta = client.get("/api/meta").json()
    assert meta["llm"]["provider"] == "mock"
    assert any(m["id"] == "roleplay" for m in meta["modes"])

    s = client.post("/api/sessions", json={"mode": "roleplay", "scenario_id": "hotel-front-desk"}).json()
    sid = s["id"]
    assert s["messages"][0]["role"] == "assistant"
    assert "<coach_data>" not in s["messages"][0]["content"]

    r = client.post(f"/api/sessions/{sid}/messages", json={"text": "i am agree, she work here and I have reservation for two night"})
    assert r.status_code == 200, r.text
    corr = r.json()["reply"]["data"]["corrections"]
    assert {c["code"] for c in corr} & {"TENSE", "AGREEMENT", "ARTICLE", "PLURAL"}

    r = client.post(f"/api/sessions/{sid}/messages", json={"text": "Breakfast is at seven."})
    r = client.post(f"/api/sessions/{sid}/messages", json={"text": "You can try the fish restaurant."})

    ended = client.post(f"/api/sessions/{sid}/end").json()
    assert ended["ended_at"] and ended["summary"] and ended["score"]
    assert client.post(f"/api/sessions/{sid}/messages", json={"text": "hi"}).status_code == 400

    words = client.get("/api/words").json()
    terms = {w["term"] for w in words}
    assert "fully booked" in terms
    fb = next(w for w in words if w["term"] == "fully booked")
    assert fb["cefr"] in ("A2", "")

    queue = client.get("/api/review/queue").json()
    assert queue and set(queue[0]["intervals"]) == {"1", "2", "3", "4"}
    after = client.post(f"/api/review/{queue[0]['id']}", json={"rating": 3}).json()
    assert after["reps"] == 1

    prog = client.get("/api/progress").json()
    assert prog["totals"]["errors"] >= 1
    assert prog["streak_days"] == 1
    assert prog["error_trend"][0]["last_14_days"] >= 1

    # the next session's prompt carries memory: the mock quizzes a due word first
    nxt = client.post("/api/sessions", json={"mode": "daily"}).json()
    assert "tekrar" in nxt["messages"][0]["content"]


def test_placement_sets_levels(client):
    sid = client.post("/api/sessions", json={"mode": "placement"}).json()["id"]
    for t in ["B", "C", "full", "expensive", "I went to Antalya.", "For my career."]:
        client.post(f"/api/sessions/{sid}/messages", json={"text": t})
    levels = client.get("/api/profile").json()["levels"]
    assert levels["grammar"] == "B1"


def test_export_import_roundtrip(client):
    sid = client.post("/api/sessions", json={"mode": "freechat"}).json()["id"]
    client.post(f"/api/sessions/{sid}/messages", json={"text": "He said me hello"})
    client.post("/api/words", json={"term": "berth", "meaning_tr": "rıhtım yeri"})
    backup = client.get("/api/export").content
    csv_log = client.get("/api/export/log.csv")
    assert csv_log.status_code == 200
    client.delete(f"/api/sessions/{sid}")
    r = client.post("/api/import", files={"file": ("b.json", io.BytesIO(backup), "application/json")})
    assert r.json()["ok"]
    assert any(w["term"] == "berth" for w in client.get("/api/words").json())
    assert client.get("/api/errors").json()[0]["code"] == "WORD_CHOICE"
    assert json.loads(backup)["format"] == "english-coach-backup"


def test_words_crud_and_details(client):
    w = client.post("/api/words", json={"term": "photographer", "meaning_tr": "fotoğrafçı"}).json()
    assert client.post("/api/words", json={"term": "Photographer"}).status_code == 409
    d = client.get(f"/api/words/{w['id']}/details").json()
    if d["pronunciation"]:
        assert "TA" in d["pronunciation"]["variants"][0]["tr_approx"]
    client.patch(f"/api/words/{w['id']}", json={"suspended": True})
    assert client.get("/api/review/queue").json() == []
    client.delete(f"/api/words/{w['id']}")
    assert client.get("/api/words").json() == []


def test_pronunciation_context_reaches_coach(client):
    sid = client.post("/api/sessions", json={"mode": "pronunciation"}).json()["id"]
    r = client.post(f"/api/sessions/{sid}/messages",
                    json={"text": "I sink so", "via_voice": True, "pron_target": "I think so", "low_confidence": []})
    assert r.status_code == 200
    check = client.post("/api/pronounce/check", json={"target": "I think so", "heard": "I sink so"}).json()
    assert check["words"][1]["status"] == "different"


def test_optional_services_report_unavailable(client):
    assert client.post("/api/grammar/check", json={"text": "hello"}).status_code == 503
    assert client.post("/api/speech/tts", json={"text": "hello"}).status_code == 503
    f = client.get("/api/meta").json()["features"]
    assert f["server_stt"] is False and f["grammar_checker"] is False


def test_settings_switch_and_missing_key_error(client):
    client.put("/api/settings", json={"llm_provider": "gemini"})
    r = client.post("/api/sessions", json={"mode": "daily"})
    assert r.status_code == 502 and "GEMINI_API_KEY" in r.json()["detail"]
    assert client.get("/api/sessions").json() == []
    client.put("/api/settings", json={"llm_provider": "mock"})
    assert client.post("/api/sessions", json={"mode": "daily"}).status_code == 200


def test_app_token(client, monkeypatch):
    from app import config

    monkeypatch.setattr(config.settings, "app_token", "s3cret")
    assert client.get("/api/meta").status_code == 401
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/meta", headers={"Authorization": "Bearer s3cret"}).status_code == 200
