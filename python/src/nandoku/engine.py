"""TypeScript 版 src/core/engine.ts と同じ考え方の Python 実装（簡易版）。"""
from __future__ import annotations

import hashlib
import html
import json
import random
import re
from pathlib import Path

from janome.tokenizer import Tokenizer

FUNCTION_POS = {"助詞", "助動詞", "記号", "接続詞", "感動詞", "フィラー"}
INFLECTING = {"動詞", "形容詞"}
KANA = re.compile(r"[\u3041-\u309f\u30a0-\u30ffー]")


def hira(s: str) -> str:
    return "".join(chr(ord(c) - 0x60) if "\u30a1" <= c <= "\u30f6" else c for c in s)


def has_kanji(s: str) -> bool:
    return any(re.match(r"[\u3400-\u9fff\U00020000-\U0003ffff々]", c) for c in s)


def trailing_kana(s: str) -> str:
    i = len(s)
    while i > 0 and KANA.match(s[i - 1]):
        i -= 1
    return s[i:]


def default_dictionary() -> Path:
    here = Path(__file__).resolve()
    for p in [here.parents[3] / "public" / "data" / "dictionary.json", here.parent / "dictionary.json"]:
        if p.exists():
            return p
    raise FileNotFoundError("dictionary.json が見つかりません。--dict で場所を指定してください")


class Obfuscator:
    def __init__(self, dict_path: str | Path | None = None, user_entries: list[dict] | None = None):
        data = json.loads(Path(dict_path or default_dictionary()).read_text(encoding="utf8"))
        self.variants: dict[str, list[str]] = data.get("variants", {})
        self.by_key: dict[str, list[dict]] = {}
        # 利用者辞書を先に入れて、同じ読みでは優先させる
        for e in (user_entries or []) + data["entries"]:
            self.by_key.setdefault(e["key"], []).append(e)
        self.max_len = max(len(k) for k in self.by_key)
        self.readings = data.get("readings", {})
        self.joyo = set(data.get("joyo") or "")
        self.tk = Tokenizer()

    def lookup(self, reading: str, surface: str):
        lst = self.by_key.get(reading)
        if not lst:
            return None
        for e in lst:
            if surface in e.get("match", []):
                return e
        for e in lst:
            if not e.get("match"):
                return e
        return None

    def convert(self, text: str, mode: str = "spiritual", fmt: str = "html", seed: str | None = None) -> str:
        rng = random.Random(int(hashlib.sha256(seed.encode()).hexdigest(), 16)) if seed is not None else random.Random()
        segs: list[tuple[str, str | None]] = []
        for li, line in enumerate(text.split("\n")):
            if li:
                segs.append(("\n", None))
            toks = []
            for t in self.tk.tokenize(line):
                pos = t.part_of_speech.split(",")[0]
                rd = hira(t.reading) if t.reading and t.reading != "*" else (t.surface if re.fullmatch(r"[\u3041-\u309fー]+", t.surface) else None)
                toks.append((t.surface, rd, pos, t.base_form))
            i = 0
            while i < len(toks):
                surf, rd, pos, base = toks[i]
                if pos in FUNCTION_POS or not rd:
                    segs.append((surf, None)); i += 1; continue
                done = False
                for span in range(min(4, len(toks) - i), 1, -1):
                    g = toks[i:i + span]
                    if any(not x[1] or x[2] == "記号" for x in g) or g[-1][2] in FUNCTION_POS:
                        continue
                    r = "".join(x[1] for x in g)
                    e = self.lookup(r, "".join(x[0] for x in g)) if len(r) <= self.max_len else None
                    if e:
                        segs.append((self.pick(e, mode, rng, False), r)); i += span; done = True; break
                if done:
                    continue
                if pos in INFLECTING:
                    okuri = trailing_kana(surf)
                    stem = surf[: len(surf) - len(okuri)]
                    if stem and has_kanji(stem) and rd.endswith(hira(okuri)) and base.startswith(stem):
                        stem_r = rd[: len(rd) - len(okuri)]
                        e = self.lookup(stem_r + base[len(stem):], base)
                        if e:
                            segs.append((self.pick(e, mode, rng, True), stem_r))
                            if okuri:
                                segs.append((okuri, None))
                            i += 1
                            continue
                e = self.lookup(rd, surf)
                segs.append((self.pick(e, mode, rng, False), rd) if e else (surf, None))
                i += 1
        return "".join(self.fmt(t, r, fmt) for t, r in segs)

    @staticmethod
    def pick(e: dict, mode: str, rng: random.Random, single: bool) -> str:
        lst = e["spiritual"] if mode == "spiritual" else e["dark"]
        lst = lst or e["dark"] or e["spiritual"]
        if single:
            one = [w for w in lst if len(w) == 1]
            lst = one or [w[0] for w in lst]
        return rng.choice(lst)

    @staticmethod
    def fmt(text: str, ruby: str | None, fmt: str) -> str:
        if ruby is None:
            return html.escape(text).replace("\n", "<br>\n") if fmt == "html" else text
        if fmt == "markdown":
            return f"{{{text}|{ruby}}}"
        if fmt == "plain":
            return f"{text}({ruby})"
        return f"<ruby>{html.escape(text)}<rp>(</rp><rt>{html.escape(ruby)}</rt><rp>)</rp></ruby>"


    def furigana(self, text: str, fmt: str = "html", scope: str = "all") -> str:
        """難読辞書の最長一致を優先し、なければ Janome、さらに 1 字なら字訓・字音。"""
        rev: dict[str, list[str]] = {}
        max_n = 1
        for key, lst in self.by_key.items():
            for e in lst:
                for w in e.get("spiritual", []) + e.get("dark", []):
                    if not w:
                        continue
                    rev.setdefault(w, [])
                    if key not in rev[w]:
                        rev[w].append(key)
                    max_n = max(max_n, len(w))

        def leading_kana(s: str) -> str:
            out = []
            for c in s:
                if not KANA.match(c):
                    break
                out.append(c)
            return "".join(out)

        def pick(keys: list[str], rest: str) -> str:
            okuri = leading_kana(rest)
            if okuri:
                for n in range(len(okuri), 0, -1):
                    sfx = okuri[:n]
                    for k in keys:
                        if len(k) > n and k.endswith(sfx):
                            return k[:-n]
            return keys[0]

        def nonjoyo(word: str) -> bool:
            return any(has_kanji(c) and c not in self.joyo for c in word)

        segs: list[tuple[str, str | None]] = []
        # 行ごとに形態素を取り、文字位置と対応させる（TypeScript 版と同じ）
        tokens: list[tuple[int, str, str | None]] = []
        pos = 0
        for li, line in enumerate(text.split("\n")):
            if li:
                tokens.append((pos, "\n", None))
                pos += 1
            for t in self.tk.tokenize(line):
                rd = hira(t.reading) if t.reading and t.reading != "*" else None
                tokens.append((pos, t.surface, rd))
                pos += len(t.surface)
        start_at = {i: (surf, rd) for i, surf, rd in tokens}

        i = 0
        ntext = len(text)
        while i < ntext:
            hit = None
            for n in range(min(max_n, ntext - i), 0, -1):
                w = text[i:i + n]
                if w in rev:
                    hit = (w, rev[w])
                    break
            if hit:
                w, keys = hit
                ruby = pick(keys, text[i + len(w):])
                segs.append((w, ruby))  # 辞書の語は常用漢字でも振る
                i += len(w)
                continue
            if i in start_at:
                surf, rd = start_at[i]
                if not has_kanji(surf):
                    segs.append((surf, None))
                elif rd and (scope == "all" or nonjoyo(surf)):
                    segs.append((surf, rd))
                elif not rd:
                    # 1 字ずつ字訓・字音
                    for c in surf:
                        rec = self.readings.get(c) or {}
                        ruby = (rec.get("kun") or rec.get("on") or [None])[0]
                        if ruby and (scope == "all" or nonjoyo(c)):
                            segs.append((c, ruby))
                        else:
                            segs.append((c, None))
                else:
                    segs.append((surf, None))
                i += len(surf)
                continue
            segs.append((text[i], None))
            i += 1
        return "".join(self.fmt(t, r, fmt) for t, r in segs)
