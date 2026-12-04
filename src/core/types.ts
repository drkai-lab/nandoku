export type Mode = "spiritual" | "dark" | "diva";
export type Format = "html" | "markdown" | "plain";
export type Fallback = "none" | "ruby" | "variant";
export type Rarity = "any" | "rare";
export type Task = "obfuscate" | "furigana";
export type RubyScope = "all" | "nonjoyo";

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

/** 読ませ歌詞モードの「表記・読ませ読み」の組。歌詞本文は持たない */
export interface DivaPair {
  word: string;
  /** 表示用の読み（かなはカタカナ） */
  reading: string;
  /** 検索用の読み（ひらがな・カタカナ・原表記） */
  keys: string[];
  /** 出典の曲名 */
  titles?: string[];
  /** kata=カタカナ・外国語の読ませ / hira=ひらがなの当て読み。なければ読みの字種から決める */
  style?: "kata" | "hira";
  /** 公開の出典で見つかった曲数（多いほど定番の読み） */
  weight?: number;
}

/** 読ませ辞書の使い方。all=どちらも / kata=カタカナ読みだけ / hira=ひらがなの当て読みだけ / off=使わない（ふりがな付けのみ） */
export type YomaseStyle = "all" | "kata" | "hira" | "off";

export interface CharInfo {
  tier: "joyo" | "jis1" | "jis2" | "jis3" | "jis4" | "unicode" | "ext";
  block?: string;
  def?: string;
  ja?: string;
}

export interface CharReading {
  kun?: string[];
  on?: string[];
}

export interface DictionaryData {
  format: string;
  generated?: string;
  source?: string;
  entries: DictEntry[];
  variants: Record<string, string[]>;
  chars: Record<string, CharInfo>;
  /** 常用漢字を並べた文字列 */
  joyo?: string;
  /** 字訓・字音（ひらがな）。ふりがな付けで使う */
  readings?: Record<string, CharReading>;
  /** 読ませ辞書（カタカナ読み・ひらがなの当て読み） */
  diva?: DivaPair[];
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
  task: Task;
  mode: Mode;
  format: Format;
  fallback: Fallback;
  rarity: Rarity;
  /** ふりがなを振る範囲。all=すべての漢字、nonjoyo=常用漢字以外（難読辞書の語は常に振る） */
  rubyScope: RubyScope;
  /** null なら毎回ランダム。文字列を入れると同じ入力から同じ結果になる */
  seed: string | null;
  /** true なら同じ語は文中で同じ字にそろえる */
  consistent: boolean;
  /** 読ませ辞書（旧・歌姫辞書）の使い方。省略は all */
  yomase?: YomaseStyle;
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
  task: "obfuscate",
  mode: "spiritual",
  format: "html",
  fallback: "none",
  rarity: "any",
  rubyScope: "all",
  seed: null,
  consistent: false,
};
