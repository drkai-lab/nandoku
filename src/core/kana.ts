export function kataToHira(s: string): string {
  return s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

export function hiraToKata(s: string): string {
  return s.replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
}

/** 検索用。カタカナをひらがなにそろえ、ラテン文字は小文字にする */
export function normalizeDivaKey(s: string): string {
  return kataToHira(s).trim().toLowerCase();
}

const KANA = /[\u3041-\u309f\u30a0-\u30ffー]/u;
export function isKana(c: string): boolean {
  return KANA.test(c);
}

/** 漢字（CJK統合漢字・拡張・互換・々〆ヶ）を含むか */
export function isKanjiChar(c: string): boolean {
  return /[\p{Script=Han}々〆ヶ]/u.test(c);
}
export function hasKanji(s: string): boolean {
  return [...s].some(isKanjiChar);
}

/** 末尾の送り仮名 */
export function trailingKana(s: string): string {
  const cs = [...s];
  let i = cs.length;
  while (i > 0 && isKana(cs[i - 1])) i--;
  return cs.slice(i).join("");
}

/**
 * 表記と読みを漢字の塊ごとにそろえる。例: 見上げる/みあげる → [見|み][上|あ]げる
 * 合わないときは表記全体に読み全体を付ける。
 */
export function alignReading(surface: string, reading: string): { text: string; ruby?: string }[] {
  const parts: { text: string; kanji: boolean }[] = [];
  for (const c of [...surface]) {
    const k = isKanjiChar(c);
    const last = parts[parts.length - 1];
    if (last && last.kanji === k) last.text += c;
    else parts.push({ text: c, kanji: k });
  }
  if (!parts.some((p) => p.kanji)) return [{ text: surface }];
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = parts.map((p) => (p.kanji ? "(.+?)" : esc(kataToHira(p.text)))).join("");
  const m = new RegExp("^" + pattern + "$", "u").exec(reading);
  if (!m) return [{ text: surface, ruby: reading }];
  let gi = 1;
  return parts.map((p) => (p.kanji ? { text: p.text, ruby: m[gi++] } : { text: p.text }));
}
