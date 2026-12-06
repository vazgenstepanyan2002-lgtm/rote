const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function loadOnline(opts = {}) {
  const store = Object.assign({}, opts.storage || {});
  const noop = () => {};
  const fbRefs = new Map();
  const fetchCalls = [];

  const firebase = opts.noFirebase ? undefined : {
    apps: opts.noApps ? [] : [{}],
    initializeApp: noop,
    auth: () => ({
      currentUser: opts.user === null ? null : (opts.user || {
        uid: 'fb-u1',
        getIdToken: async () => 'fb-token-123'
      }),
      onAuthStateChanged: (cb) => {
        if (opts.triggerAuth !== false && opts.user !== null) {
          Promise.resolve().then(() => cb(opts.user || { uid: 'fb-u1', getIdToken: async () => 'fb-token-123' }));
        }
        return noop;
      },
      signInAnonymously: async () => ({ user: { uid: 'fb-u1' } })
    }),
    database: Object.assign(
      () => ({
        ref: (p) => ({
          once: async () => ({
            val: () => (fbRefs.has(p) ? fbRefs.get(p) : null)
          }),
          on: noop,
          off: noop,
          update: async () => {},
          set: async () => {},
          onDisconnect: () => ({ remove: async () => {}, set: async () => {} })
        })
      }),
      { ServerValue: { TIMESTAMP: 123456 } }
    )
  };

  const document = {
    hidden: false,
    body: { appendChild: noop },
    getElementById: () => null,
    querySelector: () => null,
    createElement: () => ({ id: '', className: '', innerHTML: '', style: {} }),
    addEventListener: noop
  };

  const win = {
    console: { log: noop, warn: noop, error: noop },
    Date,
    Math,
    Promise,
    JSON,
    String,
    Object,
    document,
    navigator: { onLine: opts.onLine !== false },
    localStorage: {
      getItem: k => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; }
    },
    firebase,
    fetch: async (url, cfg) => {
      fetchCalls.push({ url, cfg });
      if (opts.fetchImpl) return opts.fetchImpl(url, cfg);
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    },
    setInterval: () => 1,
    clearInterval: noop,
    setTimeout: (fn, ms) => {
      if (ms && ms <= 50) return setTimeout(fn, ms);
      return 1;
    },
    clearTimeout: noop,
    addEventListener: noop
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'online.js'), 'utf8'), ctx, { filename: 'online.js' });
  return { ctx, win, store, fbRefs, fetchCalls };
}

test('online.js: _callWorkerAuth отправляет POST с Bearer-токеном и проверяет наличие Firebase/auth', async () => {
  const noFb = loadOnline({ noFirebase: true });
  await assert.rejects(() => noFb.win._callWorkerAuth('/auth/test', {}), /no-firebase/);

  const noUser = loadOnline({ user: null });
  await assert.rejects(() => noUser.win._callWorkerAuth('/auth/test', {}), /no-auth/);

  const ok = loadOnline({
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ role: 'driver' }) })
  });
  const res = await ok.win._callWorkerAuth('/auth/login', { code: '1234' });
  assert.equal(res.ok, true);
  assert.equal(res.status, 200);
  assert.equal(res.data.role, 'driver');
  assert.equal(ok.fetchCalls.length, 1);
  assert.equal(ok.fetchCalls[0].cfg.method, 'POST');
  assert.equal(ok.fetchCalls[0].cfg.headers.Authorization, 'Bearer fb-token-123');
});

test('online.js: ensureClientAuth сверяет sessions/<uid>/uid при старте и выставляет _fbSessionMissing', async () => {
  const { win, fbRefs } = loadOnline({
    storage: { ADM_UID: 'driver-77', USER_KEY: 'k1' }
  });
  fbRefs.set('sessions/fb-u1/uid', 'driver-77');
  await win._fbAuthReady;
  assert.equal(win._fbAuthDone, true);
  assert.equal(win._fbSessionMissing, false);

  const bad = loadOnline({
    storage: { ADM_UID: 'other-id', USER_KEY: 'k1' }
  });
  bad.fbRefs.set('sessions/fb-u1/uid', 'driver-77');
  await bad.win._fbAuthReady;
  assert.equal(bad.win._fbSessionMissing, true);
});

test('online.js: _clearFbSession вызывает /auth/logout и возвращает true при успехе', async () => {
  const ok = loadOnline({
    fetchImpl: async (url) => {
      assert.ok(url.endsWith('/auth/logout'));
      return { ok: true, status: 200, json: async () => ({}) };
    }
  });
  assert.equal(await ok.win._clearFbSession(), true);

  const noUser = loadOnline({ user: null });
  assert.equal(await noUser.win._clearFbSession(), false);
});
