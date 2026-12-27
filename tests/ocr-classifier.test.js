const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function loadOcrClassifier() {
  const sandbox = { window: { OCR_CLASSIFIER_ONLY: true }, console };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'catalog.js'), 'utf8'), sandbox, { filename: 'catalog.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'ocr.js'), 'utf8'), sandbox, { filename: 'ocr.js' });
  return {
    classify: sandbox.window.ocrClassifyByCode,
    fixName: sandbox.window.ocrFixName,
    catalog: sandbox.window.EB_CATALOG,
    utils: sandbox.window.OCR_UTILS
  };
}

const { classify, fixName, catalog, utils } = loadOcrClassifier();

test('OCR: игнорирование доставки и сборки (HY + RU + падежи и опечатки OCR)', () => {
  const ignored = [
    'Տեղափոխություն Երևան',
    'Առաքում մարզ',
    'Հավաքում',
    'Կահույքի հավաքում',
    'Հավաքման ծառայություն',
    'Կահույք հավաքել',
    'Հավակում',
    'Հավագում',
    'Հավաքոիմ',
    'Հավաքամ',
    'Հավաքռւմ',
    'Հավաքու',
    'Մոնտաժ',
    'Տեղադրում',
    'Բարձրացում',
    'Доставка и сборка',
    'Сборка',
    'Сборка мебели',
    'Сборки',
    'Монтаж мебели',
    'Установка',
    'Перевозка мебели'
  ];
  for (const s of ignored) {
    const r = classify(s);
    assert.equal(r.ignore, true, `Должен игнорироваться: ${s}`);
    assert.equal(r.code, '');
  }

  // Комплекты мебели (հավաքածու) НЕ должны блокироваться фильтром сборки
  assert.equal(classify('Հավաքածու Յալթա մոխրագույն').ignore, false);
  assert.equal(classify('Հավաքածու Յալթա մոխրագույն').code, 'sofas_c');
  assert.equal(classify('Ննջասենյակի հավաքածու մանկական սպիտակ').ignore, false);
  assert.equal(classify('Ննջասենյակի հավաքածու մանկական սպիտակ').code, 'bedroom_a');
});

test('OCR: недавние регрессионные фиксы (արդուկի սեղան, տակդիր, ջահ)', () => {
  assert.equal(classify('Արդուկի սեղան').code, 'other_d');
  assert.equal(classify('Հյուրասրահի տակդիր 1.8մ').code, 'living_b');
  assert.equal(classify('Հյուրասրահի տակդիր 1.5մ').code, 'living_a');
  assert.equal(classify('Տակդիր հեռուստացույցի').code, 'other_k');
  assert.equal(classify('Ջահ 8 մոմ').code, 'other_f');

  const fixedChandelier = fixName('Զահ 6 մոմ');
  assert.equal(fixedChandelier, 'Ջահ 6 մոմ');
  assert.equal(classify(fixedChandelier).code, 'other_f');
});

test('OCR: шкафы (Форте, 2 м, 1 дверь, 6 дверей, угловой)', () => {
  assert.equal(classify('Պահարան Ֆորտե').code, 'wardrobe_c');
  assert.equal(classify('Шкаф 2 м').code, 'wardrobe_d');
  assert.equal(classify('Պահարան 1 դուռ').code, 'other_f');
  assert.equal(classify('Պահարան 6 դուռ').code, 'wardrobe_e');
  assert.equal(classify('Шкаф угловой').code, 'wardrobe_a');
});

test('OCR: прихожие и ресепшен (Тор прямой vs угловой, размер)', () => {
  assert.equal(classify('Նախասրահ Տոռ').code, 'recep_a');
  assert.equal(classify('Նախասրահ Տոռ անկյունային').code, 'recep_b');
  const fixedTor = fixName('Ընդունարանի կ Տոո');
  assert.equal(fixedTor, 'Ընդունարանի կ. Տոռ');
  assert.equal(classify(fixedTor).code, 'recep_a');
  assert.equal(classify('Прихожая Мальвина 120 см').code, 'recep_a');
});

test('OCR: спальни (0,9*2, количество дверей, модели)', () => {
  assert.equal(classify('Ննջասենյակ Տոսկանա 0,9*2').code, 'bedroom_g');
  assert.equal(classify('Ննջասենյակ 3 դուռ առանց կոմոդ').code, 'bedroom_b');
  assert.equal(classify('Ննջասենյակ 3 դուռ').code, 'bedroom_c');
  assert.equal(classify('Ննջասենյակ 6 դուռ').code, 'bedroom_f');
  assert.equal(classify('Спальня 2 двери').code, 'bedroom_a');
  assert.equal(classify('Ննջասենյակ Ռաֆայել 180').code, 'bedroom_d');
});

test('OCR: мягкая мебель, кухни, цвета и исправление опечаток', () => {
  assert.equal(classify('Բազմոց + 2 բազկաթոռ').code, 'sofas_c');

  const fixedKitchen = fixName('Խոհանոց Կերապատրա 2.4մ');
  assert.equal(fixedKitchen, 'Խոհանոց Կլեոպատրա 2.4մ');
  assert.equal(classify(fixedKitchen).code, 'kitchen_b');

  const fixedBed = fixName('Ննիգա ննջասենյակ սանղմա դուռ կրաֆտ');
  assert.equal(fixedBed, 'Ննիցա ննջասենյակ սանոմա դուբ կրաֆտ');
  assert.equal(classify(fixedBed).code, 'bedroom_d');
});

test('OCR: нечёткая классификация (fuzzyClassify) с опечатками и цветами', () => {
  const cases = [
    ['պահարն Ռիոո', 'wardrobe_b'],
    ['նախասրհ Գալինաա', 'recep_b'],
    ['ննջասենյակի Մոնակօ', 'bedroom_d'],
    ['Պահառան Ռաֆաել դուբ կրաֆտ սպիտակ', 'wardrobe_b']
  ];
  for (const [input, expected] of cases) {
    const r = classify(input);
    assert.equal(r.ignore, false);
    assert.equal(r.code, expected, `Ожидали ${expected} для "${input}", получили "${r.code}"`);
    assert.ok(catalog.BON_BY_CODE[r.code], `Код ${r.code} существует в каталоге`);
  }
});

test('OCR (B-29): исправление 6 багов классификации, размеров, зон и приоритета LOCAL_MAP', () => {
  // 1. Ռաֆայել с յ в шкафах и кухнях
  assert.equal(classify('Պահարան Ռաֆայել Էլեգանտ').code, 'wardrobe_b');
  assert.equal(classify('Խոհանոց Ռաֆայել').code, 'kitchen_b');

  // 2. սենյակ с границей слова: Միջսենյակային դուռ -> other_i, но Սենյակ 3 դուռ не other_i
  assert.equal(classify('Միջսենյակային դուռ').code, 'other_i');
  assert.notEqual(classify('Սենյակ 3 դուռ').code, 'other_i');

  // 3. Каскад/Рита/Тоскана 160/180/1,6 не должны уходить в bedroom_g (ни RULES, ни fuzzyClassify),
  //    но артикул/серия «16» без разделителя и 0,9*2 должны попадать в bedroom_g
  assert.notEqual(classify('Ննջասենյակ Կասկադ 160').code, 'bedroom_g');
  assert.notEqual(classify('Ննջասենյակ Ռիտա 180').code, 'bedroom_g');
  assert.notEqual(classify('Ննջասենյակ Տոսկանա 1,6').code, 'bedroom_g');
  assert.notEqual(classify('Ննջասենյակ Տոսկանաա 180').code, 'bedroom_g');
  assert.equal(classify('Ննջասենյակ Կասկադ սերիա 16').code, 'bedroom_g');
  assert.equal(classify('Ննջասենյակ Տոսկանա 0,9*2').code, 'bedroom_g');

  // 4. detectZone: ереванские улицы -> city, областные города и марзы -> reg
  const cityAddrs = [
    'Երևան, Աբովյան 15',
    'Երևան, Շիրակի 12',
    'Երևան, Արարատյան 2-րդ զանգված',
    'Երևան, Սևանի փ. 8',
    'Երևան, Բերդի 4',
    'Շենգավիթ, Շիրակի 12',
    'Մալաթիա, Արարատյան փ. 5',
    'Կենտրոն, Աբովյան փ. 20',
    'Ереван, ул. Абовяна 10',
    'Ереван, Шираки 14'
  ];
  for (const a of cityAddrs) {
    assert.equal(utils.detectZone(a), 'city', `Ожидали city для "${a}"`);
  }
  const regAddrs = [
    'Կոտայքի մարզ, ք. Աբովյան, Երևանյան խճ. 5',
    'ք. Աբովյան, Երևանյան փ. 5',
    'Աբովյան, 4-րդ միկրոշրջան',
    'Երևան, Առինջ 5',
    'Երևան, Ջրվեժ',
    'Գյումրի, Շիրակի մարզ',
    'Սևան, Նաիրյան 5',
    'Արարատ, Կենտրոնական 5',
    'Բերդ, Մաշտոցի 3',
    ''
  ];
  for (const a of regAddrs) {
    assert.equal(utils.detectZone(a), 'reg', `Ожидали reg для "${a}"`);
  }

  // 5. Сотые в размерах (1,25 / 1,50 / 1,60 / 1,65 / 1,75 / 2,40)
  assert.equal(classify('Ընդունարան 1,25մ').code, 'recep_a');
  assert.equal(classify('Ընդունարան 1,50 մ').code, 'recep_a');
  assert.equal(classify('Ընդունարան 1,60 մ').code, 'recep_b');
  assert.equal(classify('Ընդունարան 1,65մ').code, 'recep_b');
  assert.equal(classify('Խոհանոց 1,60մ').code, 'kitchen_a');
  assert.equal(classify('Խոհանոց 2,40 մ').code, 'kitchen_b');
  assert.equal(classify('Հյուրասենյակ 1,65 մ').code, 'living_a');
  assert.equal(classify('Հյուրասենյակ 1,75 մ').code, 'living_b');
  assert.equal(classify('Հյուրասենյակ 2,40 մ').code, 'living_b');

  // 6. Приоритет LOCAL_MAP над CLOUD_MAP в noCol и folded
  utils._setMaps(
    { 'մոդել տեստ սպիտակ': 'wardrobe_a' },
    { 'մոդել տեստ սեվ': 'wardrobe_d' }
  );
  // Другой цвет -> попадает через noCol, должен победить LOCAL_MAP (wardrobe_d)
  assert.equal(utils.lookupCustomMap('Մոդել տեստ բեժ'), 'wardrobe_d');
  // С опечаткой фолдинга (թ->տ, է->ե) -> попадает через folded, должен победить LOCAL_MAP
  assert.equal(utils.lookupCustomMap('Մոդէլ թեսթ գրաֆիտ'), 'wardrobe_d');
  utils._setMaps({}, {});
});

function loadFullOcrEnv(opts = {}) {
  const els = new Map();
  const toasts = [];
  let busyN = 0;
  let txCount = 0;
  let docsUpdates = [];

  const mkEl = (tag = 'div') => {
    const classes = new Set();
    const el = {
      tagName: tag.toUpperCase(),
      id: '',
      className: '',
      style: {},
      innerHTML: '',
      textContent: '',
      value: '',
      disabled: false,
      onclick: null,
      children: [],
      classList: {
        add: c => classes.add(c),
        remove: c => classes.delete(c),
        contains: c => classes.has(c),
        toggle: (c, v) => (v === undefined ? (classes.has(c) ? classes.delete(c) : classes.add(c)) : (v ? classes.add(c) : classes.delete(c)))
      },
      setAttribute() {},
      addEventListener() {},
      querySelector: () => null,
      querySelectorAll: () => [],
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 400 }),
      play: () => Promise.resolve(),
      remove() { if (this.id && els.get(this.id) === this) els.delete(this.id); },
      appendChild(ch) { this.children.push(ch); if (ch && ch.id) els.set(ch.id, ch); return ch; }
    };
    return el;
  };

  let failDocsOnce = !!opts.failDocsOnce;
  const txCommitted = opts.txCommitted !== undefined ? opts.txCommitted : true;

  const win = {
    console, Math, Number, Date, URL, Blob, Promise, Set, Array, Object, AbortController,
    setTimeout: opts.setTimeout || ((fn, ms) => { const t = setTimeout(fn, ms); if (t && t.unref) t.unref(); return t; }),
    clearTimeout,
    setInterval: () => 0,
    clearInterval: () => {},
    toast: (msg, type) => toasts.push({ msg, type }),
    busy: v => { busyN += (v ? 1 : -1); },
    askC: opts.askC || (() => Promise.resolve(false)),
    localStorage: {
      getItem: k => (k === 'USER_CAR' ? 'BB' : (k === 'USER_NAME' ? 'Тест' : null)),
      setItem() {},
      removeItem() {}
    },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    navigator: opts.navigator || {},
    _fbAuthDone: true,
    firebase: {
      apps: [{}],
      auth: () => ({ currentUser: { getIdToken: async () => 'fake-id-token' } }),
      database: () => ({
        ref: p => ({
          on: () => () => {},
          once: () => Promise.resolve({ val: () => ({}) }),
          transaction: fn => {
            txCount++;
            if (opts.onTx) opts.onTx();
            const res = fn({});
            return Promise.resolve({ committed: txCommitted, snapshot: { val: () => res } });
          },
          update: obj => {
            docsUpdates.push({ p, obj });
            if (failDocsOnce) {
              failDocsOnce = false;
              return Promise.reject(new Error('net_fail'));
            }
            return Promise.resolve();
          },
          set: () => Promise.resolve()
        })
      })
    },
    document: {
      readyState: 'complete',
      addEventListener() {},
      getElementById: id => els.get(id) || null,
      body: {
        appendChild(el) {
          if (!el) return;
          if (el.id) els.set(el.id, el);
          if (el.id === 'ocrBonMdl') {
            ['obX', 'obSub', 'obZoneSeg', 'obList', 'obTotSum', 'obSaveBtn'].forEach(id => {
              const b = mkEl('button'); b.id = id; els.set(id, b);
            });
          }
          if (el.id === 'ocrLiveCam') {
            ['ocrLiveVid', 'olcFocusRing', 'olcSys', 'olcClose', 'olcFrame', 'olcHdl', 'olcTorch', 'olcShot', 'olcLens'].forEach(id => {
              const b = mkEl('button'); b.id = id; els.set(id, b);
            });
          }
        }
      },
      createElement: tag => mkEl(tag)
    }
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'catalog.js'), 'utf8'), ctx, { filename: 'catalog.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'ocr.js'), 'utf8'), ctx, { filename: 'ocr.js' });
  return {
    win,
    ocr: ctx.window._ocrTest,
    els,
    toasts,
    getBusyN: () => busyN,
    getTxCount: () => txCount,
    getDocsUpdates: () => docsUpdates
  };
}

test('OCR (B-23): проверка txRes.committed, нет двойного начисления при повторе docs/$sk, нет краша при закрытии', async () => {
  // 1. txRes.committed === false -> ошибка, docs не пишется, модалка остаётся открытой
  const envAbort = loadFullOcrEnv({ txCommitted: false });
  envAbort.ocr.openBonusInvoiceModal([{ name: 'Պահարան 3 դուռ', qty: 2, code: 'wardrobe_b' }], 'city', '101');
  await envAbort.els.get('obSaveBtn').onclick();
  assert.equal(envAbort.getTxCount(), 1);
  assert.equal(envAbort.getDocsUpdates().length, 0);
  assert.ok(envAbort.els.get('ocrBonMdl'), 'При tx_aborted модалка не должна закрываться');

  // 2. Сбой записи docs/$sk после успешной транзакции -> повторный клик НЕ вызывает transaction второй раз!
  const envRetry = loadFullOcrEnv({ failDocsOnce: true });
  envRetry.ocr.openBonusInvoiceModal([{ name: 'Պահարան 3 դուռ', qty: 2, code: 'wardrobe_b' }], 'city', '102');
  await envRetry.els.get('obSaveBtn').onclick();
  assert.equal(envRetry.getTxCount(), 1);
  assert.equal(envRetry.getDocsUpdates().length, 1);
  assert.ok(envRetry.els.get('ocrBonMdl'), 'После сбоя docs модалка остаётся для повторной попытки');

  await envRetry.els.get('obSaveBtn').onclick();
  assert.equal(envRetry.getTxCount(), 1, 'Повторная попытка НЕ должна повторять qty.transaction (нет двойного начисления)');
  assert.equal(envRetry.getDocsUpdates().length, 2, 'Должна повториться только запись docs/$sk');
  assert.equal(envRetry.els.get('ocrBonMdl'), undefined, 'После успешного повтора модалка закрывается');

  // 3. Закрытие модалки во время await не вызывает TypeError на g("obSaveBtn").disabled
  let closeDuringTx = null;
  const envClose = loadFullOcrEnv({
    onTx: () => { if (closeDuringTx) closeDuringTx(); }
  });
  envClose.ocr.openBonusInvoiceModal([{ name: 'Պահարան 3 դուռ', qty: 1, code: 'wardrobe_b' }], 'city', '103');
  closeDuringTx = () => {
    envClose.els.get('obX').onclick();
    envClose.els.delete('obSaveBtn');
  };
  await assert.doesNotReject(() => envClose.els.get('obSaveBtn').onclick());
});

test('OCR (B-27): прерывание scanBonusFiles не оставляет зависший спиннер busy', async () => {
  const env = loadFullOcrEnv();
  const pending = [];
  let fetchCalls = 0;
  const okResp = doc => ({
    ok: true,
    status: 200,
    json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ doc, addr: 'Երևան', items: [{ name: 'Պահարան 3 դուռ', qty: 1 }] }) }] } }] })
  });
  env.win.fetch = () => {
    fetchCalls++;
    if (fetchCalls <= 2) {
      return new Promise(r => { pending.push(() => r(okResp('1'))); });
    }
    return Promise.resolve(okResp('2'));
  };
  const fakeFile = { size: 10, _preB64: 'AAAA' };
  const batchP = env.ocr.scanBonusFiles([fakeFile, fakeFile]);
  await new Promise(r => setImmediate(r));
  assert.equal(env.getBusyN(), 1, 'Во время ожидания слота busy должен быть 1');

  // Прерываем пакет одиночным сканом (scanBonusFile)
  await env.ocr.scanBonusFile(fakeFile);
  await batchP;
  pending.forEach(fn => fn());
  await new Promise(r => setImmediate(r));
  assert.equal(env.getBusyN(), 0, 'После прерывания пакета счётчик busy обязан вернуться к 0');
});

test('OCR (B-28): openBestCameraSession при пустом deviceId не падает на lenses[0].label', async () => {
  let stopped = 0;
  const fakeStream = {
    getVideoTracks: () => [{
      label: 'Rear Cam',
      getSettings: () => ({ deviceId: '' }),
      getCapabilities: () => ({ torch: true, focusMode: ['continuous'], width: { max: 1920 }, height: { max: 1080 } }),
      applyConstraints: () => Promise.resolve(),
      stop: () => { stopped++; }
    }],
    getTracks() { return this.getVideoTracks(); }
  };
  const env = loadFullOcrEnv({
    navigator: {
      mediaDevices: {
        getUserMedia: () => Promise.resolve(fakeStream),
        enumerateDevices: () => Promise.resolve([{ kind: 'videoinput', deviceId: '', label: '' }])
      }
    }
  });
  const sess = await env.ocr.openBestCameraSession();
  assert.ok(sess && sess.stream === fakeStream);
  assert.equal(sess.lenses.length, 1, 'Должен быть создан fallback-объектив при пустом deviceId');
  assert.equal(sess.curIdx, 0);
  assert.equal(sess.lenses[0].label, 'Rear Cam');
  assert.equal(stopped, 0);
});

test('OCR (B-28): закрытие openLiveCamera во время переключения объектива останавливает новый поток без утечки', async () => {
  let stopped1 = 0, stopped2 = 0;
  let resolveCam2 = null;
  const mkStream = (id, label, onStop) => ({
    getVideoTracks: () => [{
      label,
      getSettings: () => ({ deviceId: id }),
      getCapabilities: () => ({ torch: true, focusMode: ['continuous'], width: { max: 1920 }, height: { max: 1080 } }),
      applyConstraints: () => Promise.resolve(),
      stop: onStop
    }],
    getTracks() { return this.getVideoTracks(); }
  });
  const s1 = mkStream('dev1', 'Back 1', () => { stopped1++; });
  const s2 = mkStream('dev2', 'Back 2', () => { stopped2++; });
  const env = loadFullOcrEnv({
    navigator: {
      mediaDevices: {
        getUserMedia: c => {
          const exact = c && c.video && c.video.deviceId && c.video.deviceId.exact;
          if (exact === 'dev2') return new Promise(r => { resolveCam2 = () => r(s2); });
          return Promise.resolve(s1);
        },
        enumerateDevices: () => Promise.resolve([
          { kind: 'videoinput', deviceId: 'dev1', label: 'Back 1' },
          { kind: 'videoinput', deviceId: 'dev2', label: 'Back 2' }
        ])
      }
    }
  });
  await env.ocr.openLiveCamera();
  // Запускаем переключение объектива на dev2 (подвисает на getUserMedia)
  const swP = env.els.get('olcLens').onclick();
  await new Promise(r => setTimeout(r, 90));
  // Пользователь закрывает камеру ДО того, как dev2 открылась
  env.els.get('olcClose').onclick();
  if (resolveCam2) resolveCam2();
  await swP;
  assert.ok(stopped1 >= 1, 'Исходный поток dev1 должен быть остановлен');
  assert.ok(stopped2 >= 1, 'Новый поток dev2, открывшийся после закрытия, должен быть немедленно остановлен');
});

test('OCR: шкаф Ստանդարդ (опечатка д вместо т) нормализуется и классифицируется по размеру', () => {
  assert.equal(fixName('Պահարան Ստանդարդ 1200 շիմո բաց հայելիով'), 'Պահարան Ստանդարտ 1200 շիմո բաց հայելիով');
  assert.equal(fixName('шкаф ստանդարդ 1400'), 'шкаф ստանդարտ 1400');
  assert.equal(classify('Պահարան Ստանդարդ 1200 շիմո բաց հայելիով').code, 'wardrobe_a');
  assert.equal(classify('Պահարան Ստանդարդ 1400 շիմո մուգ հայելիով').code, 'wardrobe_a');
  assert.equal(classify('Պահարան Ստանդարդ 1600 շիմո բաց հայելիով').code, 'wardrobe_b');
});

test('OCR: Բազմաթոռ → sofas_a и սեղան դարակով → other_b', () => {
  assert.equal(fixName('Բազմաթոռ բացվող երկտեղանի Piano-13'), 'Բազկաթոռ բացվող երկտեղանի Piano-13');
  assert.equal(classify('Բազմաթոռ բացվող երկտեղանի Piano-13').code, 'sofas_a');
  assert.equal(classify('Սուրճի սեղան դարակով').code, 'other_b');
  assert.equal(classify('Արդուկի սեղան շիմո բաց').code, 'other_d');
  assert.equal(classify('Դարակաշար ուղղանկյուն').code, 'other_a');
});
