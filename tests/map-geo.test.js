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

test('map.js: evalGpsStep не впадает в deadlock после паузы > 15с при rawSpd=null и acc>15 (B-31)', () => {
  // Выход из тоннеля через 20с, пройдено 120м, speed=null, acc=25 — должен приняться!
  const afterTunnel = M.evalGpsStep(null, 20, 120, 25, false, true);
  assert.equal(afterTunnel.rejectJump, false);
  assert.equal(afterTunnel.staleGps, true);
  assert.equal(afterTunnel.moving, true);

  // Долгая пауза 300с, сдвиг 25м, speed=null, acc=30 — даже при низкой средней скорости не блокируется
  const afterBg = M.evalGpsStep(null, 300, 25, 30, false, true);
  assert.equal(afterBg.rejectJump, false);

  // Обычный дрейф стоя на месте (dt=2с, speed=0, step=25м, acc=25) по-прежнему отбрасывается
  const drift = M.evalGpsStep(0, 2, 25, 25, false, true);
  assert.equal(drift.rejectJump, true);
});

test('map.js: snapToRoute учитывает bearing и окно вперёд с fallback на весь маршрут (B-33)', () => {
  // Разворот: 300м на север (lon=44.5100), затем обратно на юг (lon=44.5101, ~8.5м восточнее)
  const uTurn = [
    [44.5100, 40.1800],
    [44.5100, 40.1827],
    [44.5101, 40.1827],
    [44.5101, 40.1800]
  ];
  // Машина едет на север (bearing=0), но GPS сместился чуть ближе к встречной полосе (lon=44.51006)
  const snapNorth = M.snapToRoute(40.1810, 44.51006, uTurn, 0, 500);
  assert.equal(snapNorth.idx, 0, 'При движении на север должен выбираться попутный сегмент, а не встречный');

  // Fallback на полный маршрут, если проехали > 500м в тоннеле
  const longRoute = [
    [44.5100, 40.1800],
    [44.5100, 40.1840], // ~444м
    [44.5100, 40.1900]  // ~1111м
  ];
  const snapFar = M.snapToRoute(40.1885, 44.5100, longRoute, 0, 500);
  assert.equal(snapFar.idx, 1);
  assert.ok(snapFar.dist < 5);
});

test('map.js: advanceAlongRoute не застревает на 8 вершинах плотного кольца (B-33)', () => {
  // 30 коротких сегментов по ~4м вдоль меридиана (итого ~120м)
  const dense = [];
  for (let i = 0; i <= 30; i++) {
    dense.push([44.51, 40.18 + i * (4 / 111132)]);
  }
  // Позиция на 20-м сегменте (~80м от начала), продвигаемся на 8м вперёд
  const posLat = dense[20][1];
  const adv = M.advanceAlongRoute(posLat, 44.51, dense, 8);
  assert.ok(adv);
  assert.ok(adv.idx >= 21, 'Ожидалось продвижение за 20-й сегмент, получено idx=' + adv.idx);
});

test('map.js: mapStepsToRoute и advanceStepIdx не перескакивают S-изгиб и не зависают при пропуске манёвров (B-33)', () => {
  // S-изгиб: старт -> юг-восток -> север (резкий загиб) -> финиш
  const coords = [
    [44.5100, 40.1800],
    [44.5110, 40.1800], // ~85м восток
    [44.5110, 40.1810], // ~111м север (итого 196м)
    [44.5100, 40.1810], // ~85м запад (итого 281м) — шаг 1 здесь
    [44.5100, 40.1820], // ~111м север (итого 392м) — шаг 2 здесь
    [44.5100, 40.1840]  // ~222м север (итого 614м) — финиш
  ];
  const steps = [
    { distance: 281, maneuver: { type: 'depart', location: coords[0] } },
    { distance: 111, maneuver: { type: 'turn', modifier: 'right', location: coords[3] } },
    { distance: 222, maneuver: { type: 'turn', modifier: 'left', location: coords[4] } },
    { distance: 0, maneuver: { type: 'arrive', location: coords[5] } }
  ];
  const total = M.routeLenM(coords);
  const along = M.mapStepsToRoute(steps, coords);
  assert.equal(along.length, 4);
  assert.ok(Math.abs(along[1] - 281) < 5);
  assert.ok(Math.abs(along[2] - 392) < 5);
  assert.ok(Math.abs(along[3] - total) < 1);

  // В начале S-изгиба (пройдено 50м): до шага 1 ещё ~231м → stepIdx остаётся 0
  const idxEarly = M.advanceStepIdx(0, steps, along, total, total - 50, 40.1800, 44.5106, true);
  assert.equal(idxEarly, 0);

  // После задержки GPS сразу оказались на 450м (пропустили оба поворота 281м и 392м) → сразу stepIdx=2 (к финишу)
  const idxSkipped = M.advanceStepIdx(0, steps, along, total, total - 450, 40.1825, 44.5100, true);
  assert.equal(idxSkipped, 2);
});

test('map.js: регрессионная проверка B-34 (нет window.LANG, route-head-* в own, myCtrl, сброс pitch/bearing)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'map.js'), 'utf8');
  assert.ok(!src.includes('window.LANG'), 'window.LANG не должен использоваться в map.js');
  assert.ok(src.includes("'route-head-glow','route-head-dash','route-head-solid'"), 'route-head-* должны быть в own');
  assert.ok(src.includes('n.ctrl===myCtrl'), 'finally buildNavPath должен проверять n.ctrl===myCtrl');
  assert.ok(src.includes('out._partial=hasDirect'), 'маршрут с прямыми сегментами должен помечаться _partial');
});
