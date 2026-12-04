#!/usr/bin/env python3
"""yomase-utaten.tsv から無作為に曲ページを選び直して取りに行き、語と読みが本当にふりがな表記に載っているか確かめる。
使い方: uv run --with requests python tools/dictgen/utaten/verify_sample.py [曲ページ数]"""
import html, random, re, sys, time
from collections import defaultdict
from pathlib import Path
import requests

TSV = Path(__file__).resolve().parents[3] / "data" / "seed" / "yomase-utaten.tsv"
RB = re.compile(r'<span class="ruby"><span class="rb">(.*?)</span><span class="rt"[^>]*>(.*?)</span></span>')
by_url = defaultdict(list)
for line in TSV.read_text(encoding="utf8").splitlines():
    if not line or line.startswith("#"):
        continue
    w, r, t, u, _ = line.split("\t")
    by_url[u].append((w, r))
urls = list(by_url)
random.seed(20261204)
sample = random.sample(urls, min(int(sys.argv[1]) if len(sys.argv) > 1 else 40, len(urls)))
s = requests.Session(); s.headers["User-Agent"] = "Mozilla/5.0 (X11; Linux x86_64) nandoku-research"
ok = bad = 0
for u in sample:
    t = s.get(u, timeout=40).text
    got = {(html.unescape(re.sub("<[^>]+>", "", a)), html.unescape(re.sub("<[^>]+>", "", b)).strip()) for a, b in RB.findall(t)}
    for pair in by_url[u]:
        if pair in got: ok += 1
        else:
            bad += 1; print("見つからない:", pair, u)
    time.sleep(0.8)
print(f"曲ページ {len(sample)} 件 / 一致 {ok} / 不一致 {bad}")
