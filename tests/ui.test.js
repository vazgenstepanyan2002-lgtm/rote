const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function createEl(tag) {
  const attrs = {};
  const el = {
    tagName: String(tag || 'div').toUpperCase(),
    id: '',
    className: '',
    textContent: '',
    innerHTML: '',
    style: { cssText: '' },
    classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
    children: [],
    clicks: 0,
    setAttribute(k, v) { attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
    appendChild(child) {
      this.children.push(child);
      if (child.id) el._byId && el._byId.set(child.id, child);
      return child;
    },
    after() {},
    before() {},
    remove() {},
    querySelector() { return null; },
    click() { this.clicks++; }
  };
  return el;
}

function loadUi(opts = {}) {
  const store = Object.assign({}, opts.storage || {});
  const byId = new Map();
  const body = createEl('body');
  body._byId = byId;

  const vibrated = [];
  const docListeners = [];
  const winListeners = [];
  const noop = () => {};

  const document = {
    hidden: false,
    documentElement: { dataset: {} },
    body,
    createElement(tag) {
      const el = createEl(tag);
      el._byId = byId;
      return el;
    },
    getElementById(id) {
      if (byId.has(id)) return byId.get(id);
      for (const ch of body.children) {
        if (ch.id === id) return ch;
      }
      return null;
    },
    addEventListener(ev, fn) { docListeners.push({ ev, fn }); },
    removeEventListener: noop,
    querySelector: () => null,
    querySelectorAll: () => []
  };

  const win = {
    console,
    Math,
    Date,
    URLSearchParams,
    document,
    navigator: {
      userAgent: opts.ua || 'Linux Android',
      platform: opts.platform || 'Linux',
      maxTouchPoints: opts.maxTouchPoints || 0,
      vibrate: opts.hasVibrate === false ? undefined : (p => { vibrated.push(p); })
    },
    localStorage: {
      getItem: k => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; }
    },
    fetch: opts.fetch || (async () => ({ ok: false })),
    setTimeout: (fn) => { if (opts.runTimers) fn(); return 1; },
    clearTimeout: noop,
    MutationObserver: function () { return { observe() {}, disconnect() {} }; },
    addEventListener(ev, fn) { winListeners.push({ ev, fn }); },
    open: noop
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'ui.js'), 'utf8'), ctx, { filename: 'ui.js' });
  return { ctx, win, store, body, vibrated };
}

test('ui.js: toast создаёт #toast, ставит текст/класс и при err вызывает вибрацию', () => {
  const { ctx, body, vibrated } = loadUi();
  ctx.toast('Сохранено');
  const t = ctx.document.getElementById('toast');
  assert.ok(t);
  assert.equal(t.textContent, 'Сохранено');
  assert.equal(t.className, 'show ok');
  assert.equal(vibrated.length, 0);

  ctx.toast('Сбой', 'err');
  assert.equal(t.className, 'show err');
  assert.equal(JSON.stringify(vibrated[0]), JSON.stringify([60, 40, 60]));
  assert.equal(body.children.filter(c => c.id === 'toast').length, 1);
});

test('ui.js: busy считает вложенные вызовы и корректно снимает класс on', () => {
  const { ctx } = loadUi();
  ctx.busy(1);
  ctx.busy(1);
  const b = ctx.document.getElementById('busy');
  assert.equal(b.className, 'on');
  ctx.busy(0);
  assert.equal(b.className, 'on');
  ctx.busy(0);
  assert.equal(b.className, '');
  ctx.busy(0);
  assert.equal(b.className, '');
});

test('ui.js: gmapsUrl и sysUrl строят корректные ссылки для Android и iOS', () => {
  const android = loadUi({ ua: 'Mozilla/5.0 (Linux; Android 14)' });
  const hMulti = 'yandexnavi://build_route_on_map?lat_via_0=40.1&lon_via_0=44.5&lat_to=40.2&lon_to=44.6';
  const hSingle = 'yandexnavi://build_route_on_map?lat_to=40.2&lon_to=44.6';

  assert.equal(
    android.ctx.gmapsUrl(hMulti),
    'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=40.2,44.6&waypoints=40.1%2C44.5'
  );
  assert.equal(android.ctx.sysUrl(hSingle), 'geo:40.2,44.6?q=40.2,44.6');
  assert.ok(android.ctx.sysUrl(hMulti).startsWith('https://www.google.com/maps/dir/'));

  const ios = loadUi({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', hasVibrate: false });
  assert.equal(ios.ctx.sysUrl(hSingle), 'https://maps.apple.com/?daddr=40.2,44.6&dirflg=d');
});

test('ui.js: navMode возвращает sys по умолчанию и ya при NAV=ya', () => {
  const u1 = loadUi();
  assert.equal(u1.ctx.navMode(), 'sys');
  const u2 = loadUi({ storage: { NAV: 'ya' } });
  assert.equal(u2.ctx.navMode(), 'ya');
});

test('ui.js: iosHaptic создаёт скрытый label[for=_iosHapticSw] без pointer-events:none и кликает по нему', () => {
  const { ctx, body } = loadUi({ ua: 'iPhone', hasVibrate: false });
  ctx.vib(40);
  const lb = body.children.find(c => c.tagName === 'LABEL');
  const cb = body.children.find(c => c.id === '_iosHapticSw');
  assert.ok(lb && cb);
  assert.equal(lb.getAttribute('for'), '_iosHapticSw');
  assert.equal(cb.getAttribute('switch'), '');
  assert.ok(!lb.style.cssText.includes('pointer-events'));
  assert.equal(lb.clicks, 1);
});

test('ui.js: getVerText форматирует 14-значную версию из APP_V', () => {
  const { win } = loadUi({ storage: { APP_V: '20261206180528' } });
  let res = '';
  win.getVerText(txt => { res = txt; });
  assert.equal(res, 'Версия от 06.12.2026 18:05');
});

test('ui.js: getThemePref и resolveTheme корректно определяют тему и авто-режим', () => {
  const u1 = loadUi();
  assert.equal(u1.win.getThemePref(), 'dark');
  assert.equal(u1.win.resolveTheme('auto', new Date('2026-12-08T12:00:00')), 'light');
  assert.equal(u1.win.resolveTheme('auto', new Date('2026-12-08T23:00:00')), 'dark');

  const u2 = loadUi({ storage: { EB_THEME: 'light' } });
  assert.equal(u2.win.getThemePref(), 'light');
  assert.equal(u2.win.resolveTheme(), 'light');
});

test('ui.js: cycleTheme переключает dark -> light -> auto -> dark и обновляет dataset.theme', () => {
  const { win, store } = loadUi();
  assert.equal(win.cycleTheme(), 'light');
  assert.equal(store.EB_THEME, 'light');
  assert.equal(win.document.documentElement.dataset.theme, 'light');

  assert.equal(win.cycleTheme(), 'auto');
  assert.equal(store.EB_THEME, 'auto');

  assert.equal(win.cycleTheme(), 'dark');
  assert.equal(store.EB_THEME, 'dark');
  assert.equal(win.document.documentElement.dataset.theme, 'dark');
});

test('CSS: style.css и admin.css содержат токены, tabular-nums, скелетон и reduced-motion', () => {
  const st = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  const ad = fs.readFileSync(path.join(ROOT, 'admin.css'), 'utf8');
  for (const token of [':root', 'html[data-theme="light"]', 'tabular-nums', '.eb-skel', 'prefers-reduced-motion']) {
    assert.ok(st.includes(token), 'style.css missing ' + token);
  }
  for (const token of [':root', 'tabular-nums', '.eb-skel', 'prefers-reduced-motion']) {
    assert.ok(ad.includes(token), 'admin.css missing ' + token);
  }
});
