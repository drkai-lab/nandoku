# /// script
# requires-python = ">=3.11"
# ///
"""Unihan を使ってテーマ辞書を検証・拡充し、public/data/dictionary.json を作る。

使い方: uv run tools/dictgen/build_dict.py [--unihan <Unihan を展開したフォルダ>]
--unihan を省くと tools/dictgen/unihan/ に最新の Unihan.zip を取ってきて使う。
"""
import argparse, collections, datetime, json, pathlib, re, sys, unicodedata

ROOT = pathlib.Path(__file__).resolve().parents[2]
FILES = ["Unihan_Variants.txt", "Unihan_Readings.txt", "Unihan_OtherMappings.txt", "Unihan_IRGSources.txt"]
KEEP = {"kDefinition", "kJapaneseOn", "kJapaneseKun", "kJapanese", "kJis0", "kJIS0213", "kZVariant",
        "kSemanticVariant", "kIRG_JSource", "kJoyoKanji", "kJinmeiyoKanji", "kUnihanCore2020", "kTraditionalVariant"}

def load(unihan_dir):
    d = collections.defaultdict(dict)
    for f in FILES:
        for line in open(pathlib.Path(unihan_dir) / f, encoding="utf8"):
            if line.startswith("#") or not line.strip():
                continue
            cp, k, v = line.rstrip("\n").split("\t", 2)
            if k in KEEP:
                d[chr(int(cp[2:], 16))][k] = v
            elif k.startswith("kIRG_"):
                d[chr(int(cp[2:], 16))].setdefault("_irg", 1)
    return d

def is_compat(c):
    o = ord(c)
    return 0xF900 <= o <= 0xFAFF or 0x2F800 <= o <= 0x2FA1F

def block(c):
    o = ord(c)
    if 0x4E00 <= o <= 0x9FFF: return "uro"
    if 0x3400 <= o <= 0x4DBF: return "extA"
    if 0x20000 <= o <= 0x2A6DF: return "extB"
    if 0x2A700 <= o <= 0x2EE5F: return "extC-I"
    if 0x30000 <= o <= 0x323AF: return "extG-H"
    if 0x31350 <= o <= 0x3347F: return "extG-J"
    return "other"

def tier(c, u):
    x = u.get(c, {})
    if "kJoyoKanji" in x: return "joyo"
    if "kJis0" in x:
        return "jis1" if int(x["kJis0"][:2]) <= 47 else "jis2"
    if "kJIS0213" in x:
        return "jis3" if x["kJIS0213"].startswith("1,") else "jis4"
    b = block(c)
    if b == "uro": return "unicode"
    return "ext"

def variants_of(c, u):
    out = []
    for k in ("kZVariant", "kSemanticVariant"):
        for tok in u.get(c, {}).get(k, "").split():
            cp = tok.split("<")[0]
            if cp.startswith("U+"):
                v = chr(int(cp[2:], 16))
                vx = u.get(v, {})
                simplified = "kTraditionalVariant" in vx and not ("kJis0" in vx or "kJIS0213" in vx)
                if v != c and v in u and not is_compat(v) and not simplified:
                    out.append(v)
    return out

def on_overlap(a, b, u):
    oa = set(u.get(a, {}).get("kJapaneseOn", "").split())
    ob = set(u.get(b, {}).get("kJapaneseOn", "").split())
    return not oa or not ob or bool(oa & ob)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--unihan", default=None)
    ap.add_argument("--out", default=str(ROOT / "public" / "data" / "dictionary.json"))
    a = ap.parse_args()
    if not a.unihan:
        a.unihan = str(ROOT / "tools" / "dictgen" / "unihan")
        if not (pathlib.Path(a.unihan) / "Unihan_Readings.txt").exists():
            import io, urllib.request, zipfile
            print("Unihan.zip を取得しています…", file=sys.stderr)
            raw = urllib.request.urlopen("https://www.unicode.org/Public/UCD/latest/ucd/Unihan.zip").read()
            zipfile.ZipFile(io.BytesIO(raw)).extractall(a.unihan)
    u = load(a.unihan)
    warnings = []

    def valid_word(w):
        for c in w:
            if c not in u or is_compat(c) or unicodedata.category(c) != "Lo":
                return False
        return True

    # 意味語で引く希少字の索引（JIS第3・第4水準、拡張領域、日本の典拠を持つ字）
    rare = []
    for c, x in u.items():
        if "kDefinition" not in x or is_compat(c):
            continue
        t = tier(c, u)
        if t in ("joyo", "jis1", "jis2"):
            continue
        if "kIRG_JSource" not in x and t not in ("jis3", "jis4"):
            continue
        senses = [s.strip().lower() for s in x["kDefinition"].split(";")][:2]
        rare.append((c, t, senses))
    BAD = re.compile(r"surname|place name|name of|province|county|river in|mountain in|personal name|kind of|species|wind about|disease|scold|revile|abuse|\(cant\.\)|\(coll\.\)|loan word|used in")
    pref = {"jis3": 0, "jis4": 1, "unicode": 2, "ext": 3}

    def find_by_kw(kws, exclude, limit=3):
        hits = []
        for kw in kws:
            pat = re.compile(r"(^|[\s,(])" + re.escape(kw.lower()) + r"($|[\s,).])")
            for c, t, senses in rare:
                if c in exclude:
                    continue
                first = senses[0]
                if not pat.search(first):
                    continue
                # 地名・人名・動植物名・簡体字は外す
                if BAD.search(" ".join(senses)) or "kTraditionalVariant" in u[c]:
                    continue
                hits.append((not first.startswith(kw.lower()), pref[t], len(first), ord(c), c))
        hits.sort()
        out = []
        for h in hits:
            if h[-1] not in out:
                out.append(h[-1])
            if len(out) >= limit:
                break
        return out

    entries = []
    used = set()
    for ln, line in enumerate(open(ROOT / "data/seed/themes.tsv", encoding="utf8"), 1):
        if line.startswith("#") or not line.strip():
            continue
        cols = line.rstrip("\n").split("\t") + [""] * 6
        keyspec, note, sp, dk, kws, kwd = cols[:6]
        key, _, surf = keyspec.partition("@")
        match = [s for s in surf.split(",") if s]
        def clean(field):
            ws = []
            for w in field.split():
                if valid_word(w):
                    if w not in ws: ws.append(w)
                else:
                    warnings.append(f"{ln}: 未登録または互換漢字を含むため除外: {w}")
            return ws
        spw, dkw = clean(sp), clean(dk)
        auto_sp = find_by_kw([k for k in kws.split("|") if k], set("".join(spw + dkw))) if kws else []
        auto_dk = find_by_kw([k for k in kwd.split("|") if k], set("".join(spw + dkw + auto_sp))) if kwd else []
        if not spw and not dkw:
            warnings.append(f"{ln}: 候補なし {key}")
            continue
        e = {"key": key, "note": note, "spiritual": spw + auto_sp, "dark": dkw + auto_dk}
        if match: e["match"] = match
        if auto_sp or auto_dk: e["auto"] = auto_sp + auto_dk
        entries.append(e)
        for w in e["spiritual"] + e["dark"]:
            used.update(w)

    # 異体字レイヤー（辞書にない漢字を「旧字・異体字」へ置き換える）
    variants = collections.defaultdict(list)
    for line in open(ROOT / "data/seed/kyujitai.txt", encoding="utf8"):
        if line.startswith("#"):
            continue
        for pair in line.split():
            if len(pair) != 2:
                continue
            s, k = pair
            if k in u and not is_compat(k) and on_overlap(s, k, u):
                if k not in variants[s]: variants[s].append(k)
            else:
                warnings.append(f"旧字体の組を除外: {pair}")
    for c, x in u.items():
        if not ("kJis0" in x or "kJIS0213" in x):
            continue
        for v in variants_of(c, u):
            if on_overlap(c, v, u) and v not in variants[c]:
                variants[c].append(v)
    variants = {k: v[:6] for k, v in variants.items() if v}
    for vs in variants.values():
        used.update(vs)
    used.update(variants.keys())

    chars = {}
    for c in sorted(used):
        x = u.get(c, {})
        info = {"tier": tier(c, u), "block": block(c)}
        if "kDefinition" in x: info["def"] = x["kDefinition"]
        if "kJapanese" in x: info["ja"] = x["kJapanese"]
        chars[c] = info

    out = {
        "format": "nandoku-dictionary/1",
        "generated": datetime.date.today().isoformat(),
        "source": "Unicode Unihan Database (" + "18.0" + ") + 手作業のテーマ辞書",
        "entries": entries,
        "variants": variants,
        "chars": chars,
    }
    p = pathlib.Path(a.out)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    tiers = collections.Counter(chars[c]["tier"] for c in chars)
    cand = {c for e in entries for w in e["spiritual"] + e["dark"] for c in w}
    print(json.dumps({"readings": len(entries), "candidate_chars": len(cand), "variant_bases": len(variants),
                      "chars_total": len(chars), "tiers": tiers, "size_kb": p.stat().st_size // 1024}, ensure_ascii=False))
    (ROOT / "data" / "build-warnings.txt").write_text("\n".join(warnings) + "\n", encoding="utf8")
    print(f"警告 {len(warnings)} 件 -> data/build-warnings.txt", file=sys.stderr)

if __name__ == "__main__":
    main()
