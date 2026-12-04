import type { CharInfo, CharReading, DictEntry, DictionaryData, DivaPair, YomaseStyle } from "./types";
import { normalizeDivaKey } from "./kana";

export class Dictionary {
  private byKey = new Map<string, DictEntry[]>();
  /** 漢字（列）→ 読み。長い語を優先して引く */
  private reverse = new Map<string, string[]>();
  readonly variants: Record<string, string[]>;
  readonly chars: Record<string, CharInfo>;
  readonly readings: Record<string, CharReading>;
  readonly joyo: Set<string>;
  readonly entries: DictEntry[];
  readonly diva: DivaPair[];
  maxKeyLen = 0;
  maxRevLen = 0;
  maxDivaWordLen = 0;
  maxDivaKeyLen = 0;
  private divaByWord = new Map<string, DivaPair[]>();
  private divaByKey = new Map<string, DivaPair[]>();

  constructor(data: DictionaryData, user: DictEntry[] = []) {
    this.variants = data.variants ?? {};
    this.chars = data.chars ?? {};
    this.readings = data.readings ?? {};
    this.joyo = new Set(data.joyo ? [...data.joyo] : []);
    const userKeys = new Set(user.map((e) => keyId(e)));
    // 利用者辞書は同じ読み（と同じ表記条件）の組み込み項目を上書きする
    this.entries = [...data.entries.filter((e) => !userKeys.has(keyId(e))), ...user.map((e) => ({ ...e, user: true }))];
    for (const e of this.entries) {
      if (!e.key) continue;
      const list = this.byKey.get(e.key) ?? [];
      list.push(e);
      this.byKey.set(e.key, list);
      this.maxKeyLen = Math.max(this.maxKeyLen, e.key.length);
    }
    // 逆引きは組み込みのあとに利用者を足し、同じ表記では利用者の読みを前に置く
    for (const e of data.entries) this.indexReverse(e, false);
    for (const e of user) this.indexReverse(e, true);
    this.diva = data.diva ?? [];
    this.indexDiva(this.diva);
  }

  private indexDiva(pairs: DivaPair[]) {
    for (const p of pairs) {
      if (!p.word || !p.reading) continue;
      const wl = this.divaByWord.get(p.word) ?? [];
      wl.push(p);
      this.divaByWord.set(p.word, wl);
      this.maxDivaWordLen = Math.max(this.maxDivaWordLen, [...p.word].length);
      const keys = new Set<string>();
      for (const k of [p.reading, ...(p.keys ?? [])]) {
        const n = normalizeDivaKey(k);
        if (n) keys.add(n);
      }
      for (const k of keys) {
        // 1 字の読みは普通の文を壊すので引かない。ひらがなの当て読みは 3 字以上の読みだけ引く（短い読みは表記側から引く）
        const kn = [...k].length;
        if (kn < 2 || (styleOf(p) === "hira" && kn < 3)) continue;
        const kl = this.divaByKey.get(k) ?? [];
        if (!kl.includes(p)) kl.push(p);
        this.divaByKey.set(k, kl);
        this.maxDivaKeyLen = Math.max(this.maxDivaKeyLen, [...k].length);
      }
    }
    for (const [w, list] of this.divaByWord) this.divaByWord.set(w, sortDiva(list));
    for (const [k, list] of this.divaByKey) this.divaByKey.set(k, sortDiva(list));
  }

  lookupDivaWord(word: string, style: YomaseStyle = "all"): DivaPair[] | undefined {
    return pickStyle(this.divaByWord.get(word), style);
  }

  lookupDivaReading(s: string, style: YomaseStyle = "all"): DivaPair[] | undefined {
    return pickStyle(this.divaByKey.get(normalizeDivaKey(s)), style);
  }

  private indexReverse(e: DictEntry, front: boolean) {
    if (!e.key) return;
    for (const w of [...(e.spiritual ?? []), ...(e.dark ?? [])]) {
      if (!w) continue;
      const list = this.reverse.get(w) ?? [];
      if (front) {
        if (list[0] !== e.key) this.reverse.set(w, [e.key, ...list.filter((x) => x !== e.key)]);
      } else if (!list.includes(e.key)) {
        list.push(e.key);
        this.reverse.set(w, list);
      }
      this.maxRevLen = Math.max(this.maxRevLen, [...w].length);
    }
  }

  /** 読みと元の表記から項目を探す。表記条件つきの項目を優先する */
  lookup(reading: string, surface: string): DictEntry | undefined {
    const list = this.byKey.get(reading);
    if (!list) return undefined;
    const exact = list.find((e) => e.match?.includes(surface));
    if (exact) return exact;
    return list.find((e) => !e.match || e.match.length === 0);
  }

  tierOf(word: string): CharInfo["tier"][] {
    return [...word].map((c) => this.chars[c]?.tier ?? "unicode");
  }

  isRare(word: string): boolean {
    return this.tierOf(word).every((t) => t === "jis3" || t === "jis4" || t === "ext" || t === "unicode");
  }

  isJoyo(c: string): boolean {
    return this.joyo.has(c) || this.chars[c]?.tier === "joyo";
  }

  /** 常用漢字以外を含むか（情報が無い字は常用外とみなす） */
  hasNonJoyo(word: string): boolean {
    return [...word].some((c) => this.isJoyo(c) === false);
  }

  /** 難読辞書の表記に対する読み。複数あればすべて（利用者の読みが先） */
  lookupReverse(word: string): string[] | undefined {
    const list = this.reverse.get(word);
    return list && list.length ? list : undefined;
  }

  /** 1 字の字訓・字音。訓を先に、なければ音 */
  charReading(c: string): { ruby: string; note: string } | undefined {
    const r = this.readings[c];
    if (!r) return undefined;
    if (r.kun?.[0]) return { ruby: r.kun[0], note: "Unihan の字訓" };
    if (r.on?.[0]) return { ruby: r.on[0], note: "Unihan の字音" };
    return undefined;
  }
}

function keyId(e: DictEntry): string {
  return e.key + "|" + (e.match ?? []).slice().sort().join(",");
}

/**
 * 利用者辞書の読み込み。次の 2 形式を受け付ける。
 *  1. {"entries":[{"key":"ひかり","spiritual":["曦"],"dark":["燐"],"note":"…"}]}
 *  2. プロトタイプ互換 {"ひかり":[["曦","暉"],["燐"]]}
 */
export function parseUserDictionary(json: unknown): DictEntry[] {
  const out: DictEntry[] = [];
  const asList = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim()) : [];
  if (json && typeof json === "object" && Array.isArray((json as { entries?: unknown }).entries)) {
    for (const raw of (json as { entries: unknown[] }).entries) {
      if (!raw || typeof raw !== "object") continue;
      const r = raw as Record<string, unknown>;
      const key = typeof r.key === "string" ? normalizeKey(r.key) : "";
      if (!key) continue;
      const e: DictEntry = { key, spiritual: asList(r.spiritual), dark: asList(r.dark) };
      if (typeof r.note === "string") e.note = r.note;
      const m = asList(r.match);
      if (m.length) e.match = m;
      if (e.spiritual.length || e.dark.length) out.push(e);
    }
    return out;
  }
  if (json && typeof json === "object") {
    for (const [k, v] of Object.entries(json as Record<string, unknown>)) {
      if (!Array.isArray(v)) continue;
      const key = normalizeKey(k);
      const e: DictEntry = { key, spiritual: asList(v[0]), dark: asList(v[1]) };
      if (key && (e.spiritual.length || e.dark.length)) out.push(e);
    }
    return out;
  }
  throw new Error("辞書の形式が読み取れませんでした");
}

export function normalizeKey(s: string): string {
  return s
    .trim()
    .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

function onlyKana(s: string): boolean {
  return [...s].length > 0 && [...s].every((c) => /[\u3041-\u3096\u30a1-\u30f6ー・]/.test(c));
}

export function styleOf(p: DivaPair): "kata" | "hira" {
  if (p.style) return p.style;
  return /^[\u3041-\u3096ー]+$/.test(p.reading) ? "hira" : "kata";
}

function pickStyle(list: DivaPair[] | undefined, style: YomaseStyle): DivaPair[] | undefined {
  if (!list || !list.length) return undefined;
  if (style === "all" || style === "off") return list;
  const out = list.filter((p) => styleOf(p) === style);
  return out.length ? out : undefined;
}

/** 出典で見つかった曲数の多い読みを先に、次にかなの読み・長い読みを先に（運命なら さだめ が先頭になる） */
function sortDiva(list: DivaPair[]): DivaPair[] {
  return list.slice().sort((a, b) => {
    const wd = (b.weight ?? 1) - (a.weight ?? 1);
    if (wd) return wd;
    const ka = onlyKana(a.reading) ? 0 : 1;
    const kb = onlyKana(b.reading) ? 0 : 1;
    if (ka !== kb) return ka - kb;
    const ld = [...b.reading].length - [...a.reading].length;
    if (ld) return ld;
    return a.reading.localeCompare(b.reading, "ja");
  });
}
