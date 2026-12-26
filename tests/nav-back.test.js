'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createNavBack } = require('../storage.js');

function createMockWindow() {
  const historyStack = [{ idx: 0, state: null }];
  let cursor = 0;
  let popHandler = null;
  const goCalls = [];

  const win = {
    location: { href: 'https://eurobaza.web.app/' },
    addEventListener(type, fn) {
      if (type === 'popstate') popHandler = fn;
    },
    history: {
      get state() {
        return historyStack[cursor] ? historyStack[cursor].state : null;
      },
      pushState(state) {
        historyStack.splice(cursor + 1);
        historyStack.push({ idx: cursor + 1, state });
        cursor = historyStack.length - 1;
      },
      go(delta) {
        goCalls.push(delta);
        cursor = Math.max(0, Math.min(historyStack.length - 1, cursor + delta));
        if (popHandler) popHandler({ state: win.history.state, stopImmediatePropagation() {} });
      },
      back() {
        win.history.go(-1);
      }
    },
    triggerBack() {
      if (cursor > 0) cursor--;
      if (popHandler) popHandler({ state: win.history.state, stopImmediatePropagation() {} });
    },
    get goCalls() { return goCalls; },
    get cursor() { return cursor; }
  };

  return win;
}

test('NavBack: сценарий бонусы -> архив итогов -> детали месяца закрывается по одному шагу', () => {
  const win = createMockWindow();
  const nb = createNavBack(win);
  const closed = [];

  nb.push('mdl:bnMdl', () => closed.push('bnMdl'));
  nb.push('mdl:bnSm', () => closed.push('bnSm'));
  nb.push('bon:detail', () => closed.push('detail'));

  assert.equal(nb.size(), 3);
  win.triggerBack();
  assert.deepEqual(closed, ['detail']);
  assert.equal(nb.size(), 2);

  win.triggerBack();
  assert.deepEqual(closed, ['detail', 'bnSm']);
  assert.equal(nb.size(), 1);

  win.triggerBack();
  assert.deepEqual(closed, ['detail', 'bnSm', 'bnMdl']);
  assert.equal(nb.size(), 0);
});

test('NavBack: повторный push того же id не плодит записи в history', () => {
  const win = createMockWindow();
  const nb = createNavBack(win);
  const closed = [];

  nb.push('bon:detail', () => closed.push('first'));
  const cursorAfterFirst = win.cursor;
  nb.push('bon:detail', () => closed.push('second'));
  assert.equal(win.cursor, cursorAfterFirst);

  win.triggerBack();
  assert.deepEqual(closed, ['second']);
  assert.equal(nb.size(), 0);
});

test('NavBack: вложенность с tvMdl и диалогом cm', () => {
  const win = createMockWindow();
  const nb = createNavBack(win);
  const closed = [];

  nb.push('mdl:bnMdl', () => closed.push('bnMdl'));
  nb.push('tvMdl', () => closed.push('tvMdl'));
  nb.push('mdl:cm', () => closed.push('cm'));

  win.triggerBack();
  win.triggerBack();
  win.triggerBack();
  assert.deepEqual(closed, ['cm', 'tvMdl', 'bnMdl']);
});

test('NavBack: ручное закрытие крестиком вызывает history.go(-1) и не закрывает нижнее окно', async () => {
  const win = createMockWindow();
  const nb = createNavBack(win);
  const closed = [];

  nb.push('mdl:bnMdl', () => closed.push('bnMdl'));
  nb.push('mdl:bnSm', () => closed.push('bnSm'));

  nb.remove('mdl:bnSm');
  await new Promise(r => setTimeout(r, 15));

  assert.deepEqual(win.goCalls, [-1]);
  assert.deepEqual(closed, []);
  assert.equal(nb.size(), 1);
});

test('NavBack: одновременное закрытие 2 окон схлопывается в один history.go(-2)', async () => {
  const win = createMockWindow();
  const nb = createNavBack(win);
  const closed = [];

  nb.push('mdl:bnMdl', () => closed.push('bnMdl'));
  nb.push('mdl:bnSm', () => closed.push('bnSm'));

  nb.remove('mdl:bnSm');
  nb.remove('mdl:bnMdl');
  await new Promise(r => setTimeout(r, 15));

  assert.deepEqual(win.goCalls, [-2]);
  assert.deepEqual(closed, []);
  assert.equal(nb.size(), 0);
});

test('NavBack: setGuard блокирует закрытие, а setEmptyHandler срабатывает на пустом стеке', () => {
  const win = createMockWindow();
  const nb = createNavBack(win);
  let emptyCalled = 0;
  let closed = false;
  let guarded = true;

  nb.setGuard(() => guarded);
  nb.setEmptyHandler(() => { emptyCalled++; });
  nb.push('mdl:bnMdl', () => { closed = true; });

  win.triggerBack();
  assert.equal(closed, false);
  assert.equal(emptyCalled, 0);

  guarded = false;
  win.triggerBack();
  assert.equal(closed, true);
  assert.equal(emptyCalled, 0);

  win.triggerBack();
  assert.equal(emptyCalled, 1);
});

test('Статическая проверка: в app.js, bonus.js, map.js, table-viewer.js нет разрозненных popstate-слушателей', () => {
  const root = path.resolve(__dirname, '..');
  for (const file of ['app.js', 'bonus.js', 'map.js', 'table-viewer.js']) {
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    assert.equal(
      /addEventListener\(\s*['"]popstate['"]/.test(src),
      false,
      `В ${file} остался старый addEventListener('popstate')`
    );
  }
});

test('NavBack.suspend() отменяет отложенный history.go(-1) после remove()', async () => {
  const win = createMockWindow();
  const nb = createNavBack(win);

  nb.push('mdl:profMdl', () => {});
  nb.remove('mdl:profMdl');
  nb.suspend();
  await new Promise(r => setTimeout(r, 15));

  assert.deepEqual(win.goCalls, []);
});

test('Переход в админку: pmAdm вызывает NavBack.suspend(), а admin.html ждёт DOMContentLoaded', () => {
  const root = path.resolve(__dirname, '..');
  const authSrc = fs.readFileSync(path.join(root, 'auth.js'), 'utf8');
  assert.ok(
    authSrc.includes('g("pmAdm").onclick=()=>{if(window.NavBack&&window.NavBack.suspend)window.NavBack.suspend();location.replace("admin.html")}'),
    'pmAdm должен вызывать NavBack.suspend() и не вызывать close() перед location.replace("admin.html")'
  );
  const adminHtml = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
  assert.ok(adminHtml.includes("addEventListener('DOMContentLoaded', bindEmpty"), 'admin.html должен вешать setEmptyHandler в DOMContentLoaded');
  assert.equal(adminHtml.includes('_admSkipBack'), false, 'В admin.html не должно оставаться старого _admSkipBack');
});
