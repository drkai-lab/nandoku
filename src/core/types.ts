export type Mode = "spiritual" | "dark";
export type Format = "html" | "markdown" | "plain";
export type Fallback = "none" | "ruby" | "variant";
export type Rarity = "any" | "rare";

export interface DictEntry {
  /** ひらがなの読み（動詞・形容詞は終止形） */
  key: string;
  /** 元の表記がこれに一致するときだけ置き換える（同音異義の切り分け用） */
  match?: string[];
  note?: string;
  spiritual: string[];
  dark: string[];
  /** 利用者辞書から来た項目 */
  user?: boolean;
}

export interface CharInfo {
  tier: "joyo" | "jis1" | "jis2" | "jis3" | "jis4" | "unicode" | "ext";
  block?: string;
  def?: string;
  ja?: string;
}

export interface DictionaryData {
  format: string;
  generated?: string;
  source?: string;
  entries: DictEntry[];
  variants: Record<string, string[]>;
  chars: Record<string, CharInfo>;
}

/** 形態素解析の結果（読みはひらがな） */
export interface Token {
  surface: string;
  reading: string | null;
  pos: string;
  posDetail?: string;
  basic?: string;
  conjugatedType?: string;
}

export interface Options {
  mode: Mode;
  format: Format;
  fallback: Fallback;
  rarity: Rarity;
  /** null なら毎回ランダム。文字列を入れると同じ入力から同じ結果になる */
  seed: string | null;
  /** true なら同じ語は文中で同じ字にそろえる */
  consistent: boolean;
}

export interface Segment {
  text: string;
  ruby?: string;
  /** 置き換え前の表記 */
  source?: string;
  kind: "plain" | "dict" | "variant" | "reading";
  note?: string;
}

export const DEFAULT_OPTIONS: Options = {
  mode: "spiritual",
  format: "html",
  fallback: "none",
  rarity: "any",
  seed: null,
  consistent: false,
};
