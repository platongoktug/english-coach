#!/usr/bin/env python3
"""Download the open datasets the app uses into ./data (or $DATA_DIR).

    python scripts/fetch_data.py              # CMUdict + CEFR-J word list (small, recommended)
    python scripts/fetch_data.py --tatoeba    # + English–Turkish example sentences from Tatoeba (~ larger)

Licences / credits
- CMU Pronouncing Dictionary — Carnegie Mellon University, BSD-style licence.
- CEFR-J Vocabulary Profile 1.5 — Tono Laboratory, Tokyo University of Foreign Studies.
  Free for research and commercial use with citation: "The CEFR-J Wordlist Version 1.5.
  Compiled by Yukio Tono, Tokyo University of Foreign Studies."
- Tatoeba sentences — CC BY 2.0 FR, https://tatoeba.org
"""

from __future__ import annotations

import argparse
import bz2
import csv
import io
import os
import sqlite3
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = Path(os.environ.get("DATA_DIR", ROOT / "data"))

CMUDICT = "https://raw.githubusercontent.com/cmusphinx/cmudict/master/cmudict.dict"
CEFRJ = "https://raw.githubusercontent.com/openlanguageprofiles/olp-en-cefrj/master/cefrj-vocabulary-profile-1.5.csv"
TATOEBA = "https://downloads.tatoeba.org/exports/per_language"


def fetch(url: str) -> bytes:
    print(f"  ↓ {url}")
    req = urllib.request.Request(url, headers={"User-Agent": "english-coach-data-fetch"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def save(url: str, name: str, force: bool) -> None:
    dest = DATA / name
    if dest.exists() and not force:
        print(f"✓ {name} (already there)")
        return
    dest.write_bytes(fetch(url))
    print(f"✓ {name}")


def _tsv_bz2(url: str):
    raw = bz2.decompress(fetch(url)).decode("utf-8")
    return csv.reader(io.StringIO(raw), delimiter="\t", quoting=csv.QUOTE_NONE)


def build_tatoeba(force: bool) -> None:
    dest = DATA / "tatoeba.sqlite"
    if dest.exists() and not force:
        print("✓ tatoeba.sqlite (already there)")
        return
    eng = {r[0]: r[2] for r in _tsv_bz2(f"{TATOEBA}/eng/eng_sentences.tsv.bz2") if len(r) >= 3}
    tur = {r[0]: r[2] for r in _tsv_bz2(f"{TATOEBA}/tur/tur_sentences.tsv.bz2") if len(r) >= 3}
    links = _tsv_bz2(f"{TATOEBA}/eng/eng-tur_links.tsv.bz2")
    tmp = dest.with_suffix(".tmp")
    tmp.unlink(missing_ok=True)
    con = sqlite3.connect(tmp)
    con.execute("CREATE TABLE pairs (eng_id TEXT, eng TEXT, tur TEXT)")
    seen: set[str] = set()
    n = 0
    for row in links:
        if len(row) < 2:
            continue
        a, b = row[0], row[1]
        if a in eng and b in tur and a not in seen:
            con.execute("INSERT INTO pairs VALUES (?,?,?)", (a, eng[a], tur[b]))
            seen.add(a)
            n += 1
    con.execute("CREATE VIRTUAL TABLE pairs_fts USING fts5(eng, content='pairs', content_rowid='rowid')")
    con.execute("INSERT INTO pairs_fts(rowid, eng) SELECT rowid, eng FROM pairs")
    con.commit()
    con.close()
    tmp.replace(dest)
    print(f"✓ tatoeba.sqlite ({n} English–Turkish pairs)")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--tatoeba", action="store_true", help="also build the example sentence database")
    ap.add_argument("--force", action="store_true", help="download again even if files exist")
    args = ap.parse_args()
    DATA.mkdir(parents=True, exist_ok=True)
    print(f"Data folder: {DATA}")
    try:
        save(CMUDICT, "cmudict.dict", args.force)
        save(CEFRJ, "cefrj-vocabulary-profile-1.5.csv", args.force)
        if args.tatoeba:
            build_tatoeba(args.force)
    except Exception as e:  # noqa: BLE001
        print(f"✗ {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
