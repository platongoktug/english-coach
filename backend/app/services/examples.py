"""Example sentences from Tatoeba (CC BY 2.0 FR), if the optional database was built.

Build it with:  python scripts/fetch_data.py --tatoeba
"""

from __future__ import annotations

import sqlite3

from .. import config


def available() -> bool:
    return config.settings.tatoeba_path.exists()


def find(term: str, limit: int = 3) -> list[dict]:
    if not available() or not term.strip():
        return []
    con = sqlite3.connect(f"file:{config.settings.tatoeba_path}?mode=ro", uri=True)
    try:
        query = '"' + term.replace('"', "").strip() + '"'
        rows = con.execute(
            "SELECT p.eng, p.tur, p.eng_id FROM pairs_fts f JOIN pairs p ON p.rowid = f.rowid "
            "WHERE pairs_fts MATCH ? ORDER BY length(p.eng) LIMIT ?",
            (query, limit),
        ).fetchall()
    except sqlite3.Error:
        return []
    finally:
        con.close()
    return [{"en": en, "tr": tr, "source": f"https://tatoeba.org/sentences/show/{sid}"} for en, tr, sid in rows]
