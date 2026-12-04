// scrape_utaten.py が集めた (漢字, ふりがな) の組を、kuromoji の自然な読みと比べて印を付ける。
// 使い方: node tools/dictgen/utaten/natural.mjs <rawフォルダ> <キー...>
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const kuromoji = (await import(path.join(root, "node_modules/kuromoji/src/kuromoji.js"))).default;
const [rawDir, ...keys] = process.argv.slice(2);
const k2h = s => s.replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
const hasKanji = s => /[\u4e00-\u9fff々〆]/.test(s);
const tk = await new Promise((res, rej) => kuromoji.builder({ dicPath: path.join(root, "node_modules/kuromoji/dict/") }).build((e, t) => e ? rej(e) : res(t)));
const reading = s => k2h(tk.tokenize(s).map(t => t.reading && t.reading !== "*" ? t.reading : t.surface_form).join(""));
const SUFFIX = ["う", "る", "く", "む", "ぶ", "す", "ぐ", "ぬ", "つ", "い", "しい", "み", "り", "れ", "き", "け", "げ", "え", "ぎ", "じ"];
for (const k of keys) {
  const songs = JSON.parse(fs.readFileSync(path.join(rawDir, `raw_${k}.json`), "utf8"));
  const map = new Map();
  for (const s of songs) for (const [rb, rt0] of s.pairs) {
    const rt = rt0.trim();
    if (!rb || !rt || !hasKanji(rb)) continue;
    const key = rb + "\t" + rt;
    let e = map.get(key);
    if (!e) {
      const nat = reading(rb);
      const toks = tk.tokenize(rb).length;
      const rtH = k2h(rt).replace(/ー/g, "");
      const stem = rtH.length >= 1 && SUFFIX.some(sf => { const r = reading(rb + sf); return r.startsWith(rtH) && r.length > rtH.length && r.length <= rtH.length + 2; });
      e = { rb, rt, nat, toks, stem, songs: [] };
      map.set(key, e);
    }
    if (!e.songs.some(x => x.url === s.url)) e.songs.push({ title: s.title, url: s.url });
  }
  fs.writeFileSync(path.join(rawDir, `nat_${k}.json`), JSON.stringify([...map.values()]));
  console.log(k, map.size);
}
