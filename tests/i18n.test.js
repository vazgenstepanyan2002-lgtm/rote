const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function makeNode(type, text, attrs = {}, tagName = 'DIV') {
  const node = {
    nodeType: type, // 1 = Element, 3 = Text
    data: type === 3 ? text : undefined,
    nodeValue: type === 3 ? text : undefined,
    tagName: type === 1 ? tagName : undefined,
    isConnected: true,
    parentElement: null,
    parentNode: null,
    childNodes: [],
    dataset: {},
    className: '',
    innerHTML: '',
    style: {},
    classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
    setAttribute(k, v) { attrs[k] = String(v); },
    appendChild(ch) {
      ch.parentNode = node;
      ch.parentElement = node;
      node.childNodes.push(ch);
      return ch;
    },
    querySelectorAll() { return []; },
    querySelector() { return null; }
  };
  return node;
}

function loadI18n(opts = {}) {
  const store = Object.assign({}, opts.storage || {});
  const body = makeNode(1, '');
  const normalSpan = makeNode(1, '');
  const normalTxt = makeNode(3, 'Настройки');
  normalSpan.appendChild(normalTxt);

  const protectedSpan = makeNode(1, '', { 'data-no-i18n': '1' });
  const protectedTxt = makeNode(3, 'Настройки');
  protectedSpan.appendChild(protectedTxt);

  const dynSpan = makeNode(1, '');
  const dynTxt = makeNode(3, 'Весь путь: ~1 ч 30 мин • 12 км');
  dynSpan.appendChild(dynTxt);

  const scriptEl = makeNode(1, '', {}, 'SCRIPT');
  const scriptTxt = makeNode(3, 'Настройки');
  scriptEl.appendChild(scriptTxt);

  const styleEl = makeNode(1, '', {}, 'STYLE');
  const styleTxt = makeNode(3, 'Настройки');
  styleEl.appendChild(styleTxt);

  body.appendChild(normalSpan);
  body.appendChild(protectedSpan);
  body.appendChild(dynSpan);
  body.appendChild(scriptEl);
  body.appendChild(styleEl);

  const docEl = { lang: 'ru' };
  const document = {
    documentElement: docEl,
    title: 'EuroBaza',
    body,
    getElementById: () => null,
    createElement: () => makeNode(1, ''),
    createTreeWalker(root, _what, flt) {
      const flat = [];
      (function collect(n) {
        for (const c of n.childNodes || []) {
          if (flt && flt.acceptNode && flt.acceptNode(c) === 2) continue;
          if (c.nodeType === 3) flat.push(c);
          else collect(c);
        }
      })(root);
      let idx = -1;
      return {
        nextNode() {
          idx++;
          return idx < flat.length ? flat[idx] : null;
        }
      };
    },
    querySelector: () => null,
    querySelectorAll: () => []
  };

  const moCallbacks = [];
  const win = {
    console: { warn: () => {}, error: () => {} },
    NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1, FILTER_ACCEPT: 1, FILTER_REJECT: 2 },
    MutationObserver: function (cb) { moCallbacks.push(cb); return { observe() {}, disconnect() {} }; },
    queueMicrotask,
    document,
    localStorage: {
      getItem: k => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); }
    },
    fetch: () => Promise.resolve({ ok: false })
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8'), ctx, { filename: 'i18n.js' });
  return { win, store, docEl, normalTxt, protectedTxt, dynTxt, scriptTxt, styleTxt, moCallbacks };
}

test('auto-translations.json: валидный JSON и у каждого ключа есть переводы [hy, en]', () => {
  const raw = fs.readFileSync(path.join(ROOT, 'auto-translations.json'), 'utf8');
  const data = JSON.parse(raw);
  assert.equal(typeof data, 'object');
  const keys = Object.keys(data);
  assert.ok(keys.length > 0);
  for (const k of keys) {
    assert.ok(Array.isArray(data[k]) && data[k].length === 2, `Ключ "${k}" должен содержать [hy, en]`);
    assert.equal(typeof data[k][0], 'string');
    assert.equal(typeof data[k][1], 'string');
    assert.ok(data[k][0].trim().length > 0, `Пустой hy-перевод для "${k}"`);
    assert.ok(data[k][1].trim().length > 0, `Пустой en-перевод для "${k}"`);
  }
});

test('i18n.js: setAppLang переключает ru/hy/en, обновляет LANG_SR и уважает data-no-i18n', () => {
  const { win, store, docEl, normalTxt, protectedTxt, dynTxt } = loadI18n();
  assert.equal(win.getLang(), 'ru');
  assert.equal(win.LANG_SR, 'ru-RU');

  win.setAppLang('hy');
  assert.equal(win.getLang(), 'hy');
  assert.equal(store.LANG, 'hy');
  assert.equal(docEl.lang, 'hy');
  assert.equal(win.LANG_SR, 'hy-AM');
  assert.equal(normalTxt.data, 'Կարգավորումներ');
  assert.equal(protectedTxt.data, 'Настройки');
  assert.ok(dynTxt.data.includes('ժ') && dynTxt.data.includes('կմ'));

  win.setAppLang('en');
  assert.equal(win.getLang(), 'en');
  assert.equal(win.LANG_SR, 'en-US');
  assert.equal(normalTxt.data, 'Settings');
  assert.equal(protectedTxt.data, 'Настройки');
  assert.ok(dynTxt.data.includes('h') && dynTxt.data.includes('km'));

  win.setAppLang('ru');
  assert.equal(win.getLang(), 'ru');
  assert.equal(normalTxt.data, 'Настройки');
});

test('i18n.js: B-20 регулярки шт/Город ·/Записей, защита SCRIPT/STYLE, валидация targetLang и новые ключи', async () => {
  const { win, scriptTxt, styleTxt, moCallbacks } = loadI18n();

  // 1. Граница слова в шт и перевод хвоста в скобках
  assert.equal(win.i18nTranslateText('10 штук', 'hy'), '10 штук');
  assert.equal(win.i18nTranslateText('10 штук', 'en'), '10 штук');
  assert.equal(win.i18nTranslateText('10 шт (Город)', 'hy'), '10 հատ (Քաղաք)');
  assert.equal(win.i18nTranslateText('10 шт (Город)', 'en'), '10 pcs (City)');

  // 2. Город · ... и Район · ... переводят правую часть
  assert.equal(win.i18nTranslateText('Город · 5 шт', 'hy'), 'Քաղաք · 5 հատ');
  assert.equal(win.i18nTranslateText('Город · 5 шт', 'en'), 'City · 5 pcs');
  assert.equal(win.i18nTranslateText('Район · 12 км', 'en'), 'Region · 12 km');

  // 3. Записей: 5 (12 шт) переводит шт перед скобкой
  assert.equal(win.i18nTranslateText('Записей: 5 (12 шт)', 'hy'), 'Գրառումներ՝ 5 (12 հատ)');
  assert.equal(win.i18nTranslateText('Записей: 5 (12 шт)', 'en'), 'Entries: 5 (12 pcs)');

  // 4. Невалидный targetLang не бросает TypeError
  assert.equal(win.i18nTranslateText('12 км', 'de'), '12 км');
  assert.equal(win.i18nTranslateText('Настройки', 'xx'), 'Настройки');

  // 5. Новые переводы на 3 языка (B-20 / B-26)
  const newKeys = [
    'Позиция мебели',
    'Кол-во (шт)',
    'Слишком много неверных попыток. Подождите 5 минут',
    'URL должен начинаться с https://',
    'Нет подключения к базе',
    'Нет связи с базой'
  ];
  for (const k of newKeys) {
    assert.notEqual(win.i18nTranslateText(k, 'hy'), k, `Нет hy перевода для "${k}"`);
    assert.notEqual(win.i18nTranslateText(k, 'en'), k, `Нет en перевода для "${k}"`);
  }

  // 6. SCRIPT и STYLE игнорируются даже при characterData мутациях
  win.setAppLang('hy');
  assert.equal(scriptTxt.data, 'Настройки');
  assert.equal(styleTxt.data, 'Настройки');
  moCallbacks.forEach(cb => cb([
    { type: 'characterData', target: scriptTxt },
    { type: 'characterData', target: styleTxt }
  ]));
  await Promise.resolve();
  assert.equal(scriptTxt.data, 'Настройки');
  assert.equal(styleTxt.data, 'Настройки');

  // 7. В словаре D нет дубликатов ключей 'Вы' и 'Скопировано'
  const src = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
  assert.equal((src.match(/^\s*'Вы'\s*:/gm) || []).length, 1);
  assert.equal((src.match(/^\s*'Скопировано'\s*:/gm) || []).length, 1);

  // 8. Переводы обновлённого дизайна (без эмодзи и подписи фонов)
  assert.equal(win.i18nTranslateText('Адреса в списке (5)', 'hy'), 'Հասցեները ցանկում (5)');
  assert.equal(win.i18nTranslateText('Адреса в списке (5)', 'en'), 'Addresses (5)');
  assert.equal(win.i18nTranslateText('Фон 2/8: Космос', 'hy'), 'Ֆոն 2/8՝ Տիեզերք');
  assert.equal(win.i18nTranslateText('Фон 2/8: Космос', 'en'), 'Background 2/8: Cosmos');
});
