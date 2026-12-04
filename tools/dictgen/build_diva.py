#!/usr/bin/env python3
"""data/seed/diva-ateji.tsv と data/seed/yomase-utaten.tsv から public/data/diva.json を作る。歌詞本文は扱わない。"""
from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SEED = ROOT / "data" / "seed" / "diva-ateji.tsv"
SEED2 = ROOT / "data" / "seed" / "yomase-utaten.tsv"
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


def is_hira(s: str) -> bool:
    return bool(s) and all(("\u3041" <= c <= "\u3096") or c == "ー" for c in s)


def read_tsv(path: Path, keep_script: bool):
    """(語, 表示用の読み, 曲名, 出どころ, 件数) を返す。keep_script=False なら、かなの読みはカタカナにそろえる。"""
    for line in path.read_text(encoding="utf8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        parts = line.split("\t")
        if len(parts) < 3:
            continue
        word, reading, title = parts[0].strip(), parts[1].strip(), parts[2].strip()
        if not word or not reading:
            continue
        src = parts[4].strip() if len(parts) > 4 else parts[3].strip() if len(parts) > 3 else ""
        count = int(parts[5]) if len(parts) > 5 and parts[5].strip().isdigit() else 1
        yield word, (reading if keep_script else display_reading(reading)), title, src, count


def main() -> None:
    grouped: dict[tuple[str, str], list[str]] = defaultdict(list)
    seen_by: dict[tuple[str, str], dict[str, int]] = defaultdict(dict)  # 出どころごとの曲数（重複行は最大値を採る）
    for path, keep in ((SEED, False), (SEED2, True)):
        if not path.exists():
            continue
        for word, disp, title, src, count in read_tsv(path, keep):
            key = (word, disp)
            if keep:
                seen_by[key][src] = max(seen_by[key].get(src, 0), count)
            else:
                seen_by[key][src] = seen_by[key].get(src, 0) + 1
            if title and title not in grouped[key]:
                grouped[key].append(title)

    pairs = []
    for (word, reading), titles in grouped.items():
        pairs.append({
            "word": word,
            "reading": reading,
            # kata=カタカナ・外国語の読ませ / hira=ひらがなの当て読み
            "style": "hira" if is_hira(reading) else "kata",
            "weight": sum(seen_by[(word, reading)].values()),
            "keys": keys_for(reading),
            "titles": titles[:4],
        })

    pairs.sort(key=lambda p: (p["word"], p["reading"]))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "format": "nandoku-diva/2",
        "source": "公開の歌詞当て字単語帳と、歌詞ふりがなページ（UtaTen）の表記から、語と読みと曲名だけを収録（歌詞本文は含まない）。アーティスト別の出典は data/seed/*.tsv と README に記載。",
        "pairs": pairs,
    }
    head = json.dumps({k: v for k, v in payload.items() if k != "pairs"}, ensure_ascii=False)[:-1]
    body = ",\n".join(" " + json.dumps(p, ensure_ascii=False, separators=(",", ":")) for p in pairs)
    OUT.write_text(head + ',"pairs":[\n' + body + "\n]}\n", encoding="utf8")
    words = len({p["word"] for p in pairs})
    kata_n = sum(1 for p in pairs if p["style"] == "kata")
    print(f"diva.json を書きました: {len(pairs)} 組（表記 {words} 語 / カタカナ系 {kata_n} / ひらがな系 {len(pairs) - kata_n}）→ {OUT}")


if __name__ == "__main__":
    main()
