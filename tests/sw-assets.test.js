const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function loadSw(opts = {}) {
  const listeners = {};
  const shown = [];
  let skipWaitingCalls = 0;
  const openedUrls = [];
  const cachePuts = [];
  const cacheStore = Object.assign({}, opts.cacheStore || {});
  const self = {
    location: { origin: 'https://eurobaza.web.app', href: 'https://eurobaza.web.app/sw.js' },
    addEventListener(ev, fn) { listeners[ev] = fn; },
    skipWaiting: () => { skipWaitingCalls++; return Promise.resolve(); },
    clients: {
      claim: () => Promise.resolve(),
      matchAll: () => Promise.resolve(opts.clients || []),
      openWindow: u => { openedUrls.push(u); return Promise.resolve(); }
    },
    registration: {
      showNotification(title, o) {
        shown.push({ title, opts: o });
        return Promise.resolve();
      }
    }
  };
  const matchKey = req => typeof req === 'string' ? req : (req && req.url ? req.url : '');
  const cachesApi = {
    open: () => Promise.resolve({
      put: (k, v) => { cachePuts.push(matchKey(k)); cacheStore[matchKey(k)] = v; return Promise.resolve(); },
      match: k => Promise.resolve(cacheStore[matchKey(k)])
    }),
    match: k => Promise.resolve(cacheStore[matchKey(k)]),
    keys: () => Promise.resolve([])
  };
  const MockResponse = function(body, init) {
    this.body = body;
    this.status = (init && init.status) || 200;
    this.statusText = (init && init.statusText) || '';
    this.headers = (init && init.headers) || {};
    this.clone = () => new MockResponse(body, init);
  };
  MockResponse.error = () => new MockResponse('', { status: 0 });
  const fetchFn = opts.fetch || (() => Promise.resolve(new MockResponse('ok', { status: 200 })));
  const ctx = vm.createContext({
    self,
    URL,
    Set,
    AbortController,
    setTimeout,
    clearTimeout,
    Response: MockResponse,
    Request: function(u) { this.url = u; },
    fetch: fetchFn,
    caches: cachesApi
  });
  const src = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  vm.runInContext(src, ctx, { filename: 'sw.js' });
  return { src, listeners, shown, openedUrls, cachePuts, getSkipWaitingCalls: () => skipWaitingCalls };
}

test('sw.js: все файлы из ASSETS существуют, а обязательные модули и admin.css включены в кэш', () => {
  const { src } = loadSw();
  const m = src.match(/const\s+ASSETS\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(m, 'ASSETS должен быть объявлен в sw.js');
  const assets = [...m[1].matchAll(/['"]([^'"]+)['"]/g)].map(x => x[1]);

  for (const a of assets) {
    if (a === './') continue;
    assert.ok(fs.existsSync(path.join(ROOT, a)), `Ресурс ${a} из sw.js отсутствует на диске`);
  }

  const required = [
    'index.html', 'admin.html', 'style.css', 'admin.css',
    'catalog.js', 'zones.js', 'i18n.js', 'push.js', 'auto-translations.json', 'changelog.json',
    'admin-core.js', 'admin-map.js', 'admin-bonuses.js', 'admin-ocr.js',
    'admin-att.js', 'admin-comms.js', 'admin-ai.js', 'admin-main.js', 'manifest.json'
  ];
  for (const req of required) {
    assert.ok(assets.includes(req), `Обязательный файл ${req} должен быть в sw.js ASSETS`);
  }
});

test('sw.js: обработчики push и message(NOTIFY) корректно формируют уведомления', async () => {
  const { listeners, shown } = loadSw();
  for (const ev of ['install', 'activate', 'fetch', 'message', 'push', 'notificationclick']) {
    assert.equal(typeof listeners[ev], 'function', `Обработчик ${ev} должен быть зарегистрирован в sw.js`);
  }

  // 1. Фоновый Web Push в формате FCM ({ notification, data })
  let waitP;
  listeners.push({
    data: { json: () => ({ notification: { title: 'Отдел доставки', body: 'Новый заказ' }, data: { url: 'admin.html', action: 'OPEN_DM', uid: 'u42' } }) },
    waitUntil(p) { waitP = p; }
  });
  await waitP;
  assert.equal(shown.length, 1);
  assert.equal(shown[0].title, 'Отдел доставки');
  assert.equal(shown[0].opts.body, 'Новый заказ');
  assert.equal(shown[0].opts.data.url, 'admin.html');
  assert.equal(shown[0].opts.data.uid, 'u42');

  // 2. Локальное сообщение NOTIFY из приложения
  listeners.message({
    data: { type: 'NOTIFY', title: 'Чат', body: 'Привет', url: './', action: 'OPEN_CHAT' },
    waitUntil(p) { waitP = p; }
  });
  await waitP;
  assert.equal(shown.length, 2);
  assert.equal(shown[1].title, 'Чат');
  assert.equal(shown[1].opts.data.url, './');
});

test('sw.js: B-19 без безусловного skipWaiting, отказ установки при падении критичного ресурса, офлайн 503 и notificationclick', async () => {
  // 1. Успешный install НЕ вызывает skipWaiting сам
  const okSw = loadSw();
  let instP;
  okSw.listeners.install({ waitUntil(p) { instP = p; } });
  await instP;
  assert.equal(okSw.getSkipWaitingCalls(), 0);
  // Только явное SKIP_WAITING вызывает skipWaiting
  okSw.listeners.message({ data: { type: 'SKIP_WAITING' } });
  assert.equal(okSw.getSkipWaitingCalls(), 1);

  // 2. Ошибка критичного файла index.html отменяет установку
  const failSw = loadSw({
    fetch: req => {
      const u = typeof req === 'string' ? req : req.url;
      if (u === 'index.html') return Promise.resolve({ status: 500 });
      return Promise.resolve({ status: 200 });
    }
  });
  let failP;
  failSw.listeners.install({ waitUntil(p) { failP = p; } });
  await assert.rejects(() => failP, /index\.html/);

  // 3. Офлайн-промах кэша возвращает Response(503), а не undefined; changelog.json нормализуется без ?t=
  const netFailSw = loadSw({
    fetch: () => Promise.reject(new Error('offline'))
  });
  let respP;
  netFailSw.listeners.fetch({
    request: { method: 'GET', url: 'https://eurobaza.web.app/some-missing.json', mode: 'cors' },
    respondWith(p) { respP = p; }
  });
  const res503 = await respP;
  assert.ok(res503 && res503.status === 503);

  const chSw = loadSw();
  let chP;
  chSw.listeners.fetch({
    request: { method: 'GET', url: 'https://eurobaza.web.app/changelog.json?t=12345', mode: 'cors' },
    respondWith(p) { chP = p; }
  });
  await chP;
  await Promise.resolve();
  assert.ok(chSw.cachePuts.includes('https://eurobaza.web.app/changelog.json'));

  // 4. notificationclick не шлёт postMessage в чужую страницу, а открывает окно с push_action/push_uid
  const posted = [];
  const driverClient = { url: 'https://eurobaza.web.app/', focus: () => Promise.resolve(), postMessage: m => posted.push(m) };
  const clickSw = loadSw({ clients: [driverClient] });
  let clickP;
  clickSw.listeners.notificationclick({
    notification: { close() {}, data: { url: 'admin.html', action: 'OPEN_DM', uid: 'u99' } },
    waitUntil(p) { clickP = p; }
  });
  await clickP;
  assert.equal(posted.length, 0, 'Нельзя отправлять админский push во вкладку водителя');
  assert.equal(clickSw.openedUrls.length, 1);
  assert.equal(clickSw.openedUrls[0], 'https://eurobaza.web.app/admin.html?push_action=OPEN_DM&push_uid=u99');
});

test('admin.html: B-21 не блокирует вход админа при отсутствии USER_NAME', () => {
  const html = fs.readFileSync(path.join(ROOT, 'admin.html'), 'utf8');
  assert.equal(html.includes("localStorage.getItem('USER_NAME')"), false);
});

test('sw.js: не показывает Web Push, если нужное приложение открыто на экране', async () => {
  const firePush = async (clients, url) => {
    const sw = loadSw({ clients });
    let p;
    sw.listeners.push({
      data: { json: () => ({ title: 'Обновление', body: 'Тест', url }) },
      waitUntil(pr) { p = pr; }
    });
    await p;
    return sw.shown.length;
  };
  assert.equal(await firePush([{ url: 'https://eurobaza.web.app/', visibilityState: 'visible' }], './'), 0, 'не должно показывать push, если открыто приложение водителя');
  assert.equal(await firePush([{ url: 'https://eurobaza.web.app/', visibilityState: 'hidden' }], './'), 1, 'должно показывать push, если приложение свёрнуто');
  assert.equal(await firePush([{ url: 'https://eurobaza.web.app/admin.html', visibilityState: 'visible' }], './'), 1, 'открытая админка не должна глушить push водителя');

  const swNoIco = loadSw({ clients: [] });
  let pNoIco;
  swNoIco.listeners.push({
    data: { json: () => ({ title: 'Обновление', body: 'Тест', url: './' }) },
    waitUntil(pr) { pNoIco = pr; }
  });
  await pNoIco;
  assert.equal(swNoIco.shown[0].opts.icon, 'icon-192.png', 'без явного icon должен подставляться icon-192.png вместо заглушки Chrome');
  assert.equal(swNoIco.shown[0].opts.badge, 'badge-72.png', 'в статус-баре должен использоваться монохромный badge-72.png');
  assert.ok(fs.existsSync(path.join(ROOT, 'badge-72.png')), 'файл badge-72.png должен существовать');

  const swIco = loadSw({ clients: [] });
  let pIco;
  swIco.listeners.push({
    data: { json: () => ({ title: 'Обновление', body: 'Тест', url: './', icon: 'custom.png' }) },
    waitUntil(pr) { pIco = pr; }
  });
  await pIco;
  assert.equal(swIco.shown[0].opts.icon, 'custom.png', 'явно переданный icon должен сохраняться');
});
