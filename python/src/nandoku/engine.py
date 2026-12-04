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


def kata(s: str) -> str:
    return "".join(chr(ord(c) + 0x60) if "\u3041" <= c <= "\u3096" else c for c in s)


def norm_diva(s: str) -> str:
    return hira(s).strip().casefold()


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
        self.diva_word: dict[str, list[dict]] = {}
        self.diva_key: dict[str, list[dict]] = {}
        self.max_diva_word = 1
        self.max_diva_key = 1
        diva_path = Path(dict_path or default_dictionary()).with_name("diva.json")
        pairs = list(data.get("diva") or [])
        if diva_path.exists():
            extra = json.loads(diva_path.read_text(encoding="utf8"))
            pairs = extra.get("pairs") or pairs
        def only_kana(s: str) -> bool:
            return bool(s) and all(("\u3041" <= c <= "\u3096") or ("\u30a1" <= c <= "\u30f6") or c in "ー・" for c in s)
        def style_of(p: dict) -> str:
            if p.get("style") in ("kata", "hira"):
                return p["style"]
            rd = p.get("reading") or ""
            return "hira" if rd and all(("\u3041" <= c <= "\u3096") or c == "ー" for c in rd) else "kata"
        def sort_key(p: dict):
            return (-int(p.get("weight") or 1), 0 if only_kana(p.get("reading") or "") else 1, -len(p.get("reading") or ""), p.get("reading") or "")
        self.style_of = style_of
        for p0 in pairs:
            w, rd = p0.get("word") or "", p0.get("reading") or ""
            if not w or not rd:
                continue
            self.diva_word.setdefault(w, []).append(p0)
            self.max_diva_word = max(self.max_diva_word, len(w))
            for k in [rd, *(p0.get("keys") or [])]:
                nk = norm_diva(k)
                # 1 字の読みは引かない。ひらがなの当て読みは 3 字以上の読みだけ引く（短い読みは表記側から引く）
                if len(nk) < 2 or (style_of(p0) == "hira" and len(nk) < 3):
                    continue
                lst = self.diva_key.setdefault(nk, [])
                if p0 not in lst:
                    lst.append(p0)
                self.max_diva_key = max(self.max_diva_key, len(nk))
        for w, lst in self.diva_word.items():
            lst.sort(key=sort_key)
        for k, lst in self.diva_key.items():
            lst.sort(key=sort_key)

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

    def _by_style(self, lst, style: str):
        if not lst or style in ("all", "off"):
            return lst
        out = [p for p in lst if self.style_of(p) == style]
        return out or None

    def convert(self, text: str, mode: str = "spiritual", fmt: str = "html", seed: str | None = None, yomase: str = "all") -> str:
        if mode == "diva":
            return self.convert_diva(text, fmt, seed, yomase)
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



    def convert_diva(self, text: str, fmt: str = "html", seed: str | None = None, yomase: str = "all") -> str:
        rng = random.Random(int(hashlib.sha256(seed.encode()).hexdigest(), 16) if seed is not None else None)
        segs: list[tuple[str, str | None]] = []
        i = 0
        n = len(text)
        while i < n:
            word_hit = None
            for L in range(min(self.max_diva_word, n - i), 0, -1):
                w = text[i:i + L]
                lst = self._by_style(self.diva_word.get(w), yomase)
                if lst:
                    word_hit = (L, lst, "dw:" + w)
                    break
            key_hit = None
            start_L = (word_hit[0] + 1) if word_hit else 1
            for L in range(min(self.max_diva_key, n - i), start_L - 1, -1):
                if L < start_L:
                    break
                w = text[i:i + L]
                if w[:1].isspace() or w[-1:].isspace():
                    continue  # 改行や空白をまたいだ読みは引かない（strip で改行を食うため）
                lst = self._by_style(self.diva_key.get(norm_diva(w)), yomase)
                if lst:
                    key_hit = (L, lst, "dk:" + norm_diva(w))
                    break
            hit = key_hit if (key_hit and (not word_hit or key_hit[0] > word_hit[0])) else word_hit
            if hit:
                L, lst, salt = hit
                if seed is not None:
                    pair = lst[int(hashlib.sha256((seed + "\0" + salt).encode()).hexdigest(), 16) % len(lst)]
                else:
                    pair = rng.choice(lst)
                segs.append((pair["word"], pair["reading"]))
                i += L
                continue
            segs.append((text[i], None))
            i += 1
        return "".join(self.fmt(a, b, fmt) for a, b in segs)

    def furigana(self, text: str, fmt: str = "html", scope: str = "all", yomase: str = "all") -> str:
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
            for n in range(min(0 if yomase == "off" else self.max_diva_word, ntext - i), 0, -1):
                w = text[i:i + n]
                lst = self._by_style(self.diva_word.get(w), yomase) if n >= 2 else None
                lst = [p for p in (lst or []) if int(p.get("weight") or 2) >= 2]
                if lst:
                    hit = (w, [p["reading"] for p in lst])
                    break
            if not hit:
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
