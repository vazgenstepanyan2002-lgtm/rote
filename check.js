const fs = require("fs");
const vm = require("vm");
const { execSync } = require("child_process");

let errors = 0;
const ok = msg => console.log("\x1b[32m✔\x1b[0m", msg);
const fail = (msg, err) => { errors++; console.error("\x1b[31m✖\x1b[0m", msg, "\n ", err.message || err); };

// 1. Проверка всех JS-файлов
for (const f of fs.readdirSync(".").filter(x => x.endsWith(".js") && x !== "check.js")) {
  try {
    execSync(`node --check "${f}"`, { stdio: "pipe" });
    ok(`JS: ${f}`);
  } catch (e) {
    fail(`JS: ${f}`, e.stderr ? e.stderr.toString().trim() : e);
  }
}

// 2. Проверка всех JSON-файлов
for (const f of fs.readdirSync(".").filter(x => x.endsWith(".json"))) {
  try {
    JSON.parse(fs.readFileSync(f, "utf8"));
    ok(`JSON: ${f}`);
  } catch (e) {
    fail(`JSON: ${f}`, e);
  }
}

// 3. Проверка встроенных <script> и <style> внутри HTML-файлов
for (const f of fs.readdirSync(".").filter(x => x.endsWith(".html"))) {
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
for (const f of fs.readdirSync(".").filter(x => x.endsWith(".css")).sort()) {
  const css = fs.readFileSync(f, "utf8");
  const open = (css.match(/\{/g) || []).length;
  const close = (css.match(/\}/g) || []).length;
  if (open === close) ok(`CSS: ${f}`);
  else fail(`CSS: ${f}`, `Не совпадают скобки: { = ${open}, } = ${close}`);
}

// 5. Проверка ASSETS в sw.js и синхронности PWA-версии
if (fs.existsSync("sw.js") && fs.existsSync("version.json")) {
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
    }
    ok(`PWA кэш и версия (${vJson}, ${assets.length} ресурсов в sw.js)`);
  } catch (e) {
    fail("PWA кэш и синхронность версии", e);
  }
}

// 5.5. Проверка changelog.json (3 языка ru/hy/en и отсутствие сырых коммитов)
if (fs.existsSync("changelog.json")) {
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
      chkTr(entry.title, `changelog[${idx}].title`);
      if (!Array.isArray(entry.items) || !entry.items.length) throw new Error(`changelog[${idx}].items: должен быть непустым массивом`);
      entry.items.forEach((it, j) => chkTr(it, `changelog[${idx}].items[${j}]`));
    });
    ok(`changelog.json (${cl.length} версий на 3 языках: ru, hy, en)`);
  } catch (e) {
    fail("changelog.json (3 языка)", e);
  }
}

// 6. Запуск автотестов (node:test)
if (fs.existsSync("tests")) {
  const testFiles = fs.readdirSync("tests").filter(x => x.endsWith(".test.js")).sort();
  if (testFiles.length) {
    try {
      const cmd = `node --test ${testFiles.map(f => `"tests/${f}"`).join(" ")}`;
      execSync(cmd, { stdio: "pipe" });
      ok(`Автотесты (${testFiles.length} файлов): ${testFiles.join(", ")}`);
    } catch (e) {
      fail("Автотесты (node --test)", (e.stdout ? e.stdout.toString().trim() + "\n" : "") + (e.stderr ? e.stderr.toString().trim() : e.message));
    }
  }
}

console.log(errors ? `\n❌ Найдено ошибок: ${errors}` : "\n✅ Весь проект проверен: ошибок нет!");
process.exit(errors ? 1 : 0);
