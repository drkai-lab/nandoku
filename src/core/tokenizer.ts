import kuromoji from "kuromoji";
import { kataToHira } from "./kana";
import type { Token } from "./types";

export interface Tokenizer {
  tokenize(text: string): Token[];
}

/** kuromoji.js（IPADIC）で読みを取る。辞書は静的ファイルとして dicPath から読む */
export function createTokenizer(dicPath: string): Promise<Tokenizer> {
  return new Promise((resolve, reject) => {
    kuromoji.builder({ dicPath }).build((err, tk) => {
      if (err) return reject(err);
      resolve({
        tokenize(text: string): Token[] {
          const out: Token[] = [];
          const lines = text.split("\n");
          lines.forEach((line, li) => {
            for (const t of tk.tokenize(line)) {
              const reading = t.reading && t.reading !== "*" ? kataToHira(t.reading) : /^[\u3041-\u309fー]+$/.test(t.surface_form) ? t.surface_form : null;
              out.push({
                surface: t.surface_form,
                reading,
                pos: t.pos,
                posDetail: t.pos_detail_1,
                basic: t.basic_form,
                conjugatedType: t.conjugated_type,
              });
            }
            if (li < lines.length - 1) out.push({ surface: "\n", reading: null, pos: "記号" });
          });
          return out;
        },
      });
    });
  });
}
