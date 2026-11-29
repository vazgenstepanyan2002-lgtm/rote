const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const ADMIN_MODULES = [
  'admin-core.js',
  'admin-map.js',
  'admin-bonuses.js',
  'admin-ocr.js',
  'admin-att.js',
  'admin-comms.js',
  'admin-main.js'
];

function createMockEnv(sharedLsData) {
  const els = {};
  const makeEl = id => {
    const el = {
      id: id || '',
      hidden: false,
      value: '',
      textContent: '',
      innerHTML: '',
      className: '',
      style: {},
      dataset: {},
      classList: {
        _set: new Set(),
        add(c) { this._set.add(c); },
        remove(c) { this._set.delete(c); },
        toggle(c, f) { if (f === undefined) { if (this._set.has(c)) this._set.delete(c); else this._set.add(c); } else if (f) this._set.add(c); else this._set.delete(c); },
        contains(c) { return this._set.has(c); }
      },
      addEventListener() {},
      removeEventListener() {},
      querySelector() { return null; },
      querySelectorAll() { return []; },
      appendChild() {},
      remove() {},
      closest() { return null; },
      focus() {},
      click() {}
    };
    if (id) els[id] = el;
    return el;
  };

  ['panel', 'login', 'who', 'err', 'toast', 'view', 'admMenuBtn', 'admChatBtn', 'lgGo', 'lgPw', 'lgEm', 'lgMsg', 'admNick', 'admAttBtn', 'ocrTabBdg', 'admMenuBdg', 'admChatBdg', 'diagBtn'].forEach(makeEl);
  els.panel.hidden = true;

  let authCb = null;
  const listenedPaths = [];
  const activeListeners = [];
  const onceCalls = [];
  const onceData = {};
  const authObj = {
    currentUser: null,
    onAuthStateChanged(cb) { authCb = cb; return () => {}; },
    signOut() { authObj.currentUser = null; if (authCb) authCb(null); return Promise.resolve(); }
  };
  const makeQuery = (p, meta = {}) => {
    const q = {
      _path: p,
      _meta: meta,
      limitToLast(n) { return makeQuery(p, Object.assign({}, meta, { limitToLast: n })); },
      limitToFirst(n) { return makeQuery(p, Object.assign({}, meta, { limitToFirst: n })); },
      orderByKey() { return makeQuery(p, Object.assign({}, meta, { orderByKey: true })); },
      endAt(k) { return makeQuery(p, Object.assign({}, meta, { endAt: k })); },
      on(ev, cb, errCb) {
        listenedPaths.push(p);
        activeListeners.push({ path: p, ev, cb, errCb, meta: Object.assign({}, meta) });
        return cb;
      },
      off(ev, cb) {
        for (let i = activeListeners.length - 1; i >= 0; i--) {
          const it = activeListeners[i];
          if (it.path === p && (!ev || it.ev === ev) && (!cb || it.cb === cb)) {
            activeListeners.splice(i, 1);
          }
        }
      },
      once() {
        onceCalls.push(Object.assign({ path: p }, meta));
        const v = Object.prototype.hasOwnProperty.call(onceData, p) ? onceData[p] : {};
        return Promise.resolve({ val: () => v });
      },
      set() { return Promise.resolve(); },
      update() { return Promise.resolve(); },
      remove() { return Promise.resolve(); },
      push() { return Promise.resolve(); },
      child(c) { return makeQuery(p + '/' + c); }
    };
    return q;
  };
  const dbObj = {
    ref(p) { return makeQuery(p); }
  };
  const emit = (p, ev, keyOrVal, val) => {
    const list = activeListeners.filter(it => it.path === p && it.ev === ev);
    for (const it of list) {
      if (ev === 'value') {
        it.cb({ key: null, val: () => keyOrVal });
      } else {
        it.cb({ key: keyOrVal, val: () => val });
      }
    }
  };
  const lsData = sharedLsData || {};
  const ls = {
    getItem(k) { return Object.prototype.hasOwnProperty.call(lsData, k) ? lsData[k] : null; },
    setItem(k, v) { lsData[k] = String(v); },
    removeItem(k) { delete lsData[k]; }
  };

  const doc = {
    hidden: false,
    body: makeEl('body'),
    head: makeEl('head'),
    documentElement: makeEl('html'),
    getElementById(id) { return els[id] || null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement(tag) { return makeEl(tag); },
    addEventListener() {}
  };

  const win = {
    OCR_CLASSIFIER_ONLY: true,
    scrollY: 0,
    scrollTo() {},
    location: { href: 'https://eurobaza.web.app/admin.html', reload() {} },
    history: { state: null, pushState() {}, back() {} },
    navigator: { userAgent: 'Mozilla/5.0 Android Chrome/120', clipboard: { writeText: () => Promise.resolve() } },
    localStorage: ls,
    sessionStorage: ls,
    document: doc,
    firebase: {
      apps: [],
      initializeApp() { this.apps.push({}); },
      auth: () => authObj,
      database: () => dbObj
    },
    MutationObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    addEventListener() {},
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    fetch: () => Promise.resolve({ json: () => Promise.resolve({ v: '20261127000000' }) }),
    performance: { now: () => 0 },
    console
  };
  win.window = win;

  const sandbox = Object.assign({}, win);
  vm.createContext(sandbox);

  for (const dep of ['catalog.js', 'bonus-engine.js', 'ocr.js', ...ADMIN_MODULES]) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, dep), 'utf8'), sandbox, { filename: dep });
  }

  return {
    sandbox, els, authObj, listenedPaths, activeListeners, onceCalls, onceData, emit, lsData,
    triggerAuth: u => { authObj.currentUser = u; if (authCb) authCb(u); }
  };
}

test('admin-*.js: все 7 модулей загружаются без ошибок и экспортируют полный API Adm', () => {
  const { sandbox } = createMockEnv();
  const Adm = sandbox.window.Adm;
  assert.ok(Adm && Adm.S, 'window.Adm и Adm.S должны существовать');

  const expectedFns = [
    // core
    'g', 'esc', 'nm', 'toast', 'ask', 'askInput', 'openDialog', 'isSubAdm', 'logSubAct', 'devs', 'syncCrewsFromLabels',
    // map
    'destroyMap', 'fitAllDrivers', 'syncMapMarkers', 'drawSubMap', 'drawMap',
    // bonuses
    'parseCar', 'allCars', 'aggCarMonths', 'admFbKey', 'findAffectedDocsByRule', 'findAffectedDocsByAllRules', 'openRecalcModal', 'openAdmSumModal', 'openTariffsModal', 'drawTariffs', 'hasUnsavedTariffs', 'resetTariffsDraft', 'drawTotals', 'migrateDevToCar',
    // ocr
    'pruneStaleOcrPending', 'updOcrTabBdg', 'drawOcr', 'openOcrRuleModal', 'ocrNorm',
    // att
    'attCurYm', 'attShiftYm', 'drawAtt', 'attAddWorker', 'attToggle', 'attMergeManualToApp', 'openAttWorkerModal', 'openCrewOffModal', 'attExportCsv', 'attCopyReport',
    // comms
    'admNotify', 'dmUnread', 'markAdmDmSeen', 'updAdmDmTabBadges', 'onDmSnap', 'onDmChannelSnap', 'updAdmChatBdg', 'markAdmChatSeen', 'renderAdmChat', 'openAdmChat', 'openAdmDm', 'renderSubLog', 'drawSubLog', 'openSubLogModal', 'openPushMgrModal', 'drawDiag', 'openAdmMenu',
    // main
    'draw', 'scheduleDraw', 'drawOnline', 'drawVer', 'drawCrews', 'refreshCrewsMgr', 'openCrewsManagerModal', 'loadPub',
    'ensureCarsDocsLoaded', 'ensureCarsHistLoaded', 'watchCarDocs', 'syncAttMonthSub', 'syncDmSubs', 'syncTabSubscriptions', 'pruneOlderByKey'
  ];
  for (const fn of expectedFns) {
    assert.equal(typeof Adm[fn], 'function', `Adm.${fn} должна быть функцией`);
  }
  assert.equal(typeof sandbox.window._admPushErr, 'function');
  assert.equal(typeof sandbox.window._openAdmDiag, 'function');
  assert.ok(Adm.OCR_HY_KW && typeof Adm.OCR_HY_KW === 'object');
});

test('admin-*.js: рендер основных вкладок (online, totals, ocr, att, ver) не падает', () => {
  const env = createMockEnv();
  const Adm = env.sandbox.window.Adm;
  env.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });
  Adm.S.USERS = { u1: { uname: 'Тест', car: 'BB', t: Date.now(), v: '20261127134810', lang: 'ru' } };
  Adm.S.CARS = { BB: { qty: { other_a: 2 }, docs: {}, hist: {} } };
  Adm.S.OCR_MAP = { komod: 'other_d' };
  Adm.drawOnline();
  Adm.drawTotals();
  Adm.drawOcr();
  Adm.drawAtt();
  Adm.drawVer();
  Adm.drawCrews();
  Adm.drawTariffs();
  Adm.drawSubLog();
  Adm.drawDiag();
  Adm.onDmSnap({});
  assert.ok(env.els.view.innerHTML.length > 0);
});

test('admin-*.js: анонимная сессия НЕ пускает в админку', () => {
  const { els, listenedPaths, triggerAuth } = createMockEnv();
  triggerAuth({ isAnonymous: true, email: null, uid: 'anon123' });
  assert.equal(els.panel.hidden, true);
  assert.equal(els.login.hidden, false);
  assert.equal(listenedPaths.length, 0, 'При анонимной сессии не должно быть подписок RTDB');
});

test('admin-*.js: субадмин изолирован от accounts и subadminLog, главный админ подписывается на оба', () => {
  const envSub = createMockEnv();
  envSub.triggerAuth({ isAnonymous: false, email: 'diannakirakosyan@gmail.com', uid: 'sub1' });
  assert.equal(envSub.els.panel.hidden, false);
  assert.equal(envSub.sandbox.window.Adm.isSubAdm(), true);
  assert.ok(!envSub.listenedPaths.includes('accounts'), 'Субадмин не должен подписываться на accounts');
  assert.ok(!envSub.listenedPaths.includes('subadminLog'), 'Субадмин не должен подписываться на subadminLog');
  assert.ok(!envSub.listenedPaths.includes('attendance'), 'Корневой attendance больше не должен слушаться целиком');
  assert.ok(envSub.listenedPaths.includes('attendance/workers'), 'Субадмин должен видеть attendance/workers');
  assert.ok(envSub.listenedPaths.includes('attendance/crewOff'), 'Субадмин должен видеть attendance/crewOff');
  assert.ok(envSub.listenedPaths.includes('config/tariffs'), 'Субадмин должен получать актуальные тарифы для расчётов');
  envSub.sandbox.window.Adm.drawTariffs();
  assert.equal(envSub.sandbox.window.Adm.S.TAB, 'online', 'Субадмин не должен попадать на вкладку тарифов');
  assert.ok(!envSub.els.view.innerHTML.includes('id="tarList"'), 'У субадмина не должен рендериться редактор тарифов');

  const envMain = createMockEnv();
  envMain.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });
  assert.equal(envMain.els.panel.hidden, false);
  assert.equal(envMain.sandbox.window.Adm.isSubAdm(), false);
  assert.ok(envMain.listenedPaths.includes('accounts'), 'Главный админ должен подписываться на accounts');
  assert.ok(envMain.listenedPaths.includes('subadminLog'), 'Главный админ должен подписываться на subadminLog');
  assert.ok(envMain.listenedPaths.includes('config/tariffs'), 'Главный админ должен подписываться на config/tariffs');
  envMain.sandbox.window.Adm.drawTariffs();
  assert.ok(envMain.els.view.innerHTML.includes('id="tarList"'), 'У главного админа должен рендериться редактор тарифов');
});

test('admin-*.js: серверная роль S.MY_ROLE управляет isSubAdm() приоритетно', () => {
  const env = createMockEnv();
  const Adm = env.sandbox.window.Adm;
  env.triggerAuth({ isAnonymous: false, email: 'other@example.com', uid: 'u99' });
  assert.equal(Adm.isSubAdm(), false);
  Adm.S.MY_ROLE = 'subadmin';
  assert.equal(Adm.isSubAdm(), true);
  Adm.S.MY_ROLE = 'admin';
  assert.equal(Adm.isSubAdm(), false);
});

test('admin-*.js: нет системных alert/confirm/prompt', () => {
  for (const f of ADMIN_MODULES) {
    const code = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(!/(^|[^\w.$])(alert|confirm|prompt)\s*\(/.test(code), `Найден системный диалог в ${f}`);
  }
});

test('admin-comms.js: метки прочитанного ADM_DM_SEEN_ADM, ADM_DM_SEEN_DLV и SUBADM_DM_SEEN_DLV строго изолированы', () => {
  const sharedLs = {};
  const dmFixture = {
    u1: {
      adm: { m1: { txt: 'Привет админ', t: 1000, adm: false }, m2: { txt: 'Ответ админа', t: 1100, adm: true } },
      dlv: { d1: { txt: 'Вопрос по доставке', t: 2000, adm: false }, d2: { txt: 'Ещё вопрос', t: 2500, adm: false } }
    }
  };

  // 1. Субадмин (Отдел доставки) читает свои сообщения
  const envSub = createMockEnv(sharedLs);
  envSub.triggerAuth({ isAnonymous: false, email: 'diannakirakosyan@gmail.com', uid: 'sub1' });
  const AdmSub = envSub.sandbox.window.Adm;
  AdmSub.onDmSnap(dmFixture);
  assert.equal(AdmSub.dmUnread('u1'), 2, 'Субадмин должен видеть только 2 непрочитанных из dlv');
  AdmSub.markAdmDmSeen('u1', 'dlv');
  assert.equal(AdmSub.dmUnread('u1'), 0);
  assert.ok(sharedLs.SUBADM_DM_SEEN_DLV && JSON.parse(sharedLs.SUBADM_DM_SEEN_DLV).u1 === 2500);
  assert.equal(sharedLs.ADM_DM_SEEN_ADM, undefined, 'Субадмин не должен трогать ADM_DM_SEEN_ADM');
  assert.equal(sharedLs.ADM_DM_SEEN_DLV, undefined, 'Субадмин не должен трогать ADM_DM_SEEN_DLV');

  // 2. Главный админ на том же устройстве всё ещё видит все свои непрочитанные (1 adm + 2 dlv = 3)
  const envMain = createMockEnv(sharedLs);
  envMain.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });
  const AdmMain = envMain.sandbox.window.Adm;
  AdmMain.onDmSnap(dmFixture);
  assert.equal(AdmMain.dmUnread('u1'), 3, 'Главный админ должен видеть непрочитанные adm (1) + dlv (2)');

  // Главный админ читает adm — dlv остаётся непрочитанным, метка субадмина не задета
  AdmMain.markAdmDmSeen('u1', 'adm');
  assert.equal(AdmMain.dmUnread('u1'), 2);
  assert.equal(JSON.parse(sharedLs.ADM_DM_SEEN_ADM).u1, 1100);
  assert.equal(JSON.parse(sharedLs.SUBADM_DM_SEEN_DLV).u1, 2500);

  // Главный админ читает dlv — обновляется ADM_DM_SEEN_DLV, SUBADM_DM_SEEN_DLV независима
  AdmMain.markAdmDmSeen('u1', 'dlv');
  assert.equal(AdmMain.dmUnread('u1'), 0);
  assert.equal(JSON.parse(sharedLs.ADM_DM_SEEN_DLV).u1, 2500);
});

test('ocr.js + admin-bonuses.js: единый window.OCR_UTILS экспортирует нормализаторы, без открытых API-ключей в публичном коде', () => {
  const { sandbox } = createMockEnv();
  const U = sandbox.window.OCR_UTILS;
  const Adm = sandbox.window.Adm;
  assert.equal(U.GKEYS, undefined, 'Ключи Gemini не должны храниться в публичном клиентском коде');
  assert.equal(Adm.admFbKey('Комод (Дуб) #1'), U.fbKey('Комод (Дуб) #1'));
  assert.equal(U.stripColors('Կոմոդ Սպիտակ Դուբ'), 'կոմոդ');

  // Защита от утечки API-ключей Gemini / Яндекса в любые рабочие файлы
  const pubFiles = fs.readdirSync(ROOT).filter(f => /\.(js|html)$/i.test(f) && !['bump-version.js', 'update-context.js'].includes(f));
  for (const f of pubFiles) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(!/AQ\.[A-Za-z0-9_-]{25,}/.test(src), `Обнаружен открытый ключ Gemini в ${f}`);
    assert.ok(!/apikey=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(src), `Обнаружен открытый ключ Яндекса в ${f}`);
  }
  for (const f of ['yandex.js', 'ocr.js', 'admin-comms.js']) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(!/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(src), `Обнаружен UUID API-ключ в ${f}`);
    assert.ok(!/x-goog-api-key/i.test(src), `Обнаружен прямой заголовок Gemini API в ${f}`);
  }
});

test('admin-main.js: оптимизированные стартовые подписки (без корней cars/dm/attendance, с limitToLast и дельтами)', () => {
  const env = createMockEnv();
  env.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });

  // Корневые тяжёлые ветки не слушаются целиком
  assert.ok(!env.listenedPaths.includes('cars'), 'Не должно быть корневой подписки на cars');
  assert.ok(!env.listenedPaths.includes('dm'), 'Не должно быть корневой подписки на dm');
  assert.ok(!env.listenedPaths.includes('attendance'), 'Не должно быть корневой подписки на attendance');
  assert.ok(!env.activeListeners.some(x => x.path.startsWith('attendance/months/')), 'Месяц табеля не грузится на вкладке online');
  assert.ok(!env.activeListeners.some(x => /\/(docs|hist)$/.test(x.path)), 'На online не слушаются docs и hist машин');

  // users и online используют дельта-события child_* вместо value
  assert.ok(!env.activeListeners.some(x => x.path === 'users' && x.ev === 'value'), 'users не должен слушать value');
  assert.ok(env.activeListeners.some(x => x.path === 'users' && x.ev === 'child_added'));
  assert.ok(env.activeListeners.some(x => x.path === 'users' && x.ev === 'child_changed'));
  assert.ok(env.activeListeners.some(x => x.path === 'users' && x.ev === 'child_removed'));
  assert.ok(!env.activeListeners.some(x => x.path === 'online' && x.ev === 'value'), 'online не должен слушать value');
  assert.ok(env.activeListeners.some(x => x.path === 'online' && x.ev === 'child_added'));

  // chat и subadminLog подписаны с limitToLast
  const chatSub = env.activeListeners.find(x => x.path === 'chat' && x.ev === 'value');
  assert.ok(chatSub && chatSub.meta.limitToLast === 55, 'chat должен слушаться с limitToLast(55)');
  const slSub = env.activeListeners.find(x => x.path === 'subadminLog' && x.ev === 'value');
  assert.ok(slSub && slSub.meta.limitToLast === 305, 'subadminLog должен слушаться с limitToLast(305)');

  // Для экипажей на старте слушаются только горячие qty и t
  assert.ok(env.activeListeners.some(x => x.path === 'cars/BB/qty' && x.ev === 'value'));
  assert.ok(env.activeListeners.some(x => x.path === 'cars/BB/t' && x.ev === 'value'));
});

test('admin-main.js + admin-comms.js: канальные подписки dm изолируют субадмина на уровне сети и отписываются при удалении водителя', () => {
  const sharedLs = {};

  // Субадмин
  const envSub = createMockEnv(sharedLs);
  envSub.triggerAuth({ isAnonymous: false, email: 'diannakirakosyan@gmail.com', uid: 'sub1' });
  envSub.emit('users', 'child_added', 'u1', { uname: 'Иван', car: 'BB' });

  const subDlv = envSub.activeListeners.find(x => x.path === 'dm/u1/dlv');
  const subAdm = envSub.activeListeners.find(x => x.path === 'dm/u1/adm');
  assert.ok(subDlv && subDlv.meta.limitToLast === 50, 'Субадмин должен слушать dm/u1/dlv с limitToLast(50)');
  assert.equal(subAdm, undefined, 'Субадмин НЕ должен подписываться на dm/u1/adm');

  envSub.emit('dm/u1/dlv', 'value', { d1: { txt: 'Срочно', t: 3000, adm: false } });
  assert.equal(envSub.sandbox.window.Adm.dmUnread('u1'), 1);
  envSub.sandbox.window.Adm.markAdmDmSeen('u1', 'dlv');
  assert.equal(envSub.sandbox.window.Adm.dmUnread('u1'), 0);

  // Удаление водителя снимает подписку dm/u1/dlv
  envSub.emit('users', 'child_removed', 'u1', null);
  assert.ok(!envSub.activeListeners.some(x => x.path.startsWith('dm/u1/')), 'После удаления водителя подписка dm должна сняться');

  // Главный админ на том же устройстве подписывается на оба канала и видит все свои непрочитанные
  const envMain = createMockEnv(sharedLs);
  envMain.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });
  envMain.emit('users', 'child_added', 'u1', { uname: 'Иван', car: 'BB' });

  const mAdm = envMain.activeListeners.find(x => x.path === 'dm/u1/adm');
  const mDlv = envMain.activeListeners.find(x => x.path === 'dm/u1/dlv');
  assert.ok(mAdm && mAdm.meta.limitToLast === 55, 'Админ должен слушать dm/u1/adm с limitToLast(55)');
  assert.ok(mDlv && mDlv.meta.limitToLast === 55, 'Админ должен слушать dm/u1/dlv с limitToLast(55)');

  envMain.emit('dm/u1/adm', 'value', { a1: { txt: 'Привет админ', t: 2000, adm: false } });
  envMain.emit('dm/u1/dlv', 'value', { d1: { txt: 'Срочно', t: 3000, adm: false } });
  assert.equal(envMain.sandbox.window.Adm.dmUnread('u1'), 2, 'Метка субадмина не должна влиять на непрочитанные главного админа');
});

test('admin-main.js: ленивая помесячная подписка табеля attendance/months/$ym', () => {
  const env = createMockEnv();
  const Adm = env.sandbox.window.Adm;
  env.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });

  const ym1 = Adm.S.ATT_YM;
  assert.ok(!env.activeListeners.some(x => x.path.startsWith('attendance/months/')));

  // Открытие вкладки Табель подключает ровно выбранный месяц
  Adm.S.TAB = 'att';
  Adm.draw();
  assert.deepEqual(
    env.activeListeners.filter(x => x.path.startsWith('attendance/months/')).map(x => x.path),
    ['attendance/months/' + ym1]
  );

  // Переключение на прошлый месяц отписывает старый и подключает новый
  const ym2 = Adm.attShiftYm(ym1, -1);
  Adm.S.ATT_YM = ym2;
  Adm.syncAttMonthSub();
  assert.deepEqual(
    env.activeListeners.filter(x => x.path.startsWith('attendance/months/')).map(x => x.path),
    ['attendance/months/' + ym2]
  );

  // Уход с вкладки Табель полностью снимает подписку на месяц
  Adm.S.TAB = 'online';
  Adm.draw();
  assert.equal(env.activeListeners.filter(x => x.path.startsWith('attendance/months/')).length, 0);
});

test('admin-main.js: ленивая загрузка cars docs/hist, ensureCarsDocsLoaded для OCR и полная отписка при выходе', async () => {
  const env = createMockEnv();
  const Adm = env.sandbox.window.Adm;
  env.onceData['cars/BB/docs'] = {
    doc1: { doc: '101', by: 'Иван', t: 1000, z: 1, sum: 3000, qty: 1, it: [{ n: 'Комод люкс', c: 'other_a', q: 1 }] }
  };
  env.onceData['cars/BB/hist'] = {
    h1: { m: '2026-10', t: 1000, sum: 50000, qty: 20, rows: [] }
  };
  env.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });

  // На online docs и hist ещё не запрашивались
  assert.equal(env.activeListeners.filter(x => /cars\/.*\/docs$/.test(x.path)).length, 0);
  assert.equal(env.onceCalls.filter(x => /cars\/.*\/hist$/.test(x.path)).length, 0);

  // Сверка OCR без открытия totals подгружает docs через ensureCarsDocsLoaded
  await Adm.ensureCarsDocsLoaded(['BB']);
  const plan = Adm.findAffectedDocsByRule(Adm.admFbKey('Комод люкс'), 'other_d');
  assert.equal(plan.length, 1, 'ensureCarsDocsLoaded должен загрузить docs для пересчёта OCR');

  // Переход на totals вешает подписки docs и запрашивает hist
  Adm.S.TAB = 'totals';
  Adm.draw();
  assert.ok(env.activeListeners.some(x => x.path === 'cars/BB/docs'), 'На totals должна быть активна подписка cars/BB/docs');
  assert.ok(env.onceCalls.some(x => x.path === 'cars/BB/hist'), 'На totals должен подгружаться архив cars/BB/hist');

  // Уход на online отписывает docs
  Adm.S.TAB = 'online';
  Adm.draw();
  assert.equal(env.activeListeners.filter(x => /cars\/.*\/docs$/.test(x.path)).length, 0);

  // Выход из админки снимает ВСЕ активные подписки без утечек
  await env.authObj.signOut();
  assert.equal(env.activeListeners.length, 0, 'После signOut не должно остаться ни одной активной подписки');
});

test('admin-bonuses.js + admin-comms.js: защита от утечки watchCarDocs и сохранение legacy-сообщений dm при апдейте adm', () => {
  const env = createMockEnv();
  const Adm = env.sandbox.window.Adm;
  env.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });

  // 1. watchCarDocs корректно считает вложенные открытия и снимает подписку при закрытии
  const stop1 = Adm.watchCarDocs('BB');
  const stop2 = Adm.watchCarDocs('BB');
  assert.equal(env.activeListeners.filter(x => x.path === 'cars/BB/docs').length, 1);
  stop1();
  assert.equal(env.activeListeners.filter(x => x.path === 'cars/BB/docs').length, 1);
  stop2();
  assert.equal(env.activeListeners.filter(x => x.path === 'cars/BB/docs').length, 0);

  // 2. Legacy-сообщения в S._admDmLegacyLoaded не исчезают после обновления dm/u1/adm
  Adm.S._admDmLegacyLoaded = { u1: [{ k: 'leg1', txt: 'Старое сообщение', t: 500, adm: false }] };
  Adm.onDmChannelSnap('u1', 'adm', { a1: { txt: 'Новое сообщение', t: 1500, adm: true } });
  assert.equal(Adm.S.DMS.u1.adm.length, 2);
  assert.equal(Adm.S.DMS.u1.adm[0].k, 'leg1');
  assert.equal(Adm.S.DMS.u1.adm[1].k, 'a1');
});
