#!/usr/bin/env python3
"""data/seed/diva-ateji.tsv から public/data/diva.json を作る。歌詞本文は扱わない。"""
from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SEED = ROOT / "data" / "seed" / "diva-ateji.tsv"
OUT = ROOT / "public" / "data" / "diva.json"


def hira(s: str) -> str:
    return "".join(chr(ord(c) - 0x60) if "\u30a1" <= c <= "\u30f6" else c for c in s)


def kata(s: str) -> str:
    return "".join(chr(ord(c) + 0x60) if "\u3041" <= c <= "\u3096" else c for c in s)


def only_kana(s: str) -> bool:
    return bool(s) and all(("\u3041" <= c <= "\u3096") or ("\u30a1" <= c <= "\u30f6") or c in "ー・･" for c in s)


def display_reading(src: str) -> str:
    return kata(src) if only_kana(src) else src


def keys_for(src: str) -> list[str]:
    out: list[str] = []
    for k in (src, hira(src), kata(src), src.casefold()):
        k = k.strip()
        if k and k not in out:
            out.append(k)
    return out


def main() -> None:
    grouped: dict[tuple[str, str], list[str]] = defaultdict(list)
    for line in SEED.read_text(encoding="utf8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        parts = line.split("\t")
        if len(parts) < 3:
            continue
        word, reading, title = parts[0].strip(), parts[1].strip(), parts[2].strip()
        if not word or not reading:
            continue
        disp = display_reading(reading)
        key = (word, disp)
        if title and title not in grouped[key]:
            grouped[key].append(title)

    pairs = []
    for (word, reading), titles in grouped.items():
        # 元の読み（ひらがなのまま載っている場合）からもキーを残す
        src_keys: list[str] = []
        for k in keys_for(reading):
            if k not in src_keys:
                src_keys.append(k)
        pairs.append({"word": word, "reading": reading, "keys": src_keys, "titles": titles})

    pairs.sort(key=lambda p: (p["word"], p["reading"]))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "format": "nandoku-diva/1",
        "source": "公開の歌詞当て字単語帳から、語と読みと曲名だけを収録（歌詞本文は含まない）。主出典: https://mind.kittttttan.info/7/glossary/7words および https://mind.kittttttan.info/7/glossary/words",
        "pairs": pairs,
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
    words = len({p["word"] for p in pairs})
    print(f"diva.json を書きました: {len(pairs)} 組（表記 {words} 語）→ {OUT}")


if __name__ == "__main__":
    main()
