const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function loadTableViewer() {
  const win = {
    console,
    Blob,
    TextEncoder,
    Uint8Array,
    DataView,
    ArrayBuffer,
    navigator: {},
    history: { pushState() {}, back() {} },
    addEventListener() {},
    document: { getElementById: () => null, createElement: () => ({ style: {}, classList: { add() {}, remove() {} } }) },
    localStorage: { getItem: () => 'ru' }
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'table-viewer.js'), 'utf8'), ctx, { filename: 'table-viewer.js' });
  return ctx.window.TableViewer;
}

const TV = loadTableViewer();

test('table-viewer.js: renderRowsHtml экранирует XSS, рендерит метки табеля и объединяет колонки', () => {
  const emptyHtml = TV.renderRowsHtml([], false, [], 5, null, 'Пусто');
  assert.ok(emptyHtml.includes('Пусто'));

  const html = TV.renderRowsHtml(
    [
      ['BB', '<script>alert(1)</script>', '✕', '✓', 'В', 1500],
      ['BB', 'Иван', '', '', '', 2500]
    ],
    true
  );
  assert.ok(!html.includes('<script>'), 'HTML-теги должны экранироваться');
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('rowspan="2"'), 'Одинаковые значения в первой колонке должны сливаться через rowspan');
  assert.ok(html.includes('✕') && html.includes('✓') && html.includes('В'));
});

test('table-viewer.js: createXlsxBlob создаёт валидный бинарный XLSX/ZIP с обязательными XML-файлами', async () => {
  const blob = TV._test.createXlsxBlob(
    [
      ['Экипаж', 'Водитель', 'Кол-во', 'Сумма'],
      ['BB', 'Вазген', 3, 4500],
      ['BB', 'Армен', 2, 3000],
      ['ИТОГО', '', 5, 7500]
    ],
    true,
    true
  );
  assert.ok(blob instanceof Blob);
  const buf = Buffer.from(await blob.arrayBuffer());
  // Сигнатура локального заголовка ZIP: PK\x03\x04
  assert.equal(buf[0], 0x50);
  assert.equal(buf[1], 0x4b);
  assert.equal(buf[2], 0x03);
  assert.equal(buf[3], 0x04);

  const text = buf.toString('utf8');
  assert.ok(text.includes('[Content_Types].xml'));
  assert.ok(text.includes('xl/workbook.xml'));
  assert.ok(text.includes('xl/styles.xml'));
  assert.ok(text.includes('xl/worksheets/sheet1.xml'));
  assert.ok(text.includes('Вазген'));
  assert.ok(text.includes('7500'));
});

test('table-viewer.js: translitPersonName переводит кириллические имена на hy и en без искажения кодов', () => {
  const hy = TV._test.translitPersonName('Вазген', 'hy');
  const en = TV._test.translitPersonName('Вазген', 'en');
  assert.ok(hy && hy !== 'Вазген');
  assert.equal(en, 'Vazgen');
  assert.equal(TV._test.translitPersonName('BB', 'en'), 'BB');
});
