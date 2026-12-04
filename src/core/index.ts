export * from "./types";
export { Dictionary, parseUserDictionary, normalizeKey } from "./dictionary";
export { convertTokens } from "./engine";
export { convertDiva } from "./diva";
export { furiganaTokens } from "./furigana";
export { render, escapeHtml } from "./format";
export { createTokenizer, type Tokenizer } from "./tokenizer";
export { makePicker } from "./rng";

import { Dictionary } from "./dictionary";
import { convertTokens } from "./engine";
import { convertDiva } from "./diva";
import { furiganaTokens } from "./furigana";
import { render } from "./format";
import type { Tokenizer } from "./tokenizer";
import type { Options, Segment } from "./types";

/** 入力文 → 出力文字列（と区切り列） */
export function obfuscate(text: string, tokenizer: Tokenizer, dict: Dictionary, opts: Options): { output: string; segments: Segment[] } {
  const tokens = tokenizer.tokenize(text);
  const segments =
    opts.task === "furigana" ? furiganaTokens(text, tokens, dict, opts)
    : opts.mode === "diva" ? convertDiva(text, tokens, dict, opts)
    : convertTokens(tokens, dict, opts);
  return { output: render(segments, opts.format), segments };
}
