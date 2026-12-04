import {
  createTokenizer,
  Dictionary,
  convertTokens,
  convertDiva,
  furiganaTokens,
  render,
  parseUserDictionary,
  normalizeKey,
  DEFAULT_OPTIONS,
  type DictEntry,
  type DictionaryData,
  type Options,
  type Segment,
  type Tokenizer,
} from "../core";

const LS_USER = "nandoku.userDict.v1";
const LS_PREFS = "nandoku.prefs.v1";
const SAMPLE = `夜空に輝く星よ　祈りの歌を響かせて
闇の底で眠る神は　遠い世界の夢を見る
光と影がめぐる時　命は永遠の空へ還る
涙の雨が降る夜に　誓いの言葉を捧げよう`;

const SAMPLE_FURIGANA = `星漢に煌く辰よ　祷の詠を響かせて
溟の底で寐る神祇は　遥い寰の夢を見る
曦と翳が廻る刹那　命は永劫の穹へ還る`;

const SAMPLE_DIVA = `運命を信じて、人生の旋律を奏でよう
未来の記憶は、理想郷の小夜曲
さだめとメモリーを、いまここに
永遠の蒼穹へ、星の泡沫が降る`;

const TIER_LABEL: Record<string, string> = {
  joyo: "常用漢字",
  jis1: "JIS第1水準",
  jis2: "JIS第2水準",
  jis3: "JIS第3水準",
  jis4: "JIS第4水準",
  unicode: "Unicode 統合漢字（JIS外）",
  ext: "CJK 拡張領域",
};

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

let tokenizer: Tokenizer | null = null;
let baseData: DictionaryData | null = null;
let dict: Dictionary | null = null;
let userEntries: DictEntry[] = loadUser();
let lastSegments: Segment[] = [];
let shuffleSalt = 0;

function loadUser(): DictEntry[] {
  try {
    const raw = localStorage.getItem(LS_USER);
    return raw ? parseUserDictionary(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}
function saveUser() {
  localStorage.setItem(LS_USER, JSON.stringify({ format: "nandoku-user/1", entries: userEntries }));
}

function readOptions(): Options {
  const fixed = $<HTMLInputElement>("seedFixed").checked;
  const seedText = $<HTMLInputElement>("seed").value.trim() || "nandoku";
  return {
    ...DEFAULT_OPTIONS,
    task: ($<HTMLInputElement>("taskFurigana").checked ? "furigana" : "obfuscate"),
    mode: ($<HTMLInputElement>("modeDiva").checked ? "diva" : $<HTMLInputElement>("modeDark").checked ? "dark" : "spiritual"),
    format: $<HTMLSelectElement>("format").value as Options["format"],
    fallback: $<HTMLSelectElement>("fallback").value as Options["fallback"],
    rarity: $<HTMLInputElement>("rare").checked ? "rare" : "any",
    rubyScope: $<HTMLSelectElement>("rubyScope").value as Options["rubyScope"],
    seed: fixed ? seedText : null,
    consistent: $<HTMLInputElement>("consistent").checked,
    yomase: $<HTMLSelectElement>("yomase").value as Options["yomase"],
  };
}

function savePrefs() {
  const o = readOptions();
  localStorage.setItem(
    LS_PREFS,
    JSON.stringify({ ...o, seedFixed: $<HTMLInputElement>("seedFixed").checked, seedText: $<HTMLInputElement>("seed").value, input: $<HTMLTextAreaElement>("input").value }),
  );
}
function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(LS_PREFS) || "null");
    if (!p) return;
    $<HTMLInputElement>(p.mode === "diva" ? "modeDiva" : p.mode === "dark" ? "modeDark" : "modeSpiritual").checked = true;
    $<HTMLSelectElement>("format").value = p.format ?? "html";
    $<HTMLSelectElement>("fallback").value = p.fallback ?? "none";
    $<HTMLInputElement>("rare").checked = p.rarity === "rare";
    $<HTMLInputElement>("seedFixed").checked = !!p.seedFixed;
    $<HTMLInputElement>("seed").value = p.seedText ?? "";
    $<HTMLInputElement>("consistent").checked = !!p.consistent;
    $<HTMLInputElement>(p.task === "furigana" ? "taskFurigana" : "taskObfuscate").checked = true;
    $<HTMLSelectElement>("rubyScope").value = p.rubyScope ?? "all";
    $<HTMLSelectElement>("yomase").value = p.yomase ?? "all";
    if (typeof p.input === "string") $<HTMLTextAreaElement>("input").value = p.input;
  } catch {
    /* 設定が壊れていたら既定値のまま */
  }
}

function rebuildDict() {
  if (baseData) dict = new Dictionary(baseData, userEntries);
  $("dictCount").textContent = dict
    ? `組み込み ${baseData!.entries.length} 語 ／ 読ませ ${dict.diva.length} 組 ／ 利用者 ${userEntries.length} 語 ／ 異体字 ${Object.keys(baseData!.variants).length} 字`
    : "";
}

function describe(seg: Segment): string {
  const lines: string[] = [];
  if (seg.source) lines.push(`元の表記：${seg.source}`);
  if (seg.note) lines.push(`意味：${seg.note}`);
  if (dict) {
    const tiers = [...seg.text].map((c) => `${c}…${TIER_LABEL[dict!.chars[c]?.tier ?? "unicode"]}`);
    lines.push(tiers.join("、"));
  }
  if (seg.kind === "variant") lines.push("辞書にない語のため異体字に置き換えています");
  if (seg.kind === "dict" && !seg.source) lines.push("難読辞書の読みを付けています");
  return lines.join("\n");
}

function renderPreview(segs: Segment[]) {
  const box = $("preview");
  box.replaceChildren();
  const frag = document.createDocumentFragment();
  for (const s of segs) {
    if (!s.ruby) {
      const parts = s.text.split("\n");
      parts.forEach((p, i) => {
        if (p) frag.append(document.createTextNode(p));
        if (i < parts.length - 1) frag.append(document.createElement("br"));
      });
      continue;
    }
    const r = document.createElement("ruby");
    r.className = "k-" + s.kind;
    r.title = describe(s);
    r.append(document.createTextNode(s.text));
    const rp1 = document.createElement("rp");
    rp1.textContent = "(";
    const rt = document.createElement("rt");
    rt.textContent = s.ruby;
    const rp2 = document.createElement("rp");
    rp2.textContent = ")";
    r.append(rp1, rt, rp2);
    frag.append(r);
  }
  box.append(frag);
}

function convert() {
  if (!tokenizer || !dict) return;
  const opts = readOptions();
  document.body.classList.toggle("dark-mode", opts.mode === "dark" && opts.task === "obfuscate");
  document.body.classList.toggle("task-furigana", opts.task === "furigana");
  document.body.classList.toggle("mode-diva", opts.mode === "diva");
  const text = $<HTMLTextAreaElement>("input").value;
  if (opts.seed !== null && shuffleSalt) opts.seed += "#" + shuffleSalt;
  const tokens = tokenizer.tokenize(text);
  lastSegments =
    opts.task === "furigana" ? furiganaTokens(text, tokens, dict, opts)
    : opts.mode === "diva" ? convertDiva(text, tokens, dict, opts)
    : convertTokens(tokens, dict, opts);
  renderPreview(lastSegments);
  $<HTMLTextAreaElement>("output").value = render(lastSegments, opts.format);
  const ruby = lastSegments.filter((s) => s.ruby).length;
  if (opts.task === "furigana") {
    $("stats").textContent = `ルビを振った ${ruby} 語`;
  } else {
    const n = lastSegments.filter((s) => s.kind === "dict").length;
    const v = lastSegments.filter((s) => s.kind === "variant").length;
    $("stats").textContent = `辞書で置き換え ${n} 語${v ? `、異体字 ${v} 語` : ""}`;
  }
  savePrefs();
}

let timer = 0;
function schedule() {
  clearTimeout(timer);
  timer = window.setTimeout(convert, 120);
}

/* ---------- 辞書エディタ ---------- */
function splitWords(s: string): string[] {
  return s.split(/[\s,、，]+/u).map((x) => x.trim()).filter(Boolean);
}

function renderUserTable() {
  const tb = $("userRows");
  tb.replaceChildren();
  if (!userEntries.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 5;
    td.className = "empty";
    td.textContent = "まだ登録はありません。上の欄から追加するか、JSON を読み込んでください。";
    tr.append(td);
    tb.append(tr);
    return;
  }
  userEntries.forEach((e, idx) => {
    const tr = document.createElement("tr");
    const cells = [e.key + (e.match?.length ? `（${e.match.join("・")}）` : ""), e.spiritual.join(" "), e.dark.join(" "), e.note ?? ""];
    for (const c of cells) {
      const td = document.createElement("td");
      td.textContent = c;
      tr.append(td);
    }
    const td = document.createElement("td");
    const edit = document.createElement("button");
    edit.textContent = "編集";
    edit.className = "small";
    edit.onclick = () => {
      $<HTMLInputElement>("eKey").value = e.key;
      $<HTMLInputElement>("eMatch").value = (e.match ?? []).join(" ");
      $<HTMLInputElement>("eSp").value = e.spiritual.join(" ");
      $<HTMLInputElement>("eDk").value = e.dark.join(" ");
      $<HTMLInputElement>("eNote").value = e.note ?? "";
      $<HTMLInputElement>("eKey").focus();
    };
    const del = document.createElement("button");
    del.textContent = "削除";
    del.className = "small danger";
    del.onclick = () => {
      if (!confirm(`「${e.key}」を削除しますか？`)) return;
      userEntries.splice(idx, 1);
      saveUser();
      afterDictChange();
    };
    td.append(edit, del);
    tr.append(td);
    tb.append(tr);
  });
}

function afterDictChange() {
  rebuildDict();
  renderUserTable();
  convert();
}

function addEntry(ev: Event) {
  ev.preventDefault();
  const key = normalizeKey($<HTMLInputElement>("eKey").value);
  const sp = splitWords($<HTMLInputElement>("eSp").value);
  const dk = splitWords($<HTMLInputElement>("eDk").value);
  const match = splitWords($<HTMLInputElement>("eMatch").value);
  const note = $<HTMLInputElement>("eNote").value.trim();
  if (!/^[\u3041-\u309fー]+$/u.test(key)) return flash("読みはひらがなで入れてください（カタカナは自動でひらがなにします）");
  if (!sp.length && !dk.length) return flash("どちらかのモードに候補を 1 つ以上入れてください");
  const e: DictEntry = { key, spiritual: sp, dark: dk };
  if (match.length) e.match = match;
  if (note) e.note = note;
  const same = userEntries.findIndex((u) => u.key === key && (u.match ?? []).join() === match.join());
  if (same >= 0) userEntries[same] = e;
  else userEntries.push(e);
  saveUser();
  (ev.target as HTMLFormElement).reset();
  afterDictChange();
  flash(`「${key}」を登録しました`);
}

function lookupBuiltin() {
  const q = normalizeKey($<HTMLInputElement>("lookup").value);
  const out = $("lookupResult");
  out.replaceChildren();
  if (!q || !baseData) return;
  const hits = baseData.entries.filter((e) => e.key.startsWith(q) || e.match?.some((m) => m.includes(q)) || e.note?.includes(q)).slice(0, 30);
  if (!hits.length) {
    out.textContent = "見つかりませんでした。下の欄から自分で登録できます。";
    return;
  }
  for (const e of hits) {
    const div = document.createElement("div");
    div.className = "hit";
    const h = document.createElement("strong");
    h.textContent = e.key + (e.match ? `（${e.match.join("・")}）` : "");
    const n = document.createElement("span");
    n.className = "muted";
    n.textContent = e.note ? "　" + e.note : "";
    const s = document.createElement("div");
    s.className = "cands";
    s.textContent = "神話・天体：" + e.spiritual.join(" ");
    const d = document.createElement("div");
    d.className = "cands";
    d.textContent = "冥界・呪術：" + e.dark.join(" ");
    const copy = document.createElement("button");
    copy.className = "small";
    copy.textContent = "編集欄へ写す";
    copy.onclick = () => {
      $<HTMLInputElement>("eKey").value = e.key;
      $<HTMLInputElement>("eMatch").value = (e.match ?? []).join(" ");
      $<HTMLInputElement>("eSp").value = e.spiritual.join(" ");
      $<HTMLInputElement>("eDk").value = e.dark.join(" ");
      $<HTMLInputElement>("eNote").value = e.note ?? "";
    };
    div.append(h, n, s, d, copy);
    out.append(div);
  }
}

function exportUser() {
  const blob = new Blob([JSON.stringify({ format: "nandoku-user/1", entries: userEntries }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "nandoku-user-dictionary.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function importUser(file: File) {
  try {
    const list = parseUserDictionary(JSON.parse(await file.text()));
    if (!list.length) return flash("読み込める項目がありませんでした");
    const replace = userEntries.length > 0 && confirm(`${list.length} 語を読み込みます。\nOK で今の登録と入れ替え、キャンセルで追加（同じ読みは上書き）します。`);
    if (replace) userEntries = list;
    else {
      for (const e of list) {
        const i = userEntries.findIndex((u) => u.key === e.key && (u.match ?? []).join() === (e.match ?? []).join());
        if (i >= 0) userEntries[i] = e;
        else userEntries.push(e);
      }
    }
    saveUser();
    afterDictChange();
    flash(`${list.length} 語を読み込みました`);
  } catch (err) {
    flash("JSON を読めませんでした：" + (err as Error).message);
  }
}

function flash(msg: string) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2600);
}

async function copyOutput() {
  const text = $<HTMLTextAreaElement>("output").value;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    $<HTMLTextAreaElement>("output").select();
    document.execCommand("copy");
  }
  flash("コピーしました");
}

async function boot() {
  loadPrefs();
  if (!$<HTMLTextAreaElement>("input").value) $<HTMLTextAreaElement>("input").value = SAMPLE;
  renderUserTable();
  const status = $("status");
  try {
    status.textContent = "辞書を読み込んでいます…（初回は 20MB ほど取得します）";
    const [data, tk, diva] = await Promise.all([
      fetch("data/dictionary.json").then((r) => r.json()),
      createTokenizer("dict/"),
      fetch("data/diva.json").then((r) => (r.ok ? r.json() : { pairs: [] })),
    ]);
    data.diva = diva.pairs ?? [];
    baseData = data;
    tokenizer = tk;
    rebuildDict();
    status.textContent = "";
    document.body.classList.add("ready");
    convert();
  } catch (err) {
    status.textContent = "辞書の読み込みに失敗しました。再読み込みしてください。（" + (err as Error).message + "）";
    status.classList.add("error");
  }

  for (const id of ["input", "seed"]) $(id).addEventListener("input", schedule);
  for (const id of ["taskObfuscate", "taskFurigana", "modeSpiritual", "modeDark", "modeDiva", "format", "yomase", "fallback", "rare", "seedFixed", "consistent", "rubyScope"]) {
    $(id).addEventListener("change", convert);
  }
  $("shuffle").onclick = () => {
    shuffleSalt++;
    convert();
  };
  $("sample").onclick = () => {
    const furigana = $<HTMLInputElement>("taskFurigana").checked;
    const diva = $<HTMLInputElement>("modeDiva").checked;
    $<HTMLTextAreaElement>("input").value = furigana ? SAMPLE_FURIGANA : diva ? SAMPLE_DIVA : SAMPLE;
    convert();
  };
  $("copy").onclick = copyOutput;
  $("entryForm").addEventListener("submit", addEntry);
  $("lookup").addEventListener("input", lookupBuiltin);
  $("export").onclick = exportUser;
  $("importBtn").onclick = () => $<HTMLInputElement>("importFile").click();
  $<HTMLInputElement>("importFile").onchange = (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) importUser(f);
    (e.target as HTMLInputElement).value = "";
  };
  $("clearUser").onclick = () => {
    if (!userEntries.length || !confirm("利用者辞書をすべて消しますか？（先に書き出しておくと安心です）")) return;
    userEntries = [];
    saveUser();
    afterDictChange();
  };

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch(() => undefined);
  }
}

boot();
