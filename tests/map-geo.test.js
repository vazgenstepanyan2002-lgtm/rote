const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function loadMapGeo() {
  const noop = () => {};
  const win = {
    console,
    Math,
    Number,
    setTimeout: () => 0,
    clearTimeout: noop,
    addEventListener: noop,
    navigator: { onLine: false },
    localStorage: { getItem: () => null, setItem: noop },
    document: {
      readyState: 'complete',
      getElementById: () => null,
      createElement: () => ({ id: '', textContent: '', innerHTML: '', className: '', style: {} }),
      head: { appendChild: noop },
      documentElement: { classList: { toggle: noop } },
      body: { classList: { toggle: noop } }
    }
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'map.js'), 'utf8'), ctx, { filename: 'map.js' });
  return ctx.window._mapGeo;
}

const M = loadMapGeo();

test('map.js: fmtDistM форматирует метры и километры', () => {
  assert.equal(M.fmtDistM(NaN), '0 м');
  assert.equal(M.fmtDistM(-5), '0 м');
  assert.equal(M.fmtDistM(34), '34 м');
  assert.equal(M.fmtDistM(146), '150 м');
  assert.equal(M.fmtDistM(1250), '1.3 км');
});

test('map.js: calcBearing вычисляет азимут по сторонам света', () => {
  const north = M.calcBearing(40.18, 44.51, 40.19, 44.51);
  assert.ok(north < 1 || north > 359);

  const east = M.calcBearing(40.18, 44.51, 40.18, 44.52);
  assert.ok(Math.abs(east - 90) < 1);

  const south = M.calcBearing(40.19, 44.51, 40.18, 44.51);
  assert.ok(Math.abs(south - 180) < 1);

  const west = M.calcBearing(40.18, 44.52, 40.18, 44.51);
  assert.ok(Math.abs(west - 270) < 1);
});

test('map.js: snapToRoute, distToRouteM, routeLenM и routeDistTo работают согласованно', () => {
  // Прямой маршрут с юга на север (~1111 м) и поворот на восток (~850 м)
  const coords = [
    [44.51, 40.18],
    [44.51, 40.19],
    [44.52, 40.19]
  ];
  const total = M.routeLenM(coords);
  assert.ok(total > 1900 && total < 2050);

  // Точка строго посередине первого сегмента
  const snapMid = M.snapToRoute(40.185, 44.51, coords);
  assert.equal(snapMid.idx, 0);
  assert.ok(snapMid.dist < 1);
  assert.ok(snapMid.bearing < 1 || snapMid.bearing > 359);

  const dStart = M.routeDistTo(40.185, 44.51, coords);
  assert.ok(Math.abs(dStart - 555) < 15);

  // Отклонение в сторону от маршрута на ~85 м
  const offDist = M.distToRouteM(40.185, 44.511, coords);
  assert.ok(Math.abs(offDist - 85) < 5);

  // При сходе с маршрута > 65 м routeDistTo возвращает прямое расстояние до старта
  const farDist = M.routeDistTo(40.185, 44.511, coords);
  assert.ok(farDist > 500 && farDist < 600);
});

test('map.js: turnInfo распознаёт основные манёвры OSRM', () => {
  assert.deepEqual({ ...M.turnInfo(null) }, { txt: 'Двигайтесь прямо', ic: 'up' });
  assert.deepEqual({ ...M.turnInfo({ maneuver: { type: 'arrive' } }) }, { txt: 'Вы прибыли к точке', ic: 'ok' });
  assert.deepEqual(
    { ...M.turnInfo({ name: 'Абовяна', maneuver: { type: 'turn', modifier: 'left' } }) },
    { txt: 'Поверните налево на Абовяна', ic: 'left' }
  );
  assert.deepEqual(
    { ...M.turnInfo({ name: 'Маштоца', maneuver: { type: 'roundabout', exit: 2 } }) },
    { txt: 'Круговое движение (съезд 2) на Маштоца', ic: 'round' }
  );
});
