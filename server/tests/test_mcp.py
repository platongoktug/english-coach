import asyncio


def test_mcp_tools_share_memory(client):
    from app import mcp_server

    async def run():
        tools = {t.name for t in await mcp_server.mcp.list_tools()}
        assert {"get_coach_guide", "record_turn", "end_session", "review_word"} <= tools

    asyncio.run(run())
    sid = mcp_server.start_session("freechat")["session_id"]
    r = mcp_server.record_turn(sid, corrections=[{"wrong": "I am agree", "right": "I agree", "code": "TENSE", "why": "x"}],
                               new_words=[{"term": "berth", "tr": "rıhtım yeri"}])
    assert r["saved_corrections"] == 1 and r["added_words"] == ["berth"]
    mcp_server.end_session(sid, ["a", "b", "c"], 4, "task")
    guide = mcp_server.get_coach_guide("daily")
    assert "LEARNER STATE" in guide and "TENSE" in guide
    assert mcp_server.review_word("berth", 3)["term"] == "berth"
    # visible in the web app's API too
    assert client.get("/api/errors").json()[0]["code"] == "TENSE"
    assert mcp_server.pronounce("think").get("word") in ("think", None)
