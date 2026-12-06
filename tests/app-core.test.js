const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function makeMockEl(id = '') {
  return {
    id,
    innerHTML: '',
    textContent: '',
    value: '',
    style: {},
    classList: {
      toggle() {},
      add() {},
      remove() {},
      contains() { return false; }
    },
    addEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    remove() {}
  };
}

function loadApp(opts = {}) {
  const store = Object.assign({}, opts.storage || {});
  const els = new Map();
  const noop = () => {};
  const document = {
    documentElement: makeMockEl('html'),
    getElementById(id) {
      if (!els.has(id)) els.set(id, makeMockEl(id));
      return els.get(id);
    },
    createElement(tag) { return makeMockEl(tag); },
    body: Object.assign(makeMockEl('body'), { appendChild: noop }),
    querySelector: () => null,
    addEventListener: noop
  };
  const win = {
    console,
    Math,
    Date,
    Array,
    Number,
    String,
    JSON,
    document,
    navigator: { onLine: true, standalone: false },
    matchMedia: () => ({ matches: false }),
    localStorage: {
      getItem: k => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; }
    },
    addEventListener: noop,
    setInterval: () => 1,
    clearInterval: noop,
    MutationObserver: function () { return { observe() {}, disconnect() {} }; },
    inKentron: () => false,
    setTimeout,
    clearTimeout
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8'), ctx, { filename: 'app.js' });
  return { ctx, store };
}

test('app.js: esc экранирует спецсимволы HTML, а fmtT форматирует секунды', () => {
  const { ctx } = loadApp();
  assert.equal(vm.runInContext('esc(\'<b "x">&\')', ctx), '&lt;b &quot;x&quot;&gt;&amp;');
  assert.equal(ctx.fmtT(0), '0 мин');
  assert.equal(ctx.fmtT(2700), '45 мин');
  assert.equal(ctx.fmtT(5400), '1 ч 30 мин');
});

test('app.js: buildNav строит yandexnavi:// с промежуточными точками и пропускает выполненные', () => {
  const { ctx } = loadApp();
  assert.equal(ctx.buildNav([{ lat: 1, lon: 2, done: true }]), '#');

  const url = ctx.buildNav([
    { lat: 40.11, lon: 44.51, done: false },
    { lat: 40.12, lon: 44.52, done: true },
    { lat: 40.13, lon: 44.53, done: false }
  ]);
  assert.equal(
    url,
    'yandexnavi://build_route_on_map?lat_to=40.13&lon_to=44.53&lat_via_0=40.11&lon_via_0=44.51'
  );
});

test('app.js: solve находит оптимальный порядок и уважает закреплённую первой точку (pin)', () => {
  const { ctx } = loadApp();
  // Матрица 0=старт, 1, 2: выгоднее 0->2->1 (10+10=20) чем 0->1->2 (100+10=110)
  const D = [
    [0, 100, 10],
    [100, 0, 10],
    [10, 10, 0]
  ];
  assert.deepEqual(Array.from(ctx.solve(D, 2, 0)), [2, 1]);

  // Закрепляем точку 1 первой: P[0].pin = true
  vm.runInContext('P = [{ name: "A", pin: true }, { name: "B", pin: false }]', ctx);
  assert.deepEqual(Array.from(ctx.solve(D, 2, 0)), [1, 2]);
});

test('app.js: toggleP, clearDone, pin и del корректно обновляют список P и localStorage', () => {
  const { ctx, store } = loadApp({
    storage: {
      P: JSON.stringify([
        { name: 'Точка 1', lat: 40.1, lon: 44.5, done: false, pin: false },
        { name: 'Точка 2', lat: 40.2, lon: 44.6, done: false, pin: false }
      ])
    }
  });

  ctx.pin(1);
  let p = JSON.parse(store.P);
  assert.equal(p[0].pin, false);
  assert.equal(p[1].pin, true);

  ctx.toggleP(0);
  p = JSON.parse(store.P);
  assert.equal(p[0].done, true);

  ctx.clearDone();
  p = JSON.parse(store.P);
  assert.equal(p.length, 1);
  assert.equal(p[0].name, 'Точка 2');

  ctx.del(0);
  p = JSON.parse(store.P);
  assert.equal(p.length, 0);
});

test('app.js: etaBase использует DEP HH:MM или R_T0', () => {
  const t0 = 1700000000000;
  const a1 = loadApp({ storage: { R_T0: String(t0) } });
  assert.equal(a1.ctx.etaBase(), t0);

  const a2 = loadApp({ storage: { DEP: '09:30', R_T0: String(t0) } });
  const d = new Date(a2.ctx.etaBase());
  assert.equal(d.getHours(), 9);
  assert.equal(d.getMinutes(), 30);
});
