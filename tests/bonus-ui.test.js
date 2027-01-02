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

function createRichBonusEnv(opts = {}) {
  const noop = () => {};
  const els = new Map();
  const listeners = {};
  const toasts = [];
  const pushStates = [];
  const fbUpdates = [];
  const fbPushes = [];
  const fbRemoves = [];
  let tableViewerArg = null;
  let fabBtn = null;

  const mkEl = (tag = 'div') => {
    const classes = new Set();
    const el = {
      tagName: tag.toUpperCase(),
      id: '',
      className: '',
      innerHTML: '',
      textContent: '',
      value: '',
      disabled: false,
      onclick: null,
      click() { if (typeof this.onclick === 'function') this.onclick(); },
      children: [],
      classList: {
        add: c => classes.add(c),
        remove: c => classes.delete(c),
        contains: c => classes.has(c),
        toggle: (c, v) => (v === undefined ? (classes.has(c) ? classes.delete(c) : classes.add(c)) : (v ? classes.add(c) : classes.delete(c)))
      },
      appendChild(child) {
        this.children.push(child);
        if (child && child.id) els.set(child.id, child);
        return child;
      },
      remove() {
        if (this.id && els.get(this.id) === this) els.delete(this.id);
      },
      querySelector(sel) {
        if (sel === '#pkNo') return els.get('pkNo') || null;
        return null;
      },
      querySelectorAll: () => [],
      addEventListener: noop
    };
    return el;
  };

  // Заранее создаём кнопки, которые ищет bonus.js
  ['bnMdl', 'bnList', 'bnTot', 'bnQty', 'bnSm', 'bnSmList', 'bnSmTot', 'bnSmQty', 'bnSave', 'bnRst', 'bnSmCsv', 'bnSumB', 'bnSmX'].forEach(id => {
    const e = mkEl('div');
    e.id = id;
    els.set(id, e);
  });

  const ls = new Map(Object.entries(opts.ls || {}));
  let authResolve = null;
  const authReady = new Promise(r => { authResolve = r; });

  const win = {
    console,
    Math,
    Number,
    Date,
    setTimeout: () => 0,
    clearTimeout: noop,
    addEventListener: (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); },
    getLang: () => opts.lang || 'ru',
    toast: (msg, type) => toasts.push({ msg, type }),
    askC: opts.askC || (() => Promise.resolve(true)),
    history: {
      state: {},
      pushState: st => pushStates.push(st),
      back: noop
    },
    TableViewer: opts.withTableViewer ? { open: arg => { tableViewerArg = arg; } } : undefined,
    EB_CATALOG: {
      PRE: opts.pre || [
        {
          pk: 'wardrobe',
          name: 'Պահարաններ',
          subs: [{ sk: 'b', name: '3 դուռ', price: 1000, price2: 1300 }]
        }
      ],
      nm: v => ({ 'Պահարաններ': 'Шкафы', '3 դուռ': '3 двери' }[v] || v),
      furnitureName: v => (opts.lang === 'hy' ? v : ({ 'Պահարաններ': 'Шкафы', '3 դուռ': '3 двери' }[v] || v))
    },
    StorageService: {
      get: (k, def) => (ls.has(k) ? ls.get(k) : def),
      getJSON: (_k, def) => (opts.bon !== undefined ? opts.bon : def),
      setJSON: noop
    },
    localStorage: {
      getItem: k => (ls.has(k) ? ls.get(k) : null),
      setItem: (k, v) => ls.set(k, String(v)),
      removeItem: k => ls.delete(k)
    },
    sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    MutationObserver: class { observe() {} },
    _fbAuthDone: !!opts.fbAuthDone,
    _fbAuthReady: authReady,
    firebase: opts.noFirebase ? undefined : {
      apps: [{}],
      database: () => ({
        ref: p => ({
          on: () => () => {},
          off: noop,
          once: () => Promise.resolve({ val: () => null }),
          update: obj => {
            fbUpdates.push({ path: p, obj });
            return opts.failUpdate ? Promise.reject(new Error('offline')) : Promise.resolve();
          },
          push: obj => {
            fbPushes.push({ path: p, obj });
            return opts.failPush ? Promise.reject(new Error('offline')) : Promise.resolve();
          },
          remove: () => {
            fbRemoves.push(p);
            return opts.failRemove ? Promise.reject(new Error('offline')) : Promise.resolve();
          }
        })
      })
    },
    document: {
      documentElement: { classList: { toggle: noop } },
      head: { appendChild: noop },
      body: {
        classList: { toggle: noop },
        appendChild(el) {
          if (el && el.className === 'fab fab-l') fabBtn = el;
          if (el && el.id) {
            els.set(el.id, el);
            if (el.id === 'mPick') {
              const pkNo = mkEl('button'); pkNo.id = 'pkNo';
              const pkOk = mkEl('button'); pkOk.id = 'pkOk';
              const pkM = mkEl('select'); pkM.id = 'pkM'; pkM.value = '12';
              const pkY = mkEl('input'); pkY.id = 'pkY'; pkY.value = '2026';
              els.set('pkNo', pkNo); els.set('pkOk', pkOk); els.set('pkM', pkM); els.set('pkY', pkY);
            }
          }
        }
      },
      getElementById: id => els.get(id) || null,
      querySelector: () => null,
      createElement: tag => mkEl(tag),
      addEventListener: noop
    }
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'bonus.js'), 'utf8'), ctx, { filename: 'bonus.js' });
  return {
    win,
    ui: ctx.window._bonusUi,
    els,
    listeners,
    toasts,
    pushStates,
    fbUpdates,
    fbPushes,
    fbRemoves,
    getTableViewerArg: () => tableViewerArg,
    getFab: () => fabBtn,
    triggerAuthReady: () => { win._fbAuthDone = true; authResolve(); return authReady; }
  };
}

test('bonus.js (B-22): saveMonth и resetQty в офлайне или при ошибке БД не обнуляют локальные данные', async () => {
  const bon = [{ pk: 'wardrobe', subs: [{ sk: 'b', qty: 3, qty2: 1 }] }];

  // 1. Офлайн (!fbAuthDone)
  const offEnv = createRichBonusEnv({ ls: { USER_CAR: 'BB' }, bon, fbAuthDone: false });
  await offEnv.ui.resetQty();
  assert.equal(offEnv.ui.getB()[0].subs[0].qty, 3, 'В офлайне resetQty не должен обнулять B');
  assert.ok(offEnv.toasts.some(t => t.type === 'err'));

  await offEnv.ui.saveMonth('2026-12');
  assert.equal(offEnv.ui.getB()[0].subs[0].qty, 3, 'В офлайне saveMonth не должен обнулять B');

  // 2. Ошибка сети в update()
  const failEnv = createRichBonusEnv({ ls: { USER_CAR: 'BB' }, bon, fbAuthDone: true, failUpdate: true });
  const saveP = failEnv.ui.saveMonth('2026-12');
  await new Promise(r => setImmediate(r));
  failEnv.els.get('pkOk').onclick();
  await saveP;
  assert.equal(failEnv.fbUpdates.length, 1);
  assert.equal(failEnv.ui.getB()[0].subs[0].qty, 3, 'При ошибке update() локальный B не обнуляется');
  assert.ok(failEnv.toasts.some(t => t.type === 'err'));

  // 3. Успешный атомарный saveMonth -> единый update({ hist/..., qty: null, docs: null, t })
  const okEnv = createRichBonusEnv({ ls: { USER_CAR: 'BB' }, bon, fbAuthDone: true });
  const okP = okEnv.ui.saveMonth('2026-12');
  await new Promise(r => setImmediate(r));
  okEnv.els.get('pkOk').onclick();
  await okP;
  assert.equal(okEnv.fbUpdates.length, 1);
  assert.equal(okEnv.fbUpdates[0].path, 'cars/BB');
  const keys = Object.keys(okEnv.fbUpdates[0].obj);
  assert.ok(keys.some(k => k.startsWith('hist/')), 'В атомарном update должна быть запись hist/<id>');
  assert.equal(okEnv.fbUpdates[0].obj.qty, null);
  assert.equal(okEnv.fbUpdates[0].obj.docs, null);
  assert.equal(okEnv.ui.getB()[0].subs[0].qty, 0, 'После успешного await update() локальный B обнулён');
});

test('bonus.js (B-24): openBon открывает bnMdl, а вложенная навигация деталей месяца использует NavBack', () => {
  const env = createRichBonusEnv({ ls: { USER_CAR: 'BB' }, fbAuthDone: true });
  env.getFab().onclick({ type: 'click' });
  assert.equal(env.els.get('bnMdl').classList.contains('open'), true);

  const src = fs.readFileSync(path.join(ROOT, 'bonus.js'), 'utf8');
  assert.ok(src.includes("window.NavBack.push('bon:detail'"), 'detailView должен регистрировать bon:detail в NavBack');
  assert.ok(src.includes("window.NavBack.remove('bon:detail')"), 'histView/closeSum/closeBon должны снимать bon:detail из NavBack');
});

test('bonus.js (B-25): смена экипажа изолирует буферы _qtyBuf и _manBuf от нового экипажа', async () => {
  const env = createRichBonusEnv({ ls: { USER_CAR: 'AA' }, fbAuthDone: false });
  // Буферизуем правки для экипажа AA до готовности Firebase
  env.ui.save('wardrobe', 'b', '', 4);
  env.ui.queueManualLog('wardrobe', 'b', '', 4, 1000);
  env.ui.flushQty();
  env.ui.flushManualLog();
  // Меняем экипаж на BB до прихода _fbAuthReady
  env.ui.bindCarPool('BB');
  await env.triggerAuthReady();
  await new Promise(r => setImmediate(r));
  assert.equal(env.fbUpdates.filter(u => u.path === 'cars/BB').length, 0, 'Правки старого экипажа AA не должны попасть в cars/BB');
  assert.equal(env.fbPushes.filter(p => p.path === 'cars/BB/docs').length, 0, 'Лог старого экипажа AA не должен попасть в cars/BB/docs');
});

test('bonus.js (B-26): exportBonusMonthCsv передаёт в TableViewer.open русские строки даже при lang=hy', () => {
  const bon = [{ pk: 'wardrobe', subs: [{ sk: 'b', qty: 2, qty2: 1 }] }];
  const env = createRichBonusEnv({ ls: { USER_CAR: 'BB' }, bon, lang: 'hy', withTableViewer: true });
  env.ui.exportBonusMonthCsv();
  const tv = env.getTableViewerArg();
  assert.ok(tv, 'TableViewer.open должен быть вызван');
  assert.equal(tv.title, 'Экипаж BB · Текущий месяц');
  assert.deepEqual([...tv.headers], ['Категория', 'Позиция мебели', 'Зона', 'Кол-во (шт)', 'Тариф (֏)', 'Сумма (֏)']);
  assert.equal(tv.rows[0][0], 'Шкафы');
  assert.equal(tv.rows[0][1], '3 двери');
  assert.equal(tv.rows[0][2], 'Город');
  assert.equal(tv.rows[1][2], 'Район');
  assert.equal(tv.totalRow[0], 'ИТОГО');
});

test('bonus.js (B-30): XSS-экранирование, защита без items/parts и резолв pickMonth при popstate', async () => {
  const env = createRichBonusEnv({ ls: { USER_CAR: 'BB' } });
  const rHtml = env.ui.rowHtml('a" onclick="alert(1)', 'Май', '', 100, 1, false);
  assert.ok(!rHtml.includes('" onclick="'), 'Атрибут data-m должен экранироваться');
  assert.ok(rHtml.includes('&quot;'));

  const dHtml = env.ui.buildModernDetail([
    { name: 'Шкафы', sum: 1000, items: [{ name: '3 двери', parts: [{ l: '<img src=x onerror=1>', n: 1, p: 1000, v: 1000 }] }] },
    { name: 'Битая', sum: 0 } // без items
  ], 'Тест', '', false);
  assert.ok(!dHtml.includes('<img src=x'), 'z.l должен экранироваться');
  assert.ok(dHtml.includes('&lt;img src=x'));

  // Не падает при null/undefined
  assert.ok(env.ui.buildModernDetail(null, 'Пусто', '', false).includes('Начислений пока нет'));

  // Закрытие mPick через кнопку отмены #pkNo (её кликает ui.js при popstate через NavBack) резолвит pickMonth в null
  const pPick = env.ui.pickMonth('2026-12');
  assert.ok(env.els.get('mPick'));
  const pkNo = env.els.get('pkNo');
  assert.ok(pkNo && typeof pkNo.onclick === 'function', 'У mPick должна быть кнопка отмены #pkNo');
  pkNo.onclick();
  const picked = await pPick;
  assert.equal(picked, null, 'Отмена mPick должна резолвить pickMonth(null)');
});

test('bonus.js и style.css: в футере окна Итоги (#bnSm) нет дублирующего блока bnSmTot/bnSmQty', () => {
  const bonSrc = fs.readFileSync(path.join(ROOT, 'bonus.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.equal(bonSrc.includes('bnSmTot'), false, 'bonus.js не должен рендерить или обновлять bnSmTot');
  assert.equal(bonSrc.includes('bnSmQty'), false, 'bonus.js не должен рендерить или обновлять bnSmQty');
  assert.match(cssSrc, /#bnSm\s+\.bn-btns,\s*#bnDet\s+\.bn-btns\s*\{[^}]*margin-top\s*:\s*0\s*!important/, 'для #bnSm/#bnDet .bn-btns должен быть задан margin-top:0!important');
});

test('bonus.js: детализация месяца открывается в отдельной шторке #bnDet без кнопки «← Все итоги»', () => {
  const bonSrc = fs.readFileSync(path.join(ROOT, 'bonus.js'), 'utf8');
  assert.ok(bonSrc.includes('id="bnDet"'), 'в bonus.js должна быть отдельная шторка #bnDet');
  assert.ok(bonSrc.includes('id="bnDetList"'), 'в #bnDet должен быть контейнер #bnDetList');
  assert.match(bonSrc, /function\s+closeDetail\s*\(/, 'в bonus.js должна быть функция closeDetail');
  assert.match(bonSrc, /buildModernDetail\s*\(\s*rows\s*,\s*title\s*,\s*sub\s*,\s*false\s*\)/, 'detailView должен вызываться с withBack=false (без кнопки «← Все итоги»)');
});

test('bonus.js: exportBonusMonthCsv подгружает накладные и передаёт 3 листа в TableViewer', () => {
  const bonSrc = fs.readFileSync(path.join(ROOT, 'bonus.js'), 'utf8');
  assert.match(bonSrc, /async function exportBonusMonthCsv\(\)/, 'exportBonusMonthCsv должна быть async');
  assert.ok(bonSrc.includes("TableViewer.buildDocsSheets"), 'exportBonusMonthCsv должна вызывать TableViewer.buildDocsSheets');
  assert.ok(bonSrc.includes("tvOpts.sheets=[{name:'Итоги'"), 'exportBonusMonthCsv должна передавать sheets в TableViewer.open');
});

test('bonus.js: window._reloadBonState при пустом localStorage.BON не обнуляет список категорий B', () => {
  const bonSrc = fs.readFileSync(path.join(ROOT, 'bonus.js'), 'utf8');
  assert.match(bonSrc, /window\._reloadBonState=\(\)=>\{\s*B=\[\];\s*sync\(\);/, '_reloadBonState должен вызывать sync() для восстановления B из PRE');
  assert.match(bonSrc, /function render\(\)\{\s*if\(!B\.length&&PRE\.length\)sync\(\);/, 'render() должен страховать от пустого B');
});
