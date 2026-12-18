const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function makeFakeEl(tag) {
  const cls = new Set();
  const listeners = {};
  const attrs = {};
  return {
    tagName: String(tag || 'div').toUpperCase(),
    id: '',
    innerHTML: '',
    scrollTop: 0,
    hidden: false,
    isConnected: true,
    dataset: {},
    style: {},
    classList: {
      add: c => cls.add(c),
      remove: c => cls.delete(c),
      toggle: (c, f) => (f === undefined ? (cls.has(c) ? cls.delete(c) : cls.add(c)) : (f ? cls.add(c) : cls.delete(c))),
      contains: c => cls.has(c)
    },
    setAttribute: (k, v) => { attrs[k] = String(v); },
    getAttribute: k => attrs[k] || null,
    addEventListener: (ev, fn) => { listeners[ev] = fn; },
    remove: () => {},
    querySelector: sel => {
      if (sel === '#admSumB') return makeFakeEl('div');
      return null;
    },
    querySelectorAll: () => []
  };
}

function loadAdminBonusesCtx(opts) {
  const o = opts || {};
  const code = fs.readFileSync(path.join(__dirname, '..', 'admin-bonuses.js'), 'utf8');
  const dbOps = [];
  const rootEl = makeFakeEl('div');
  const created = [];
  const Adm = {
    auth: {},
    db: {
      ref: p => ({
        once: async () => ({ val: () => null }),
        update: async val => { dbOps.push({ op: 'update', path: p, val }); },
        remove: async () => { dbOps.push({ op: 'remove', path: p }); }
      })
    },
    S: o.S || { CARS: {}, USERS: {}, OPEN: {}, SEL: 'all', CARS_LIST: [] },
    CUR: '֏',
    g: () => null,
    esc: s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    fm: n => String(n || 0),
    money: n => String(n || 0),
    ago: () => '1м',
    monthName: m => m,
    admMK: () => '2026-12',
    isSubAdm: () => !!o.subAdmin,
    toast: () => {},
    ask: async () => false,
    draw: () => {},
    dispName: d => d.u.uname || d.id,
    parseDev: (id, u) => ({ id, u }),
    devs: () => Object.keys((o.S && o.S.USERS) || {}).map(k => ({ id: k, u: o.S.USERS[k] })),
    detail: () => '',
    getCarsList: () => Object.keys((o.S && o.S.CARS) || {}),
    EB_CAT: { CAR_CATALOG: [] }
  };
  const ctx = {
    window: { Adm, EB_CAT: { CAR_CATALOG: [] } },
    EB_CAT: { CAR_CATALOG: [] },
    document: {
      getElementById: () => null,
      createElement: () => {
        const el = makeFakeEl('div');
        el.querySelector = sel => (sel === '#admSumB' ? rootEl : makeFakeEl('button'));
        created.push(el);
        return el;
      },
      body: { appendChild: () => {} }
    },
    requestAnimationFrame: fn => fn(),
    localStorage: { getItem: () => null, setItem: () => {} },
    Date, Math, Object, Array, String, Number, JSON, Set, RegExp, Promise, console
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return { Adm: ctx.window.Adm, dbOps, rootEl, created };
}

test('collectCarAddrHist merges car history and legacy driver history without duplicates', () => {
  const { Adm } = loadAdminBonusesCtx();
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

test('migrateCarAddrHist moves legacy driver history to car node only for main admin', async () => {
  const S = {
    CARS: { '01': { qty: {}, docs: {}, hist: {}, addrHistory: {} } },
    USERS: {
      u1: {
        car: '01',
        uname: 'Армен',
        addrHistory: {
          '2026-12-19': {
            c_4019_4452: { name: 'пр. Маштоца 5', lat: 40.19, lon: 44.52, ts: 1800 }
          }
        }
      }
    },
    OPEN: {}, SEL: 'all', CARS_LIST: ['01']
  };
  const sub = loadAdminBonusesCtx({ S, subAdmin: true });
  assert.equal(await sub.Adm.migrateCarAddrHist('01'), 0);
  assert.equal(sub.dbOps.length, 0);

  const main = loadAdminBonusesCtx({ S, subAdmin: false });
  const moved = await main.Adm.migrateCarAddrHist('01');
  assert.equal(moved, 1);
  assert.equal(main.dbOps[0].op, 'update');
  assert.equal(main.dbOps[0].path, 'cars/01/addrHistory');
  assert.equal(main.dbOps[1].op, 'remove');
  assert.equal(main.dbOps[1].path, 'users/u1/addrHistory');
  assert.equal(S.USERS.u1.addrHistory, undefined);
});

test('openAdmSumModal keeps invoice and address accordions collapsed by default and hides delete for subadmin', () => {
  const makeState = () => ({
    CARS: {
      '01': {
        qty: {},
        docs: { d1: { t: 1000, sum: 500, qty: 1, by: 'Армен', num: '123' } },
        hist: {},
        addrHistory: {
          '2026-12-19': {
            c_4018_4451: { name: 'ул. Абовяна 10', lat: 40.18, lon: 44.51, ts: 2000, by: 'Армен' }
          }
        }
      }
    },
    USERS: { u1: { car: '01', uname: 'Армен' } },
    OPEN: {}, SEL: '01', CARS_LIST: ['01']
  });

  const mainCtx = loadAdminBonusesCtx({ S: makeState(), subAdmin: false });
  mainCtx.Adm.openAdmSumModal('01', 'cur', false);
  const mainHtml = mainCtx.created[0].innerHTML;
  assert.match(mainHtml, /data-docs-cat="1"/);
  assert.doesNotMatch(mainHtml, /class="sum-cat open" data-docs-cat="1"/);
  assert.match(mainHtml, /data-addr-cat="1"/);
  assert.doesNotMatch(mainHtml, /class="sum-cat open" data-addr-cat="1"/);
  assert.match(mainHtml, /data-ah-day-del="2026-12-19"/);
  assert.match(mainHtml, /data-ah-clr="1"/);

  mainCtx.created[0]._refresh();
  assert.doesNotMatch(mainCtx.rootEl.innerHTML, /class="sum-cat open" data-docs-cat="1"/);
  assert.doesNotMatch(mainCtx.rootEl.innerHTML, /class="sum-cat open" data-addr-cat="1"/);

  const subCtx = loadAdminBonusesCtx({ S: makeState(), subAdmin: true });
  subCtx.Adm.openAdmSumModal('01', 'cur', false);
  const subHtml = subCtx.created[0].innerHTML;
  assert.match(subHtml, /data-addr-cat="1"/);
  assert.doesNotMatch(subHtml, /data-ah-day-del=/);
  assert.doesNotMatch(subHtml, /data-ah-clr=/);
});
