// EuroBaza Admin · AI Assistant: ИИ-помощник для Главного админа (через защищённый прокси Cloudflare Worker)
(function(){
 'use strict';
 const Adm = window.Adm = window.Adm || {};
 const {
  S, g, esc, CUR, trAdm, ago, verFmt, auth, db,
  getCarsList, getCrewOff, getCrewOffLbl, isSubAdm, devs, accByUid, dispName, parseDev, isLive,
  dmUnread, toast, ask
 } = Adm;

 const AI_PROXY = 'https://eurobaza.vazgenstepanyan2002.workers.dev/ocr';
 const AI_MODE_KEY = 'ADM_AI_MODE';
 const AI_MODES = {
  fast: { models: ['gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite'], maxTokens: 1800, temp: 0 },
  deep: { models: ['gemini-2.5-flash', 'gemini-3.1-flash-lite', 'gemini-flash-lite-latest'], maxTokens: 3200, temp: 0.1 }
 };
 const AI_CACHE_TTL = 60000;
 const AI_LS_KEY = 'ADM_AI_HIST';
 const AI_MAX_HIST = 24;
 const PROJECT_KW_RE = /(заказ|доставк|водител|экипаж|машин|табел|бонус|тариф|накладн|итог|сводк|онлайн|офлайн|лог\b|субадмин|ocr|словар|чат|личк|смен|выходн|заработ|непрочитан|л\/с|eurobaza|евробаз|адрес|телефон|повтор|клиент|район|город|сравн|месяц|динамик|тренд|рост|спад|ошибк|баг|товар|категор|двер|архив|база|статистик|отчёт|отчет|анализ|средн|топ|лучш|худш|պատվեր|վարորդ|տաբել|բոնուս|\border\b|\bdriver\b|\bcrew\b|\bbonus\b|\btariff\b|\btimesheet\b)/i;

 const QUICK_PROMPTS = [
  { label: '📊 Сводка за сегодня', prompt: 'Сделай краткую и чёткую сводку за сегодня: сколько заказов, общая сумма, разбивка Город/Район, какие экипажи работали и сколько водителей сейчас на линии.' },
  { label: '📈 Сравнение месяцев', prompt: 'Сравни показатели текущего месяца с прошлыми месяцами в таблице по каждому экипажу и по компании в целом: сумма, количество, среднее в день и динамика %.' },
  { label: '🔁 Повторы и база адресов', prompt: 'Проанализируй базу адресов и телефонов (deliveryStats): сколько уникальных доставок, есть ли повторные адреса/телефоны и какие последние доставки записаны.' },
  { label: '🚚 Статус водителей', prompt: 'Покажи текущий статус всех водителей и экипажей: кто онлайн, где находится, кто давно не выходил на связь и у кого не назначен экипаж.' },
  { label: '📅 Табель и нагрузка', prompt: 'Проанализируй табель за текущий месяц и загрузку экипажей: у кого сколько пропусков/выходов в выходной и какие экипажи принесли больше всего бонусов.' },
  { label: '⚠️ Проблемы и ошибки', prompt: 'Проверь данные и укажи на возможные проблемы: заблокированные аккаунты, старые версии приложения, зависшие заявки OCR, свежие ошибки клиентов, необычные действия в логе или жалобы в чате.' }
 ];

 let _busy = false;
 let _lastDocsSyncAt = 0;
 let _lastExtraSyncAt = 0;
 let _lastSnapAt = 0;
 let _didxCache = null;
 let _errCache = null;
 let _aiReqTok = 0;
 let _activeCtrl = null;

 function getAiMode(){
  try {
   const m = localStorage.getItem(AI_MODE_KEY);
   return m === 'deep' ? 'deep' : 'fast';
  } catch (e) { return 'fast'; }
 }
 function setAiMode(mode){
  const m = mode === 'deep' ? 'deep' : 'fast';
  try { localStorage.setItem(AI_MODE_KEY, m); } catch (e) {}
  return m;
 }

 function resetAiState(){
  _aiReqTok++;
  if (_activeCtrl) { try { _activeCtrl.abort(); } catch (e) {} _activeCtrl = null; }
  _busy = false;
  _lastDocsSyncAt = 0;
  _lastExtraSyncAt = 0;
  _lastSnapAt = 0;
  _didxCache = null;
  _errCache = null;
  S.AI_HISTORY = null;
 }

 function loadAiHistory(){
  if (Array.isArray(S.AI_HISTORY)) return S.AI_HISTORY;
  try {
   const raw = localStorage.getItem(AI_LS_KEY);
   const arr = raw ? JSON.parse(raw) : [];
   S.AI_HISTORY = Array.isArray(arr) ? arr.slice(-AI_MAX_HIST) : [];
  } catch (e) {
   S.AI_HISTORY = [];
  }
  return S.AI_HISTORY;
 }

 function saveAiHistory(){
  try {
   const clean = (S.AI_HISTORY || []).filter(x => x && !x.err).slice(-AI_MAX_HIST);
   localStorage.setItem(AI_LS_KEY, JSON.stringify(clean));
  } catch (e) {}
 }

 function mkMonth(ms){
  const d = new Date(ms);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
 }
 function mkDay(ms){
  const d = new Date(ms);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
 }

 function needsProjectContext(text, forceProject){
  if (forceProject) return true;
  const q = String(text || '').trim();
  if (!q) return false;
  if (PROJECT_KW_RE.test(q)) return true;
  const ql = q.toLowerCase();
  const cars = getCarsList();
  for (let i = 0; i < cars.length; i++) {
   const cd = String(cars[i] || '').trim();
   if (cd && new RegExp('(^|[^a-zа-я0-9])' + cd.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-zа-я0-9]|$)', 'i').test(q)) {
    return true;
   }
  }
  const list = devs();
  for (let i = 0; i < list.length; i++) {
   const nm = String(dispName(list[i]) || '').trim().toLowerCase();
   if (nm.length >= 3 && ql.includes(nm)) return true;
  }
  // Удержание контекста проекта для коротких уточняющих вопросов
  const hist = loadAiHistory();
  const tail = hist.slice(-2);
  if (tail.some(m => m && m.proj)) return true;
  return false;
 }

 async function ensureAiProjectData(force){
  const now = Date.now();
  const tasks = [];
  if (typeof Adm.ensureCarsDocsLoaded === 'function' && (force || (now - _lastDocsSyncAt > AI_CACHE_TTL))) {
   tasks.push(Adm.ensureCarsDocsLoaded().then(() => { _lastDocsSyncAt = Date.now(); }).catch(() => {}));
  }
  if (typeof Adm.ensureCarsHistLoaded === 'function') {
   tasks.push(Adm.ensureCarsHistLoaded(null, force ? { force: true } : { ttl: 300000 }).catch(() => {}));
  }
  const ym = S.ATT_YM || mkMonth(now);
  const hasAtt = !!(S.ATT && S.ATT.months && S.ATT.months[ym]);
  if ((force || !hasAtt) && db) {
   tasks.push(
    db.ref('attendance/months/' + ym).once('value').then(s => {
     if (!S.ATT || typeof S.ATT !== 'object') S.ATT = {};
     if (!S.ATT.months || typeof S.ATT.months !== 'object') S.ATT.months = {};
     S.ATT.months[ym] = s.val() || {};
    }).catch(() => {})
   );
  }
  if (db && (force || !_didxCache || (now - _lastExtraSyncAt > AI_CACHE_TTL))) {
   tasks.push(
    db.ref('deliveryIdx').once('value').then(s => {
     const v = (s && s.val ? s.val() : null) || {};
     _didxCache = {
      phones: (v.phones && typeof v.phones === 'object') ? v.phones : {},
      addrs: (v.addrs && typeof v.addrs === 'object') ? v.addrs : {}
     };
    }).catch(() => {})
   );
   tasks.push(
    db.ref('clientErrors').once('value').then(s => {
     const v = (s && s.val ? s.val() : null) || {};
     const flat = [];
     Object.keys(v).forEach(uid => {
      const bucket = v[uid];
      if (!bucket || typeof bucket !== 'object') return;
      Object.keys(bucket).forEach(id => {
       const e = bucket[id];
       if (e && typeof e === 'object') flat.push(e);
      });
     });
     _errCache = flat.sort((a, b) => (+b.t || 0) - (+a.t || 0)).slice(0, 15);
    }).catch(() => {})
   );
   _lastExtraSyncAt = now;
  }
  if (tasks.length) await Promise.all(tasks);
  _lastSnapAt = Date.now();
 }

 function buildAdminSnapshot(){
  const now = Date.now();
  const dNow = new Date(now);
  const todayStr = mkDay(now);
  const yesterdayStr = mkDay(new Date(dNow.getFullYear(), dNow.getMonth(), dNow.getDate() - 1).getTime());
  const curMonth = mkMonth(now);
  const daysElapsed = Math.max(1, dNow.getDate());
  const list = devs();

  const drivers = list.map(d => {
   const acc = accByUid(d.id);
   const car = String((d.u && d.u.car) || '').toUpperCase();
   const live = isLive(d);
   const unread = typeof dmUnread === 'function' ? dmUnread(d.id) : 0;
   return {
    name: dispName(d),
    car: car || null,
    online: live,
    lastSeen: live ? 'сейчас' : ago(d.u && d.u.t),
    addr: (d.u && d.u.addr) || null,
    unreadDm: unread || 0,
    blocked: !!((acc && acc.blocked) || (d.u && d.u.blocked)),
    ver: verFmt(d.u && d.u.v)
   };
  });

  const allDocsPool = [];
  const companyMonthMap = {};
  const zoneTotals = { cityDocs: 0, citySum: 0, distDocs: 0, distSum: 0 };
  const catTotalsMap = {};

  const crews = getCarsList().filter(cd => cd !== 'ADMIN').map(cd => {
   const raw = (S.CARS && S.CARS[cd]) || {};
   const parsed = typeof Adm.parseCar === 'function' ? Adm.parseCar(cd) : null;
   const docsObj = (raw.docs && typeof raw.docs === 'object') ? raw.docs : {};
   const docsArr = Object.keys(docsObj).map(k => docsObj[k]).filter(x => x && typeof x === 'object');
   const orderDocs = docsArr.filter(x => x.type !== 'manual');
   const manualEdits = docsArr.filter(x => x.type === 'manual');
   let todayDocs = 0, todaySum = 0, yesterdayDocs = 0, yesterdaySum = 0, monthDocs = 0, monthSum = 0;
   let cityDocs = 0, citySum = 0, distDocs = 0, distSum = 0;
   const byDayMap = {};
   const cutoffMs = now - 14 * 86400000;
   orderDocs.forEach(doc => {
    const t = +doc.t || 0;
    const sm = +doc.sum || +doc.bonus || 0;
    const isDist = doc.z === 2 || (doc.p && typeof doc.p === 'object' && Object.keys(doc.p).some(k => k.endsWith('_2')));
    const zn = isDist ? 'Район' : 'Город';
    if (t) {
     const dk = mkDay(t);
     if (dk === todayStr) { todayDocs++; todaySum += sm; }
     if (dk === yesterdayStr) { yesterdayDocs++; yesterdaySum += sm; }
     if (mkMonth(t) === curMonth) {
      monthDocs++; monthSum += sm;
      if (isDist) { distDocs++; distSum += sm; zoneTotals.distDocs++; zoneTotals.distSum += sm; }
      else { cityDocs++; citySum += sm; zoneTotals.cityDocs++; zoneTotals.citySum += sm; }
     }
     if (t >= cutoffMs) {
      if (!byDayMap[dk]) byDayMap[dk] = { docs: 0, sum: 0 };
      byDayMap[dk].docs++;
      byDayMap[dk].sum += sm;
     }
     allDocsPool.push({
      crew: cd, t, day: dk,
      time: new Date(t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
      doc: doc.doc || '—', by: doc.by || 'Водитель', qty: +doc.qty || 0, sum: sm, zone: zn
     });
    }
   });
   if (raw.qty && typeof raw.qty === 'object') {
    Object.keys(raw.qty).forEach(qk => {
     const base = qk.replace(/_[12]$/, '');
     const qv = +raw.qty[qk] || 0;
     if (qv <= 0) return;
     catTotalsMap[base] = (catTotalsMap[base] || 0) + qv;
    });
   }
   const byDay = Object.keys(byDayMap).sort().map(dk => ({ day: dk, docs: byDayMap[dk].docs, sum: byDayMap[dk].sum }));
   const qtyTotal = parsed ? parsed.qty : Object.values(raw.qty || {}).reduce((a, v) => a + (+v || 0), 0);
   const bonusSum = parsed ? parsed.sum : 0;
   const histObj = (raw.hist && typeof raw.hist === 'object') ? raw.hist : {};
   const monthRowsMap = {};
   Object.keys(histObj).forEach(hk => {
    const h = histObj[hk] || {};
    const mKey = String(h.m || hk).slice(0, 7);
    if (!monthRowsMap[mKey]) monthRowsMap[mKey] = { month: mKey, sum: 0, qty: 0 };
    monthRowsMap[mKey].sum += (+h.sum || 0);
    monthRowsMap[mKey].qty += (+h.qty || 0);
   });
   const histMonths = Object.keys(monthRowsMap).sort().slice(-6).map(mk => {
    const r = monthRowsMap[mk];
    if (!companyMonthMap[mk]) companyMonthMap[mk] = { month: mk, sum: 0, qty: 0 };
    companyMonthMap[mk].sum += r.sum;
    companyMonthMap[mk].qty += r.qty;
    return r;
   });
   const prevM = histMonths.length ? histMonths[histMonths.length - 1] : null;
   const deltaPct = prevM && prevM.sum > 0 ? Math.round(((bonusSum - prevM.sum) / prevM.sum) * 100) : null;
   if (!companyMonthMap[curMonth]) companyMonthMap[curMonth] = { month: curMonth, sum: 0, qty: 0, current: true };
   companyMonthMap[curMonth].sum += bonusSum;
   companyMonthMap[curMonth].qty += qtyTotal;

   const meta = (S.CREWS_META && S.CREWS_META[cd]) || {};
   return {
    code: cd,
    offDay: typeof getCrewOffLbl === 'function' ? getCrewOffLbl(cd) : '',
    note: meta.note || '',
    drivers: drivers.filter(x => x.car === cd).map(x => x.name),
    qtyTotal, bonusSum, avgPerDay: Math.round(bonusSum / daysElapsed), deltaVsPrevPct: deltaPct,
    totalDocs: orderDocs.length, manualEditsCount: manualEdits.length,
    todayDocs, todaySum, yesterdayDocs, yesterdaySum, monthDocs, monthSum,
    cityDocs, citySum, distDocs, distSum,
    byDay, recentHist: histMonths
   };
  });

  const companyByMonth = Object.keys(companyMonthMap).sort().slice(-6).map(k => companyMonthMap[k]);
  const topCategories = Object.keys(catTotalsMap).map(k => ({ code: k, qty: catTotalsMap[k] })).sort((a, b) => b.qty - a.qty).slice(0, 10);

  const recentDocsAll = allDocsPool
   .sort((a, b) => b.t - a.t)
   .slice(0, 15)
   .map(({ crew, day, time, doc, by, qty, sum, zone }) => ({ crew, day, time, doc, by, qty, sum, zone }));

  const ocrPendingArr = typeof Adm.getOcrPending === 'function' ? Adm.getOcrPending() : [];
  const ocrPendingList = ocrPendingArr.slice(0, 15).map(p => ({
   name: p.name || p.raw || p.key || '',
   car: p.car || '',
   by: p.by || ''
  }));

  let deliveryStats = null;
  if (_didxCache) {
   const addrKeys = Object.keys(_didxCache.addrs || {});
   const phKeys = Object.keys(_didxCache.phones || {});
   const grpMap = new Map();
   const touch = r => {
    const x = r || {};
    const gk = (x.car || '') + '|' + (x.doc || '') + '|' + Math.floor((+x.t || 0) / 15000);
    if (!grpMap.has(gk)) grpMap.set(gk, { addr: '', phones: [], car: x.car || '', doc: x.doc || '', by: x.by || '', t: +x.t || 0 });
    return grpMap.get(gk);
   };
   addrKeys.forEach(ak => { const g0 = touch(_didxCache.addrs[ak]); g0.addr = ak.replace(/_/g, '/'); });
   phKeys.forEach(pk => { const g0 = touch(_didxCache.phones[pk]); if (!g0.phones.includes(pk)) g0.phones.push(pk); });
   const groups = Array.from(grpMap.values()).sort((a, b) => b.t - a.t);
   const addrCnt = {};
   groups.forEach(x => { if (x.addr) addrCnt[x.addr] = (addrCnt[x.addr] || 0) + 1; });
   const repeatAddrs = Object.keys(addrCnt).filter(k => addrCnt[k] > 1).map(k => ({ addr: k, count: addrCnt[k] }));
   deliveryStats = {
    uniqueDeliveries: groups.length,
    addrsCount: addrKeys.length,
    phonesCount: phKeys.length,
    repeatAddrs,
    recent: groups.slice(0, 12).map(x => ({
     addr: x.addr, phones: x.phones, car: x.car, doc: x.doc,
     date: x.t ? mkDay(x.t) : ''
    }))
   };
  }

  const recentClientErrors = Array.isArray(_errCache)
   ? _errCache.slice(0, 10).map(e => ({
      msg: String(e.msg || '').slice(0, 140),
      car: e.car || '', name: e.name || '', ver: e.ver || '',
      time: e.t ? ago(+e.t) : ''
     }))
   : [];

  const attMonth = S.ATT_YM || curMonth;
  const attParts = String(attMonth).split('-');
  const attYr = +attParts[0] || dNow.getFullYear();
  const attMo = (+attParts[1] || 1) - 1;
  const mData = (S.ATT && S.ATT.months && S.ATT.months[attMonth]) || {};
  const workers = (S.ATT && S.ATT.workers) || {};
  const knownCars = new Set(Array.isArray(S.CARS_LIST) ? S.CARS_LIST : []);
  const seenPids = new Set();
  const attMembers = [];
  list.forEach(d => {
   const car = String((d.u && d.u.car) || '').toUpperCase();
   const acc = accByUid(d.id);
   const blk = !!((acc && acc.blocked) || (d.u && d.u.blocked));
   if (blk || car === 'ADMIN') return;
   const pid = 'u_' + d.id;
   seenPids.add(pid);
   attMembers.push({ pid, name: dispName(d), car: knownCars.has(car) ? car : '' });
  });
  Object.keys(workers).forEach(wid => {
   const w = workers[wid];
   const wName = String((w && w.name) || '').trim();
   if (!wName) return;
   const car = String((w && w.car) || '').toUpperCase();
   seenPids.add(wid);
   attMembers.push({ pid: wid, name: wName, car: knownCars.has(car) ? car : '' });
  });
  Object.keys(mData).forEach(pid => {
   if (seenPids.has(pid)) return;
   const daysObj = mData[pid];
   if (!daysObj || typeof daysObj !== 'object' || !Object.keys(daysObj).some(d => !!daysObj[d])) return;
   const rawUid = pid.startsWith('u_') ? pid.slice(2) : pid;
   const w = workers[pid];
   const uObj = S.USERS && S.USERS[rawUid];
   const drvName = (w && w.name) || (uObj ? dispName(parseDev(rawUid, uObj)) : rawUid);
   const rawCar = String((w && w.car) || (uObj && uObj.car) || '').toUpperCase();
   attMembers.push({ pid, name: drvName, car: knownCars.has(rawCar) ? rawCar : '' });
  });
  const attSummary = attMembers.map(m => {
   const daysObj = mData[m.pid];
   const offWd = (m.car && typeof getCrewOff === 'function') ? getCrewOff(m.car) : -1;
   let absences = 0, extraWorkDays = 0;
   if (daysObj && typeof daysObj === 'object') {
    Object.keys(daysObj).forEach(dk => {
     if (!daysObj[dk]) return;
     const dayNum = +dk;
     if (!dayNum) return;
     const isOff = offWd >= 0 && new Date(attYr, attMo, dayNum).getDay() === offWd;
     if (isOff) extraWorkDays++;
     else absences++;
    });
   }
   return { name: m.name, car: m.car || null, absences, extraWorkDays };
  });

  const sublog = (S.SUB_LOG || []).slice(0, 8).map(x => ({
   time: x.t ? ago(+x.t) : '', title: x.title || x.act || '', detail: x.detail || ''
  }));
  const recentChat = (S.CHAT || []).slice(-10).map(m => ({
   who: m.adm ? (m.name || 'Админ') : (m.name || 'Водитель'),
   text: String(m.txt || '').slice(0, 140),
   time: m.t ? ago(+m.t) : ''
  }));
  const unreadDmList = drivers.filter(d => d.unreadDm > 0).map(d => ({ name: d.name, car: d.car, unread: d.unreadDm }));
  const totalsSummary = crews.reduce((acc, c) => {
   acc.bonusSum += (+c.bonusSum || 0);
   acc.todayDocs += (+c.todayDocs || 0);
   acc.todaySum += (+c.todaySum || 0);
   acc.yesterdayDocs += (+c.yesterdayDocs || 0);
   acc.yesterdaySum += (+c.yesterdaySum || 0);
   acc.monthDocs += (+c.monthDocs || 0);
   acc.monthSum += (+c.monthSum || 0);
   return acc;
  }, { bonusSum: 0, todayDocs: 0, todaySum: 0, yesterdayDocs: 0, yesterdaySum: 0, monthDocs: 0, monthSum: 0 });

  return {
   now: new Date(now).toLocaleString('ru-RU'),
   today: todayStr, yesterday: yesterdayStr, currency: CUR,
   driversOnline: drivers.filter(d => d.online).length,
   driversTotal: drivers.length,
   totalsSummary, zoneTotals, companyByMonth, topCategories,
   unreadDm: unreadDmList, drivers, crews, recentDocsAll,
   deliveryStats, ocrPendingCount: ocrPendingArr.length, ocrPendingList,
   recentClientErrors, attMonth, attendance: attSummary,
   subadminLogRecent: sublog, recentChat
  };
 }

 async function callGeminiAdmin(history, snapshot, ctrl){
  const user = auth && auth.currentUser;
  if (!user) throw new Error('Нет активной сессии Firebase');
  let idTok = await user.getIdToken();
  const modeCfg = AI_MODES[getAiMode()] || AI_MODES.fast;

  const lang = window.getLang ? window.getLang() : 'ru';
  const langName = lang === 'hy' ? 'армянском (Հայերեն)' : lang === 'en' ? 'английском (English)' : 'русском';

  const sysText = snapshot
   ? [
      'Ты — строгий, внимательный и тактичный ИИ-аналитик админ-панели службы доставки EuroBaza.',
      'Отвечай на ' + langName + ' языке. Для сравнений и сводок можешь использовать компактные Markdown-таблицы (| Кол | Кол |).',
      'СТРОГИЙ ЗАПРЕТ НА ГАЛЛЮЦИНАЦИИ: используй ИСКЛЮЧИТЕЛЬНО числа, имена, адреса и даты из JSON-среза ниже.',
      'Если каких-то данных нет (массив пустой, дата отсутствует или значение равно 0) — прямо напиши об этом. ЗАПРЕЩЕНО додумывать или угадывать.',
      'Для общих итогов бери уже посчитанные числа из среза. Никогда не пиши в ответе технические имена полей JSON (todaySum, bonusSum, deliveryStats, absences и т.п.).',
      'В табеле absences — пропуски в рабочие дни, extraWorkDays — выходы в выходной. Валюта: ' + CUR + '.',
      '',
      'АКТУАЛЬНЫЙ СРЕЗ ДАННЫХ EUROBAZA:',
      JSON.stringify(snapshot)
     ].join('\n')
   : [
      'Ты — умный, эмпатичный и точный ИИ-помощник.',
      'Отвечай на ' + langName + ' языке, естественно и по делу, учитывая контекст диалога.',
      'Не приплетай статистику проекта, если пользователь сам о ней не спрашивает.'
     ].join('\n');

  const contents = history.slice(-16).map(m => ({
   role: m.role === 'model' ? 'model' : 'user',
   parts: [{ text: String(m.text || '') }]
  }));

  const payload = {
   systemInstruction: { parts: [{ text: sysText }] },
   contents,
   generationConfig: snapshot
    ? { temperature: modeCfg.temp, topP: 0.1, topK: 1, maxOutputTokens: modeCfg.maxTokens }
    : { temperature: 0.35, maxOutputTokens: modeCfg.maxTokens }
  };

  let lastErr = 'Ошибка запроса к ИИ';
  for (const mdl of modeCfg.models) {
   if (ctrl && ctrl.signal && ctrl.signal.aborted) {
    const ab = new Error('Запрос остановлен'); ab.name = 'AbortError'; throw ab;
   }
   let timedOut = false;
   const tId = setTimeout(() => { timedOut = true; if (ctrl) try { ctrl.abort(); } catch (e) {} }, 40000);
   try {
    const body = JSON.stringify({ model: mdl, keyIdx: 0, payload });
    let res = await fetch(AI_PROXY, {
     method: 'POST',
     headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + idTok },
     signal: ctrl ? ctrl.signal : undefined,
     body
    });
    if (res.status === 401) {
     const fresh = await user.getIdToken(true).catch(() => '');
     if (fresh) {
      idTok = fresh;
      res = await fetch(AI_PROXY, {
       method: 'POST',
       headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + idTok },
       signal: ctrl ? ctrl.signal : undefined,
       body
      });
     }
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
     lastErr = (data.error && data.error.message) ? data.error.message : ('HTTP ' + res.status);
     continue;
    }
    const cand = data.candidates && data.candidates[0];
    const parts = cand && cand.content && cand.content.parts;
    const text = Array.isArray(parts) ? parts.map(p => p.text || '').join('').trim() : '';
    if (text) return text;
    lastErr = 'Пустой ответ от модели';
   } catch (e) {
    if (e && e.name === 'AbortError' && !timedOut) throw e;
    lastErr = timedOut ? 'Превышено время ожидания ответа ИИ' : ((e && e.message) || lastErr);
   } finally {
    clearTimeout(tId);
   }
  }
  throw new Error(lastErr);
 }

 function fmtInline(s){
  return s
   .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
   .replace(/\*([^*\n]+)\*/g, '<i>$1</i>')
   .replace(/`([^`]+)`/g, '<code>$1</code>');
 }

 function formatAiHtml(raw){
  const lines = esc(raw || '').split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
   const ln = lines[i].trim();
   if (ln.startsWith('|') && i + 1 < lines.length && /^\|[\s:|-]+\|/.test(lines[i + 1].trim())) {
    const parseRow = r => r.replace(/^\||\|$/g, '').split('|').map(c => fmtInline(c.trim()));
    const hdr = parseRow(ln);
    i += 2;
    const bodyRows = [];
    while (i < lines.length && lines[i].trim().startsWith('|')) {
     bodyRows.push(parseRow(lines[i].trim()));
     i++;
    }
    i--;
    out.push('<div class="ai-tbl-wrap"><table class="ai-tbl"><thead><tr>' + hdr.map(c => '<th>' + c + '</th>').join('') + '</tr></thead><tbody>' + bodyRows.map(r => '<tr>' + r.map(c => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>');
    continue;
   }
   if (/^---+$/.test(ln)) { out.push('<div class="ai-hr"></div>'); continue; }
   if (/^#{1,3}\s+/.test(ln)) { out.push('<div class="ai-h">' + fmtInline(ln.replace(/^#{1,3}\s+/, '')) + '</div>'); continue; }
   if (/^[-*]\s+/.test(ln)) { out.push('• ' + fmtInline(ln.replace(/^[-*]\s+/, ''))); continue; }
   out.push(fmtInline(lines[i]));
  }
  return out.join('<br>').replace(/(<div class="ai-tbl-wrap">.*?<\/div>)<br>/g, '$1').replace(/(<div class="ai-h">.*?<\/div>)<br>/g, '$1');
 }

 function updAiSub(){
  const ov = g('admAiOv');
  const sub = ov ? ov.querySelector('#admAiSub') : null;
  if (!sub) return;
  if (_lastSnapAt) {
   const tm = new Date(_lastSnapAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
   sub.textContent = trAdm('Срез:') + ' ' + tm;
  } else {
   sub.textContent = trAdm('Анализ данных EuroBaza');
  }
 }

 function updSendBtn(){
  const ov = g('admAiOv');
  const snd = ov ? ov.querySelector('#admAiSnd') : g('admAiSnd');
  const inp = ov ? ov.querySelector('#admAiInp') : g('admAiInp');
  if (snd) {
   snd.disabled = false;
   snd.classList.toggle('ai-stop', _busy);
   snd.setAttribute('aria-label', trAdm(_busy ? 'Остановить генерацию' : 'Отправить'));
   snd.innerHTML = _busy
    ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>'
    : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>';
  }
  if (inp) inp.disabled = _busy;
 }

 function renderAiMessages(){
  const ov = g('admAiOv');
  const box = ov ? ov.querySelector('#admAiList') : g('admAiList');
  if (!box) return;
  const list = loadAiHistory();
  if (!list.length && !_busy) {
   box.innerHTML =
    '<div class="ai-empty">' +
     '<div class="ai-empty-ic">✨</div>' +
     '<b>' + esc(trAdm('ИИ-помощник EuroBaza')) + '</b>' +
     '<p>' + esc(trAdm('Задайте любой вопрос по заказам, водителям, экипажам или табелю — или выберите быстрый запрос ниже.')) + '</p>' +
    '</div>';
   return;
  }
  let html = list.map((m, idx) => {
   if (m.role === 'user') {
    return '<div class="ach-m adm ai-u"><div class="ach-mt"><span>👑 ' + esc(trAdm('Вы')) + '</span></div><div class="ach-bd"><span class="ach-tx" data-no-i18n="1">' + esc(m.text) + '</span><span class="ach-tm">' + esc(m.time || '') + '</span></div></div>';
   }
   if (m.err) {
    return '<div class="ach-m ai-m ai-err"><div class="ach-mt"><span>⚠️ ' + esc(trAdm('Ошибка ИИ')) + '</span></div><div class="ach-bd"><span class="ach-tx" data-no-i18n="1">' + esc(m.text) + '</span></div></div>';
   }
   const acts = m.proj
    ? '<span class="ai-m-acts"><button type="button" class="ai-copy" data-aiverify="' + idx + '" title="' + esc(trAdm('Сверить с базой')) + '">🔄</button><button type="button" class="ai-copy" data-aicp="' + idx + '" title="' + esc(trAdm('Копировать')) + '">📋</button></span>'
    : '<button type="button" class="ai-copy" data-aicp="' + idx + '" title="' + esc(trAdm('Копировать')) + '">📋</button>';
   const tmLbl = (m.verified ? '✓ ' + esc(trAdm('Сверено')) + ' ' : '') + esc(m.time || '');
   return '<div class="ach-m ai-m"><div class="ach-mt"><span>✨ ' + esc(trAdm('ИИ-помощник')) + '</span>' + acts + '</div><div class="ach-bd"><div class="ai-txt" data-no-i18n="1">' + formatAiHtml(m.text) + '</div><span class="ach-tm">' + tmLbl + '</span></div></div>';
  }).join('');

  if (_busy) {
   html += '<div class="ach-m ai-m ai-loading"><div class="ach-mt"><span>✨ ' + esc(trAdm('ИИ-помощник')) + '</span></div><div class="ach-bd"><span class="ai-dots"><i></i><i></i><i></i></span><span class="ai-wait">' + esc(trAdm('Анализирую данные...')) + '</span></div></div>';
  }
  box.innerHTML = html;
  box.scrollTop = box.scrollHeight;
 }

 async function sendAiPrompt(text, forceProject){
  const q = String(text || '').trim();
  if (!q || _busy || isSubAdm()) return;
  loadAiHistory();
  const myTok = ++_aiReqTok;
  const sessTok = S._sessTok;
  const ctrl = new AbortController();
  _activeCtrl = ctrl;
  const tm = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const isProj = needsProjectContext(q, forceProject);
  S.AI_HISTORY.push({ role: 'user', text: q, time: tm, proj: isProj });
  _busy = true;
  updSendBtn();
  renderAiMessages();

  try {
   let snap = null;
   if (isProj) {
    await ensureAiProjectData(false);
    if (myTok !== _aiReqTok || sessTok !== S._sessTok) return;
    snap = buildAdminSnapshot();
    updAiSub();
   }
   const ans = await callGeminiAdmin((S.AI_HISTORY || []).filter(x => !x.err), snap, ctrl);
   if (myTok !== _aiReqTok || sessTok !== S._sessTok) return;
   const atm = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
   if (!Array.isArray(S.AI_HISTORY)) S.AI_HISTORY = [];
   S.AI_HISTORY.push({ role: 'model', text: ans, time: atm, proj: isProj });
   saveAiHistory();
  } catch (e) {
   if (myTok !== _aiReqTok || sessTok !== S._sessTok) return;
   if (e && e.name === 'AbortError') {
    toast(trAdm('Запрос остановлен'));
   } else {
    if (!Array.isArray(S.AI_HISTORY)) S.AI_HISTORY = [];
    S.AI_HISTORY.push({ role: 'model', err: true, text: (e && e.message) || 'Не удалось получить ответ ИИ' });
   }
  } finally {
   if (myTok === _aiReqTok) {
    _activeCtrl = null;
    _busy = false;
    updSendBtn();
    renderAiMessages();
   }
  }
 }

 async function verifyAiAnswer(idx){
  if (_busy || isSubAdm()) return;
  loadAiHistory();
  if (!Array.isArray(S.AI_HISTORY) || idx < 0 || idx >= S.AI_HISTORY.length) return;
  let userMsg = null;
  for (let i = idx - 1; i >= 0; i--) {
   if (S.AI_HISTORY[i] && S.AI_HISTORY[i].role === 'user') { userMsg = S.AI_HISTORY[i]; break; }
  }
  if (!userMsg) return;
  const myTok = ++_aiReqTok;
  const sessTok = S._sessTok;
  const ctrl = new AbortController();
  _activeCtrl = ctrl;
  _busy = true;
  updSendBtn();
  renderAiMessages();

  try {
   await ensureAiProjectData(true);
   if (myTok !== _aiReqTok || sessTok !== S._sessTok) return;
   const snap = buildAdminSnapshot();
   updAiSub();
   const subHist = (S.AI_HISTORY || []).slice(0, idx).filter(x => !x.err);
   const ans = await callGeminiAdmin(subHist, snap, ctrl);
   if (myTok !== _aiReqTok || sessTok !== S._sessTok) return;
   if (!Array.isArray(S.AI_HISTORY) || idx < 0 || idx >= S.AI_HISTORY.length) return;
   const atm = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
   S.AI_HISTORY[idx] = { role: 'model', text: ans, time: atm, proj: true, verified: true };
   saveAiHistory();
   toast(trAdm('Данные сверены с базой'));
  } catch (e) {
   if (myTok !== _aiReqTok || sessTok !== S._sessTok) return;
   toast(e && e.name === 'AbortError' ? trAdm('Запрос остановлен') : ((e && e.message) || trAdm('Ошибка сверки')), true);
  } finally {
   if (myTok === _aiReqTok) {
    _activeCtrl = null;
    _busy = false;
    updSendBtn();
    renderAiMessages();
   }
  }
 }

 function openAdmAi(){
  if (isSubAdm()) return;
  const old = g('admAiOv');
  if (old) {
   if (typeof old._closeNow === 'function') old._closeNow();
   else {
    if (typeof old._close === 'function') old._close();
    old.remove();
   }
  }
  const curMode = getAiMode();
  const ov = document.createElement('div');
  ov.id = 'admAiOv';
  ov.className = 'ov';
  const chipsHtml = QUICK_PROMPTS.map((q, i) =>
   '<button type="button" class="ai-chip" data-aiq="' + i + '">' + esc(trAdm(q.label)) + '</button>'
  ).join('');

  ov.innerHTML =
   '<div class="dlg ach-box ai-box">' +
    '<div class="ach-hd ai-hd">' +
     '<div class="ach-hd-l">' +
      '<div class="ach-hd-ic ai-ic">✨</div>' +
      '<div><b>' + esc(trAdm('ИИ-помощник')) + '</b><small id="admAiSub">' + esc(trAdm('Анализ данных EuroBaza')) + '</small></div>' +
     '</div>' +
     '<div class="ach-acts">' +
      '<div class="ai-mode" role="group">' +
       '<button type="button" data-aimode="fast" class="' + (curMode === 'fast' ? 'on' : '') + '" title="' + esc(trAdm('Быстрый режим')) + '">⚡</button>' +
       '<button type="button" data-aimode="deep" class="' + (curMode === 'deep' ? 'on' : '') + '" title="' + esc(trAdm('Глубокий анализ')) + '">🧠</button>' +
      '</div>' +
      '<button type="button" id="admAiSync" class="ai-sync" title="' + esc(trAdm('Обновить данные среза')) + '">🔄</button>' +
      '<button type="button" id="admAiClr" class="ach-clr">' + esc(trAdm('Очистить')) + '</button>' +
      '<button type="button" id="admAiX" class="ach-x">✕</button>' +
     '</div>' +
    '</div>' +
    '<div id="admAiList" class="ach-list"></div>' +
    '<div class="ai-chips">' + chipsHtml + '</div>' +
    '<div class="ach-bar">' +
     '<textarea id="admAiInp" rows="1" maxlength="1000" placeholder="' + esc(trAdm('Спросите про заказы, водителей...')) + '"></textarea>' +
     '<button type="button" id="admAiSnd" aria-label="' + esc(trAdm('Отправить')) + '">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>' +
     '</button>' +
    '</div>' +
   '</div>';

  document.body.appendChild(ov);
  let closed = false, closeT = null;
  const closeNow = () => {
   if (closeT) { clearTimeout(closeT); closeT = null; }
   closed = true;
   document.removeEventListener('keydown', onK);
   ov.remove();
  };
  const close = () => {
   if (closed) return;
   closed = true;
   ov.classList.remove('show');
   document.removeEventListener('keydown', onK);
   closeT = setTimeout(() => { closeT = null; ov.remove(); }, 180);
  };
  ov._close = close;
  ov._closeNow = closeNow;
  const onK = e => {
   if (e.key === 'Escape' && (!g('cOv') || g('cOv').hidden)) { e.preventDefault(); close(); }
  };

  const xBtn = ov.querySelector('#admAiX');
  const clrBtn = ov.querySelector('#admAiClr');
  const syncBtn = ov.querySelector('#admAiSync');
  const modeBox = ov.querySelector('.ai-mode');
  const listEl = ov.querySelector('#admAiList');
  const chipsEl = ov.querySelector('.ai-chips');
  const inp = ov.querySelector('#admAiInp');
  const snd = ov.querySelector('#admAiSnd');

  if (xBtn) xBtn.onclick = close;
  ov.onclick = e => { if (e.target === ov) close(); };
  if (modeBox) modeBox.onclick = e => {
   const b = e.target.closest('[data-aimode]');
   if (!b) return;
   const m = setAiMode(b.dataset.aimode);
   modeBox.querySelectorAll('[data-aimode]').forEach(x => x.classList.toggle('on', x.dataset.aimode === m));
  };
  if (syncBtn) syncBtn.onclick = async () => {
   if (_busy) return;
   syncBtn.disabled = true;
   try {
    await ensureAiProjectData(true);
    updAiSub();
    toast(trAdm('Данные обновлены'));
   } finally {
    syncBtn.disabled = false;
   }
  };
  if (clrBtn) clrBtn.onclick = async () => {
   const hist = loadAiHistory();
   if (!hist.length && !_busy) return;
   if (await ask(trAdm('Очистить историю диалога с ИИ?'), { title: trAdm('Очистка чата'), okText: trAdm('Очистить'), danger: true })) {
    _aiReqTok++;
    if (_activeCtrl) { try { _activeCtrl.abort(); } catch (e) {} _activeCtrl = null; }
    _busy = false;
    S.AI_HISTORY = [];
    try { localStorage.removeItem(AI_LS_KEY); } catch (e) {}
    updSendBtn();
    renderAiMessages();
   }
  };
  if (listEl) listEl.onclick = e => {
   const vf = e.target.closest('[data-aiverify]');
   if (vf) { verifyAiAnswer(+vf.dataset.aiverify); return; }
   const cp = e.target.closest('[data-aicp]');
   if (!cp) return;
   const item = S.AI_HISTORY && S.AI_HISTORY[+cp.dataset.aicp];
   if (item && item.text && navigator.clipboard) {
    navigator.clipboard.writeText(item.text).then(() => toast(trAdm('Скопировано'))).catch(() => {});
   }
  };
  if (chipsEl) chipsEl.onclick = e => {
   const b = e.target.closest('[data-aiq]');
   if (!b) return;
   const q = QUICK_PROMPTS[+b.dataset.aiq];
   if (q) sendAiPrompt(q.prompt, true);
  };
  const autoSize = () => {
   if (!inp) return;
   inp.style.height = 'auto';
   inp.style.height = Math.min(96, Math.max(38, inp.scrollHeight)) + 'px';
  };
  const sendOrStop = () => {
   if (_busy) {
    if (_activeCtrl) { try { _activeCtrl.abort(); } catch (e) {} }
    return;
   }
   const txt = inp ? inp.value.trim() : '';
   if (!txt) return;
   inp.value = '';
   autoSize();
   sendAiPrompt(txt, false);
  };
  if (snd) snd.onclick = sendOrStop;
  if (inp) {
   inp.oninput = autoSize;
   inp.onkeydown = e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendOrStop(); }
   };
  }
  updAiSub();
  updSendBtn();
  document.addEventListener('keydown', onK);
  requestAnimationFrame(() => {
   if (closed) return;
   ov.classList.add('show');
   renderAiMessages();
  });
 }

 const btn = g('admAiBtn');
 if (btn) btn.onclick = openAdmAi;

 Object.assign(Adm, { openAdmAi, buildAdminSnapshot, resetAiState });
})();
