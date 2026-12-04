// www/ に配信用の静的ファイル一式を作る（PWA 版とポータブル版で共通）
import { build } from "esbuild";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = join(root, "www");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(root, "public"), out, { recursive: true });
cpSync(join(root, "node_modules/kuromoji/dict"), join(out, "dict"), { recursive: true });

await build({
  entryPoints: [join(root, "src/app/main.ts")],
  bundle: true,
  minify: true,
  format: "iife",
  platform: "browser",
  target: ["es2020"],
  outfile: join(out, "app.js"),
  legalComments: "eof",
  alias: { path: join(root, "src/shims/path.cjs") },
  logLevel: "warning",
});

const files = [];
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else files.push(relative(out, p).split("\\").join("/"));
  }
})(out);
const assets = ["./", ...files.filter((f) => f !== "sw.js" && !f.startsWith("_"))];
const hash = createHash("sha256");
for (const f of files.sort()) hash.update(f).update(readFileSync(join(out, f)));
const version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version + "-" + hash.digest("hex").slice(0, 8);
const sw = readFileSync(join(root, "src/sw.template.js"), "utf8").replace("__VERSION__", version).replace("__ASSETS__", JSON.stringify(assets));
writeFileSync(join(out, "sw.js"), sw);
// Cloudflare 側で .gz を二重に展開させないためのヘッダー
writeFileSync(join(out, "_headers"), "/dict/*\n  Content-Type: application/octet-stream\n  Cache-Control: public, max-age=31536000, immutable\n/sw.js\n  Cache-Control: no-cache\n");
console.log(`www/ を作成しました（${files.length + 1} ファイル、版 ${version}）`);
