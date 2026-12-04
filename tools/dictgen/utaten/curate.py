#!/usr/bin/env python3
"""natural.mjs の出力から「読ませ」の語と読みの組だけを選び、data/seed/yomase-utaten.tsv に書く。
歌詞本文は一切扱わない（語・読み・曲名・出典URLだけ）。
使い方: uv run python tools/dictgen/utaten/curate.py <rawフォルダ>
"""
from __future__ import annotations
import functools, json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
RAW = Path(sys.argv[1])
OUT = ROOT / "data" / "seed" / "yomase-utaten.tsv"
ARTISTS = {  # キー: (表示名, UtaTen の一覧ページ)  ※表示名はデータ出典メモ専用
    "sh": ("Sound Horizon", "https://utaten.com/artist/lyric/3568/"),
    "ali": ("ALI PROJECT", "https://utaten.com/artist/lyric/2196/"),
    "angela": ("angela", "https://utaten.com/artist/lyric/8875/"),
    "ayane": ("彩音", "https://utaten.com/artist/lyric/2732/"),
    "frip": ("fripSide", "https://utaten.com/artist/lyric/6881/"),
    "garn": ("GARNiDELiA", "https://utaten.com/artist/lyric/9671/"),
    "kal": ("Kalafina", "https://utaten.com/artist/lyric/5086/"),
    "yousei": ("妖精帝國", "https://utaten.com/artist/lyric/6029/"),
}
D = json.loads((ROOT / "public" / "data" / "dictionary.json").read_text(encoding="utf8"))["readings"]
KAN = re.compile(r"[\u4e00-\u9fff々〆]")
ALL_KATA = re.compile(r"^[\u30a1-\u30fc・]+$")
ALL_HIRA = re.compile(r"^[\u3041-\u3096ー]+$")


def k2h(s: str) -> str:
    return "".join(chr(ord(c) - 0x60) if "\u30a1" <= c <= "\u30f6" else c for c in s)


def variants(r: str) -> set[str]:
    out = {r}
    v = dict(zip("かきくけこさしすせそたちつてとはひふへほ", "がぎぐげござじずぜぞだぢづでどばびぶべぼ"))
    out.add(v.get(r[0], r[0]) + r[1:])
    if r[0] in "はひふへほ":
        out.add(dict(zip("はひふへほ", "ぱぴぷぺぽ"))[r[0]] + r[1:])
    if r[-1] in "ちつくき":
        out.add(r[:-1] + "っ")
    return out


@functools.lru_cache(None)
def charreads(c: str) -> frozenset[str]:
    e = D.get(c)
    s: set[str] = set()
    if e:
        for r in e.get("on", []) + e.get("kun", []):
            r = k2h(r).replace(".", "").replace("-", "")
            if not r:
                continue
            for n in range(1, len(r) + 1):
                s |= variants(r[:n])
            if r.endswith("う"):
                s.add(r[:-1])
    return frozenset(s)


def composable(word: str, rt: str) -> bool:
    rt = k2h(rt).replace("ー", "")
    n = len(word)

    @functools.lru_cache(None)
    def go(i: int, j: int) -> bool:
        if i == n:
            return j == len(rt)
        c = word[i - 1] if word[i] == "々" and i > 0 else word[i]
        if not KAN.match(c):
            return j < len(rt) and rt[j] == k2h(c) and go(i + 1, j + 1)
        return any(rt.startswith(r.replace("ー", ""), j) and go(i + 1, j + len(r.replace("ー", ""))) for r in charreads(c))

    return go(0, 0)


# 普通の読みそのものなので載せない（形態素解析が取り違えるだけの語）
DENY = {("二人", "ふたり"), ("一人", "ひとり"), ("誰一人", "だれひとり"), ("其処", "そこ"), ("其所", "そこ"), ("此所", "ここ"),
        ("此方", "こちら"), ("如何", "いかが"), ("何所", "どこ"), ("何方", "どっち"), ("街中", "まちじゅう"), ("身体中", "からだじゅう"),
        ("体中", "からだじゅう"), ("他人事", "ひとごと"), ("国中", "くにじゅう"), ("部屋中", "へやじゅう")}


# 送り仮名の手前で切れている読み（辞書形にすると普通の読みになるもの）
STEMS = {"さまよ", "くちづ", "たゆた", "めざ", "よこたわ", "ひから", "くちずさ", "うろた", "ためら", "ひれふ", "はびこ", "まどろ", "ほほえ",
         "はばた", "つまび", "うぬぼ", "こざか", "たやす", "おわ", "わか", "かな", "まわ", "うま", "おい", "きまぐ", "けだる", "たそが",
         "さすら", "あおざ", "ぬか", "あとずさ", "ほほそ", "なだ", "おか", "ふさわ", "くすぶ", "あぐ", "まぶ", "ぬく", "あらが", "つく",
         "なりふ", "いぬ", "おちぶ", "よりそ", "きよ", "かわ", "はや", "くす", "ゆずり", "ほどき", "いぶ", "ほど", "うつ", "あか"}


# 送り仮名ごと隣の語まで一続きになっていたり、普通の読みだったりして「読ませ」ではないと目で確かめた語（ひらがなの読みの場合）
DENY_HIRA = set("今全 存在全 明日枯 身体駆 肉体朽 肉体眠 皆甘 花弁数 蓮咲 杯飲 盃飲 二人手 今此処 昨日失 精神満 雄鶏羽 人命 何故愚 青剣輝 霎時施 霞始靆 菖蒲華 直火焼 中泥 中傷 一人旅 唯一人 孤濁 中君 可哀 口脣 三線 台詞 神輿 今日中 明後日 幾何 河原 百合 稲妻 逢魔 桜吹雪 黄金色 黄金 他愛 偽愛 記憶 躊躇 羽化 火傷 刺青 痘痕 足音 都市 兄妹 雪煙 二人 一人".split())
DENY_RT = {"えいあん", "きく", "ぼつごご", "いっし", "ひとりれつ", "ひとりと"}


def keep(e: dict) -> bool:
    rb, rt = e["rb"], e["rt"]
    if re.search(r"[0-9０-９A-Za-zＡ-Ｚａ-ｚ\s　※《》()（）]", rb) or re.search(r"[0-9A-Za-z\s]", rt):
        return False
    kata = bool(ALL_KATA.match(rt))
    hira = bool(ALL_HIRA.match(rt))
    if not (kata or hira):
        return False
    if (rb, rt) in DENY:
        return False
    if re.search(r"[^\u3041-\u3096\u30a1-\u30fa\u30fc\u4e00-\u9fff々〆ヶ・]", rb):
        return False
    rb_kana = bool(re.search(r"[\u3041-\u3096\u30a1-\u30fc]", rb))
    kanji_n = len(KAN.findall(rb))
    if kata:
        if re.search(r"[\u30a1-\u30fc]$", rb):
            return False
        if rb_kana and (len(rb) > 5 or kanji_n < 1):
            return False
        if len(rb) > 6:
            return False
        if k2h(rt) == e["nat"]:
            return False
    else:
        if rb_kana or len(rb) < 2:
            return False
        if len(rb) > 4 or (len(rb) == 4 and e["toks"] > 1):
            return False
        if rb in DENY_HIRA or rt in DENY_RT or (len(rb) >= 3 and e["toks"] >= 2):
            return False
        if e["stem"] or rt in STEMS or len(rt) < len(rb) or rb[-1] in "塗重列取無見忘解出":
            return False
        if k2h(rt) == e["nat"]:
            return False
        if composable(rb, rt):
            return False
    return True


def main() -> None:
    lines = [
        "# 読ませ歌詞の単語帳（語・読み・曲名・出典だけ。歌詞本文は含まない）",
        "# 出典: UtaTen（https://utaten.com/）の各曲ページに載っているふりがな表記から、語と読みの組だけを抜き出した。",
        "#   一覧: " + " / ".join(f"{name} {url}" for name, url in ARTISTS.values()),
        "# 選び方: 形態素解析（kuromoji）が自然に読む語と違う読みだけを残し、送り仮名の途中で切れた読みと普通の漢字の読みは外した。",
        "# 列: 語\t読み\t曲名\t出典の曲ページ\t出典アーティスト（データ出典メモ。画面には出さない）\t調べた曲のうち載っていた曲数",
    ]
    counts: dict[str, int] = {}
    rows: list[tuple] = []
    for key, (name, _) in ARTISTS.items():
        f = RAW / f"nat_{key}.json"
        if not f.exists():
            continue
        n = 0
        for e in json.loads(f.read_text(encoding="utf8")):
            if not keep(e):
                continue
            n += 1
            for s in e["songs"][:3]:
                rows.append((e["rb"], e["rt"], s["title"], s["url"], name, str(len(e["songs"]))))
        counts[name] = n
    rows.sort(key=lambda r: (r[4], r[0], r[1], r[2]))
    for r in rows:
        lines.append("\t".join(x.replace("\t", " ") for x in r))
    OUT.write_text("\n".join(lines) + "\n", encoding="utf8")
    print(json.dumps(counts, ensure_ascii=False), "行", len(rows))


if __name__ == "__main__":
    main()
