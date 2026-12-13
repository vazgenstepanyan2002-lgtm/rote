const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function loadGeo(opts = {}) {
  const store = Object.assign({}, opts.storage || {});
  const localStorage = {
    getItem: k => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: k => { delete store[k]; }
  };
  const win = {
    console,
    localStorage,
    navigator: opts.navigator || {}
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'geo.js'), 'utf8'), ctx, { filename: 'geo.js' });
  return { GeoService: ctx.window.GeoService, store };
}

test('geo.js: isSupported корректно определяет наличие navigator.geolocation', () => {
  assert.equal(loadGeo({ navigator: {} }).GeoService.isSupported(), false);
  assert.equal(loadGeo({ navigator: { geolocation: {} } }).GeoService.isSupported(), true);
});

test('geo.js: hasPermission использует Permissions API и синхронизирует GEO_OK', async () => {
  const granted = loadGeo({
    navigator: {
      geolocation: {},
      permissions: { query: async () => ({ state: 'granted' }) }
    }
  });
  assert.equal(await granted.GeoService.hasPermission(), true);
  assert.equal(granted.store.GEO_OK, '1');

  const denied = loadGeo({
    storage: { GEO_OK: '1' },
    navigator: {
      geolocation: {},
      permissions: { query: async () => ({ state: 'denied' }) }
    }
  });
  assert.equal(await denied.GeoService.hasPermission(), false);
  assert.equal(denied.store.GEO_OK, undefined);
});

test('geo.js: hasPermission падает обратно на localStorage при отсутствии Permissions API (iOS Safari)', async () => {
  const fallback = loadGeo({
    storage: { GEO_OK: '1' },
    navigator: { geolocation: {} }
  });
  assert.equal(await fallback.GeoService.hasPermission(), true);
});

test('geo.js: getPosition возвращает нормализованные координаты и скорость в км/ч', async () => {
  const { GeoService, store } = loadGeo({
    navigator: {
      geolocation: {
        getCurrentPosition(ok) {
          ok({
            coords: { latitude: 40.18, longitude: 44.51, accuracy: 12, speed: 10, heading: 90 },
            timestamp: 1700000000000
          });
        }
      }
    }
  });
  const pos = await GeoService.getPosition();
  assert.equal(pos.lat, 40.18);
  assert.equal(pos.lon, 44.51);
  assert.equal(pos.accuracy, 12);
  assert.equal(pos.speed, 36);
  assert.equal(pos.heading, 90);
  assert.equal(store.GEO_OK, '1');
});

test('geo.js: getPosition очищает GEO_OK при отказе пользователя (code=1)', async () => {
  const { GeoService, store } = loadGeo({
    storage: { GEO_OK: '1' },
    navigator: {
      geolocation: {
        getCurrentPosition(_ok, err) { err({ code: 1, message: 'denied' }); }
      }
    }
  });
  await assert.rejects(() => GeoService.getPosition(), { code: 1 });
  assert.equal(store.GEO_OK, undefined);
});

test('geo.js: distanceMeters считает расстояние между точками', () => {
  const { GeoService } = loadGeo();
  assert.equal(GeoService.distanceMeters(40.18, 44.51, 40.18, 44.51), 0);
  const d = GeoService.distanceMeters(40.18, 44.51, 40.181, 44.51);
  assert.ok(Math.abs(d - 111) < 1);
});

test('geo.js: getPosition возвращает null при отрицательной скорости на iOS Safari (-1) и 0 при speed=0 (B-36)', async () => {
  const neg = loadGeo({
    navigator: {
      geolocation: {
        getCurrentPosition(ok) {
          ok({ coords: { latitude: 40.18, longitude: 44.51, accuracy: 10, speed: -1, heading: -1 }, timestamp: 1 });
        }
      }
    }
  });
  const pNeg = await neg.GeoService.getPosition();
  assert.equal(pNeg.speed, null);

  const zero = loadGeo({
    navigator: {
      geolocation: {
        getCurrentPosition(ok) {
          ok({ coords: { latitude: 40.18, longitude: 44.51, accuracy: 10, speed: 0, heading: 0 }, timestamp: 2 });
        }
      }
    }
  });
  const pZero = await zero.GeoService.getPosition();
  assert.equal(pZero.speed, 0);
});
