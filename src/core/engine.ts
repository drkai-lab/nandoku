import { Dictionary } from "./dictionary";
import { alignReading, hasKanji, isKanjiChar, trailingKana } from "./kana";
import { makePicker, type Picker } from "./rng";
import type { DictEntry, Options, Segment, Token } from "./types";

const FUNCTION_POS = new Set(["助詞", "助動詞", "記号", "接続詞", "感動詞", "フィラー"]);
const INFLECTING = new Set(["動詞", "形容詞"]);
const MAX_SPAN = 4;

function candidates(dict: Dictionary, e: DictEntry, opts: Options, singleOnly: boolean): string[] {
  let list = opts.mode === "spiritual" ? e.spiritual : e.dark;
  if (!list.length) list = opts.mode === "spiritual" ? e.dark : e.spiritual;
  if (singleOnly) {
    const one = list.filter((w) => [...w].length === 1);
    list = one.length ? one : list.map((w) => [...w][0]);
  }
  if (opts.rarity === "rare") {
    const rare = list.filter((w) => dict.isRare(w));
    if (rare.length) list = rare;
  }
  return list;
}

/** 動詞・形容詞を「語幹 + 送り仮名」に分け、終止形の読みを作る */
function inflection(t: Token): { stem: string; stemReading: string; okuri: string; baseKey: string } | null {
  if (!t.reading || !INFLECTING.has(t.pos)) return null;
  const okuri = trailingKana(t.surface);
  const stem = t.surface.slice(0, t.surface.length - okuri.length);
  if (!stem || !hasKanji(stem)) return null;
  const okuriH = okuri.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  if (!t.reading.endsWith(okuriH)) return null;
  const stemReading = t.reading.slice(0, t.reading.length - okuriH.length);
  const basic = t.basic && t.basic !== "*" ? t.basic : t.surface;
  if (!basic.startsWith(stem)) return null;
  const baseKey = stemReading + basic.slice(stem.length);
  return { stem, stemReading, okuri, baseKey };
}

function fallbackSegments(t: Token, dict: Dictionary, opts: Options, pick: Picker): Segment[] {
  if (opts.fallback === "none" || !t.reading || !hasKanji(t.surface)) return [{ text: t.surface, kind: "plain" }];
  const parts = alignReading(t.surface, t.reading);
  const segs: Segment[] = [];
  for (const p of parts) {
    if (!p.ruby) {
      segs.push({ text: p.text, kind: "plain" });
      continue;
    }
    if (opts.fallback === "variant") {
      let changed = false;
      const text = [...p.text]
        .map((c) => {
          const vs = isKanjiChar(c) ? dict.variants[c] : undefined;
          if (!vs || !vs.length) return c;
          let list = vs;
          if (opts.rarity === "rare") {
            const r = vs.filter((v) => dict.isRare(v));
            if (r.length) list = r;
          }
          changed = true;
          return pick(list, "v:" + c);
        })
        .join("");
      segs.push({ text, ruby: p.ruby, source: p.text, kind: changed ? "variant" : "reading" });
    } else {
      segs.push({ text: p.text, ruby: p.ruby, source: p.text, kind: "reading" });
    }
  }
  return segs;
}

/** 形態素列を辞書と照らして、置き換え済みの区切り列にする */
export function convertTokens(tokens: Token[], dict: Dictionary, opts: Options, pick: Picker = makePicker(opts.seed, opts.consistent)): Segment[] {
  const out: Segment[] = [];
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i];
    if (FUNCTION_POS.has(t.pos) || !t.reading) {
      out.push({ text: t.surface, kind: "plain" });
      i++;
      continue;
    }
    // 1) 複数の形態素をまたぐ最長一致（名詞の連なりなど）
    let done = false;
    for (let span = Math.min(MAX_SPAN, tokens.length - i); span >= 2 && !done; span--) {
      const group = tokens.slice(i, i + span);
      if (group.some((g) => !g.reading || g.pos === "記号")) continue;
      if (FUNCTION_POS.has(group[span - 1].pos)) continue;
      const reading = group.map((g) => g.reading).join("");
      const surface = group.map((g) => g.surface).join("");
      if (reading.length > dict.maxKeyLen) continue;
      const e = dict.lookup(reading, surface);
      if (e) {
        const list = candidates(dict, e, opts, false);
        if (list.length) {
          out.push({ text: pick(list, e.key), ruby: reading, source: surface, kind: "dict", note: e.note });
          i += span;
          done = true;
        }
      }
    }
    if (done) continue;
    // 2) 活用する語は語幹だけ置き換えて送り仮名を残す
    const inf = inflection(t);
    if (inf) {
      const e = dict.lookup(inf.baseKey, t.basic ?? t.surface);
      if (e) {
        const list = candidates(dict, e, opts, true);
        if (list.length) {
          out.push({ text: pick(list, e.key), ruby: inf.stemReading, source: inf.stem, kind: "dict", note: e.note });
          if (inf.okuri) out.push({ text: inf.okuri, kind: "plain" });
          i++;
          continue;
        }
      }
    }
    // 3) 一語まるごと
    const e = dict.lookup(t.reading, t.surface);
    if (e) {
      const list = candidates(dict, e, opts, false);
      if (list.length) {
        out.push({ text: pick(list, e.key), ruby: t.reading, source: t.surface, kind: "dict", note: e.note });
        i++;
        continue;
      }
    }
    out.push(...fallbackSegments(t, dict, opts, pick));
    i++;
  }
  return mergePlain(out);
}

function mergePlain(segs: Segment[]): Segment[] {
  const out: Segment[] = [];
  for (const s of segs) {
    const last = out[out.length - 1];
    if (last && s.kind === "plain" && last.kind === "plain") last.text += s.text;
    else out.push({ ...s });
  }
  return out;
}
