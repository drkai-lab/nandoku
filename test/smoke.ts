import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createTokenizer, Dictionary, obfuscate, DEFAULT_OPTIONS, type Options } from "../src/core";

const data = JSON.parse(readFileSync(new URL("../public/data/dictionary.json", import.meta.url), "utf8"));
const dict = new Dictionary(data);
const tk = await createTokenizer(fileURLToPath(new URL("../node_modules/kuromoji/dict/", import.meta.url)) + "/");
const text = "夜空に輝く星よ、祈りの歌を響かせて\n闇の中で神は眠る。美しい世界の終わりに、光は消えていった\nひかりとやみのうた";
let fail = 0;
for (const mode of ["spiritual", "dark"] as const) {
  for (const format of ["html", "markdown", "plain"] as const) {
    const opts: Options = { ...DEFAULT_OPTIONS, mode, format, seed: "test", fallback: "variant" };
    const a = obfuscate(text, tk, dict, opts).output;
    const b = obfuscate(text, tk, dict, opts).output;
    console.log(`--- ${mode} / ${format}\n${a}`);
    if (a !== b) { console.error("シード固定なのに結果が変わった"); fail++; }
  }
}
const plain = obfuscate("祈りの歌", tk, dict, { ...DEFAULT_OPTIONS, format: "plain", seed: "x" }).output;
if (!/\(いのり\)の.+\(うた\)/.test(plain)) { console.error("基本の置き換えが期待と違う: " + plain); fail++; }
const verb = obfuscate("輝いて", tk, dict, { ...DEFAULT_OPTIONS, format: "plain", seed: "x" }).output;
if (!/\(かがや\)いて$/.test(verb)) { console.error("送り仮名の扱いが期待と違う: " + verb); fail++; }
const esc = obfuscate("<b>光</b>", tk, dict, { ...DEFAULT_OPTIONS, seed: "x" }).output;
if (esc.includes("<b>")) { console.error("HTML がエスケープされていない"); fail++; }
console.log(fail ? `失敗 ${fail}` : "すべて通過");
process.exit(fail ? 1 : 0);
