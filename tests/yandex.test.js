const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function loadYandex(opts = {}) {
  const store = Object.assign({}, opts.storage || {});
  const noop = () => {};
  const inputEl = {
    value: '',
    addEventListener: noop,
    parentNode: { insertBefore: noop }
  };
  const win = {
    console,
    Math,
    Date,
    Number,
    String,
    Array,
    JSON,
    Set,
    Promise,
    encodeURIComponent,
    AbortController: globalThis.AbortController,
    setTimeout,
    clearTimeout,
    navigator: { onLine: opts.onLine !== false },
    document: {
      getElementById: id => (id === 'a' ? inputEl : null),
      createElement: () => ({ id: '', className: '', style: {}, innerHTML: '', addEventListener: noop }),
      addEventListener: noop
    },
    localStorage: {
      getItem: k => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); }
    },
    _fbAuthDone: true,
    firebase: opts.noFirebase ? undefined : {
      apps: [{}],
      auth: () => ({
        currentUser: {
          getIdToken: async (force) => (force ? 'fresh-tok' : (opts.token || 'tok-1'))
        }
      })
    },
    EuroPush: opts.workerUrl ? { getWorkerUrl: () => opts.workerUrl } : undefined,
    fetch: opts.fetch || (async () => ({ ok: false, status: 500, json: async () => ({}) }))
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'yandex.js'), 'utf8'), ctx, { filename: 'yandex.js' });
  return { ctx, win, store };
}

test('yandex.js: EB_API_PROXY берет URL из EuroPush, затем PUSH_WORKER_URL (только https), иначе DEFAULT', () => {
  const y1 = loadYandex({ workerUrl: 'https://custom.workers.dev' });
  assert.equal(y1.win.EB_API_PROXY(), 'https://custom.workers.dev');

  const y2 = loadYandex({ storage: { PUSH_WORKER_URL: 'https://ls.workers.dev///' } });
  assert.equal(y2.win.EB_API_PROXY(), 'https://ls.workers.dev');

  const y3 = loadYandex({ storage: { PUSH_WORKER_URL: 'http://insecure.local' } });
  assert.equal(y3.win.EB_API_PROXY(), 'https://eurobaza.vazgenstepanyan2002.workers.dev');
});

test('yandex.js: saveAdrCache сохраняет валидные точки, убирает дубликаты и ограничивает 500 записями', () => {
  const { ctx, store } = loadYandex();
  ctx.saveAdrCache({ name: 'Плохая', lat: NaN, lon: 44.5 });
  assert.equal(store.ADR_CACHE, undefined);

  ctx.saveAdrCache({ name: 'Абовяна 1', lat: 40.18, lon: 44.51, exact: true });
  ctx.saveAdrCache({ name: 'Маштоца 5', lat: 40.181, lon: 44.512, exact: false });
  ctx.saveAdrCache({ name: 'Абовяна 1', lat: 40.182, lon: 44.513, exact: true });

  const cached = JSON.parse(store.ADR_CACHE);
  assert.equal(cached.length, 2);
  assert.equal(cached[0].name, 'Абовяна 1');
  assert.equal(cached[0].lat, 40.182);
  assert.equal(cached[1].exact, false);
});

test('yandex.js: yan парсит ответ геокодера, убирает префикс "Армения, " и обрабатывает ошибки/офлайн', async () => {
  const off = loadYandex({ onLine: false });
  const rOff = await off.ctx.yan('Ереван');
  assert.equal(rOff.err, 'off');

  let calls = 0;
  const okY = loadYandex({
    fetch: async (url, cfg) => {
      calls++;
      if (calls === 1) return { ok: false, status: 401 };
      assert.equal(cfg.headers.Authorization, 'Bearer fresh-tok');
      assert.ok(url.includes('/yandex/geocode?q='));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          response: {
            GeoObjectCollection: {
              featureMember: [
                {
                  GeoObject: {
                    metaDataProperty: { GeocoderMetaData: { text: 'Армения, Ереван, Абовяна 1', precision: 'exact' } },
                    Point: { pos: '44.513 40.181' }
                  }
                },
                {
                  GeoObject: {
                    metaDataProperty: { GeocoderMetaData: { text: 'Армения, Ереван, Центр', precision: 'other' } },
                    Point: { pos: '44.510 40.180' }
                  }
                }
              ]
            }
          }
        })
      };
    }
  });
  const res = await okY.ctx.yan('Абовяна 1');
  assert.equal(calls, 2); // повторный запрос после 401 с обновлённым токеном
  assert.equal(res.length, 2);
  assert.equal(res[0].name, 'Ереван, Абовяна 1');
  assert.equal(res[0].exact, true);
  assert.equal(res[0].lat, 40.181);
  assert.equal(res[0].lon, 44.513);
  assert.equal(res[1].name, 'Ереван, Центр 📍');
  assert.equal(res[1].exact, false);
});

test('yandex.js: sugList дедуплицирует подсказки и выставляет _sugSrc', async () => {
  const { ctx, win } = loadYandex({
    fetch: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        results: [
          { title: { text: 'улица Абовяна' }, subtitle: { text: 'Армения, Ереван' } },
          { title: { text: 'улица Абовяна' }, subtitle: { text: 'Армения, Ереван' } },
          { title: { text: 'проспект Маштоца' }, subtitle: { text: 'Ереван' } }
        ]
      })
    })
  });
  const items = await ctx.sugList('Абов');
  assert.equal(win._sugSrc, 'Геосаджест');
  assert.equal(items.length, 2);
  assert.equal(items[0].name, 'улица Абовяна, Армения, Ереван 🔎');
});

test('yandex.js: в офлайне sugList и yan находят адреса из локального ADR_CACHE', async () => {
  const cached = JSON.stringify([
    { name: 'Ереван, Абовяна 10', lat: 40.184, lon: 44.516, exact: true },
    { name: 'Масис, Центральная', lat: 40.068, lon: 44.442, exact: false }
  ]);
  const { ctx, win } = loadYandex({
    onLine: false,
    storage: { ADR_CACHE: cached }
  });
  const sug = await ctx.sugList('Абовяна');
  assert.equal(win._sugSrc, 'Кэш (офлайн)');
  assert.equal(sug.length, 1);
  assert.equal(sug[0].lat, 40.184);

  const geo = await ctx.yan('Масис');
  assert.equal(geo.length, 1);
  assert.equal(geo[0].name, 'Масис, Центральная 📍');
  assert.equal(geo[0].lon, 44.442);
});

test('yandex.js: addPick не дублирует записи в ADR_CACHE и saveAdrCache обрезает in-memory при переполнении (B-35, B-36)', async () => {
  const { ctx, store, win } = loadYandex();
  const inp = ctx.document.getElementById('a');
  inp.closest = () => null;
  inp.after = () => {};
  ctx.P = [];
  ctx.save = () => {};
  await ctx.addPick({ name: 'Ереван, Абовяна 1 🔎', text: 'Армения, Ереван, Абовяна 1', lat: 40.181, lon: 44.513, exact: true });
  const arr = JSON.parse(store.ADR_CACHE);
  assert.equal(arr.length, 1);
  assert.equal(arr[0].name, 'Ереван, Абовяна 1');

  // Синхронизация in-memory массива через _syncAdrCache
  win._syncAdrCache([{ name: 'Синхронизированный', lat: 40.1, lon: 44.5, exact: true }]);
  const found = await ctx._searchAdrCache('Синхронизированный');
  assert.equal(found.length, 1);

  // Переполнение localStorage: saveAdrCache обрезает ADR_CACHE в памяти и повторяет запись
  const big = Array.from({ length: 40 }, (_, i) => ({ name: 'Улица ' + i, lat: 40.1 + i * 0.001, lon: 44.5, exact: true }));
  let failedOnce = false;
  const qStore = { ADR_CACHE: JSON.stringify(big) };
  const qWin = {
    console, Math, Date, Number, String, Array, JSON, Set, Promise, encodeURIComponent,
    AbortController: globalThis.AbortController, setTimeout, clearTimeout,
    navigator: { onLine: false },
    document: { getElementById: () => null, createElement: () => ({ style: {} }), addEventListener: () => {} },
    localStorage: {
      getItem: k => qStore[k] || null,
      setItem: (k, v) => {
        if (!failedOnce) { failedOnce = true; throw new Error('QuotaExceededError'); }
        qStore[k] = String(v);
      }
    }
  };
  qWin.window = qWin;
  const qCtx = vm.createContext(qWin);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'yandex.js'), 'utf8'), qCtx, { filename: 'yandex.js' });
  qCtx.saveAdrCache({ name: 'Новая улица', lat: 40.2, lon: 44.6, exact: true });
  assert.equal(JSON.parse(qStore.ADR_CACHE).length, 20);
  assert.equal(qCtx._searchAdrCache('Улица 39').length, 0); // старые хвосты удалены и из памяти
});

test('yandex.js: sugList возвращает локальный .src, choose/add отменяют _liveSearch и add защищён от двойного клика (B-35)', async () => {
  const listeners = {};
  const inputEl = {
    value: '',
    addEventListener: (ev, fn) => { listeners[ev] = fn; },
    focus: () => {},
    closest: () => null,
    after: () => {}
  };
  const sgEl = { id: 'sg', innerHTML: '', children: [], appendChild(c) { this.children.push(c); } };
  const statusEl = { id: 's', textContent: '' };
  let timers = [];
  let geocodeCalls = 0;
  let resolveSlowSug = null;
  let resolveGeo = null;
  const store = {};
  const win = {
    console, Math, Date, Number, String, Array, JSON, Set, Promise, encodeURIComponent,
    AbortController: globalThis.AbortController,
    setTimeout: (fn) => { const id = timers.length + 1; timers.push({ id, fn, cleared: false }); return id; },
    clearTimeout: (id) => { const t = timers.find(x => x.id === id); if (t) t.cleared = true; },
    navigator: { onLine: true },
    document: {
      getElementById: id => id === 'a' ? inputEl : id === 'sg' ? sgEl : id === 's' ? statusEl : null,
      createElement: () => ({ id: '', style: {}, textContent: '', setAttribute: () => {}, onclick: null }),
      addEventListener: () => {}
    },
    localStorage: { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = String(v); } },
    _fbAuthDone: true,
    firebase: { apps: [{}], auth: () => ({ currentUser: { getIdToken: async () => 'tok' } }) },
    P: [],
    save: () => {},
    toast: () => {},
    fetch: async (url) => {
      if (url.includes('/yandex/suggest')) {
        if (url.includes('slow')) {
          await new Promise(r => { resolveSlowSug = r; });
          return { ok: true, status: 200, json: async () => ({ results: [{ title: { text: 'Медленный' } }] }) };
        }
        return { ok: false, status: 500 };
      }
      geocodeCalls++;
      await new Promise(r => { resolveGeo = r; });
      return {
        ok: true, status: 200,
        json: async () => ({
          response: {
            GeoObjectCollection: {
              featureMember: [{
                GeoObject: {
                  metaDataProperty: { GeocoderMetaData: { text: 'Армения, Ереван, Абовяна 1', precision: 'exact' } },
                  Point: { pos: '44.513 40.181' }
                }
              }]
            }
          }
        })
      };
    }
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'yandex.js'), 'utf8'), ctx, { filename: 'yandex.js' });

  // 1) Параллельные sugList: локальный .src не перезаписывается
  const pSlow = ctx.sugList('slow');
  const fastRes = await ctx.sugList('fast');
  assert.equal(fastRes.src, 'Геосаджест: ошибка 500');
  resolveSlowSug();
  const slowRes = await pSlow;
  assert.equal(slowRes.src, 'Геосаджест');
  assert.equal(fastRes.src, 'Геосаджест: ошибка 500');

  // 2) input ставит таймер _liveSearch, choose отменяет его
  inputEl.value = 'Абовяна';
  listeners.input.call(inputEl);
  const liveTimer = timers[timers.length - 1];
  assert.equal(liveTimer.cleared, false);
  ctx.choose({ name: 'Ереван, Абовяна 1 🔎', lat: 40.18, lon: 44.51, exact: true });
  assert.equal(liveTimer.cleared, true);

  // 3) Двойной клик add(): только 1 запрос геокодера
  inputEl.value = 'Абовяна 1';
  const p1 = win.add();
  const p2 = win.add();
  await new Promise(r => setImmediate(r));
  resolveGeo();
  await Promise.all([p1, p2]);
  assert.equal(geocodeCalls, 1);
  assert.equal(ctx.P.length, 1);
});
