const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function createPushEnv({ permission = 'default', existingSub = null } = {}) {
  const lsData = {};
  const dbStore = {};
  const fetchCalls = [];
  let curSub = existingSub;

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
    pushManager: {
      getSubscription: () => Promise.resolve(curSub),
      subscribe: () => {
        curSub = makeSub('https://fcm.googleapis.com/fcm/send/device-1');
        return Promise.resolve(curSub);
      }
    }
  };

  const db = {
    ref(p) {
      return {
        on(ev, cb) {
          if (p === 'config/pushUrl' && dbStore[p] !== undefined) cb({ val: () => dbStore[p] });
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
      userAgent: 'Mozilla/5.0 Android Chrome/120',
      serviceWorker: {
        getRegistration: () => Promise.resolve(reg),
        ready: Promise.resolve(reg)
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
  return { EuroPush: ctx.window.EuroPush, db, auth, dbStore, lsData, fetchCalls };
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
  assert.equal(lsData.PUSH_OPT_OUT, '1');
  assert.equal(await EuroPush.isSubscribed(), false);

  // Для водителя PUSH_OPT_OUT сбрасывается — водитель не может сам отключить автоподписку
  EuroPush.init({ role: 'driver', uid: 'u42', db, auth });
  assert.equal(lsData.PUSH_OPT_OUT, undefined);
});
