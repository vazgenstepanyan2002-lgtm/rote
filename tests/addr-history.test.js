const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function loadAppForHist(opts = {}) {
  const store = Object.assign({}, opts.storage || {});
  const fbWrites = [];
  const fbDeletes = [];
  const fbData = opts.fbData || null;

  const docEls = new Map();
  const makeEl = id => ({
    id,
    innerHTML: '',
    textContent: '',
    value: '',
    checked: false,
    style: {},
    classList: {
      _set: new Set(),
      add(c) { this._set.add(c); },
      remove(c) { this._set.delete(c); },
      contains(c) { return this._set.has(c); },
      toggle(c, f) { if (f) this._set.add(c); else this._set.delete(c); }
    },
    after: () => {},
    remove: () => {},
    appendChild: () => {},
    querySelectorAll: () => [],
    querySelector: () => null
  });

  const document = {
    documentElement: makeEl('html'),
    getElementById: id => {
      if (!docEls.has(id)) docEls.set(id, makeEl(id));
      return docEls.get(id);
    },
    createElement: () => makeEl('tmp'),
    querySelector: () => null,
    addEventListener: () => {},
    body: Object.assign(makeEl('body'), { appendChild: () => {} })
  };

  const firebase = {
    apps: [{}],
    auth: () => ({ currentUser: { uid: 'fb-1' } }),
    database: () => ({
      ref: (p) => ({
        set: (v) => { fbWrites.push({ path: p, val: v }); return Promise.resolve(); },
        remove: () => { fbDeletes.push(p); return Promise.resolve(); },
        once: async () => ({ val: () => fbData })
      })
    })
  };

  const ctx = {
    console,
    Math,
    Date,
    Promise,
    JSON,
    String,
    Array,
    Object,
    Number,
    RegExp,
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
    addEventListener: () => {},
    navigator: { onLine: true, standalone: false },
    matchMedia: () => ({ matches: false }),
    MutationObserver: function() { return { observe: () => {} }; },
    document,
    history: { state: null, pushState: () => {}, back: () => {} },
    localStorage: {
      getItem: k => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; }
    },
    firebase,
    toast: () => {},
    askC: async () => true
  };
  ctx.window = ctx;

  const code = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  vm.runInNewContext(code, ctx, { filename: 'app.js' });
  ctx.askC = async () => true;
  return { win: ctx, store, fbWrites, fbDeletes, docEls };
}

test('addrHistory: дедупликация в пределах дня, обрезка >30 дней и слияние с Firebase', () => {
  const { win } = loadAppForHist();
  const u = win._addrHistUtils;
  const now = new Date('2026-12-18T12:00:00').getTime();

  let m = {};
  m = u.upsertAddrHist(m, { name: 'Абовяна 10', lat: 40.181, lon: 44.514, ts: now - 60000 }, now).map;
  // Повторный адрес рядом (<35м) обновляет запись, не создавая дубль
  m = u.upsertAddrHist(m, { name: 'ул. Абовяна, 10', lat: 40.18105, lon: 44.51405, ts: now }, now).map;

  const today = u.histDayKey(now);
  assert.equal(m[today].length, 1);
  assert.equal(m[today][0].name, 'ул. Абовяна, 10');

  // Запись старше 30 дней должна удаляться при pruneAddrHist
  const oldDay = u.histDayKey(now - 35 * 86400000);
  m[oldDay] = [{ name: 'Старый адрес', lat: 40.1, lon: 44.5, ts: now - 35 * 86400000 }];
  const pruned = u.pruneAddrHist(m, now);
  assert.equal(pruned[oldDay], undefined);
  assert.equal(pruned[today].length, 1);

  // Слияние локальной истории с серверной
  const yesterday = u.histDayKey(now - 86400000);
  const merged = u.mergeAddrHist(pruned, {
    [yesterday]: { c_401900_445200: { name: 'Комитаса 25', lat: 40.19, lon: 44.52, ts: now - 86400000 } }
  }, now);
  assert.equal(merged[today].length, 1);
  assert.equal(merged[yesterday].length, 1);
  assert.equal(merged[yesterday][0].name, 'Комитаса 25');
});

test('addrHistory: recordAddrHist пишет локально и в users/<uid>/addrHistory, удаление чистит оба', async () => {
  const env = loadAppForHist({
    storage: { ADM_UID: 'drv-42' }
  });

  env.win.recordAddrHist({ name: 'Тигран Мец 5', lat: 40.17, lon: 44.51 });
  const saved = JSON.parse(env.store.ADDR_HIST);
  const days = Object.keys(saved);
  assert.equal(days.length, 1);
  assert.equal(saved[days[0]][0].name, 'Тигран Мец 5');

  assert.equal(env.fbWrites.length, 1);
  assert.ok(env.fbWrites[0].path.startsWith('users/drv-42/addrHistory/' + days[0] + '/c_'));
  assert.equal(env.fbWrites[0].val.name, 'Тигран Мец 5');

  await env.win.delHistDay(days[0]);
  assert.deepEqual(JSON.parse(env.store.ADDR_HIST), {});
  assert.ok(env.fbDeletes.includes('users/drv-42/addrHistory/' + days[0]));
});
