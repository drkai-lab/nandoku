# 難読 Python 版（おまけ）

本体はブラウザで動く TypeScript 版です。こちらは同じ辞書（`../public/data/dictionary.json`）を使う、コマンドライン向けの簡易版です。形態素解析には Janome を使います。

```bash
cd python
uv run nandoku --mode dark --format plain --seed 1 "夜空に輝く星よ"
echo "祈りの歌" | uv run nandoku --format markdown
```

ふりがな付け:

```bash
uv run nandoku --task furigana --format plain "星漢に煌く辰よ"
uv run nandoku --task furigana --ruby-scope nonjoyo --format markdown "東京の曦"
```
