'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'admin-ai.js'), 'utf8');

function createHarness(opts = {}) {
  const writes = [];
  const pushed = [];
  const removed = [];
  const dbRef = (p) => ({
    push: async (v) => { writes.push({ op: 'push', p, v }); return { key: 'k1' }; },
    set: async (v) => { writes.push({ op: 'set', p, v }); },
    update: async (v) => { writes.push({ op: 'update', p, v }); },
    remove: async () => { removed.push(p); },
    once: async () => ({
      val: () => {
        if (p === 'deliveryIdx') return { addrs: { 'ул__абовяна_12': { car: '57', doc: '101', t: 1000 } }, phones: { '91123456': { car: '57', doc: '101', t: 1000 } } };
        return null;
      }
    })
  });
  let subAdm = !!opts.subAdm;
  const users = {
    u1: { uname: 'Армен', car: '57', devId: 'dev1', blocked: false },
    u2: { uname: 'Карен', car: '58', devId: 'dev2', blocked: false }
  };
  const S = {
    USERS: users,
    CARS: { '57': { qty: {}, docs: {}, hist: {} }, '58': { qty: {}, docs: {}, hist: {} } },
    CARS_LIST: ['57', '58'],
    CREWS_META: { '57': { off: 0, note: '' }, '58': { off: 0, note: '' } },
    TARIFFS: { door: { name: 'Дверь', p1: 100, p2: 150 } },
    ATT: { months: {}, workers: {} },
    ATT_YM: '2027-01',
    CHAT: [],
    SUB_LOG: []
  };
  const Adm = {
    S,
    g: () => null,
    esc: (s) => String(s || ''),
    CUR: '֏',
    trAdm: (s) => s,
    ago: () => '1м',
    verFmt: () => '1.0',
    auth: { currentUser: { getIdToken: async () => 'tok' } },
    db: { ref: dbRef },
    getCarsList: () => ['57', '58'],
    getCrewOff: () => 0,
    getCrewOffLbl: () => 'Вс',
    isSubAdm: () => subAdm,
    devs: () => Object.keys(users).map(id => ({ id, u: users[id] })),
    accByUid: (id) => ({ key: 'acc_' + id, blocked: !!users[id].blocked }),
    dispName: (d) => (d && d.u && d.u.uname) || '',
    parseDev: (id, u) => ({ id, u }),
    isLive: () => true,
    dmUnread: () => 0,
    toast: () => {},
    ask: async () => true,
    admTag: () => 'ADM_TAG',
    admRawName: () => 'Админ',
    admFbKey: (s) => String(s || '').toLowerCase().replace(/[.#$\[\]\/]+/g, '_').trim(),
    getCrewsConfigList: () => [{ code: '57', off: 0, note: '' }, { code: '58', off: 0, note: '' }],
    saveCrewsConfig: async (list) => { writes.push({ op: 'saveCrews', list }); },
    openAdmSumModal: () => {},
    openDm: () => {},
    openAdmChat: () => {},
    openDeliveryIdxModal: () => {},
    setTab: () => {}
  };
  const ctx = {
    window: { Adm, getLang: () => 'ru', EuroPush: { send: (p) => pushed.push(p) } },
    document: { getElementById: () => null, createElement: () => ({}), addEventListener: () => {}, removeEventListener: () => {} },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    firebase: { database: { ServerValue: { TIMESTAMP: 123456 } } },
    console, setTimeout, clearTimeout, AbortController, Date, Math, Object, Array, Set, Map, JSON, RegExp, String, Number, Boolean, Error, Promise
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return { Adm: ctx.window.Adm, writes, pushed, removed, setSubAdm: (v) => { subAdm = v; } };
}

test('admin-ai tools: AI_TOOLS содержит все 25 функций с валидной схемой parameters', () => {
  const { Adm } = createHarness();
  assert.ok(Array.isArray(Adm.AI_TOOLS));
  assert.equal(Adm.AI_TOOLS.length, 25);
  const names = Array.from(Adm.AI_TOOLS.map(t => t.name)).sort();
  assert.deepEqual(names, [
    'add_ocr_rule',
    'approve_ocr_pending',
    'cancel_doc',
    'clear_chat_or_dm',
    'clear_client_errors',
    'delete_delivery_idx',
    'delete_ocr_rule',
    'export_excel',
    'find_nearest_crew',
    'forget_note',
    'manage_crew',
    'manual_bonus_adjust',
    'open_screen',
    'recalc_ocr_docs',
    'remember_note',
    'search_archive',
    'send_chat',
    'send_dm',
    'send_dm_crew',
    'set_attendance',
    'set_crew_note',
    'set_crew_off_day',
    'set_driver_block',
    'set_driver_crew',
    'set_tariff'
  ]);
  Adm.AI_TOOLS.forEach(t => {
    assert.equal(t.parameters.type, 'OBJECT');
    assert.ok(t.parameters.properties && typeof t.parameters.properties === 'object');
  });
});

test('admin-ai tools: describeAiAction валидирует аргументы и помечает danger', () => {
  const { Adm } = createHarness();
  const bad = Adm.describeAiAction({ name: 'send_dm', args: { driver_uid: 'nope', text: 'Привет' } });
  assert.equal(bad.invalid, true);

  const okDm = Adm.describeAiAction({ name: 'send_dm', args: { driver_uid: 'u1', text: 'Заедь на склад' } });
  assert.equal(okDm.invalid, false);
  assert.equal(okDm.danger, false);
  assert.match(okDm.detail, /Армен/);

  const blk = Adm.describeAiAction({ name: 'set_driver_block', args: { driver_uid: 'u1', blocked: true } });
  assert.equal(blk.danger, true);

  const del = Adm.describeAiAction({ name: 'delete_delivery_idx', args: { query: '091123456' } });
  assert.equal(del.danger, true);

  const badCrew = Adm.describeAiAction({ name: 'set_driver_crew', args: { driver_uid: 'u1', crew_code: '999' } });
  assert.equal(badCrew.invalid, true);
});

test('admin-ai tools: execAiAction блокирует субадмина и корректно пишет в Firebase', async () => {
  const h = createHarness({ subAdm: true });
  await assert.rejects(() => h.Adm.execAiAction({ name: 'send_chat', args: { text: 'Тест' } }), /админ/i);

  h.setSubAdm(false);
  await h.Adm.execAiAction({ name: 'send_dm', args: { driver_uid: 'u1', text: 'Привет' } });
  assert.ok(h.writes.some(w => w.op === 'push' && w.p === 'dm/u1/adm' && w.v.txt === 'Привет'));
  assert.equal(h.pushed.length, 1);

  await h.Adm.execAiAction({ name: 'send_chat', args: { text: 'Всем доброе утро' } });
  assert.ok(h.writes.some(w => w.op === 'push' && w.p === 'chat'));

  await h.Adm.execAiAction({ name: 'set_driver_crew', args: { driver_uid: 'u1', crew_code: '58' } });
  assert.ok(h.writes.some(w => w.op === 'set' && w.p === 'users/u1/car' && w.v === '58'));

  await h.Adm.execAiAction({ name: 'set_attendance', args: { pid: 'u_u1', month: '2027-01', day: 5, mark: true } });
  assert.ok(h.writes.some(w => w.op === 'set' && w.p === 'attendance/months/2027-01/u_u1/5' && w.v === true));

  await h.Adm.execAiAction({ name: 'add_ocr_rule', args: { item_name: 'Дверь Лофт', category_code: 'door' } });
  assert.ok(h.writes.some(w => w.op === 'set' && w.p === 'config/ocrMap/дверь лофт' && w.v === 'door'));

  await h.Adm.execAiAction({ name: 'set_driver_block', args: { driver_uid: 'u1', blocked: true } });
  assert.ok(h.writes.some(w => w.op === 'set' && w.p === 'users/u1/blocked' && w.v === true));
  assert.ok(h.removed.includes('online/u1'));

  await h.Adm.execAiAction({ name: 'send_dm_crew', args: { crew_code: '58', text: 'Всем 58' } });
  assert.ok(h.writes.some(w => w.op === 'push' && w.p === 'dm/u2/adm' && w.v.txt === 'Всем 58'));

  await h.Adm.execAiAction({ name: 'set_crew_off_day', args: { crew_code: '57', off_day: 3 } });
  assert.ok(h.writes.some(w => w.op === 'saveCrews'));

  await h.Adm.execAiAction({ name: 'delete_ocr_rule', args: { item_name: 'Дверь Лофт' } });
  assert.ok(h.removed.includes('config/ocrMap/дверь лофт'));

  await h.Adm.execAiAction({ name: 'approve_ocr_pending', args: { driver_uid: 'u1', pending_key: 'test_item', category_code: 'door' } });
  assert.ok(h.writes.some(w => w.op === 'set' && w.p === 'config/ocrMap/test_item' && w.v === 'door'));
  assert.ok(h.removed.includes('users/u1/ocrPending/test_item'));

  await h.Adm.execAiAction({ name: 'clear_chat_or_dm', args: { target: 'chat' } });
  assert.ok(h.removed.includes('chat'));

  await h.Adm.execAiAction({ name: 'clear_client_errors', args: { confirm: true } });
  assert.ok(h.removed.includes('clientErrors'));

  const tarRes = await h.Adm.execAiAction({ name: 'set_tariff', args: { category_code: 'door', p1: 120, p2: 180 } });
  assert.ok(h.writes.some(w => w.op === 'set' && w.p === 'config/tariffs/door' && w.v.p1 === 120 && w.v.p2 === 180));
  assert.ok(tarRes && tarRes.undo && tarRes.undo.kind === 'tariff');

  const crewRes = await h.Adm.execAiAction({ name: 'set_driver_crew', args: { driver_uid: 'u1', crew_code: '58' } });
  assert.ok(crewRes && crewRes.undo && crewRes.undo.kind === 'set');

  await h.Adm.execAiAction({ name: 'remember_note', args: { text: 'У 57 ремонт до пятницы' } });
  assert.ok(h.writes.some(w => w.op === 'set' && w.p.startsWith('labels/__aiMemory/')));

  await h.Adm.execAiAction({ name: 'forget_note', args: { note_id: 'm_1' } });
  assert.ok(h.removed.includes('labels/__aiMemory/m_1'));

  await h.Adm.execAiAction({ name: 'manual_bonus_adjust', args: { crew_code: '57', category_code: 'door', zone: 1, delta_qty: 2, note: 'бонус' } });
  assert.ok(h.writes.some(w => w.op === 'update' && w.p === 'cars/57'));

  assert.equal(typeof h.Adm.openAnalyticsModal, 'function');
  assert.equal((src.match(/querySelector\('#admAiMic'\)/g) || []).length, 1);
});
