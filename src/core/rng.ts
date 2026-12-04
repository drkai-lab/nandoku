/** 文字列から 32bit のハッシュ（FNV-1a） */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32 */
export function seeded(n: number): () => number {
  let a = n >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Picker = <T>(list: T[], salt: string) => T;

export function makePicker(seed: string | null, consistent: boolean): Picker {
  let counter = 0;
  const base = seed ?? Math.random().toString(36).slice(2);
  return <T>(list: T[], salt: string): T => {
    if (list.length === 1) return list[0];
    const r = seeded(hash32(base + "\u0000" + salt + (consistent ? "" : "\u0000" + counter++)))();
    return list[Math.floor(r * list.length)];
  };
}
