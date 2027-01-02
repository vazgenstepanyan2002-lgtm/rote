// EuroBaza Admin · OCR: словарь накладных, заявки водителей и модалка правил
(function(Adm){
 'use strict';
 if (!Adm || !Adm.auth) return;
  const {
    S, g, esc, CUR, TTL, admLoc, trAdm, fm, money, MN, EB_CAT, RU, nm, CAT_ICO_MAP,
    monthName, verFmt, ago, devName, devInfo, auth, db,
    DEFAULT_CREWS, CREW_OFF, WD_SHORT,
    isValidCrewCode, syncCrewsFromLabels, getCrewsConfigList, saveCrewsConfig,
    getCrewDefOff, getCrewOff, getCrewOffLbl, getCarsList,
    SUB_LOG_SEEN_KEY, subLogSeen, subLogUnread, updSubLogBdg, markSubLogSeen, logSubAct,
    OCR_CAT_NAMES, SUB_EMAIL, isSubAdm, admRawName, admTag,
    admVib, toast, showErr, denied,
    parseDev, accByUid, profName, dispName, dispHtml, devs, aggMonths,
    downloadCsv, exportCrewMonthCsv, exportCarDetailCsv, copyReport, detail,
    openDialog, ask, askInput
  } = Adm;
 const _ocrPrunedPend=new Set();
 function clearOcrPruneCache(){_ocrPrunedPend.clear()}
 function isStaleOcrPending(k,p){
  if(!p||!p.code||!OCR_CAT_NAMES[p.code])return true;
  if(p.from&&p.from===p.code)return true;
  if(S.OCR_MAP[k]&&S.OCR_MAP[k]===p.code)return true;
  return false;
 }
 function getOcrPending(){
  const list=[];
  Object.keys(S.USERS).forEach(uid=>{
   const op=S.USERS[uid]&&S.USERS[uid].ocrPending;
   if(op&&typeof op==='object'){
    Object.keys(op).forEach(k=>{
     const p=op[k];
     if(!p||!p.code||isStaleOcrPending(k,p))return;
     list.push({uid,k,p});
    });
   }
  });
  return list;
 }
 function pruneStaleOcrPending(){
  if(!auth||!auth.currentUser||isSubAdm())return;
  Object.keys(S.USERS).forEach(uid=>{
   const op=S.USERS[uid]&&S.USERS[uid].ocrPending;
   if(!op||typeof op!=='object')return;
   const patch={},added=[];
   Object.keys(op).forEach(k=>{
    const p=op[k];
    if(!p||!isStaleOcrPending(k,p))return;
    const pk=uid+'/'+k;
    if(_ocrPrunedPend.has(pk))return;
    _ocrPrunedPend.add(pk);
    patch[k]=null;
    added.push(pk);
   });
   if(added.length){
    db.ref('users/'+uid+'/ocrPending').update(patch).catch(()=>{}).finally(()=>{added.forEach(pk=>_ocrPrunedPend.delete(pk))});
   }
  });
 }
 function updOcrTabBdg(){
  const b=g('ocrTabBdg');if(!b)return;
  const n=getOcrPending().length;
  b.textContent=n>99?'99+':String(n);
  b.hidden=n===0;
 }
 const ocrNorm=s=>String(s||'').toLowerCase().replace(/և|եւ/g,'եվ').replace(/ё/g,'е').replace(/[–—−]/g,'-').replace(/[,]/g,'.').replace(/[_\/]+/g,' ').replace(/\s+/g,' ').trim();
 const OCR_HY_KW=EB_CAT.OCR_HY_KW||{};
 function drawOcr(){
  pruneStaleOcrPending();
  const pendList=getOcrPending();
  const allKeys=Object.keys(S.OCR_MAP).filter(k=>S.OCR_MAP[k]&&OCR_CAT_NAMES[S.OCR_MAP[k]]).sort();
  const icRef='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>';
  const icAdd='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
  const icPin='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>';
  const dlvBtn='<button type="button" class="tot-xl-btn bl" data-act="ocr-dlvidx" aria-label="База адресов и телефонов" title="База адресов и телефонов">'+icPin+'<span>Адреса</span></button>';
  const recalcBtn=!isSubAdm()?'<button type="button" class="tot-xl-btn" data-act="ocr-recalc" aria-label="Пересчитать" title="Пересчитать">'+icRef+'<span>Пересчёт</span></button>':'';
  const addBtn='<button type="button" class="tot-xl-btn em" data-act="ocr-add">'+icAdd+'<span>Добавить</span></button>';
  let h='<div class="tot-hero ocr-hero"><div class="tot-hero-l"><div class="tot-hero-lbl">Словарь накладных</div><div class="tot-hero-val">'+allKeys.length+' <span>правил</span></div></div><div class="ocr-hd-acts">'+dlvBtn+recalcBtn+addBtn+'</div></div>';
  if(pendList.length){
   h+='<div class="sec" style="color:#fde047">🧾 Ожидают подтверждения ('+pendList.length+')</div>';
   h+=pendList.map(({uid,k,p})=>{
    const prevCd=(p.from&&p.from!==p.code)?p.from:((S.OCR_MAP[k]&&S.OCR_MAP[k]!==p.code)?S.OCR_MAP[k]:'');
    const byHtml=p.by?'<span data-no-i18n="1">'+esc(p.by)+'</span>':'<span>Водитель</span>';
    const diffHtml=prevCd
     ?'<div class="rs" style="margin-top:4px;line-height:1.45"><span>Было:</span> <span style="color:#fca5a5">'+esc(OCR_CAT_NAMES[prevCd]||prevCd)+'</span><br><span>Стало:</span> <b style="color:#6ee7b7">'+esc(OCR_CAT_NAMES[p.code]||p.code)+'</b> · <span>от</span> '+byHtml+'</div>'
     :'<div class="rs" style="margin-top:4px;line-height:1.45"><span style="display:inline-block;padding:1px 7px;border-radius:6px;background:rgba(56,189,248,.16);border:1px solid rgba(56,189,248,.38);color:#7dd3fc;font-size:11px;font-weight:700;margin-right:5px">🆕 Новый товар</span><span>Добавить в:</span> <b style="color:#6ee7b7">'+esc(OCR_CAT_NAMES[p.code]||p.code)+'</b> · <span>от</span> '+byHtml+'</div>';
    return '<div class="ocr-pend-card">'
     +'<div class="rm"><div class="rt" style="font-size:13.5px"><span data-no-i18n="1">'+esc(p.raw||k)+'</span></div>'+diffHtml+'</div>'
     +'<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px">'
     +'<button type="button" data-act="ocr-ok" data-uid="'+esc(uid)+'" data-k="'+esc(k)+'" data-code="'+esc(p.code)+'" style="height:36px;border-radius:10px;background:rgba(16,185,129,.22);border:1px solid rgba(52,211,153,.45);color:#6ee7b7;font-size:13px;font-weight:700">✓ Одобрить для всех</button>'
     +'<button type="button" data-act="ocr-no" data-uid="'+esc(uid)+'" data-k="'+esc(k)+'" style="height:36px;border-radius:10px;background:rgba(239,68,68,.16);border:1px solid rgba(239,68,68,.38);color:#fca5a5;font-size:13px;font-weight:700">✕ Отклонить</button>'
     +'</div></div>';
   }).join('');
  }
  h+=(allKeys.length?'<input id="ocrSrchInp" class="sum-srch ocr-srch" type="search" value="'+esc(S.OCR_Q)+'" placeholder="Поиск..." style="margin-bottom:10px!important">':'')+'<div id="ocrRulesList"></div>';
  const curInp=g('ocrSrchInp'),wasFocused=curInp&&document.activeElement===curInp;
  const renderList=()=>{
   const box=g('ocrRulesList');if(!box)return;
   const tokens=ocrNorm(S.OCR_Q).split(' ').filter(Boolean);
   const keys=tokens.length?allKeys.filter(k=>{
    const cd=S.OCR_MAP[k],grp=(cd||'').split('_')[0];
    const hay=ocrNorm(k+' '+k.replace(/_/g,'.')+' '+(OCR_CAT_NAMES[cd]||'')+' '+(OCR_HY_KW[grp]||''));
    return tokens.every(t=>hay.includes(t));
   }):allKeys;
   if(!keys.length){box.innerHTML='<div class="empty-box">'+(allKeys.length?'Ничего не найдено по запросу.':'Словарь пуст. Правила появятся после сканирования накладных или добавления вручную.')+'</div>';return;}
   const icEd='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
   box.innerHTML='<div class="ocr-list">'+keys.map(k=>{
    const cd=S.OCR_MAP[k],pk=String(cd||'').split('_')[0]||'other';
    return '<div class="ocr-card" data-pk="'+esc(pk)+'" data-act="ocr-edit" data-k="'+esc(k)+'">'
     +'<div class="rm"><div class="ocr-rule-t" data-no-i18n="1">'+esc(k.replace(/_/g,' '))+'</div>'
     +'<div class="ocr-chip">'+esc(OCR_CAT_NAMES[cd]||cd)+'</div></div>'
     +'<div class="ocr-acts">'
     +'<button type="button" class="ocr-act-btn ed" data-act="ocr-edit" data-k="'+esc(k)+'" aria-label="Изменить">'+icEd+'</button>'
     +'<button type="button" class="ocr-act-btn dl" data-act="ocr-del" data-k="'+esc(k)+'" aria-label="Удалить">✕</button>'
     +'</div></div>';
   }).join('')+'</div>';
  };
  if(wasFocused&&g('ocrRulesList')){renderList();return;}
  g('view').innerHTML=h;
  renderList();
  const inp=g('ocrSrchInp');
  if(inp)inp.oninput=e=>{S.OCR_Q=e.target.value;renderList()};
 }
 // ===== Табель пропусков (по экипажам + ручные сотрудники без приложения) =====
function openOcrRuleModal(ruleKey, curCode, isNew = false){
  const CAT_ICO = CAT_ICO_MAP;
  const allItems = Object.keys(OCR_CAT_NAMES).map(cd => {
   const parts = OCR_CAT_NAMES[cd].split(' · ');
   return { cd, cat: parts[0] || 'Другое', name: parts[1] || OCR_CAT_NAMES[cd] };
  });
  const catsList = Array.from(new Set(allItems.map(x => x.cat)));
  const curObj = allItems.find(x => x.cd === curCode);
  let selCat = curObj ? curObj.cat : 'all', q = '', selectedCd = curCode || '';

  const old = g('admOcrRuleOv');
  if (old) {
   if (typeof old._closeNow === 'function') old._closeNow();
   else old.remove();
  }
  const ov = document.createElement('div');
  ov.id = 'admOcrRuleOv';
  ov.className = 'ov';
  ov.style.zIndex = '99999';

  ov.innerHTML = '<div class="dlg aop-box" style="max-width:440px;height:min(88dvh,620px)">'
   + '<div class="aop-hd"><div><b>' + (isNew ? '➕ Новое правило OCR' : '✏️ Настройка правила') + '</b>' + (isNew ? '<small>Сопоставление товара из накладной с каталогом</small>' : '<small data-no-i18n="1">' + esc(ruleKey) + '</small>') + '</div><button type="button" class="sel-x">✕</button></div>'
   + (isNew ? '<div style="padding:10px 14px 6px;flex-shrink:0"><label style="display:block;font-size:11.5px;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:.5px;margin-bottom:5px">Текст из накладной (как написано в чеке):</label><input id="aopRuleKeyInp" type="text" value="' + esc(ruleKey || '') + '" placeholder="Например: Ննջասենյակ կ. Մոնա Լիզա" style="width:100%;height:38px;padding:0 12px;border-radius:10px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);color:#f8fafc;font-size:13px;outline:none;box-sizing:border-box"></div>' : '')
   + '<div style="padding:4px 14px 0;flex-shrink:0"><label style="display:block;font-size:11.5px;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:.5px;margin-bottom:5px">Выберите категорию и модель для начисления бонуса:</label></div>'
   + '<div class="aop-srch"><input id="aopInp" type="search" placeholder="🔍 Быстрый поиск мебели..."></div>'
   + '<div class="aop-chips" id="aopChips"><button type="button" data-c="all" class="' + (selCat === 'all' ? 'on' : '') + '">Все</button>'
   + catsList.map(c => '<button type="button" data-c="' + esc(c) + '" class="' + (selCat === c ? 'on' : '') + '">' + (CAT_ICO[c] || '📦') + ' ' + esc(c) + '</button>').join('')
   + '</div><div class="aop-list" id="aopList"></div>'
   + '<div style="padding:10px 14px;background:rgba(0,0,0,.2);border-top:1px solid rgba(255,255,255,.08);display:flex;gap:8px;flex-shrink:0">'
   + '<button type="button" id="aopCancelBtn" style="flex:1;height:40px;border-radius:11px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);color:#94a3b8;font-size:13px;font-weight:700;cursor:pointer">Отмена</button>'
   + '<button type="button" id="aopSaveBtn" style="flex:1.4;height:40px;border-radius:11px;background:linear-gradient(135deg,#10b981,#059669);border:none;color:#fff;font-size:13px;font-weight:700;cursor:pointer;box-shadow:0 4px 14px rgba(16,185,129,.35)">✓ Сохранить правило</button>'
   + '</div></div>';
  document.body.appendChild(ov);

  let closeT = null, closed = false;
  const closeNow = () => {
   if (closeT) { clearTimeout(closeT); closeT = null; }
   closed = true;
   ov.remove();
  };
  const close = () => {
   if (closed) return;
   closed = true;
   ov.classList.remove('show');
   closeT = setTimeout(() => { closeT = null; ov.remove(); }, 180);
  };
  ov._close = close;
  ov._closeNow = closeNow;
  ov.querySelector('.sel-x').onclick = close;
  ov.querySelector('#aopCancelBtn').onclick = close;
  ov.onclick = e => { if (e.target === ov) close(); };

  const listBox = ov.querySelector('#aopList');
  const chipsBox = ov.querySelector('#aopChips');
  const srchInp = ov.querySelector('#aopInp');
  const saveBtn = ov.querySelector('#aopSaveBtn');
  const ruleKeyInp = ov.querySelector('#aopRuleKeyInp');

  const drawItems = () => {
   if (!listBox) return;
   const qTokens = ocrNorm(q).split(' ').filter(Boolean);
   const list = allItems.filter(it => {
    if (selCat !== 'all' && it.cat !== selCat) return false;
    if (!qTokens.length) return true;
    const grp = (it.cd || '').split('_')[0];
    const hay = ocrNorm(it.name + ' ' + it.cat + ' ' + (OCR_HY_KW[grp] || ''));
    return qTokens.every(t => hay.includes(t));
   });
   if (!list.length) { listBox.innerHTML = '<div class="mut" style="text-align:center;padding:20px">Ничего не найдено</div>'; return; }
   listBox.innerHTML = list.map(it => {
    const on = it.cd === selectedCd;
    return '<button type="button" class="aop-it' + (on ? ' on' : '') + '" data-cd="' + it.cd + '"><span>' + (CAT_ICO[it.cat] || '📦') + '</span><span class="aop-tx"><b>' + esc(it.name) + '</b><small>' + esc(it.cat) + '</small></span><span class="sel-chk">' + (on ? '✓' : '') + '</span></button>';
   }).join('');
  };

  if (chipsBox) chipsBox.onclick = e => {
   const b = e.target.closest('button[data-c]'); if (!b) return;
   selCat = b.dataset.c;
   chipsBox.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
   drawItems();
  };
  if (srchInp) srchInp.oninput = e => { q = e.target.value.trim().toLowerCase(); drawItems(); };
  if (listBox) listBox.onclick = e => {
   const it = e.target.closest('button[data-cd]'); if (!it) return;
   selectedCd = it.dataset.cd;
   drawItems();
  };

  if (saveBtn) saveBtn.onclick = async () => {
   const finalKey = isNew ? (ruleKeyInp ? ruleKeyInp.value : '') : ruleKey;
   const fixedKey = (isNew && typeof window.ocrFixName === 'function') ? window.ocrFixName(finalKey) : finalKey;
   const cleanKey = isNew ? Adm.admFbKey(fixedKey) : String(ruleKey || '');
   if (!cleanKey) { toast('Введите название товара из накладной', true); return; }
   if (!selectedCd) { toast('Выберите категорию мебели из списка', true); return; }
   const sessTok = S._sessTok;
   close();
   try {
    await db.ref('config/ocrMap/' + cleanKey).set(selectedCd);
    if (sessTok !== S._sessTok) return;
    logSubAct('ocr', isNew ? 'ocr_add' : 'ocr_edit', isNew ? 'Добавлено правило OCR' : 'Изменено правило OCR', cleanKey + ' → ' + (OCR_CAT_NAMES[selectedCd] || selectedCd), { target: cleanKey });
    toast('Правило успешно сохранено');
    updOcrTabBdg();
    if (S.TAB === 'ocr' && typeof drawOcr === 'function') drawOcr();
    if (!isSubAdm()) {
     if (typeof Adm.ensureCarsDocsLoaded === 'function') await Adm.ensureCarsDocsLoaded();
     if (sessTok !== S._sessTok) return;
     const plan = Adm.findAffectedDocsByRule(cleanKey, selectedCd);
     if (plan.length) Adm.openRecalcModal(plan, 'Найдены накладные с этим товаром');
    }
   } catch (err) {
    toast('Ошибка сохранения: ' + err.message, true);
   }
  };

  drawItems();
  requestAnimationFrame(() => {
   ov.classList.add('show');
   const onChip = chipsBox && chipsBox.querySelector('button.on');
   if (onChip && onChip.scrollIntoView) onChip.scrollIntoView({ behavior: 'auto', inline: 'center', block: 'nearest' });
   const onIt = listBox && listBox.querySelector('.aop-it.on');
   if (onIt && onIt.scrollIntoView) onIt.scrollIntoView({ behavior: 'auto', block: 'center' });
  });
 }
 

 function openDeliveryIdxModal(){
  const old=g('admDlvIdxOv');if(old)old.remove();
  const canDel=!isSubAdm();
  let q='',carFilter='',data={phones:{},addrs:{}},loaded=false,curGroups=[];
  const fmtPh=k=>/^\d{8}$/.test(k)?('0'+k.slice(0,2)+' '+k.slice(2,4)+' '+k.slice(4,6)+' '+k.slice(6,8)):k;
  const buildGroups=()=>{
   const map=new Map();
   const touch=(rec)=>{
    const r=rec||{};
    const gk=(r.car||'')+'|'+(r.doc||'')+'|'+Math.floor((+r.t||0)/15000);
    if(!map.has(gk))map.set(gk,{addrKey:'',addrText:'',phoneKeys:[],car:r.car||'',by:r.by||'',doc:r.doc||'',t:+r.t||0});
    const grp=map.get(gk);
    if((+r.t||0)>grp.t)grp.t=+r.t||0;
    if(!grp.car&&r.car)grp.car=r.car;
    if(!grp.by&&r.by)grp.by=r.by;
    if(!grp.doc&&r.doc)grp.doc=r.doc;
    return grp;
   };
   const addrs=data.addrs||{},phones=data.phones||{};
   Object.keys(addrs).forEach(k=>{const grp=touch(addrs[k]);grp.addrKey=k;grp.addrText=k.replace(/_/g,'/')});
   Object.keys(phones).forEach(pk=>{const grp=touch(phones[pk]);if(!grp.phoneKeys.includes(pk))grp.phoneKeys.push(pk)});
   return Array.from(map.values()).sort((a,b)=>(+b.t||0)-(+a.t||0));
  };
  const ov=document.createElement('div');ov.id='admDlvIdxOv';ov.className='ov';
  ov.innerHTML='<div class="dlg didx-box">'
   +'<div class="sel-hd"><div><b>📍 База адресов и телефонов</b><small id="didxSub" style="display:block;font-size:11.5px;color:#94a3b8;margin-top:2px">Загрузка...</small></div><button type="button" class="sel-x" aria-label="Закрыть">✕</button></div>'
   +'<div class="didx-bar">'
   +'<input id="didxSrch" class="sum-srch ocr-srch" type="search" placeholder="Поиск по номеру, адресу, экипажу...">'
   +'<div class="didx-cars" id="didxCars" hidden></div>'
   +'</div>'
   +'<div class="didx-list" id="didxList"><div class="empty-box">Загрузка...</div></div>'
   +(canDel?'<div class="didx-ft" id="didxFt" hidden><button type="button" class="didx-clr" id="didxClr">Очистить базу</button></div>':'')
   +'</div>';
  document.body.appendChild(ov);
  const close=()=>{ov.classList.remove('show');setTimeout(()=>ov.remove(),180)};
  ov.querySelector('.sel-x').onclick=close;
  ov.onclick=e=>{if(e.target===ov)close()};
  const draw=()=>{
   const groups=buildGroups();
   curGroups=groups;
   const carsBox=ov.querySelector('#didxCars');
   if(carsBox){
    const uniqCars=Array.from(new Set(groups.map(x=>String(x.car||'').trim()).filter(Boolean))).sort();
    if(loaded&&uniqCars.length>1){
     carsBox.hidden=false;
     carsBox.innerHTML=[''].concat(uniqCars).map(cd=>'<button type="button" class="didx-car'+(carFilter===cd?' on':'')+'" data-didx-car="'+esc(cd)+'" data-no-i18n="1">'+esc(cd||'Все')+'</button>').join('');
    }else{
     carsBox.hidden=true;
     if(uniqCars.length<=1)carFilter='';
    }
   }
   const sub=ov.querySelector('#didxSub');
   if(sub)sub.textContent=loaded?('Доставок: '+groups.length):'Загрузка...';
   const ft=ov.querySelector('#didxFt');
   if(ft)ft.hidden=!loaded||!groups.length;
   const listBox=ov.querySelector('#didxList');
   if(!listBox||!loaded)return;
   const ql=q.trim().toLowerCase();
   const visible=groups.map((grp,i)=>({grp,i})).filter(({grp})=>{
    if(carFilter&&String(grp.car||'')!==carFilter)return false;
    if(!ql)return true;
    const phText=grp.phoneKeys.map(pk=>pk+' '+fmtPh(pk)).join(' ');
    const hay=(grp.addrText+' '+phText+' '+grp.car+' '+grp.by+' '+grp.doc).toLowerCase();
    return hay.includes(ql);
   });
   if(!visible.length){
    listBox.innerHTML='<div class="empty-box">'+(ql?'Ничего не найдено':'Записей пока нет')+'</div>';
    return;
   }
   listBox.innerHTML=visible.map(({grp,i})=>{
    const dt=grp.t?new Date(+grp.t).toLocaleDateString('ru-RU',{day:'numeric',month:'short'}):'';
    const meta=[];
    if(grp.car)meta.push('Экипаж '+String(grp.car));
    if(grp.by)meta.push(String(grp.by));
    if(dt)meta.push(dt);
    if(grp.doc&&grp.doc!=='—')meta.push('№ '+String(grp.doc));
    const addrHtml=grp.addrText?'<div class="didx-t" data-no-i18n="1">📍 '+esc(grp.addrText)+'</div>':'';
    const phsHtml=grp.phoneKeys.length?'<div class="didx-phs">'+grp.phoneKeys.map(pk=>'<span class="didx-ph" data-no-i18n="1">📞 '+esc(fmtPh(pk))+'</span>').join('')+'</div>':'';
    const delBtn=canDel?'<button type="button" class="ocr-act-btn dl" data-didx-gid="'+i+'" aria-label="Удалить">✕</button>':'';
    return '<div class="didx-it"><div class="didx-m">'+addrHtml+phsHtml+'<div class="didx-s" data-no-i18n="1">'+esc(meta.join(' · '))+'</div></div>'+delBtn+'</div>';
   }).join('');
  };
  const srch=ov.querySelector('#didxSrch');
  if(srch)srch.oninput=e=>{q=e.target.value||'';draw()};
  const carsEl=ov.querySelector('#didxCars');
  if(carsEl)carsEl.onclick=e=>{
   const b=e.target.closest('[data-didx-car]');if(!b)return;
   carFilter=b.dataset.didxCar||'';draw();
  };
  ov.querySelector('#didxList').onclick=async e=>{
   const b=e.target.closest('[data-didx-gid]');if(!b||!canDel)return;
   const grp=curGroups[+b.dataset.didxGid];if(!grp)return;
   if(!await ask('Удалить эту доставку из базы адресов и телефонов?',{title:'Удаление',okText:'Удалить',danger:true}))return;
   try{
    const patch={};
    if(grp.addrKey)patch['addrs/'+grp.addrKey]=null;
    grp.phoneKeys.forEach(pk=>{patch['phones/'+pk]=null});
    await db.ref('deliveryIdx').update(patch);
    if(grp.addrKey&&data.addrs)delete data.addrs[grp.addrKey];
    if(data.phones)grp.phoneKeys.forEach(pk=>{delete data.phones[pk]});
    draw();toast('Запись удалена');
   }catch(err){toast('Ошибка удаления',true)}
  };
  const clrBtn=ov.querySelector('#didxClr');
  if(clrBtn)clrBtn.onclick=async()=>{
   if(!canDel)return;
   if(!await ask('Очистить всю базу адресов и телефонов?',{title:'Очистка базы',okText:'Очистить',danger:true}))return;
   try{
    await db.ref('deliveryIdx').remove();
    data={phones:{},addrs:{}};draw();toast('База очищена');
   }catch(err){toast('Ошибка удаления',true)}
  };
  requestAnimationFrame(()=>ov.classList.add('show'));
  db.ref('deliveryIdx').once('value').then(snap=>{
   const v=(snap&&typeof snap.val==='function'?snap.val():null)||{};
   data={phones:(v.phones&&typeof v.phones==='object')?v.phones:{},addrs:(v.addrs&&typeof v.addrs==='object')?v.addrs:{}};
   loaded=true;draw();
  }).catch(()=>{
   loaded=true;
   const lb=ov.querySelector('#didxList');
   if(lb)lb.innerHTML='<div class="empty-box">Ошибка загрузки</div>';
  });
 }

 Object.assign(Adm, { isStaleOcrPending, getOcrPending, clearOcrPruneCache, pruneStaleOcrPending, updOcrTabBdg, drawOcr, openOcrRuleModal, openDeliveryIdxModal, ocrNorm, OCR_HY_KW });
})(window.Adm);
