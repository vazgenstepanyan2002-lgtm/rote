const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function loadUiWithPerms({ lang = 'ru', lsPerms = '', winPerms = undefined } = {}) {
  const byId = new Map();
  const makeEl = (tag) => {
    const attrs = {};
    const classes = new Set();
    const el = {
      tagName: String(tag || 'div').toUpperCase(),
      id: '',
      className: '',
      innerHTML: '',
      children: [],
      parentNode: null,
      style: { cssText: '' },
      classList: {
        add(c) { classes.add(c); },
        remove(c) { classes.delete(c); },
        toggle(c, f) { if (f === undefined) { if (classes.has(c)) classes.delete(c); else classes.add(c); } else if (f) classes.add(c); else classes.delete(c); },
        contains(c) { return classes.has(c); }
      },
      setAttribute(k, v) { attrs[k] = String(v); },
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
      appendChild(child) {
        child.parentNode = this;
        this.children.push(child);
        if (child.id) byId.set(child.id, child);
        return child;
      },
      remove() {
        if (this.id) byId.delete(this.id);
        this.parentNode = null;
      },
      querySelector(sel) {
        if (sel === '.perm-deny-ok') return { onclick: null };
        return null;
      }
    };
    return el;
  };
  const body = makeEl('body');
  const ctx = {
    window: {
      addEventListener() {},
      getLang: () => lang,
      _userPerms: winPerms
    },
    document: {
      documentElement: makeEl('html'),
      body,
      createElement: makeEl,
      getElementById: (id) => byId.get(id) || null,
      querySelectorAll: () => [],
      addEventListener() {}
    },
    localStorage: {
      getItem: (k) => (k === 'USER_PERMS' ? lsPerms : null),
      setItem() {},
      removeItem() {}
    },
    MutationObserver: class { observe() {} },
    requestAnimationFrame: (fn) => fn(),
    getComputedStyle: () => ({ display: 'none', visibility: 'hidden', opacity: '0' }),
    setTimeout,
    clearTimeout
  };
  ctx.window.window = ctx.window;
  ctx.window.document = ctx.document;
  ctx.window.localStorage = ctx.localStorage;
  const src = fs.readFileSync(path.join(ROOT, 'ui.js'), 'utf8');
  vm.runInNewContext(src, ctx, { filename: 'ui.js' });
  return { ctx, byId };
}

test('checkUserPerm разрешает функции при отсутствии запретов', () => {
  const { ctx, byId } = loadUiWithPerms();
  assert.equal(ctx.window.checkUserPerm('bon_save'), true);
  assert.equal(ctx.window.checkUserPerm(''), true);
  assert.equal(byId.get('permDenyMdl'), undefined);
});

test('checkUserPerm блокирует запрещённую функцию из _userPerms и показывает уведомление', () => {
  const { ctx, byId } = loadUiWithPerms({ winPerms: { bon_save: true, chat: false } });
  assert.equal(ctx.window.checkUserPerm('chat'), true);
  assert.equal(ctx.window.checkUserPerm('bon_save'), false);
  const mdl = byId.get('permDenyMdl');
  assert.ok(mdl);
  assert.match(mdl.innerHTML, /Доступ ограничен/);
});

test('checkUserPerm читает localStorage в офлайне и переносит битый JSON без сбоя', () => {
  const okRes = loadUiWithPerms({ lang: 'hy', lsPerms: JSON.stringify({ ocr_cam: true }) });
  assert.equal(okRes.ctx.window.checkUserPerm('ocr_cam'), false);
  assert.match(okRes.byId.get('permDenyMdl').innerHTML, /Մուտքը սահմանափակված է/);

  const badRes = loadUiWithPerms({ lang: 'en', lsPerms: '{bad-json' });
  assert.equal(badRes.ctx.window.checkUserPerm('ocr_cam'), true);
});

test('openBon показывает уведомление при клике (Event в noPush), но молчит при noPush===true', () => {
  const src = fs.readFileSync(path.join(ROOT, 'bonus.js'), 'utf8');
  assert.match(src, /function openBon\(noPush\)\{\s*if\(noPush===true\)/);
});

test('уведомление о запрете не скрывает нижний док-бар и отключает pointerEvents при закрытии', () => {
  const { ctx, byId } = loadUiWithPerms({ winPerms: { chat: true } });
  assert.equal(ctx.window.checkUserPerm('chat'), false);
  const mdl = byId.get('permDenyMdl');
  assert.ok(mdl);
  assert.equal(mdl.getAttribute('role'), null);
  assert.equal(ctx.document.body.classList.contains('dock-hide'), false);
  const uiSrc = fs.readFileSync(path.join(ROOT, 'ui.js'), 'utf8');
  assert.match(uiSrc, /ov\.style\.pointerEvents\s*=\s*['"]none['"]/);
});
