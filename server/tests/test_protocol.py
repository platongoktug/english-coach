from app.coach.protocol import parse_reply


def test_parses_block_and_strips_it():
    text = 'Hello!\n\n<coach_data>\n{"corrections":[{"wrong":"I am agree","right":"I agree","code":"tense","why":"x"}],"new_words":[{"term":"upgrade","tr":"yükseltme"}],"level_updates":[],"session_end":null}\n</coach_data>'
    visible, data = parse_reply(text)
    assert visible == "Hello!"
    assert data.corrections[0].code == "TENSE"
    assert data.new_words[0].term == "upgrade"
    assert data.session_end is None


def test_tolerates_fences_trailing_commas_and_missing_close():
    text = 'Hi\n<coach_data>```json\n{"corrections": [], "new_words": [{"term": "berth", "tr": "rıhtım",},],\n'
    visible, data = parse_reply(text + "}")
    assert visible == "Hi"
    assert data.new_words[0].term == "berth"


def test_unknown_code_and_bad_items_are_sanitised():
    text = 'ok<coach_data>{"corrections":[{"wrong":"a","right":"b","code":"???"}],"level_updates":[{"skill":"cooking","level":"B1"},{"skill":"speaking","level":"b1"}],"session_end":{"summary":["a"],"score":9}}</coach_data>'
    _, data = parse_reply(text)
    assert data.corrections[0].code == "WORD_CHOICE"
    assert [u.skill for u in data.level_updates] == ["speaking"]
    assert data.level_updates[0].level == "B1"
    assert data.session_end.score == 5


def test_no_block_and_garbage():
    assert parse_reply("just text")[0] == "just text"
    visible, data = parse_reply("x <coach_data>not json</coach_data>")
    assert visible == "x" and data.corrections == []
