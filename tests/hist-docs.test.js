const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function loadBonusCtx(opts = {}) {
  const noop = () => {};
  const calls = { once: [], update: [], refPaths: [] };
  const refs = opts.refs || {};
  const elements = new Map();
  const makeEl = (id = '') => ({
    id,
    className: '',
    innerHTML: '',
    textContent: '',
    value: '',
    disabled: false,
    dataset: {},
    style: {},
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    onclick: null,
    oninput: null,
    addEventListener: noop,
    remove: noop,
    querySelector: () => null,
    querySelectorAll: () => []
  });

  const db = {
    ref: (p) => {
      calls.refPaths.push(p);
      const refObj = {
        limitToLast: () => refObj,
        on: (_ev, cb) => {
          if (refs[p] !== undefined) cb({ val: () => refs[p] });
          return cb;
        },
        off: noop,
        once: async () => {
          calls.once.push(p);
          return { val: () => (Object.prototype.hasOwnProperty.call(refs, p) ? refs[p] : null) };
        },
        update: async (patch) => {
          calls.update.push({ path: p, patch });
        },
        remove: async () => {
          calls.update.push({ path: p, removed: true });
        }
      };
      return refObj;
    }
  };

  const win = {
    console,
    Math,
    Number,
    Date,
    setTimeout: () => 0,
    clearTimeout: noop,
    addEventListener: noop,
    getLang: () => 'ru',
    checkUserPerm: () => true,
    askC: async () => true,
    toast: noop,
    _fbAuthDone: true,
    _fbAuthReady: Promise.resolve(),
    history: { pushState: noop, back: noop, state: null },
    firebase: {
      apps: [{}],
      auth: () => ({ currentUser: { uid: 'u1' } }),
      database: () => db
    },
    EB_CATALOG: { PRE: opts.pre || [{ pk: 'doors', name: 'Двери', subs: [{ sk: 'entry', name: 'Входная', price: 1500, price2: 2000, qty: 2, qty2: 0 }] }] },
    StorageService: {
      get: (k, def) => (k === 'USER_CAR' ? 'EB01' : def),
      getJSON: (_k, def) => (opts.bon !== undefined ? opts.bon : def),
      setJSON: noop
    },
    localStorage: { getItem: (k) => (k === 'USER_CAR' ? 'EB01' : null), setItem: noop, removeItem: noop },
    sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    MutationObserver: class { observe() {} },
    document: {
      documentElement: { classList: { toggle: noop } },
      body: { classList: { toggle: noop }, appendChild: (el) => { if (el && el.id) elements.set(el.id, el); } },
      getElementById: (id) => {
        if (id === 'bnSave' || id === 'bnSmList' || id === 'bnSmTot' || id === 'bnSmQty' || id === 'bnSm') {
          if (!elements.has(id)) elements.set(id, makeEl(id));
        }
        return elements.get(id) || null;
      },
      querySelector: () => null,
      createElement: (tag) => makeEl(tag),
      addEventListener: noop
    }
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'bonus.js'), 'utf8'), ctx, { filename: 'bonus.js' });
  const ui = ctx.window._bonusUi;
  ui.bindCarPool('EB01');
  if (opts.pre) {
    // nothing extra
  }
  ui.pickMonth = async () => '2026-12';
  // Подменяем pickMonth внутри saveMonth через уже существующий DOM modal
  const origAppend = win.document.body.appendChild;
  win.document.body.appendChild = (el) => {
    origAppend(el);
    if (el && el.id === 'mPick') {
      const noBtn = makeEl('pkNo');
      const okBtn = makeEl('pkOk');
      const mEl = makeEl('pkM'); mEl.value = '12';
      const yEl = makeEl('pkY'); yEl.value = '2026';
      elements.set('pkNo', noBtn);
      elements.set('pkOk', okBtn);
      elements.set('pkM', mEl);
      elements.set('pkY', yEl);
      setImmediate(() => { if (okBtn.onclick) okBtn.onclick(); });
    }
    if (el && el.id === 'bnDocsMdl') {
      elements.set('bdX', makeEl('bdX'));
      elements.set('bdList', makeEl('bdList'));
      elements.set('bdSearch', makeEl('bdSearch'));
    }
  };
  return { ui, calls, elements };
}

test('bonus.js: saveMonth сохраняет docs в histDocs/<id> и ставит docsCount', async () => {
  const docs = {
    d1: { doc: '101', t: 1700000001000, sum: 1500, qty: 1 },
    d2: { doc: '102', t: 1700000002000, sum: 1500, qty: 1 }
  };
  const { ui, calls } = loadBonusCtx({
    refs: {
      'cars/EB01/qty': { doors_entry: 2 },
      'cars/EB01/docs': docs
    }
  });
  await ui.saveMonth('2026-12');
  assert.ok(calls.once.includes('cars/EB01/docs'), 'должен прочитать текущие docs перед сохранением');
  assert.equal(calls.update.length, 1);
  const { path: upPath, patch } = calls.update[0];
  assert.equal(upPath, 'cars/EB01');
  assert.equal(patch.qty, null);
  assert.equal(patch.docs, null);
  const histKey = Object.keys(patch).find((k) => k.startsWith('hist/'));
  const docsKey = Object.keys(patch).find((k) => k.startsWith('histDocs/'));
  assert.ok(histKey, 'должна быть запись hist/<id>');
  assert.ok(docsKey, 'должна быть запись histDocs/<id>');
  assert.equal(histKey.slice(5), docsKey.slice(9), 'ключи hist и histDocs должны совпадать');
  assert.equal(patch[histKey].docsCount, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(patch[docsKey])), docs);
});

test('bonus.js: saveMonth при пустых docs не создаёт histDocs', async () => {
  const { ui, calls } = loadBonusCtx({
    refs: {
      'cars/EB01/qty': { doors_entry: 2 },
      'cars/EB01/docs': null
    }
  });
  await ui.saveMonth('2026-12');
  assert.equal(calls.update.length, 1);
  const { patch } = calls.update[0];
  const histKey = Object.keys(patch).find((k) => k.startsWith('hist/'));
  const docsKey = Object.keys(patch).find((k) => k.startsWith('histDocs/'));
  assert.ok(histKey);
  assert.equal(docsKey, undefined);
  assert.equal(patch[histKey].docsCount, undefined);
});

test('bonus.js: deleteMonth удаляет и hist/<k>, и histDocs/<k>', async () => {
  const { ui, calls } = loadBonusCtx({
    refs: {
      'cars/EB01/hist': { m1: { m: '2026-11', t: 100, sum: 1000, qty: 1, docsCount: 1, rows: [] } }
    }
  });
  await ui.deleteMonth('m1');
  assert.equal(calls.update.length, 1);
  assert.equal(calls.update[0].path, 'cars/EB01');
  assert.deepEqual(JSON.parse(JSON.stringify(calls.update[0].patch)), { 'hist/m1': null, 'histDocs/m1': null });
});

test('bonus.js: openDocsLog читает histDocs/<key> для архива и docs для события клика', async () => {
  const { ui, calls } = loadBonusCtx({
    refs: {
      'cars/EB01/histDocs/m1': { d1: { doc: '77', t: 1700000000000, sum: 500, qty: 1 } },
      'cars/EB01/docs': { d2: { doc: '88', t: 1700000000000, sum: 600, qty: 1 } }
    }
  });
  await ui.openDocsLog({ histKey: 'm1', title: 'Ноябрь 2026' });
  assert.ok(calls.once.includes('cars/EB01/histDocs/m1'));

  calls.once.length = 0;
  await ui.openDocsLog({ target: {} });
  assert.ok(calls.once.includes('cars/EB01/docs'));
});

test('admin-bonuses.js и admin-main.js: атомарная работа с histDocs', () => {
  const admBon = fs.readFileSync(path.join(ROOT, 'admin-bonuses.js'), 'utf8');
  const admMain = fs.readFileSync(path.join(ROOT, 'admin-main.js'), 'utf8');
  const bonusJs = fs.readFileSync(path.join(ROOT, 'bonus.js'), 'utf8');
  assert.match(admBon, /patch\["histDocs\/"\+id\]=freshDocs/);
  assert.match(admBon, /patch\["hist\/"\+hk\]=null;patch\["histDocs\/"\+hk\]=null/);
  assert.match(admBon, /out\.docsCount\+=\+r\.docsCount\|\|0/);
  assert.match(admMain, /\['hist\/'\+hk\]:null,\['histDocs\/'\+hk\]:null/);
  assert.match(admBon, /<div class=\\"tot-hero\\"><div class=\\"tot-hero-l\\"><div class=\\"tot-hero-lbl\\">/);
  assert.match(bonusJs, /<div class="sum-dash"><div class="sum-lbl">/);
  assert.match(bonusJs, /bnHistDocsBox/);
  assert.match(bonusJs, /CUR_VIEW\.k==='cur'&&CAR_CODE===targetCar/);
  assert.match(bonusJs, /firebase\.database\(\)\.ref\('cars\/'\+targetCar\+'\/docs'\)\.once\('value'\)/);
  assert.match(bonusJs, /#bnCats \.sum-cat/);
});
