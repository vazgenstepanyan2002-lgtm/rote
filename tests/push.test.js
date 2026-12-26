const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function createPushEnv({ permission = 'default', existingSub = null, swActive = true, readyReg = null, userAgent = 'Mozilla/5.0 Android Chrome/120', platform = 'Linux armv8l', maxTouchPoints = 0, configUrlErr = false } = {}) {
  const lsData = {};
  const dbStore = {};
  const fetchCalls = [];
  let curSub = existingSub;
  let configOnCalls = 0;

  const makeSub = endpoint => ({
    endpoint,
    options: {},
    toJSON() {
      return { endpoint, keys: { p256dh: 'BTestKey123', auth: 'AuthSecret123' } };
    },
    unsubscribe() {
      curSub = null;
      return Promise.resolve(true);
    }
  });

  const reg = {
    active: swActive ? { state: 'activated' } : null,
    pushManager: {
      getSubscription: () => Promise.resolve(curSub),
      subscribe: () => {
        curSub = makeSub('https://fcm.googleapis.com/fcm/send/device-1');
        return Promise.resolve(curSub);
      }
    }
  };
  const resolvedReadyReg = readyReg || Object.assign({}, reg, { active: { state: 'activated' } });

  const db = {
    ref(p) {
      return {
        on(ev, cb, errCb) {
          if (p === 'config/pushUrl') {
            configOnCalls++;
            if (configUrlErr && configOnCalls === 1) {
              if (errCb) errCb(new Error('PERMISSION_DENIED'));
              return cb;
            }
            if (dbStore[p] !== undefined) cb({ val: () => dbStore[p] });
          }
          return cb;
        },
        set(v) {
          if (v === null) delete dbStore[p];
          else dbStore[p] = v;
          return Promise.resolve();
        },
        remove() {
          delete dbStore[p];
          return Promise.resolve();
        }
      };
    }
  };

  const auth = {
    currentUser: {
      uid: 'fbUid_1',
      getIdToken: () => Promise.resolve('mock_id_token_123')
    }
  };

  let curPerm = permission;
  const Notification = {
    get permission() { return curPerm; },
    requestPermission() {
      curPerm = 'granted';
      return Promise.resolve('granted');
    }
  };

  const win = {
    console,
    atob,
    Uint8Array,
    AbortController,
    setTimeout,
    clearTimeout,
    PushManager: function() {},
    Notification,
    navigator: {
      userAgent,
      platform,
      maxTouchPoints,
      serviceWorker: {
        getRegistration: () => Promise.resolve(reg),
        ready: Promise.resolve(resolvedReadyReg)
      }
    },
    localStorage: {
      getItem: k => (Object.prototype.hasOwnProperty.call(lsData, k) ? lsData[k] : null),
      setItem: (k, v) => { lsData[k] = String(v); },
      removeItem: k => { delete lsData[k]; }
    },
    fetch: (url, opts) => {
      fetchCalls.push({ url, opts });
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, sent: 1 }) });
    }
  };
  win.window = win;

  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'push.js'), 'utf8'), ctx, { filename: 'push.js' });
  return { EuroPush: ctx.window.EuroPush, db, auth, dbStore, lsData, fetchCalls, getConfigOnCalls: () => configOnCalls };
}

test('push.js: VAPID_PUBLIC_KEY валиден (65 байт P-256) и hashEndpoint детерминирован', () => {
  const { EuroPush } = createPushEnv();
  const raw = EuroPush.urlBase64ToUint8Array(EuroPush.VAPID_PUBLIC_KEY);
  assert.equal(raw.length, 65, 'Публичный ключ VAPID должен быть 65 байт');
  assert.equal(raw[0], 0x04, 'Несжатая точка P-256 должна начинаться с 0x04');

  const h1 = EuroPush.hashEndpoint('https://fcm.googleapis.com/fcm/send/abc');
  const h2 = EuroPush.hashEndpoint('https://fcm.googleapis.com/fcm/send/abc');
  const h3 = EuroPush.hashEndpoint('https://fcm.googleapis.com/fcm/send/xyz');
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
  assert.match(h1, /^sub_[0-9a-f]{16}$/);
});

test('push.js: полный цикл enable -> запись в pushSubs -> send -> disable очищает запись', async () => {
  const { EuroPush, db, auth, dbStore, lsData, fetchCalls } = createPushEnv();
  EuroPush.init({ role: 'driver', uid: 'u42', db, auth });

  // Пока workerUrl не задан — send тихо пропускается без fetch
  const skipped = await EuroPush.send({ type: 'chat', title: 'Тест', body: 'Привет' });
  assert.equal(skipped.skipped, true);
  assert.equal(fetchCalls.length, 0);

  // Включаем подписку
  const en = await EuroPush.enable();
  assert.equal(en.ok, true);
  assert.equal(await EuroPush.isSubscribed(), true);

  const subKey = 'pushSubs/fbUid_1/' + en.subId;
  assert.ok(dbStore[subKey], 'Подписка должна сохраниться в pushSubs/$fbUid/$subId');
  assert.equal(dbStore[subKey].role, 'driver');
  assert.equal(dbStore[subKey].uid, 'u42');

  // Задаём URL воркера (http:// отклоняется, https:// сохраняется без хвостового /)
  await assert.rejects(() => EuroPush.setWorkerUrl('http://insecure.example.com'));
  const cleanUrl = await EuroPush.setWorkerUrl('https://eurobaza-push.example.workers.dev/');
  assert.equal(cleanUrl, 'https://eurobaza-push.example.workers.dev');
  assert.equal(dbStore['config/pushUrl'], cleanUrl);

  // Отправка пуша включает Bearer idToken
  const sent = await EuroPush.send({ type: 'chat', title: 'Тест', body: 'Привет' });
  assert.equal(sent.ok, true);
  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].url, 'https://eurobaza-push.example.workers.dev/push');
  assert.equal(fetchCalls[0].opts.headers.Authorization, 'Bearer mock_id_token_123');

  // Отключение на устройстве админа ставит PUSH_OPT_OUT и удаляет только админскую запись, не трогая водительскую!
  EuroPush.init({ role: 'admin', uid: 'admin', db, auth });
  const enAdm = await EuroPush.enable();
  assert.equal(enAdm.ok, true);
  const admKey = 'pushSubs/fbUid_1/' + enAdm.subId;
  assert.notEqual(admKey, subKey, 'Ключи driver и admin на одном телефоне не должны перезаписывать друг друга');
  assert.ok(dbStore[subKey] && dbStore[admKey], 'Обе подписки (driver и admin) должны сосуществовать в pushSubs');

  await EuroPush.disable(true);
  assert.equal(dbStore[admKey], undefined, 'Отключение админа должно удалять только админскую подписку');
  assert.ok(dbStore[subKey], 'Водительская подписка на том же телефоне должна остаться нетронутой');
  assert.equal(lsData.PUSH_OPT_OUT_adm, '1');
  assert.equal(await EuroPush.isSubscribed(), false);

  // Для водителя сбрасывается только PUSH_OPT_OUT_drv, а отказ админа сохраняется
  lsData.PUSH_OPT_OUT_drv = '1';
  EuroPush.init({ role: 'driver', uid: 'u42', db, auth });
  assert.equal(lsData.PUSH_OPT_OUT_drv, undefined);
  assert.equal(lsData.PUSH_OPT_OUT_adm, '1');
});

test('push.js: B-18 неактивный SW, сброс _urlBound, гонка disable/sync, iPadOS и пробельный URL', async () => {
  // 1. iPadOS 13+ распознаётся как iOS Safari
  const ipad = createPushEnv({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
    platform: 'MacIntel',
    maxTouchPoints: 5
  });
  assert.equal(ipad.EuroPush.isIosSafariBrowser(), true);

  // 2. setWorkerUrl("   ") очищает URL вместо ошибки
  ipad.EuroPush.init({ role: 'admin', uid: 'admin', db: ipad.db, auth: ipad.auth });
  const cleared = await ipad.EuroPush.setWorkerUrl('   ');
  assert.equal(cleared, '');
  assert.equal(ipad.dbStore['config/pushUrl'], undefined);

  // 3. bindConfigUrl сбрасывает _urlBound при ошибке и переподписывается на следующем init
  const errEnv = createPushEnv({ configUrlErr: true });
  errEnv.dbStore['config/pushUrl'] = 'https://worker.example.com';
  errEnv.EuroPush.init({ role: 'admin', uid: 'admin', db: errEnv.db, auth: errEnv.auth });
  assert.equal(errEnv.getConfigOnCalls(), 1);
  assert.equal(errEnv.EuroPush.getWorkerUrl(), '');
  errEnv.EuroPush.init({ role: 'admin', uid: 'admin', db: errEnv.db, auth: errEnv.auth });
  assert.equal(errEnv.getConfigOnCalls(), 2);
  assert.equal(errEnv.EuroPush.getWorkerUrl(), 'https://worker.example.com');

  // 4. getRegistration ждёт ready если reg.active === null
  let usedReady = false;
  const readyReg = {
    active: { state: 'activated' },
    pushManager: {
      getSubscription: () => Promise.resolve(null),
      subscribe: () => {
        usedReady = true;
        return Promise.resolve({
          endpoint: 'https://fcm.googleapis.com/fcm/send/ready-1',
          options: {},
          toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/ready-1', keys: { p256dh: 'K1', auth: 'A1' } })
        });
      }
    }
  };
  const swEnv = createPushEnv({ permission: 'granted', swActive: false, readyReg });
  swEnv.EuroPush.init({ role: 'driver', uid: 'u9', db: swEnv.db, auth: swEnv.auth });
  const r = await swEnv.EuroPush.syncSubscription(true);
  assert.equal(r.ok, true);
  assert.equal(usedReady, true);

  // 5. disable(false) для водителя отражается в isSubscribed() и отменяет гонку syncSubscription
  await swEnv.EuroPush.disable(false);
  assert.equal(await swEnv.EuroPush.isSubscribed(), false);

  let resumeSubscribe, onSubscribeEntered;
  const subscribeEntered = new Promise(res => { onSubscribeEntered = res; });
  const slowReg = {
    active: { state: 'activated' },
    pushManager: {
      getSubscription: () => Promise.resolve(null),
      subscribe: () => {
        if (onSubscribeEntered) onSubscribeEntered();
        return new Promise(res => {
          resumeSubscribe = () => res({
            endpoint: 'https://fcm.googleapis.com/fcm/send/race-1',
            options: {},
            toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/race-1', keys: { p256dh: 'K2', auth: 'A2' } })
          });
        });
      }
    }
  };
  const raceEnv = createPushEnv({ permission: 'granted', swActive: false, readyReg: slowReg });
  raceEnv.EuroPush.init({ role: 'driver', uid: 'u7', db: raceEnv.db, auth: raceEnv.auth });
  const syncP = raceEnv.EuroPush.syncSubscription(true);
  await subscribeEntered;
  await raceEnv.EuroPush.disable(false);
  resumeSubscribe();
  const resRace = await syncP;
  assert.equal(resRace.ok, false);
  assert.equal(resRace.reason, 'stale');
  assert.equal(Object.keys(raceEnv.dbStore).filter(k => k.startsWith('pushSubs/')).length, 0);
});

test('Cloudflare_Push_Worker.js: app_update выбирает только водителей и доступен только админу/субадмину', () => {
  const workerPath = path.join(ROOT, 'EuroBaza для ИИ', 'Cloudflare_Push_Worker.js');
  if (!fs.existsSync(workerPath)) return;
  const src = fs.readFileSync(workerPath, 'utf8');
  assert.match(src, /type === 'app_update'[\s\S]{0,120}sender\.role !== 'admin' && sender\.role !== 'subadmin'/, 'app_update должен быть запрещён водителям');
  assert.match(src, /else if \(type === 'app_update'\)\s*\{\s*match = sub\.role === 'driver';\s*\}/, 'app_update должен отправляться только водителям');
  assert.ok(src.includes("'APP_UPDATE'"), 'defaultAction должен поддерживать APP_UPDATE');
});

test('admin-comms.js: openPushMgrModal синхронизирует общий тумблер при отключении всех водителей', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'admin-comms.js'), 'utf8');
  const startIdx = src.indexOf(' function getPushCfg(){');
  const endIdx = src.indexOf(' function openAdmMenu(){');
  assert.ok(startIdx > 0 && endIdx > startIdx, 'getPushCfg/openPushMgrModal не найдены в admin-comms.js');
  const snippet = src.slice(startIdx, endIdx);

  const list = [
    { id: 'u1', u: { car: 'AA1' } },
    { id: 'u2', u: { car: 'BB2' } }
  ];
  const S = { LABELS: { __push: { enabled: false } } };
  const pmGlob = { innerHTML: '' };
  const pmList = { innerHTML: '', scrollTop: 0 };
  const ov = {
    id: '',
    className: '',
    innerHTML: '',
    isConnected: true,
    classList: { add() {}, remove() {} },
    remove() {},
    querySelector(sel) {
      if (sel === '#pmGlob') return pmGlob;
      if (sel === '#pmList') return pmList;
      return null;
    }
  };
  const dbWrites = [];
  const db = {
    ref(p) {
      return {
        set(v) {
          dbWrites.push({ p, v: v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v });
          return Promise.resolve();
        },
        once() {
          return Promise.resolve({ val: () => ({}) });
        }
      };
    }
  };
  const ctx = vm.createContext({
    S,
    db,
    Set,
    Object,
    String,
    isSubAdm: () => false,
    g: () => null,
    devs: () => list,
    esc: s => String(s),
    dispName: d => d.id,
    toast: () => {},
    Adm: { scheduleDraw() {} },
    setTimeout,
    requestAnimationFrame: fn => fn(),
    document: {
      createElement: () => ov,
      body: { appendChild() {} }
    }
  });
  vm.runInContext(snippet + '\nopenPushMgrModal();', ctx, { filename: 'admin-comms.js' });

  const click = async target => {
    await ov.onclick({
      target: {
        closest(sel) {
          if (sel === '[data-pm-glob]' && target.glob) return {};
          if (sel === '[data-pm-uid]' && target.uid) return { dataset: { pmUid: target.uid } };
          return null;
        }
      }
    });
  };

  const snapPush = () => JSON.parse(JSON.stringify(S.LABELS.__push));
  // 1. При enabled:false клик по u1 включает только u1 (u2 в off)
  assert.match(pmGlob.innerHTML, />Выкл</);
  await click({ uid: 'u1' });
  assert.deepEqual(snapPush(), { enabled: true, off: { u2: true } });
  assert.match(pmGlob.innerHTML, />Вкл</);

  // 2. Повторный клик по последнему активному u1 автоматически выключает общий тумблер
  await click({ uid: 'u1' });
  assert.deepEqual(snapPush(), { enabled: false });
  assert.match(pmGlob.innerHTML, />Выкл</);
  assert.match(pmGlob.innerHTML, /Рассылка остановлена для всех/);

  // 3. Застрявшее состояние { enabled: true, off: { u1: true, u2: true } } показывается как Выкл, клик по общему включает всех
  S.LABELS.__push = { enabled: true, off: { u1: true, u2: true } };
  vm.runInContext('openPushMgrModal();', ctx, { filename: 'admin-comms.js' });
  assert.match(pmGlob.innerHTML, />Выкл</);
  await click({ glob: true });
  assert.deepEqual(snapPush(), { enabled: true });
  assert.match(pmGlob.innerHTML, />Вкл</);
});
