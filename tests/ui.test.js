const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function createEl(tag) {
  const attrs = {};
  const el = {
    tagName: String(tag || 'div').toUpperCase(),
    id: '',
    className: '',
    textContent: '',
    innerHTML: '',
    style: { cssText: '' },
    classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
    children: [],
    clicks: 0,
    setAttribute(k, v) { attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
    appendChild(child) {
      this.children.push(child);
      if (child.id) el._byId && el._byId.set(child.id, child);
      return child;
    },
    after() {},
    before() {},
    remove() {},
    querySelector() { return null; },
    click() { this.clicks++; }
  };
  return el;
}

function loadUi(opts = {}) {
  const store = Object.assign({}, opts.storage || {});
  const byId = new Map();
  const body = createEl('body');
  body._byId = byId;

  const vibrated = [];
  const docListeners = [];
  const winListeners = [];
  const noop = () => {};

  const document = {
    hidden: false,
    documentElement: { dataset: {} },
    body,
    createElement(tag) {
      const el = createEl(tag);
      el._byId = byId;
      return el;
    },
    getElementById(id) {
      if (byId.has(id)) return byId.get(id);
      for (const ch of body.children) {
        if (ch.id === id) return ch;
      }
      return null;
    },
    addEventListener(ev, fn) { docListeners.push({ ev, fn }); },
    removeEventListener: noop,
    querySelector: () => null,
    querySelectorAll: () => []
  };

  const win = {
    console,
    Math,
    Date,
    URLSearchParams,
    document,
    navigator: {
      userAgent: opts.ua || 'Linux Android',
      platform: opts.platform || 'Linux',
      maxTouchPoints: opts.maxTouchPoints || 0,
      vibrate: opts.hasVibrate === false ? undefined : (p => { vibrated.push(p); })
    },
    localStorage: {
      getItem: k => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; }
    },
    fetch: opts.fetch || (async () => ({ ok: false })),
    setTimeout: (fn) => { if (opts.runTimers) fn(); return 1; },
    clearTimeout: noop,
    MutationObserver: function () { return { observe() {}, disconnect() {} }; },
    addEventListener(ev, fn) { winListeners.push({ ev, fn }); },
    open: noop
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'ui.js'), 'utf8'), ctx, { filename: 'ui.js' });
  return { ctx, win, store, body, vibrated };
}

test('ui.js: toast создаёт #toast, ставит текст/класс и при err вызывает вибрацию', () => {
  const { ctx, body, vibrated } = loadUi();
  ctx.toast('Сохранено');
  const t = ctx.document.getElementById('toast');
  assert.ok(t);
  assert.equal(t.textContent, 'Сохранено');
  assert.equal(t.className, 'show ok');
  assert.equal(vibrated.length, 0);

  ctx.toast('Сбой', 'err');
  assert.equal(t.className, 'show err');
  assert.equal(JSON.stringify(vibrated[0]), JSON.stringify([60, 40, 60]));
  assert.equal(body.children.filter(c => c.id === 'toast').length, 1);
});

test('ui.js: busy считает вложенные вызовы и корректно снимает класс on', () => {
  const { ctx } = loadUi();
  ctx.busy(1);
  ctx.busy(1);
  const b = ctx.document.getElementById('busy');
  assert.equal(b.className, 'on');
  ctx.busy(0);
  assert.equal(b.className, 'on');
  ctx.busy(0);
  assert.equal(b.className, '');
  ctx.busy(0);
  assert.equal(b.className, '');
});

test('ui.js: gmapsUrl и sysUrl строят корректные ссылки для Android и iOS', () => {
  const android = loadUi({ ua: 'Mozilla/5.0 (Linux; Android 14)' });
  const hMulti = 'yandexnavi://build_route_on_map?lat_via_0=40.1&lon_via_0=44.5&lat_to=40.2&lon_to=44.6';
  const hSingle = 'yandexnavi://build_route_on_map?lat_to=40.2&lon_to=44.6';

  assert.equal(
    android.ctx.gmapsUrl(hMulti),
    'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=40.2,44.6&waypoints=40.1%2C44.5'
  );
  assert.equal(android.ctx.sysUrl(hSingle), 'geo:40.2,44.6?q=40.2,44.6');
  assert.ok(android.ctx.sysUrl(hMulti).startsWith('https://www.google.com/maps/dir/'));

  const ios = loadUi({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', hasVibrate: false });
  assert.equal(ios.ctx.sysUrl(hSingle), 'https://maps.apple.com/?daddr=40.2,44.6&dirflg=d');
});

test('ui.js: navMode возвращает sys по умолчанию и ya при NAV=ya', () => {
  const u1 = loadUi();
  assert.equal(u1.ctx.navMode(), 'sys');
  const u2 = loadUi({ storage: { NAV: 'ya' } });
  assert.equal(u2.ctx.navMode(), 'ya');
});

test('ui.js: iosHaptic создаёт скрытый label[for=_iosHapticSw] без pointer-events:none и кликает по нему', () => {
  const { ctx, body } = loadUi({ ua: 'iPhone', hasVibrate: false });
  ctx.vib(40);
  const lb = body.children.find(c => c.tagName === 'LABEL');
  const cb = body.children.find(c => c.id === '_iosHapticSw');
  assert.ok(lb && cb);
  assert.equal(lb.getAttribute('for'), '_iosHapticSw');
  assert.equal(cb.getAttribute('switch'), '');
  assert.ok(!lb.style.cssText.includes('pointer-events'));
  assert.equal(lb.clicks, 1);
});

test('ui.js: getVerText форматирует 14-значную версию из APP_V', () => {
  const { win } = loadUi({ storage: { APP_V: '20261206180528' } });
  let res = '';
  win.getVerText(txt => { res = txt; });
  assert.equal(res, 'Версия от 06.12.2026 18:05');
});

test('CSS: style.css и admin.css содержат токены, tabular-nums, скелетон и reduced-motion', () => {
  const st = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  const ad = fs.readFileSync(path.join(ROOT, 'admin.css'), 'utf8');
  for (const token of [':root', 'tabular-nums', '.eb-skel', 'prefers-reduced-motion']) {
    assert.ok(st.includes(token), 'style.css missing ' + token);
  }
  for (const token of [':root', 'tabular-nums', '.eb-skel', 'prefers-reduced-motion']) {
    assert.ok(ad.includes(token), 'admin.css missing ' + token);
  }
});

test('ui.js: toast(msg, true) трактуется как err с вибрацией (B-26)', () => {
  const { ctx, vibrated } = loadUi();
  ctx.toast('Ошибка экспорта', true);
  const t = ctx.document.getElementById('toast');
  assert.equal(t.className, 'show err');
  assert.equal(vibrated.length, 1);

  ctx.toast('Инфо', false);
  assert.equal(t.className, 'show ok');
  assert.equal(vibrated.length, 1);
});

test('ui.js: showPermDenied вызывает vib и уважает NO_VIB=1 (B-34)', () => {
  const android = loadUi({ ua: 'Linux Android' });
  android.win.requestAnimationFrame = fn => fn();
  android.win.showPermDenied();
  assert.equal(android.vibrated.length, 1);

  const muted = loadUi({ ua: 'Linux Android', storage: { NO_VIB: '1' } });
  muted.win.requestAnimationFrame = fn => fn();
  muted.win.showPermDenied();
  assert.equal(muted.vibrated.length, 0);
});

test('ui.js: MutationObserver в DOCK-AUTO-HIDE игнорирует мутации style не-модалок (B-34)', () => {
  const store = {};
  const body = createEl('body');
  let moCb = null;
  let rafCalls = 0;
  const noop = () => {};
  const document = {
    hidden: false,
    documentElement: { dataset: {} },
    body,
    createElement: createEl,
    getElementById: () => null,
    addEventListener: noop,
    removeEventListener: noop,
    querySelector: () => null,
    querySelectorAll: () => []
  };
  const win = {
    console, Math, Date, URLSearchParams, document,
    navigator: { userAgent: 'Linux Android', platform: 'Linux', maxTouchPoints: 0 },
    localStorage: { getItem: k => store[k] || null, setItem: noop, removeItem: noop },
    fetch: async () => ({ ok: false }),
    setTimeout: () => 1,
    clearTimeout: noop,
    requestAnimationFrame: () => { rafCalls++; return 1; },
    MutationObserver: function (cb) { moCb = cb; return { observe() {}, disconnect() {} }; },
    addEventListener: noop,
    open: noop
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'ui.js'), 'utf8'), ctx, { filename: 'ui.js' });
  assert.equal(typeof moCb, 'function');

  // 60fps мутация стрелки навигатора — не должна запускать scheduleSyncDock
  moCb([{ type: 'attributes', attributeName: 'style', target: { nodeType: 1, id: '', matches: () => false } }]);
  assert.equal(rafCalls, 0);

  // Мутация модалки (.mdl) — должна запланировать syncDock
  moCb([{ type: 'attributes', attributeName: 'class', target: { nodeType: 1, id: 'ptMdl', matches: sel => sel.includes('.mdl') } }]);
  assert.equal(rafCalls, 1);
});

test('ui.js: мониторинг ошибок — маскирование, дедупликация, офлайн-очередь и отправка в clientErrors', async () => {
  const store = { ADM_UID: 'u42', USER_NAME: 'Test Driver', USER_CAR: '12', APP_V: '20261220120000' };
  const sent = [];
  let isOnline = false;
  let fbUser = { uid: 'fb-42' };
  const noop = () => {};
  const createEl = () => ({ style: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, setAttribute: noop, appendChild: noop, remove: noop, addEventListener: noop, querySelector: () => null, querySelectorAll: () => [] });
  const win = {
    console, Math, Date, JSON, Promise, Map, Array, Object, String, RegExp, URLSearchParams,
    document: { hidden: false, documentElement: { dataset: {} }, body: createEl(), createElement: createEl, getElementById: () => null, addEventListener: noop, removeEventListener: noop, querySelector: () => null, querySelectorAll: () => [] },
    navigator: { get onLine() { return isOnline; }, userAgent: 'iPhone OS 17', platform: 'iPhone', maxTouchPoints: 5 },
    localStorage: {
      getItem: k => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; }
    },
    firebase: {
      apps: [{}],
      auth: () => ({ currentUser: fbUser }),
      database: () => ({
        ref: (p) => ({
          set: async (rec) => { sent.push({ path: p, rec }); }
        })
      })
    },
    fetch: async () => ({ ok: false }),
    setTimeout: () => 1,
    clearTimeout: noop,
    requestAnimationFrame: () => 1,
    MutationObserver: function () { return { observe() {}, disconnect() {} }; },
    addEventListener: noop,
    open: noop
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'ui.js'), 'utf8'), ctx, { filename: 'ui.js' });

  // 1. Маскирование токенов и ПИН-кода
  const cleaned = win._ebCleanErrMsg('Error Bearer abc.def.ghi tok_1234567890abcdef pin=1234');
  assert.equal(cleaned.includes('abc.def.ghi'), false);
  assert.equal(cleaned.includes('1234567890abcdef'), false);
  assert.equal(cleaned.includes('1234'), false);
  assert.ok(cleaned.includes('Bearer ***'));
  assert.ok(cleaned.includes('tok_***'));
  assert.ok(cleaned.includes('pin=***'));

  // 2. Игнор ResizeObserver loop и дедупликация
  assert.equal(win._ebReportErr('JS', 'ResizeObserver loop limit exceeded', 'app.js:1'), false);
  assert.equal(win._ebReportErr('JS', 'Boom 1', 'https://eurobaza.web.app/app.js?v=123:10'), true);
  assert.equal(win._ebReportErr('JS', 'Boom 1', 'https://eurobaza.web.app/app.js?v=123:10'), false);

  // 3. Офлайн-очередь ограничена 5 записями
  for (let i = 2; i <= 7; i++) win._ebReportErr('JS', 'Err ' + i, 'map.js:' + i);
  await new Promise(r => setTimeout(r, 20));
  const q = JSON.parse(store.EB_ERR_Q || '[]');
  assert.equal(q.length, 5, 'очередь ошибок не должна превышать 5 записей');
  assert.equal(sent.length, 0, 'в офлайне отправка в Firebase не должна выполняться');

  // 4. При появлении сети очередь уходит в clientErrors/u42/... и очищается
  isOnline = true;
  const flushed = await win._ebFlushErrQueue();
  assert.equal(flushed, 5);
  assert.equal(sent.length, 5);
  assert.ok(sent[0].path.startsWith('clientErrors/u42/'));
  assert.equal(store.EB_ERR_Q, undefined);

  // 5. Без авторизации Firebase запись не уходит, а сохраняется в очередь
  fbUser = null;
  win._ebReportErr('Promise', 'No auth error', 'online.js:5');
  await new Promise(r => setTimeout(r, 20));
  assert.equal(sent.length, 5);
  assert.equal(JSON.parse(store.EB_ERR_Q || '[]').length, 1);
});

test('ui.js: buildLiquidDispMap формирует нейтральный центр и линзовое смещение по краям капсулы', () => {
  const { win } = loadUi();
  assert.equal(typeof win.buildLiquidDispMap, 'function');
  const map = win.buildLiquidDispMap(160, 48, 0.62);
  assert.equal(map.width, 160);
  assert.equal(map.height, 48);
  assert.equal(map.data.length, 160 * 48 * 4);
  // Центр плоский (нейтральный 128, 128)
  const ci = (24 * 160 + 80) * 4;
  assert.equal(map.data[ci], 128);
  assert.equal(map.data[ci + 1], 128);
  // Верхний край смещает Y вниз (>128)
  const ti = (1 * 160 + 80) * 4;
  assert.ok(map.data[ti + 1] > 140, 'Верхний край должен давать Y-преломление внутрь капсулы');
  // Левый край смещает X вправо (>128)
  const li = (24 * 160 + 1) * 4;
  assert.ok(map.data[li] > 140, 'Левый край должен давать X-преломление внутрь капсулы');
});

test('ui.js: isLowEndDevice не помечает iPhone/iPad как слабые при hardwareConcurrency=4', () => {
  const ios = loadUi({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' });
  ios.win.navigator.hardwareConcurrency = 4;
  assert.equal(ios.win.isLowEndDevice(), false);

  const ipad = loadUi({ ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)', platform: 'MacIntel', maxTouchPoints: 5 });
  ipad.win.navigator.hardwareConcurrency = 4;
  assert.equal(ipad.win.isLowEndDevice(), false);

  const weakAndroid = loadUi({ ua: 'Mozilla/5.0 (Linux; Android 11)' });
  weakAndroid.win.navigator.hardwareConcurrency = 4;
  assert.equal(weakAndroid.win.isLowEndDevice(), true);

  const lowMemAndroid = loadUi({ ua: 'Mozilla/5.0 (Linux; Android 12)' });
  lowMemAndroid.win.navigator.deviceMemory = 3;
  lowMemAndroid.win.navigator.hardwareConcurrency = 8;
  assert.equal(lowMemAndroid.win.isLowEndDevice(), true);

  const st = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.ok(st.includes('html.eb-ios .fab'), 'style.css должен ограничивать blur на .fab для iOS');
});

test('CSS: строки списков ol#l li и #o ol li не используют contain:style / content-visibility:auto (ломают нумерацию)', () => {
  const st = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  const blocks = [...st.matchAll(/(ol#l li[^{]*|#[o]\s+ol li[^{]*)\{([^}]*)\}/g)];
  assert.ok(blocks.length > 0);
  for (const m of blocks) {
    assert.ok(!/content-visibility\s*:\s*auto/i.test(m[2]), 'content-visibility:auto ломает counter-increment');
    assert.ok(!/contain\s*:[^;]*\bstyle\b/i.test(m[2]), 'contain:style сбрасывает counter-increment в 1');
  }
});

test('UI/CSS: low-end blur для .l-tog и изолированный блик на нажатой .fab со сбросом по pointercancel', () => {
  const st = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.ok(st.includes('html.eb-low-end .l-tog'), 'style.css должен снижать blur на .l-tog для слабых телефонов');

  const uiSrc = fs.readFileSync(path.join(ROOT, 'ui.js'), 'utf8');
  assert.ok(uiSrc.includes("btn.style.setProperty('--lg-x'"), 'блик должен задаваться на нажатую кнопку btn');
  assert.ok(uiSrc.includes("btn.style.setProperty('--lg-y'"), 'блик должен задаваться на нажатую кнопку btn');
  assert.ok(uiSrc.includes("'pointercancel'"), 'блик должен сбрасываться по pointercancel');
});

test('CSS: при открытии чата/модалок отключаются SVG backdrop-filter и перелив ebMirrorSweep (без бликов на Android)', () => {
  const st = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.ok(st.includes('html.eb-liquid-svg body.dock-hide .fab'), 'style.css должен перебивать SVG backdrop-filter при dock-hide');
  assert.ok(st.includes('html.eb-liquid-svg body:has(.mdl.open) .fab'), 'style.css должен перебивать SVG backdrop-filter при .mdl.open');
  assert.ok(st.includes('body:has(.mdl.open) a.nav::after'), 'style.css должен останавливать перелив ebMirrorSweep при открытой модалке');
});

test('CSS: блик ebMirrorSweep скрыт в базовом состоянии во время animation-delay на go и nav', () => {
  const st = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  const m = st.match(/button\[onclick="add\(\)"\]::after,\s*button\[onclick="go\(\)"\]::after,\s*a\.nav::after\{([^}]*)\}/);
  assert.ok(m, 'должно существовать базовое правило для ::after кнопок add/go/nav');
  assert.ok(/opacity\s*:\s*0\b/.test(m[1]), 'в базовом состоянии должно быть opacity:0');
  assert.ok(/infinite\s+backwards\b/.test(m[1]), 'анимация должна использовать fill-mode backwards');
});

test('Liquid Glass модалки #cm и #lgM: стили, SVG-иконки и кнопка закрытия', () => {
  const st = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.ok(st.includes('#cm .cm-b,#lgM .cm-b'), 'должны быть стили карточки #cm и #lgM');
  assert.ok(st.includes('#lgM .lg-r button.on'), 'должен быть стиль активной кнопки языка');
  assert.ok(st.includes('#cm .cm-r button.cm-ok'), 'должен быть стиль акцентной кнопки #cmOk');
  assert.ok(st.includes('--cm-glow:'), 'должна использоваться переменная мягкого свечения --cm-glow');
  assert.ok(st.includes('#lgM .lg-chk'), 'должен быть стиль круглой галочки .lg-chk');
  assert.ok(st.includes('html.eb-low-end #cm .cm-b'), 'должен быть фолбэк blur для слабых телефонов');
  assert.ok(st.includes('body:has(.cm.open) a.nav::after'), 'при открытой .cm должен останавливаться перелив');

  const appSrc = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert.ok(appSrc.includes('const _ASKC_ICONS='), 'в app.js должен быть словарь SVG-иконок _ASKC_ICONS');
  assert.ok(appSrc.includes('m.dataset.tone='), 'askC должен выставлять тон окна через data-tone');

  const i18nSrc = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
  assert.ok(i18nSrc.includes('class="cm-x"'), 'в #lgM должна быть кнопка закрытия .cm-x');
  assert.ok(i18nSrc.includes('class="lg-code"'), 'в #lgM должен быть бейдж кода языка .lg-code');
  assert.ok(i18nSrc.includes('class="lg-chk"'), 'в #lgM должен быть индикатор выбора .lg-chk');
  assert.ok(i18nSrc.includes("e.target.closest('.cm-x')"), 'клик по .cm-x должен закрывать #lgM');
  assert.ok(!i18nSrc.includes('<div class="cm-i">🌐</div>'), 'в #lgM не должно быть системного эмодзи глобуса');
});

test('Выбор языка в #lgM не закрывает окно и обновляет активную кнопку', () => {
  const i18nSrc = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
  const m = i18nSrc.match(/if\(b\)\{([^}]+)\}/);
  assert.ok(m, 'в i18n.js должен быть обработчик if(b){...} для кнопки языка');
  assert.ok(m[1].includes('setLang(b.dataset.l)'), 'должен вызываться setLang(b.dataset.l)');
  assert.ok(!m[1].includes("m.classList.remove('open')"), 'окно #lgM не должно закрываться при выборе языка');
  assert.ok(m[1].includes("classList.toggle('on',x.dataset.l===L)"), 'класс on должен обновляться по текущему языку L');
});

test('Telegram / iOS Dark стиль главного экрана: сохранён bg.webp, матовые карточки и .fab без blur', () => {
  const st = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.ok(st.includes('TELEGRAM / iOS DARK — ГЛАВНЫЙ ЭКРАН'), 'должна быть секция темы главного экрана');
  const sec = st.slice(st.indexOf('TELEGRAM / iOS DARK — ГЛАВНЫЙ ЭКРАН'));
  assert.ok(sec.includes('url(bg.webp)'), 'фоновое фото bg.webp должно сохраняться');
  assert.ok(sec.includes('#182234') && sec.includes('rgba(17,24,39,.92)'), 'должны использоваться матовые цвета Telegram/iOS Dark');
  assert.ok(sec.includes('html.eb-liquid-svg .fab'), 'должен переопределяться стиль .fab при включённой SVG-линзе');
  assert.ok(sec.includes('backdrop-filter:none!important'), 'на .fab и карточках должен отключаться тяжёлый backdrop-filter');
});

test('Telegram / iOS Dark стиль шторок Бонусов и Истории адресов', () => {
  const st = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  const marker = 'TELEGRAM / iOS DARK — БОНУСЫ И ИСТОРИЯ АДРЕСОВ';
  assert.ok(st.includes(marker), 'должна быть секция темы для Бонусов и Истории адресов');
  const sec = st.slice(st.indexOf(marker));
  assert.ok(sec.includes('#bnMdl') && sec.includes('#histMdl'), 'должны быть стили для #bnMdl и #histMdl');
  assert.ok(sec.includes('align-items:flex-end'), 'окна должны открываться как нижняя шторка');
  assert.ok(sec.includes('26px 26px 0 0'), 'должно быть верхнее скругление шторки 26px');
  assert.ok(sec.includes('#111827') && sec.includes('#182234'), 'должна использоваться палитра Telegram/iOS Dark');
});

test('Telegram / iOS Dark стиль шторок Точек (#ptMdl и #ptAddMdl)', () => {
  const st = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  const marker = 'TELEGRAM / iOS DARK — ТОЧКИ';
  assert.ok(st.includes(marker), 'должна быть секция темы для Точек');
  const sec = st.slice(st.indexOf(marker));
  assert.ok(sec.includes('#ptMdl') && sec.includes('#ptAddMdl'), 'должны быть стили для #ptMdl и #ptAddMdl');
  assert.ok(sec.includes('align-items:flex-end'), 'окна должны открываться как нижняя шторка');
  assert.ok(sec.includes('26px 26px 0 0'), 'должно быть верхнее скругление шторки 26px');
  assert.ok(sec.includes('#111827') && sec.includes('#182234'), 'должна использоваться палитра Telegram/iOS Dark');
});

test('Бонусы #bnMdl: без жёлтой полосы слева, скрыт знак ×, чистые SVG вместо эмодзи', () => {
  const st = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  const marker = 'TELEGRAM / iOS DARK — ПОЛИРОВКА КАЛЬКУЛЯТОРА БОНУСОВ';
  assert.ok(st.includes(marker), 'должна быть секция полировки калькулятора бонусов');
  const sec = st.slice(st.indexOf(marker));
  assert.ok(/#bnList \.bn-c::before\{[^}]*display:none!important/.test(sec), 'жёлтая полоса .bn-c::before должна быть отключена');
  assert.ok(/#bnMdl \.bn-k \.bn-x\{[^}]*display:none!important/.test(sec), 'знак × в строках подкатегорий должен быть скрыт');

  const bnSrc = fs.readFileSync(path.join(ROOT, 'bonus.js'), 'utf8');
  assert.ok(!bnSrc.includes('>📜<'), 'в #bnDocsBtn не должно быть эмодзи свитка');
  assert.ok(!bnSrc.includes('id="bnSumB">📋'), 'в #bnSumB не должно быть эмодзи планшета');
  assert.ok(!bnSrc.includes('id="bnRst">🔄'), 'в #bnRst не должно быть эмодзи стрелок');
});

test('Telegram / iOS Dark стиль Истории накладных и OCR/Камеры', () => {
  const st = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  const marker = 'TELEGRAM / iOS DARK — ИСТОРИЯ НАКЛАДНЫХ И OCR/КАМЕРА';
  assert.ok(st.includes(marker), 'должна быть секция темы для Истории накладных и OCR/Камеры');
  const sec = st.slice(st.indexOf(marker));
  ['#bnDocsMdl', '#ocrSrcMdl', '#ocrBonMdl', '#ocrCatMdl', '#ocrLiveCam'].forEach(sel => {
    assert.ok(sec.includes(sel), 'должен быть стиль для ' + sel);
  });
  assert.ok(sec.includes('26px 26px 0 0'), 'должно быть верхнее скругление шторок 26px');

  const bnSrc = fs.readFileSync(path.join(ROOT, 'bonus.js'), 'utf8');
  assert.ok(!bnSrc.includes('<b>📜 История накладных</b>'), 'в заголовке #bnDocsMdl не должно быть эмодзи свитка');

  const ocrSrc = fs.readFileSync(path.join(ROOT, 'ocr.js'), 'utf8');
  assert.ok(!ocrSrc.includes('<div class="ocr-src-in">📷</div>'), 'в #ocrSrcMdl не должно быть эмодзи камеры');
  assert.ok(!ocrSrc.includes('<span class="pm-ic">📸</span>'), 'в #ocrPickCam не должно быть эмодзи камеры');
  assert.ok(!ocrSrc.includes('<span class="pm-ic">🖼️</span>'), 'в #ocrPickGal не должно быть эмодзи галереи');
});

test('Telegram / iOS Dark стиль карты, #cm, #lgM, #tvMdl и диалогов (без #authMdl)', () => {
  const st = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  const marker = 'TELEGRAM / iOS DARK — КАРТА, МОДАЛКИ, ТАБЛИЦЫ И ДИАЛОГИ';
  assert.ok(st.includes(marker), 'должна быть секция темы для оставшихся окон');
  const sec = st.slice(st.indexOf(marker));
  ['#mapM', '#cm', '#lgM', '#mPick', '#kzMdl', '#noCrewMdl', '#prevMonthMdl', '#tvMdl'].forEach(sel => {
    assert.ok(sec.includes(sel), 'должен быть стиль для ' + sel);
  });
  assert.ok(!sec.includes('#authMdl'), 'секция не должна затрагивать экран входа #authMdl');

  const bnSrc = fs.readFileSync(path.join(ROOT, 'bonus.js'), 'utf8');
  assert.ok(!bnSrc.includes('<div class="cm-i">📅</div>'), 'в #mPick не должно быть эмодзи календаря');

  const authSrc = fs.readFileSync(path.join(ROOT, 'auth.js'), 'utf8');
  assert.ok(!authSrc.includes('<span class="sh-cam">📷</span>'), 'в Профиле не должно быть эмодзи камеры');
  assert.ok(!authSrc.includes('>🚪</span>'), 'в Профиле не должно быть эмодзи двери');

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(!html.includes('🗑️ Очистить историю'), 'в #histMdl не должно быть эмодзи корзины');

  const appSrc = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert.ok(!appSrc.includes('🗑️ Удалить'), 'в #kzMdl не должно быть эмодзи корзины');
});

test('Плавное закрытие шторок (Бонусы, Чат, Точки): shDown, openSheet, closeSheet и bindSheetDrag', () => {
  const st = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.ok(st.includes('@keyframes shBgIn'), 'в style.css должна быть анимация shBgIn');
  assert.ok(st.includes('@keyframes shDown'), 'в style.css должна быть анимация shDown');
  assert.ok(st.includes('.34s cubic-bezier(.22,1,.36,1)'), 'открытие должно быть плавным (340мс ease-out)');
  assert.ok(st.includes('drag-closing'), 'должен поддерживаться класс drag-closing');
  ['#bnMdl.closing', '#chatMdl.closing', '#ptMdl.closing'].forEach(sel => {
    assert.ok(st.includes(sel), 'в style.css должно быть правило ' + sel);
  });

  const uiSrc = fs.readFileSync(path.join(ROOT, 'ui.js'), 'utf8');
  assert.ok(uiSrc.includes('window.openSheet = function'), 'ui.js должен экспортировать window.openSheet');
  assert.ok(uiSrc.includes('window.closeSheet = function'), 'ui.js должен экспортировать window.closeSheet');
  assert.ok(uiSrc.includes('window.bindSheetDrag = function'), 'ui.js должен экспортировать window.bindSheetDrag');
  assert.ok(uiSrc.includes("!el.classList.contains('closing')"), 'isOpen должен учитывать класс closing');
  assert.ok(st.includes('z-index:96!important'), 'у .fab должен быть z-index:96 (под шторками, над дымкой)');
  assert.ok(st.includes('body:has(#bnMdl.open, #chatMdl.open, #ptMdl.open) .fab'), 'док должен оставаться видимым под шторками Бонусы/Чат/Точки');
  assert.ok(uiSrc.includes('KEEP_DOCK.has(el.id)'), 'syncDockNow не должен ставить dock-hide для Бонусов/Чата/Точек');
});

test('Оптимизация открытия чата: без blur/msgPop, кэш сигнатуры и дебаунс перерисовки', () => {
  const st = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.ok(st.includes('#chatMdl .ch-hd') && st.includes('#chatMdl .ch-msg'), 'должны быть правила оптимизации для #chatMdl');
  assert.ok(/#chatMdl \.ch-msg,\s*#dmMdl \.ch-msg\{\s*animation:none!important/.test(st), 'массовая анимация msgPop должна быть отключена в чате');

  const authSrc = fs.readFileSync(path.join(ROOT, 'auth.js'), 'utf8');
  assert.ok(authSrc.includes('_chatRenderSig'), 'в auth.js должен быть кэш сигнатуры рендера чата');
  assert.ok(authSrc.includes('function scheduleChatRender'), 'в auth.js должен быть дебаунс scheduleChatRender');
  assert.ok(/#chatMdl \.ch-box::before,\s*#dmMdl \.ch-box::before\{[^}]*display:block!important/.test(st), 'в чате должна отображаться ручка-чёлка сверху');
});

test('Единые плавные шторки для всех остальных окон (KEEP_DOCK, shUp/shDown)', () => {
  const st = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  const uiSrc = fs.readFileSync(path.join(ROOT, 'ui.js'), 'utf8');
  assert.ok(uiSrc.includes('const KEEP_DOCK = new Set('), 'в ui.js должен быть набор KEEP_DOCK');
  ['#bnSm', '#dmMdl', '#ptAddMdl', '#histMdl', '#profMdl', '#setMdl', '#verChMdl', '#lgM', '#cm', '#mPick', '#bnDocsMdl', '#noCrewMdl', '#prevMonthMdl', '#kzMdl', '#ocrSrcMdl', '#ocrBonMdl', '#ocrCatMdl'].forEach(sel => {
    assert.ok(st.includes(sel + '.open:not(.closing)'), 'должна быть плавная анимация открытия для ' + sel);
    assert.ok(st.includes(sel + '.closing'), 'должна быть плавная анимация закрытия для ' + sel);
  });
});

test('Окно Профиль не закрывается при открытии ЛС, Настроек или отмене выхода', () => {
  const authSrc = fs.readFileSync(path.join(ROOT, 'auth.js'), 'utf8');
  assert.ok(authSrc.includes('g("pmDm").onclick=()=>{openDmChat()};'), '#pmDm не должен закрывать Профиль');
  assert.ok(authSrc.includes('g("pmSet").onclick=()=>{openUserSettings()};'), '#pmSet не должен закрывать Профиль');
  const st = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.ok(/#dmMdl\{[^}]*z-index:270!important[^}]*pointer-events:auto!important/.test(st), '#dmMdl должен открываться поверх #profMdl и быть кликабельным');
  assert.ok(st.includes(':not(#tvMdl):not(#dmMdl)'), '#dmMdl должен быть исключён из body:has(.cm.open)>*:not(...)');
});

test('Свайп настроек #setMdl и плавное закрытие шторок без перезапуска shUp', () => {
  const uiSrc = fs.readFileSync(path.join(ROOT, 'ui.js'), 'utf8');
  assert.ok(uiSrc.includes("overlay.classList.add('sheet-dragging')"), 'bindSheetDrag должен добавлять sheet-dragging');
  assert.ok(uiSrc.includes('requestAnimationFrame(paintDrag)'), 'bindSheetDrag должен батчить кадры через requestAnimationFrame');
  assert.ok(uiSrc.includes("translate3d(0,"), 'bindSheetDrag должен использовать GPU translate3d');
  assert.ok(uiSrc.includes('boxH = box.offsetHeight || 400'), 'высота шторки должна кешироваться один раз в touchstart');
  assert.ok(!uiSrc.includes('sheet-ready-close'), 'цветная подсветка порога sheet-ready-close должна быть убрана');
  assert.ok(uiSrc.includes('.ios-set-body'), 'bindSheetDrag должен пропускать скролл внутри .ios-set-body');

  const authSrc = fs.readFileSync(path.join(ROOT, 'auth.js'), 'utf8');
  assert.ok(authSrc.includes("m.querySelector('.ios-set'), m.querySelector('.ios-set')"), '#setMdl должен ловить свайп за всю верхнюю область .ios-set');

  const st = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.ok(!st.includes('animation:shUp .2s cubic-bezier(.16,1,.3,1)!important;'), 'не должно быть базовых shUp .2s!important, перезапускающих анимацию при drag-closing');
  assert.ok(!st.includes('.sheet-ready-close'), 'цвета чёлки .sheet-ready-close должны быть убраны');
  assert.ok(st.includes('@keyframes shDown{from{transform:translate3d(0,0,0)}to{transform:translate3d(0,100%,0)}}'), 'shDown должен использовать GPU translate3d');
  assert.ok(st.includes('backface-visibility:hidden!important'), 'при свайпе должна быть оптимизация слоя GPU');
  assert.ok(uiSrc.includes('resetStyles(true)'), 'при откате свайпа должен вызываться resetStyles(true) без перезапуска shUp');
  assert.ok(authSrc.includes("m.querySelector('.sheet-b'),m.querySelector('.sheet-b')"), '#profMdl должен ловить свайп за всю верхнюю область .sheet-b');
  assert.ok(st.includes('.drag-closing .bn-b'), 'на .drag-closing .bn-b должно быть animation:none!important');
});

test('bindSheetDrag: обновление onClose, закрытие свайпом, откат без shUp и игнор кнопок/скролла', () => {
  const timers = [];
  let rafQueue = [];
  let nowMs = 1000;
  const makeSheetEl = () => {
    const classes = new Set();
    const listeners = {};
    const styles = {};
    const el = {
      offsetHeight: 400,
      offsetWidth: 360,
      style: {
        setProperty(k, v) { styles[k] = v; },
        removeProperty(k) { delete styles[k]; }
      },
      _styles: styles,
      classList: {
        add: (...cs) => cs.forEach(c => classes.add(c)),
        remove: (...cs) => cs.forEach(c => classes.delete(c)),
        contains: c => classes.has(c),
        toggle: (c, f) => (f === undefined ? (classes.has(c) ? classes.delete(c) : classes.add(c)) : (f ? classes.add(c) : classes.delete(c)))
      },
      addEventListener: (ev, fn) => { listeners[ev] = listeners[ev] || []; listeners[ev].push(fn); },
      emit: (ev, e) => (listeners[ev] || []).forEach(fn => fn(e)),
      querySelector: () => null
    };
    return el;
  };
  const noop = () => {};
  const win = {
    console, Math,
    Date: { now: () => nowMs },
    document: { hidden: false, documentElement: { dataset: {} }, body: createEl('body'), createElement: createEl, getElementById: () => null, addEventListener: noop, removeEventListener: noop, querySelector: () => null, querySelectorAll: () => [] },
    navigator: { userAgent: 'Linux Android', platform: 'Linux', maxTouchPoints: 0 },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    fetch: async () => ({ ok: false }),
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout: noop,
    history: { state: null, pushState: noop, replaceState: noop, back: noop, go: noop },
    NavBack: { push: noop, remove: noop, clear: noop },
    requestAnimationFrame: (fn) => { rafQueue.push(fn); return rafQueue.length; },
    cancelAnimationFrame: () => { rafQueue = []; },
    MutationObserver: function () { return { observe() {}, disconnect() {} }; },
    addEventListener: noop,
    open: noop
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'ui.js'), 'utf8'), ctx, { filename: 'ui.js' });

  const ov = makeSheetEl();
  ov.classList.add('open');
  const box = makeSheetEl();
  let firstClosed = 0, secondClosed = 0;
  win.bindSheetDrag(ov, box, box, () => { firstClosed++; });
  // Повторный вызов (как #cm в askC) должен обновить onClose
  win.bindSheetDrag(ov, box, box, () => { secondClosed++; });

  // 1) Касание внутри .ios-set-body не должно запускать свайп
  box.emit('touchstart', { touches: [{ identifier: 1, clientX: 50, clientY: 100 }], target: { closest: s => s.includes('.ios-set-body') } });
  box.emit('touchmove', { touches: [{ identifier: 1, clientX: 50, clientY: 260 }], cancelable: true, preventDefault: noop });
  box.emit('touchend', { type: 'touchend', changedTouches: [{ identifier: 1, clientX: 50, clientY: 260 }] });
  assert.equal(secondClosed, 0);

  // 2) Откат свайпа: потянул вниз на 40px и отпустил — остаётся открытым с animation:none
  nowMs = 2000;
  box.emit('touchstart', { touches: [{ identifier: 2, clientX: 50, clientY: 100 }], target: { closest: () => false } });
  nowMs = 2060;
  box.emit('touchmove', { touches: [{ identifier: 2, clientX: 50, clientY: 140 }], cancelable: true, preventDefault: noop });
  while (rafQueue.length) rafQueue.shift()();
  assert.equal(ov.classList.contains('sheet-dragging'), true);
  nowMs = 2200;
  box.emit('touchend', { type: 'touchend', changedTouches: [{ identifier: 2, clientX: 50, clientY: 140 }] });
  while (timers.length) timers.shift()();
  assert.equal(ov.classList.contains('open'), true);
  assert.equal(box._styles.animation, 'none', 'после отката animation:none должен сохраняться, чтобы shUp не перезапускался');

  // 3) Свайп вниз > порога закрывает и вызывает ИМЕННО НОВЫЙ onClose
  nowMs = 3000;
  box.emit('touchstart', { touches: [{ identifier: 3, clientX: 50, clientY: 100 }], target: { closest: () => false } });
  nowMs = 3080;
  box.emit('touchmove', { touches: [{ identifier: 3, clientX: 50, clientY: 260 }], cancelable: true, preventDefault: noop });
  nowMs = 3120;
  box.emit('touchend', { type: 'touchend', changedTouches: [{ identifier: 3, clientX: 50, clientY: 260 }] });
  assert.equal(ov.classList.contains('closing'), true);
  while (timers.length) timers.shift()();
  assert.equal(firstClosed, 0, 'старый onClose не должен вызываться');
  assert.equal(secondClosed, 1, 'должен вызываться обновлённый onClose');
  assert.equal(ov.classList.contains('open'), false);
});

test('style.css: пустой контейнер маршрута #o не рисует рамку-полоску под кнопкой «История адресов»', () => {
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.match(css, /ol#l:not\(:empty\),\s*#o:not\(:empty\)\s*\{/, 'в блоке ol#l:not(:empty) селектор #o должен иметь :not(:empty)');
  assert.equal(/\n#o\{/.test(css), false, 'голый селектор #o{ без :not(:empty) рисует тонкую полоску при пустом маршруте');
});

test('ui.js и style.css: TAPVIB игнорирует программный click (NavBack) и чат оптимизирован для плавного открытия', () => {
  const uiSrc = fs.readFileSync(path.join(ROOT, 'ui.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.match(uiSrc, /TAPVIB[\s\S]{0,120}if\s*\(\s*!e\.isTrusted\s*\)\s*return/, 'TAPVIB должен игнорировать программные click');
  assert.match(css, /#chatMdl\s+\.ch-row,\s*#dmMdl\s+\.ch-row,\s*#chatMdl\s+\.ch-list,\s*#dmMdl\s+\.ch-list\s*\{[^}]*contain\s*:\s*layout paint/, 'строки чата должны использовать contain:layout paint');
  assert.equal(/#chatMdl\s+\.ch-row[\s\S]{0,120}content-visibility\s*:\s*auto/.test(css), false, 'content-visibility:auto на .ch-row ломает scrollTop=scrollHeight при открытии шторки');
  assert.equal(/#chatMdl\s+\.ch-box,#dmMdl\s+\.ch-box\{[^}]*animation:shUp\s+\.2s/.test(css), false, 'на #chatMdl .ch-box не должно быть старой animation:shUp .2s');
});

test('style.css: в #lgM у выбранного языка сброшены старая рамка и тень', () => {
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.match(css, /#lgM\s+\.lg-r\s+button\.on\s*\{[^}]*border\s*:\s*none\s*!important[^}]*box-shadow\s*:\s*none\s*!important/, 'у #lgM .lg-r button.on должны быть сброшены border и box-shadow');
  assert.match(css, /#lgM\s+\.lg-r\s+button\.on:last-child\s*\{\s*border-bottom\s*:\s*none\s*!important/, 'у последнего выбранного языка border-bottom должен быть none');
});

test('ui.js и style.css: шторка детализации #bnDet подключена к KEEP_DOCK и анимациям шторок', () => {
  const uiSrc = fs.readFileSync(path.join(ROOT, 'ui.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.match(uiSrc, /KEEP_DOCK[\s\S]{0,120}'bnDet'/, '#bnDet должен быть в KEEP_DOCK');
  assert.ok(css.includes('#bnDet.open:not(.closing)'), 'в style.css должна быть анимация открытия #bnDet');
  assert.ok(css.includes('#bnDet.closing'), 'в style.css должна быть анимация закрытия #bnDet');
});

test('auth.js, index.html и style.css: плавный экран обновления приложения (#updSplash)', () => {
  const authSrc = fs.readFileSync(path.join(ROOT, 'auth.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.ok(authSrc.includes('"updSplash"') && authSrc.includes('EB_UPD_SPLASH') && authSrc.includes('EB_UPD_DONE'), 'auth.js должен показывать #updSplash и передавать флаги EB_UPD_SPLASH/EB_UPD_DONE');
  assert.ok(html.includes('EB_UPD_SPLASH') && html.includes('eb-upd-in'), 'index.html должен обрабатывать EB_UPD_SPLASH и ставить eb-upd-in');
  assert.ok(css.includes('.upd-splash') && css.includes('html.eb-upd-in'), 'style.css должен содержать стили .upd-splash и html.eb-upd-in');
});
