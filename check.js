const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { execSync } = require("child_process");

const CHANGED_ONLY = process.argv.includes("--changed");
let errors = 0;
const ok = msg => console.log("\x1b[32m✔\x1b[0m", msg);
const info = msg => console.log("\x1b[36mℹ\x1b[0m", msg);
const fail = (msg, err) => { errors++; console.error("\x1b[31m✖\x1b[0m", msg, "\n ", err.message || err); };

function getChangedFiles() {
  try {
    const cmds = [
      "git diff --name-only HEAD",
      "git diff --name-only",
      "git diff --cached --name-only",
      "git ls-files --others --exclude-standard"
    ];
    const set = new Set();
    for (const c of cmds) {
      try {
        const out = execSync(c, { stdio: ["ignore", "pipe", "ignore"], encoding: "utf8" });
        for (const line of out.split(/\r?\n/)) {
          const f = line.trim();
          if (f) set.add(f.replace(/\\/g, "/"));
        }
      } catch (e) {}
    }
    return [...set].sort();
  } catch (e) {
    return null;
  }
}

function getRelatedTests(changed, allTests) {
  const map = {
    "bonus-engine.js": ["bonus-engine.test.js", "admin-modules.test.js"],
    "catalog.js": ["catalog.test.js", "ocr-classifier.test.js", "admin-modules.test.js", "sw-assets.test.js"],
    "ocr.js": ["ocr-classifier.test.js", "admin-modules.test.js"],
    "push.js": ["push.test.js", "sw-assets.test.js"],
    "sw.js": ["sw-assets.test.js"],
    "table-viewer.js": ["table-viewer.test.js"],
    "zones.js": ["zones.test.js", "sw-assets.test.js"],
    "geo.js": ["geo.test.js", "sw-assets.test.js"],
    "map.js": ["map-geo.test.js", "sw-assets.test.js"],
    "auth.js": ["auth-utils.test.js", "sw-assets.test.js"],
    "bonus.js": ["bonus-ui.test.js", "bonus-engine.test.js", "sw-assets.test.js"],
    "storage.js": ["storage.test.js", "app-core.test.js", "sw-assets.test.js"],
    "ui.js": ["ui.test.js", "sw-assets.test.js"],
    "app.js": ["app-core.test.js", "sw-assets.test.js"],
    "online.js": ["online.test.js", "sw-assets.test.js"],
    "yandex.js": ["yandex.test.js", "admin-modules.test.js", "sw-assets.test.js"],
    "i18n.js": ["i18n.test.js", "sw-assets.test.js"],
    "auto-translations.json": ["i18n.test.js", "sw-assets.test.js"],
    "manifest.json": ["sw-assets.test.js"],
    "cameras.json": ["map-geo.test.js", "sw-assets.test.js"],
    "changelog.json": ["sw-assets.test.js"],
    "style.css": ["sw-assets.test.js"],
    "admin.css": ["sw-assets.test.js"],
    "index.html": ["sw-assets.test.js", "admin-modules.test.js"],
    "admin.html": ["sw-assets.test.js", "admin-modules.test.js"]
  };
  const pick = new Set();
  for (const f of changed) {
    if (f.startsWith("tests/") && f.endsWith(".test.js")) {
      pick.add(path.basename(f));
      continue;
    }
    if (f.includes("/")) continue;
    if (map[f]) map[f].forEach(t => pick.add(t));
    if (/^admin-.*\.js$/.test(f)) {
      pick.add("admin-modules.test.js");
      pick.add("sw-assets.test.js");
    } else if (/\.(js|html)$/i.test(f) && !["check.js", "bump-version.js", "update-context.js"].includes(f)) {
      pick.add("admin-modules.test.js");
    }
  }
  return allTests.filter(t => pick.has(t));
}

const changedFiles = CHANGED_ONLY ? getChangedFiles() : null;
if (CHANGED_ONLY) {
  if (!changedFiles) {
    info("Не удалось получить список git diff — запускаю полную проверку");
  } else if (!changedFiles.length) {
    info("Нет изменённых файлов для проверки (--changed)");
    process.exit(0);
  } else {
    info(`Режим --changed (${changedFiles.length}): ${changedFiles.join(", ")}`);
  }
}

const changedSet = changedFiles ? new Set(changedFiles) : null;
const isRootTarget = f => !changedSet || changedSet.has(f);

// 1. Проверка JS-файлов
for (const f of fs.readdirSync(".").filter(x => x.endsWith(".js") && x !== "check.js" && isRootTarget(x))) {
  try {
    execSync(`node --check "${f}"`, { stdio: "pipe" });
    ok(`JS: ${f}`);
  } catch (e) {
    fail(`JS: ${f}`, e.stderr ? e.stderr.toString().trim() : e);
  }
}

// 2. Проверка JSON-файлов
for (const f of fs.readdirSync(".").filter(x => x.endsWith(".json") && isRootTarget(x))) {
  try {
    JSON.parse(fs.readFileSync(f, "utf8"));
    ok(`JSON: ${f}`);
  } catch (e) {
    fail(`JSON: ${f}`, e);
  }
}

// 3. Проверка встроенных <script> и <style> внутри HTML-файлов
for (const f of fs.readdirSync(".").filter(x => x.endsWith(".html") && isRootTarget(x))) {
  const html = fs.readFileSync(f, "utf8");
  let idx = 0, htmlOk = true;
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)) {
    idx++;
    try {
      new vm.Script(m[1], { filename: `${f}#script-${idx}` });
    } catch (e) {
      htmlOk = false;
      fail(`HTML <script #${idx}> в ${f}`, e);
    }
  }
  for (const m of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) {
    const open = (m[1].match(/\{/g) || []).length;
    const close = (m[1].match(/\}/g) || []).length;
    if (open !== close) {
      htmlOk = false;
      fail(`HTML <style> в ${f}`, `Не совпадают скобки: { = ${open}, } = ${close}`);
    }
  }
  if (htmlOk) ok(`HTML (скрипты и стили): ${f}`);
}

// 4. Проверка баланса скобок во всех CSS-файлах корня
for (const f of fs.readdirSync(".").filter(x => x.endsWith(".css") && isRootTarget(x)).sort()) {
  const css = fs.readFileSync(f, "utf8");
  const open = (css.match(/\{/g) || []).length;
  const close = (css.match(/\}/g) || []).length;
  if (open === close) ok(`CSS: ${f}`);
  else fail(`CSS: ${f}`, `Не совпадают скобки: { = ${open}, } = ${close}`);
}

// 5. Проверка ASSETS в sw.js и синхронности PWA-версии
const deletedChanged = changedSet ? [...changedSet].filter(f => !fs.existsSync(f)) : [];
const checkPwa = !changedSet || deletedChanged.length > 0 || ["sw.js", "version.json", "index.html", "admin.html"].some(f => changedSet.has(f));
if (checkPwa && fs.existsSync("sw.js") && fs.existsSync("version.json")) {
  try {
    const swSrc = fs.readFileSync("sw.js", "utf8");
    const vJson = JSON.parse(fs.readFileSync("version.json", "utf8")).v;
    const cacheMatch = swSrc.match(/CACHE_NAME\s*=\s*['"]eurobaza-v(\d{14})['"]/);
    if (!cacheMatch) throw new Error("Не найден CACHE_NAME в sw.js");
    const swVer = cacheMatch[1];
    if (swVer !== vJson) throw new Error(`Рассинхрон версий: version.json=${vJson}, sw.js=${swVer}`);

    const assetsMatch = swSrc.match(/const\s+ASSETS\s*=\s*\[([\s\S]*?)\];/);
    if (!assetsMatch) throw new Error("Не найден массив ASSETS в sw.js");
    const assets = [...assetsMatch[1].matchAll(/['"]([^'"]+)['"]/g)].map(m => m[1]);
    const missing = assets.filter(a => a !== "./" && !fs.existsSync(a));
    if (missing.length) throw new Error(`Отсутствуют файлы из sw.js ASSETS: ${missing.join(", ")}`);

    for (const htmlFile of ["index.html", "admin.html"]) {
      if (!fs.existsSync(htmlFile)) continue;
      const html = fs.readFileSync(htmlFile, "utf8");
      const vers = [...html.matchAll(/\?v=(\d{14})/g)].map(m => m[1]);
      if (!vers.length) throw new Error(`Нет ?v=... в ${htmlFile}`);
      const bad = [...new Set(vers.filter(v => v !== vJson))];
      if (bad.length) throw new Error(`Устаревшие ?v= в ${htmlFile}: ${bad.join(", ")} (ожидалось ${vJson})`);
      const localRefs = [
        ...[...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)].map(m => m[1]),
        ...[...html.matchAll(/<link\b[^>]*rel=["']stylesheet["'][^>]*\bhref=["']([^"']+)["']/gi)].map(m => m[1])
      ].filter(u => !/^(?:https?:)?\/\//i.test(u));
      const noVer = localRefs.filter(u => !new RegExp("\\?v=" + vJson + "$").test(u));
      if (noVer.length) throw new Error(`Локальные ресурсы без ?v=${vJson} в ${htmlFile}: ${noVer.join(", ")}`);
    }
    ok(`PWA кэш и версия (${vJson}, ${assets.length} ресурсов в sw.js)`);
  } catch (e) {
    fail("PWA кэш и синхронность версии", e);
  }
}

// 5.5. Проверка changelog.json (3 языка ru/hy/en и отсутствие сырых коммитов)
if (isRootTarget("changelog.json") && fs.existsSync("changelog.json")) {
  try {
    const cl = JSON.parse(fs.readFileSync("changelog.json", "utf8"));
    if (!Array.isArray(cl) || !cl.length) throw new Error("changelog.json должен быть непустым массивом");
    const techRe = /^(feat|fix|chore|refactor|revert|style|test|docs|ci|build)(\([^)]*\))?:/i;
    const chkTr = (obj, label) => {
      if (!obj || typeof obj !== "object") throw new Error(`${label}: ожидается объект {ru, hy, en}`);
      for (const l of ["ru", "hy", "en"]) {
        if (typeof obj[l] !== "string" || !obj[l].trim()) throw new Error(`${label}.${l}: пустой перевод`);
      }
      if (techRe.test(obj.ru) || !/[а-яёА-ЯЁ]/.test(obj.ru)) throw new Error(`${label}.ru: должен быть на русском без префиксов feat:/fix: (${obj.ru})`);
      if (!/[\u0531-\u058F]/.test(obj.hy)) throw new Error(`${label}.hy: отсутствует армянский текст (${obj.hy})`);
      if (!/[a-zA-Z]/.test(obj.en)) throw new Error(`${label}.en: отсутствует английский текст (${obj.en})`);
    };
    cl.forEach((entry, idx) => {
      if (!entry || !/^\d{14}$/.test(entry.v || "")) throw new Error(`Запись #${idx}: некорректная версия v`);
      if (entry.title) chkTr(entry.title, `changelog[${idx}].title`);
      if (!Array.isArray(entry.items) || !entry.items.length) throw new Error(`changelog[${idx}].items: должен быть непустым массивом`);
      entry.items.forEach((it, j) => chkTr(it, `changelog[${idx}].items[${j}]`));
    });
    ok(`changelog.json (${cl.length} версий на 3 языках: ru, hy, en)`);
  } catch (e) {
    fail("changelog.json (3 языка)", e);
  }
}

// 5.7. Проверка безопасности и правил (секреты и системные диалоги)
try {
  let tracked = [];
  try {
    tracked = execSync("git ls-files", { stdio: ["ignore", "pipe", "ignore"], encoding: "utf8" })
      .split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  } catch (e) {
    tracked = fs.readdirSync(".").filter(x => fs.statSync(x).isFile());
  }
  let untracked = [];
  try {
    untracked = execSync("git ls-files --others --exclude-standard", { stdio: ["ignore", "pipe", "ignore"], encoding: "utf8" })
      .split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  } catch (e) {}
  const allFiles = [...new Set([...tracked, ...untracked])];
  const targets = changedSet ? allFiles.filter(f => changedSet.has(f)) : allFiles;
  const secretRe = [
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
    /\bgh[pousr]_[A-Za-z0-9_]{20,}\b/,
    /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/
  ];
  const dialogRe = /(?:^|[^\w$.]|\b(?:window|self|globalThis)\.)(alert|confirm|prompt)\s*\(/m;
  const stripJs = s => s
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:\\])\/\/[^\n]*/g, "$1")
    .replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g, "''");
  const secBad = [];
  const dlgBad = [];
  for (const f of targets) {
    if (f === "check.js" || f.startsWith("tests/") || !fs.existsSync(f)) continue;
    if (!/\.(js|json|html|css|yml|yaml|md|txt)$/i.test(f)) continue;
    const src = fs.readFileSync(f, "utf8");
    if (secretRe.some(re => re.test(src))) secBad.push(f);
    if (f.endsWith(".js") && !f.includes("/") && !["bump-version.js", "update-context.js", "sw.js"].includes(f)) {
      if (dialogRe.test(stripJs(src))) dlgBad.push(f);
    }
  }
  if (secBad.length) fail("Секреты в отслеживаемых файлах", secBad.join(", "));
  if (dlgBad.length) fail("Запрещённые системные диалоги (alert/confirm/prompt)", dlgBad.join(", "));
  if (!secBad.length && !dlgBad.length && targets.length) {
    ok(`Безопасность и правила (${targets.length} файлов без секретов и системных диалогов)`);
  }
} catch (e) {
  fail("Проверка безопасности", e);
}

// 6. Запуск автотестов (node:test)
if (fs.existsSync("tests")) {
  const allTests = fs.readdirSync("tests").filter(x => x.endsWith(".test.js")).sort();
  const testFiles = changedFiles ? getRelatedTests(changedFiles, allTests) : allTests;
  if (testFiles.length) {
    try {
      const cmd = `node --test ${testFiles.map(f => `"tests/${f}"`).join(" ")}`;
      execSync(cmd, { stdio: "pipe" });
      ok(`Автотесты (${testFiles.length} файлов): ${testFiles.join(", ")}`);
    } catch (e) {
      fail("Автотесты (node --test)", (e.stdout ? e.stdout.toString().trim() + "\n" : "") + (e.stderr ? e.stderr.toString().trim() : e.message));
    }
  } else if (changedFiles) {
    info("Связанных автотестов не найдено (--changed)");
  }
}

console.log(errors ? `\n❌ Найдено ошибок: ${errors}` : "\n✅ Весь проект проверен: ошибок нет!");
process.exit(errors ? 1 : 0);
