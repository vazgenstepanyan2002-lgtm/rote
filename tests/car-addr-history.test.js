const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function loadAdminBonusesCtx() {
  const code = fs.readFileSync(path.join(__dirname, '..', 'admin-bonuses.js'), 'utf8');
  const Adm = {
    auth: {},
    db: {},
    S: { CARS: {}, USERS: {}, OPEN: {}, SEL: 'all', CARS_LIST: [] },
    CUR: '֏',
    g: () => null,
    esc: s => String(s || ''),
    fm: n => String(n || 0),
    money: n => String(n || 0),
    ago: () => '',
    monthName: m => m,
    admMK: () => '2026-12',
    isSubAdm: () => false,
    toast: () => {},
    ask: async () => false,
    draw: () => {},
    dispName: d => d.u.uname || d.id,
    parseDev: (id, u) => ({ id, u }),
    EB_CAT: { CAR_CATALOG: [] }
  };
  const ctx = {
    window: { Adm, EB_CAT: { CAR_CATALOG: [] } },
    EB_CAT: { CAR_CATALOG: [] },
    document: { getElementById: () => null, createElement: () => ({}) },
    localStorage: { getItem: () => null, setItem: () => {} },
    Date, Math, Object, Array, String, Number, JSON, Set, RegExp, console
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx.window.Adm;
}

test('collectCarAddrHist merges car history and legacy driver history without duplicates', () => {
  const Adm = loadAdminBonusesCtx();
  const cars = {
    '01': {
      addrHistory: {
        '2026-12-19': {
          c_4018_4451: { name: 'ул. Абовяна 10', lat: 40.18, lon: 44.51, ts: 2000, by: 'Армен', uid: 'u1' }
        }
      }
    }
  };
  const users = {
    u1: {
      car: '01',
      uname: 'Армен',
      addrHistory: {
        '2026-12-19': {
          c_4018_4451: { name: 'ул. Абовяна 10', lat: 40.18, lon: 44.51, ts: 1500 },
          c_4019_4452: { name: 'пр. Маштоца 5', lat: 40.19, lon: 44.52, ts: 1800 }
        }
      }
    },
    u2: {
      car: '02',
      uname: 'Тигран',
      addrHistory: {
        '2026-12-19': {
          c_4020_4453: { name: 'Чужой адрес', lat: 40.20, lon: 44.53, ts: 1900 }
        }
      }
    }
  };

  const res = Adm.collectCarAddrHist('01', cars, users);
  assert.deepEqual(Object.keys(res), ['2026-12-19']);
  assert.equal(res['2026-12-19'].length, 2);
  assert.equal(res['2026-12-19'][0].name, 'ул. Абовяна 10');
  assert.equal(res['2026-12-19'][0].ts, 2000);
  assert.equal(res['2026-12-19'][0].by, 'Армен');
  assert.equal(res['2026-12-19'][1].name, 'пр. Маштоца 5');
  assert.equal(res['2026-12-19'][1].by, 'Армен');
});
