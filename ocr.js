// OCR: автоподсчёт бонусов EuroBaza по накладным (Gemini через защищённый Cloudflare Worker + облачный словарь)
(function(){
  const getOcrProxy = () => {
    try {
      if (typeof window.EB_API_PROXY === 'function') return window.EB_API_PROXY();
      if (window.EuroPush && typeof window.EuroPush.getWorkerUrl === 'function') {
        const u = window.EuroPush.getWorkerUrl();
        if (u) return u;
      }
      const s = localStorage.getItem('PUSH_WORKER_URL') || '';
      if (/^https:\/\//i.test(s)) return s.replace(/\/+$/, '');
    } catch (e) {}
    return 'https://eurobaza.vazgenstepanyan2002.workers.dev';
  };
  const g = id => document.getElementById(id);
  const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const CUR = '֏';
  const fm = n => (Math.round((+n || 0) * 100) / 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 });

  const EB_CAT = window.EB_CATALOG || {};
  const BON_ITEMS = EB_CAT.BON_ITEMS || [];
  const BON_BY_CODE = EB_CAT.BON_BY_CODE || Object.fromEntries(BON_ITEMS.map(x => [x.code, x]));
  const HY_PICK_KW = EB_CAT.HY_PICK_KW || {};
  const normText = s => String(s || '').toLowerCase().replace(/և|եւ/g, 'եվ').replace(/ё/g, 'е').replace(/[–—−]/g, '-').replace(/\s+/g, ' ').trim();
  const normSearch = s => normText(s).replace(/[,]/g, '.').replace(/["'«»()_\/]+/g, ' ').replace(/(\d)\s*[×xх*]\s*(\d)/g, '$1*$2').replace(/\s+/g, ' ').trim();
  const normModel = s => normText(s).replace(/[\"'«»().,]/g, ' ').replace(/\s+/g, ' ').trim();
  const fbKey = k => normModel(k).replace(/[.#$\[\]\/]+/g, '_').slice(0, 120);
  const extractPhoneKeys = str => {
    const out = new Set();
    String(str || '').split(/[,;\/\n]+/).forEach(p => {
      const d = p.replace(/\D+/g, '');
      if (d.length >= 8) out.add(d.slice(-8));
    });
    return Array.from(out);
  };
  const normAddrKey = str => {
    const k = fbKey(str);
    return k.length >= 8 ? k : '';
  };
  const ocrFold = s => normModel(s)
    .replace(/ռ/g, 'ր').replace(/թ/g, 'տ').replace(/փ/g, 'պ')
    .replace(/ք/g, 'կ').replace(/օ/g, 'ո').replace(/է/g, 'ե')
    .replace(/[ձծ]/g, 'ց').replace(/ղ/g, 'դ');
  const COLOR_STOP_RX = /(?:^|[\s_\/-]+)(?:դուբ|կրաֆտ|սանոմա|սոնոմա|վենգե|սպիտակ|սեվ|սև|գրաֆիտ|մոխրագույն|շագանակագույն|բեժ|կրեմ|կրեմագույն|շիմո|լայթ|դարկ|գոլդ|ոսկեգույն|անտրացիտ|կաշմիր|կապուչինո|բետոն|մարմար|փայլուն|մատ|գլյանց|սիլվեր|արծաթագույն|պողպատե|կաղնի|ընկույզ|օրեխ|յասեն|բալ|վարդագույն|կապույտ|կանաչ|դեղին|կարմիր|բորդո|մետաքս|շոկոլադ|լոֆթ|дуб|крафт|сонома|венге|белый|бел|черный|графит|серый|беж|крем|шимо|лайт|дарк|голд|антрацит|кашмир|капучино|бетон|мрамор|глянец|мат|орех|ясень|шоколад)(?=$|[\s_\/-]+)/gi;
  const stripColors = s => normModel(s).replace(COLOR_STOP_RX, ' ').replace(/\s+/g, ' ').trim();

  let CLOUD_MAP = window.OCR_CLASSIFIER_ONLY ? {} : (() => { try { return JSON.parse(localStorage.getItem('BON_OCR_MAP') || '{}') || {}; } catch (e) { return {}; } })();
  let LOCAL_MAP = window.OCR_CLASSIFIER_ONLY ? {} : (() => { try { return JSON.parse(localStorage.getItem('BON_OCR_LOCAL') || '{}') || {}; } catch (e) { return {}; } })();
  let _mapIdxVer = -1, _mapIdx = null;
  function getMapIndex(){
    const ver = Object.keys(CLOUD_MAP).length * 10000 + Object.keys(LOCAL_MAP).length;
    if (_mapIdx && _mapIdxVer === ver) return _mapIdx;
    const exact = Object.create(null), noCol = Object.create(null), folded = Object.create(null);
    const addMap = (m, overwrite) => {
      for (const k in m) {
        const cd = m[k];
        if (!cd || !BON_BY_CODE[cd]) continue;
        if (overwrite || !exact[k]) exact[k] = cd;
        const nk = fbKey(k);
        if (nk && (overwrite || !exact[nk])) exact[nk] = cd;
        const sc = stripColors(k.replace(/_/g, ' '));
        if (sc && sc.length >= 4 && (overwrite || !noCol[sc])) noCol[sc] = cd;
        const fc = sc ? ocrFold(sc) : '';
        if (fc && fc.length >= 4 && (overwrite || !folded[fc])) folded[fc] = cd;
      }
    };
    addMap(CLOUD_MAP, false);
    addMap(LOCAL_MAP, true);
    const entries = Object.keys(folded).map(fc => [fc, folded[fc]]);
    _mapIdxVer = ver;
    _mapIdx = { exact, noCol, folded, entries };
    return _mapIdx;
  }
  function lookupCustomMap(clean){
    const fk = fbKey(clean);
    if (!fk) return '';
    const idx = getMapIndex();
    if (idx.exact[fk]) return idx.exact[fk];
    const sc = stripColors(clean);
    if (sc && idx.noCol[sc]) return idx.noCol[sc];
    const fc = sc ? ocrFold(sc) : '';
    if (fc && idx.folded[fc]) return idx.folded[fc];
    if (fc && fc.length >= 6 && idx.entries.length) {
      let bestCd = '', bestD = 3;
      for (let i = 0; i < idx.entries.length; i++) {
        const [ek, cd] = idx.entries[i];
        if (Math.abs(ek.length - fc.length) > 2) continue;
        const d = ocrEditDist(fc, ek);
        if (d < bestD) { bestD = d; bestCd = cd; if (d <= 1) break; }
      }
      if (bestCd) return bestCd;
    }
    return '';
  }
  if (!window.OCR_CLASSIFIER_ONLY) {
    const startOcrMapWatch = () => {
      if (!window.firebase || !firebase.apps || !firebase.apps.length) return;
      firebase.database().ref('config/ocrMap').on('value', s => {
        const val = (s.val() && typeof s.val() === 'object') ? s.val() : {};
        CLOUD_MAP = val;
        _mapIdx = null;
        Object.keys(val).forEach(k => { if (LOCAL_MAP[k]) delete LOCAL_MAP[k]; });
        try {
          localStorage.setItem('BON_OCR_MAP', JSON.stringify(CLOUD_MAP));
          localStorage.setItem('BON_OCR_LOCAL', JSON.stringify(LOCAL_MAP));
        } catch (e) {}
      }, () => {});
    };
    if (window._fbAuthReady) {
      window._fbAuthReady.then(startOcrMapWatch);
    } else {
      let _cmTries = 0;
      const _cmWait = setInterval(() => {
        if (++_cmTries > 45) { clearInterval(_cmWait); return; }
        if (!window.firebase || !firebase.apps || !firebase.apps.length || !window._fbAuthDone) return;
        clearInterval(_cmWait);
        startOcrMapWatch();
      }, 800);
    }
  }

  function saveCloudModel(rawName, code, isAdminRole, fromCode){
    const cleanRaw = fixOcrName(String(rawName || '').replace(/\s+/g, ' ').trim());
    const fk = fbKey(cleanRaw);
    if (!fk || !code || !BON_BY_CODE[code] || isIgnoredItem(normModel(cleanRaw))) return false;
    if (fromCode && fromCode === code) return false;
    if (!fromCode && CLOUD_MAP[fk] === code) return false;
    _mapIdx = null;
    if (isAdminRole) {
      CLOUD_MAP[fk] = code;
      try { localStorage.setItem('BON_OCR_MAP', JSON.stringify(CLOUD_MAP)); } catch (e) {}
    } else {
      LOCAL_MAP[fk] = code;
      try { localStorage.setItem('BON_OCR_LOCAL', JSON.stringify(LOCAL_MAP)); } catch (e) {}
    }
    const writeNow = () => {
      if (!window.firebase || !firebase.apps || !firebase.apps.length || !window._fbAuthDone) return;
      const db = firebase.database();
      if (isAdminRole) {
        db.ref('config/ocrMap/' + fk).set(code).catch(() => {});
      } else {
        const uid = (() => { try { return localStorage.getItem('ADM_UID') || ''; } catch (e) { return ''; } })();
        const who = (() => { try { return localStorage.getItem('USER_NAME') || 'Водитель'; } catch (e) { return 'Водитель'; } })();
        if (!uid) return;
        db.ref('users/' + uid + '/ocrPending/' + fk).set({ raw: cleanRaw, code, from: fromCode || '', by: who, uid, t: Date.now() }).then(() => {
          if (window.EuroPush) {
            EuroPush.send({ type: 'ocr_pending', title: 'Новая заявка', body: cleanRaw.slice(0, 140), tag: 'eurobaza-ocr', action: 'OPEN_OCR' });
          }
        }).catch(() => {});
      }
    };
    if (!isAdminRole) {
      const uidCheck = (() => { try { return localStorage.getItem('ADM_UID') || ''; } catch (e) { return ''; } })();
      if (!uidCheck) return false;
    }
    if (window.firebase && firebase.apps && firebase.apps.length && window._fbAuthDone) {
      writeNow();
      return true;
    }
    if (window._fbAuthReady) {
      window._fbAuthReady.then(writeNow);
      return true;
    }
    return false;
  }

  const IGNORE_SERVICE_RX = /(?:տեղափոխ(?:ու[թտ]յուն|ման|ել|ում)|առաք(?:ում|ման|ել)|բեռնափոխադր(?:ում|ման)|բարձրաց(?:ում|ման)|հավա[քկգ](?:ում|ման|ել|ող|վող|ոիմ|ամ|ռւմ|ու(?=\s|$))|(?:ապա)?մոնտաժ|տեղադր(?:ում|ման|ել)|доставк|перевозк|подъ[её]м\s+на\s+этаж|сборк|собрать\s+мебел|(?:де)?монтаж|(?:^|\s)установк(?:а|и)(?=\s|$)|\bassembl(?:y|ing)?\b|\bdeliver(?:y|ing)?\b)/i;
  const IGNORE_FUZZY_WORDS = ['հավաքում', 'հավաքման', 'մոնտաժում', 'տեղադրում', 'տեղափոխություն', 'առաքում', 'բարձրացում', 'сборка', 'доставка', 'перевозка'];
  const FOLD_SET_WORD = ocrFold('հավաքածու');
  function isIgnoredItem(norm){
    if (!norm) return true;
    const folded = ocrFold(norm);
    if (IGNORE_SERVICE_RX.test(norm) || IGNORE_SERVICE_RX.test(folded)) return true;
    const words = norm.split(/[\s\-_/]+/).filter(w => w.length >= 5);
    for (let i = 0; i < words.length; i++) {
      const w = words[i], fw = ocrFold(w);
      if (ocrEditDist(fw, FOLD_SET_WORD) <= 1) continue;
      for (let j = 0; j < IGNORE_FUZZY_WORDS.length; j++) {
        const kw = IGNORE_FUZZY_WORDS[j], fkw = ocrFold(kw);
        const maxD = fkw.length >= 10 ? 2 : 1;
        if (Math.min(ocrEditDist(w, kw), ocrEditDist(fw, fkw)) <= maxD) return true;
      }
    }
    return false;
  }

  const RULES = [
    { ignore: true, rx: IGNORE_SERVICE_RX },

    // Спальни: 0,9*2 и явное кол-во дверей, затем модели по категориям
    { code: 'bedroom_g', rx: /(?:^|\s)(?:ննջասենյ?ակ\w*|ննջարան\w*|(?:^|\s)ննջ(?=\s|$)|սենյակ\w*|спальн\w*|[տթ][ոա]սկանա|тоскана).*0[.,\s]+9\s*[*xх×]\s*2/i },
    { code: 'bedroom_f', rx: /(?:ննջասենյ?ակ|ննջարան|(?:^|\s)ննջ(?=\s|$)|спальн).*(?:^|[\s\/(\-])6\s*(?:դուռ|двер)/i },
    { code: 'bedroom_e', rx: /(?:ննջասենյ?ակ|ննջարան|(?:^|\s)ննջ(?=\s|$)|спальн).*(?:^|[\s\/(\-])5\s*(?:դուռ|двер)/i },
    { code: 'bedroom_d', rx: /(?:ննջասենյ?ակ|ննջարան|(?:^|\s)ննջ(?=\s|$)|спальн).*(?:^|[\s\/(\-])4\s*(?:դուռ|двер)/i },
    { code: 'bedroom_b', rx: /(?:ննջասենյ?ակ|ննջարան|(?:^|\s)ննջ(?=\s|$)|спальн).*(?:^|[\s\/(\-])3\s*(?:դուռ|двер).*(?:առանց կոմոդ|без комод)/i },
    { code: 'bedroom_c', rx: /(?:ննջասենյ?ակ|ննջարան|(?:^|\s)ննջ(?=\s|$)|спальн).*(?:^|[\s\/(\-])3\s*(?:դուռ|двер)/i },
    { code: 'bedroom_a', rx: /(?:ննջասենյ?ակ|ննջարան|(?:^|\s)ննջ(?=\s|$)|спальн).*(?:^|[\s\/(\-])2\s*(?:դուռ|двер)/i },
    { code: 'bedroom_a', rx: /(?:ննջասենյ?ակ|ննջարան|(?:^|\s)ննջ(?=\s|$)|спальн).*(?:ջունիոր|джуниор|մանկական|детск)/i },
    { code: 'bedroom_g', rx: /^(?!.*(?:160|180|1[.,\s]+6|1[.,\s]+8)).*(?:ննջասենյ?ակ|ննջարան|(?:^|\s)ննջ(?=\s|$)|спальн).*(?:կասկադ|каскад|ռիտա|рита|[տթ][ոա]սկանա|тоскана)/i },
    { code: 'bedroom_b', rx: /(?:ննջասենյ?ակ|ննջարան|(?:^|\s)ննջ(?=\s|$)|спальн).*(?:լիլյա|лилия)/i },
    { code: 'bedroom_d', rx: /(?:ննջասենյ?ակ|ննջարան|(?:^|\s)ննջ(?=\s|$)|спальн).*(?:մոնա\s*լիզ+ա|мона\s*лиза|ռաֆայ?[եէ]?լ.*(?:180|1\s+8)(?=$|[\s\/),.\-*xх×]|սմ|см|մ|м)|рафаэл.*(?:180|1\s+8)(?=$|[\s\/),.\-*xх×]|սմ|см|մ|м))/i },
    { code: 'bedroom_c', rx: /(?:ննջասենյ?ակ|ննջարան|(?:^|\s)ննջ(?=\s|$)|спальн).*(?:[կք]ա[տթ]անա\s*մինի|катана\s*мини|ռաֆայ?[եէ]?լ|рафаэл)/i },
    { code: 'bedroom_f', rx: /(?:ննջասենյ?ակ|ննջարան|(?:^|\s)ննջ(?=\s|$)|спальн).*(?:պ[ռր]եստիժ|престиж|պատրիսիա|патрисия|մոդեռն|модерн|էլեգանտ\s*լյուքս|элегант\s*люкс|ռիտ+ե[ռր]|рит+ер|(?:^|[\s\/(\-])(?:լիզ+ա|лиза)(?=$|[\s\/),.-]))/i },
    { code: 'bedroom_e', rx: /(?:ննջասենյ?ակ|ննջարան|(?:^|\s)ննջ(?=\s|$)|спальн).*(?:պրեմիեր|премьер)/i },
    { code: 'bedroom_d', rx: /(?:ննջասենյ?ակ|ննջարան|(?:^|\s)ննջ(?=\s|$)|спальн).*(?:նից+ա|ницца|ալս?ու|алсу|վի?են+ա|венна|вена|նիրվանա|нирвана|կվադրո|квадро|[կք]ա[տթ]անա|катана|էլեգանտ|элегант|բել+ա|белла|գլամուր|гламур|կոմբի|комби|ալեքսանդր|александр|այսբերգ|айсберг|ժասմին|жасмин|ֆորտե|форте|մարոկ+ո|марокко|գլորիա|глория|միրաժ|мираж|սիվիլիա|сивилия|севилия|մոնակո|монако|ռոյալ|роял|մունլայ[տթ]|мунлайт|կարոլինա|каролина|վենեցիա|венеция|վիկտոր[իյ]ա|виктория|գրեյն?վուդ|грейн?вуд)/i },
    { code: 'bedroom_c', rx: /(?:ննջասենյ?ակ|ննջարան|(?:^|\s)ննջ(?=\s|$)|спальн).*(?:[ռր]իո|рио|էկո|эко|դանա|дана)/i },

    // Прихожие / Ресепшен
    { code: 'recep_b', rx: /(?:ընդունա[ռր]ան|նախասրահ|прихож|ресепш).*(?:անկ(?:յու|ու|յեվ|եվ)ն?ային|углов)/i },
    { code: 'recep_a', rx: /(?:ընդունա[ռր]ան|նախասրահ|прихож|ресепш).*(?:1[.,\s]+[0-5]\d?|(?:^|\s)(?:80|90|100|110|120|125|130|140|150|155))(?:\s|$|մ|м|սմ|см)/i },
    { code: 'recep_b', rx: /(?:ընդունա[ռր]ան|նախասրահ|прихож|ресепш).*(?:1[.,\s]+[6-9]\d?|2(?:\s*(?:մ|м)|[.,\s]+\d\d?)|(?:^|\s)(?:160|165|170|175|180|190|200|210|220|240))(?:\s|$|մ|м|սմ|см)/i },
    { code: 'recep_b', rx: /(?:ընդունա[ռր]ան|նախասրահ|прихож|ресепш).*(?:^|[\s\/(\-])(?:գալինա|галина|լենա|лена|պ[աո]լինա|палина|полина|գալյա|галя|տրիո|трио|անտոնինա|антонина|ռոյալ|роял|մունլայ[տթ]|мунлайт|վիկտոր[իյ]ա|виктория)(?=$|[\s\/),.-])/i },
    { code: 'recep_a', rx: /(?:ընդունա[ռր]ան|նախասրահ|прихож|ресепш).*(?:^|[\s\/(\-])(?:էմի?լի|эмили|էկո|эко|մինի|мини|մալվինա|мальвина|մաշա|маша|ալինա|алина|միլա|мила|ալիսա|алиса|տո[ռր]|тор|կսենիա|ксения|յանա|яна|[շս]ի[մժ]ո|шимо|шижо|կարոլինա|каролина|էլիզա|элиза)(?=$|[\s\/),.-])/i },

    // Раковины и Кухни
    { code: 'other_c', rx: /(?:լվացարան|раковин|мойк)/i },
    { code: 'kitchen_b', rx: /(?:խոհանո[ցծ]|кухн).*(?:լյուքս|люкс|կլեոպատրա|клеопатра|ռաֆայ?[եէ]?լ|рафаэл|ալիք|волна|1[.,\s]+[89]\d?|2\s*(?:մ|м)|2[.,\s]+\d\d?|3(?:\s*(?:մ|м)|[.,\s]*0\d?)|2-3|180|200|220|240|250|260|280|300)(?=\s|$|մ|м|սմ|см)/i },
    { code: 'kitchen_a', rx: /(?:խոհանո[ցծ]|кухн).*(?:1[.,\s]+6\d?|160)(?=\s|$|մ|м|սմ|см)/i },

    // Гостиные (комоды отдельно; подставки/тумбы гостиной — Гостиная до 1,7 м или более 1,7 м по размеру)
    { code: 'other_d', rx: /(?:հյուրասենյ?ակ|հյուրասրահ|гостин).*(?:կոմոդ|комод)/i },
    { code: 'living_b', rx: /(?:հյուրասենյ?ակ|հյուրասրահ|гостин).*(?:տակդիր|տումբա|тумб|подставк).*(?:1[.,\s]+(?:7[1-9]|[89]\d?)(?:\s|$|մ|м)|2(?:\s*(?:մ|м)|[.,\s]+\d\d?)|(?:^|\s)(?:175|180|190|200|210|220|240|250|260)(?:\s|$|սմ|см))/i },
    { code: 'living_a', rx: /(?:հյուրասենյ?ակ|հյուրասրահ|гостин).*(?:տակդիր|տումբա|тумб|подставк)/i },
    { code: 'living_c', rx: /(?:հյուրասենյ?ակ|հյուրասրահ|гостин).*(?:էքսկլ|экскл|կլասիկ|классик|պրահա|прага|պեկին|пекин|էլբա|эльба)/i },
    { code: 'living_a', rx: /(?:հյուրասենյ?ակ|հյուրասրահ|гостин).*(?:մինի|мини|ռուբիկոն|рубикон|1[.,\s]+(?:[0-6]\d?|70?)(?:\s|$|մ|м)|(?:^|\s)(?:120|130|140|150|160|170)(?:\s|$|սմ|см))/i },
    { code: 'living_b', rx: /(?:հյուրասենյ?ակ|հյուրասրահ|гостин).*(?:տրոյա|троя|ապոլ+ո|аполло|նեքսթ|некст|ատլանտիկ|атлантик|անապա|анапа|անիտա|анита|այսբերգ|айсберг|չեստեր|честер|միրաժ|мираж|հարմոնիա|гармония|աֆինա|афина|էնզո|энзо|կոմբի|комби|ֆորտե|форте|կարոլինա|каролина|ամելի|амели|1[.,\s]+(?:7[1-9]|[89]\d?)(?:\s|$|մ|м)|2(?:\s*(?:մ|м)|[.,\s]+\d\d?)|(?:^|\s)(?:175|180|190|200|210|220|240|250|260)(?:\s|$|սմ|см))/i },

    // Шкафы
    { code: 'other_f', rx: /(?:պահա[ռր]ան|шкаф).*(?:^|[\s\/(\-])1\s*(?:դուռ|двер)/i },
    { code: 'wardrobe_a', rx: /(?:պահա[ռր]ան|шкаф).*(?:անկյունային|углов)/i },
    { code: 'wardrobe_e', rx: /(?:պահա[ռր]ան|шкаф).*(?:^|[\s\/(\-])6\s*(?:դուռ|двер)/i },
    { code: 'wardrobe_d', rx: /(?:պահա[ռր]ան|шкаф).*(?:^|[\s\/(\-])5\s*(?:դուռ|двер)/i },
    { code: 'wardrobe_c', rx: /(?:պահա[ռր]ան|шкаф).*(?:^|[\s\/(\-])4\s*(?:դուռ|двер)/i },
    { code: 'wardrobe_b', rx: /(?:պահա[ռր]ան|шкаф).*(?:^|[\s\/(\-])3\s*(?:դուռ|двер)/i },
    { code: 'wardrobe_a', rx: /(?:պահա[ռր]ան|шкаф).*(?:^|[\s\/(\-])2\s*(?:դուռ|двер)/i },
    { code: 'wardrobe_c', rx: /(?:պահա[ռր]ան|шкаф).*(?:ֆորտե|форте|փորտե)/i },
    { code: 'wardrobe_d', rx: /(?:պահա[ռր]ան|шкаф).*(?:^|\s)2\s*(?:մ|м)(?:\s|$)/i },
    { code: 'wardrobe_b', rx: /(?:պահա[ռր]ան|шкаф).*(?:ստանդար[տդ]|стандар[тд]).*(?:1600?|1800?)(?:\s|$|սմ|см|մմ|мм)/i },
    { code: 'wardrobe_a', rx: /(?:պահա[ռր]ան|шкаф).*(?:ստանդար[տդ]|стандар[тд]).*(?:1200?|1400?)(?:\s|$|սմ|см|մմ|мм)/i },
    { code: 'wardrobe_c', rx: /(?:պահա[ռր]ան|шкаф).*(?:^|\s)(?:1600|1800|160|180)(?:\s|$|սմ|см|մմ|мм)/i },
    { code: 'wardrobe_b', rx: /(?:պահա[ռր]ան|шкаф).*(?:^|\s)(?:120|140)(?:\s|$|սմ|см)/i },
    { code: 'wardrobe_a', rx: /(?:պահա[ռր]ան|шкаф).*(?:^|\s)(?:80|90|100)(?:\s|$|սմ|см)/i },
    { code: 'wardrobe_d', rx: /(?:պահա[ռր]ան|шкаф).*(?:պրեմիեր|премьер)/i },
    { code: 'wardrobe_c', rx: /(?:պահա[ռր]ան|шкаф).*(?:գլորիա|глория|վի?են+ա|венна|вена|մունլայ[տթ]|мунлайт|նիրվանա|нирвана)/i },
    { code: 'wardrobe_b', rx: /(?:պահա[ռր]ան|шкаф).*(?:[կք]ա[տթ]անա\s*մինի|катана\s*мини|ատլան[տթ][աի]?|атлант|ռաֆայ?[եէ]?լ|рафаэл|վարշավա|варшава|[ռր]իո|рио|դանա|дана|ստանդար[տդ]|стандар[тд]|հարմոնիա|гармония)/i },
    { code: 'wardrobe_a', rx: /(?:պահա[ռր]ան|шкаф).*(?:էլեգանտ|элегант|[կք]ա[տթ]անա|катана|կարոլինա|каролина|մոնա\s*լիզ+ա|мона\s*лиза)/i },

    // Мягкая мебель
    { code: 'sofas_c', rx: /^(?!.*(?:ննջասենյ?ակ|ննջարան|(?:^|\s)ննջ(?=\s|$)|խոհանո[ցծ]|հյուրասենյ?ակ|հյուրասրահ|ընդունա[ռր]ան|նախասրահ|պահա[ռր]ան|спальн|кухн|гостин|прихож|шкаф)).*(?:փափուկ կահույք|հավաքածու|комплект|\+\s*(?:\d+\s*)?(?:բազկաթոռ|кресл))/i },
    { code: 'sofas_a', rx: /(?:բազ[կմ]աթո[ռր]|кресл)/i },
    { code: 'sofas_b', rx: /(?:բազմոց|диван)/i },

    // Прочее
    { code: 'other_g', rx: /(?:ներքնա[կք]|матрас)/i },
    { code: 'other_h', rx: /(?:պահոց|короб|ящик для белья)/i },
    { code: 'other_d', rx: /(?:կ[ոօ]մ[ոօ][դտքգթ]|զարդասեղան|արդուկի?\s*սեղան|արդուկ|комод|трюмо|туалетн\w*\s*стол|гладильн)/i },
    { code: 'other_e', rx: /(?:մահճա[կք]ալ|кроват)/i },
    { code: 'other_k', rx: /(?:տումբա|տակդիր|тумб|подставк)/i },
    { code: 'other_j', rx: /(?:պուֆ|пуф)/i },
    { code: 'other_f', rx: /(?:մոդուլ|модул|(?:^|[\s\/(\-])ջահ(?:եր[ըի]?|ի|ը)?(?=$|[\s\/),.-])|люстр)/i },
    { code: 'other_i', rx: /^(?!.*(?:պահա|ննջա|(?:^|\s)ննջ(?=\s|$)|ընդուն|խոհան|հյուրա|(?:^|\s)սենյակ|կոմոդ|մահճակալ|шкаф|спаль|прихож|кухн)).*(?:^|\s)(?:դուռ|дверь)(?:\s|$)/i },
    { code: 'other_b', rx: /(?:գրասեղան|սեղան|стол)/i },
    { code: 'other_a', rx: /(?:դարակաշար|դարակ|ստելլաժ|стеллаж|полк)/i },
    { code: 'other_a', rx: /(?:աթոռ|стул)/i }
  ];

  const LAT_OK_ABBR = new Set(['MDF','PVC','LED','USB','RGB','VIP','XXL','XL','SM','ML','LDF','LDSP','DSP','HPL','CNC','TV','WC','LTD','LLC','ST','STR','PRO','MAX','MIN','NEW','TOP','SET','BOX','LUX','MIX']);
  const LAT_TO_ARM = { w:'ա', h:'ի', n:'ո', u:'ն', g:'ց', q:'ց', c:'ս', p:'ր', o:'օ', e:'ե', a:'ա', L:'Ն', S:'Տ', P:'Պ', M:'Մ', K:'Կ', T:'Տ', H:'Հ', U:'Ս' };
  const fixMixedArmWord = w => {
    if (!/[Ա-Ֆա-ֆ]/.test(w) || !/[A-Za-z]/.test(w)) return w;
    return w.replace(/[A-Za-z]/g, ch => LAT_TO_ARM[ch] || ch);
  };
  const countGarbledLatin = items => {
    let cnt = 0;
    (Array.isArray(items) ? items : []).forEach(it => {
      const nm = String((it && it.name) || '');
      if (!/[Ա-Ֆա-ֆ]/.test(nm)) return;
      const toks = nm.match(/[\u0531-\u0587A-Za-z]+/g) || [];
      toks.forEach(tok => {
        if (/[Ա-Ֆա-ֆ]/.test(tok) && /[A-Za-z]/.test(tok)) { cnt++; return; }
        if (/^[A-Za-z]+$/.test(tok)) {
          const up = tok.toUpperCase();
          if (LAT_OK_ABBR.has(up)) return;
          if ((tok.length >= 3 && !/[aeiouy]/i.test(tok)) || /(?:[gq]{2}w|h[gq]{2}|w[gq]h)/i.test(tok)) cnt++;
        }
      });
    });
    return cnt;
  };
  const fixOcrName = s => String(s || '')
    .replace(/[\u0531-\u0587A-Za-z]+/g, fixMixedArmWord)
    .replace(/դուռ(\s+կրաֆտ)/gi, 'դուբ$1')
    .replace(/([Սս])ան[դղօ]մա/g, '$1անոմա')
    .replace(/(^|[\s/])([Շշ])իմ(?=$|[\s/])/g, '$1$2իմո')
    .replace(/(^|[\s/])([Կկ])ոմ[ոօ][քգթլ](?=$|[\s/])/g, '$1$2ոմոդ')
    .replace(/(^|[\s/])([Սս])երի[հղն]ա(?=$|[\s/])/g, '$1$2երիա')
    .replace(/(Ընդունարանի\s+կ)(?=\s)/g, '$1.')
    .replace(/(^|\s)ալու(\s+լայթ)/gi, '$1Ալսու$2')
    .replace(/([Հհ])յուրասարա?հ/g, '$1յուրասրահ')
    .replace(/(^|\s)([Նն])երնա([կք])(?=\s|$)/g, '$1$2երքնա$3')
    .replace(/(Ընդունարանի\s+կ\.?\s+)(?:Snn|Տոո)(?=\s|$)/gi, '$1Տոռ')
    .replace(/([Պպ])ահառան/g, '$1ահարան')
    .replace(/(^|\s)([Պպ])ահարն(?=\s|$)/g, '$1$2ահարան')
    .replace(/([Ըը])նդունառան/g, '$1նդունարան')
    .replace(/([Մմ])ահճաքալ/g, '$1ահճակալ')
    .replace(/([Բբ])ազ[կմ]աթո[ռր]/g, '$1ազկաթոռ')
    .replace(/([Բբ])ազմոծ/g, '$1ազմոց')
    .replace(/([Նն])նջասե(?:նակ|յնակ)/g, '$1նջասենյակ')
    .replace(/(^|\s)[ՋջԶզ]ա[հկ](\s+\d+\s+)[Մմ][մո][մՄ]?(?=\s|$)/g, '$1Ջահ$2մոմ')
    .replace(/(^|\s)Ավարովսկի(?=\s|$)/g, '$1Սվարովսկի')
    .replace(/(^|\s)ավարովսկի(?=\s|$)/g, '$1սվարովսկի')
    .replace(/(^|[\s/])Գամուր(?=$|[\s/.,])/g, '$1Գլամուր')
    .replace(/(^|[\s/])գամուր(?=$|[\s/.,])/g, '$1գլամուր')
    .replace(/(^|\s)(?:Կլեպատրա|Կերապատրա)(?=\s|$)/g, '$1Կլեոպատրա')
    .replace(/(^|\s)պե[տև]ալ(?=\s|$)/gi, '$1պենալ')
    .replace(/անտռացիտ/gi, 'անտրացիտ')
    .replace(/(^|[\s/])(?:[LN]h[gq]{1,2}[wu])(?=$|[\s/.,])/g, '$1Նիցցա')
    .replace(/(^|[\s/])([Նն])նիգա(?=$|[\s/])/g, '$1$2նիցա')
    .replace(/(^|[\s/])Ռիո(?=$|[\s/])/g, '$1Րիո')
    .replace(/(^|[\s/])ռիո(?=$|[\s/])/g, '$1րիո')
    .replace(/([Սս])տանդարդ(?=$|[\s/.,])/g, '$1տանդարտ');

  const FUZZY_TYPES = [
    ['bed', ['ննջասենյակ', 'ննջասենյակի', 'ննջարան', 'ննջարանի', 'спальня', 'спальный']],
    ['rec', ['ընդունարան', 'ընդունարանի', 'նախասրահ', 'прихожая', 'ресепшен']],
    ['kit', ['խոհանոց', 'խոհանոցի', 'խոհանոցային', 'кухня', 'кухонный']],
    ['liv', ['հյուրասենյակ', 'հյուրասենյակի', 'հյուրասրահ', 'гостиная']],
    ['war', ['պահարան', 'шкаф']],
    ['sof', ['բազմոց', 'բազկաթոռ', 'հավաքածու', 'диван', 'кресло']],
    ['other_g', ['ներքնակ', 'матрас']],
    ['other_h', ['պահոց', 'короб']],
    ['other_d', ['կոմոդ', 'զարդասեղան', 'արդուկ', 'комод', 'трюмо', 'гладильная']],
    ['other_e', ['մահճակալ', 'кровать']],
    ['other_f', ['մոդուլ', 'модуль', 'люстра']],
    ['other_k', ['տումբա', 'տակդիր', 'тумба']],
    ['other_j', ['պուֆ', 'пуф']],
    ['other_c', ['լվացարան', 'раковина']],
    ['other_b', ['գրասեղան', 'սեղան', 'стол']],
    ['other_a', ['աթոռ', 'դարակաշար', 'стул', 'стеллаж']]
  ];

  const FUZZY_MODELS = {
    bed: [
      ['ջունիոր', 'bedroom_a'], ['մանկական', 'bedroom_a'], ['джуниор', 'bedroom_a'],
      ['կատանա մինի', 'bedroom_c'], ['катана мини', 'bedroom_c'],
      ['ռիո', 'bedroom_c'], ['րիո', 'bedroom_c'], ['էկո', 'bedroom_c'], ['լիլյա', 'bedroom_b'],
      ['գլորիա', 'bedroom_d'], ['դանա', 'bedroom_c'], ['մոնակո', 'bedroom_d'], ['միրաժ', 'bedroom_d'],
      ['սիվիլիա', 'bedroom_d'], ['сивилия', 'bedroom_d'], ['կասկադ', 'bedroom_g'], ['рио', 'bedroom_c'], ['эко', 'bedroom_c'],
      ['մոնա լիզա', 'bedroom_d'], ['մոնա լիզա 40 սերիա', 'bedroom_d'],
      ['ռաֆայել էլեգանտ', 'bedroom_c'], ['ռաֆաել էլեգանտ', 'bedroom_c'],
      ['ռաֆայել լյուքս 160', 'bedroom_c'], ['ռաֆաել լյուքս 160', 'bedroom_c'],
      ['ռաֆայել լյուքս 180', 'bedroom_d'], ['ռաֆաել լյուքս 180', 'bedroom_d'],
      ['ռաֆայել 180', 'bedroom_d'], ['ռաֆայել', 'bedroom_c'], ['ռաֆաել', 'bedroom_c'],
      ['նիցցա', 'bedroom_d'], ['ալսու', 'bedroom_d'],
      ['վիեննա', 'bedroom_d'], ['ռիտա', 'bedroom_g'], ['նիրվանա', 'bedroom_d'], ['կվադրո', 'bedroom_d'],
      ['կատանա', 'bedroom_d'], ['էլեգանտ', 'bedroom_d'], ['բելլա', 'bedroom_d'], ['գլամուր', 'bedroom_d'],
      ['կոմբի', 'bedroom_d'], ['ալեքսանդր', 'bedroom_d'], ['այսբերգ', 'bedroom_d'], ['պրեմիեր', 'bedroom_e'],
      ['ժասմին', 'bedroom_d'], ['ֆորտե', 'bedroom_d'], ['տոսկանա', 'bedroom_g'], ['ռիտտեր', 'bedroom_f'], ['ռիտեռ', 'bedroom_f'],
      ['մարոկո', 'bedroom_d'], ['алсу', 'bedroom_d'], ['ницца', 'bedroom_d'], ['тоскана', 'bedroom_g'],
      ['էլեգանտ լյուքս', 'bedroom_f'], ['ռոյալ', 'bedroom_d'], ['լիզա', 'bedroom_f'], ['մունլայթ', 'bedroom_d'],
      ['կարոլինա', 'bedroom_d'], ['վենեցիա', 'bedroom_d'], ['վիկտորիա', 'bedroom_d'], ['գրեյվուդ', 'bedroom_d'],
      ['պրեստիժ', 'bedroom_f'], ['պատրիսիա', 'bedroom_f'], ['մոդեռն', 'bedroom_f'], ['престиж', 'bedroom_f']
    ],
    rec: [
      ['էմիլի', 'recep_a'], ['էկո', 'recep_a'], ['մինի', 'recep_a'], ['մալվինա', 'recep_a'],
      ['մաշա', 'recep_a'], ['ալինա', 'recep_a'], ['միլա', 'recep_a'], ['ալիսա', 'recep_a'],
      ['տոռ', 'recep_a'], ['տոռ անկյունային', 'recep_b'], ['կսենիա', 'recep_a'], ['յանա', 'recep_a'], ['շիմո', 'recep_a'],
      ['գալինա', 'recep_b'], ['կարոլինա', 'recep_a'], ['լենա', 'recep_b'], ['պալինա', 'recep_b'],
      ['գալյա', 'recep_b'], ['էլիզա', 'recep_a'], ['տրիո', 'recep_b'], ['անտոնինա', 'recep_b'],
      ['ռոյալ', 'recep_b'], ['մունլայթ', 'recep_b'], ['վիկտորիա', 'recep_b']
    ],
    kit: [
      ['կլեոպատրա', 'kitchen_b'], ['ռաֆայել', 'kitchen_b'], ['ալիք', 'kitchen_b'], ['լյուքս', 'kitchen_b']
    ],
    liv: [
      ['մինի', 'living_a'], ['ռուբիկոն', 'living_a'], ['տրոյա', 'living_b'], ['ապոլո', 'living_b'], ['նեքսթ', 'living_b'], ['ատլանտիկ', 'living_b'],
      ['անապա', 'living_b'], ['անիտա', 'living_b'], ['այսբերգ', 'living_b'],
      ['չեստեր', 'living_b'], ['միրաժ', 'living_b'], ['հարմոնիա', 'living_b'], ['աֆինա', 'living_b'],
      ['էնզո', 'living_b'], ['կոմբի', 'living_b'], ['ֆորտե', 'living_b'], ['կարոլինա', 'living_b'], ['ամելի', 'living_b'],
      ['կլասիկ', 'living_c'], ['պրահա', 'living_c'], ['պեկին', 'living_c'], ['էլբա', 'living_c']
    ],
    war: [
      ['անկյունային', 'wardrobe_a'], ['էլեգանտ', 'wardrobe_a'], ['կատանա', 'wardrobe_a'], ['կարոլինա', 'wardrobe_a'],
      ['կատանա մինի', 'wardrobe_b'], ['катана мини', 'wardrobe_b'], ['ատլանտա', 'wardrobe_b'], ['վարշավա', 'wardrobe_b'], ['ռիո', 'wardrobe_b'], ['րիո', 'wardrobe_b'],
      ['դանա', 'wardrobe_b'], ['ստանդարտ', 'wardrobe_b'], ['հարմոնիա', 'wardrobe_b'],
      ['գլորիա', 'wardrobe_c'], ['վիեննա', 'wardrobe_c'], ['մունլայթ', 'wardrobe_c'], ['նիրվանա', 'wardrobe_c'], ['ֆորտե', 'wardrobe_c'],
      ['մոնա լիզա', 'wardrobe_a'], ['ռաֆայել', 'wardrobe_b'],
      ['պրեմիեր', 'wardrobe_d']
    ]
  };

  function ocrEditDist(a, b){
    const m = a.length, n = b.length;
    if (Math.abs(m - n) > 2) return 9;
    let prev = Array.from({ length: n + 1 }, (_, i) => i);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      let rowMin = i;
      for (let j = 1; j <= n; j++) {
        const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        cur.push(v);
        if (v < rowMin) rowMin = v;
      }
      if (rowMin > 2) return 9;
      prev = cur;
    }
    return prev[n];
  }

  function fuzzyClassify(norm){
    const folded = ocrFold(norm);
    const words = norm.split(/[\s\-_/]+/).filter(w => w.length >= 2);
    if (!words.length) return '';
    const fWords = folded.split(/[\s\-_/]+/).filter(w => w.length >= 2);
    const pairs = [], fPairs = [];
    for (let i = 0; i < words.length - 1; i++) pairs.push(words[i] + ' ' + words[i + 1]);
    for (let i = 0; i < fWords.length - 1; i++) fPairs.push(fWords[i] + ' ' + fWords[i + 1]);
    const tokens = words.concat(pairs);
    const fTokens = fWords.concat(fPairs);

    let grp = '', bestT = 9;
    for (const [gName, kws] of FUZZY_TYPES) {
      for (const kw of kws) {
        const fkw = ocrFold(kw);
        if (fkw.length >= 5 && folded.includes(fkw) && 0 < bestT) { bestT = 0; grp = gName; break; }
        for (let wi = 0; wi < words.length; wi++) {
          const w = words[wi];
          if (w.length < 4) continue;
          const d1 = ocrEditDist(w, kw);
          const d2 = fWords[wi] ? ocrEditDist(fWords[wi], fkw) : 9;
          const d = Math.min(d1, d2);
          if (d <= (kw.length <= 5 ? 1 : 2) && d < bestT) { bestT = d; grp = gName; }
        }
      }
    }
    if (!grp) return '';
    if (grp.startsWith('other_')) return grp;
    if (grp === 'sof') {
      if (fTokens.some(t => ocrEditDist(t, ocrFold('բազկաթոռ')) <= 2) || folded.includes(ocrFold('բազկաթոռ'))) return 'sofas_a';
      if (fTokens.some(t => ocrEditDist(t, ocrFold('բազմոց')) <= 2) || folded.includes(ocrFold('բազմոց'))) return 'sofas_b';
      return 'sofas_c';
    }
    if (grp === 'bed') {
      if (/0[.,\s]+9\s*[*xх×]\s*2/i.test(norm)) return 'bedroom_g';
      const dm = norm.match(/(?:^|[\s\/(\-])([2-6])\s*(?:դուռ|двер)/i);
      if (dm) return { '2': 'bedroom_a', '3': /առանց|без/i.test(norm) ? 'bedroom_b' : 'bedroom_c', '4': 'bedroom_d', '5': 'bedroom_e', '6': 'bedroom_f' }[dm[1]];
    }
    if (grp === 'war') {
      const dm = norm.match(/(?:^|[\s\/(\-])([1-6])\s*(?:դուռ|двер)/i);
      if (dm) return { '1': 'other_f', '2': 'wardrobe_a', '3': 'wardrobe_b', '4': 'wardrobe_c', '5': 'wardrobe_d', '6': 'wardrobe_e' }[dm[1]];
    }
    if (grp === 'rec' && (/անկ(?:յու|ու|յեվ|եվ)ն?ային|углов/i.test(norm) || fTokens.some(t => t.length >= 6 && ocrEditDist(t, ocrFold('անկյունային')) <= 2))) return 'recep_b';
    if (grp === 'kit' && /(?:1[.,\s]+6\d?|160)(?=\s|$|մ|м|սմ|см)/i.test(norm)) return 'kitchen_a';
    if (grp === 'liv' && (/(?:տակդիր|տումբա|тумб|подставк)/i.test(norm) || fTokens.some(t => t.length >= 5 && ocrEditDist(t, ocrFold('տակդիր')) <= 1))) {
      return /(?:1[.,\s]+(?:7[1-9]|[89]\d?)(?:\s|$|մ|м)|2(?:\s*(?:մ|м)|[.,\s]+\d\d?)|(?:^|\s)(?:175|180|190|200|210|220|240|250|260)(?:\s|$|սմ|см))/i.test(norm) ? 'living_b' : 'living_a';
    }

    const models = FUZZY_MODELS[grp] || [];
    const isBigBed = grp === 'bed' && /(?:160|180|1[.,\s]+6|1[.,\s]+8)/i.test(norm);
    let bestCode = '', bestD = 9, bestLen = 0;
    for (const [mdl, cd] of models) {
      if (isBigBed && cd === 'bedroom_g') continue;
      const fmdl = ocrFold(mdl);
      if (fmdl.length >= 4 && folded.includes(fmdl) && (0 < bestD || (bestD === 0 && mdl.length > bestLen))) {
        bestD = 0; bestCode = cd; bestLen = mdl.length;
        continue;
      }
      const maxD = mdl.length <= 4 ? 1 : 2;
      for (let ti = 0; ti < tokens.length; ti++) {
        const t = tokens[ti];
        if (t.length < 3) continue;
        const d1 = ocrEditDist(t, mdl);
        const d2 = fTokens[ti] ? ocrEditDist(fTokens[ti], fmdl) : 9;
        const d = Math.min(d1, d2);
        if (d <= maxD && (d < bestD || (d === bestD && mdl.length > bestLen))) {
          bestD = d; bestCode = cd; bestLen = mdl.length;
        }
      }
    }
    return bestCode;
  }

  function classifyByCodeRules(rawName){
    const clean = fixOcrName(String(rawName || '').replace(/\s+/g, ' ').trim());
    if (!clean) return { ignore: true, code: '' };
    const norm = normModel(clean);
    if (isIgnoredItem(norm)) return { ignore: true, code: '' };
    for (let i = 1; i < RULES.length; i++) if (RULES[i].rx.test(norm)) return { ignore: false, code: RULES[i].code };
    const fz = fuzzyClassify(norm);
    return { ignore: false, code: fz || '' };
  }
  const normEv = s => String(s || '').toLowerCase().replace(/և|եւ/g, 'եվ');
  const _WB_L = '(?:^|[\\s,.;:()\\/\\-«»"\'])';
  const _WB_R = '(?=$|[\\s,.;:()\\/\\-«»"\'])';
  const _mkWordRx = body => new RegExp(_WB_L + '(?:' + body + ')' + _WB_R, 'i');
  const EXPLICIT_MARZ_RX = _mkWordRx('մարզ(?:ում|ի|ը)?|область|обл\\.?|марз|marz');
  const STRICT_REGION_RX = _mkWordRx(
    'քանաք[ե]?ռավան|չարենցավան|եղվարդ|եզվարդ|բյուրեղավան|նոր հաճ[ը]?ն|առինջ|պտղնի|ձորաղբյուր|ջրվեժ|զովունի|քասախ|բալահովիտ|մայակովսկի|արզնի|գետարգել|նոր գեղի|արամուս|կամարիս|նոր գյուղ|ակունք|գեղաշեն|գեղադիր|ողջաբերդ|ծաղկաձոր|աղվերան|բջնի|արզական|գետամեջ|մրգաշեն|նոր երզնկա|զովք|վեդի|նոր խարբերդ|այնթապ|մարմարաշեն|հովտաշատ|դարբնիկ|խաչփառ|ղուկասավան|հայանիստ|դաշտավան|գեղանիստ|արբատ|ազատաշեն|մերձավան|փարաքար|արգավանդ|թաիրով|մուսալեռ|պտղունք|վաղարշապատ|մեծամոր|ապարան|թալին|օշական|կարբի|բյուրական|գյումրի|արթիկ|մարալիկ|վանաձոր|ալավերդի|սպիտակ|ստեփանավան|տաշիր|իջեվան|դիլիջան|նոյեմբերյան|գավառ|մարտունի|վարդենիս|ճամբարակ|եղեգնաձոր|եզեգնաձոր|ջերմուկ|վայք|կապան|գորիս|սիսիան|մեղրի|քաջարան'
    + '|канакераван|чаренцаван|егвард|бюрегаван|нор ачин|ариндж|пхтни|дзорахпюр|джрвеж|зовуни|касах|арзни|гетаргел|нор геги|арамус|гегашен|цагхкадзор|цахкадзор|веди|айнтап|мердзаван|паракар|аргаванд|таиров|мусалер|вагаршапат|мецамор|гюмри|ванадзор|иджеван|дилижан|гавар|мартуни|ехегнадзор|капан|горис|сисиан'
    + '|charentsavan|yeghvard|egvard|byureghavan|nor hachn|arinj|ptghni|dzoraghbyur|jrvezh|zovuni|kasakh|arzni|vedi|merdzavan|parakar|argavand|tairov|vagharshapat|metsamor|aparan|talin|gyumri|artik|vanadzor|alaverdi|spitak|stepanavan|tashir|ijevan|dilijan|noyemberyan|gavar|martuni|vardenis|yeghegnadzor|jermuk|vayk|kapan|goris|sisian|meghri|kajaran'
  );
  const AMBIGUOUS_REGION_RX = _mkWordRx(
    'աբովյան|շիրակ|արարատ|սեվան|բերդ|պռոշյան|կոտայք|լոռի|գառնի|աշտարակ|հրազդան|մասիս|արտաշատ|էջմիածին|արմավիր|սյունիք|տավուշ|գեղարքունիք|արագածոտն|վայոց ձոր'
    + '|абовян|ширак|арарат|севан|берд|прошян|котайк|лори|гарни|аштарак|раздан|масис|арташат|эчмиадзин|армавир|сюник|тавуш|гегаркуник|арагацотн|вайоц дзор'
    + '|abovyan|shirak|ararat|sevan|berd|proshyan|kotayk|lori|garni|ashtarak|hrazdan|masis|artashat|echmiadzin|ejmiatsin|armavir|syunik|tavush|gegharkunik|aragatsotn|vayots dzor'
  );
  const EXPLICIT_YEREVAN_RX = _mkWordRx('(?:ք\\.?\\s*|г\\.?\\s*)?(?:երեվան(?:ում|ի)?|երվան|ереван(?:е)?|yerevan|erevan)');
  const YEREVAN_DIST_RX = _mkWordRx(
    'աջափնյակ|արաբկիր|ավան|դավթաշեն|էրեբունի|կենտրոն|մալաթիա|սեբաստիա|նոր նորք|նորք|նուբարաշեն|շենգավիթ|քանաքեռ|զեյթուն|չարբախ|նորագավիթ|մասիվ|բանգլադեշ|հաղթանակ|սարի թաղ|կոնդ|սիլիկյան|վարդաշեն|նոր արեշ|կարմիր բլուր'
    + '|ачапняк|арабкир|аван|давидашен|эребуни|кентрон|малатия|себастия|нор норк|норк|нубарашен|шенгавит|канакер|зейтун|чарбах|норагавит|массив|бангладеш|ахтанак|сари таг|конд'
    + '|ajapnyak|arabkir|avan|davtashen|erebuni|kentron|malatia|sebastia|nor nork|nork|nubarashen|shengavit|kanaker|zeytun|charbakh|noragavit'
  );
  const STREET_CTX_RX = /(?:աբովյան|շիրակ|արարատ|սեվան|բերդ|պռոշյան|կոտայք|լոռի|գառնի|աշտարակ|հրազդան|մասիս|արտաշատ|էջմիածին|արմավիր|абовян|ширак|арарат|севан|берд|прошян|котайк|лори|гарни|аштарак|раздан|масис|арташат|эчмиадзин|армавир)[ա-ֆа-яa-z]*\s+(?:փ\.|փող\.|փողոց|պող\.|պողոտա|խճ\.|խճուղի|նրբ\.|նրբանցք|զանգված|ул\.|улица|пр\.|проспект|шоссе|пер\.|st\.|str\.?|ave\.?)|(?:փ\.|փող\.|փողոց|պող\.|պողոտա|ул\.|улица|пр\.|проспект)\s*(?:աբովյան|շիրակ|արարատ|սեվան|բերդ|պռոշյան|абовян|ширак|арарат|севан|берд|прошян)/i;
  const isRegionAddress = s => {
    const low = normEv(s);
    return EXPLICIT_MARZ_RX.test(low) || STRICT_REGION_RX.test(low) || AMBIGUOUS_REGION_RX.test(low);
  };
  const isYerevanAddress = s => {
    const low = normEv(s);
    if (EXPLICIT_MARZ_RX.test(low) || STRICT_REGION_RX.test(low)) return false;
    if (EXPLICIT_YEREVAN_RX.test(low)) return true;
    if (YEREVAN_DIST_RX.test(low) && (!AMBIGUOUS_REGION_RX.test(low) || STREET_CTX_RX.test(low))) return true;
    return false;
  };
  const detectZone = s => {
    const trimmed = String(s || '').trim();
    if (!trimmed) return 'city';
    return isYerevanAddress(trimmed) ? 'city' : 'reg';
  };

  window.ocrClassifyByCode = classifyByCodeRules;
  window.ocrFixName = fixOcrName;
  window.OCR_UTILS = {
    COLOR_STOP_RX,
    normText,
    normModel,
    fbKey,
    extractPhoneKeys,
    normAddrKey,
    stripColors,
    ocrFold,
    detectZone,
    isYerevanAddress,
    isRegionAddress,
    lookupCustomMap,
    classifyProduct,
    countGarbledLatin,
    _setMaps(cloud, local) {
      CLOUD_MAP = (cloud && typeof cloud === 'object') ? Object.assign({}, cloud) : {};
      LOCAL_MAP = (local && typeof local === 'object') ? Object.assign({}, local) : {};
      _mapIdx = null;
    }
  };

  function classifyProduct(rawName){
    const clean = fixOcrName(String(rawName || '').replace(/\s+/g, ' ').trim());
    if (!clean) return { ignore: true };
    const norm = normModel(clean);
    if (isIgnoredItem(norm)) return { ignore: true };
    const mapped = lookupCustomMap(clean);
    if (mapped && BON_BY_CODE[mapped]) return { ignore: false, code: mapped };
    for (let i = 1; i < RULES.length; i++) if (RULES[i].rx.test(norm)) return { ignore: false, code: RULES[i].code };
    const fz = fuzzyClassify(norm);
    return { ignore: false, code: fz || '' };
  }
  if (window.OCR_CLASSIFIER_ONLY) return;

  function enhanceInvoiceCanvas(cv){
    try {
      const w = cv.width, h = cv.height;
      if (!w || !h) return;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      const img = ctx.getImageData(0, 0, w, h);
      const d = img.data, len = d.length;
      const hist = new Uint32Array(256);
      let total = 0;
      for (let i = 0; i < len; i += 8) {
        const y = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
        hist[y]++; total++;
      }
      if (!total) return;
      let lo = 0, hi = 255, acc = 0;
      const loCut = total * 0.025, hiCut = total * 0.975;
      for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= loCut) { lo = v; break; } }
      acc = 0;
      for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= hiCut) { hi = v; break; } }
      const span = Math.max(48, hi - lo);
      const lut = new Uint8Array(256);
      for (let v = 0; v < 256; v++) {
        let nv = ((v - lo) * 255) / span;
        nv = (nv - 128) * 1.12 + 128;
        lut[v] = nv < 0 ? 0 : (nv > 255 ? 255 : nv | 0);
      }
      for (let i = 0; i < len; i += 4) {
        const gVal = lut[(d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8];
        d[i] = d[i + 1] = d[i + 2] = gVal;
      }
      ctx.putImageData(img, 0, 0);
    } catch (e) {}
  }

  function calcSharpness(src, sx, sy, sw, sh){
    try {
      const cw = 192, ch = 192;
      const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
      const cx = cv.getContext('2d', { willReadFrequently: true });
      cx.drawImage(src, sx, sy, sw, sh, 0, 0, cw, ch);
      const d = cx.getImageData(0, 0, cw, ch).data;
      const gray = new Uint8Array(cw * ch);
      for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
        gray[i] = (d[p] * 77 + d[p + 1] * 150 + d[p + 2] * 29) >> 8;
      }
      let sum = 0, sumSq = 0, n = 0;
      for (let y = 1; y < ch - 1; y++) {
        const row = y * cw;
        for (let x = 1; x < cw - 1; x++) {
          const i = row + x;
          const lap = (gray[i] << 2) - gray[i - 1] - gray[i + 1] - gray[i - cw] - gray[i + cw];
          sum += lap; sumSq += lap * lap; n++;
        }
      }
      cv.width = cv.height = 0;
      if (!n) return 100;
      const mean = sum / n;
      return (sumSq / n) - mean * mean;
    } catch (e) { return 100; }
  }

async function compressImage(file){
    if (file && file._preB64) return file._preB64;
    const isCrop = !!(file && file._isCropped);
    const maxSide = isCrop ? 1500 : 1600;
    const encodeCv = cv => {
      try {
        const wUrl = cv.toDataURL('image/webp', 0.85);
        if (wUrl && wUrl.indexOf('data:image/webp') === 0) return wUrl.split(',').pop();
      } catch (e) {}
      return cv.toDataURL('image/jpeg', 0.85).split(',').pop();
    };
    const warnIfBlurry = (cv, w, h) => {
      if (isCrop) return;
      const sharp = calcSharpness(cv, 0, 0, w, h);
      if (typeof sharp === 'number' && sharp < 10 && window.toast) {
        toast('Фото кажется размытым — проверьте цифры после распознавания');
      }
    };
    if (window.createImageBitmap) {
      let bmp = null;
      try {
        try {
          bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
        } catch (optErr) {
          bmp = await createImageBitmap(file);
        }
        let w = bmp.width, h = bmp.height;
        if (w > maxSide || h > maxSide) {
          if (w > h) { h = Math.round(h * maxSide / w); w = maxSide; }
          else { w = Math.round(w * maxSide / h); h = maxSide; }
        }
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        const ctx = cv.getContext('2d');
        if (ctx) {
          try { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; } catch (e) {}
          ctx.drawImage(bmp, 0, 0, w, h);
        }
        try { bmp.close(); } catch (e) {}
        bmp = null;
        warnIfBlurry(cv, w, h);
        if (!isCrop) enhanceInvoiceCanvas(cv);
        const out = encodeCv(cv);
        cv.width = cv.height = 0;
        return out;
      } catch (e) {
        if (bmp) { try { bmp.close(); } catch (ce) {} }
      }
    }
    const url = URL.createObjectURL(file);
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        if (w > maxSide || h > maxSide) { if (w > h) { h = Math.round(h * maxSide / w); w = maxSide; } else { w = Math.round(w * maxSide / h); h = maxSide; } }
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        const ctx = cv.getContext('2d');
        if (ctx) {
          try { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; } catch (e) {}
          ctx.drawImage(img, 0, 0, w, h);
        }
        warnIfBlurry(cv, w, h);
        if (!isCrop) enhanceInvoiceCanvas(cv);
        const out = encodeCv(cv);
        cv.width = cv.height = 0;
        res(out);
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Ошибка чтения фото')); };
      img.src = url;
    });
  }

  const warmGeminiHost = () => {
    try {
      fetch(getOcrProxy() + "/health", { keepalive: true }).catch(() => {});
    } catch (e) {}
  };

async function askGemini(b64){
    try { localStorage.removeItem('OCR_FAST_MDL'); } catch (e) {}
    const cleanB64 = String(b64 || '');
    const mime = cleanB64.indexOf('UklGR') === 0 ? 'image/webp' : (cleanB64.indexOf('iVBOR') === 0 ? 'image/png' : 'image/jpeg');
    const proxyUrl = getOcrProxy();
    if (!window._fbAuthDone && window._fbAuthReady) {
      try { await Promise.race([window._fbAuthReady, new Promise(r => setTimeout(r, 4000))]); } catch (e) {}
    }
    const getAuthTok = async force => {
      try {
        const u = window.firebase && firebase.apps && firebase.apps.length && firebase.auth && firebase.auth().currentUser;
        return (u && typeof u.getIdToken === 'function') ? await u.getIdToken(!!force) : '';
      } catch (e) { return ''; }
    };
    let idTok = await getAuthTok(false);
    if (!idTok) throw new Error('Нет авторизации Firebase');
    const prompt = 'Накладная EuroBaza (HY/RU/EN).\nВАЖНО: Если на фото НЕТ накладной, если снимок пустой, черный, темный, смазанный или это не накладная — верни items: [], doc: "", addr: "", phone: "". Категорически запрещено выдумывать или генерировать несуществующие товары!\ndoc=номер СТРОГО только из строки «Վաճառքի փաստաթուղթ №» или «Վաճառքի փաստաթուղթ:» (цифры и дефис, обычно 0000-XXXXX, если строки нет — пустая строка ""). КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНО брать номер из Բեռնափոխադրման թերթիկ или Մեքենա №.\naddr=ПОЛНЫЙ адрес доставки из ячейки столбца «Տեղափոխման հասցե» (1-я строка таблицы) на языке оригинала HY/RU (город/марз, район, улица, дом, здание/квартира/этаж/лифт), БЕЗ номеров телефона. Если нет — пустая строка "", не писать none.\nphone=все номера телефона клиента из ячейки «Տեղափոխման հասցե» (обычно 1-2 армянских номера формата 0XX XX XX XX в конце ячейки, часто разорванные переносом строки — склей перенос в полный 9-значный номер 0XX XX XX XX; если несколько — через запятую; если нет — пустая строка "").\nВАЖНО для name: названия мебели и моделей написаны на АРМЯНСКОМ (например Նիցցա, Տոռ, Տոսկանա) — КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНО читать похожие армянские буквы как латиницу (Ն/Լ≠L, ի≠h, ց≠g, ա≠w, ո≠n, Տ≠S; пиши Նիցցա, а НЕ Lhggw!). Латиницей оставляй только настоящие иностранные слова/бренды (Letto, Loft, Modern, Classic, Lux, Smart и т.п.).\nitems=[{name:ТОЛЬКО РЕАЛЬНЫЙ ТЕКСТ из таблицы Ապրանքի անվանումը, qty:целое число СТРОГО из столбца Քանակ; если столбец Քանակ обрезан, скрыт, стёрт, размыт или цифра не читается — СТРОГО верни qty: 0, КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНО угадывать или подставлять 1!}] СТРОГО ИСКЛЮЧИ услуги доставки/перевозки (Տեղափոխություն, Առաքում, Доставка), сборки/монтажа/установки (Հավաքում, Կահույքի հավաքում, Հավաքման ծառայություն, Մոնտաժ, Տեղադրում, Сборка), подъёма (Բարձրացում) и фурнитуры. Если таблица с товарами не видна — items=[].';
    const schema = {
      type: 'OBJECT',
      properties: {
        doc: { type: 'STRING' },
        addr: { type: 'STRING' },
        phone: { type: 'STRING' },
        items: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              name: { type: 'STRING' },
              qty: { type: 'INTEGER' }
            },
            required: ['name', 'qty']
          }
        }
      },
      required: ['doc', 'addr', 'phone', 'items']
    };
    const baseModels = ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest'];
    const readSkip = () => {
      try {
        const raw = JSON.parse(localStorage.getItem('OCR_SKIP_MDL') || '{}') || {};
        const now = Date.now(), clean = {};
        for (const k in raw) if (raw[k] > now) clean[k] = raw[k];
        return clean;
      } catch (e) { return {}; }
    };
    const markSkip = (mdl, mins) => {
      try {
        const s = readSkip();
        s[mdl] = Date.now() + mins * 60000;
        localStorage.setItem('OCR_SKIP_MDL', JSON.stringify(s));
      } catch (e) {}
    };
    const getCurKeyIdx = () => {
      try {
        const n = parseInt(localStorage.getItem('OCR_CUR_KEY') || '0', 10);
        return (Number.isFinite(n) && n >= 0 && n < 20) ? n : 0;
      } catch (e) { return 0; }
    };
    const setCurKeyIdx = ki => {
      try { localStorage.setItem('OCR_CUR_KEY', String(ki)); } catch (e) {}
    };
    const getOrderedModels = () => {
      const skip = readSkip();
      let list = baseModels.filter(m => !skip[m]);
      if (!list.length) list = baseModels.slice();
      try {
        const fc = JSON.parse(localStorage.getItem('OCR_FAST_MDL_V2') || 'null');
        if (fc && fc.m && /lite/.test(fc.m) && fc.t > Date.now() - 20 * 60000 && list.includes(fc.m)) {
          list = [fc.m].concat(list.filter(x => x !== fc.m));
        }
      } catch (e) {}
      return list;
    };
    const buildPayload = (mdl, mode) => {
      let genCfg;
      if (mode === 2) {
        genCfg = { responseMimeType: 'application/json', temperature: 0 };
      } else if (mode === 1) {
        genCfg = { responseMimeType: 'application/json', responseSchema: schema, maxOutputTokens: 768, temperature: 0 };
      } else {
        genCfg = {
          responseMimeType: 'application/json',
          responseSchema: schema,
          maxOutputTokens: 768,
          temperature: 0,
          mediaResolution: 'MEDIA_RESOLUTION_HIGH'
        };
        if (/gemini-2\.5/.test(mdl)) {
          genCfg.thinkingConfig = { thinkingBudget: 0 };
        } else if (/lite/.test(mdl)) {
          genCfg.thinkingConfig = { thinkingLevel: 'MINIMAL' };
        } else {
          genCfg.thinkingConfig = { thinkingLevel: 'LOW' };
        }
      }
      return {
        contents: [{ role: 'user', parts: [{ text: prompt }, { inlineData: { mime_type: mime, data: cleanB64 } }] }],
        generationConfig: genCfg
      };
    };
    const callModel = async (mdl, timeoutMs, extSignal) => {
      for (const mode of [0, 1, 2]) {
        const ctrl = new AbortController();
        let timedOut = false;
        const onExtAbort = () => { try { ctrl.abort(); } catch (e) {} };
        if (extSignal) {
          if (extSignal.aborted) return { ok: false, err: '' };
          extSignal.addEventListener('abort', onExtAbort, { once: true });
        }
        const tId = setTimeout(() => { timedOut = true; try { ctrl.abort(); } catch (e) {} }, timeoutMs);
        try {
          const reqBody = JSON.stringify({ model: mdl, keyIdx: getCurKeyIdx(), payload: buildPayload(mdl, mode) });
          let res = await fetch(proxyUrl + '/ocr', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + idTok },
            signal: ctrl.signal,
            body: reqBody
          });
          if (res.status === 401) {
            const fresh = await getAuthTok(true);
            if (fresh) {
              idTok = fresh;
              res = await fetch(proxyUrl + '/ocr', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + idTok },
                signal: ctrl.signal,
                body: reqBody
              });
            }
          }
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            const msg = (errData.error && errData.error.message) ? errData.error.message : ('HTTP ' + res.status);
            if (res.status === 400 && mode < 2) continue;
            if (res.status === 429) markSkip(mdl, 2);
            else if (res.status === 404) markSkip(mdl, 720);
            return { ok: false, err: msg };
          }
          const usedIdx = parseInt(res.headers.get('X-EB-Key-Idx') || '', 10);
          if (Number.isFinite(usedIdx)) setCurKeyIdx(usedIdx);
          const data = await res.json();
          if (data && Array.isArray(data.candidates) && data.candidates.length) {
            return { ok: true, json: data };
          }
          return { ok: false, err: 'Пустой ответ модели' };
        } catch (e) {
          if (extSignal && extSignal.aborted) return { ok: false, err: '' };
          return { ok: false, err: timedOut ? 'Таймаут сети' : ((e && e.message) || 'Нет связи') };
        } finally {
          clearTimeout(tId);
          if (extSignal) extSignal.removeEventListener('abort', onExtAbort);
        }
      }
      return { ok: false, err: 'Ошибка параметров запроса' };
    };
    const raceTwo = (m1, m2, timeoutMs) => new Promise(resolve => {
      const c1 = new AbortController(), c2 = new AbortController();
      let timer = null, p2Started = false, settled = false, doneCount = 0, firstErr = '';
      const finish = (ok, payload) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (ok) {
          try { c1.abort(); } catch (e) {}
          try { c2.abort(); } catch (e) {}
          resolve({ ok: true, mdl: payload.mdl, json: payload.json });
        } else {
          resolve({ ok: false, err: payload, p2Tried: p2Started });
        }
      };
      const onFail = (err, isP1) => {
        doneCount++;
        if (!firstErr && err) firstErr = err;
        if (isP1 && !p2Started) { finish(false, firstErr); return; }
        if (doneCount >= 2) finish(false, firstErr);
      };
      callModel(m1, timeoutMs, c1.signal).then(r => {
        if (r.ok) finish(true, { mdl: m1, json: r.json });
        else onFail(r.err, true);
      });
      timer = setTimeout(() => {
        if (settled) return;
        p2Started = true;
        callModel(m2, timeoutMs, c2.signal).then(r => {
          if (r.ok) finish(true, { mdl: m2, json: r.json });
          else onFail(r.err, false);
        });
      }, 2600);
    });

    const parseResp = data => {
      const cand = Array.isArray(data && data.candidates) ? data.candidates[0] : null;
      const parts = (cand && cand.content && Array.isArray(cand.content.parts)) ? cand.content.parts : [];
      const ans = parts.find(p => p && !p.thought && typeof p.text === 'string') || parts[parts.length - 1];
      const parsedRaw = JSON.parse(((ans && ans.text) || '{}').replace(/```json|```/gi, '').trim());
      const parsed = (parsedRaw && typeof parsedRaw === 'object') ? parsedRaw : {};
      const items = [];
      (Array.isArray(parsed.items) ? parsed.items : []).forEach(x => {
        if (!x || typeof x !== 'object') return;
        const name = fixOcrName(String(x.name || '').trim());
        const rawQty = Number(x.qty);
        const qty = (Number.isFinite(rawQty) && rawQty >= 1) ? Math.round(rawQty) : 0;
        if (!name) return;
        const cls = classifyProduct(name);
        if (!cls.ignore) items.push({ name, qty, code: cls.code || '' });
      });
      const doc = String((parsed && parsed.doc) || '').replace(/^[^0-9]+/, '').trim();
      const fmtAmPhone = s => {
        const d = String(s || '').replace(/\D+/g, '');
        if (d.length === 9 && d[0] === '0') return d.slice(0, 3) + ' ' + d.slice(3, 5) + ' ' + d.slice(5, 7) + ' ' + d.slice(7, 9);
        return String(s || '').replace(/\s+/g, ' ').trim();
      };
      const phoneRx = /0\d{2}[\s-]?\d{2}[\s-]?\d{2}[\s-]?\d{2}/g;
      let addr = String((parsed && parsed.addr) || '').replace(/\s+/g, ' ').trim();
      let rawPhone = String((parsed && parsed.phone) || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
      const pMatches = rawPhone.match(phoneRx) || [];
      let phones = pMatches.map(fmtAmPhone);
      if (!phones.length && rawPhone) phones = rawPhone.split(/[,;]+/).map(x => x.trim()).filter(Boolean);
      const addrPhones = addr.match(phoneRx) || [];
      if (addrPhones.length) {
        if (!phones.length) phones = addrPhones.map(fmtAmPhone);
        addr = addr.replace(phoneRx, ' ').replace(/[,;\s]+$/g, '').replace(/\s{2,}/g, ' ').trim();
      }
      const phone = Array.from(new Set(phones.filter(Boolean))).join(', ');
      return { doc, addr, phone, items };
    };

    const passTimeouts = [7200, 10500];
    const passWaits = [0, 350];
    let j = null, winMdl = '', lastErr = '';
    for (let p = 0; p < passTimeouts.length; p++) {
      if (passWaits[p] > 0) await new Promise(r => setTimeout(r, passWaits[p]));
      const avail = getOrderedModels();
      if (!avail.length) break;
      let startIdx = 0;
      if (p === 0 && avail.length >= 2) {
        const rr = await raceTwo(avail[0], avail[1], passTimeouts[p]);
        if (rr.ok) { j = rr.json; winMdl = rr.mdl; break; }
        if (rr.err) lastErr = rr.err;
        startIdx = rr.p2Tried ? 2 : 1;
      }
      for (let idx = startIdx; idx < avail.length; idx++) {
        const mdl = avail[idx];
        const r = await callModel(mdl, passTimeouts[p], null);
        if (r.ok) { j = r.json; winMdl = mdl; break; }
        if (r.err) lastErr = r.err;
      }
      if (j) break;
    }
    if (!j) throw new Error(lastErr || 'Сервер распознавания не ответил');
    let out = { doc: '', addr: '', phone: '', items: [] };
    try { out = parseResp(j); } catch (e) { out = { doc: '', addr: '', phone: '', items: [] }; }
    if (!out.items.length) {
      const altMdl = getOrderedModels().find(m => m !== winMdl);
      if (altMdl) {
        const sr = await callModel(altMdl, 4500, null);
        if (sr.ok) {
          try {
            const altOut = parseResp(sr.json);
            if (altOut.items.length) { out = altOut; winMdl = altMdl; }
          } catch (e) {}
        }
      }
    }
    const baseGarbled = countGarbledLatin(out.items);
    if (baseGarbled > 0 && winMdl !== 'gemini-2.5-flash') {
      const hiRes = await callModel('gemini-2.5-flash', 6500, null);
      if (hiRes.ok) {
        try {
          const hiOut = parseResp(hiRes.json);
          if (hiOut.items.length && countGarbledLatin(hiOut.items) < baseGarbled) {
            if (!hiOut.doc && out.doc) hiOut.doc = out.doc;
            if (!hiOut.addr && out.addr) hiOut.addr = out.addr;
            if (!hiOut.phone && out.phone) hiOut.phone = out.phone;
            out = hiOut;
            winMdl = 'gemini-2.5-flash';
          }
        } catch (e) {}
      }
    }
    if (winMdl && /lite/.test(winMdl)) {
      try { localStorage.setItem('OCR_FAST_MDL_V2', JSON.stringify({ m: winMdl, t: Date.now() })); } catch (e) {}
    } else {
      try { localStorage.removeItem('OCR_FAST_MDL_V2'); } catch (e) {}
    }
    return out;
  }
  const saveOcrDraft = (rows, isCity, docNum, addr, phone) => {
    try {
      if (!rows || !rows.length) {
        sessionStorage.removeItem("OCR_BON_DRAFT");
        return;
      }
      let car = '', uid = '';
      try { car = (localStorage.getItem('USER_CAR') || '').trim().toUpperCase(); } catch (e) {}
      try { uid = (localStorage.getItem('ADM_UID') || '').trim(); } catch (e) {}
      sessionStorage.setItem("OCR_BON_DRAFT", JSON.stringify({ rows, isCity: !!isCity, docNum: docNum || '', addr: addr || '', phone: phone || '', car, uid }));
    } catch (e) {}
  };

  function openBonusInvoiceModal(items, defaultIsCity, docNum, batchOpts, rawAddr, rawPhone){
    let cleanDoc = String(docNum || '').trim();
    const cleanAddr = String(rawAddr || '').trim();
    const cleanPhone = String(rawPhone || '').trim();
    const getDocKey = () => cleanDoc.replace(/[^0-9A-Za-z_-]+/g, '_').replace(/^_+|_+$/g, '');
    if (!Array.isArray(items) || !items.length) return;
    items = items.filter(x => x && x.name && !classifyProduct(x.name).ignore);
    if (!items.length) return;
    let m = g('ocrBonMdl'); if (m) { if (typeof m._obClose === 'function') m._obClose('replaced'); else m.remove(); }
    let isCity = defaultIsCity === 'reg' ? false : (defaultIsCity === 'city' ? true : !!defaultIsCity);
    const rows = items.map(x => {
      const c = (x.code && BON_BY_CODE[x.code]) ? x.code : (x.origCode !== undefined ? '' : (classifyProduct(x.name).code || ''));
      const orig = x.origCode !== undefined ? String(x.origCode || '') : c;
      const rq = Number(x.qty);
      const q = (Number.isFinite(rq) && rq >= 1) ? Math.round(rq) : 0;
      return { name: x.name, qty: q, code: c, origCode: orig, edited: !!x.edited && !!c && c !== orig };
    });
    saveOcrDraft(rows, isCity, cleanDoc, cleanAddr, cleanPhone);
    const CAT_ICO = EB_CAT.CAT_ICO || {};
    const catsList = Array.from(new Set(BON_ITEMS.map(x => x.cat)));
    const openCatPicker = rowIdx => {
      const r = rows[rowIdx]; if (!r) return;
      let pm = g('ocrCatMdl'); if (pm) pm.remove();
      let selCat = (r.code && BON_BY_CODE[r.code]) ? BON_BY_CODE[r.code].cat : 'all', q = '';
      pm = document.createElement('div'); pm.id = 'ocrCatMdl'; pm.className = 'cm open';
      pm.innerHTML = '<div class="cm-b ob-pk-box"><div class="ob-pk-hd"><div><b>Категория бонусов</b><small data-no-i18n="1">' + esc(r.name) + '</small></div><button type="button" class="pt-x" id="obPkX">✕</button></div><div class="ob-pk-srch"><input id="obPkInp" type="search" placeholder="Поиск мебели..."></div><div class="ob-pk-chips" id="obPkChips"><button type="button" data-c="all" class="' + (selCat === 'all' ? 'on' : '') + '">Все</button>' + catsList.map(c => '<button type="button" data-c="' + esc(c) + '" class="' + (selCat === c ? 'on' : '') + '">' + (CAT_ICO[c] || '📦') + ' ' + esc(c) + '</button>').join('') + '</div><div class="ob-pk-list" id="obPkList"></div></div>';
      document.body.appendChild(pm);
      const closePk = instant => { if (!instant && window.closeSheet) window.closeSheet(pm, () => pm.remove()); else pm.remove(); };
      g('obPkX').onclick = () => closePk(); pm.onclick = ev => { if (ev.target === pm) closePk(); };
      if (window.bindSheetDrag) window.bindSheetDrag(pm, pm.querySelector('.ob-pk-box'), pm.querySelector('.ob-pk-hd'), () => closePk(true));
      const drawItems = () => {
        const box = g('obPkList');
        const qTokens = normSearch(q).split(' ').filter(Boolean);
        const list = BON_ITEMS.filter(it => {
          if (selCat !== 'all' && it.cat !== selCat) return false;
          if (!qTokens.length) return true;
          const hay = normSearch(it.name + ' ' + it.cat + ' ' + (HY_PICK_KW[it.code] || ''));
          return qTokens.every(t => hay.includes(t));
        });
        if (!list.length) { box.innerHTML = '<div class="pt-empty">Ничего не найдено</div>'; return; }
        box.innerHTML = list.map(it => {
          const on = r.code === it.code, pr = it.one ? it.p1 : (isCity ? it.p1 : it.p2);
          return '<button type="button" class="ob-pk-it' + (on ? ' on' : '') + '" data-code="' + it.code + '"><span>' + (CAT_ICO[it.cat] || '📦') + '</span><span class="ob-pk-tx"><b>' + esc(it.name) + '</b><small>' + esc(it.cat) + '</small></span><span class="ob-pk-pr">' + fm(pr) + ' ' + CUR + '</span></button>';
        }).join('');
      };
      g('obPkChips').onclick = ev => { const b = ev.target.closest('button[data-c]'); if (!b) return; selCat = b.dataset.c; g('obPkChips').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); drawItems(); };
      g('obPkInp').oninput = ev => { q = ev.target.value.trim().toLowerCase(); drawItems(); };
      g('obPkList').onclick = ev => { const it = ev.target.closest('button[data-code]'); if (!it) return; r.code = it.dataset.code; r.edited = !!(r.code && r.code !== r.origCode); closePk(); renderRows(); };
      drawItems();
    };

    const addrInfoHtml = (cleanAddr || cleanPhone)
      ? '<div class="ob-addr" id="obAddr">'
        + (cleanAddr ? '<div class="ob-addr-l">📍 <span data-no-i18n="1">' + esc(cleanAddr) + '</span></div>' : '')
        + (cleanPhone ? '<div class="ob-addr-p">📞 <span data-no-i18n="1">' + esc(cleanPhone) + '</span></div>' : '')
        + '</div>'
      : '';
    m = document.createElement('div'); m.id = 'ocrBonMdl'; m.className = 'mdl open';
    m.innerHTML = '<div class="mdl-b pt-box ob-box"><div class="pt-hd"><div class="pt-hd-l"><div class="pt-hd-ic" style="background:rgba(250,204,21,.16);border-color:rgba(250,204,21,.42);color:#fde047">🧮</div><div><div class="pt-hd-t" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span>Бонусы по накладной</span>' + (batchOpts && batchOpts.total > 1 ? '<span class="ob-q-tag">' + batchOpts.idx + ' / ' + batchOpts.total + '</span>' : '') + '</div><div class="pt-hd-s" id="obSub"></div></div></div><button type="button" class="pt-x" id="obX">✕</button></div>'
      + '<div class="ob-zone-w"><div class="ob-seg" id="obZoneSeg"><button type="button" data-z="city" class="' + (isCity ? 'on' : '') + '">🏙️ Город (Ереван)</button><button type="button" data-z="reg" class="' + (!isCity ? 'on' : '') + '">🛣️ Район (Области)</button></div>'
      + addrInfoHtml
      + '<div class="ob-prev-dlv" id="obPrevDlv" hidden></div>'
      + (!cleanAddr ? '<div class="ob-addr-warn" id="obAddrWarn">⚠️ Адрес не распознан — проверьте Город/Район</div>' : '')
      + '<div class="ob-doc-row"><label for="obDocInp">№ накладной:</label><input id="obDocInp" type="text" inputmode="text" autocomplete="off" maxlength="32" placeholder="0000-00000" value="' + esc(cleanDoc) + '"></div>'
      + '</div>'
      + '<div class="pt-list" id="obList"></div>'
      + '<div class="pt-ft"><div class="ob-tot"><span>Будет начислено:</span><b id="obTotSum">0 ' + CUR + '</b></div><button type="button" class="pt-add" id="obSaveBtn"><span>➕ Добавить в бонусы</span></button></div></div>';
    document.body.appendChild(m);
    let _obDone = false, closed = false, saving = false;
    // Информационная сверка адреса и телефона по всем экипажам (deliveryIdx)
    if ((cleanAddr || cleanPhone) && window.firebase && firebase.apps && firebase.apps.length) {
      try {
        const dbChk = firebase.database();
        const pKeys = extractPhoneKeys(cleanPhone);
        const aKey = normAddrKey(cleanAddr);
        const tasks = [];
        pKeys.forEach(pk => tasks.push(dbChk.ref('deliveryIdx/phones/' + pk).once('value').then(s => ({ by: 'phone', v: s && s.val ? s.val() : null })).catch(() => null)));
        if (aKey) tasks.push(dbChk.ref('deliveryIdx/addrs/' + aKey).once('value').then(s => ({ by: 'addr', v: s && s.val ? s.val() : null })).catch(() => null));
        if (tasks.length) {
          Promise.all(tasks).then(resArr => {
            if (closed) return;
            let hit = null, byPhone = false, byAddr = false;
            resArr.forEach(it => {
              if (!it || !it.v || typeof it.v !== 'object') return;
              const rec = it.v;
              if (cleanDoc && rec.doc && String(rec.doc) === cleanDoc && String(rec.car || '') === code) return;
              if (it.by === 'phone') byPhone = true;
              if (it.by === 'addr') byAddr = true;
              if (!hit || (+rec.t || 0) > (+hit.t || 0)) hit = rec;
            });
            const box = g('obPrevDlv');
            if (!box || !hit) return;
            const title = (byPhone && byAddr)
              ? 'Ранее уже была доставка по этому адресу и номеру'
              : (byAddr ? 'Ранее уже была доставка по этому адресу' : 'Ранее уже была доставка по этому номеру');
            const dt = hit.t ? new Date(+hit.t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) : '';
            const parts = [];
            if (hit.car) parts.push('Экипаж ' + String(hit.car));
            if (hit.by) parts.push(String(hit.by));
            if (dt) parts.push(dt);
            if (hit.doc && hit.doc !== '—') parts.push('№ ' + String(hit.doc));
            box.innerHTML = '<div class="ob-prev-dlv-t">ℹ️ <span>' + esc(title) + '</span></div>'
              + (parts.length ? '<div class="ob-prev-dlv-s" data-no-i18n="1">' + esc(parts.join(' · ')) + '</div>' : '');
            box.hidden = false;
          }).catch(() => {});
        }
      } catch (e) {}
    }
    const close = (reason, instant) => {
      if (closed) return;
      closed = true;
      saveOcrDraft(null);
      if (!instant && reason !== 'replaced' && window.closeSheet) window.closeSheet(m, () => m.remove()); else m.remove();
      if (!_obDone && batchOpts && typeof batchOpts.onDone === 'function') {
        _obDone = true;
        batchOpts.onDone(reason || 'closed');
      }
    };
    m._obClose = close;
    g('obX').onclick = () => close('closed'); m.onclick = e => { if (e.target === m) close('closed'); };
    if (window.bindSheetDrag) window.bindSheetDrag(m, m.querySelector('.ob-box'), m.querySelector('.pt-hd'), () => close('closed', true));

    const carCode = (() => { try { return (localStorage.getItem('USER_CAR') || '').trim().toUpperCase(); } catch (e) { return ''; } })();
    const syncSub = () => {
      const docTag = cleanDoc ? ' · № <span data-no-i18n="1">' + esc(cleanDoc) + '</span>' : '';
      if (g('obSub')) g('obSub').innerHTML = carCode && carCode !== 'ADMIN' ? 'Экипаж <b data-no-i18n="1" style="color:#6ee7b7">' + esc(carCode) + '</b> · ' + (isCity ? 'Ереван → Город' : 'Область → Район') + docTag : (carCode === 'ADMIN' ? 'Режим <span data-no-i18n="1">Admin</span>' + docTag : '<span style="color:#fbbf24">⚠️ Экипаж не назначен</span>');
    };
    syncSub();
    const docInp = g('obDocInp');
    if (docInp) {
      docInp.value = cleanDoc;
      docInp.oninput = ev => {
        if (saving) return;
        cleanDoc = String((ev && ev.target ? ev.target.value : docInp.value) || '').trim();
        syncSub();
        saveOcrDraft(rows, isCity, cleanDoc, cleanAddr, cleanPhone);
      };
    }

    const renderRows = () => {
      const box = g('obList');
      if (!rows.length) {
        box.innerHTML = '<div class="pt-empty">Все позиции удалены</div>';
        g('obTotSum').textContent = '0 ' + CUR;
        saveOcrDraft(rows, isCity, cleanDoc, cleanAddr, cleanPhone);
        return;
      }
      let tot = 0;
      const hasNoQty = rows.some(r => !r.qty || r.qty < 1);
      const banner = hasNoQty ? '<div class="ob-qbanner">⚠️ На фото не видно количество — укажите вручную</div>' : '';
      box.innerHTML = banner + rows.map((r, i) => {
        const info = r.code ? BON_BY_CODE[r.code] : null;
        const noQty = !r.qty || r.qty < 1;
        const up = info ? (info.one ? info.p1 : (isCity ? info.p1 : info.p2)) : 0;
        tot += up * (noQty ? 0 : r.qty);
        const pickLabel = info
          ? '<span class="ob-pick-l"><span>' + (CAT_ICO[info.cat] || '📦') + '</span><b>' + esc(info.name) + '</b></span><span class="ob-pick-r"><span class="ob-pick-tag">' + fm(up) + ' ' + CUR + '</span><span>▾</span></span>'
          : '<span class="ob-pick-l"><span>⚠️</span><b style="color:#fbbf24">Выберите категорию бонусов</b></span><span class="ob-pick-r"><span>▾</span></span>';
        return '<div class="ob-card' + (info ? '' : ' unk') + (noQty ? ' noq' : '') + '"><div class="ob-top"><div class="ob-nm" data-no-i18n="1">' + esc(r.name) + '</div><button type="button" class="ob-del" data-i="' + i + '">✕</button></div>'
          + '<button type="button" class="ob-pick' + (info ? '' : ' unk') + '" data-pick="' + i + '">' + pickLabel + '</button>'
          + (noQty ? '<div class="ob-qwarn">⚠️ Количество не видно — укажите вручную</div>' : '')
          + '<div class="ob-bot"><div class="ob-qbox' + (noQty ? ' noq' : '') + '"><button type="button" class="ob-pm" data-act="dec" data-i="' + i + '"' + (r.qty <= 1 ? ' disabled' : '') + '>−</button><b>' + (noQty ? 0 : r.qty) + ' шт</b><button type="button" class="ob-pm" data-act="inc" data-i="' + i + '">+</button></div>'
          + '<div class="ob-pr">' + (noQty ? '<span class="ob-pr-err">Укажите количество</span>' : (info ? (fm(up) + ' × ' + r.qty + ' = <b>' + fm(up * r.qty) + ' ' + CUR + '</b>') : '<span style="color:#fbbf24">Не выбрано</span>')) + '</div></div></div>';
      }).join('');
      g('obTotSum').textContent = fm(tot) + ' ' + CUR;
      saveOcrDraft(rows, isCity, cleanDoc, cleanAddr, cleanPhone);
    };
    window._ocrRefreshTariffs = () => { if (g('ocrBonMdl')) renderRows(); };
    if (!window._ocrTariffSub && typeof EB_CAT.onTariffsChange === 'function') {
      window._ocrTariffSub = true;
      EB_CAT.onTariffsChange(() => { if (typeof window._ocrRefreshTariffs === 'function') window._ocrRefreshTariffs(); });
    }

    g('obZoneSeg').onclick = e => { if (saving) return; const b = e.target.closest('button[data-z]'); if (!b) return; isCity = b.dataset.z === 'city'; g('obZoneSeg').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); syncSub(); renderRows(); };
    g('obList').onclick = e => {
      if (saving) return;
      const pk = e.target.closest('[data-pick]'); if (pk) { openCatPicker(+pk.dataset.pick); return; }
      const del = e.target.closest('.ob-del'); if (del) { rows.splice(+del.dataset.i, 1); renderRows(); return; }
      const pm = e.target.closest('.ob-pm');
      if (pm && rows[+pm.dataset.i]) {
        const row = rows[+pm.dataset.i];
        if (pm.dataset.act === 'inc') row.qty = (row.qty || 0) + 1;
        else if (row.qty > 1) row.qty -= 1;
        renderRows();
      }
    };
    g('obSaveBtn').onclick = async () => {
      if (closed || saving) return;
      const setBtnDisabled = d => { const btn = g('obSaveBtn'); if (btn) btn.disabled = d; };
      if (rows.some(r => !r.qty || r.qty < 1)) {
        const card = g('obList') && g('obList').querySelector('.ob-card.noq');
        if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        window.toast && toast('Укажите количество для всех позиций', 'err');
        return;
      }
      if (rows.some(r => !r.code || !BON_BY_CODE[r.code])) {
        const card = g('obList') && g('obList').querySelector('.ob-card.unk');
        if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        window.toast && toast('Выберите категорию для всех позиций или удалите лишние', 'err');
        return;
      }
      const valid = rows.filter(r => r.code && BON_BY_CODE[r.code] && r.qty > 0);
      if (!valid.length) { window.toast && toast('Выберите категорию хотя бы для одной позиции', 'err'); return; }
      const code = (() => { try { return (localStorage.getItem('USER_CAR') || '').trim().toUpperCase(); } catch (e) { return ''; } })();
      saving = true;
      setBtnDisabled(true);
      try {
        if (!window._fbAuthDone && window._retryFbBoot) window._retryFbBoot();
        if (!window._fbAuthDone && window._fbAuthReady) {
          try { await Promise.race([window._fbAuthReady, new Promise((_, rej) => setTimeout(() => rej(new Error('auth')), 6000))]); } catch (e) {}
        }
        if (closed) return;
        if (!code || !window.firebase || !firebase.apps.length || !window._fbAuthDone) {
          window.toast && toast('Нет связи или не назначен экипаж', 'err');
          return;
        }
        const db = firebase.database();
        const curDocInp = g('obDocInp');
        if (curDocInp && typeof curDocInp.value === 'string') {
          cleanDoc = curDocInp.value.trim();
        }
        const docKey = getDocKey();
        let dup = null, allDocs = {}, sameDocs = [], prevSameDocs = [], dupFromPrev = false;
        const nowD = new Date();
        const pmD = new Date(nowD.getFullYear(), nowD.getMonth() - 1, 1);
        const prevMK = pmD.getFullYear() + '-' + String(pmD.getMonth() + 1).padStart(2, '0');
        if (docKey) {
          const [curSnap, prevSnap] = await Promise.all([
            db.ref('cars/' + code + '/docs').once('value'),
            db.ref('cars/' + code + '/histDocs/' + prevMK).once('value').catch(() => null)
          ]);
          if (closed) return;
          allDocs = (curSnap && typeof curSnap.val === 'function' ? curSnap.val() : null) || {};
          const prevDocs = (prevSnap && typeof prevSnap.val === 'function' ? prevSnap.val() : null) || {};
          const matchDoc = obj => Object.keys(obj).filter(k => obj[k] && (
            k === docKey || k.indexOf(docKey + '__') === 0 ||
            (cleanDoc && obj[k].doc === cleanDoc))).map(k => obj[k])
            .sort((a, b) => (+b.t || 0) - (+a.t || 0));
          sameDocs = matchDoc(allDocs);
          prevSameDocs = matchDoc(prevDocs);
          dup = sameDocs[0] || prevSameDocs[0] || null;
          dupFromPrev = !sameDocs.length && !!prevSameDocs.length;
          if (dup && typeof askC === 'function') {
            const cmEl = g('cm'); if (cmEl) document.body.appendChild(cmEl);
            const byWho = dup.by || (code === 'ADMIN' ? 'админ' : 'коллега');
            const ok = await askC((code === 'ADMIN' ? 'В экипаже ADMIN' : 'Из вашего экипажа') + ' «' + byWho + '» уже добавил эти данные' + (cleanDoc ? ' (№ ' + cleanDoc + ')' : '') + (dupFromPrev ? ' (' + prevMK + ')' : '') + ' в бонусы.\n\nПродолжить или отменить?', 'Продолжить', '⚠️');
            if (closed) return;
            if (!ok) { close('closed'); return; }
          }
        }
        const docP = {}, docItems = [];
        let s = 0, q = 0;
        valid.forEach(r => {
          const info = BON_BY_CODE[r.code], k = info.one ? r.code : (isCity ? r.code : r.code + '_2');
          docP[k] = (docP[k] || 0) + r.qty;
          s += (info.one ? info.p1 : (isCity ? info.p1 : info.p2)) * r.qty; q += r.qty;
          docItems.push({ n: String(r.name || '').trim().slice(0, 120), c: r.code, q: r.qty });
        });
        const meName = (() => { try { return localStorage.getItem('USER_NAME') || (code === 'ADMIN' ? 'Администратор' : 'Водитель'); } catch (e) { return code === 'ADMIN' ? 'Администратор' : 'Водитель'; } })();
        const baseKey = docKey || ('doc_' + Date.now().toString(36));
        const sk = (!allDocs[baseKey] && docKey) ? baseKey : (baseKey + '__' + Date.now().toString(36));
        const SV = firebase.database.ServerValue;
        const tsVal = (SV && SV.TIMESTAMP) ? SV.TIMESTAMP : Date.now();
        const rec = { doc: cleanDoc || '—', by: meName, t: tsVal, sum: s, qty: q, z: isCity ? 1 : 2, p: docP, it: docItems };
        if (cleanAddr) rec.addr = cleanAddr.slice(0, 200);
        if (cleanPhone) rec.phone = cleanPhone.slice(0, 80);
        if (sameDocs.length) rec.rep = sameDocs.length + 1;
        const patch = { ['docs/' + sk]: rec, t: tsVal };
        if (SV && typeof SV.increment === 'function') {
          Object.keys(docP).forEach(k => { patch['qty/' + k] = SV.increment(docP[k]); });
        } else {
          const curQty = (await db.ref('cars/' + code + '/qty').once('value')).val() || {};
          if (closed) return;
          Object.keys(docP).forEach(k => { patch['qty/' + k] = (+curQty[k] || 0) + docP[k]; });
        }
        await db.ref('cars/' + code).update(patch);
        if (code !== 'ADMIN' && (cleanAddr || cleanPhone)) {
          try {
            const idxRec = { car: String(code || '').slice(0, 16), by: String(meName || '').slice(0, 60), doc: String(cleanDoc || '—').slice(0, 32), t: tsVal };
            extractPhoneKeys(cleanPhone).forEach(pk => { try { const p = db.ref('deliveryIdx/phones/' + pk).set(idxRec); if (p && p.catch) p.catch(() => {}); } catch (e) {} });
            const aKey = normAddrKey(cleanAddr);
            if (aKey) { try { const p = db.ref('deliveryIdx/addrs/' + aKey).set(idxRec); if (p && p.catch) p.catch(() => {}); } catch (e) {} }
          } catch (e) {}
        }
        if (closed) return;
        const isAdmRole = code === 'ADMIN';
        let sentReq = false;
        valid.forEach(r => {
          if (r.edited && r.code && r.code !== r.origCode) {
            if (saveCloudModel(r.name, r.code, isAdmRole, r.origCode || '') && !isAdmRole) sentReq = true;
          }
        });
        close('saved');
        window.toast && toast(sentReq ? 'Начислено: +' + q + ' шт · правило отправлено на проверку админу' : 'Начислено: +' + q + ' шт (' + fm(s) + ' ' + CUR + ')');
      } catch (err) {
        if (!closed) window.toast && toast('Ошибка записи в базу', 'err');
      } finally {
        saving = false;
        if (!closed) setBtnDisabled(false);
      }
    };
    renderRows();
  }

  const ensureOcrInputs = () => {
    const mk = (id, cap) => {
      let el = g(id);
      if (!el && document.body) {
        el = document.createElement('input');
        el.type = 'file';
        el.id = id;
        el.accept = 'image/*';
        el.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0';
        if (cap) el.setAttribute('capture', 'environment'); else el.multiple = true;
      el.addEventListener('change', () => {
        const files = Array.from(el.files || []);
        el.value = '';
        if (files.length === 1) scanBonusFile(files[0]);
        else if (files.length > 1) scanBonusFiles(files);
      });
        document.body.appendChild(el);
      }
      return el;
    };
    return { cam: mk('bnCamFile', 1), gal: mk('bnGalFile', 0) };
  };
  let _batchTok = 0;
  let _batchAbort = null;
  const abortBatch = () => {
    _batchTok++;
    if (_batchAbort) {
      const fn = _batchAbort;
      _batchAbort = null;
      try { fn(); } catch (e) {}
    }
  };
  async function scanBonusFiles(files){
    const list = Array.from(files || []).filter(Boolean);
    if (!list.length) return;
    if (list.length === 1) return scanBonusFile(list[0]);
    abortBatch();
    const tok = _batchTok, total = list.length;
    if (window.openBon && (!g("bnMdl") ||
      !g("bnMdl").classList.contains("open"))) window.openBon(true);
    const btn = g("bnCamBtn"); let busyOn = false;
    const hideCancelBar = () => { const el = g("ocrBatchCancel"); if (el) el.remove(); };
    const showCancelBar = idx => {
      if (tok !== _batchTok || !document.body) return;
      let el = g("ocrBatchCancel");
      if (!el) {
        el = document.createElement("div");
        el.id = "ocrBatchCancel";
        el.className = "ocr-bcan";
        el.innerHTML = '<span id="ocrBcanTx"></span><button type="button" id="ocrBcanBtn">Отменить</button>';
        document.body.appendChild(el);
        const cb = g("ocrBcanBtn");
        if (cb) cb.onclick = () => { abortBatch(); hideCancelBar(); window.toast && toast("Загрузка остальных накладных отменена"); };
      }
      const tx = g("ocrBcanTx");
      if (tx) tx.textContent = (idx + 1) + " / " + total;
    };
    const setBusy = on => { const nx = !!on; if (nx === busyOn) return;
      busyOn = nx;
      if (typeof busy === "function") busy(nx ? 1 : 0);
      if (nx) showCancelBar(curIdx); else hideCancelBar();
      if (nx || tok === _batchTok) {
        window._ocrScanning = nx;
        if (btn) btn.classList.toggle("busy", nx);
      } };
    const PREFETCH_AHEAD = 2;
    const conc = Math.min(2, total);
    const slots = new Array(total), waits = new Array(total);
    let curIdx = 0, nextJob = 0, activeWorkers = 0;
    const wake = i => { if (waits[i]) { const f = waits[i];
      waits[i] = null; f(); } };
    const getSlot = i => (slots[i] || tok !== _batchTok) ? Promise.resolve(slots[i] || null)
      : new Promise(r => { waits[i] = () => r(slots[i] || null); });
    const releaseAll = () => {
      hideCancelBar();
      for (let j = 0; j < total; j++) wake(j);
      setBusy(false);
    };
    _batchAbort = releaseAll;
    const runWorker = async () => {
      activeWorkers++;
      try {
        while (tok === _batchTok) {
          if (nextJob >= total || nextJob > curIdx + PREFETCH_AHEAD) return;
          const i = nextJob++;
          let b64 = "";
          try {
            const fileObj = list[i];
            if (!fileObj) { slots[i] = { ok: false, err: "Файл недоступен", b64: "" }; continue; }
            b64 = await compressImage(fileObj);
            if (tok !== _batchTok) return;
            const res = await askGemini(b64);
            b64 = "";
            if (tok !== _batchTok) return;
            slots[i] = { ok: true, res };
          } catch (e) {
            if (tok !== _batchTok) return;
            slots[i] = { ok: false, err: (e && e.message) || String(e || ""), b64 };
          } finally {
            wake(i);
          }
        }
      } finally {
        activeWorkers--;
        if (tok === _batchTok && nextJob < total && nextJob <= curIdx + PREFETCH_AHEAD && activeWorkers < conc) {
          pumpWorkers();
        }
      }
    };
    const pumpWorkers = () => {
      while (tok === _batchTok && activeWorkers < conc && nextJob < total && nextJob <= curIdx + PREFETCH_AHEAD) {
        runWorker();
      }
    };
    pumpWorkers();
    let saved = 0;
    const next = async (idx, lastReason) => {
      if (tok !== _batchTok) { hideCancelBar(); setBusy(false); return; }
      curIdx = idx;
      if (idx > 0) { slots[idx - 1] = null; list[idx - 1] = null; }
      if (idx >= total) {
        if (_batchAbort === releaseAll) _batchAbort = null;
        hideCancelBar();
        setBusy(false);
        if (saved > 1 && lastReason === "saved") setTimeout(() => {
          if (tok === _batchTok && window.toast) toast(
            "Готово: добавлено накладных " + saved + " из " + total);
        }, 2100); else if (lastReason !== "saved" && window.toast)
          toast("Загрузка накладных завершена"); return; }
      pumpWorkers();
      if (!slots[idx]) { setBusy(true); window.toast && toast(
        "Распознаю накладную " + (idx + 1) + " из " + total + "..."); }
      let sl;
      try {
        sl = await getSlot(idx);
      } finally {
        setBusy(false);
      }
      if (tok !== _batchTok || !sl) return;
      while (!sl.ok) { const msg = sl.err || "Ошибка";
        const q = /дневной лимит|quota|free.?tier/i.test(msg);
        if (!q && typeof askC === "function") {
          const cm = g("cm"); if (cm) document.body.appendChild(cm);
          const bs = /high demand|503|таймаут|timeout|нет связи|overloaded|unavailable/i.test(msg);
          const qt = (bs ? "Сервер распознавания временно перегружен. Повторить отправку фото " : ("Ошибка распознавания (" + (idx + 1) + "/" + total + "): " + msg + "\n\nПовторить отправку фото ")) + (idx + 1) + " из " + total + "?";
          const ok = await askC(qt, "Повторить", "🔄",
            idx + 1 < total ? "Пропустить" : "Отмена");
          if (tok !== _batchTok) { setBusy(false); return; }
          if (ok) { setBusy(true); window.toast && toast(
            "Повторяю отправку " + (idx + 1) + "/" + total + "...");
            try { const b = sl.b64 || await compressImage(list[idx]);
              if (tok !== _batchTok) return;
              sl = { ok: true, res: await askGemini(b) };
            } catch (e2) { sl = { ok: false, b64: sl.b64,
              err: (e2 && e2.message) || String(e2 || "") }; }
            finally { setBusy(false); }
            if (tok !== _batchTok) return; continue;
          } } else window.toast && toast("Ошибка OCR (" +
            (idx + 1) + "/" + total + "): " + msg, "err");
        next(idx + 1, "skip"); return; }
      const { doc, addr, phone, items } = sl.res;
      if (!items.length) { window.toast && toast("Товары в накладной не найдены (" + (idx + 1) + "/" + total + ")", "err");
        next(idx + 1, "empty"); return; }
      openBonusInvoiceModal(items, detectZone(addr), doc, {
        idx: idx + 1, total, onDone: async rsn => {
          if (tok !== _batchTok) { setBusy(false); return; }
          if (rsn === "saved") { saved++; next(idx + 1, "saved"); return; }
          const rem = total - (idx + 1);
          if (rem > 0 && typeof askC === "function") {
            const cm = g("cm"); if (cm) document.body.appendChild(cm);
            const go = await askC("Пропустить эту накладную и перейти к следующей? (осталось " + rem + ")", "Следующая", "📄", "Остановить все");
            if (tok !== _batchTok) { setBusy(false); return; }
            if (go) next(idx + 1, "skip"); else { abortBatch(); setBusy(false);
              window.toast && toast("Загрузка остальных накладных отменена"); }
          } else {
            next(idx + 1, "closed");
          } } }, addr, phone); };
    next(0, "");
  }
  let _ebLastOcrB64 = "";
  async function scanBonusFile(file){
    abortBatch();
    const tok = _batchTok;
    if (!file) return;
    if (window.openBon && (!g("bnMdl") || !g("bnMdl").classList.contains("open"))) window.openBon(true);
    const btn = g("bnCamBtn");
    let busyOn = false;
    const setScanBusy = on => {
      const next = !!on;
      if (next === busyOn) return;
      busyOn = next;
      if (typeof busy === "function") busy(next ? 1 : 0);
      if (next || tok === _batchTok) {
        window._ocrScanning = next;
        if (btn) btn.classList.toggle("busy", next);
      }
    };

    let b64 = "";
    try {
      setScanBusy(true);
      b64 = await compressImage(file);
      if (tok !== _batchTok) { setScanBusy(false); return; }
      _ebLastOcrB64 = b64;
    } catch (e) {
      setScanBusy(false);
      if (tok === _batchTok) window.toast && toast("Ошибка OCR: " + ((e && e.message) || e), "err");
      return;
    }

    if (!b64) {
      setScanBusy(false);
      if (tok === _batchTok) window.toast && toast("Не удалось прочитать изображение", "err");
      return;
    }
    let firstPass = true;
    try {
      while (b64) {
        if (tok !== _batchTok) return;
        setScanBusy(true);
        const _t0 = Date.now();
        window.toast && toast(firstPass ? "Распознаю накладную..." : "Повторяю отправку...");
        firstPass = false;
        try {
          const { doc, addr, phone, items } = await askGemini(b64);
          setScanBusy(false);
          if (tok !== _batchTok) return;
          _ebLastOcrB64 = "";
          if (!items.length) {
            window.toast && toast("Товары в накладной не найдены", "err");
            return;
          }
          window.toast && toast("Готово за " + ((Date.now() - _t0) / 1000).toFixed(1) + " сек");
          openBonusInvoiceModal(items, detectZone(addr), doc, null, addr, phone);
          return;
        } catch (e) {
          const msg = (e && e.message) || String(e || "");
          const isQuota = /дневной лимит|quota|free.?tier/i.test(msg);
          setScanBusy(false);
          if (tok !== _batchTok) return;
          if (!isQuota && typeof askC === "function") {
            const cmEl = g("cm");
            if (cmEl) document.body.appendChild(cmEl);
            const isBusySrv = /high demand|503|таймаут|timeout|нет связи|overloaded|unavailable/i.test(msg);
            const qText = isBusySrv
              ? "Сервер распознавания временно перегружен. Повторить отправку этого же фото?"
              : ("Ошибка распознавания: " + msg + "\n\nПовторить отправку этого же фото?");
            const okRetry = await askC(qText, "Повторить", "🔄");
            if (tok !== _batchTok) return;
            if (okRetry && b64) {
              continue;
            }
          } else {
            window.toast && toast("Ошибка OCR: " + msg, "err");
          }
          if (tok === _batchTok) _ebLastOcrB64 = "";
          return;
        }
      }
    } finally {
      setScanBusy(false);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensureOcrInputs);
  else ensureOcrInputs();

  const CAM_ID_KEY = "OCR_CAM_ID";
  const CAM_CAPS_KEY = "OCR_CAM_CAPS_V1";
  const stopStream = st => { try { if (st) st.getTracks().forEach(t => t.stop()); } catch (e) {} };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const getCaps = tr => { try { return (tr && tr.getCapabilities) ? (tr.getCapabilities() || {}) : {}; } catch (e) { return {}; } };
  const hasTorchCap = tr => {
    const cp = getCaps(tr);
    return !!(cp && (cp.torch || (Array.isArray(cp.fillLightMode) && cp.fillLightMode.includes("torch"))));
  };
  const hasAfCap = tr => {
    const cp = getCaps(tr);
    return !!(cp && Array.isArray(cp.focusMode) && (cp.focusMode.includes("continuous") || cp.focusMode.includes("single-shot")));
  };
  const getMaxRes = tr => {
    const cp = getCaps(tr), st = (tr && tr.getSettings) ? (tr.getSettings() || {}) : {};
    return {
      w: Math.max((cp.width && cp.width.max) || 0, st.width || 0),
      h: Math.max((cp.height && cp.height.max) || 0, st.height || 0)
    };
  };
  const isFrontDev = (label, tr) => {
    const cp = getCaps(tr);
    const fm = Array.isArray(cp.facingMode) ? cp.facingMode[0] : cp.facingMode;
    if (fm === "user") return true;
    return /front|user|selfie|face|фронт|селфи/i.test(String(label || ""));
  };
  const scoreLens = info => {
    let s = 0;
    if (info.hasTorch) s += 1000;
    if (info.hasAF) s += 500;
    if (/ultra|0\.[56]|macro|depth|tele|bokeh|ir\b/i.test(info.label || "")) s -= 180;
    if (/camera2\s*0\b|main|primary|\bback\b|задн/i.test(info.label || "")) s += 120;
    s += Math.min(400, Math.round(((info.w || 0) * (info.h || 0)) / 50000));
    return s;
  };
  async function tryOpenVideo(baseVideo, extraAdv){
    const tiers = [
      Object.assign({ width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 30 } }, baseVideo),
      Object.assign({ width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } }, baseVideo),
      Object.assign({}, baseVideo)
    ];
    for (const c of tiers) {
      if (extraAdv && extraAdv.length) c.advanced = extraAdv;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const st = await navigator.mediaDevices.getUserMedia({ video: c, audio: false });
          const tr = st.getVideoTracks()[0];
          if (tr && tr.applyConstraints) {
            const cp = getCaps(tr);
            const adv = [];
            if (Array.isArray(cp.focusMode) && cp.focusMode.includes("continuous")) adv.push({ focusMode: "continuous" });
            if (extraAdv && extraAdv.length) adv.push(...extraAdv);
            try {
              if (adv.length) await tr.applyConstraints({ advanced: adv });
            } catch (e) {}
          }
          return st;
        } catch (e) {
          if (attempt === 0 && (e && (e.name === "NotReadableError" || e.name === "AbortError"))) {
            await sleep(90);
            continue;
          }
          break;
        }
      }
    }
    return null;
  }
  async function openBestCameraSession(){
    let savedId = "", cached = null;
    try { savedId = localStorage.getItem(CAM_ID_KEY) || ""; } catch (e) {}
    try { cached = JSON.parse(localStorage.getItem(CAM_CAPS_KEY) || "null"); } catch (e) {}

    let stream = null;
    try {
      if (savedId) stream = await tryOpenVideo({ deviceId: { exact: savedId } });
      if (!stream) stream = await tryOpenVideo({ facingMode: { exact: "environment" } });
      if (!stream) stream = await tryOpenVideo({ facingMode: { ideal: "environment" } });
      if (!stream) stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });

      let tr = stream ? stream.getVideoTracks()[0] : null;
      let curSets = (tr && tr.getSettings) ? (tr.getSettings() || {}) : {};
      let curId = curSets.deviceId || "";
      let curTorch = hasTorchCap(tr), curAF = hasAfCap(tr), curRes = getMaxRes(tr);

      let allVideo = [];
      try {
        if (navigator.mediaDevices.enumerateDevices) {
          allVideo = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "videoinput" && d.deviceId);
        }
      } catch (e) {}

      const rearCandidates = allVideo.filter(d => !isFrontDev(d.label, d.deviceId === curId ? tr : null));
      const sig = allVideo.map(d => d.deviceId).sort().join("|");
      const cacheValid = cached && cached.sig === sig && Array.isArray(cached.lenses) && cached.lenses.length;

      // Если текущая камера уже со вспышкой и автофокусом, не тратим время на опрос других камер
      if (curTorch && curAF) {
        let lenses = cacheValid ? cached.lenses.slice() : rearCandidates.map(d => ({
          deviceId: d.deviceId,
          label: d.label || "",
          hasTorch: d.deviceId === curId ? curTorch : null,
          hasAF: d.deviceId === curId ? curAF : null,
          w: d.deviceId === curId ? curRes.w : 0,
          h: d.deviceId === curId ? curRes.h : 0,
          probed: d.deviceId === curId
        }));
        if (!lenses.length || (curId && !lenses.some(x => x.deviceId === curId))) {
          lenses.unshift({ deviceId: curId || "", label: (tr && tr.label) || "", hasTorch: curTorch, hasAF: curAF, w: curRes.w, h: curRes.h, probed: true });
        }
        const foundIdx = curId ? lenses.findIndex(x => x.deviceId === curId) : 0;
        const curIdx = foundIdx >= 0 ? foundIdx : 0;
        if (lenses[curIdx]) {
          lenses[curIdx] = Object.assign({}, lenses[curIdx], { label: lenses[curIdx].label || (tr && tr.label) || "", hasTorch: curTorch, hasAF: curAF, w: curRes.w, h: curRes.h, probed: true });
        }
        if (curId) { try { localStorage.setItem(CAM_ID_KEY, curId); } catch (e) {} }
        return { stream, lenses, curIdx, sig };
      }

      if (cacheValid) {
        const sorted = cached.lenses.slice().sort((a, b) => scoreLens(b) - scoreLens(a));
        const best = sorted[0];
        if (best && best.deviceId && best.deviceId !== curId && (best.hasTorch || best.hasAF)) {
          stopStream(stream);
          stream = null;
          await sleep(50);
          const st2 = await tryOpenVideo({ deviceId: { exact: best.deviceId } });
          if (st2) {
            try { localStorage.setItem(CAM_ID_KEY, best.deviceId); } catch (e) {}
            return { stream: st2, lenses: sorted, curIdx: 0, sig };
          }
          stream = await tryOpenVideo({ facingMode: { ideal: "environment" } });
          tr = stream ? stream.getVideoTracks()[0] : null;
        }
      }

      const tested = [];
      if (curId && !isFrontDev((tr && tr.label) || "", tr)) {
        tested.push({ deviceId: curId, label: (tr && tr.label) || "", hasTorch: curTorch, hasAF: curAF, w: curRes.w, h: curRes.h, probed: true });
      }
      const toProbe = rearCandidates
        .filter(d => d.deviceId !== curId)
        .sort((a, b) => (/camera2\s*0\b|back|rear|\b0\b/i.test(b.label) ? 1 : 0) - (/camera2\s*0\b|back|rear|\b0\b/i.test(a.label) ? 1 : 0));

      // На Android не перебираем все камеры подряд при каждом запуске, если уже есть задняя камера
      if (toProbe.length && (!curId || !curTorch)) {
        stopStream(stream);
        stream = null;
        await sleep(40);
        for (const d of toProbe) {
          const st = await tryOpenVideo({ deviceId: { exact: d.deviceId } });
          if (!st) continue;
          const t0 = st.getVideoTracks()[0];
          if (!isFrontDev(d.label || (t0 && t0.label), t0)) {
            const r = getMaxRes(t0);
            tested.push({
              deviceId: d.deviceId,
              label: d.label || (t0 && t0.label) || "",
              hasTorch: hasTorchCap(t0),
              hasAF: hasAfCap(t0),
              w: r.w,
              h: r.h,
              probed: true
            });
          }
          stopStream(st);
          await sleep(30);
        }
      }

      tested.sort((a, b) => scoreLens(b) - scoreLens(a));
      if (!stream && tested.length) {
        for (let i = 0; i < tested.length; i++) {
          const cand = await tryOpenVideo({ deviceId: { exact: tested[i].deviceId } });
          if (cand) {
            stream = cand;
            if (i !== 0) { const picked = tested.splice(i, 1)[0]; tested.unshift(picked); }
            break;
          }
        }
      }
      if (!stream) stream = await tryOpenVideo({ facingMode: { ideal: "environment" } }) || await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      tr = stream ? stream.getVideoTracks()[0] : null;
      curId = (tr && tr.getSettings && tr.getSettings().deviceId) || (tested[0] && tested[0].deviceId) || "";
      if (!tested.length && tr) {
        const r = getMaxRes(tr);
        tested.push({ deviceId: curId || "", label: (tr && tr.label) || "", hasTorch: hasTorchCap(tr), hasAF: hasAfCap(tr), w: r.w, h: r.h, probed: true });
      }
      if (sig && tested.length) {
        try { localStorage.setItem(CAM_CAPS_KEY, JSON.stringify({ sig, lenses: tested })); } catch (e) {}
      }
      if (curId) { try { localStorage.setItem(CAM_ID_KEY, curId); } catch (e) {} }
      const resIdx = curId ? tested.findIndex(x => x.deviceId === curId) : 0;
      return { stream, lenses: tested, curIdx: resIdx >= 0 ? resIdx : 0, sig };
    } catch (err) {
      stopStream(stream);
      throw err;
    }
  }

  function cropToFrame(src, srcW, srcH, vidEl, frameEl){
    const vr = vidEl.getBoundingClientRect();
    const fr = frameEl ? frameEl.getBoundingClientRect() : vr;
    const vw = vidEl.videoWidth || srcW, vh = vidEl.videoHeight || srcH;
    const validRect = vr.width > 0 && vr.height > 0 && vw > 0 && vh > 0;
    const coverScale = validRect ? Math.max(vr.width / vw, vr.height / vh) : 1;
    const renW = validRect ? vw * coverScale : 1, renH = validRect ? vh * coverScale : 1;
    const offX = validRect ? (vr.width - renW) / 2 : 0, offY = validRect ? (vr.height - renH) / 2 : 0;
    const clamp01 = v => Math.max(0, Math.min(1, v));
    const nx1 = validRect ? clamp01((fr.left - vr.left - offX) / renW) : 0;
    const ny1 = validRect ? clamp01((fr.top - vr.top - offY) / renH) : 0;
    const nx2 = validRect ? clamp01((fr.right - vr.left - offX) / renW) : 1;
    const ny2 = validRect ? clamp01((fr.bottom - vr.top - offY) / renH) : 1;

    const vScale = Math.min(srcW / vw, srcH / vh);
    const visW = vw * vScale, visH = vh * vScale;
    const visOffX = (srcW - visW) / 2, visOffY = (srcH - visH) / 2;
    const sx = Math.max(0, Math.round(visOffX + nx1 * visW));
    const sy = Math.max(0, Math.round(visOffY + ny1 * visH));
    const sw = Math.max(20, Math.min(srcW - sx, Math.round((nx2 - nx1) * visW)));
    const sh = Math.max(20, Math.min(srcH - sy, Math.round((ny2 - ny1) * visH)));

    const maxOut = 1500;
    let outW = sw, outH = sh;
    if (outW > maxOut || outH > maxOut) {
      if (outW > outH) { outH = Math.round(outH * maxOut / outW); outW = maxOut; }
      else { outW = Math.round(outW * maxOut / outH); outH = maxOut; }
    }
    const cv = document.createElement('canvas');
    cv.width = outW; cv.height = outH;
    const cx = cv.getContext('2d');
    cx.drawImage(src, sx, sy, sw, sh, 0, 0, outW, outH);
    const sharp = calcSharpness(cv, 0, 0, outW, outH);
    enhanceInvoiceCanvas(cv);
    let b64 = '';
    try { const wu = cv.toDataURL('image/webp', 0.85);
      if (wu && wu.indexOf('data:image/webp') === 0) b64 = wu.split(',').pop();
    } catch (e) {}
    if (!b64) b64 = cv.toDataURL('image/jpeg', 0.85).split(',').pop();
    cv.width = cv.height = 0;
    return b64 ? { size: b64.length, _preB64: b64, _isCropped: true, _sharp: sharp } : null;
  }

  let _camOpenSeq = 0;
  async function openLiveCamera(fallbackInput){
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (fallbackInput) fallbackInput.click();
      return;
    }
    const openSeq = ++_camOpenSeq;
    const prevOv = g("ocrLiveCam");
    if (prevOv) {
      if (typeof prevOv._stopCam === "function") prevOv._stopCam();
      else prevOv.remove();
    }
    window.toast && toast("Загрузка камеры...");
    let sess = null;
    try {
      sess = await openBestCameraSession();
    } catch (e) {
      if (openSeq === _camOpenSeq && fallbackInput) fallbackInput.click();
      return;
    }
    if (openSeq !== _camOpenSeq) {
      stopStream(sess && sess.stream);
      return;
    }
    let stream = sess.stream;
    let lenses = Array.isArray(sess.lenses) ? sess.lenses : [];
    let curIdx = Math.max(0, sess.curIdx || 0);
    const sig = sess.sig || "";

    let ov = g("ocrLiveCam");
    if (ov) {
      if (typeof ov._stopCam === "function") ov._stopCam();
      else ov.remove();
    }
    ov = document.createElement("div"); ov.id = "ocrLiveCam";
    ov.innerHTML = '<video id="ocrLiveVid" autoplay playsinline muted></video>'
      + '<div id="olcFocusRing" style="position:fixed;width:64px;height:64px;border:2px solid #fde047;border-radius:50%;pointer-events:none;opacity:0;transform:translate(-50%,-50%) scale(1.2);transition:opacity .2s,transform .2s;z-index:3"></div>'
      + '<div class="olc-top"><button type="button" class="olc-btn" id="olcSys">📷 Системная</button><span>Коснитесь текста для фокуса</span><button type="button" class="olc-btn" id="olcClose" aria-label="Закрыть">✕</button></div>'
      + '<div class="olc-frame" id="olcFrame"><div class="olc-hdl" id="olcHdl" aria-label="Размер рамки" style="position:absolute;left:50%;bottom:-22px;transform:translateX(-50%);width:130px;height:44px;display:flex;align-items:center;justify-content:center;pointer-events:auto;touch-action:none;z-index:4"><i style="display:flex;align-items:center;justify-content:center;width:64px;height:18px;border-radius:99px;background:rgba(16,185,129,.92);border:1.5px solid #ecfdf5;box-shadow:0 2px 10px rgba(0,0,0,.75);color:#042414;font-style:normal;font-size:12px;font-weight:900;line-height:1">↕</i></div></div>'
      + '<div class="olc-bot"><button type="button" class="olc-btn" id="olcTorch">🔦 Свет</button><button type="button" class="olc-shot" id="olcShot" aria-label="Снять"></button><button type="button" class="olc-btn" id="olcLens"></button></div>'
      + '<div class="olc-retry" id="olcRetry" style="display:none"><div>Камера приостановлена</div><button type="button" class="olc-btn" id="olcRetryBtn">🔄 Включить камеру</button></div>';
    document.body.appendChild(ov);
    const vid = g("ocrLiveVid");
    const frameEl = g("olcFrame");
    const hdlEl = g("olcHdl");
    const FRAME_H_KEY = "OCR_FRAME_H_VH";
    const clampVh = v => Math.max(20, Math.min(66, Math.round(v * 10) / 10));
    let curVh = 36;
    try {
      const sv = parseFloat(localStorage.getItem(FRAME_H_KEY) || "");
      if (Number.isFinite(sv) && sv >= 20 && sv <= 66) curVh = sv;
    } catch (e) {}
    if (frameEl) frameEl.style.height = curVh + "vh";
    if (hdlEl && frameEl) {
      let dragY = 0, dragStartH = 0, dragging = false;
      const stopEv = ev => { ev.stopPropagation(); };
      hdlEl.addEventListener("click", stopEv);
      hdlEl.addEventListener("pointerdown", ev => {
        ev.preventDefault(); ev.stopPropagation();
        dragging = true;
        dragY = ev.clientY;
        dragStartH = frameEl.getBoundingClientRect().height;
        try { hdlEl.setPointerCapture(ev.pointerId); } catch (e) {}
      });
      hdlEl.addEventListener("pointermove", ev => {
        if (!dragging) return;
        ev.preventDefault(); ev.stopPropagation();
        const winH = window.innerHeight || 800;
        const dy = ev.clientY - dragY;
        // Рамка центрирована (margin: auto), поэтому сдвиг нижней границы на dy требует изменения высоты на 2*dy
        const nextPx = dragStartH + dy * 2;
        curVh = clampVh((nextPx / winH) * 100);
        frameEl.style.height = curVh + "vh";
      });
      const endDrag = ev => {
        if (!dragging) return;
        dragging = false;
        ev.stopPropagation();
        try { localStorage.setItem(FRAME_H_KEY, String(curVh)); } catch (e) {}
      };
      hdlEl.addEventListener("pointerup", endDrag);
      hdlEl.addEventListener("pointercancel", endDrag);
    }
    const torchBtn = g("olcTorch");
    const lensBtn = g("olcLens");
    let track = stream ? stream.getVideoTracks()[0] : null;
    let torchOn = false;
    let savedTorchOn = false;
    let switching = false;
    let closed = false;
    let paused = false;
    let focusTimer = null;
    let resumeTimer = null;

    const showRetry = show => {
      const rEl = g("olcRetry");
      if (rEl) rEl.style.display = show ? "flex" : "none";
    };
    const pauseCam = () => {
      if (closed || paused) return;
      paused = true;
      clearTimeout(resumeTimer);
      resumeTimer = null;
      savedTorchOn = !!torchOn;
      try { if (torchOn && track && track.applyConstraints) track.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {}); } catch (e) {}
      torchOn = false;
      stopStream(stream);
      stream = null;
      track = null;
      try { if (vid) vid.srcObject = null; } catch (e) {}
      updateUi();
    };
    const resumeCam = async () => {
      if (closed || document.hidden) return;
      clearTimeout(resumeTimer);
      resumeTimer = null;
      if (stream && track && track.readyState === "live") { paused = false; showRetry(false); return; }
      paused = false;
      showRetry(false);
      try {
        const activeId = (lenses[curIdx] && lenses[curIdx].deviceId) || "";
        const st = await tryOpenVideo(activeId ? { deviceId: { exact: activeId } } : { facingMode: { ideal: "environment" } })
          || await tryOpenVideo({ facingMode: { ideal: "environment" } });
        if (closed || document.hidden) { stopTorchAndStream(st); return; }
        if (!st) { showRetry(true); return; }
        stream = st;
        track = st.getVideoTracks()[0] || null;
        vid.srcObject = stream;
        try { await vid.play(); } catch (e) {}
        if (closed || document.hidden) { stopTorchAndStream(st); stream = null; track = null; return; }
        syncCurLensMeta();
        if (savedTorchOn) { try { await applyTorch(true); } catch (e) {} }
        updateUi();
      } catch (e) {
        if (!closed) showRetry(true);
      }
    };
    const onVis = () => {
      if (closed) return;
      if (document.hidden) pauseCam();
      else {
        clearTimeout(resumeTimer);
        resumeTimer = setTimeout(() => { resumeCam(); }, 350);
      }
    };
    const onPageHide = () => { pauseCam(); };
    if (document.addEventListener) document.addEventListener("visibilitychange", onVis);
    if (window.addEventListener) window.addEventListener("pagehide", onPageHide);
    const retryBtn = g("olcRetryBtn");
    if (retryBtn) retryBtn.onclick = () => { resumeCam(); };

    const stopCam = () => {
      if (closed) return;
      closed = true;
      clearTimeout(focusTimer);
      clearTimeout(resumeTimer);
      focusTimer = null;
      resumeTimer = null;
      if (document.removeEventListener) document.removeEventListener("visibilitychange", onVis);
      if (window.removeEventListener) window.removeEventListener("pagehide", onPageHide);
      const ring = g("olcFocusRing");
      if (ring && ring._t) { clearTimeout(ring._t); ring._t = null; }
      try { if (torchOn && track && track.applyConstraints) track.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {}); } catch (e) {}
      stopStream(stream);
      stream = null;
      track = null;
      try { if (vid) vid.srcObject = null; } catch (e) {}
      ov.remove();
    };
    ov._stopCam = stopCam;

    vid.srcObject = stream;
    try { await vid.play(); } catch (e) {}
    if (closed) { stopStream(stream); return; }

    const saveCaps = () => {
      if (sig && lenses.length) {
        try { localStorage.setItem(CAM_CAPS_KEY, JSON.stringify({ sig, lenses })); } catch (e) {}
      }
    };
    const updateUi = () => {
      if (torchBtn) torchBtn.classList.toggle("on", !!torchOn);
      if (lensBtn) {
        if (lenses.length > 1) {
          lensBtn.style.display = "";
          lensBtn.textContent = "🔄 " + (curIdx + 1) + "/" + lenses.length;
          lensBtn.setAttribute("aria-label", "Объектив " + (curIdx + 1) + "/" + lenses.length);
        } else {
          lensBtn.style.display = "none";
        }
      }
    };
    const syncCurLensMeta = () => {
      if (!track || !lenses[curIdx]) return;
      const r = getMaxRes(track);
      lenses[curIdx] = Object.assign({}, lenses[curIdx], {
        label: lenses[curIdx].label || track.label || "",
        hasTorch: hasTorchCap(track),
        hasAF: hasAfCap(track),
        w: r.w,
        h: r.h,
        probed: true
      });
      saveCaps();
    };
    const stopTorchAndStream = st => {
      if (!st) return;
      try {
        const t0 = st.getVideoTracks && st.getVideoTracks()[0];
        if (t0 && t0.applyConstraints) t0.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {});
      } catch (e) {}
      stopStream(st);
    };
    const switchToIdx = async (nextIdx, wantTorch) => {
      if (closed || !lenses.length) return false;
      const target = lenses[nextIdx];
      if (!target || !target.deviceId) return false;
      const activeId = (lenses[curIdx] && lenses[curIdx].deviceId) || "";
      try { if (torchOn && track && track.applyConstraints) await track.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {}); } catch (e) {}
      stopStream(stream);
      stream = null;
      track = null;
      await sleep(60);
      if (closed) return false;
      const restorePrev = async () => {
        if (closed) return;
        const prevSt = await tryOpenVideo(activeId ? { deviceId: { exact: activeId } } : { facingMode: { ideal: "environment" } })
          || await tryOpenVideo({ facingMode: { ideal: "environment" } });
        if (closed) { stopTorchAndStream(prevSt); return; }
        if (prevSt) {
          stream = prevSt;
          track = prevSt.getVideoTracks()[0] || null;
          vid.srcObject = stream;
          try { await vid.play(); } catch (e) {}
          if (closed) { stopTorchAndStream(prevSt); stream = null; track = null; return; }
          syncCurLensMeta();
        }
      };
      const st = await tryOpenVideo({ deviceId: { exact: target.deviceId } }, wantTorch ? [{ torch: true }] : null);
      if (closed) { stopTorchAndStream(st); return false; }
      if (!st) { await restorePrev(); return false; }
      const tr = st.getVideoTracks()[0] || null;
      if (isFrontDev(target.label || (tr && tr.label), tr)) {
        stopTorchAndStream(st);
        const rmIdx = lenses.findIndex(x => x && x.deviceId === target.deviceId);
        if (rmIdx >= 0) lenses.splice(rmIdx, 1);
        curIdx = Math.max(0, lenses.findIndex(x => x && x.deviceId === activeId));
        saveCaps();
        await restorePrev();
        return false;
      }
      stream = st;
      track = tr;
      const actualIdx = lenses.findIndex(x => x && x.deviceId === target.deviceId);
      curIdx = actualIdx >= 0 ? actualIdx : Math.max(0, Math.min(nextIdx, lenses.length - 1));
      vid.srcObject = stream;
      try { await vid.play(); } catch (e) {}
      if (closed) { stopTorchAndStream(st); stream = null; track = null; return false; }
      try { localStorage.setItem(CAM_ID_KEY, target.deviceId); } catch (e) {}
      syncCurLensMeta();
      return true;
    };

    const applyTorch = async (on) => {
      if (closed || !track) return false;
      if (on && !hasTorchCap(track) && lenses.length > 1) {
        let torchIdx = lenses.findIndex((x, idx) => idx !== curIdx && x.hasTorch === true);
        if (torchIdx === -1) {
          const curDevId = (track.getSettings && track.getSettings().deviceId) || "";
          const probeIds = lenses.filter(d => d && d.deviceId && d.deviceId !== curDevId && !d.probed).map(d => d.deviceId);
          for (const cid of probeIds) {
            if (closed) return false;
            const idx = lenses.findIndex(x => x && x.deviceId === cid);
            if (idx === -1) continue;
            const okSw = await switchToIdx(idx, true);
            if (closed) return false;
            if (okSw && track && hasTorchCap(track)) { torchIdx = curIdx; break; }
          }
        } else {
          await switchToIdx(torchIdx, true);
          if (closed) return false;
        }
        if (torchIdx !== -1 && track && hasTorchCap(track)) {
          window.toast && toast("Переключено на объектив со вспышкой");
        }
      }
      if (closed || !track) return false;
      if (track.applyConstraints) {
        const variants = [
          { advanced: [{ torch: on }] },
          { torch: on },
          { advanced: [{ fillLightMode: on ? "torch" : "off" }] }
        ];
        for (const c of variants) {
          if (closed || !track) return false;
          try {
            await track.applyConstraints(c);
            if (closed) return false;
            const st = track && track.getSettings ? track.getSettings() : {};
            if (!on || st.torch === true || st.fillLightMode === "torch") return true;
          } catch (e) {}
        }
      }
      if (closed || !track) return false;
      try {
        const devId = (track.getSettings && track.getSettings().deviceId) || (lenses[curIdx] && lenses[curIdx].deviceId);
        stopStream(stream);
        stream = null;
        track = null;
        await sleep(50);
        if (closed) return false;
        const newSt = await tryOpenVideo(devId ? { deviceId: { exact: devId } } : { facingMode: "environment" }, [{ torch: on }]);
        if (closed) { stopTorchAndStream(newSt); return false; }
        if (!newSt) {
          const fallbackSt = await tryOpenVideo(devId ? { deviceId: { exact: devId } } : { facingMode: { ideal: "environment" } })
            || await tryOpenVideo({ facingMode: { ideal: "environment" } });
          if (closed) { stopTorchAndStream(fallbackSt); return false; }
          if (fallbackSt) {
            stream = fallbackSt;
            track = stream.getVideoTracks()[0] || null;
            vid.srcObject = stream;
            try { await vid.play(); } catch (e) {}
            if (closed) { stopTorchAndStream(fallbackSt); stream = null; track = null; return false; }
          }
          return false;
        }
        stream = newSt;
        track = stream.getVideoTracks()[0] || null;
        vid.srcObject = stream;
        try { await vid.play(); } catch (e) {}
        if (closed) { stopTorchAndStream(newSt); stream = null; track = null; return false; }
        const st2 = (track && track.getSettings) ? track.getSettings() : {};
        return !on || st2.torch === true || hasTorchCap(track);
      } catch (e) {
        return false;
      }
    };

    syncCurLensMeta();
    updateUi();

    if (torchBtn) {
      torchBtn.onclick = async () => {
        if (closed || switching) return;
        switching = true;
        torchBtn.disabled = true;
        try {
          const next = !torchOn;
          const ok = await applyTorch(next);
          if (closed) return;
          if (!ok && next) {
            window.toast && toast("Вспышка недоступна на этом объективе", "err");
            torchOn = false;
          } else {
            torchOn = next;
          }
          updateUi();
        } finally {
          switching = false;
          if (!closed && torchBtn) torchBtn.disabled = false;
        }
      };
    }

    if (lensBtn) {
      lensBtn.onclick = async () => {
        if (closed || switching || lenses.length < 2) return;
        switching = true;
        lensBtn.disabled = true;
        try {
          const prevTorch = torchOn;
          let switched = false;
          const orderedIds = [];
          for (let step = 1; step < lenses.length; step++) {
            const cand = lenses[(curIdx + step) % lenses.length];
            if (cand && cand.deviceId) orderedIds.push(cand.deviceId);
          }
          for (const cid of orderedIds) {
            if (closed) return;
            const tryIdx = lenses.findIndex(x => x && x.deviceId === cid);
            if (tryIdx === -1 || tryIdx === curIdx) continue;
            if (await switchToIdx(tryIdx, prevTorch)) {
              switched = true;
              break;
            }
          }
          if (closed) return;
          if (!switched) {
            updateUi();
            window.toast && toast("Другой задний объектив не найден", "err");
            return;
          }
          if (prevTorch) {
            const tOk = await applyTorch(true);
            if (closed) return;
            torchOn = !!tOk;
          } else {
            torchOn = false;
          }
          updateUi();
          const cur = lenses[curIdx];
          window.toast && toast("Объектив " + (curIdx + 1) + "/" + lenses.length + (cur && cur.hasTorch ? " · вспышка" : ""));
        } finally {
          switching = false;
          if (!closed && lensBtn) lensBtn.disabled = false;
        }
      };
    }

    vid.onclick = async ev => {
      if (closed || switching) return;
      const ring = g("olcFocusRing");
      if (ring) {
        ring.style.left = ev.clientX + "px";
        ring.style.top = ev.clientY + "px";
        ring.style.opacity = "1";
        ring.style.transform = "translate(-50%,-50%) scale(1)";
        clearTimeout(ring._t);
        ring._t = setTimeout(() => { ring.style.opacity = "0"; ring.style.transform = "translate(-50%,-50%) scale(1.2)"; }, 700);
      }
      const curTrack = track;
      if (!curTrack || !curTrack.applyConstraints) return;
      const cp = getCaps(curTrack);
      const vr = vid.getBoundingClientRect();
      const px = Math.max(0, Math.min(1, (ev.clientX - vr.left) / (vr.width || 1)));
      const py = Math.max(0, Math.min(1, (ev.clientY - vr.top) / (vr.height || 1)));
      const tryFocus = async c => { try { await curTrack.applyConstraints({ advanced: [c] }); return true; } catch (e) { return false; } };
      const single = cp.pointsOfInterest ? { focusMode: "single-shot", pointsOfInterest: [{ x: px, y: py }] } : { focusMode: "single-shot" };
      if (!(await tryFocus(single))) await tryFocus({ focusMode: "single-shot" });
      if (closed || track !== curTrack) return;
      clearTimeout(focusTimer);
      focusTimer = setTimeout(() => {
        focusTimer = null;
        if (closed || !track || track !== curTrack || !track.applyConstraints) return;
        const adv = [{ focusMode: "continuous" }];
        if (torchOn) adv.push({ torch: true });
        track.applyConstraints({ advanced: adv }).catch(() => {});
      }, 900);
    };

    g("olcClose").onclick = stopCam;
    g("olcSys").onclick = () => { stopCam(); if (fallbackInput) fallbackInput.click(); };
    g("olcShot").onclick = async () => {
      if (closed || switching) return;
      switching = true;
      const _sb0 = g('olcShot'); if (_sb0) _sb0.disabled = true;
      try {
        const _fastBurst = async () => {
          if (!vid || Math.max(vid.videoWidth || 0, vid.videoHeight || 0) < 1280 || !vid.videoHeight) return { b64: '', blurred: false };
          try {
            const vw = vid.videoWidth, vh = vid.videoHeight;
            const vr = vid.getBoundingClientRect();
            const frEl = g('olcFrame');
            const fr = frEl && frEl.getBoundingClientRect();
            let sx = 0, sy = 0, sw = vw, sh = vh;
            if (vr && vr.width > 20 && vr.height > 20 && fr && fr.width > 20 && fr.height > 20) {
              const sc = Math.max(vr.width / vw, vr.height / vh);
              const ox = (vw * sc - vr.width) / 2, oy = (vh * sc - vr.height) / 2;
              sx = Math.max(0, ((fr.left - vr.left) + ox) / sc);
              sy = Math.max(0, ((fr.top - vr.top) + oy) / sc);
              sw = Math.min(vw - sx, fr.width / sc);
              sh = Math.min(vh - sy, fr.height / sc);
            }
            if (sw < 100 || sh < 100) { sx = 0; sy = 0; sw = vw; sh = vh; }
            let dw = Math.round(sw), dh = Math.round(sh);
            if (dw > 1500 || dh > 1500) {
              if (dw > dh) { dh = Math.round(dh * 1500 / dw); dw = 1500; }
              else { dw = Math.round(dw * 1500 / dh); dh = 1500; }
            }
            let bestCv = null, bestSharp = -1;
            for (let f = 0; f < 2; f++) {
              if (f > 0) await sleep(50);
              if (closed) { if (bestCv) { bestCv.width = bestCv.height = 0; } return { b64: '', blurred: false }; }
              const cv = document.createElement('canvas'); cv.width = dw; cv.height = dh;
              const ctx = cv.getContext('2d');
              const hasFilter = typeof ctx.filter === 'string';
              if (hasFilter) ctx.filter = 'grayscale(1) contrast(1.18)';
              ctx.drawImage(vid, sx, sy, sw, sh, 0, 0, dw, dh);
              if (hasFilter) ctx.filter = 'none';
              const shScore = calcSharpness(cv, 0, 0, dw, dh);
              if (shScore > bestSharp) {
                if (bestCv) { bestCv.width = bestCv.height = 0; }
                bestCv = cv; bestSharp = shScore;
              } else {
                cv.width = cv.height = 0;
              }
            }
            if (!bestCv) return { b64: '', blurred: false };
            if (bestSharp < 12) {
              bestCv.width = bestCv.height = 0;
              return { b64: '', blurred: true };
            }
            const bCtx = bestCv.getContext('2d');
            if (typeof bCtx.filter !== 'string') enhanceInvoiceCanvas(bestCv);
            let out = '';
            try {
              const wu = bestCv.toDataURL('image/webp', 0.85);
              if (wu && wu.indexOf('data:image/webp') === 0) out = wu.split(',').pop();
            } catch (e) {}
            if (!out) out = bestCv.toDataURL('image/jpeg', 0.85).split(',').pop();
            bestCv.width = bestCv.height = 0;
            return { b64: out, blurred: false };
          } catch (e) { return { b64: '', blurred: false }; }
        };
        const _fastRes = await _fastBurst();
        if (closed) return;
        if (_fastRes.blurred) {
          window.toast && toast("Фото смазано — держите камеру ровнее", "err");
          return;
        }
        if (_fastRes.b64) {
          stopCam();
          scanBonusFile({ size: _fastRes.b64.length, _preB64: _fastRes.b64, _isCropped: true });
          return;
        }
        const vw = vid.videoWidth || 1920, vh = vid.videoHeight || 1080;
        const vidPort = vh > vw;
        if (window.ImageCapture && track && (!vid || Math.max(vid.videoWidth || 0, vid.videoHeight || 0) < 1280)) {
          try {
            const ic = new ImageCapture(track);
            let photoOpts = torchOn ? { fillLightMode: "torch" } : {};
            try {
              const pc = await ic.getPhotoCapabilities();
              if (pc && pc.imageWidth && pc.imageWidth.max) {
                photoOpts.imageWidth = Math.min(4096, pc.imageWidth.max);
                photoOpts.imageHeight = Math.min(4096, pc.imageHeight.max);
              }
            } catch (e) {}
            if (closed) return;
            const photoBlob = await Promise.race([
              ic.takePhoto(photoOpts),
              new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 3500))
            ]);
            if (closed) return;
            if (photoBlob && photoBlob.size > 10000 && window.createImageBitmap) {
              const bmp = await createImageBitmap(photoBlob);
              if (closed) { bmp.close(); return; }
              const bmpPort = bmp.height > bmp.width;
              if (bmpPort === vidPort) {
                const cropped = await cropToFrame(bmp, bmp.width, bmp.height, vid, frameEl);
                bmp.close();
                if (closed) return;
                if (cropped && typeof cropped._sharp === 'number' && cropped._sharp < 12) {
                  window.toast && toast("Фото смазано — держите камеру ровнее", "err");
                  return;
                }
                stopCam();
                if (cropped) { scanBonusFile(cropped); return; }
              } else {
                bmp.close();
              }
            }
          } catch (e) {}
        }
        if (closed) return;
        const croppedVid = await cropToFrame(vid, vw, vh, vid, frameEl);
        if (closed) return;
        if (croppedVid && typeof croppedVid._sharp === 'number' && croppedVid._sharp < 12) {
          window.toast && toast("Фото смазано — держите камеру ровнее", "err");
          return;
        }
        stopCam();
        if (croppedVid) scanBonusFile(croppedVid);
      } finally {
        switching = false;
        if (!closed && _sb0) _sb0.disabled = false;
      }
    };
  }

  window.openBonusScanner = () => {
    if (window.checkUserPerm && !window.checkUserPerm("ocr_cam")) return;
    warmGeminiHost();
    const { cam, gal } = ensureOcrInputs();
    let m = g('ocrSrcMdl'); if (m) m.remove();
    m = document.createElement('div'); m.id = 'ocrSrcMdl'; m.className = 'cm open';
    m.innerHTML = '<div class="cm-b ocr-src-box"><button type="button" class="pm-x" id="ocrPickX">✕</button><div class="ocr-src-top"><div class="ocr-src-ring"><div class="ocr-src-in"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg></div></div><div class="ocr-src-pill"><i></i>Smart OCR</div><div class="ocr-src-t">Сканировать накладную</div><div class="ocr-src-s">Автоподсчёт бонусов по фото документа</div></div><div class="pm-acts"><button type="button" class="pm-btn pm-chat" id="ocrPickCam"><span class="pm-btn-l"><span class="pm-ic"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg></span><span class="pm-tx"><b>Открыть камеру</b><small>Сфотографировать накладную</small></span></span><span class="pm-arr">›</span></button><button type="button" class="pm-btn pm-dm" id="ocrPickGal"><span class="pm-btn-l"><span class="pm-ic"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg></span><span class="pm-tx"><b>Выбрать из галереи</b><small>Один или несколько снимков</small></span></span><span class="pm-arr">›</span></button></div><button type="button" class="pm-cls" id="ocrPickNo">Отмена</button></div>';
    document.body.appendChild(m);
    const close = (instant) => { if (!instant && window.closeSheet) window.closeSheet(m, () => m.remove()); else m.remove(); };
    g('ocrPickNo').onclick = () => close(); g('ocrPickX').onclick = () => close(); m.onclick = e => { if (e.target === m) close(); };
    if (window.bindSheetDrag) window.bindSheetDrag(m, m.querySelector('.ocr-src-box'), m.querySelector('.ocr-src-box'), () => close(true));
    g('ocrPickCam').onclick = () => { close(true); openLiveCamera(cam); }; g('ocrPickGal').onclick = () => { close(true); gal.click(); };
  };
  const _ebWarmHook = () => { try { if (typeof warmGeminiHost === 'function') warmGeminiHost(); } catch (e) {} };
  document.addEventListener('pointerdown', ev => { if (ev.target && ev.target.closest && ev.target.closest('#bnCamBtn, .fab-l')) _ebWarmHook(); }, { passive: true });
  setTimeout(() => {
    try {
      const raw = sessionStorage.getItem("OCR_BON_DRAFT");
      if (!raw) return;
      const d = JSON.parse(raw);
      let curCar = '', curUid = '';
      try { curCar = (localStorage.getItem('USER_CAR') || '').trim().toUpperCase(); } catch (e) {}
      try { curUid = (localStorage.getItem('ADM_UID') || '').trim(); } catch (e) {}
      if (!d || (d.car && d.car !== curCar) || (d.uid && d.uid !== curUid)) {
        sessionStorage.removeItem("OCR_BON_DRAFT");
        return;
      }
      if (Array.isArray(d.rows) && d.rows.length) {
        if (window.openBon && (!g("bnMdl") || !g("bnMdl").classList.contains("open"))) window.openBon(true);
        openBonusInvoiceModal(d.rows, !!d.isCity, d.docNum || '', null, d.addr || '', d.phone || '');
      }
    } catch (e) {}
  }, 350);
  window._ocrTest = { openBonusInvoiceModal, openBestCameraSession, openLiveCamera, scanBonusFiles, scanBonusFile, askGemini, compressImage };
})();
