import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createTokenizer, Dictionary, obfuscate, DEFAULT_OPTIONS, type Options } from "../src/core";

const data = JSON.parse(readFileSync(new URL("../public/data/dictionary.json", import.meta.url), "utf8"));
const diva = JSON.parse(readFileSync(new URL("../public/data/diva.json", import.meta.url), "utf8"));
data.diva = diva.pairs;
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

const furi = (t: string, extra: Partial<Options> = {}) =>
  obfuscate(t, tk, dict, { ...DEFAULT_OPTIONS, task: "furigana", format: "plain", ...extra }).output;

const seikan = furi("星漢");
if (!seikan.includes("星漢(よぞら)")) { console.error("難読辞書の逆引きが効いていない: " + seikan); fail++; }
const kenkon = furi("乾坤の曦");
if (!kenkon.includes("乾坤(せかい)") || !kenkon.includes("曦(ひかり)") && !kenkon.includes("曦(ひ")) {
  console.error("長い語の一致か字の読みが期待と違う: " + kenkon); fail++;
}
// 乾坤は「けんこん」ではなく「せかい」
if (kenkon.includes("けん")) { console.error("短い読みが長い語に勝っている: " + kenkon); fail++; }

const lucky = furi("美しい世界");
if (!lucky.includes("美(うつく)しい") && !lucky.includes("美しい(うつくしい)")) {
  console.error("形態素解析のふりがなが期待と違う: " + lucky); fail++;
}

const all = furi("東京の曦", { rubyScope: "all" });
const rare = furi("東京の曦", { rubyScope: "nonjoyo" });
if (!all.includes("東") || !all.includes("曦")) { console.error("すべての漢字にルビが付いていない: " + all); fail++; }
if (rare.includes("東(") || rare.includes("京(")) { console.error("常用漢字にもルビが付いている: " + rare); fail++; }
if (!rare.includes("曦(")) { console.error("常用外の字にルビが付いていない: " + rare); fail++; }

const md = obfuscate("星漢", tk, dict, { ...DEFAULT_OPTIONS, task: "furigana", format: "markdown" }).output;
if (md !== "{星漢|よぞら}") { console.error("Markdown 形式が期待と違う: " + md); fail++; }
const html = obfuscate("星漢", tk, dict, { ...DEFAULT_OPTIONS, task: "furigana", format: "html" }).output;
if (!html.includes("<ruby>") || !html.includes("よぞら")) { console.error("HTML 形式が期待と違う: " + html); fail++; }

const ob = obfuscate("夜空に輝く星よ", tk, dict, { ...DEFAULT_OPTIONS, format: "plain", seed: "round" }).output;
const stripped = ob.replace(/\([^)]*\)/g, "");
const back = furi(stripped);
if (!back.includes("天漢(よぞら)") && !back.includes("(よぞら)")) {
  console.error("難読化の結果を戻したときに読みが付かない: " + ob + " => " + back); fail++;
}
if (!/耀\(かがや\)く/.test(back) && !/耀\([^)]+\)く/.test(back)) {
  console.error("送り仮名付きの難読字の読みが期待と違う: " + back); fail++;
}
console.log("--- furigana ---\n" + seikan + "\n" + kenkon + "\n" + lucky + "\nall " + all + "\nrare " + rare + "\nroundtrip " + ob + " => " + back);


const divaOpts: Options = { ...DEFAULT_OPTIONS, mode: "diva", format: "plain", seed: "test", consistent: true, yomase: "kata" };
const d1 = obfuscate("さだめ", tk, dict, divaOpts).output;
if (!/^.+\(サダメ\)$/.test(d1)) { console.error("読みから読ませの組にならない: " + d1); fail++; }
const d2 = obfuscate("サダメ", tk, dict, divaOpts).output;
if (!/^.+\(サダメ\)$/.test(d2)) { console.error("カタカナの読みから組にならない: " + d2); fail++; }
const d3 = obfuscate("運命", tk, dict, divaOpts).output;
if (!/^運命\([\u30a1-\u30fc]+\)$/.test(d3)) { console.error("表記にカタカナルビが付かない: " + d3); fail++; }
const d4 = obfuscate("運命と人生と旋律", tk, dict, divaOpts).output;
if (!/運命\([\u30a1-\u30fc]+\)/.test(d4) || !/人生\([\u30a1-\u30fc]+\)/.test(d4) || !/旋律\(メロ[\u30a1-\u30fc]+\)/.test(d4)) {
  console.error("複数語の読ませ変換が期待と違う: " + d4); fail++;
}
const nl = obfuscate("あ\nさだめ", tk, dict, divaOpts).output;
if (!nl.includes("\n")) { console.error("読ませ変換で改行が消えた: " + JSON.stringify(nl)); fail++; }
const hiraOpts: Options = { ...divaOpts, yomase: "hira" };
const h1 = obfuscate("運命と生命と永遠", tk, dict, hiraOpts).output;
if (!/運命\([\u3041-\u3096ー]+\)/.test(h1) || !/生命\([\u3041-\u3096ー]+\)/.test(h1) || !/永遠\([\u3041-\u3096ー]+\)/.test(h1)) { console.error("ひらがなの当て読みが付かない: " + h1); fail++; }
if (/\([\u30a1-\u30fc]+\)/.test(h1)) { console.error("ひらがな指定なのにカタカナ読みが混ざった: " + h1); fail++; }
const h2 = obfuscate("いのちのさだめ", tk, dict, hiraOpts).output;
if (!/^.+\(いのち\)の.+\(さだめ\)$/.test(h2)) { console.error("ひらがなの読みから当て字にならない: " + h2); fail++; }
const h3 = obfuscate("ときがすぎる", tk, dict, hiraOpts).output;
if (h3.includes("(")) { console.error("短いひらがなの読みまで置き換えている: " + h3); fail++; }
const a1 = obfuscate("運命と旋律", tk, dict, { ...divaOpts, yomase: "all" }).output;
if (!/運命\(.+\)と旋律\(.+\)/.test(a1)) { console.error("どちらも指定で組にならない: " + a1); fail++; }
const k1 = furi("蒼穹の運命を超えて", { yomase: "all" });
if (!k1.includes("蒼穹(そら)") || !/運命\((さだめ|サダメ)\)/.test(k1)) { console.error("ふりがなの逆引きに読ませ辞書が使われない: " + k1); fail++; }
const k2 = furi("運命を超えて", { yomase: "kata" });
if (!/運命\([\u30a1-\u30fc]+\)/.test(k2)) { console.error("カタカナ指定で運命の読みがカタカナにならない: " + k2); fail++; }
const k3 = furi("運命を超えて", { yomase: "off" });
if (!k3.includes("運命(うんめい)")) { console.error("使わない指定で普通の読みにならない: " + k3); fail++; }
const k4 = furi("泡沫の天鵞絨と蒼穹");
if (!k4.includes("泡沫(うたかた)") || !/天鵞絨\((ビロード|びろーど)\)/.test(k4) || !k4.includes("蒼穹(そら)")) { console.error("新しい出典の組がふりがなに使われない: " + k4); fail++; }
console.log("--- yomase ---\n" + [d1, d3, d4, h1, h2, h3, a1, k1, k2, k3, k4].join("\n"));

console.log(fail ? `失敗 ${fail}` : "すべて通過");
process.exit(fail ? 1 : 0);
