import { Dictionary } from "./dictionary";
import { alignReading, hasKanji, isKanjiChar, isKana } from "./kana";
import type { Options, Segment, Token } from "./types";

/** ふりがな付けで読ませ辞書の読みを使う条件: 公開の出典で見つかった曲数がこれ以上 */
export const FURIGANA_MIN_WEIGHT = 2;

/**
 * 難読語・当て字・読ませ漢字にひらがなのルビを振る。
 * 優先順位: 読ませ辞書の最長一致 → 難読辞書の最長一致 → 形態素解析の読み → 1 字ごとの字訓・字音。
 */
export function furiganaTokens(text: string, tokens: Token[], dict: Dictionary, opts: Options): Segment[] {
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
    let hit: { word: string; keys: string[]; noteBase: string } | null = null;
    const maxD = style === "off" ? 0 : Math.min(dict.maxDivaWordLen, chars.length - i);
    for (let n = maxD; n >= 1; n--) {
      const word = chars.slice(i, i + n).join("");
      // 1 字の語（星・月…）や、1 曲だけで見つかった読みは、ふつうの文を壊すのでふりがな付けでは使わない
      const list = n < 2 ? undefined : dict.lookupDivaWord(word, style)?.filter((p) => (p.weight ?? 2) >= FURIGANA_MIN_WEIGHT);
      if (list?.length) {
        const titles = (list[0].titles ?? []).map((x) => "「" + x + "」").join("・");
        hit = { word, keys: list.map((p) => p.reading), noteBase: titles ? titles + " より" : "読ませ辞書" };
        break;
      }
    }
    if (!hit) {
      const max = Math.min(dict.maxRevLen, chars.length - i);
      for (let n = max; n >= 1; n--) {
        const word = chars.slice(i, i + n).join("");
        const list = dict.lookupReverse(word);
        if (list?.length) {
          hit = { word, keys: list, noteBase: "難読辞書の読み" };
          break;
        }
      }
    }
    if (hit) {
      const rest = chars.slice(i + [...hit.word].length).join("");
      const picked = pickReading(hit.keys, rest);
      if (shouldRuby(hit.word, opts, dict, true)) {
        const note = hit.keys.length > 1 && hit.keys.some((k) => k !== picked.ruby && k !== picked.ruby + leadingKana(rest))
          ? hit.noteBase + "（ほかに " + hit.keys.filter((k) => k !== picked.ruby).join("・") + "）"
          : hit.noteBase;
        out.push({ text: hit.word, ruby: picked.ruby, kind: "dict", note });
      } else {
        out.push({ text: hit.word, kind: "plain" });
      }
      i += [...hit.word].length;
      continue;
    }
    const t = starts[i];
    if (t) {
      out.push(...rubyToken(t, dict, opts));
      i += [...t.surface].length;
      continue;
    }
    const c = chars[i];
    if (isKanjiChar(c)) out.push(...rubyChar(c, dict, opts));
    else out.push({ text: c, kind: "plain" });
    i++;
  }
  return mergePlain(out);
}

/** あとに続く送り仮名と合う読みを優先し、漢字側のルビだけを返す */
function pickReading(keys: string[], rest: string): { ruby: string } {
  const okuri = leadingKana(rest);
  if (okuri) {
    for (let n = okuri.length; n >= 1; n--) {
      const s = okuri.slice(0, n);
      const hit = keys.find((k) => k.length > n && k.endsWith(s));
      if (hit) return { ruby: hit.slice(0, hit.length - n) };
    }
  }
  return { ruby: keys[0] };
}

function leadingKana(s: string): string {
  const out: string[] = [];
  for (const c of [...s]) {
    if (!isKana(c)) break;
    out.push(c);
  }
  return out.join("");
}

function shouldRuby(word: string, opts: Options, dict: Dictionary, fromDict: boolean): boolean {
  if (!hasKanji(word)) return false;
  if (opts.rubyScope === "all") return true;
  if (fromDict) return true;
  return dict.hasNonJoyo(word);
}

function rubyToken(t: Token, dict: Dictionary, opts: Options): Segment[] {
  if (!hasKanji(t.surface)) return [{ text: t.surface, kind: "plain" }];
  if (t.reading) {
    return alignReading(t.surface, t.reading).map((p) => {
      if (!p.ruby || !shouldRuby(p.text, opts, dict, false)) return { text: p.text, kind: "plain" as const };
      return { text: p.text, ruby: p.ruby, kind: "reading" as const, note: "形態素解析の読み" };
    });
  }
  const segs: Segment[] = [];
  for (const c of [...t.surface]) {
    if (isKanjiChar(c)) segs.push(...rubyChar(c, dict, opts));
    else segs.push({ text: c, kind: "plain" });
  }
  return segs;
}

function rubyChar(c: string, dict: Dictionary, opts: Options): Segment[] {
  const r = dict.charReading(c);
  if (r && shouldRuby(c, opts, dict, false)) return [{ text: c, ruby: r.ruby, kind: "reading", note: r.note }];
  return [{ text: c, kind: "plain" }];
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
