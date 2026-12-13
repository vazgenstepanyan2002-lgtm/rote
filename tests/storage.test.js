const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function loadStorage(opts = {}) {
  const store = Object.assign({}, opts.initial || {});
  const localStorage = {
    getItem(k) {
      if (opts.throwOn === 'get') throw new Error('storage read error');
      return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null;
    },
    setItem(k, v) {
      if (opts.throwOn === 'set') throw new Error('quota exceeded');
      store[k] = String(v);
    },
    removeItem(k) {
      if (opts.throwOn === 'remove') throw new Error('remove error');
      delete store[k];
    }
  };
  const win = {
    console: { warn: () => {}, error: () => {} },
    localStorage
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'storage.js'), 'utf8'), ctx, { filename: 'storage.js' });
  return { S: ctx.window.StorageService, store };
}

test('storage.js: get/set/has/remove корректно работают со строками и defaultValue', () => {
  const { S, store } = loadStorage();
  assert.equal(S.get('missing', 'def'), 'def');
  assert.equal(S.has('missing'), false);

  assert.equal(S.set('k1', 123), true);
  assert.equal(store.k1, '123');
  assert.equal(S.has('k1'), true);
  assert.equal(S.get('k1'), '123');

  assert.equal(S.remove('k1'), true);
  assert.equal(S.has('k1'), false);
  assert.equal(S.get('k1', null), null);
});

test('storage.js: getJSON/setJSON сериализуют и восстанавливают объекты, а битый JSON отдаёт defaultValue', () => {
  const { S } = loadStorage({ initial: { broken: '{bad json' } });
  assert.deepEqual(S.getJSON('broken', []), []);
  assert.equal(S.getJSON('absent', 'fallback'), 'fallback');

  assert.equal(S.setJSON('arr', [{ a: 1 }, { b: 'x' }]), true);
  assert.equal(JSON.stringify(S.getJSON('arr', [])), JSON.stringify([{ a: 1 }, { b: 'x' }]));
});

test('storage.js: при ошибках localStorage методы безопасно возвращают fallback/false', () => {
  const r = loadStorage({ throwOn: 'get' });
  assert.equal(r.S.get('x', 'fb'), 'fb');
  assert.equal(r.S.getJSON('x', { ok: false }).ok, false);
  assert.equal(r.S.has('x'), false);

  const w = loadStorage({ throwOn: 'set' });
  assert.equal(w.S.set('x', '1'), false);
  assert.equal(w.S.setJSON('x', { a: 1 }), false);

  const d = loadStorage({ throwOn: 'remove' });
  assert.equal(d.S.remove('x'), false);
});

test('storage.js: при переполнении квоты удаляет ROUTE_GEO_CACHE и повторяет запись', () => {
  const store = { ROUTE_GEO_CACHE: '{"key":"old","coords":[[44,40],[44.1,40.1]]}' };
  const localStorage = {
    getItem: k => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => {
      if (store.ROUTE_GEO_CACHE) throw new Error('QuotaExceededError');
      store[k] = String(v);
    },
    removeItem: k => { delete store[k]; }
  };
  const win = { console: { warn: () => {}, error: () => {} }, localStorage };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'storage.js'), 'utf8'), ctx, { filename: 'storage.js' });
  assert.equal(ctx.window.StorageService.setJSON('R_SAVE', { ok: true }), true);
  assert.equal(store.ROUTE_GEO_CACHE, undefined);
  assert.equal(store.R_SAVE, '{"ok":true}');
});

test('storage.js: setJSON(k, undefined) удаляет ключ вместо записи строки "undefined" (B-36)', () => {
  const { S, store } = loadStorage({ initial: { foo: '{"a":1}' } });
  assert.equal(S.setJSON('foo', undefined), true);
  assert.equal(store.foo, undefined);
  assert.equal(S.has('foo'), false);
  // null остаётся валидным JSON
  assert.equal(S.setJSON('bar', null), true);
  assert.equal(store.bar, 'null');
  assert.equal(S.getJSON('bar', 'fb'), null);
});

test('storage.js: _freeSpace обрезает ADR_CACHE и синхронизирует in-memory кэш через _syncAdrCache (B-36)', () => {
  const bigArr = Array.from({ length: 40 }, (_, i) => ({ name: 'A' + i, lat: 40.1, lon: 44.5 }));
  const store = { ADR_CACHE: JSON.stringify(bigArr) };
  let synced = null;
  let failedOnce = false;
  const localStorage = {
    getItem: k => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => {
      if (k === 'DATA' && !failedOnce) { failedOnce = true; throw new Error('QuotaExceededError'); }
      store[k] = String(v);
    },
    removeItem: k => { delete store[k]; }
  };
  const win = {
    console: { warn: () => {}, error: () => {} },
    localStorage,
    _syncAdrCache: arr => { synced = arr; }
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'storage.js'), 'utf8'), ctx, { filename: 'storage.js' });
  assert.equal(ctx.window.StorageService.set('DATA', 'ok'), true);
  assert.equal(JSON.parse(store.ADR_CACHE).length, 20);
  assert.ok(Array.isArray(synced) && synced.length === 20);
});
