const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function loadAuthUtils(opts = {}) {
  const store = Object.assign({}, opts.storage || {});
  const noop = () => {};
  const win = {
    console,
    Math,
    Date,
    localStorage: {
      getItem: k => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; }
    },
    getLang: () => opts.lang || 'ru',
    document: {
      readyState: 'loading',
      getElementById: () => null,
      addEventListener: noop
    },
    addEventListener: noop
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'auth.js'), 'utf8'), ctx, { filename: 'auth.js' });
  return { A: ctx.window._authUtils, store };
}

test('auth.js: normKey очищает запрещённые символы Firebase и лишние пробелы', () => {
  const { A } = loadAuthUtils();
  assert.equal(A.normKey('  Иван.Иванов#1/2$  '), 'иван_иванов_1_2_');
  assert.equal(A.normKey('Арам   Петросян'), 'арам петросян');
  assert.equal(A.normKey(''), '');
});

test('auth.js: getDevId генерирует и кэширует ID устройства в localStorage', () => {
  const { A, store } = loadAuthUtils();
  const id1 = A.getDevId();
  const id2 = A.getDevId();
  assert.ok(id1.startsWith('d') && id1.length > 10);
  assert.equal(id1, id2);
  assert.equal(store.DEV_ID, id1);
});

test('auth.js: crewBadgeHtml экранирует код машины и выделяет ADMIN', () => {
  const { A } = loadAuthUtils();
  assert.equal(A.crewBadgeHtml(''), '');
  assert.equal(A.crewBadgeHtml('admin'), '<span class="ch-crew adm-c">🛡️ Админ</span>');
  assert.equal(A.crewBadgeHtml(' <01aa> '), '<span class="ch-crew">🚚 &lt;01AA&gt;</span>');
});

test('auth.js: dayLabel возвращает Сегодня, Вчера и пустую строку для пустого времени', () => {
  const { A } = loadAuthUtils();
  assert.equal(A.dayLabel(0), '');
  assert.equal(A.dayLabel(Date.now()), 'Сегодня');
  assert.equal(A.dayLabel(Date.now() - 86400000), 'Вчера');
});

test('auth.js: avColor детерминированно возвращает цвет из палитры', () => {
  const { A } = loadAuthUtils();
  const c1 = A.avColor('Вазген');
  const c2 = A.avColor('Вазген');
  assert.equal(c1, c2);
  assert.ok(/^#[0-9a-f]{6}$/i.test(c1));
});

test('auth.js: getMsgCar подставляет текущую машину пользователя и нормализует чужую', () => {
  const { A } = loadAuthUtils({ storage: { ADM_UID: 'u1', USER_CAR: '35ab123' } });
  assert.equal(A.getMsgCar({ uid: 'u1', car: 'old' }), '35AB123');
  assert.equal(A.getMsgCar({ uid: 'u2', car: ' 77zz999 ' }), '77ZZ999');
});
