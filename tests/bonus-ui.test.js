const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function loadBonusUi(opts = {}) {
  const noop = () => {};
  const win = {
    console,
    Math,
    Number,
    Date,
    setTimeout: () => 0,
    clearTimeout: noop,
    addEventListener: noop,
    getLang: () => opts.lang || 'ru',
    EB_CATALOG: { PRE: opts.pre || [] },
    StorageService: {
      getJSON: (_k, def) => (opts.bon !== undefined ? opts.bon : def),
      setJSON: noop
    },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    MutationObserver: class { observe() {} },
    document: {
      documentElement: { classList: { toggle: noop } },
      body: { classList: { toggle: noop }, appendChild: noop },
      getElementById: () => null,
      querySelector: () => null,
      createElement: () => ({ className: '', innerHTML: '', onclick: null }),
      addEventListener: noop
    }
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'bonus.js'), 'utf8'), ctx, { filename: 'bonus.js' });
  return ctx.window._bonusUi;
}

test('bonus.js: num парсит числа с запятой и пробелами, отбрасывая отрицательные', () => {
  const B = loadBonusUi();
  assert.equal(B.num('1 250,5'), 1250.5);
  assert.equal(B.num('-10'), 0);
  assert.equal(B.num('abc'), 0);
});

test('bonus.js: r3 округляет до 3 знаков', () => {
  const B = loadBonusUi();
  assert.equal(B.r3(1.23456), 1.235);
  assert.equal(B.r3(0.1 + 0.2), 0.3);
});

test('bonus.js: monthName форматирует YYYY-MM на ru, hy и en', () => {
  assert.equal(loadBonusUi({ lang: 'ru' }).monthName('2026-12'), 'Декабрь 2026 г.');
  assert.equal(loadBonusUi({ lang: 'hy' }).monthName('2026-12'), 'Դեկտեմբեր 2026');
  assert.equal(loadBonusUi({ lang: 'en' }).monthName('2026-12'), 'December 2026');
  assert.equal(loadBonusUi({ lang: 'ru' }).monthName('invalid'), 'invalid');
});

test('bonus.js: sumRows считает итоги по категориям с делением Город/Район и one=true', () => {
  const pre = [
    {
      pk: 'doors',
      name: 'Двери',
      subs: [
        { sk: 'entry', name: 'Входная', price: 1500, price2: 2000 },
        { sk: 'deliv', name: 'Доставка', price: 500, one: 1 }
      ]
    },
    {
      pk: 'empty',
      name: 'Пустая категория',
      subs: [{ sk: 'none', name: 'Ничего', price: 1000 }]
    }
  ];
  const bon = [
    {
      pk: 'doors',
      subs: [
        { sk: 'entry', qty: 2, qty2: 1 },
        { sk: 'deliv', qty: 3 }
      ]
    }
  ];
  const B = loadBonusUi({ pre, bon });
  const rows = B.sumRows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'Двери');
  assert.equal(rows[0].sum, 6500);
  assert.equal(rows[0].items.length, 2);
  assert.deepEqual({ ...rows[0].items[0].parts[0] }, { l: 'Город', n: 2, p: 1500, v: 3000 });
  assert.deepEqual({ ...rows[0].items[0].parts[1] }, { l: 'Район', n: 1, p: 2000, v: 2000 });
  assert.deepEqual({ ...rows[0].items[1].parts[0] }, { l: '', n: 3, p: 500, v: 1500 });
});
