// EuroBaza Admin · AI Assistant: ИИ-помощник для Главного админа (через защищённый прокси Cloudflare Worker)
(function(){
 'use strict';
 const Adm = window.Adm = window.Adm || {};
 const {
  S, g, esc, CUR, trAdm, ago, verFmt, auth, db,
  getCarsList, getCrewOffLbl, isSubAdm, devs, accByUid, dispName, parseDev, isLive,
  dmUnread, toast, ask
 } = Adm;

 const AI_PROXY = 'https://eurobaza.vazgenstepanyan2002.workers.dev/ocr';
 const AI_MODELS = ['gemini-3.1-flash-lite', 'gemini-flash-lite-latest'];
 const AI_CACHE_TTL = 60000; // 1 минута кэша, чтобы данные были свежими и не тратили лимиты Firebase
 const AI_LS_KEY = 'ADM_AI_HIST';
 const AI_MAX_HIST = 24;
 const PROJECT_KW_RE = /(заказ|доставк|водител|экипаж|машин|табел|бонус|тариф|накладн|итог|сводк|онлайн|офлайн|лог\b|субадмин|ocr|словар|чат|личк|смен|выходн|заработ|непрочитан|л\/с|eurobaza|евробаз|պատվեր|վարորդ|տաբել|բոնուս|\border\b|\bdriver\b|\bcrew\b|\bbonus\b|\btariff\b|\btimesheet\b)/i;

 const QUICK_PROMPTS = [
  { label: '📊 Сводка за сегодня', prompt: 'Сделай краткую и чёткую сводку за сегодня: сколько заказов, общая сумма, какие экипажи работали и сколько водителей сейчас на линии.' },
  { label: '🚚 Статус водителей', prompt: 'Покажи текущий статус всех водителей и экипажей: кто онлайн, где находится, кто давно не выходил на связь и у кого не назначен экипаж.' },
  { label: '⚠️ Проблемы и задержки', prompt: 'Проверь данные и укажи на возможные проблемы: заблокированные аккаунты, старые версии приложения, зависшие заявки OCR, необычные действия в логе или жалобы в чате.' },
  { label: '📅 Табель и экипажи', prompt: 'Проанализируй табель за текущий месяц и загрузку экипажей: у кого сколько смен/выходных и какие экипажи принесли больше всего бонусов/заказов.' }
 ];

 let _busy = false;
 let _lastDocsSyncAt = 0;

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
  if (tasks.length) await Promise.all(tasks);
 }

 function buildAdminSnapshot(){
  const now = Date.now();
  const todayStr = mkDay(now);
  const yesterdayStr = mkDay(now - 86400000);
  const curMonth = mkMonth(now);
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
  const crews = getCarsList().filter(cd => cd !== 'ADMIN').map(cd => {
   const raw = (S.CARS && S.CARS[cd]) || {};
   const parsed = typeof Adm.parseCar === 'function' ? Adm.parseCar(cd) : null;
   const docsObj = (raw.docs && typeof raw.docs === 'object') ? raw.docs : {};
   const docsArr = Object.keys(docsObj).map(k => docsObj[k]).filter(x => x && typeof x === 'object');
   let todayDocs = 0, todaySum = 0, yesterdayDocs = 0, yesterdaySum = 0, monthDocs = 0, monthSum = 0;
   const byDayMap = {};
   const cutoffMs = now - 14 * 86400000;
   docsArr.forEach(doc => {
    const t = +doc.t || 0;
    const sm = +doc.sum || +doc.bonus || 0;
    if (t) {
     const dk = mkDay(t);
     if (dk === todayStr) { todayDocs++; todaySum += sm; }
     if (dk === yesterdayStr) { yesterdayDocs++; yesterdaySum += sm; }
     if (mkMonth(t) === curMonth) { monthDocs++; monthSum += sm; }
     if (t >= cutoffMs) {
      if (!byDayMap[dk]) byDayMap[dk] = { docs: 0, sum: 0 };
      byDayMap[dk].docs++;
      byDayMap[dk].sum += sm;
     }
     allDocsPool.push({
      crew: cd,
      t,
      day: dk,
      time: new Date(t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
      addr: doc.adr || doc.addr || doc.client || '',
      sum: sm,
      zone: doc.zone || doc.z || ''
     });
    }
   });
   const byDay = Object.keys(byDayMap).sort().map(dk => ({ day: dk, docs: byDayMap[dk].docs, sum: byDayMap[dk].sum }));
   const qtyTotal = parsed ? parsed.qty : Object.values(raw.qty || {}).reduce((a, v) => a + (+v || 0), 0);
   const bonusSum = parsed ? parsed.sum : 0;
   const histObj = (raw.hist && typeof raw.hist === 'object') ? raw.hist : {};
   const recentHist = Object.keys(histObj)
    .sort()
    .slice(-3)
    .map(hk => {
     const h = histObj[hk] || {};
     return { month: h.m || hk, sum: +h.sum || 0, qty: +h.qty || 0 };
    });
   const meta = (S.CREWS_META && S.CREWS_META[cd]) || {};
   return {
    code: cd,
    offDay: typeof getCrewOffLbl === 'function' ? getCrewOffLbl(cd) : '',
    note: meta.note || '',
    drivers: drivers.filter(x => x.car === cd).map(x => x.name),
    qtyTotal,
    bonusSum,
    totalDocs: docsArr.length,
    todayDocs,
    todaySum,
    yesterdayDocs,
    yesterdaySum,
    monthDocs,
    monthSum,
    byDay,
    recentHist
   };
  });

  const recentDocsAll = allDocsPool
   .sort((a, b) => b.t - a.t)
   .slice(0, 15)
   .map(({ crew, day, time, addr, sum, zone }) => ({ crew, day, time, addr, sum, zone }));

  let ocrPendingCount = 0;
  Object.keys(S.USERS || {}).forEach(uid => {
   const op = S.USERS[uid] && S.USERS[uid].ocrPending;
   if (op && typeof op === 'object') ocrPendingCount += Object.keys(op).length;
  });

  const attMonth = S.ATT_YM || curMonth;
  const mData = (S.ATT && S.ATT.months && S.ATT.months[attMonth]) || {};
  const workers = (S.ATT && S.ATT.workers) || {};
  const attSummary = Object.keys(mData).map(pid => {
   const daysObj = mData[pid];
   if (!daysObj || typeof daysObj !== 'object') return null;
   const days = Object.keys(daysObj).filter(d => !!daysObj[d]);
   if (!days.length) return null;
   const w = workers[pid];
   const drvName = (w && w.name) || (S.USERS && S.USERS[pid] ? dispName(parseDev(pid, S.USERS[pid])) : pid);
   return { name: drvName, workDays: days.length };
  }).filter(Boolean);

  const sublog = (S.SUB_LOG || []).slice(0, 8).map(x => ({
   time: x.t ? ago(+x.t) : '',
   title: x.title || x.act || '',
   detail: x.detail || ''
  }));

  const recentChat = (S.CHAT || []).slice(-10).map(m => ({
   who: m.adm ? (m.name || 'Админ') : (m.name || 'Водитель'),
   text: String(m.txt || '').slice(0, 140),
   time: m.t ? ago(+m.t) : ''
  }));

  const unreadDmList = drivers.filter(d => d.unreadDm > 0).map(d => ({ name: d.name, car: d.car, unread: d.unreadDm }));
  const tariffsKeys = S.TARIFFS && typeof S.TARIFFS === 'object' ? Object.keys(S.TARIFFS).slice(0, 20) : [];
  const tariffs = tariffsKeys.reduce((acc, k) => { acc[k] = S.TARIFFS[k]; return acc; }, {});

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
   today: todayStr,
   yesterday: yesterdayStr,
   currency: CUR,
   driversOnline: drivers.filter(d => d.online).length,
   driversTotal: drivers.length,
   totalsSummary,
   unreadDm: unreadDmList,
   drivers,
   crews,
   recentDocsAll,
   ocrPendingCount,
   attMonth,
   attendance: attSummary,
   tariffs,
   subadminLogRecent: sublog,
   recentChat
  };
 }

 async function callGeminiAdmin(history, snapshot){
  const user = auth && auth.currentUser;
  if (!user) throw new Error('Нет активной сессии Firebase');
  let idTok = await user.getIdToken();

  const lang = window.getLang ? window.getLang() : 'ru';
  const langName = lang === 'hy' ? 'армянском (Հայերեն)' : lang === 'en' ? 'английском (English)' : 'русском';

  const sysText = snapshot
   ? [
      'Ты — строгий, внимательный и тактичный ИИ-аналитик админ-панели службы доставки EuroBaza.',
      'Отвечай на ' + langName + ' языке. Адаптируй формат под запрос: на быстрый вопрос — лаконичная выжимка; на разбор проблемы — спокойный анализ и чёткие шаги.',
      'СТРОГИЙ ЗАПРЕТ НА ГАЛЛЮЦИНАЦИИ: используй ИСКЛЮЧИТЕЛЬНО числа, имена, адреса и даты из JSON-среза ниже.',
      'Если каких-то данных нет (массив пустой, дата отсутствует или значение равно 0) — прямо напиши, что данных нет или значение 0. ЗАПРЕЩЕНО додумывать, угадывать, округлять или придумывать причины.',
      'Для общих итогов бери уже посчитанные числа из общего итога (не складывай суммы приблизительно в уме).',
      'Никогда не пиши в ответе технические названия полей из JSON (например todaySum, yesterdaySum, bonusSum, qtyTotal, byDay, totalsSummary, unreadDm) — называй показатели простым человеческим языком.',
      'Валюта в проекте: ' + CUR + '. Используй списки и **жирный** шрифт для ключевых цифр и имён.',
      '',
      'АКТУАЛЬНЫЙ СРЕЗ ДАННЫХ EUROBAZA:',
      JSON.stringify(snapshot)
     ].join('\n')
   : [
      'Ты — умный, эмпатичный и точный ИИ-помощник.',
      'Отвечай на ' + langName + ' языке, подстраиваясь под тон и настроение собеседника — живо, естественно и по делу.',
      'Учитывай контекст предыдущих сообщений в этом диалоге.',
      'Если не знаешь точного ответа или факта — честно скажи об этом, не выдумывай.',
      'Просто отвечай на сообщение пользователя. Не приплетай статистику, заказы или данные проекта, если пользователь сам о них не спрашивает.'
     ].join('\n');

  const contents = history.slice(-16).map(m => ({
   role: m.role === 'model' ? 'model' : 'user',
   parts: [{ text: String(m.text || '') }]
  }));

  const payload = {
   systemInstruction: { parts: [{ text: sysText }] },
   contents,
   generationConfig: snapshot
    ? { temperature: 0, topP: 0.1, topK: 1, maxOutputTokens: 1200 }
    : { temperature: 0.3, maxOutputTokens: 1200 }
  };

  let lastErr = 'Ошибка запроса к ИИ';
  for (const mdl of AI_MODELS) {
   const ctrl = new AbortController();
   const tId = setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 35000);
   try {
    const body = JSON.stringify({ model: mdl, keyIdx: 0, payload });
    let res = await fetch(AI_PROXY, {
     method: 'POST',
     headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + idTok },
     signal: ctrl.signal,
     body
    });
    if (res.status === 401) {
     const fresh = await user.getIdToken(true).catch(() => '');
     if (fresh) {
      idTok = fresh;
      res = await fetch(AI_PROXY, {
       method: 'POST',
       headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + idTok },
       signal: ctrl.signal,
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
    lastErr = e && e.name === 'AbortError' ? 'Превышено время ожидания ответа ИИ' : ((e && e.message) || lastErr);
   } finally {
    clearTimeout(tId);
   }
  }
  throw new Error(lastErr);
 }

 function formatAiHtml(raw){
  let s = esc(raw || '');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/^[-*]\s+/gm, '• ');
  s = s.replace(/\n/g, '<br>');
  return s;
 }

 function renderAiMessages(){
  const box = g('admAiList');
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
  const tm = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const isProj = needsProjectContext(q, forceProject);
  S.AI_HISTORY.push({ role: 'user', text: q, time: tm, proj: isProj });
  _busy = true;
  const snd = g('admAiSnd'), inp = g('admAiInp');
  if (snd) snd.disabled = true;
  if (inp) { inp.blur(); inp.disabled = true; }
  renderAiMessages();

  try {
   let snap = null;
   if (isProj) {
    await ensureAiProjectData(false);
    snap = buildAdminSnapshot();
   }
   const ans = await callGeminiAdmin(S.AI_HISTORY.filter(x => !x.err), snap);
   const atm = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
   S.AI_HISTORY.push({ role: 'model', text: ans, time: atm, proj: isProj });
   saveAiHistory();
  } catch (e) {
   S.AI_HISTORY.push({ role: 'model', err: true, text: (e && e.message) || 'Не удалось получить ответ ИИ' });
  } finally {
   _busy = false;
   if (snd) snd.disabled = false;
   if (inp) inp.disabled = false;
   renderAiMessages();
  }
 }

 async function verifyAiAnswer(idx){
  if (_busy || isSubAdm()) return;
  loadAiHistory();
  let userMsg = null;
  for (let i = idx - 1; i >= 0; i--) {
   if (S.AI_HISTORY[i] && S.AI_HISTORY[i].role === 'user') { userMsg = S.AI_HISTORY[i]; break; }
  }
  if (!userMsg) return;
  _busy = true;
  const snd = g('admAiSnd'), inp = g('admAiInp');
  if (snd) snd.disabled = true;
  if (inp) { inp.blur(); inp.disabled = true; }
  renderAiMessages();

  try {
   await ensureAiProjectData(true);
   const snap = buildAdminSnapshot();
   const subHist = S.AI_HISTORY.slice(0, idx).filter(x => !x.err);
   const ans = await callGeminiAdmin(subHist, snap);
   const atm = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
   S.AI_HISTORY[idx] = { role: 'model', text: ans, time: atm, proj: true, verified: true };
   saveAiHistory();
   toast(trAdm('Данные сверены с базой'));
  } catch (e) {
   toast((e && e.message) || trAdm('Ошибка сверки'), true);
  } finally {
   _busy = false;
   if (snd) snd.disabled = false;
   if (inp) inp.disabled = false;
   renderAiMessages();
  }
 }

 function openAdmAi(){
  if (isSubAdm()) return;
  const old = g('admAiOv');
  if (old) {
   if (typeof old._close === 'function') old._close();
   else old.remove();
  }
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
      '<div><b>' + esc(trAdm('ИИ-помощник')) + '</b><small>' + esc(trAdm('Анализ данных EuroBaza')) + '</small></div>' +
     '</div>' +
     '<div class="ach-acts">' +
      '<button type="button" id="admAiClr" class="ach-clr">' + esc(trAdm('Очистить')) + '</button>' +
      '<button type="button" id="admAiX" class="ach-x">✕</button>' +
     '</div>' +
    '</div>' +
    '<div id="admAiList" class="ach-list"></div>' +
    '<div class="ai-chips">' + chipsHtml + '</div>' +
    '<div class="ach-bar">' +
     '<input id="admAiInp" maxlength="500" placeholder="' + esc(trAdm('Спросите про заказы, водителей...')) + '">' +
     '<button type="button" id="admAiSnd" aria-label="' + esc(trAdm('Отправить')) + '">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>' +
     '</button>' +
    '</div>' +
   '</div>';

  document.body.appendChild(ov);
  let closed = false;
  const close = () => {
   if (closed) return;
   closed = true;
   ov.classList.remove('show');
   document.removeEventListener('keydown', onK);
   setTimeout(() => ov.remove(), 180);
  };
  ov._close = close;
  const onK = e => {
   if (e.key === 'Escape' && (!g('cOv') || g('cOv').hidden)) {
    e.preventDefault();
    close();
   }
  };

  g('admAiX').onclick = close;
  ov.onclick = e => { if (e.target === ov) close(); };
  g('admAiClr').onclick = async () => {
   const hist = loadAiHistory();
   if (!hist.length) return;
   if (await ask(trAdm('Очистить историю диалога с ИИ?'), { title: trAdm('Очистка чата'), okText: trAdm('Очистить'), danger: true })) {
    S.AI_HISTORY = [];
    try { localStorage.removeItem(AI_LS_KEY); } catch (e) {}
    renderAiMessages();
   }
  };

  g('admAiList').onclick = e => {
   const vf = e.target.closest('[data-aiverify]');
   if (vf) { verifyAiAnswer(+vf.dataset.aiverify); return; }
   const cp = e.target.closest('[data-aicp]');
   if (!cp) return;
   const item = S.AI_HISTORY && S.AI_HISTORY[+cp.dataset.aicp];
   if (item && item.text && navigator.clipboard) {
    navigator.clipboard.writeText(item.text).then(() => toast(trAdm('Скопировано'))).catch(() => {});
   }
  };

  ov.querySelector('.ai-chips').onclick = e => {
   const b = e.target.closest('[data-aiq]');
   if (!b) return;
   const q = QUICK_PROMPTS[+b.dataset.aiq];
   if (q) sendAiPrompt(q.prompt, true);
  };

  const inp = g('admAiInp'), snd = g('admAiSnd');
  const send = () => {
   const txt = inp.value.trim();
   if (!txt || _busy) return;
   inp.value = '';
   sendAiPrompt(txt, false);
  };
  snd.onclick = send;
  inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); send(); } };

  document.addEventListener('keydown', onK);
  requestAnimationFrame(() => {
   ov.classList.add('show');
   renderAiMessages();
  });
 }

 const btn = g('admAiBtn');
 if (btn) btn.onclick = openAdmAi;

 Object.assign(Adm, { openAdmAi, buildAdminSnapshot });
})();
