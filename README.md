# 難読 — 歌詞ルビジェネレーター

歌詞の言葉を、世界観に合った難読漢字・異体字・古字へ置き換えて、ルビを振るツールです。
「夜空に輝く星よ」と入れると、たとえば「{天漢|よぞら}に{煌|かがや}く{辰|ほし}よ」のように返します。

- 公開版（PWA）: https://nandoku.kai-neko.com
- Windows ポータブル版: [Releases](https://github.com/drkai-lab/nandoku/releases) の `nandoku の Windows ポータブル版 zip`

処理はすべてブラウザの中で完結します。入力した歌詞がサーバーに送られることはありません。

## できること

- **自動で読みを取る**: kuromoji.js（IPADIC）で形態素解析をして、漢字かな交じりの歌詞からひらがなの読みを取り出し、辞書と照らします。助詞や助動詞はそのまま残し、動詞・形容詞は送り仮名を残して語幹だけを置き換えます（「輝いて」→「{煌|かがや}いて」）。
- **ふりがな付け**: 難読漢字・当て字・読ませ漢字にひらがなのルビを振ります。難読化の結果を戻すときにも使えます。難読辞書の長い語を優先し（「星漢」→「よぞら」）、そこに無い字は形態素解析、さらに 1 字なら Unihan の字訓・字音を使います。ルビは「すべての漢字」か「常用漢字以外（辞書に載っている語は含める）」から選べます。
- **二つの世界観**
  - 神話・天体: 穹・寰・靈・曦 のような、澄んだ神秘的な字
  - 冥界・呪術: 魑・蠱・詛・燐 のような、暗くおどろおどろしい字
- **辞書にない漢字の扱いを選べる**: そのまま残す／元の漢字にルビだけ振る／旧字・異体字（例: 霊→靈、国→國）に置き換える
- **出力形式**: HTML（`<ruby>`）、Markdown（`{漢字|ふりがな}`）、テキスト（`漢字(ふりがな)`）
- **結果の固定**: 合言葉を入れると、同じ入力からいつも同じ結果が出ます。「同じ言葉は同じ字にそろえる」も選べます。
- **自分の辞書**: 読みと候補の字を登録できます。ブラウザ（localStorage）に保存され、JSON で読み込み・書き出しができます。
- **オフライン**: PWA としてインストールでき、一度開けば電波がなくても動きます。

## 辞書について

`public/data/dictionary.json` が組み込み辞書です。中身は次の 3 層です。

| 層 | 数 | 中身 |
|---|---|---|
| テーマ辞書 | 336 語（候補の字 936 種） | 光・星・神・祈り・終末などの言葉ごとに、二つの世界観の候補を手で選んだもの。意味メモつき |
| 意味からの補充 | テーマ辞書の中に含む | Unihan の英語の字義（kDefinition）が合う、JIS第3・第4水準や拡張領域の字を自動で足したもの |
| 異体字 | 2,391 字ぶん | Unihan の異体字関係（kZVariant・kSemanticVariant）と、新字体・旧字体の対応表 |

収録した字は 4,005 字で、そのうち JIS第3水準 290 字、JIS第4水準 410 字、CJK 拡張領域 353 字です。

方針として、存在しない字は入れていません。すべての字を Unicode の Unihan データベースと照らし、未登録の字や互換漢字（正規化で別の字に変わってしまうもの）は取り除いています。字の意味も勝手に作らず、Unihan の記述を `chars` に残しています。画面では字にカーソルを合わせると、元の表記と JIS 水準が見られます。

なお、元のプロトタイプにあった字のうち「𤎱」は Unihan では「to make chowder（煮込み料理を作る）」という意味で、光とは関係がなかったので外しました。プロトタイプの 𣊓・𤏖・𩩓 などは Unihan に意味の記述がなく、確かめられないため使っていません。

### 辞書を作り直す

```bash
npm run dict   # uv run tools/dictgen/build_dict.py と同じ。初回は Unihan.zip を取ってくる
```

元データは `data/seed/themes.tsv`（テーマ辞書）と `data/seed/kyujitai.txt`（新字体・旧字体）です。TSV の列は「読み[@元の表記]」「メモ」「神話・天体の候補」「冥界・呪術の候補」「補充に使う英語の意味語（神話側・冥界側）」です。`@` のあとに表記を書くと、同じ読みの別の言葉と区別できます（例: `ひ@日,陽` と `ひ@火,灯`）。

### 自分の辞書の JSON

```json
{
  "format": "nandoku-user/1",
  "entries": [
    { "key": "ひかり", "spiritual": ["曦", "暉"], "dark": ["燐"], "note": "光" },
    { "key": "ひ", "match": ["火"], "spiritual": ["燿"], "dark": ["燹"] }
  ]
}
```

プロトタイプと同じ `{"ひかり": [["曦","暉"], ["燐"]]}` の形も読み込めます。

## 構成

```
src/core/      変換の本体（TypeScript）。PWA 版とポータブル版で共通
src/app/       画面
public/        HTML・CSS・アイコン・辞書
scripts/       配信用ファイルの組み立て（www/ に出力）
portable/      Windows ポータブル版（Rust。www/ を exe に埋め込んでローカルで配信）
python/        おまけの Python 版 CLI（uv + Janome）
tools/dictgen/ 辞書の生成（uv）
```

サーバー側の処理は持たず、Cloudflare Workers の静的アセットとして配信しています。形態素解析の辞書（約 18MB）も静的ファイルです。

## 開発

```bash
npm install
npm test          # 変換の確認
npm run build     # www/ を作る
npx wrangler dev  # ローカルで確認
npm run deploy    # Cloudflare Workers へ（nandoku.kai-neko.com）
```

### Windows ポータブル版を作る

```bash
npm run build
cd portable
cargo build --release                                  # Windows 上ならこれだけ
cargo build --release --target x86_64-pc-windows-gnu   # Linux から作る場合（mingw-w64 が必要）
```

できた `nandoku.exe` を起動すると、`http://127.0.0.1:39217/` で配信を始めて、Edge のアプリ画面（なければ既定のブラウザ）で開きます。黒いウィンドウを閉じると終了します。インストールは要りません。

### Python 版

```bash
cd python
uv run nandoku --mode dark --format plain --seed 1 "夜空に輝く星よ"
uv run nandoku --task furigana --format plain "星漢に煌く辰よ"
```

## 字が表示されないとき

拡張領域の字はフォントによっては四角（□）になります。HanaMin（花園明朝）、BabelStone Han、IPAmj明朝 などを入れると表示できる字が増えます。Windows なら SimSun-ExtB も使われます。

## ライセンス

MIT License © AppWizz。同梱している第三者のソフトウェアとデータは [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) を見てください。
