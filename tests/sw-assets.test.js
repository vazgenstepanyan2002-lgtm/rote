const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function loadSw() {
  const listeners = {};
  const shown = [];
  const self = {
    location: { origin: 'https://eurobaza.web.app' },
    addEventListener(ev, fn) { listeners[ev] = fn; },
    skipWaiting: () => Promise.resolve(),
    clients: {
      claim: () => Promise.resolve(),
      matchAll: () => Promise.resolve([]),
      openWindow: () => Promise.resolve()
    },
    registration: {
      showNotification(title, opts) {
        shown.push({ title, opts });
        return Promise.resolve();
      }
    }
  };
  const ctx = vm.createContext({ self, URL, Request: function(u) { this.url = u; }, fetch: () => Promise.resolve({ status: 200 }), caches: { open: () => Promise.resolve({}), keys: () => Promise.resolve([]) } });
  const src = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  vm.runInContext(src, ctx, { filename: 'sw.js' });
  return { src, listeners, shown };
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
    'catalog.js', 'zones.js', 'i18n.js', 'push.js', 'auto-translations.json',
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
