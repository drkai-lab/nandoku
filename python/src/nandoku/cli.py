import argparse
import sys

from .engine import Obfuscator


def main() -> None:
    ap = argparse.ArgumentParser(prog="nandoku", description="歌詞を難読漢字に置き換えてルビを振ります")
    ap.add_argument("text", nargs="?", help="歌詞（省略すると標準入力から読む）")
    ap.add_argument("--mode", choices=["spiritual", "dark", "diva"], default="spiritual", help="spiritual=神話・天体 / dark=冥界・呪術 / diva=読ませ歌詞（カタカナ読み・ひらがなの当て読み）")
    ap.add_argument("--format", choices=["html", "markdown", "plain"], default="html")
    ap.add_argument("--seed", help="指定すると毎回同じ結果になる")
    ap.add_argument("--dict", help="dictionary.json の場所")
    ap.add_argument("--task", choices=["obfuscate", "furigana"], default="obfuscate", help="obfuscate=難読化 / furigana=ふりがな付け")
    ap.add_argument("--ruby-scope", choices=["all", "nonjoyo"], default="all", help="ふりがなを振る範囲")
    ap.add_argument("--yomase", choices=["all", "kata", "hira", "off"], default="all", help="読ませ辞書の使い方。all=どちらも / kata=カタカナ読みだけ / hira=ひらがなの当て読みだけ / off=使わない（ふりがな付けのみ）")
    a = ap.parse_args()
    text = a.text if a.text is not None else sys.stdin.read()
    ob = Obfuscator(a.dict)
    if a.task == "furigana":
        sys.stdout.write(ob.furigana(text, a.format, a.ruby_scope, a.yomase))
    else:
        sys.stdout.write(ob.convert(text, a.mode, a.format, a.seed, a.yomase))
    if not text.endswith("\n"):
        sys.stdout.write("\n")


if __name__ == "__main__":
    main()
