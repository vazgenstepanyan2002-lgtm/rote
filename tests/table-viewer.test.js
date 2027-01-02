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

test('table-viewer.js (B-26): дробные числа в XLSX используют дробный формат, а не округление #,##0', async () => {
  const blob = TV._test.createXlsxBlob(
    [
      ['Категория', 'Позиция мебели', 'Кол-во (шт)', 'Сумма (֏)'],
      ['Шкафы', '3 двери', 0.5, 500],
      ['Шкафы', '4 двери', 1.25, 1875],
      ['ИТОГО', '', 1.75, 2375]
    ],
    true,
    false
  );
  const text = Buffer.from(await blob.arrayBuffer()).toString('utf8');
  assert.ok(text.includes('numFmtId="164"'), 'Должен присутствовать кастомный дробный формат');
  assert.ok(text.includes('formatCode="#,##0.###"'), 'Формат должен сохранять до 3 знаков после запятой');
  assert.ok(text.includes('s="18"><v>0.5</v>'), 'Обычная дробная ячейка 0.5 использует дробный стиль s=18');
  assert.ok(text.includes('s="18"><v>1.25</v>'), 'Обычная дробная ячейка 1.25 использует дробный стиль s=18');
  assert.ok(text.includes('s="19"><v>1.75</v>'), 'Итоговая дробная ячейка 1.75 использует дробный стиль s=19');
  assert.ok(text.includes('s="14"><v>500</v>'), 'Целое число 500 остаётся на целочисленном стиле s=14');
  assert.ok(text.includes('s="15"><v>2375</v>'), 'Целый итог 2375 остаётся на целочисленном стиле s=15');
});

test('table-viewer.js (B-26): printTable использует язык таблицы и корректный флаг ошибки toast', () => {
  const mkEnv = (opts = {}) => {
    let writtenHtml = '';
    const toasts = [];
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
      setTimeout: () => 0,
      getLang: () => 'ru',
      Adm: opts.isAdm ? {} : undefined,
      toast: (msg, type) => toasts.push({ msg, type }),
      localStorage: { getItem: () => opts.savedExcelLang || null },
      document: {
        getElementById: () => null,
        body: { appendChild() {} },
        createElement: () => ({
          style: {},
          remove() {},
          contentDocument: opts.noDoc ? null : {
            open() {},
            write(h) { writtenHtml = h; },
            close() {}
          },
          contentWindow: opts.noDoc ? null : {
            addEventListener() {},
            focus() {},
            print() {}
          }
        })
      }
    };
    win.window = win;
    const ctx = vm.createContext(win);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'table-viewer.js'), 'utf8'), ctx, { filename: 'table-viewer.js' });
    return { TV: ctx.window.TableViewer, getHtml: () => writtenHtml, toasts };
  };

  // Язык таблицы по умолчанию (при пустом localStorage и getLang()='ru') -> 'hy'
  const envHy = mkEnv();
  envHy.TV._test.printTable({ title: 'Test', headers: ['A'], rows: [['1']] });
  assert.ok(envHy.getHtml().includes('<html lang="hy">'));
  assert.ok(envHy.getHtml().includes('Տպման ամսաթիվը՝'));

  // Явно переданный язык таблицы 'en' перекрывает getLang()='ru'
  const envEn = mkEnv({ savedExcelLang: 'ru' });
  envEn.TV._test.printTable({ title: 'Test', headers: ['A'], rows: [['1']], lang: 'en' });
  assert.ok(envEn.getHtml().includes('<html lang="en">'));
  assert.ok(envEn.getHtml().includes('Print date:'));

  // Ошибка печати в основном приложении -> toast(..., 'err'), в админке -> toast(..., true)
  const envAppErr = mkEnv({ noDoc: true, isAdm: false });
  envAppErr.TV._test.printTable({ title: 'Test', headers: ['A'], rows: [['1']] });
  assert.equal(envAppErr.toasts[0].type, 'err');

  const envAdmErr = mkEnv({ noDoc: true, isAdm: true });
  envAdmErr.TV._test.printTable({ title: 'Test', headers: ['A'], rows: [['1']] });
  assert.equal(envAdmErr.toasts[0].type, true);
});

test('table-viewer.js (B-26): trExcelVal переводит «Экипаж BB · Текущий месяц» сохраняя код экипажа', () => {
  const win = {
    console, Blob, TextEncoder, Uint8Array, DataView, ArrayBuffer,
    navigator: {},
    history: { pushState() {}, back() {} },
    addEventListener() {},
    document: { getElementById: () => null, createElement: () => ({ style: {} }) },
    localStorage: { getItem: () => 'hy' },
    i18nTranslateText: (s, l) => {
      if (s === 'Текущий месяц' && l === 'hy') return 'Ընթացիկ ամիս';
      if (s === 'Текущий месяц' && l === 'en') return 'Current month';
      return s;
    }
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'table-viewer.js'), 'utf8'), ctx, { filename: 'table-viewer.js' });
  const tr = ctx.window.TableViewer._test.trExcelVal;
  assert.equal(tr('Экипаж BB · Текущий месяц', 'hy', false, false), 'Անձնակազմ BB · Ընթացիկ ամիս');
  assert.equal(tr('Экипаж BB · Текущий месяц', 'en', false, false), 'Crew BB · Current month');
  assert.equal(tr('Экипаж BB · Текущий месяц', 'ru', false, false), 'Экипаж BB · Текущий месяц');
});

test('table-viewer: createMultiXlsxBlob создаёт 3 листа и sanitizeSheetName защищает имена', async () => {
  const win = {
    console, Blob, TextEncoder, Uint8Array, DataView, ArrayBuffer,
    navigator: {},
    history: { pushState() {}, back() {} },
    addEventListener() {},
    document: { getElementById: () => null, createElement: () => ({ style: {} }) },
    localStorage: { getItem: () => 'ru' }
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'table-viewer.js'), 'utf8'), ctx, { filename: 'table-viewer.js' });
  const { createMultiXlsxBlob, sanitizeSheetName } = ctx.window.TableViewer._test;

  const used = new Set();
  const n1 = sanitizeSheetName('Итоги/2026:12*?', used);
  const n2 = sanitizeSheetName('Итоги/2026:12*?', used);
  const nLong = sanitizeSheetName('Очень длинное название листа для книги Excel 2026', used);
  assert.equal(n1.includes('/'), false);
  assert.notEqual(n1, n2);
  assert.ok(nLong.length <= 31);

  const blob = createMultiXlsxBlob([
    { name: 'Итоги', allRows: [['Кат', 'Сумма'], ['ИТОГО', 100]], hasTotal: true },
    { name: 'Товары', allRows: [['Товар', 'Кол-во'], ['Стол', 2]], hasTotal: false },
    { name: 'Накладные', allRows: [['№', 'Товар'], ['101', 'Стол']], hasTotal: false }
  ]);
  const text = Buffer.from(await blob.arrayBuffer()).toString('utf8');
  assert.ok(text.includes('xl/worksheets/sheet1.xml'));
  assert.ok(text.includes('xl/worksheets/sheet2.xml'));
  assert.ok(text.includes('xl/worksheets/sheet3.xml'));
  assert.ok(text.includes('name="Итоги"'));
  assert.ok(text.includes('name="Товары"'));
  assert.ok(text.includes('name="Накладные"'));
  assert.ok(text.includes('Target="worksheets/sheet3.xml"'));
  assert.ok(text.includes('PartName="/xl/worksheets/sheet3.xml"'));
});

test('table-viewer: buildDocsSheets группирует товары, ручные правки и накладные по дням', async () => {
  const win = {
    console, Blob, TextEncoder, Uint8Array, DataView, ArrayBuffer,
    navigator: {},
    history: { pushState() {}, back() {} },
    addEventListener() {},
    document: { getElementById: () => null, createElement: () => ({ style: {} }) },
    localStorage: { getItem: () => 'ru' },
    EB_CATALOG: {
      CATEGORIES: [
        { pk: 'other', ru: 'Другое', hy: 'Այլ', en: 'Other', subs: [{ sk: 'g', ru: 'Матрас', hy: 'Ներքնակ', en: 'Mattress' }] },
        { pk: 'beds', ru: 'Кровати', hy: 'Մահճակալներ', en: 'Beds', subs: [{ sk: 'single', ru: 'Односпальная', hy: 'Մեկտեղանի', en: 'Single' }] }
      ],
      OCR_CAT_NAMES: { 'beds_single': 'Кровати · Односпальная', 'other_g': 'Другое · Матрас' },
      getTariff: code => code === 'beds_single' ? { p1: 1000, p2: 1500 } : { p1: 500, p2: 700 }
    }
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'table-viewer.js'), 'utf8'), ctx, { filename: 'table-viewer.js' });
  const build = ctx.window.TableViewer.buildDocsSheets;
  const tr = ctx.window.TableViewer._test.trExcelVal;

  assert.equal(build(null).length, 0);
  assert.equal(build({}).length, 0);

  // Проверка точных переводов заголовков и категорий из EB_CATALOG
  assert.equal(tr('Категория / Товар', 'hy'), 'Կատեգորիա / Ապրանք');
  assert.equal(tr('Зона', 'hy'), 'Գոտի');
  assert.equal(tr('Накладная', 'en'), 'Invoice');
  assert.equal(tr('Адрес', 'hy'), 'Հասցե');
  assert.equal(tr('Телефон', 'en'), 'Phone');
  assert.equal(tr('✏️ Вручную · 14:15', 'hy'), '✏️ Ձեռքով · 14:15');
  assert.equal(tr('Другое · Матрас', 'hy'), 'Այլ · Ներքնակ');
  assert.equal(tr('1) Кровати · Односпальная\n2) Другое · Матрас', 'hy'), '1) Մահճակալներ · Մեկտեղանի\n2) Այլ · Ներքնակ');

  const t1 = new Date(2026, 11, 10, 10, 30).getTime();
  const t2 = new Date(2026, 11, 10, 15, 0).getTime();
  const sheets = build({
    d1: { t: t1, doc: '101', z: 1, by: 'Арам', addr: 'Երևան, Աբովյան 15', phone: '099 11 22 33', qty: 3, sum: 2500, it: [{ n: 'Кровать Луна', c: 'beds_single', q: 2 }, { n: 'Матрас Стандарт', c: 'other_g', q: 1 }] },
    d2: { t: t2, doc: '102', z: 1, by: 'Вазген', qty: 1, sum: 1000, it: [{ n: 'Кровать Луна', c: 'beds_single', q: 1 }] },
    d3: { t: t2 + 60000, m: 'man', z: 2, by: 'Вазген', qty: 1, sum: 1500, p: { beds_single_2: 1 } }
  });
  assert.equal(sheets.length, 2);
  assert.equal(sheets[0].name, 'Товары');
  assert.equal(sheets[1].name, 'Накладные');
  assert.equal(sheets[1].mergeCols, null, 'В Накладных 1 накладная = 1 строка без вертикального merge');
  // В «Товары»: категории в порядке EB_CATALOG (other раньше beds), есть колонка «Накладная»
  const idxOther = sheets[0].rows.findIndex(r => r[0] === 'Другое · Матрас' && r[3] === 1 && r[5] === 500);
  const idxBeds = sheets[0].rows.findIndex(r => r[0] === 'Кровати · Односпальная' && r[3] === 3 && r[5] === 3000);
  assert.ok(idxOther !== -1 && idxBeds !== -1 && idxOther < idxBeds, 'порядок категорий должен совпадать с EB_CATALOG.CATEGORIES');
  assert.ok(sheets[0].rows.some(r => r[0].includes('Кровать Луна') && r[1] === '№ 101' && r[3] === 3 && r[5] === 3000));
  assert.ok(sheets[0].rows.some(r => r[0].includes('Кровать Луна') && r[1] === '№ 102' && r[3] === 3 && r[5] === 3000));
  assert.ok(sheets[0].rows.some(r => r[0].includes('Матрас Стандарт') && r[1] === '№ 101' && r[3] === 1 && r[5] === 500));
  assert.ok(sheets[0].rows.some(r => r[0] === '✏️ Вручную' && r[3] === 1 && r[5] === 1500));
  assert.equal(sheets[0].totalRow[3], 5);
  assert.equal(sheets[0].totalRow[5], 5000);
  // В «Накладные»: 1 накладная = 1 строка (оба товара в одной ячейке через \n)
  const r101 = sheets[1].rows.filter(r => r[0].includes('№ 101'));
  assert.equal(r101.length, 1, 'Накладная № 101 с 2 товарами должна занимать ровно 1 строку');
  assert.ok(!r101[0][0].includes('10:30'), 'Время должно быть убрано из ячейки номера накладной');
  assert.ok(r101[0][0].includes('Երևան, Աբովյան 15'), 'Адрес должен быть внутри ячейки с номером накладной');
  assert.ok(r101[0][0].includes('099 11 22 33'), 'Телефон должен быть внутри ячейки с номером накладной');
  assert.ok(r101[0][1].includes('1) Кровать Луна') && r101[0][1].includes('2) Матрас Стандарт'), 'Оба товара должны быть перечислены в одной ячейке');
  assert.equal(r101[0][5], 3, 'Итоговое кол-во накладной № 101');
  assert.equal(r101[0][6], 2500, 'Итоговая сумма накладной № 101');
  assert.ok(sheets[1].rows.some(r => r[0].includes('№ 102') && r[1] === 'Кровать Луна' && r[4] === 'Вазген'));
  assert.ok(sheets[1].rows.some(r => r[0].includes('✏️ Вручную') && r[3] === 'Район'));
  // Цвета «Товары» совпадают с «Накладные», centerCols, maxColWidths, отдельные ячейки ссылок и объединение блока товара
  assert.equal(sheets[0].rowTypes[idxOther], 'cat');
  assert.equal(sheets[0].rowTypes[idxOther + 1], '');
  assert.ok(sheets[0].maxColWidths && sheets[0].maxColWidths[0] === 46);
  assert.ok(sheets[1].maxColWidths && sheets[1].maxColWidths[1] === 68);
  assert.deepEqual(Array.from(sheets[0].centerCols), [2]);
  assert.deepEqual(Array.from(sheets[0].mergeCols), [0, 2, 3, 4, 5]);
  assert.ok(Array.isArray(sheets[0].links) && sheets[0].links.length === 3);

  const html = ctx.window.TableViewer.renderRowsHtml(sheets[0].rows, false, sheets[0].rowTypes, 6, sheets[0].mergeCols, 'Пусто', 1, [2], sheets[0].rowGroupKeys);
  assert.ok(html.includes('rowspan="2"') && html.includes('data-tvdoc="101"') && html.includes('data-tvdoc="102"'));

  const docHtml = ctx.window.TableViewer.renderRowsHtml(sheets[1].rows, false, sheets[1].rowTypes, 7, sheets[1].mergeCols, 'Пусто', -1, sheets[1].centerCols, null);
  assert.ok(docHtml.includes('font-size:10px'), 'Адрес и телефон должны рендериться маленьким компактным шрифтом');
  assert.ok(docHtml.includes('#38bdf8') && docHtml.includes('text-align:center'), 'Номер накладной должен быть по центру сине-голубым цветом');
  assert.ok(docHtml.includes('<b style="color:#38bdf8">1) </b>Кровать Луна') && docHtml.includes('margin-top:4px;') && docHtml.includes('<b style="color:#38bdf8">2) </b>Матрас Стандарт'), 'Товары одной накладной идут с отступом и сине-голубой нумерацией');

  const multiBlob = ctx.window.TableViewer._test.createMultiXlsxBlob([
    {
      name: 'Товары',
      allRows: [sheets[0].headers, ...sheets[0].rows, sheets[0].totalRow],
      hasTotal: true,
      rowTypes: sheets[0].rowTypes,
      mergeCols: sheets[0].mergeCols,
      rowGroupKeys: sheets[0].rowGroupKeys,
      maxColWidths: sheets[0].maxColWidths,
      centerCols: sheets[0].centerCols,
      blockStyle: sheets[0].blockStyle,
      links: sheets[0].links.map(lk => ({ ...lk, targetSheetIdx: 1 }))
    },
    {
      name: 'Накладные',
      allRows: [sheets[1].headers, ...sheets[1].rows, sheets[1].totalRow],
      hasTotal: true,
      rowTypes: sheets[1].rowTypes,
      mergeCols: sheets[1].mergeCols,
      maxColWidths: sheets[1].maxColWidths,
      blockStyle: sheets[1].blockStyle
    }
  ]);
  assert.ok(multiBlob && multiBlob.size > 0);
  assert.equal(sheets[0].blockStyle, true);
  assert.equal(sheets[1].blockStyle, true);
  const multiText = Buffer.from(await multiBlob.arrayBuffer()).toString('utf8');
  assert.ok(multiText.includes('display="№ 101"'), 'для № 101 должна быть отдельная гиперссылка');
  assert.ok(multiText.includes('display="№ 102"'), 'для № 102 должна быть отдельная гиперссылка');
  assert.ok(multiText.includes('FFE2E8F0'), 'в styles.xml должен быть цвет зебры #E2E8F0');
  assert.ok(multiText.includes('style="medium"'), 'в styles.xml должна быть жирная граница medium между блоками');
});
