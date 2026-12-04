import { Dictionary } from "./dictionary";
import { hasKanji, normalizeDivaKey } from "./kana";
import { makePicker, type Picker } from "./rng";
import type { Options, Segment, Token } from "./types";
import { alignReading, isKanjiChar } from "./kana";

/**
 * 読ませ歌詞モード（旧・歌姫モード）: 読み（さだめ／サダメ）や表記（運命）を、漢字＋カタカナルビにする。
 * 最長一致。同じ読み・同じ表記に複数の組があれば、シードに従って選ぶ。
 */
export function convertDiva(
  text: string,
  tokens: Token[],
  dict: Dictionary,
  opts: Options,
  pick: Picker = makePicker(opts.seed, opts.consistent),
): Segment[] {
  const chars = [...text];
  const starts: Token[] = new Array(chars.length);
  let pos = 0;
  for (const t of tokens) {
    const n = [...t.surface].length;
    if (pos < chars.length) starts[pos] = t;
    pos += n;
  }
  const out: Segment[] = [];
  const style = opts.yomase ?? "all";
  let i = 0;
  while (i < chars.length) {
    let best: { n: number; pairs: DivaHit; salt: string } | null = null;
    const maxW = Math.min(dict.maxDivaWordLen, chars.length - i);
    for (let n = maxW; n >= 1; n--) {
      const w = chars.slice(i, i + n).join("");
      const list = dict.lookupDivaWord(w, style);
      if (list?.length) {
        best = { n, pairs: list, salt: "dw:" + w };
        break;
      }
    }
    const maxK = Math.min(dict.maxDivaKeyLen, chars.length - i);
    for (let n = maxK; n >= (best ? best.n + 1 : 1); n--) {
      const w = chars.slice(i, i + n).join("");
      if (/^\s|\s$/.test(w)) continue; // 改行や空白をまたいだ読みは引かない（trim で改行を食うため）
      const list = dict.lookupDivaReading(w, style);
      if (list?.length) {
        best = { n, pairs: list, salt: "dk:" + normalizeDivaKey(w) };
        break;
      }
    }
    if (best) {
      const pair = pick(best.pairs, best.salt);
      const src = chars.slice(i, i + best.n).join("");
      out.push({
        text: pair.word,
        ruby: pair.reading,
        source: src,
        kind: "dict",
        note: divaNote(pair, best.pairs),
      });
      i += best.n;
      continue;
    }
    const t = starts[i];
    if (t) {
      out.push(...fallbackToken(t, dict, opts, pick));
      i += [...t.surface].length;
      continue;
    }
    out.push({ text: chars[i], kind: "plain" });
    i++;
  }
  return out;
}

type DivaHit = NonNullable<ReturnType<Dictionary["lookupDivaWord"]>>;

function divaNote(pair: DivaHit[number], all: DivaHit): string {
  const titles = (pair.titles ?? []).map((t) => "「" + t + "」").join("・");
  const base = titles ? titles + " より" : "読ませ辞書";
  const alts = all.filter((p) => p !== pair).map((p) => (p.word === pair.word ? p.reading : p.word + "／" + p.reading));
  return alts.length ? base + "（ほかに " + alts.join("・") + "）" : base;
}

function fallbackToken(t: Token, dict: Dictionary, opts: Options, pick: Picker): Segment[] {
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
          changed = true;
          return pick(vs, "v:" + c);
        })
        .join("");
      segs.push({ text, ruby: p.ruby, source: p.text, kind: changed ? "variant" : "reading" });
    } else {
      segs.push({ text: p.text, ruby: p.ruby, source: p.text, kind: "reading" });
    }
  }
  return segs;
}
