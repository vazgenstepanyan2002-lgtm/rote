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
  'admin-ai.js',
  'admin-main.js'
];

function createMockEnv(sharedLsData) {
  const els = {};
  const makeEl = id => {
    const el = {
      id: id || '',
      hidden: false,
      disabled: false,
      value: '',
      textContent: '',
      innerHTML: '',
      className: '',
      style: {},
      dataset: {},
      _children: [],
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
      appendChild(ch) { this._children.push(ch); if (ch && ch.id) els[ch.id] = ch; return ch; },
      remove() { if (this.id && els[this.id] === this) delete els[this.id]; },
      closest() { return null; },
      focus() {},
      blur() {},
      click() { if (typeof this.onclick === 'function') this.onclick({ target: this, preventDefault() {}, stopPropagation() {} }); }
    };
    if (id) els[id] = el;
    return el;
  };

  ['panel', 'login', 'who', 'err', 'toast', 'view', 'admMenuBtn', 'admChatBtn', 'lgGo', 'lgPw', 'lgEm', 'lgMsg', 'admNick', 'admAttBtn', 'ocrTabBdg', 'admMenuBdg', 'admChatBdg', 'diagBtn', 'cOv', 'cBox', 'cIc', 'cT', 'cM', 'cIn', 'cOk', 'cNo'].forEach(makeEl);
  els.panel.hidden = true;
  els.cOv.hidden = true;

  let authCb = null;
  const listenedPaths = [];
  const activeListeners = [];
  const onceCalls = [];
  const onceData = {};
  const onceErrors = {};
  const setCalls = [];
  const updateCalls = [];
  const removeCalls = [];
  const pushCalls = [];
  const txCalls = [];
  const txData = {};
  let signOutCount = 0;
  const authObj = {
    currentUser: null,
    onAuthStateChanged(cb) { authCb = cb; return () => {}; },
    signOut() { signOutCount++; authObj.currentUser = null; if (authCb) authCb(null); return Promise.resolve(); }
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
        if (onceErrors[p]) return Promise.reject(onceErrors[p]);
        const v = Object.prototype.hasOwnProperty.call(onceData, p) ? onceData[p] : null;
        return Promise.resolve({ val: () => v });
      },
      set(v) { setCalls.push({ path: p, val: v }); return Promise.resolve(); },
      update(v) { updateCalls.push({ path: p, val: v }); return Promise.resolve(); },
      remove() { removeCalls.push(p); return Promise.resolve(); },
      push(v) { pushCalls.push({ path: p, val: v }); return Promise.resolve(); },
      transaction(fn) {
        const cur = Object.prototype.hasOwnProperty.call(txData, p) ? txData[p] : (Object.prototype.hasOwnProperty.call(onceData, p) ? onceData[p] : null);
        const res = fn(cur);
        const committed = res !== undefined;
        if (committed) {
          txData[p] = res;
          onceData[p] = res;
        }
        txCalls.push({ path: p, committed, result: res });
        return Promise.resolve({ committed, snapshot: { val: () => (committed ? res : cur) } });
      },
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

  const docListeners = {};
  const winListeners = {};
  const doc = {
    hidden: false,
    body: makeEl('body'),
    head: makeEl('head'),
    documentElement: makeEl('html'),
    getElementById(id) { return els[id] || null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement(tag) { return makeEl(tag); },
    addEventListener(ev, fn) { (docListeners[ev] || (docListeners[ev] = [])).push(fn); },
    removeEventListener(ev, fn) { if (docListeners[ev]) docListeners[ev] = docListeners[ev].filter(x => x !== fn); }
  };

  const win = {
    OCR_CLASSIFIER_ONLY: true,
    scrollY: 0,
    scrollTo() {},
    location: { href: 'https://eurobaza.web.app/admin.html', pathname: '/admin.html', search: '', hash: '', host: 'eurobaza.web.app', protocol: 'https:', reload() {} },
    history: { state: null, pushState(st) { this.state = st; }, replaceState() {}, back() {} },
    navigator: { userAgent: 'Mozilla/5.0 Android Chrome/120', clipboard: { writeText: () => Promise.resolve() } },
    localStorage: ls,
    sessionStorage: ls,
    document: doc,
    URLSearchParams,
    AbortController,
    firebase: {
      apps: [],
      initializeApp() { this.apps.push({}); },
      auth: () => authObj,
      database: Object.assign(() => dbObj, { ServerValue: { TIMESTAMP: 1700000000000 } })
    },
    MutationObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    addEventListener(ev, fn, cap) { (winListeners[ev] || (winListeners[ev] = [])).push({ fn, cap: !!cap }); },
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    fetch: () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ v: '20261127000000' }) }),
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
    sandbox, els, authObj, listenedPaths, activeListeners, onceCalls, onceData, onceErrors,
    setCalls, updateCalls, removeCalls, pushCalls, txCalls, txData, docListeners, winListeners,
    getSignOutCount: () => signOutCount,
    emit, lsData,
    triggerAuth: u => { authObj.currentUser = u; return authCb ? authCb(u) : Promise.resolve(); }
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
    // ai
    'openAdmAi', 'buildAdminSnapshot',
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

test('admin-*.js: рендер основных вкладок (online, totals, ocr, att, ver) не падает', async () => {
  const env = createMockEnv();
  const Adm = env.sandbox.window.Adm;
  await env.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });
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

test('admin-*.js: анонимная сессия НЕ пускает в админку', async () => {
  const { els, listenedPaths, triggerAuth } = createMockEnv();
  await triggerAuth({ isAnonymous: true, email: null, uid: 'anon123' });
  assert.equal(els.panel.hidden, true);
  assert.equal(els.login.hidden, false);
  assert.equal(listenedPaths.length, 0, 'При анонимной сессии не должно быть подписок RTDB');
});

test('admin-*.js: субадмин изолирован от accounts и subadminLog, главный админ подписывается на оба', async () => {
  const envSub = createMockEnv();
  await envSub.triggerAuth({ isAnonymous: false, email: 'diannakirakosyan@gmail.com', uid: 'sub1' });
  assert.equal(envSub.els.panel.hidden, false);
  assert.equal(envSub.sandbox.window.Adm.isSubAdm(), true);
  assert.ok(!envSub.listenedPaths.includes('accounts'), 'Субадмин не должен подписываться на accounts');
  assert.ok(!envSub.listenedPaths.includes('subadminLog'), 'Субадмин не должен подписываться на subadminLog');
  assert.ok(!envSub.listenedPaths.includes('attendance'), 'Корневой attendance больше не должен слушаться целиком');
  assert.ok(envSub.listenedPaths.includes('attendance/workers'), 'Субадмин должен видеть attendance/workers');
  assert.ok(envSub.listenedPaths.includes('attendance/crewOff'), 'Субадмин должен видеть attendance/crewOff');
  assert.ok(envSub.listenedPaths.includes('config/tariffs'), 'Субадмин должен получать актуальные тарифы для расчётов');
  envSub.sandbox.window.Adm.drawTariffs();
  assert.ok(envSub.els.view.innerHTML.includes('id="tarList"'), 'У субадмина должен рендериться редактор тарифов');

  const envMain = createMockEnv();
  await envMain.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });
  assert.equal(envMain.els.panel.hidden, false);
  assert.equal(envMain.sandbox.window.Adm.isSubAdm(), false);
  assert.ok(envMain.listenedPaths.includes('accounts'), 'Главный админ должен подписываться на accounts');
  assert.ok(envMain.listenedPaths.includes('subadminLog'), 'Главный админ должен подписываться на subadminLog');
  assert.ok(envMain.listenedPaths.includes('config/tariffs'), 'Главный админ должен подписываться на config/tariffs');
  envMain.sandbox.window.Adm.drawTariffs();
  assert.ok(envMain.els.view.innerHTML.includes('id="tarList"'), 'У главного админа должен рендериться редактор тарифов');
});

test('admin-*.js: серверная роль S.MY_ROLE управляет isSubAdm() приоритетно', async () => {
  const env = createMockEnv();
  const Adm = env.sandbox.window.Adm;
  env.onceData['roles/u99'] = 'admin';
  await env.triggerAuth({ isAnonymous: false, email: 'other@example.com', uid: 'u99' });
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

test('admin-comms.js: метки прочитанного ADM_DM_SEEN_ADM, ADM_DM_SEEN_DLV и SUBADM_DM_SEEN_DLV строго изолированы', async () => {
  const sharedLs = {};
  const dmFixture = {
    u1: {
      adm: { m1: { txt: 'Привет админ', t: 1000, adm: false }, m2: { txt: 'Ответ админа', t: 1100, adm: true } },
      dlv: { d1: { txt: 'Вопрос по доставке', t: 2000, adm: false }, d2: { txt: 'Ещё вопрос', t: 2500, adm: false } }
    }
  };

  // 1. Субадмин (Отдел доставки) читает свои сообщения
  const envSub = createMockEnv(sharedLs);
  await envSub.triggerAuth({ isAnonymous: false, email: 'diannakirakosyan@gmail.com', uid: 'sub1' });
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
  await envMain.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });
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

test('admin-comms.js: applyCloudSeen восстанавливает метки прочитанного из Firebase при пустом localStorage', async () => {
  const dmFixture = {
    u1: {
      adm: { m1: { txt: 'Привет', t: 1000, adm: false } },
      dlv: { d1: { txt: 'Доставка', t: 2000, adm: false } }
    }
  };

  // Главный админ после переустановки (пустой localStorage)
  const lsAdm = {};
  const envAdm = createMockEnv(lsAdm);
  await envAdm.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });
  const AdmMain = envAdm.sandbox.window.Adm;
  AdmMain.onDmSnap(dmFixture);
  assert.equal(AdmMain.dmUnread('u1'), 2);
  AdmMain.applyCloudSeen({ chat: 5000, subLog: 6000, dmAdm: { u1: 1000 }, dmDlv: { u1: 2000 } });
  assert.equal(AdmMain.dmUnread('u1'), 0);
  assert.equal(lsAdm.ADM_CHAT_SEEN, '5000');
  assert.equal(lsAdm.ADM_SUBLOG_SEEN, '6000');
  assert.equal(JSON.parse(lsAdm.ADM_DM_SEEN_ADM).u1, 1000);
  assert.equal(JSON.parse(lsAdm.ADM_DM_SEEN_DLV).u1, 2000);

  // Субадмин после переустановки (пустой localStorage): не трогает админские ключи
  const lsSub = {};
  const envSub = createMockEnv(lsSub);
  await envSub.triggerAuth({ isAnonymous: false, email: 'diannakirakosyan@gmail.com', uid: 'sub1' });
  const AdmSub = envSub.sandbox.window.Adm;
  AdmSub.onDmSnap(dmFixture);
  assert.equal(AdmSub.dmUnread('u1'), 1);
  AdmSub.applyCloudSeen({ chat: 7000, dmDlv: { u1: 2000 } });
  assert.equal(AdmSub.dmUnread('u1'), 0);
  assert.equal(lsSub.SUBADM_CHAT_SEEN, '7000');
  assert.equal(JSON.parse(lsSub.SUBADM_DM_SEEN_DLV).u1, 2000);
  assert.equal(lsSub.ADM_DM_SEEN_ADM, undefined);
  assert.equal(lsSub.ADM_SUBLOG_SEEN, undefined);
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

test('admin-main.js: оптимизированные стартовые подписки (без корней cars/dm/attendance, с limitToLast и дельтами)', async () => {
  const env = createMockEnv();
  await env.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });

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

test('admin-main.js + admin-comms.js: канальные подписки dm изолируют субадмина на уровне сети и отписываются при удалении водителя', async () => {
  const sharedLs = {};

  // Субадмин
  const envSub = createMockEnv(sharedLs);
  await envSub.triggerAuth({ isAnonymous: false, email: 'diannakirakosyan@gmail.com', uid: 'sub1' });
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
  await envMain.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });
  envMain.emit('users', 'child_added', 'u1', { uname: 'Иван', car: 'BB' });

  const mAdm = envMain.activeListeners.find(x => x.path === 'dm/u1/adm');
  const mDlv = envMain.activeListeners.find(x => x.path === 'dm/u1/dlv');
  assert.ok(mAdm && mAdm.meta.limitToLast === 55, 'Админ должен слушать dm/u1/adm с limitToLast(55)');
  assert.ok(mDlv && mDlv.meta.limitToLast === 55, 'Админ должен слушать dm/u1/dlv с limitToLast(55)');

  envMain.emit('dm/u1/adm', 'value', { a1: { txt: 'Привет админ', t: 2000, adm: false } });
  envMain.emit('dm/u1/dlv', 'value', { d1: { txt: 'Срочно', t: 3000, adm: false } });
  assert.equal(envMain.sandbox.window.Adm.dmUnread('u1'), 2, 'Метка субадмина не должна влиять на непрочитанные главного админа');
});

test('admin-main.js: ленивая помесячная подписка табеля attendance/months/$ym', async () => {
  const env = createMockEnv();
  const Adm = env.sandbox.window.Adm;
  await env.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });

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
  await env.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });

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

test('admin-bonuses.js + admin-comms.js: защита от утечки watchCarDocs и сохранение legacy-сообщений dm при апдейте adm', async () => {
  const env = createMockEnv();
  const Adm = env.sandbox.window.Adm;
  await env.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });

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

// ===== Воспроизводящие тесты Пакета 5 + B-06 + B-08 =====

test('B-06: admin-main.js del(id) удаляет также sessions/$fbUid и pushSubs/$fbUid водителя', async () => {
  const env = createMockEnv();
  const Adm = env.sandbox.window.Adm;
  await env.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });
  Adm.S.ACCOUNTS = { driver1: { uid: 'drv1', name: 'Иван', pin: '1234' } };
  env.onceData['sessions'] = {
    fbA: { uid: 'drv1', key: 'driver1', t: 1000 },
    fbB: { uid: 'drv2', key: 'driver2', t: 2000 },
    fbC: { uid: 'drv1', key: 'driver1', t: 3000 }
  };
  // Подтверждаем диалог
  const delProm = Adm.del('drv1');
  assert.equal(typeof env.els.cOk.onclick, 'function');
  env.els.cOk.onclick();
  // Запускаем отложенный финиш (close использует setTimeout, в моке подменим через closeDialog или сразу)
  Adm.closeDialog(true);
  await delProm;
  assert.ok(env.removeCalls.includes('users/drv1'));
  assert.ok(env.removeCalls.includes('labels/drv1'));
  assert.ok(env.removeCalls.includes('accounts/driver1'));
  assert.ok(env.removeCalls.includes('sessions/fbA'));
  assert.ok(env.removeCalls.includes('pushSubs/fbA'));
  assert.ok(env.removeCalls.includes('sessions/fbC'));
  assert.ok(env.removeCalls.includes('pushSubs/fbC'));
  assert.ok(!env.removeCalls.includes('sessions/fbB'), 'Чужие сессии нельзя трогать');
});

test('B-08: admin-comms.js не даёт водителю с car=ADMIN стиль Главного Админа и различает subadmin', async () => {
  const env = createMockEnv();
  const Adm = env.sandbox.window.Adm;
  await env.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });
  const achList = env.sandbox.document.createElement('div');
  achList.id = 'achList';
  env.els.achList = achList;
  Adm.S.USERS = { u1: { uname: 'Иван', car: '' } };
  Adm.S.CHAT = [
    { k: 'm1', uid: 'u1', name: 'Иван', car: 'ADMIN', adm: false, txt: 'спуфинг', t: 1000 },
    { k: 'm2', uid: 'delivery', name: 'Доставка', role: 'subadmin', adm: true, txt: 'от доставки', t: 2000 },
    { k: 'm3', uid: 'admin', name: 'Админ', role: 'admin', adm: true, txt: 'от админа', t: 3000 }
  ];
  Adm.renderAdmChat();
  const html = achList.innerHTML;
  assert.ok(!html.includes('class="ach-m adm"><div class="ach-mt"><span>👑 Администратор</span><button type="button" class="ach-del" data-ck="m1"'), 'Водитель с car=ADMIN не должен отображаться как Главный Админ');
  assert.ok(html.includes('class="ach-m"><div class="ach-mt"><span><span data-no-i18n="1">Иван</span></span>'), 'Водитель со спуфингом car=ADMIN должен рендериться обычным сообщением без бейджа Admin');
  assert.ok(html.includes('class="ach-m dlv"><div class="ach-mt"><span>👩‍💼 Доставка</span>'), 'Субадмин с role=subadmin должен отображаться как Доставка');
  assert.ok(html.includes('class="ach-m adm"><div class="ach-mt"><span>👑 Администратор</span>'), 'Главный админ с adm=true и role=admin должен отображаться как Администратор');

  const src = fs.readFileSync(path.join(ROOT, 'admin-comms.js'), 'utf8');
  assert.ok(src.includes("role:isSubAdm()?'subadmin':'admin'"), 'При отправке в chat субадмин должен передавать role: subadmin');
});

test('B-37: ADM-MODAL-BACK работает через единый window.NavBack и admin.html использует setEmptyHandler', () => {
  const src = fs.readFileSync(path.join(ROOT, 'admin-main.js'), 'utf8');
  assert.ok(src.includes('window.NavBack.push(id, () => closeAdmOv(el)'), 'Открытие оверлея должно регистрироваться в NavBack');
  assert.ok(src.includes('window.NavBack.remove(id)'), 'Закрытие оверлея должно снимать запись из NavBack');
  assert.ok(src.includes('.perm-hd-x') && src.includes('#ahClose'), 'closeAdmOv должен поддерживать .perm-hd-x и #ahClose');
  const html = fs.readFileSync(path.join(ROOT, 'admin.html'), 'utf8');
  assert.ok(html.includes('window.NavBack.setEmptyHandler'), 'admin.html должен использовать NavBack.setEmptyHandler');
});

test('B-38: admin-ai.js табель считает absences/extraWorkDays, снимает u_, docs разделяет manual и берёт реальные поля', async () => {
  const env = createMockEnv();
  const Adm = env.sandbox.window.Adm;
  await env.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });
  Adm.S.ATT_YM = '2026-12';
  // BB выходной = 1 (понедельник). 2026-12-07 — понедельник (выходной BB), 2026-12-08 — вторник (рабочий BB)
  Adm.S.USERS = {
    u1: { uname: 'Армен', car: 'BB', t: Date.now(), ocrPending: { good_k: { code: 'other_a', raw: 'Товар' }, stale_k: { code: 'other_d', raw: 'Старый' } } },
    u2: { uname: 'Тигран', car: 'BB', t: Date.now() }
  };
  Adm.S.OCR_MAP = { stale_k: 'other_d' };
  Adm.S.ATT = {
    workers: { w1: { name: 'Карен', car: 'CC' } },
    months: {
      '2026-12': {
        u_u1: { '7': true, '8': true }
      }
    }
  };
  const now = Date.now();
  Adm.S.CARS = {
    BB: {
      qty: { other_a: 2 },
      docs: {
        d1: { doc: '777', by: 'Армен', qty: 2, sum: 4000, z: 2, t: now },
        d2: { type: 'manual', by: 'Админ', qty: 1, sum: 500, t: now }
      },
      hist: {}
    }
  };

  const snap = Adm.buildAdminSnapshot();
  // Табель
  const a1 = snap.attendance.find(x => x.name === 'Армен');
  const a2 = snap.attendance.find(x => x.name === 'Тигран');
  const a3 = snap.attendance.find(x => x.name === 'Карен');
  assert.ok(a1, 'Префикс u_ должен сняться и найтись Армен');
  assert.equal(a1.extraWorkDays, 1, '7 дек (Пн) — выходной BB -> extraWorkDays=1');
  assert.equal(a1.absences, 1, '8 дек (Вт) — рабочий BB -> absences=1');
  assert.ok(a2 && a2.absences === 0 && a2.extraWorkDays === 0, 'Сотрудник без пропусков должен быть в attendance');
  assert.ok(a3 && a3.absences === 0, 'Ручной рабочий должен быть в attendance');

  // Схема docs и отделение manual
  const crewBB = snap.crews.find(c => c.code === 'BB');
  assert.equal(crewBB.totalDocs, 1, 'manual правки не должны считаться накладными');
  assert.equal(crewBB.manualEditsCount, 1);
  assert.equal(snap.recentDocsAll.length, 1);
  assert.equal(snap.recentDocsAll[0].doc, '777');
  assert.equal(snap.recentDocsAll[0].by, 'Армен');
  assert.equal(snap.recentDocsAll[0].qty, 2);
  assert.equal(snap.recentDocsAll[0].zone, 'Район');

  // Фильтрация ocrPending
  assert.equal(snap.ocrPendingCount, 1, 'Устаревшая заявка OCR должна отфильтровываться');

  // Сброс при выходе
  Adm.S.AI_HISTORY = [{ role: 'user', text: 'test' }];
  await env.authObj.signOut();
  assert.equal(Adm.S.AI_HISTORY, null, 'При выходе история ИИ должна сбрасываться');
});

test('B-39: admin-ocr.js и admin-ai.js используют ov.querySelector, проверяют S.TAB===ocr и чистят _ocrPrunedPend', () => {
  const ocrSrc = fs.readFileSync(path.join(ROOT, 'admin-ocr.js'), 'utf8');
  const aiSrc = fs.readFileSync(path.join(ROOT, 'admin-ai.js'), 'utf8');
  assert.ok(ocrSrc.includes("if (S.TAB === 'ocr' && typeof drawOcr === 'function') drawOcr();"), 'openOcrRuleModal должен проверять S.TAB === ocr');
  assert.ok(!/g\(['"]aop(List|Chips|Inp|SaveBtn|RuleKeyInp)['"]\)/.test(ocrSrc), 'openOcrRuleModal не должен использовать глобальный g() для aop* элементов');
  assert.ok(ocrSrc.includes('.finally(()=>{added.forEach(pk=>_ocrPrunedPend.delete(pk))})'), '_ocrPrunedPend должен очищаться в finally');
  assert.ok(!/g\(['"]admAi(X|Clr|Inp|Snd)['"]\)/.test(aiSrc.slice(aiSrc.indexOf('function openAdmAi'))), 'openAdmAi должен использовать ov.querySelector вместо g()');
});

test('B-40: неавторизованный email без roles/$uid отсекается, closeDialog снимает keydown, _sessTok отменяет устаревшие загрузки', async () => {
  // 1. Неавторизованный email без записи в roles/$uid
  const envBad = createMockEnv();
  await envBad.triggerAuth({ isAnonymous: false, email: 'stranger@example.com', uid: 'bad1' });
  assert.equal(envBad.els.panel.hidden, true, 'Чужой email без roles/$uid не должен открывать панель');
  assert.equal(envBad.listenedPaths.length, 0, 'Не должно быть подписок для неавторизованного аккаунта');
  assert.ok(envBad.getSignOutCount() >= 1, 'Неавторизованный аккаунт должен разлогиниваться через auth.signOut()');

  // 2. Серверная роль subadmin применяется ДО start()
  const envRole = createMockEnv();
  envRole.onceData['roles/customSub'] = 'subadmin';
  await envRole.triggerAuth({ isAnonymous: false, email: 'staff@example.com', uid: 'customSub' });
  assert.equal(envRole.els.panel.hidden, false);
  assert.equal(envRole.sandbox.window.Adm.isSubAdm(), true);
  assert.ok(!envRole.listenedPaths.includes('accounts'), 'Субадмин из roles/$uid не должен подписываться на accounts');

  // 3. Adm.closeDialog() штатно закрывает #cOv, снимает keydown и резолвит промис
  const envDlg = createMockEnv();
  const AdmD = envDlg.sandbox.window.Adm;
  await envDlg.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });
  const askProm = AdmD.ask('Удалить?');
  assert.equal((envDlg.docListeners.keydown || []).length, 1);
  AdmD.closeDialog();
  const res = await askProm;
  assert.equal(res, false, 'closeDialog должен немедленно резолвить ask в false');
  assert.equal((envDlg.docListeners.keydown || []).length, 0, 'keydown слушатель должен быть снят');

  // 4. Сброс устаревшей загрузки ensureCarsDocsLoaded через S._sessTok после выхода
  const envTok = createMockEnv();
  const AdmT = envTok.sandbox.window.Adm;
  await envTok.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });
  let resolveSlow;
  envTok.sandbox.window.Adm.db.ref = p => ({
    once: () => new Promise(r => { resolveSlow = () => r({ val: () => ({ d1: { doc: '1' } }) }); }),
    on: () => () => {},
    off: () => {}
  });
  const loadP = AdmT.ensureCarsDocsLoaded(['BB']);
  await envTok.authObj.signOut();
  resolveSlow();
  await loadP;
  assert.deepEqual(Object.keys(AdmT.S.CARS), [], 'Устаревший ответ ensureCarsDocsLoaded не должен записываться после выхода');
});

test('B-41: exportCrewMonthCsv не теряет экипажи с бонусами без водителей; exportCarDetailCsv сохраняет архивные тарифы и удалённые позиции', async () => {
  const env = createMockEnv();
  const Adm = env.sandbox.window.Adm;
  await env.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });
  let captured = null;
  env.sandbox.window.TableViewer = { open(cfg) { captured = cfg; } };

  // 1. Экипаж BB без активных водителей, но с qty > 0 и sum > 0
  Adm.S.USERS = {};
  Adm.exportCrewMonthCsv('Текущий', [{ code: 'BB', qty: 3, sum: 9000 }, { code: 'CC', qty: 0, sum: 0 }], 3, 9000, false);
  assert.ok(captured && captured.rows.length === 1 && captured.rows[0][0] === 'BB', 'Экипаж с бонусами должен попадать в Excel даже без водителей');

  // 2. Архивная ведомость с исторической ценой и позицией, удалённой из каталога
  captured = null;
  const firstCat = Adm.CAR_CATALOG[0];
  const firstSub = firstCat.subs[0];
  const archPrice = firstSub.p1 + 777;
  const archiveRows = [
    {
      name: firstCat.name,
      sum: archPrice * 2 + 1600,
      items: [
        { name: firstSub.name, parts: [{ l: 'Город', n: 2, p: archPrice, v: archPrice * 2 }] },
        { name: 'Удалённый шкаф', parts: [{ l: 'Город', n: 2, p: 800, v: 1600 }] }
      ]
    },
    {
      name: 'Архивная категория',
      sum: 1200,
      items: [{ name: 'Старая тумба', parts: [{ l: 'Район', n: 1, p: 1200, v: 1200 }] }]
    }
  ];
  Adm.exportCarDetailCsv('BB', 'Архив', archiveRows, 5, archPrice * 2 + 2800);
  assert.ok(captured, 'TableViewer должен открыться');
  const firstRow = captured.rows.find(r => r[1] === Adm.nm(firstSub.name));
  assert.equal(firstRow[0], archPrice, 'В архивном Excel должен стоять архивный тариф z.p, а не текущая цена каталога');
  assert.ok(captured.rows.some(r => r[1] === 'Удалённый шкаф' && r[0] === 800 && r[2] === 2 && r[3] === 1600), 'Удалённая из каталога позиция не должна теряться');
  assert.ok(captured.rows.some(r => r[1] === 'Старая тумба (Район)' && r[0] === 1200 && r[3] === 1200), 'Удалённая категория из архива не должна теряться');
});

test('B-42: атомарная транзакция без воскрешения накладных, округление r3, mergeHistRecs по разным тарифам и сброс черновика тарифов', async () => {
  const env = createMockEnv();
  const Adm = env.sandbox.window.Adm;
  await env.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });

  // 1. mergeHistRecs не склеивает разные цены в одну строку с неверным тарифом
  const merged = Adm.mergeHistRecs([
    { m: '2026-10', sum: 1000, qty: 1, t: 100, rows: [{ name: 'Кат', sum: 1000, items: [{ name: 'Товар', parts: [{ l: 'Город', n: 1, p: 1000, v: 1000 }] }] }] },
    { m: '2026-10', sum: 1500, qty: 1, t: 200, rows: [{ name: 'Кат', sum: 1500, items: [{ name: 'Товар', parts: [{ l: 'Город', n: 1, p: 1500, v: 1500 }] }] }] }
  ]);
  assert.equal(merged.rows[0].items[0].parts.length, 2, 'Разные тарифы при слиянии архивов должны оставаться отдельными строками');

  // 2. Fallback зоны z=2 по суффиксу _2 в p
  assert.equal(Adm.admDocZone({ p: { other_a_2: 1 } }), 2);
  assert.equal(Adm.admDocZone({ p: { other_a: 1 } }), 1);

  // 3. applyBatchRecalc не воскрешает удалённую накладную (если в БД docs[dk] уже отсутствует)
  env.onceData['cars/BB'] = { qty: { other_a: 1 }, docs: { d1: { doc: '1', it: [{ n: 'Комод', c: 'other_a', q: 1 }], p: { other_a: 1 } } } };
  env.txData['cars/BB'] = { qty: {}, docs: {} }; // на сервере накладная уже удалена!
  const updated = await Adm.applyBatchRecalc([{ carCode: 'BB', dk: 'd1', edits: [{ n: 'Комод', from: 'other_a', to: 'other_d' }] }]);
  assert.equal(updated, 0, 'Удалённая накладная не должна воскрешаться при пересчёте');
  assert.deepEqual(env.txData['cars/BB'].docs, {}, 'docs должен остаться пустым');

  // 4. cancelAdmDoc округляет дробный остаток (убирает 2.77e-17) в единой транзакции на cars/BB
  Adm.S.CARS.BB = {
    qty: { other_a: 0.3 },
    docs: { dFrac: { doc: '2', by: 'Иван', qty: 0.3, sum: 100, p: { other_a: 0.3 } } },
    hist: {}
  };
  env.onceData['cars/BB'] = { qty: { other_a: 0.1 + 0.2 }, docs: Adm.S.CARS.BB.docs };
  env.txData['cars/BB'] = { qty: { other_a: 0.1 + 0.2 }, docs: Adm.S.CARS.BB.docs };
  const cancelP = Adm.cancelAdmDoc('BB', 'dFrac', null);
  Adm.closeDialog(true);
  await cancelP;
  assert.equal(env.txData['cars/BB'].qty, null, 'После вычитания 0.3 из 0.1+0.2 не должно оставаться 2.77e-17');

  // 5. Обновление config/tariffs сбрасывает черновик даже когда открыта вкладка online
  Adm.S.TAB = 'tariffs';
  Adm.drawTariffs();
  assert.equal(Adm.hasUnsavedTariffs(), false);
  Adm.S.TAB = 'online';
  env.emit('config/tariffs', 'value', { other_a: { p1: 5555 } });
  assert.equal(Adm.S.TARIFFS.other_a.p1, 5555);
  Adm.S.TAB = 'tariffs';
  Adm.drawTariffs();
  assert.ok(env.els.view.innerHTML.includes('id="tarList"'));
});

test('B-43: admin-att.js фиксирует ym в attToggle, блокирует при ATT_LOADING/in-flight, добавляет todayDay в structKey и чистит months при удалении рабочего', async () => {
  const env = createMockEnv();
  const Adm = env.sandbox.window.Adm;
  await env.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });

  // 1. Блокировка при ATT_LOADING = true
  Adm.S.ATT_YM = '2026-12';
  Adm.S.ATT_LOADING = true;
  await Adm.attToggle('u_u1', 5);
  assert.equal(env.setCalls.length, 0, 'При S.ATT_LOADING клик по табелю должен игнорироваться');
  Adm.S.ATT_LOADING = false;

  // 2. Захват ym до await и защита от двойного клика in-flight
  let rejectSet;
  const origRef = Adm.db.ref;
  let setCnt = 0;
  Adm.db.ref = p => {
    const q = origRef(p);
    if (p.startsWith('attendance/months/')) {
      q.set = () => {
        setCnt++;
        return new Promise((_, rej) => { rejectSet = rej; });
      };
    }
    return q;
  };
  const p1 = Adm.attToggle('u_u1', 10);
  const p2 = Adm.attToggle('u_u1', 10); // повторный клик пока первый в полёте
  assert.equal(setCnt, 1, 'Повторный клик по той же ячейке in-flight должен игнорироваться');
  Adm.S.ATT_YM = '2026-11'; // пользователь переключил месяц до ответа сервера!
  rejectSet(new Error('offline'));
  await Promise.all([p1, p2]);
  assert.equal(Adm.S.ATT.months['2026-12'].u_u1[10], undefined, 'Откат должен пройти в старый месяц 2026-12');
  assert.equal(Adm.S.ATT.months['2026-11'], undefined, 'Новый месяц 2026-11 не должен пострадать при откате');
  Adm.db.ref = origRef;

  // 3. structKey включает todayDay
  Adm.S.ATT_YM = Adm.attCurYm();
  Adm.drawAtt();
  const todayStr = '|' + new Date().getDate() + '|';
  assert.ok(env.els.view.innerHTML.includes(Adm.S.ATT_YM + todayStr), 'data-sk должен включать todayDay');

  // 4. attDeleteWorker удаляет и workers/$wid, и все months/*/$wid
  env.onceData['attendance/months'] = {
    '2026-11': { w9: { '3': true }, wKeep: { '1': true } },
    '2026-12': { w9: { '5': true } }
  };
  await Adm.attDeleteWorker('w9');
  const upd = env.updateCalls.find(u => u.path === 'attendance');
  assert.ok(upd && upd.val['workers/w9'] === null && upd.val['months/2026-11/w9'] === null && upd.val['months/2026-12/w9'] === null, 'attDeleteWorker должен чистить workers и все months/*/$wid');
});

test('B-44: раздельные ADM_DM_NOTIF_* и tag с каналом, S.DM_TAB до syncDmSubs, очередь push-навигации при panel.hidden и таймауты drawDiag', async () => {
  const sharedLs = {};
  const envMain = createMockEnv(sharedLs);
  const Adm = envMain.sandbox.window.Adm;
  await envMain.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });

  // 1. Раздельные ключи уведомлений по каналу и роли
  assert.equal(Adm.getDmNotifStorageKey('adm'), 'ADM_DM_NOTIF_ADM');
  assert.equal(Adm.getDmNotifStorageKey('dlv'), 'ADM_DM_NOTIF_DLV');
  Adm.S.MY_ROLE = 'subadmin';
  assert.equal(Adm.getDmNotifStorageKey('dlv'), 'SUBADM_DM_NOTIF_DLV');
  Adm.S.MY_ROLE = 'admin';

  // Уведомления по разным каналам используют разные tag и разные ключи localStorage
  const posted = [];
  envMain.sandbox.window.Notification = { permission: 'granted' };
  envMain.sandbox.window.navigator.serviceWorker = { controller: { postMessage: m => posted.push(m) } };
  Adm.onDmChannelSnap('u1', 'adm', { a0: { txt: 'old', t: 1000, adm: false } });
  Adm.onDmChannelSnap('u1', 'dlv', { d0: { txt: 'old', t: 1000, adm: false } });
  Adm.onDmChannelSnap('u1', 'adm', { a0: { txt: 'old', t: 1000, adm: false }, a1: { txt: 'new adm', t: 2000, adm: false } });
  Adm.onDmChannelSnap('u1', 'dlv', { d0: { txt: 'old', t: 1000, adm: false }, d1: { txt: 'new dlv', t: 1500, adm: false } });
  assert.equal(posted.length, 2, 'Уведомления разных каналов не должны глушить друг друга');
  assert.equal(posted[0].tag, 'eurobaza-dm-u1-adm');
  assert.equal(posted[0].ch, 'adm');
  assert.equal(posted[1].tag, 'eurobaza-dm-u1-dlv');
  assert.equal(posted[1].ch, 'dlv');
  assert.ok(sharedLs.ADM_DM_NOTIF_ADM && sharedLs.ADM_DM_NOTIF_DLV && !sharedLs.ADM_DM_NOTIF);

  // 2. Буферизация push-навигации при panel.hidden === true + передача канала ch
  envMain.els.panel.hidden = true;
  Adm.handlePushNav({ type: 'OPEN_OCR' });
  assert.deepEqual(JSON.parse(JSON.stringify(Adm.S._pendingPushNav)), { type: 'OPEN_OCR', uid: '', ch: '' });
  envMain.els.panel.hidden = false;
  Adm.flushPendingPushNav();
  assert.equal(Adm.S.TAB, 'ocr');
  assert.equal(Adm.S._pendingPushNav, null);

  // 3. drawDiag передаёт AbortSignal во все fetch
  const signals = [];
  envMain.els.dgBody = envMain.sandbox.document.createElement('div');
  envMain.els.dgSummary = envMain.sandbox.document.createElement('div');
  envMain.sandbox.firebase.app = () => ({ options: { apiKey: 'AIzaTestKey123', databaseURL: 'https://test.firebasedatabase.app' } });
  envMain.sandbox.fetch = (url, opts) => {
    signals.push(Boolean(opts && opts.signal));
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, code: 'Ok', v: '1' }) });
  };
  await Adm.drawDiag();
  assert.ok(signals.length >= 8 && signals.every(Boolean), 'Каждый fetch в drawDiag должен иметь AbortSignal с таймаутом');

  // 4. renderSubLog не использует 864e5
  const commsSrc = fs.readFileSync(path.join(ROOT, 'admin-comms.js'), 'utf8');
  assert.ok(!commsSrc.includes('864e5'), 'renderSubLog должен использовать календарный сдвиг вместо 864e5');
});

test('B-45: admin-map.js использует getLang(), сохраняет ADM_SUBMAP_HIST, не рисует висящую · и чистит _subSugT', () => {
  const mapSrc = fs.readFileSync(path.join(ROOT, 'admin-map.js'), 'utf8');
  assert.ok(!mapSrc.includes('window.LANG'), 'admin-map.js не должен обращаться к несуществующему window.LANG');
  assert.ok(mapSrc.includes('typeof window.getLang==="function"'), 'admin-map.js должен читать язык через window.getLang()');
  assert.ok(mapSrc.includes("it.km&&it.tm?' · ':''"), 'В истории карты не должно быть висящей точки при пустом tm');
  assert.ok(mapSrc.includes('clearTimeout(S._subSugT)'), 'Таймер подсказок _subSugT должен отменяться в destroyMap и точках сброса');
  assert.ok(mapSrc.includes('if(!g("admMap")||(!S._map&&!S._lfProm))'), 'drawMap должен восстанавливаться после сбоя MapLibre');
});

test('B-46: admin-core.js изолирует Firebase App под именем "admin", не затрагивая [DEFAULT] сессию', () => {
  const coreSrc = fs.readFileSync(path.join(ROOT, 'admin-core.js'), 'utf8');
  assert.ok(coreSrc.includes("firebase.initializeApp(CFG,'admin')"), 'admin-core.js должен инициализировать Firebase с именем "admin"');
  const commsSrc = fs.readFileSync(path.join(ROOT, 'admin-comms.js'), 'utf8');
  assert.ok(!commsSrc.includes('firebase.auth().currentUser'), 'admin-comms.js должен читать currentUser из Adm.auth, а не [DEFAULT]');
});

test('B-47: applyBatchRecalc не отменяет транзакцию, если в локальном кэше cars/{code} отсутствуют docs', async () => {
  const env = createMockEnv();
  const Adm = env.sandbox.window.Adm;
  await env.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });

  env.onceData['cars/RR'] = {
    qty: { other_a: 2 },
    docs: {
      d1: {
        doc: '0000-13874',
        it: [{ n: 'Աքսեսուար դռան', c: 'other_a', q: 2 }],
        p: { other_a: 2 }
      }
    }
  };
  // В реальном Firebase RTDB при подписке только на qty и t кэш cars/RR не содержит docs
  env.txData['cars/RR'] = { qty: { other_a: 2 }, t: 100 };

  const updated = await Adm.applyBatchRecalc([
    { carCode: 'RR', dk: 'd1', edits: [{ n: 'Աքսեսուար դռան', from: 'other_a', to: 'other_d' }] }
  ]);
  assert.equal(updated, 1, 'Транзакция должна опираться на preCar, если в кэше transaction нет docs');
  assert.equal(env.txData['cars/RR'].docs.d1.it[0].c, 'other_d', 'Категория товара должна обновиться в накладной');
});

test('admin-comms.js: загрузка clientErrors в drawDiag использует runTok (не зависает на «Загрузка...»)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'admin-comms.js'), 'utf8');
  const idx = src.indexOf("ref('clientErrors').once('value')");
  assert.ok(idx > 0, 'Должна быть загрузка clientErrors в drawDiag');
  const block = src.slice(idx, idx + 360);
  assert.ok(block.includes('runTok === _dgRunTok'), 'Должен проверяться runTok === _dgRunTok, а не устаревший myTok');
  assert.equal(block.includes('myTok === _dgRunTok'), false, 'Устаревший myTok вызывает вечную «Загрузка...»');
});

test('admin-comms.js: groupClientErrors группирует ошибки, считает всплеск и находит старые (>7 дн.)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'admin-comms.js'), 'utf8');
  const sandbox = {
    console,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    Map,
    Set,
    setInterval() { return 0; },
    setTimeout() { return 0; },
    clearTimeout() {},
    document: { hidden: true, addEventListener() {}, getElementById() { return null; } },
    window: { Adm: {}, addEventListener() {} }
  };
  sandbox.window.window = sandbox.window;
  vm.runInNewContext(src, sandbox, { filename: 'admin-comms.js' });
  const groupFn = sandbox.window.Adm.groupClientErrors;
  assert.equal(typeof groupFn, 'function');

  // Пустые / null данные
  const empty = groupFn(null, 1000000);
  assert.equal(empty.total, 0);
  assert.equal(empty.spike, false);
  assert.equal(empty.oldCount, 0);
  assert.equal(empty.groups.length, 0);

  const now = 1700000000000;
  const day = 86400000;
  const data = {
    u1: {
      e1: { type: 'JS', msg: 'Boom', src: 'app.js:10', ver: '20261220130800', name: 'Иван', car: '12', t: now - 10 * 60000 },
      e2: { type: 'JS', msg: 'Boom', src: 'app.js:10', ver: '20261220125930', name: 'Иван', car: '12', t: now - 20 * 60000 },
      e3: { type: 'JS', msg: 'OldErr', src: 'map.js:5', name: 'Иван', t: now - 8 * day },
      broken: { type: 'JS', t: now - 1000 } // без msg
    },
    u2: {
      e4: { type: 'JS', msg: 'Boom', src: 'app.js:10', ver: '20261220130800', name: 'Пётр', car: '07', t: now - 5 * 60000 },
      e5: { type: 'API', msg: 'Timeout', src: 'online.js:2', name: 'Пётр', t: now - 15 * 60000 },
      e6: { type: 'API', msg: 'Timeout', src: 'online.js:2', name: 'Пётр', t: now - 25 * 60000 }
    }
  };
  const res = groupFn(data, now);
  assert.equal(res.total, 6);
  assert.equal(res.recent1h, 5);
  assert.equal(res.spike, true);
  assert.equal(res.oldCount, 1);
  assert.deepEqual(Array.from(res.oldPaths), ['clientErrors/u1/e3']);
  assert.equal(res.groups.length, 3);
  assert.equal(res.groups[0].msg, 'Boom');
  assert.equal(res.groups[0].count, 3);
  assert.equal(res.groups[0].userCount, 2);
  assert.deepEqual(Array.from(res.groups[0].vers).sort(), ['125930', '130800']);
  assert.equal(res.groups[0].paths.length, 3);
});

test('admin-comms.js + admin-main.js: openPushMgrModal синхронизирует список, не перерисовывает фон и без лишних тостов', () => {
  const comms = fs.readFileSync(path.join(ROOT, 'admin-comms.js'), 'utf8');
  const main = fs.readFileSync(path.join(ROOT, 'admin-main.js'), 'utf8');
  assert.ok(comms.includes('const effOff=!effEnabled||cfg.off[d.id]===true;') && comms.includes('!cfg.enabled||'), 'при выкл глобального Push все водители должны отображаться как Выкл');
  assert.ok(comms.includes('id="pmGlob"') && comms.includes('id="pmList"'), 'openPushMgrModal должен обновлять только #pmGlob и #pmList');
  assert.equal(comms.includes("toast(next?'Фоновые Push"), false, 'не должно быть тоста при переключении глобального Push');
  assert.equal(comms.includes("toast(nextOff?'Push для водителя"), false, 'не должно быть тоста при переключении Push водителя');
  assert.ok(main.includes("if(!g('pushMgrOv'))scheduleDraw(120);"), 'listen(labels) не должен перерисовывать фон при открытом pushMgrOv');
});

test('admin (B-10): GPS изолирован в S.GEO только для главного админа', () => {
  const core = fs.readFileSync(path.join(ROOT, 'admin-core.js'), 'utf8');
  const main = fs.readFileSync(path.join(ROOT, 'admin-main.js'), 'utf8');
  const map = fs.readFileSync(path.join(ROOT, 'admin-map.js'), 'utf8');
  assert.ok(core.includes('GEO: {}'), 'admin-core.js должен инициализировать S.GEO');
  assert.match(main, /if\(!isSubAdm\(\)\)\{[\s\S]{0,260}listenMap\('geo',/, 'admin-main.js должен подписываться на geo только для главного админа');
  assert.ok(main.includes("await db.ref('geo/'+id).remove().catch(()=>{});"), 'при удалении устройства должен удаляться geo/$uid');
  assert.ok(map.includes('const devGeo=d=>') && map.includes('S.GEO&&S.GEO[d.id]'), 'admin-map.js должен читать координаты из S.GEO через devGeo');
  assert.match(main, /const onGeoPatch=[\s\S]{0,160}if\(S\.TAB==='map'\)scheduleDraw\(120\);/, 'onGeoPatch должен перерисовывать карту с задержкой 120мс');
  assert.ok(map.includes('gpsAge=g0.gt?" · GPS "+ago(g0.gt):""'), 'admin-map.js должен показывать возраст последнего GPS для онлайн-водителя');

  const rulesPath = path.join(ROOT, 'EuroBaza для ИИ', 'Правила FireBase.md');
  if (fs.existsSync(rulesPath)) {
    const rules = fs.readFileSync(rulesPath, 'utf8');
    assert.ok(rules.includes('"geo": {'), 'в Правила FireBase.md должен быть узел geo');
    assert.ok(rules.includes('"lat": { ".validate": "!newData.exists()" }'), 'в users/$uid должна быть запрещена запись lat');
  }
});

test('admin: экспорт итогов месяца экипажа передаёт накладные и строит 3 листа', () => {
  const core = fs.readFileSync(path.join(ROOT, 'admin-core.js'), 'utf8');
  const bon = fs.readFileSync(path.join(ROOT, 'admin-bonuses.js'), 'utf8');
  const main = fs.readFileSync(path.join(ROOT, 'admin-main.js'), 'utf8');
  assert.ok(core.includes('function exportCarDetailCsv(code,title,rows,totQty,totSum,docsObj)'), 'exportCarDetailCsv должен принимать docsObj');
  assert.ok(core.includes('window.TableViewer.buildDocsSheets'), 'exportCarDetailCsv должен вызывать buildDocsSheets');
  assert.ok(core.includes("tvOpts.sheets=[{name:'Итоги'"), 'exportCarDetailCsv должен передавать sheets в TableViewer.open');
  assert.ok(bon.includes('exportCarDetailCsv(code,title,rowsNow,totQNow,totSNow,dObjNow)'), 'admin-bonuses.js должен передавать dObjNow');
  assert.ok(main.includes("exportCarDetailCsv(car,'Текущий_месяц',c.rows,c.qty,c.sum,dObj)"), 'admin-main.js должен передавать dObj');
});

test('cancelAdmDoc работает при пустом локальном кэше transaction (car === null на первом проходе)', async () => {
  const env = createMockEnv();
  const Adm = env.sandbox.window.Adm;
  await env.triggerAuth({ isAnonymous: false, email: 'vazgenstepanyan2002@gmail.com', uid: 'adm1' });
  const docs = {
    '0000-13959': { doc: '0000-13959', by: 'Gor', qty: 1, sum: 50, p: { other_k: 1 } },
    '0000-13959__mxtaqnzq': { doc: '0000-13959', by: 'Gor', qty: 2, sum: 100, p: { other_k: 2 }, rep: 2 }
  };
  Adm.S.CARS.RR = { qty: { other_k: 3 }, docs, hist: {} };
  env.onceData['cars/RR'] = { qty: { other_k: 3 }, docs };
  env.txData['cars/RR'] = null;
  const p = Adm.cancelAdmDoc('RR', '0000-13959', null);
  Adm.closeDialog(true);
  await p;
  assert.ok(env.txData['cars/RR'], 'транзакция должна примениться через preCar');
  assert.equal(env.txData['cars/RR'].docs['0000-13959'], undefined, 'удалённая накладная должна исчезнуть');
  assert.ok(env.txData['cars/RR'].docs['0000-13959__mxtaqnzq'], 'вторая накладная с тем же номером должна остаться');
  assert.equal(env.txData['cars/RR'].docs['0000-13959__mxtaqnzq'].rep, undefined, 'у оставшейся единственной копии должен очиститься rep');
  assert.equal(env.txData['cars/RR'].qty.other_k, 2, 'итоговый qty должен уменьшиться с 3 до 2');
});

test('openAdmSumModal сохраняет раскрытые дни/категории и пропускает перерисовку при неизменном HTML', () => {
  const bon = fs.readFileSync(path.join(ROOT, 'admin-bonuses.js'), 'utf8');
  const drv = fs.readFileSync(path.join(ROOT, 'bonus.js'), 'utf8');
  assert.ok(bon.includes('const openDocDays=new Set(),openAddrDays=new Set(),openSumCats=new Set();'), 'должны храниться открытые дни и категории');
  assert.ok(bon.includes('data-doc-day="'), 'дни накладных должны иметь data-doc-day');
  assert.ok(bon.includes('data-addr-day="'), 'дни адресов должны иметь data-addr-day');
  assert.ok(bon.includes('if(nextHtml===lastHtml)return;'), '_refresh должен пропускать перерисовку при неизменном HTML');
  assert.ok(bon.includes('(docCounts[dnKey]||0)>1'), 'admin-bonuses.js должен проверять docCounts для Повтор');
  assert.ok(drv.includes('(docCounts[dnKey]||0)>1'), 'bonus.js должен проверять docCounts для Повтор');
});
