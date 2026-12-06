const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function makeNode(type, text, attrs = {}) {
  const node = {
    nodeType: type, // 1 = Element, 3 = Text
    data: type === 3 ? text : undefined,
    nodeValue: type === 3 ? text : undefined,
    tagName: type === 1 ? 'DIV' : undefined,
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

  body.appendChild(normalSpan);
  body.appendChild(protectedSpan);
  body.appendChild(dynSpan);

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

  const win = {
    console: { warn: () => {}, error: () => {} },
    NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1, FILTER_ACCEPT: 1, FILTER_REJECT: 2 },
    MutationObserver: function () { return { observe() {}, disconnect() {} }; },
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
  return { win, store, docEl, normalTxt, protectedTxt, dynTxt };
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
