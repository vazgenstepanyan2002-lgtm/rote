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

  const listeners = new Map();
  const offCalls = [];
  const onCalls = [];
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
          once: async () => opts.fbOnce ? opts.fbOnce(p) : ({
            val: () => (fbRefs.has(p) ? fbRefs.get(p) : null)
          }),
          on: (ev, cb, errCb) => {
            onCalls.push(p);
            listeners.set(p, { cb, errCb });
            if (opts.onHook) opts.onHook(p, cb, errCb);
            return cb;
          },
          off: (ev, cb) => {
            offCalls.push(p);
            const cur = listeners.get(p);
            if (cur && cur.cb === cb) listeners.delete(p);
          },
          child: (c) => ({
            set: async (v) => (opts.fbChildSet ? opts.fbChildSet(p + '/' + c, v) : undefined),
            onDisconnect: () => ({ cancel: async () => {}, set: async () => {} })
          }),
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
    AbortController,
    screen: { width: 390, height: 844 },
    document,
    navigator: { onLine: opts.onLine !== false, userAgent: 'TestUA' },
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
    setInterval: (fn, ms) => {
      if (opts.onInterval) opts.onInterval(fn, ms);
      return 1;
    },
    clearInterval: noop,
    setTimeout: (fn, ms) => {
      if (ms && ms <= 50) return setTimeout(fn, ms);
      if (ms === 800) return setTimeout(fn, 0);
      return 1;
    },
    clearTimeout: noop,
    addEventListener: noop
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'online.js'), 'utf8'), ctx, { filename: 'online.js' });
  return { ctx, win, store, fbRefs, fetchCalls, listeners, onCalls, offCalls };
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

test('online.js: B-17 отписка watchCar/watchName при очистке ADM_UID, сброс watchName при ошибке и AbortSignal в _callWorkerAuth', async () => {
  const intervals = [];
  let nameErrTriggered = false;
  let rebindBlockCalls = 0;
  const env = loadOnline({
    storage: { ADM_UID: 'u10', USER_NAME: 'Артак', USER_KEY: 'артак' },
    onInterval: (fn, ms) => { intervals.push({ fn, ms }); },
    onHook: (p, cb, errCb) => {
      if (p === 'users/u10/uname' && !nameErrTriggered) {
        nameErrTriggered = true;
        if (errCb) errCb(new Error('PERMISSION_DENIED'));
      }
    }
  });
  env.win._bindBlockWatch = (force) => { if (force) rebindBlockCalls++; };
  env.fbRefs.set('sessions/fb-u1/uid', 'u10');
  await env.win._fbAuthReady;

  // Запускаем интервал ожидания инициализации init() (500 мс)
  for (const it of intervals) {
    if (it.ms === 500) it.fn();
  }
  assert.equal(typeof env.win._syncOnlineWatchers, 'function');

  // После первой ошибки PERMISSION_DENIED слушатель watchName сбросился и переподпишется снова
  assert.equal(env.onCalls.filter(p => p === 'users/u10/uname').length, 1);
  env.win._syncOnlineWatchers();
  assert.equal(env.onCalls.filter(p => p === 'users/u10/uname').length, 2);

  // Смена имени с сервера обновляет USER_NAME/USER_KEY и вызывает _bindBlockWatch(true)
  const unameSub = env.listeners.get('users/u10/uname');
  assert.ok(unameSub);
  unameSub.cb({ val: () => 'Вазген' });
  assert.equal(env.store.USER_NAME, 'Вазген');
  assert.equal(env.store.USER_KEY, 'вазген');
  assert.equal(rebindBlockCalls, 1);

  // Сохраним старый callback watchCar, затем симулируем kick (очистку ADM_UID)
  const staleCarSub = env.listeners.get('users/u10/car');
  assert.ok(staleCarSub);
  delete env.store.ADM_UID;
  delete env.store.USER_CAR;
  env.win._syncOnlineWatchers();
  assert.ok(env.offCalls.includes('users/u10/car'));
  assert.ok(env.offCalls.includes('users/u10/uname'));

  // Задержанное событие от старого uid не должно вернуть USER_CAR в localStorage
  staleCarSub.cb({ val: () => 'BB' });
  assert.equal(env.store.USER_CAR, undefined);

  // _callWorkerAuth передаёт signal от AbortController
  await env.win._callWorkerAuth('/auth/login', {});
  assert.ok(env.fetchCalls[0].cfg.signal, '_callWorkerAuth должен передавать AbortSignal');
});

test('online.js: таймаут/ошибка verifyFbSession при permission_denied не открывает openAuth', async () => {
  let openAuthCalls = 0;
  const origSetTimeout = global.setTimeout;
  const intervals1 = [];
  let failSessions = false;
  // Тест 1: ошибка чтения sessions -> openAuth не вызывается
  const netErr = loadOnline({
    storage: { ADM_UID: 'u10', USER_NAME: 'Admin', USER_KEY: 'admin' },
    onInterval: (fn, ms) => { intervals1.push({ fn, ms }); },
    fbOnce: (p) => {
      if (p === 'sessions/fb-u1/uid' && failSessions) return Promise.reject(new Error('network-timeout'));
      return Promise.resolve({ val: () => (netErr.fbRefs.has(p) ? netErr.fbRefs.get(p) : null) });
    },
    fbChildSet: (p) => {
      if (p === 'online/u10') return Promise.reject({ code: 'PERMISSION_DENIED' });
      return Promise.resolve();
    }
  });
  netErr.win.openAuth = () => { openAuthCalls++; };
  netErr.fbRefs.set('sessions/fb-u1/uid', 'u10');
  await netErr.win._fbAuthReady;
  failSessions = true;
  for (const it of intervals1) { if (it.ms === 500) it.fn(); }
  await new Promise(r => origSetTimeout(r, 30));
  assert.equal(openAuthCalls, 0, 'при сетевой ошибке verifyFbSession не должен вызывать openAuth');
  assert.equal(netErr.win._fbSessionMissing, false);

  // Тест 2: реальное несовпадение sessions -> openAuth вызывается
  let mismatchCalls = 0;
  const intervals2 = [];
  const mismatch = loadOnline({
    storage: { ADM_UID: 'u10', USER_NAME: 'Admin', USER_KEY: 'admin' },
    onInterval: (fn, ms) => { intervals2.push({ fn, ms }); },
    fbChildSet: (p) => {
      if (p === 'online/u10') return Promise.reject({ code: 'PERMISSION_DENIED' });
      return Promise.resolve();
    }
  });
  mismatch.win.openAuth = () => { mismatchCalls++; };
  mismatch.fbRefs.set('sessions/fb-u1/uid', 'other-uid');
  await mismatch.win._fbAuthReady;
  for (const it of intervals2) { if (it.ms === 500) it.fn(); }
  await new Promise(r => origSetTimeout(r, 30));
  assert.equal(mismatchCalls, 1, 'при подтверждённом несовпадении сессии openAuth должен вызываться');
  assert.equal(mismatch.win._fbSessionMissing, true);
});

test('online.js + auth.js + worker: тихое восстановление сессии через /auth/refresh (DEV_TOKEN)', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.resolve(__dirname, '..');

  // 1. Воркер реализует /auth/refresh с SHA-256 хешем и проверкой блокировок (локальная проверка; файл в .gitignore)
  const workerPath = path.join(root, 'EuroBaza для ИИ/Cloudflare_Push_Worker.js');
  if (fs.existsSync(workerPath)) {
    const workerSrc = fs.readFileSync(workerPath, 'utf8');
    assert.ok(workerSrc.includes("'/auth/refresh'"), 'Воркер должен поддерживать /auth/refresh');
    assert.ok(workerSrc.includes('function hashDeviceToken('), 'Воркер должен хешировать токен устройства');
    assert.ok(workerSrc.includes('function safeEqHex('), 'Воркер должен сравнивать хеши безопасно');
  }

  // 2. auth.js сохраняет и удаляет DEV_TOKEN
  const authSrc = fs.readFileSync(path.join(root, 'auth.js'), 'utf8');
  assert.ok(authSrc.includes('lsSet("DEV_TOKEN"'), 'auth.js должен сохранять DEV_TOKEN при входе/смене ПИНа');
  assert.ok(authSrc.includes('lsDel("DEV_TOKEN"'), 'auth.js должен удалять DEV_TOKEN при выходе/блокировке');

  // 3. online.js восстанавливает сессию при наличии DEV_TOKEN без запроса ПИН-кода
  const okRefresh = loadOnline({
    storage: { ADM_UID: 'u10', USER_NAME: 'Driver', USER_KEY: 'driver', DEV_ID: 'd123456', DEV_TOKEN: 'tok_' + 'x'.repeat(28) },
    fetchImpl: async (url) => {
      if (String(url).includes('/auth/refresh')) {
        return { ok: true, status: 200, json: async () => ({ ok: true, uid: 'u10', key: 'driver', name: 'Driver' }) };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    }
  });
  okRefresh.fbRefs.set('sessions/fb-u1/uid', null);
  await okRefresh.win._fbAuthReady;
  assert.equal(okRefresh.win._fbSessionMissing, false, 'при успешном /auth/refresh _fbSessionMissing должен быть false');
  assert.ok('DEV_TOKEN' in okRefresh.store, 'валидный DEV_TOKEN должен сохраняться');

  // 4. При 401 TOKEN_INVALID токен очищается и сессия помечается отсутствующей
  const badRefresh = loadOnline({
    storage: { ADM_UID: 'u10', USER_NAME: 'Driver', USER_KEY: 'driver', DEV_ID: 'd123456', DEV_TOKEN: 'tok_' + 'y'.repeat(28) },
    fetchImpl: async (url) => {
      if (String(url).includes('/auth/refresh')) {
        return { ok: false, status: 401, json: async () => ({ ok: false, code: 'TOKEN_INVALID' }) };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    }
  });
  badRefresh.fbRefs.set('sessions/fb-u1/uid', null);
  await badRefresh.win._fbAuthReady;
  assert.equal(badRefresh.win._fbSessionMissing, true, 'при 401 TOKEN_INVALID _fbSessionMissing должен быть true');
  assert.equal('DEV_TOKEN' in badRefresh.store, false, 'невалидный DEV_TOKEN должен удаляться');

  // 5. При 401 без TOKEN_INVALID (например, сбой Firebase ID-токена) DEV_TOKEN не должен удаляться
  const auth401 = loadOnline({
    storage: { ADM_UID: 'u10', USER_NAME: 'Driver', USER_KEY: 'driver', DEV_ID: 'd123456', DEV_TOKEN: 'tok_' + 'z'.repeat(28) },
    fetchImpl: async (url) => {
      if (String(url).includes('/auth/refresh')) {
        return { ok: false, status: 401, json: async () => ({ ok: false, error: 'Invalid token' }) };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    }
  });
  auth401.fbRefs.set('sessions/fb-u1/uid', null);
  await auth401.win._fbAuthReady;
  assert.notEqual(auth401.win._fbSessionMissing, true, 'при 401 без TOKEN_INVALID _fbSessionMissing не должен выставляться');
  assert.ok('DEV_TOKEN' in auth401.store, 'при 401 без TOKEN_INVALID DEV_TOKEN не должен удаляться');
});

test('online.js: граничные случаи тихого обновления сессии (офлайн, сбой сети, 403, 500, чужой uid)', async () => {
  const baseStorage = { ADM_UID: 'u10', USER_NAME: 'Driver', USER_KEY: 'driver', DEV_ID: 'd123456', DEV_TOKEN: 'tok_' + 'a'.repeat(28) };

  // 1. Офлайн: запрос /auth/refresh не уходит, DEV_TOKEN сохраняется
  const offline = loadOnline({ onLine: false, storage: baseStorage });
  offline.fbRefs.set('sessions/fb-u1/uid', null);
  await offline.win._fbAuthReady;
  assert.equal(offline.fetchCalls.filter(c => String(c.url).includes('/auth/refresh')).length, 0, 'в офлайне не должно быть запроса /auth/refresh');
  assert.notEqual(offline.win._fbSessionMissing, true, 'в офлайне _fbSessionMissing не должен выставляться');
  assert.ok('DEV_TOKEN' in offline.store, 'в офлайне DEV_TOKEN должен сохраняться');

  // 2. Сетевая ошибка при fetch: DEV_TOKEN сохраняется, сессия не сбрасывается
  const netErr = loadOnline({
    storage: baseStorage,
    fetchImpl: async () => { throw new Error('network down'); }
  });
  netErr.fbRefs.set('sessions/fb-u1/uid', null);
  await netErr.win._fbAuthReady;
  assert.notEqual(netErr.win._fbSessionMissing, true, 'при сбое сети _fbSessionMissing не должен выставляться');
  assert.ok('DEV_TOKEN' in netErr.store, 'при сбое сети DEV_TOKEN должен сохраняться');

  // 3. 403 DEV_BLOCKED: DEV_TOKEN удаляется, сессия помечается отсутствующей
  const blocked = loadOnline({
    storage: baseStorage,
    fetchImpl: async (url) => {
      if (String(url).includes('/auth/refresh')) {
        return { ok: false, status: 403, json: async () => ({ ok: false, code: 'DEV_BLOCKED' }) };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    }
  });
  blocked.fbRefs.set('sessions/fb-u1/uid', null);
  await blocked.win._fbAuthReady;
  assert.equal(blocked.win._fbSessionMissing, true, 'при 403 DEV_BLOCKED _fbSessionMissing должен быть true');
  assert.equal('DEV_TOKEN' in blocked.store, false, 'при 403 DEV_BLOCKED DEV_TOKEN должен удаляться');

  // 4. Временный 500 от воркера: DEV_TOKEN сохраняется
  const err500 = loadOnline({
    storage: baseStorage,
    fetchImpl: async (url) => {
      if (String(url).includes('/auth/refresh')) {
        return { ok: false, status: 500, json: async () => ({ ok: false, error: 'Server error' }) };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    }
  });
  err500.fbRefs.set('sessions/fb-u1/uid', null);
  await err500.win._fbAuthReady;
  assert.notEqual(err500.win._fbSessionMissing, true, 'при 500 _fbSessionMissing не должен выставляться');
  assert.ok('DEV_TOKEN' in err500.store, 'при 500 DEV_TOKEN должен сохраняться');

  // 5. 200 ok, но чужой uid в ответе: сессия не принимается
  const wrongUid = loadOnline({
    storage: baseStorage,
    fetchImpl: async (url) => {
      if (String(url).includes('/auth/refresh')) {
        return { ok: true, status: 200, json: async () => ({ ok: true, uid: 'u999', key: 'other' }) };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    }
  });
  wrongUid.fbRefs.set('sessions/fb-u1/uid', null);
  await wrongUid.win._fbAuthReady;
  assert.equal(wrongUid.win._fbSessionMissing, true, 'при несовпадении uid в /auth/refresh _fbSessionMissing должен быть true');
});

test('auth.js + online.js: статус «В сети» в шторке профиля обновляется в реальном времени', () => {
  const authSrc = fs.readFileSync(path.join(ROOT, 'auth.js'), 'utf8');
  assert.ok(authSrc.includes('function syncProfStatus()'), 'в auth.js должна быть функция syncProfStatus');
  assert.ok(authSrc.includes('window._syncProfileStatus=syncProfStatus'), 'syncProfStatus должна экспортироваться в window');
  assert.ok(authSrc.includes('window.addEventListener("online",syncProfStatus)'), 'должна быть подписка на online');
  assert.ok(authSrc.includes('window.addEventListener("offline",syncProfStatus)'), 'должна быть подписка на offline');
  assert.ok(authSrc.includes('id="pmStDot"') && authSrc.includes('id="pmStTxt"'), 'в разметке profMdl должны быть pmStDot и pmStTxt');

  const onlineSrc = fs.readFileSync(path.join(ROOT, 'online.js'), 'utf8');
  const syncIdx = onlineSrc.indexOf('window._firebaseConnected = connected;');
  const callIdx = onlineSrc.indexOf("if (typeof window._syncProfileStatus === 'function') window._syncProfileStatus();");
  const badgeIdx = onlineSrc.indexOf("const b = g('onlineBadge');", syncIdx);
  assert.ok(syncIdx !== -1 && callIdx > syncIdx && callIdx < badgeIdx, 'syncConnStatus должен вызывать _syncProfileStatus до проверки onlineBadge');
});

test('online.js + admin-main.js: уведомление #fuToast и Web Push app_update при обновлении у всех', () => {
  const onlineSrc = fs.readFileSync(path.join(ROOT, 'online.js'), 'utf8');
  const admSrc = fs.readFileSync(path.join(ROOT, 'admin-main.js'), 'utf8');
  assert.ok(onlineSrc.includes('function showFuToast()') && onlineSrc.includes("el.id = 'fuToast'") && onlineSrc.includes('window.runAppUpdate'), 'online.js должен показывать #fuToast и вызывать window.runAppUpdate');
  assert.match(admSrc, /EuroPush\.send\(\{[\s\S]{0,160}type\s*:\s*'app_update'[\s\S]{0,160}action\s*:\s*'APP_UPDATE'/, 'admin-main.js force() должен отправлять Web Push app_update');
});

test('online.js (B-10): sendGeo пишет координаты в geo/$uid с валидацией диапазона и spd', () => {
  const onlineSrc = fs.readFileSync(path.join(ROOT, 'online.js'), 'utf8');
  const geoFnMatch = onlineSrc.match(/async function sendGeo\(\)\{[\s\S]*?\n  \}/);
  assert.ok(geoFnMatch, 'функция sendGeo должна существовать в online.js');
  const geoSrc = geoFnMatch[0];
  assert.ok(geoSrc.includes('firebase.database().ref("geo/" + aid).set(payload)'), 'sendGeo должен писать в geo/$uid через set');
  assert.equal(geoSrc.includes('ref("users/" + aid)'), false, 'sendGeo не должен писать GPS в users/$uid');
  assert.ok(geoSrc.includes('Math.abs(lat) > 90 || Math.abs(lon) > 180'), 'sendGeo должен проверять диапазон координат');
  assert.ok(geoSrc.includes('rawSpd >= 0') && geoSrc.includes('Math.min(400'), 'sendGeo должен нормализовать отрицательную/большую скорость');
});

test('online.js: sendGeo без кэша, с форс-триггерами, 30s интервалом и _pushGeoFromNav', () => {
  const onlineSrc = fs.readFileSync(path.join(ROOT, 'online.js'), 'utf8');
  assert.ok(onlineSrc.includes('maximumAge: 0'), 'sendGeo должен запрашивать свежую позицию без кэша (maximumAge: 0)');
  assert.equal(onlineSrc.includes('maximumAge: 15000'), false, 'старый кэш maximumAge: 15000 не должен использоваться в sendGeo');
  assert.ok(onlineSrc.includes('setInterval(sendGeo, 30000);'), 'фоновый интервал опроса GPS должен остаться 30 секунд');
  assert.ok(onlineSrc.includes('window._triggerGeo(true)'), 'после _fbAuthDone должна запускаться форсированная отправка GPS');
  assert.ok(onlineSrc.includes('window.addEventListener("online", () => { if (!document.hidden) setTimeout(() => triggerGeo(true), 1000); });'), 'при восстановлении сети должна запускаться форсированная отправка GPS');
  assert.ok(onlineSrc.includes('document.addEventListener("visibilitychange", () => { if (!document.hidden) setTimeout(() => triggerGeo(true), 800); });'), 'при возврате из фона должна запускаться форсированная отправка GPS');
  assert.ok(onlineSrc.includes('window._pushGeoFromNav = function(') && onlineSrc.includes('firebase.database().ref("geo/" + aid).set(payload)'), 'навигатор должен пушить свежие координаты через _pushGeoFromNav в geo/$uid');
});
