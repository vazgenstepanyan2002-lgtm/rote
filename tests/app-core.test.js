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
    querySelectorAll: () => [],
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

test('app.js: toggleDone/toggleP синхронизируют P↔CUR точечно (не закрывают соседний заказ в 10 м) и вызывают renderOut при ошибке localStorage (B-32)', () => {
  const store = {
    P: JSON.stringify([
      { name: 'Комитаса 12, кв 5', lat: 40.2000, lon: 44.5000, done: false },
      { name: 'Комитаса 12, кв 80', lat: 40.20005, lon: 44.50005, done: false }
    ])
  };
  let failSet = false;
  const els = new Map();
  const noop = () => {};
  const document = {
    documentElement: makeMockEl('html'),
    getElementById(id) { if (!els.has(id)) els.set(id, makeMockEl(id)); return els.get(id); },
    createElement: tag => makeMockEl(tag),
    body: Object.assign(makeMockEl('body'), { appendChild: noop }),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: noop
  };
  const win = {
    console, Math, Date, Array, Number, String, JSON, document,
    navigator: { onLine: true, standalone: false },
    matchMedia: () => ({ matches: false }),
    localStorage: {
      getItem: k => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { if (failSet && k === 'R_SAVE') throw new Error('QuotaExceededError'); store[k] = String(v); },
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

  const cur = [
    { name: 'Комитаса 12, кв 5', lat: 40.2000, lon: 44.5000, done: false, sub: '+10 мин' },
    { name: 'Комитаса 12, кв 80', lat: 40.20005, lon: 44.50005, done: false, sub: '+12 мин' }
  ];
  ctx.renderOut(cur, { lat: 40.19, lon: 44.5 }, 1200, 3000, false);

  // Проверяем разметку renderOut: нет inline onclick="toggleDone(...)" и нет stopPropagation на .pt-nav
  const outHtml = els.get('o').innerHTML;
  assert.ok(!outHtml.includes('onclick="toggleDone('), 'не должно быть inline onclick="toggleDone"');
  assert.ok(!outHtml.includes('event.stopPropagation()'), 'на .pt-nav не должно быть event.stopPropagation()');

  // При ошибке localStorage.setItem('R_SAVE') renderOut всё равно обновляет #o, а второй соседний заказ не закрывается
  failSet = true;
  ctx.toggleDone(0);
  const pAfter = JSON.parse(store.P);
  assert.equal(pAfter[0].done, true);
  assert.equal(pAfter[1].done, false);
  assert.ok(els.get('o').innerHTML.includes('<li class="done">'));
});

test('app.js: делегированный клик по .done-btn в ol закрывает реальный индекс после drag-and-drop (B-32)', () => {
  const { ctx } = loadApp({
    storage: {
      P: JSON.stringify([
        { name: 'Адрес A', lat: 40.1, lon: 44.5, done: false },
        { name: 'Адрес B', lat: 40.2, lon: 44.6, done: false }
      ])
    }
  });
  const li0 = { tag: 'LI' };
  const li1 = { tag: 'LI' };
  const olListeners = {};
  const mockOl = {
    children: [li0, li1],
    addEventListener(ev, fn) { olListeners[ev] = fn; },
    querySelectorAll() { return []; }
  };
  const oEl = ctx.document.getElementById('o');
  oEl.querySelector = sel => (sel === 'ol' ? mockOl : null);

  const cur = [
    { name: 'Адрес A', lat: 40.1, lon: 44.5, done: false },
    { name: 'Адрес B', lat: 40.2, lon: 44.6, done: false }
  ];
  ctx.renderOut(cur, { lat: 40.1, lon: 44.5 }, 600, 1000, false);

  // Имитируем drag-and-drop: переставили Адрес B (li1) на позицию 0
  mockOl.children = [li1, li0];
  cur.reverse();

  // Клик по .done-btn внутри li0 (теперь это индекс 1 — Адрес A!)
  const fakeBtn = { closest: sel => (sel === '.done-btn' ? fakeBtn : sel === 'li' ? li0 : null) };
  olListeners.click({ target: fakeBtn });

  assert.equal(ctx.window.CUR[0].name, 'Адрес B');
  assert.equal(ctx.window.CUR[0].done, false);
  assert.equal(ctx.window.CUR[1].name, 'Адрес A');
  assert.equal(ctx.window.CUR[1].done, true);
  assert.equal(olListeners.touchcancel, olListeners.touchend, 'touchcancel должен вызывать endDrag');
});

test('app.js: повторный askKentron резолвит предыдущий промис в null и addSpec/go защищены от двойного клика (B-35)', async () => {
  const { ctx, store } = loadApp();
  const p1 = ctx.askKentron([{ name: 'Абовяна 1' }]);
  const p2 = ctx.askKentron([{ name: 'Маштоца 2' }]);
  assert.equal(await p1, null);
  ctx.document.getElementById('kzGo').onclick();
  assert.equal(await p2, 'keep');

  // Защита от двойного клика в addSpec()
  let geoCalls = 0, resolveGeo = null;
  ctx.window.GeoService = {
    getPosition: () => new Promise(r => { geoCalls++; resolveGeo = r; })
  };
  ctx.document.getElementById('pn').value = 'Точка X';
  ctx.document.getElementById('pc').value = '';
  const a1 = ctx.addSpec();
  const a2 = ctx.addSpec();
  assert.equal(geoCalls, 1, 'второй одновременный вызов addSpec не должен запускать повторный запрос GPS');
  resolveGeo({ lat: 40.18, lon: 44.51 });
  await Promise.all([a1, a2]);
  const savedSpec = JSON.parse(store.SPEC);
  assert.equal(savedSpec.filter(x => x.name === 'Точка X').length, 1);

  // Защита от двойного клика в go()
  let goGeoCalls = 0, resolveGoGeo = null;
  ctx.window.GeoService = {
    getPosition: () => new Promise((_r, rej) => { goGeoCalls++; resolveGoGeo = () => rej(new Error('denied')); })
  };
  vm.runInContext('P = [{ name: "Точка 1", lat: 40.15, lon: 44.5, done: false }]', ctx);
  ctx.document.getElementById('ret').checked = false;
  const g1 = ctx.go();
  const g2 = ctx.go();
  assert.equal(goGeoCalls, 1, 'повторный клик go() во время выполнения должен игнорироваться');
  resolveGoGeo();
  await Promise.all([g1, g2]);
});

test('app.js: ptAddMdl имеет отдельный шаг в history через NavBack и popstate не закрывает ptMdl раньше времени (B-35)', () => {
  const store = {};
  const els = new Map();
  const observers = [];
  const winListeners = {};
  const histStack = [null];
  const makeClassEl = id => {
    const cls = new Set();
    return Object.assign(makeMockEl(id), {
      classList: {
        add(c) { cls.add(c); },
        remove(c) { cls.delete(c); },
        toggle(c, f) { if (f === undefined) { if (cls.has(c)) cls.delete(c); else cls.add(c); } else if (f) cls.add(c); else cls.delete(c); },
        contains(c) { return cls.has(c); }
      }
    });
  };
  const noop = () => {};
  const document = {
    readyState: 'complete',
    documentElement: makeClassEl('html'),
    getElementById(id) { if (!els.has(id)) els.set(id, makeClassEl(id)); return els.get(id); },
    createElement: tag => makeClassEl(tag),
    body: Object.assign(makeClassEl('body'), { appendChild: noop }),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: noop
  };
  const history = {
    get state() { return histStack[histStack.length - 1]; },
    pushState(st) { histStack.push(st); },
    go(delta) {
      for (let i = 0; i < Math.abs(delta) && histStack.length > 1; i++) histStack.pop();
      if (winListeners.popstate) winListeners.popstate({ state: history.state, stopImmediatePropagation: noop });
    },
    back() { history.go(-1); }
  };
  const pendingTimers = [];
  const win = {
    console, Math, Date, Array, Number, String, JSON, document, history,
    location: { href: 'https://eurobaza.web.app/' },
    navigator: { onLine: true, standalone: false },
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: fn => { fn(); return 0; },
    localStorage: { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    addEventListener(ev, fn) { winListeners[ev] = fn; },
    setInterval: () => 1,
    clearInterval: noop,
    setTimeout: fn => { const id = pendingTimers.length + 1; pendingTimers.push({ id, fn, cleared: false }); return id; },
    clearTimeout: id => { const t = pendingTimers.find(x => x.id === id); if (t) t.cleared = true; },
    MutationObserver: function (cb) {
      return { observe(el) { observers.push({ el, cb }); }, disconnect() {} };
    },
    inKentron: () => false
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'storage.js'), 'utf8'), ctx, { filename: 'storage.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8'), ctx, { filename: 'app.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'ui.js'), 'utf8'), ctx, { filename: 'ui.js' });

  const ptMdl = document.getElementById('ptMdl');
  const ptAddMdl = document.getElementById('ptAddMdl');
  const notifyAll = () => observers.forEach(o => o.cb());

  // Открываем ptMdl -> mdl:ptMdl
  ptMdl.classList.add('open');
  notifyAll();
  assert.equal(history.state && history.state.id, 'mdl:ptMdl');

  // Открываем ptAddMdl -> mdl:ptAddMdl поверх mdl:ptMdl
  ctx.openAddSpec();
  notifyAll();
  assert.equal(history.state && history.state.id, 'mdl:ptAddMdl');

  // Первое «Назад» закрывает только ptAddMdl, ptMdl остаётся открыт
  history.back();
  assert.equal(ptAddMdl.classList.contains('open'), false);
  assert.equal(ptMdl.classList.contains('open'), true);
  assert.equal(history.state && history.state.id, 'mdl:ptMdl');

  // Второе «Назад» закрывает ptMdl
  history.back();
  assert.equal(ptMdl.classList.contains('open'), false);

  // Закрытие и немедленное переоткрытие оставляет ptMdl в стеке и не делает лишний history.back()
  ptMdl.classList.add('open');
  notifyAll();
  ptMdl.classList.remove('open');
  notifyAll();
  ptMdl.classList.add('open');
  notifyAll();
  pendingTimers.forEach(t => { if (!t.cleared) { t.cleared = true; t.fn(); } });
  assert.equal(ptMdl.classList.contains('open'), true);
  assert.equal(history.state && history.state.id, 'mdl:ptMdl');
});

test('app.js: B-19 — controllerchange откладывает reload при busy и chk ждёт installing -> installed перед SKIP_WAITING', async () => {
  const store = { APP_V: '20261210000001' };
  const swListeners = {};
  const winListeners = {};
  const intervals = [];
  let reloaded = 0;
  let skipWaitingSent = 0;
  let swStateListeners = [];
  const installingSw = {
    state: 'installing',
    addEventListener(ev, fn) { if (ev === 'statechange') swStateListeners.push(fn); },
    removeEventListener(ev, fn) { swStateListeners = swStateListeners.filter(x => x !== fn); },
    postMessage(msg) { if (msg && msg.type === 'SKIP_WAITING') skipWaitingSent++; }
  };
  const reg = {
    waiting: null,
    installing: null,
    async update() {
      reg.installing = installingSw;
    }
  };
  const els = new Map();
  const noop = () => {};
  const document = {
    hidden: false,
    documentElement: makeMockEl('html'),
    getElementById(id) {
      if (id === 'ocrLiveCam') return null;
      if (!els.has(id)) els.set(id, makeMockEl(id));
      return els.get(id);
    },
    createElement: tag => makeMockEl(tag),
    body: Object.assign(makeMockEl('body'), { appendChild: noop }),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: noop
  };
  const win = {
    console, Math, Date, Array, Number, String, JSON, Promise, document,
    navigator: {
      onLine: true,
      standalone: false,
      serviceWorker: {
        controller: {},
        addEventListener(ev, fn) { swListeners[ev] = fn; },
        async getRegistration() { return reg; }
      }
    },
    location: { reload() { reloaded++; } },
    matchMedia: () => ({ matches: false }),
    localStorage: {
      getItem: k => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; }
    },
    fetch: async () => ({ ok: true, json: async () => ({ v: '20261210000002' }) }),
    addEventListener(ev, fn) { winListeners[ev] = fn; },
    setInterval: (fn) => { intervals.push(fn); return intervals.length; },
    clearInterval: noop,
    MutationObserver: function () { return { observe() {}, disconnect() {} }; },
    inKentron: () => false,
    setTimeout,
    clearTimeout,
    _ocrScanning: true
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8'), ctx, { filename: 'app.js' });
  await new Promise(r => setImmediate(r));

  // Пока _ocrScanning === true, chk() не шлёт SKIP_WAITING и controllerchange не перезагружает сразу
  assert.equal(skipWaitingSent, 0);
  swListeners.controllerchange();
  assert.equal(reloaded, 0, 'reload должен быть отложен пока активно _ocrScanning');

  // Снимаем busy — таймер ожидания reload должен выполнить отложенную перезагрузку
  win._ocrScanning = false;
  intervals[intervals.length - 1]();
  assert.equal(reloaded, 1);

  // Второй сценарий: chk() при !busy ждёт installing -> installed, затем шлёт SKIP_WAITING
  let skip2 = 0, rel2 = 0;
  let stCbs = [];
  const sw2 = {
    state: 'installing',
    addEventListener(ev, fn) { if (ev === 'statechange') stCbs.push(fn); },
    removeEventListener(ev, fn) { stCbs = stCbs.filter(x => x !== fn); },
    postMessage(msg) { if (msg && msg.type === 'SKIP_WAITING') skip2++; }
  };
  const reg2 = { waiting: null, installing: null, async update() { reg2.installing = sw2; } };
  const store2 = { APP_V: '20261210000001' };
  const els2 = new Map();
  const doc2 = {
    hidden: false,
    documentElement: makeMockEl('html'),
    getElementById(id) {
      if (id === 'ocrLiveCam') return null;
      if (!els2.has(id)) els2.set(id, makeMockEl(id));
      return els2.get(id);
    },
    createElement: tag => makeMockEl(tag),
    body: Object.assign(makeMockEl('body'), { appendChild: noop }),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: noop
  };
  const win2 = {
    console, Math, Date, Array, Number, String, JSON, Promise, document: doc2,
    navigator: {
      onLine: true, standalone: false,
      serviceWorker: { controller: {}, addEventListener: noop, async getRegistration() { return reg2; } }
    },
    location: { reload() { rel2++; } },
    matchMedia: () => ({ matches: false }),
    localStorage: {
      getItem: k => (Object.prototype.hasOwnProperty.call(store2, k) ? store2[k] : null),
      setItem: (k, v) => { store2[k] = String(v); },
      removeItem: k => { delete store2[k]; }
    },
    fetch: async () => ({ ok: true, json: async () => ({ v: '20261210000002' }) }),
    addEventListener: noop,
    setInterval: () => 1,
    clearInterval: noop,
    MutationObserver: function () { return { observe() {}, disconnect() {} }; },
    inKentron: () => false,
    setTimeout,
    clearTimeout
  };
  win2.window = win2;
  const ctx2 = vm.createContext(win2);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8'), ctx2, { filename: 'app.js' });
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));
  assert.equal(skip2, 0, 'не должен слать SKIP_WAITING пока SW в состоянии installing');
  assert.equal(rel2, 0, 'не должен делать reload со старым кэшем пока SW ставится');
  sw2.state = 'installed';
  reg2.installing = null;
  reg2.waiting = sw2;
  stCbs.slice().forEach(fn => fn());
  await new Promise(r => setImmediate(r));
  assert.equal(skip2, 1, 'после перехода в installed должен отправить SKIP_WAITING');
});
