const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function loadZones() {
  const win = { console };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'zones.js'), 'utf8'), ctx, { filename: 'zones.js' });
  return ctx.window;
}

const Z = loadZones();
const ZS = Z.ZoneService;

test('zones.js: центр Кентрона определяется как kentron, а база EuroBaza — вне запретных зон', () => {
  assert.equal(ZS.inKentronPoly(40.1811, 44.5136), true);
  assert.equal(ZS.getZone(40.1811, 44.5136), 'kentron');
  assert.equal(ZS.inKentron(40.1811, 44.5136), true);

  assert.equal(ZS.inKentronPoly(ZS.BASE.lat, ZS.BASE.lon), false);
  assert.equal(ZS.inSaralanj(ZS.BASE.lat, ZS.BASE.lon), false);
  assert.equal(ZS.getZone(ZS.BASE.lat, ZS.BASE.lon), null);
  assert.equal(ZS.inKentron(ZS.BASE.lat, ZS.BASE.lon), false);
});

test('zones.js: коридор дороги Сараландж определяется отдельно от полигона Кентрон', () => {
  const pt = ZS.SARALANJ_LINE[10]; // точка прямо на линии Сараландж
  assert.equal(ZS.inKentronPoly(pt[0], pt[1]), false);
  assert.equal(ZS.inSaralanj(pt[0], pt[1]), true);
  assert.equal(ZS.getZone(pt[0], pt[1]), 'saralanj');
  assert.equal(ZS.inKentron(pt[0], pt[1]), true);
});

test('zones.js: некорректные координаты не вызывают падения', () => {
  assert.equal(ZS.inKentron(null, undefined), false);
  assert.equal(ZS.getZone('40.18', '44.51'), null);
  assert.equal(ZS.segmentIntersectsKentron(null, { lat: 40.18, lon: 44.51 }), false);
  assert.equal(ZS.segmentIntersectsKentron({ lat: NaN, lon: 44.5 }, { lat: 40.1, lon: 44.5 }), false);
  assert.equal(ZS.countRouteHits([]), 0);
});

test('zones.js: segmentIntersectsKentron и countRouteHits ловят пересечение запретных зон', () => {
  // Отрезок с юга на север сквозь Кентрон (концы снаружи, тело пересекает полигон)
  const south = { lat: 40.165, lon: 44.514 };
  const north = { lat: 40.200, lon: 44.514 };
  assert.equal(ZS.inKentron(south.lat, south.lon), false);
  assert.equal(ZS.inKentron(north.lat, north.lon), false);
  assert.equal(ZS.segmentIntersectsKentron(south, north), true);

  // Безопасный отрезок на юге возле базы
  const safeA = { lat: 40.1208, lon: 44.5142 };
  const safeB = { lat: 40.1300, lon: 44.5000 };
  assert.equal(ZS.segmentIntersectsKentron(safeA, safeB), false);

  // countRouteHits принимает [lon, lat]
  const crossingRoute = [
    [south.lon, south.lat],
    [north.lon, north.lat]
  ];
  assert.ok(ZS.countRouteHits(crossingRoute) >= 1, 'Линия через Кентрон должна давать >= 1 попадание');

  const safeRoute = [
    [safeA.lon, safeA.lat],
    [44.4900, 40.1250],
    [safeB.lon, safeB.lat]
  ];
  assert.equal(ZS.countRouteHits(safeRoute), 0, 'Объездной маршрут не должен задевать запретные зоны');
});

test('zones.js: countRouteHits ловит 2-точечный отрезок целиком внутри Кентрона через проверку середины (B-34)', () => {
  const p1 = [44.5120, 40.1800];
  const p2 = [44.5160, 40.1830];
  assert.equal(ZS.inKentronPoly(p1[1], p1[0]), true);
  assert.equal(ZS.inKentronPoly(p2[1], p2[0]), true);
  assert.ok(ZS.countRouteHits([p1, p2]) >= 1);
});

test('zones.js: fetchSafeRoute в офлайне не ждёт 3.5с _fbAuthReady и пробрасывает AbortError из объездов (B-34)', async () => {
  // 1) Офлайн: _fbAuthReady никогда не резолвится, но getFbIdToken должен сразу выйти
  const offWin = {
    console,
    navigator: { onLine: false },
    _fbAuthDone: false,
    _fbAuthReady: new Promise(() => {}),
    fetch: async () => { throw new Error('offline'); },
    AbortController: globalThis.AbortController,
    setTimeout,
    clearTimeout
  };
  offWin.window = offWin;
  const offCtx = vm.createContext(offWin);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'zones.js'), 'utf8'), offCtx, { filename: 'zones.js' });
  const t0 = Date.now();
  await assert.rejects(() => offCtx.window.ZoneService.fetchSafeRoute(
    { lat: 40.165, lon: 44.514 },
    { lat: 40.200, lon: 44.514 },
    true
  ));
  assert.ok(Date.now() - t0 < 500, 'Офлайн не должен ждать 3.5с таймаута _fbAuthReady');

  // 2) Отмена сигнала во время объездов не должна глотаться Promise.allSettled
  const ac = new AbortController();
  let callNum = 0;
  const abWin = {
    console,
    navigator: { onLine: true },
    _fbAuthDone: true,
    AbortController: globalThis.AbortController,
    setTimeout,
    clearTimeout,
    fetch: async (_url, cfg) => {
      callNum++;
      if (callNum === 1) {
        // Прямой маршрут через Кентрон (даёт hits > 0 → запуск bypasses)
        return {
          ok: true,
          json: async () => ({
            routes: [{ distance: 1000, geometry: { coordinates: [[44.514, 40.165], [44.514, 40.181], [44.514, 40.200]] } }]
          })
        };
      }
      // На запросе объезда отменяем сигнал
      ac.abort();
      const err = new Error('Aborted');
      err.name = 'AbortError';
      throw err;
    }
  };
  abWin.window = abWin;
  const abCtx = vm.createContext(abWin);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'zones.js'), 'utf8'), abCtx, { filename: 'zones.js' });
  await assert.rejects(
    () => abCtx.window.ZoneService.fetchSafeRoute(
      { lat: 40.165, lon: 44.514 },
      { lat: 40.200, lon: 44.514 },
      true,
      ac.signal
    ),
    err => err && err.name === 'AbortError'
  );
});
