#!/usr/bin/env bash
# Linux（box）で Windows 版 exe を作り、配布 zip とソース zip を release/ に置く
set -euo pipefail
cd "$(dirname "$0")/.."
VER=$(node -p "require('./package.json').version")
node scripts/build-web.mjs
(cd portable && cargo build --release --target x86_64-pc-windows-gnu)
OUT=release/nandoku-$VER-windows-x64-portable
rm -rf "$OUT" && mkdir -p "$OUT"
cp portable/target/x86_64-pc-windows-gnu/release/nandoku.exe "$OUT/"
cp portable/dist-files/* LICENSE THIRD_PARTY_NOTICES.md "$OUT/"
(cd release && rm -f "$(basename "$OUT").zip" && python3 -c "import shutil,sys; shutil.make_archive(sys.argv[1], \"zip\", \".\", sys.argv[1])" "$(basename "$OUT")")
git archive --format=zip --prefix="nandoku-$VER/" -o "release/nandoku-$VER-src.zip" HEAD
(cd release && sha256sum ./*.zip > SHA256SUMS.txt)
ls -la release
