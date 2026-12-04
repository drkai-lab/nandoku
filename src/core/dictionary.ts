import type { CharInfo, DictEntry, DictionaryData } from "./types";

export class Dictionary {
  private byKey = new Map<string, DictEntry[]>();
  readonly variants: Record<string, string[]>;
  readonly chars: Record<string, CharInfo>;
  readonly entries: DictEntry[];
  maxKeyLen = 0;

  constructor(data: DictionaryData, user: DictEntry[] = []) {
    this.variants = data.variants ?? {};
    this.chars = data.chars ?? {};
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
