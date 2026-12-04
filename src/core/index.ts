export * from "./types";
export { Dictionary, parseUserDictionary, normalizeKey } from "./dictionary";
export { convertTokens } from "./engine";
export { render, escapeHtml } from "./format";
export { createTokenizer, type Tokenizer } from "./tokenizer";
export { makePicker } from "./rng";

import { Dictionary } from "./dictionary";
import { convertTokens } from "./engine";
import { render } from "./format";
import type { Tokenizer } from "./tokenizer";
import type { Options, Segment } from "./types";

/** 入力文 → 出力文字列（と区切り列） */
export function obfuscate(text: string, tokenizer: Tokenizer, dict: Dictionary, opts: Options): { output: string; segments: Segment[] } {
  const segments = convertTokens(tokenizer.tokenize(text), dict, opts);
  return { output: render(segments, opts.format), segments };
}
