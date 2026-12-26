const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function loadAuthUtils(opts = {}) {
  const store = Object.assign({}, opts.storage || {});
  const noop = () => {};
  const win = {
    console,
    Math,
    Date,
    localStorage: {
      getItem: k => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; }
    },
    getLang: () => opts.lang || 'ru',
    document: {
      readyState: 'loading',
      getElementById: () => null,
      addEventListener: noop
    },
    addEventListener: noop
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'auth.js'), 'utf8'), ctx, { filename: 'auth.js' });
  return { A: ctx.window._authUtils, store };
}

test('auth.js: normKey очищает запрещённые символы Firebase и лишние пробелы', () => {
  const { A } = loadAuthUtils();
  assert.equal(A.normKey('  Иван.Иванов#1/2$  '), 'иван_иванов_1_2_');
  assert.equal(A.normKey('Арам   Петросян'), 'арам петросян');
  assert.equal(A.normKey(''), '');
});

test('auth.js: getDevId генерирует и кэширует ID устройства в localStorage', () => {
  const { A, store } = loadAuthUtils();
  const id1 = A.getDevId();
  const id2 = A.getDevId();
  assert.ok(id1.startsWith('d') && id1.length > 10);
  assert.equal(id1, id2);
  assert.equal(store.DEV_ID, id1);
});

test('auth.js: crewBadgeHtml экранирует код машины и выделяет ADMIN', () => {
  const { A } = loadAuthUtils();
  assert.equal(A.crewBadgeHtml(''), '');
  assert.equal(A.crewBadgeHtml('admin'), '<span class="ch-crew adm-c">🛡️ Админ</span>');
  assert.equal(A.crewBadgeHtml(' <01aa> '), '<span class="ch-crew">🚚 &lt;01AA&gt;</span>');
});

test('auth.js: dayLabel возвращает Сегодня, Вчера и пустую строку для пустого времени', () => {
  const { A } = loadAuthUtils();
  assert.equal(A.dayLabel(0), '');
  assert.equal(A.dayLabel(Date.now()), 'Сегодня');
  assert.equal(A.dayLabel(Date.now() - 86400000), 'Вчера');
});

test('auth.js: avColor детерминированно возвращает цвет из палитры', () => {
  const { A } = loadAuthUtils();
  const c1 = A.avColor('Вазген');
  const c2 = A.avColor('Вазген');
  assert.equal(c1, c2);
  assert.ok(/^#[0-9a-f]{6}$/i.test(c1));
});

test('auth.js: getMsgCar подставляет текущую машину пользователя и нормализует чужую', () => {
  const { A } = loadAuthUtils({ storage: { ADM_UID: 'u1', USER_CAR: '35ab123' } });
  assert.equal(A.getMsgCar({ uid: 'u1', car: 'old' }), '35AB123');
  assert.equal(A.getMsgCar({ uid: 'u2', car: ' 77zz999 ' }), '77ZZ999');
});

function loadAuthFull(opts = {}) {
  const store = Object.assign({}, opts.storage || {});
  const byId = {};
  const fbListeners = new Map();
  const fbOffs = [];
  const fbOnceData = Object.assign({}, opts.fbOnce || {});
  const workerCalls = [];
  let setDriverCarArg = null;

  const makeEl = (id = '') => {
    const cls = new Set();
    const el = {
      id,
      value: '',
      textContent: '',
      _innerHTML: '',
      disabled: false,
      hidden: false,
      scrollTop: 0,
      scrollHeight: 100,
      dataset: {},
      style: {},
      classList: {
        add: c => cls.add(c),
        remove: c => cls.delete(c),
        toggle: (c, f) => (f ? cls.add(c) : cls.delete(c)),
        contains: c => cls.has(c)
      },
      addEventListener: () => {},
      querySelector: () => null,
      querySelectorAll: () => [],
      focus: () => {},
      select: () => {},
      blur: () => {},
      remove: () => { if (el.id) delete byId[el.id]; },
      set innerHTML(v) {
        this._innerHTML = String(v);
        const matches = [...this._innerHTML.matchAll(/id="([^"]+)"/g)];
        for (const m of matches) {
          if (!byId[m[1]]) byId[m[1]] = makeEl(m[1]);
        }
      },
      get innerHTML() { return this._innerHTML; }
    };
    if (id) byId[id] = el;
    return el;
  };

  const makeRef = (p) => ({
    limitToLast: () => makeRef(p),
    on: (ev, cb, errCb) => {
      fbListeners.set(p, { cb, errCb });
      return cb;
    },
    off: (ev, cb) => {
      fbOffs.push(p);
      const cur = fbListeners.get(p);
      if (cur && cur.cb === cb) fbListeners.delete(p);
    },
    once: async () => ({ val: () => (Object.prototype.hasOwnProperty.call(fbOnceData, p) ? fbOnceData[p] : null) }),
    set: async () => {},
    push: async () => {}
  });

  const document = {
    readyState: 'complete',
    hidden: false,
    body: {
      appendChild: el => { if (el.id) byId[el.id] = el; return el; }
    },
    getElementById: id => byId[id] || null,
    createElement: () => makeEl(),
    querySelector: () => null,
    addEventListener: () => {}
  };

  let authResolve;
  const authReady = new Promise(r => { authResolve = r; });

  const win = {
    console,
    Math,
    Date,
    Promise,
    JSON,
    URLSearchParams,
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    navigator: { userAgent: 'TestUA', onLine: true, platform: 'Linux', maxTouchPoints: 0 },
    matchMedia: () => ({ matches: false }),
    location: { search: opts.search || '', pathname: '/', hash: '', href: 'https://eurobaza.web.app/', reload: () => {} },
    history: { pushState: () => {}, replaceState: () => {} },
    localStorage: {
      getItem: k => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; }
    },
    sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    firebase: {
      apps: [{}],
      database: Object.assign(() => ({ ref: makeRef }), { ServerValue: { TIMESTAMP: 1000 } })
    },
    _fbAuthDone: true,
    _fbAuthReady: authReady,
    _fbSessionMissing: Boolean(opts.sessionMissing),
    _setDriverCar: c => { setDriverCarArg = c; },
    _callWorkerAuth: async (p, payload) => {
      workerCalls.push({ p, payload });
      return opts.workerImpl ? opts.workerImpl(p, payload) : { ok: true, status: 200, data: { ok: true, uid: 'u_new', name: payload.name, key: 'new', isNew: true } };
    },
    document,
    addEventListener: () => {}
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'auth.js'), 'utf8'), ctx, { filename: 'auth.js' });
  return { win, store, byId, fbListeners, fbOffs, workerCalls, authResolve, getDriverCar: () => setDriverCarArg };
}

test('auth.js: B-01/B-12/B-13 preferredUid при новом имени, отказ записи при blocked и очистка чужих данных при isNew', async () => {
  // 1. Вход под новым именем не шлёт старый ADM_UID и чистит чужие BON/USER_CAR/USER_PERMS
  const env1 = loadAuthFull({
    storage: { ADM_UID: 'u_old', USER_KEY: 'старый', USER_NAME: 'Старый', LAST_UID: 'u_old', BON: '{"a":1}', USER_CAR: 'BB', USER_PERMS: '{"chat":false}' }
  });
  env1.win.openAuth();
  env1.byId.auName.value = 'Новый';
  env1.byId.auPin.value = '1234';
  await env1.byId.auGo.onclick();

  assert.equal(env1.workerCalls.length, 1);
  assert.equal(env1.workerCalls[0].payload.preferredUid, '', 'При новом имени нельзя отправлять чужой ADM_UID');
  assert.equal(env1.store.ADM_UID, 'u_new');
  assert.equal(env1.store.BON, undefined, 'Старый BON должен очищаться при создании нового профиля');
  assert.equal(env1.store.USER_CAR, undefined);
  assert.equal(env1.store.USER_PERMS, undefined);
  assert.equal(env1.getDriverCar(), '');

  // 2. При uData.blocked === true ключи ADM_UID/USER_NAME НЕ записываются в localStorage
  const env2 = loadAuthFull({
    storage: {},
    fbOnce: { 'users/u_blk': { blocked: true } },
    workerImpl: async () => ({ ok: true, status: 200, data: { ok: true, uid: 'u_blk', name: 'Блок', key: 'блок', isNew: false } })
  });
  env2.win.openAuth();
  env2.byId.auName.value = 'Блок';
  env2.byId.auPin.value = '1234';
  await env2.byId.auGo.onclick();

  assert.equal(env2.store.ADM_UID, undefined, 'ADM_UID не должен записываться до проверки uData.blocked');
  assert.equal(env2.store.USER_NAME, undefined, 'USER_NAME не должен записываться до проверки uData.blocked');
  assert.match(env2.byId.auErr.textContent, /заблокирован/);
});

test('auth.js: B-08/B-11/B-14 защита от спуфинга ADMIN в чате, _fbSessionMissing и авторазблокировка устройства', async () => {
  // 1. При _fbSessionMissing = true чат и ЛС не подписываются на старте
  const envMiss = loadAuthFull({
    storage: { USER_NAME: 'Иван', ADM_UID: 'u1', USER_KEY: 'иван' },
    sessionMissing: true
  });
  envMiss.authResolve();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(envMiss.fbListeners.has('chat'), false, 'При _fbSessionMissing чат не должен вешаться');
  assert.equal(envMiss.fbListeners.has('dm/u1/adm'), false, 'При _fbSessionMissing ЛС не должны вешаться');

  // 2. При валидной сессии: B-08 статус 👑 Администратор только при adm===true && role!=='subadmin'
  const env = loadAuthFull({
    storage: { USER_NAME: 'Иван', ADM_UID: 'u1', USER_KEY: 'иван', DEV_ID: 'd_test_1' }
  });
  env.authResolve();
  await Promise.resolve();
  await Promise.resolve();

  assert.ok(env.fbListeners.has('chat'));
  env.win.openChat();
  env.fbListeners.get('chat').cb({
    val: () => ({
      m1: { uid: 'u2', name: 'Хитрец', car: 'ADMIN', txt: 'Я фейк', t: 1000 },
      m2: { uid: 'sub1', adm: true, role: 'subadmin', name: 'Дианна', txt: 'Доставка', t: 2000 },
      m3: { uid: 'adm1', adm: true, role: 'admin', name: 'Админ', txt: 'Настоящий', t: 3000 }
    })
  });
  const html = env.byId.chatMsgs.innerHTML;
  const rows = html.split('<div class="ch-row');
  const fakeRow = rows.find(r => r.includes('Я фейк')) || '';
  const subRow = rows.find(r => r.includes('Доставка')) || '';
  const realRow = rows.find(r => r.includes('Настоящий')) || '';
  assert.equal(fakeRow.includes('👑'), false, 'Водитель с car:ADMIN не должен получать корону админа');
  assert.equal(fakeRow.includes('🛡️ Админ'), false, 'Водитель с car:ADMIN не должен получать бейдж админа');
  assert.ok(subRow.includes('👩‍💼 Доставка'), 'Субадмин должен отображаться как Доставка');
  assert.equal(subRow.includes('👑 Администратор'), false);
  assert.ok(realRow.includes('👑 Администратор'), 'Главный админ должен отображаться как 👑 Администратор');

  // 3. B-14: kick(true) оставляет слушатель accounts/__dev_.../blocked живым, и разблокировка снимает блокировку
  const devPath = 'accounts/__dev_d_test_1/blocked';
  const devSub = env.fbListeners.get(devPath);
  assert.ok(devSub, 'Слушатель блокировки устройства должен быть привязан');
  devSub.cb({ val: () => true });
  assert.equal(env.store.ADM_UID, undefined, 'kick должен очищать ADM_UID');
  assert.equal(env.byId.auGo.disabled, true, 'Кнопка входа должна быть заблокирована');
  assert.equal(env.byId.chatMdl.classList.contains('open'), false, 'Чат должен закрываться при kick');
  assert.ok(env.fbListeners.has(devPath), 'Слушатель устройства НЕ должен отписываться при kick(true)');

  // Админ разблокирует устройство
  devSub.cb({ val: () => false });
  assert.equal(env.byId.auGo.disabled, false, 'После разблокировки кнопка входа должна разблокироваться');
  assert.equal(env.byId.auErr.textContent, '');
});

test('auth.js: бейдж 🛡️ Админ отображается при реальном car=ADMIN (USER_CAR или users/{uid}/car)', async () => {
  const env = loadAuthFull({
    storage: { USER_NAME: 'Vazgen', USER_CAR: 'ADMIN', ADM_UID: 'u1', USER_KEY: 'vazgen', DEV_ID: 'd_test_2' },
    fbOnce: { 'users/u_adm/car': 'ADMIN' }
  });
  env.authResolve();
  await Promise.resolve();
  await Promise.resolve();

  env.win.openChat();
  env.fbListeners.get('chat').cb({
    val: () => ({
      m1: { uid: 'u1', name: 'Vazgen', car: 'ADMIN', txt: 'Моё сообщение', t: 1000 },
      m2: { uid: 'u_adm', name: 'Admin', txt: 'Чужое из базы', t: 2000 }
    })
  });
  await Promise.resolve();
  await Promise.resolve();

  const html = env.byId.chatMsgs.innerHTML;
  const rows = html.split('<div class="ch-row');
  const myRow = rows.find(r => r.includes('Моё сообщение')) || '';
  const admRow = rows.find(r => r.includes('Чужое из базы')) || '';
  assert.ok(myRow.includes('🛡️ Админ'), 'Своё сообщение с USER_CAR=ADMIN должно показывать бейдж 🛡️ Админ');
  assert.ok(admRow.includes('🛡️ Админ'), 'Сообщение от пользователя с users/{uid}/car=ADMIN должно показывать бейдж 🛡️ Админ');
});

test('auth.js: в push-уведомлениях чата и ЛС не добавляется экипаж в заголовок', () => {
  const src = fs.readFileSync(path.join(ROOT, 'auth.js'), 'utf8');
  assert.equal(src.includes('uname + (ucar ? " · " + ucar : "")'), false, 'в заголовке push не должно быть экипажа');
  assert.ok(src.includes('type: "chat", title: uname,'), 'в общем чате заголовок push должен содержать только имя');
});
