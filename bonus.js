(function(){
 const g=id=>document.getElementById(id);
 const CUR='֏';
 const esc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
 const num=v=>{const n=parseFloat(String(v).replace(',','.').replace(/\s/g,''));return isFinite(n)&&n>0?n:0};
 const r3=n=>Math.round(n*1000)/1000;
 const fm=n=>(Math.round(n*100)/100).toLocaleString('ru-RU',{maximumFractionDigits:2});
 const tst=(t,k)=>{window.toast&&toast(t,k)};
 let _ocrLoadP=null;
 function loadOcr(){
  if(window.openBonusScanner)return Promise.resolve();
  if(_ocrLoadP)return _ocrLoadP;
  _ocrLoadP=new Promise((res,rej)=>{
   const b=document.querySelector('script[src*="bonus.js"]');
   const q=b&&b.src.includes('?v=')?b.src.slice(b.src.indexOf('?v=')):'';
   const s=document.createElement('script');
   s.src='ocr.js'+q;
   s.onload=()=>res();
   s.onerror=()=>{_ocrLoadP=null;tst('Не удалось загрузить сканер','err');rej(new Error('ocr_load'))};
   document.head.appendChild(s);
  });
  return _ocrLoadP;
 }
 function lock(on){document.documentElement.classList.toggle('lock',on);document.body.classList.toggle('lock',on)}

 // Фиксированный список: берётся из единого справочника catalog.js (window.EB_CATALOG)
 const CAT = window.EB_CATALOG || {};
 const PRE = CAT.PRE || [];
 const FURNITURE_NAMES_I18N = CAT.FURNITURE_NAMES_I18N || {};
 const furnitureName = CAT.furnitureName || (v => v);
 const nmRu = CAT.nm || (v => v);
 const ICO = CAT.ICO || {};
 let B=[];
 try{const v=window.StorageService?window.StorageService.getJSON('BON',[]):JSON.parse(localStorage.getItem('BON')||'[]');if(Array.isArray(v))B=v.filter(c=>c&&Array.isArray(c.subs))}catch(e){}
 const fbReady=()=>!!(window.firebase&&firebase.apps&&firebase.apps.length&&window._fbAuthDone);
 let _qtyBuf={},_qtyCar='',_qtyTimer=null,_qtyWaitAuth=false,_bonOpBusy=false;
 function flushQty(targetCar){
  clearTimeout(_qtyTimer);_qtyTimer=null;
  const car=targetCar||_qtyCar||CAR_CODE;
  const keys=Object.keys(_qtyBuf);
  if(!keys.length||!car||(_qtyCar&&_qtyCar!==car)){_qtyBuf={};_qtyCar='';return}
  if(!fbReady()){
   const waitCar=car;
   if(!_qtyWaitAuth&&window._fbAuthReady){_qtyWaitAuth=true;window._fbAuthReady.then(()=>{_qtyWaitAuth=false;if(_qtyCar===waitCar&&Object.keys(_qtyBuf).length)flushQty(waitCar)})}
   return;
  }
  const snap={},updObj={t:Date.now()};
  keys.forEach(k=>{snap[k]=_qtyBuf[k];updObj['qty/'+k]=_qtyBuf[k]});
  _qtyBuf={};_qtyCar='';
  firebase.database().ref('cars/'+car).update(updObj).catch(()=>{
   if(CAR_CODE===car){
    _qtyCar=car;
    keys.forEach(k=>{if(!Object.prototype.hasOwnProperty.call(_qtyBuf,k))_qtyBuf[k]=snap[k]});
   }
  });
 }
 const save=(pk,sk,k,val)=>{
  if (!CAR_CODE) return;
  if (pk && sk) {
   if (_qtyCar && _qtyCar !== CAR_CODE) _qtyBuf = {};
   _qtyCar = CAR_CODE;
   const key = pk + "_" + sk + (k === "2" ? "_2" : "");
   _qtyBuf[key] = val > 0 ? val : null;
   clearTimeout(_qtyTimer);
   _qtyTimer = setTimeout(() => flushQty(_qtyCar), 400);
  }
 };
 let CAR_CODE = "";
 try { CAR_CODE = window.StorageService ? window.StorageService.get("USER_CAR", "") : (localStorage.getItem("USER_CAR") || ""); } catch(e){}
 let _carRef = null, _carFn = null, _histRef = null, _histFn = null, _carHist = {};

 function updCarBadge(){
  const sub = document.querySelector("#bnMdl .bn-hd-s");
  if (!sub) return;
  if (CAR_CODE === "ADMIN") {
   sub.textContent = "Расчёт по категориям мебели";
  } else if (CAR_CODE) {
   sub.innerHTML = '<span style="display:inline-flex;align-items:center;gap:4px;padding:1px 8px;border-radius:99px;background:rgba(16,185,129,.18);border:1px solid rgba(52,211,153,.4);color:#6ee7b7;font-weight:700;font-size:11.5px">🚚 Экипаж ' + esc(CAR_CODE) + '</span>';
  } else {
   sub.innerHTML = '<span style="color:#fbbf24;font-weight:600;cursor:pointer" id="bnNoCrewHdr">⚠️ Экипаж не назначен администратором</span>';
   const hBtn = g('bnNoCrewHdr'); if (hBtn) hBtn.onclick = () => showNoCrewAlert();
  }
 }

 function bindCarPool(code){
  code = String(code || "").trim().toUpperCase();
  if (code === CAR_CODE && _carRef) { updCarBadge(); return; }
  const prevCar = CAR_CODE;
  if (prevCar) {
   flushQty(prevCar);
   flushManualLog(prevCar);
  }
  if (_qtyCar && _qtyCar !== code) { clearTimeout(_qtyTimer); _qtyTimer = null; _qtyBuf = {}; _qtyCar = ''; }
  if (_manCar && _manCar !== code) { clearTimeout(_manTimer); _manTimer = null; _manBuf = {}; _manCar = ''; }
  if (_carRef && _carFn) { try { _carRef.off("value", _carFn); } catch(e){} }
  if (_histRef && _histFn) { try { _histRef.off("value", _histFn); } catch(e){} }
  _carRef = null; _carFn = null; _histRef = null; _histFn = null; _carHist = {};
  CAR_CODE = code;
  try { if (code) localStorage.setItem("USER_CAR", code); else localStorage.removeItem("USER_CAR"); } catch(e){}
  updCarBadge();
  if (!code || !window.firebase || !firebase.apps || !firebase.apps.length || !window._fbAuthDone) {
   B.forEach(c => c.subs.forEach(s => { s.qty = 0; s.qty2 = 0; }));
   if (g("bnMdl") && g("bnMdl").classList.contains("open")) render();
   if (code && !window._fbAuthDone && window._fbAuthReady) {
    window._fbAuthReady.then(() => { if (CAR_CODE === code && !_carRef) bindCarPool(code); });
   }
   return;
  }
  const db = firebase.database();
  _carRef = db.ref("cars/" + code + "/qty");
  _carFn = _carRef.on("value", snap => {
   const qmap = snap.val() || {};
   B.forEach(c => c.subs.forEach(s => {
    const k1 = c.pk + "_" + s.sk, k2 = k1 + "_2";
    if (_qtyCar !== code || !Object.prototype.hasOwnProperty.call(_qtyBuf, k1)) s.qty = num(qmap[k1]);
    if (_qtyCar !== code || !Object.prototype.hasOwnProperty.call(_qtyBuf, k2)) s.qty2 = s.one ? 0 : num(qmap[k2]);
   }));
   if (g("bnMdl") && g("bnMdl").classList.contains("open")) {
    B.forEach((c, ci) => c.subs.forEach((s, si) => {
     const inp1 = document.querySelector('#bnList .bn-q[data-c="'+ci+'"][data-s="'+si+'"][data-k=""]');
     if (inp1 && document.activeElement !== inp1) inp1.value = s.qty;
     const inp2 = document.querySelector('#bnList .bn-q[data-c="'+ci+'"][data-s="'+si+'"][data-k="2"]');
     if (inp2 && document.activeElement !== inp2) inp2.value = s.qty2;
    }));
    upd();
    checkPrevMonthWarning();
    const sm = g("bnSm");
    if (sm && sm.classList.contains("open")) {
     histView();
     if (isDetOpen() && CUR_VIEW && CUR_VIEW.k === "cur") showMonth("cur");
    }
   }
  });
  _histRef = db.ref("cars/" + code + "/hist");
  _histFn = _histRef.on("value", snap => {
   _carHist = snap.val() || {};
   const sm = g("bnSm");
   if (sm && sm.classList.contains("open")) {
    histView();
    if (isDetOpen() && CUR_VIEW && CUR_VIEW.k && CUR_VIEW.k !== "cur" && _carHist[CUR_VIEW.k]) showMonth(CUR_VIEW.k);
   }
  });
 }
 window._setDriverCar = bindCarPool;


 // Берём только готовый список; состояние свёрнутости храним отдельно в BON_COL (по умолчанию всё свёрнуто)
 function loadColMap(){
  try{return JSON.parse(localStorage.getItem('BON_COL')||'{}')||{}}catch(e){return{}}
 }
 function saveColMap(){
  try{
   const m={};
   B.forEach(c=>{m[c.pk]=!!c.col});
   localStorage.setItem('BON_COL',JSON.stringify(m));
  }catch(e){}
 }
 function sync(){
  const colMap=loadColMap();
  B=PRE.map(p=>{
   const oc=B.find(c=>c.pk===p.pk)||{};
   return {pk:p.pk,name:p.name,col:colMap[p.pk]===undefined?true:!!colMap[p.pk],subs:p.subs.map(s=>{
    const os=(oc.subs||[]).find(x=>x.sk===s.sk)||{};
    return {sk:s.sk,one:s.one?1:0,name:s.name,qty:num(os.qty),price:s.price,qty2:s.one?0:num(os.qty2),price2:s.one?0:s.price2};
   })};
  });
  save();
 }
 sync();
 try{localStorage.removeItem('BON')}catch(e){}
 window._reloadBonState=()=>{
  B=[];
  sync();
  if(CAR_CODE&&fbReady())bindCarPool(CAR_CODE);
  const m=g('bnMdl');
  if(m&&m.classList.contains('open'))render();
 };

 function upd(){
  let t=0,q=0;
  B.forEach((c,ci)=>{
   let cs=0,cq=0;
   c.subs.forEach((s,si)=>{
    const v=num(s.qty)*num(s.price)+num(s.qty2)*num(s.price2);const dq=num(s.qty)+num(s.qty2);cs+=v;q+=dq;cq+=dq;
    const e=g('bs'+ci+'_'+si);if(e)e.textContent=fm(v)+' '+CUR;
   });
   t+=cs;{const e2=g('bq'+ci);if(e2){e2.textContent=cq?('Выбрано: '+fm(cq)+' шт'):(c.subs.length+' поз.');e2.classList.toggle('on',cq>0)}}
   const e=g('bc'+ci);if(e)e.textContent=fm(cs)+' '+CUR;
  });
  g('bnTot').textContent=fm(t)+' '+CUR;
  g('bnQty').textContent=fm(q);
 }

 const row=(a,s,k,lab)=>'<div class="bn-sr">'
  +'<button class="bn-pm bn-m" data-act="dec" data-k="'+k+'" '+a+'>−</button>'
  +'<input class="bn-q" data-k="'+k+'" '+a+' inputmode="decimal" value="'+num(s['qty'+k])+'">'
  +'<button class="bn-pm" data-act="inc" data-k="'+k+'" '+a+'>+</button>'
  +'<span class="bn-x">×</span>'
  +'<span class="bn-pv">'+(lab?'<small class="bn-pl">'+lab+'</small>':'')+fm(num(s['price'+k]))+'</span></div>';

 function render(){
  if(!B.length&&PRE.length)sync();
  const l=g('bnList'),st=l.scrollTop;
  l.innerHTML=B.map((c,ci)=>{
   let h='<div class="bn-c'+(c.col?'':' open')+'" data-pk="'+c.pk+'"><div class="bn-ch" data-act="col" data-c="'+ci+'">'
    +'<span class="bn-ic2">'+(ICO[c.pk]||'📦')+'</span>'
    +'<span class="bn-ct"><span class="bn-cname">'+esc(furnitureName(c.name))+'</span><span class="bn-sub" id="bq'+ci+'"></span></span>'
    +'<span class="bn-cs" id="bc'+ci+'"></span>'
    +'<span class="bn-ar">'+(c.col?'▸':'▾')+'</span></div>';
   if(!c.col){
    h+=c.subs.map((s,si)=>{
     const a='data-c="'+ci+'" data-s="'+si+'"';
     return '<div class="bn-s bn-k"><div class="bn-sh2"><span class="bn-nm">'+esc(furnitureName(s.name))+'</span><span class="bn-ss" id="bs'+ci+'_'+si+'"></span></div>'
      +row(a,s,'',s.one?'':'Город')
      +(s.one?'':row(a,s,'2','Район'))
      +'</div>';
    }).join('');
   }
   return h+'</div>';
  }).join('');
  l.scrollTop=st;
  upd();
 }

 function showNoCrewAlert(){
  let m=g('noCrewMdl');if(m)m.remove();
  const L=curLang();
  const T={
   ru:{pill:'Доступ ограничен',title:'Экипаж не назначен',text:'Чтобы сохранять бонусы и журнал накладных, обратитесь к администратору — он назначит экипаж и откроет доступ к общему котлу.',chat:'Написать админу',ok:'Понятно'},
   hy:{pill:'Մուտքը սահմանափակ է',title:'Անձնակազմը նշանակված չէ',text:'Բոնուսներն ու ապրանքագրերի մատյանը պահպանելու համար դիմեք ադմինիստրատորին՝ անձնակազմ նշանակելու և մուտք տրամադրելու համար։',chat:'Գրել ադմինին',ok:'Պարզ է'},
   en:{pill:'Access restricted',title:'Crew not assigned',text:'To save bonuses and the invoice log, please contact the administrator to assign a crew and grant access to the shared pool.',chat:'Message admin',ok:'Got it'}
  }[L]||{pill:'Доступ ограничен',title:'Экипаж не назначен',text:'Чтобы сохранять бонусы и журнал накладных, обратитесь к администратору — он назначит экипаж и откроет доступ к общему котлу.',chat:'Написать админу',ok:'Понятно'};

  m=document.createElement('div');m.id='noCrewMdl';m.className='cm open';
  m.innerHTML='<div class="cm-b nc-box">'
    +'<button type="button" class="pm-x" id="ncX" aria-label="Закрыть">✕</button>'
    +'<div class="nc-ring"><div class="nc-in"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4M12 17h.01"/><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/></svg></div></div>'
    +'<div class="nc-pill"><i></i><span>'+esc(T.pill)+'</span></div>'
    +'<div class="nc-t">'+esc(T.title)+'</div>'
    +'<div class="nc-s">'+esc(T.text)+'</div>'
    +'<div class="nc-acts">'
    +'<button type="button" class="nc-chat" id="ncChat"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg><span>'+esc(T.chat)+'</span></button>'
    +'<button type="button" class="nc-ok" id="ncOk">'+esc(T.ok)+'</button>'
    +'</div></div>';
  document.body.appendChild(m);
  const close=instant=>{if(!instant&&window.closeSheet)window.closeSheet(m,()=>m.remove());else m.remove()};
  g('ncX').onclick=()=>close();
  g('ncOk').onclick=()=>close();
  m.onclick=ev=>{if(ev.target===m)close()};
  if(window.bindSheetDrag)window.bindSheetDrag(m,m.querySelector('.nc-box'),m.querySelector('.nc-box'),()=>close(true));
  g('ncChat').onclick=()=>{
   close(true);
   if(window.openDmChat)window.openDmChat();
   else if(window.toast)toast(T.text);
  };
 }

 let _manBuf={},_manCar='',_manTimer=null,_manWaitAuth=false;
 function queueManualLog(pk,sk,k,delta,price){
  if(!delta||!CAR_CODE)return;
  if(_manCar&&_manCar!==CAR_CODE)_manBuf={};
  _manCar=CAR_CODE;
  const key=pk+'_'+sk+(k==='2'?'_2':'');
  if(!_manBuf[key])_manBuf[key]={d:0,p:num(price)};
  _manBuf[key].d=r3(_manBuf[key].d+delta);
  if(!_manBuf[key].d)delete _manBuf[key];
  clearTimeout(_manTimer);
  _manTimer=setTimeout(()=>flushManualLog(_manCar),1800);
 }
 function flushManualLog(targetCar){
  clearTimeout(_manTimer);_manTimer=null;
  const car=targetCar||_manCar||CAR_CODE;
  const keys=Object.keys(_manBuf).filter(k=>_manBuf[k]&&_manBuf[k].d!==0);
  if(!keys.length||!car||(_manCar&&_manCar!==car)){_manBuf={};_manCar='';return}
  if(!fbReady()){
   const waitCar=car;
   if(!_manWaitAuth&&window._fbAuthReady){_manWaitAuth=true;window._fbAuthReady.then(()=>{_manWaitAuth=false;if(_manCar===waitCar&&Object.keys(_manBuf).length)flushManualLog(waitCar)})}
   return;
  }
  const snap={},p={};let totQ=0,totS=0;
  keys.forEach(k=>{const item=_manBuf[k];snap[k]={d:item.d,p:item.p};p[k]=item.d;totQ=r3(totQ+item.d);totS+=item.d*item.p});
  _manBuf={};_manCar='';
  let by='Водитель',uid='';
  try{by=localStorage.getItem('USER_NAME')||'Водитель';uid=localStorage.getItem('ADM_UID')||''}catch(e){}
  const rec={type:'manual',doc:'Вручную',t:Date.now(),by:by,uid:uid,qty:totQ,sum:Math.round(totS),p:p};
  firebase.database().ref('cars/'+car+'/docs').push(rec).catch(()=>{
   if(CAR_CODE===car){
    _manCar=car;
    keys.forEach(k=>{
     if(!_manBuf[k])_manBuf[k]={d:0,p:snap[k].p};
     _manBuf[k].d=r3(_manBuf[k].d+snap[k].d);
     if(!_manBuf[k].d)delete _manBuf[k];
    });
   }
  });
 }
 function flushBonusPending(){flushQty();flushManualLog();}
 window._flushBonusPending=flushBonusPending;
 window.addEventListener('pagehide',flushBonusPending);

 function onInput(e){
  const t=e.target,c=B[+t.dataset.c],s=c&&c.subs[+t.dataset.s];
  if(!c||!s||!t.classList.contains('bn-q'))return;
  if(window.checkUserPerm&&!checkUserPerm('bon_edit')){const kk='qty'+(t.dataset.k||'');t.value=num(s[kk]);return}
  if(!CAR_CODE){t.value=0;showNoCrewAlert();return}
  const k=t.dataset.k||'',kk='qty'+k,oldV=num(s[kk]),newV=num(t.value);
  s[kk]=newV;
  save(c.pk,s.sk,k,newV);
  queueManualLog(c.pk,s.sk,k,r3(newV-oldV),s['price'+k]);
  upd();
 }

 async function onClick(e){
  const b=e.target.closest('[data-act]');if(!b)return;
  const a=b.dataset.act,ci=+b.dataset.c,si=+b.dataset.s,c=B[ci],s=c&&c.subs[si];
  if(!c)return;
  if(a==='inc'||a==='dec'){
   if(!s)return;
   if(window.checkUserPerm&&!checkUserPerm('bon_edit'))return;
   if(!CAR_CODE){showNoCrewAlert();return}
   const k=b.dataset.k||'',kk='qty'+k,oldV=num(s[kk]);
   const newV=Math.max(0,r3(oldV+(a==='inc'?1:-1)));
   s[kk]=newV;
   const q=b.parentNode.querySelector('.bn-q');if(q)q.value=newV;
   save(c.pk,s.sk,k,newV);
   queueManualLog(c.pk,s.sk,k,r3(newV-oldV),s['price'+k]);
   upd();
  }else if(a==='col'){
   c.col=!c.col;saveColMap();render();
  }
 }

 async function resetQty(){
  if(window.checkUserPerm&&!checkUserPerm('bon_reset'))return;
  if(!CAR_CODE){showNoCrewAlert();return}
  if(!fbReady()){tst('Нет связи с базой','err');return}
  if(_bonOpBusy)return;
  let rs=0,rq=0;B.forEach(c=>c.subs.forEach(s=>{const q1=num(s.qty),q2=num(s.qty2);rs+=q1*num(s.price)+q2*num(s.price2);rq+=q1+q2}));
  const msg=rq>0?(CAR_CODE==='ADMIN'?'Обнулить '+fm(rq)+' шт на сумму '+fm(rs)+' '+CUR+'?':'Обнулить '+fm(rq)+' шт ('+fm(rs)+' '+CUR+') у экипажа '+CAR_CODE+' и очистить журнал накладных?'):'Количества по нулям. Очистить журнал накладных?';
  if(!await askC(msg,'Обнулить','🔄'))return;
  if(!CAR_CODE||!fbReady()){tst('Нет связи с базой','err');return}
  if(_bonOpBusy)return;
  _bonOpBusy=true;
  const rstBtn=g('bnRst');if(rstBtn)rstBtn.disabled=true;
  clearTimeout(_qtyTimer);_qtyTimer=null;
  clearTimeout(_manTimer);_manTimer=null;
  const targetCar=CAR_CODE;
  try{
   await firebase.database().ref('cars/'+targetCar).update({qty:null,docs:null,t:Date.now()});
   if(CAR_CODE===targetCar){
    delete _curDocsCache[targetCar];
    _qtyBuf={};_qtyCar='';
    _manBuf={};_manCar='';
    B.forEach(c=>c.subs.forEach(s=>{s.qty=0;s.qty2=0}));
    render();
   }
   tst('Количества обнулены');
  }catch(e){
   if(CAR_CODE===targetCar){
    if(_qtyCar===targetCar&&Object.keys(_qtyBuf).length)_qtyTimer=setTimeout(()=>flushQty(targetCar),400);
    if(_manCar===targetCar&&Object.keys(_manBuf).length)_manTimer=setTimeout(()=>flushManualLog(targetCar),1800);
   }
   tst('Нет связи с базой','err');
  }finally{
   _bonOpBusy=false;
   if(rstBtn)rstBtn.disabled=false;
  }
 }

 const SUMM=[['','Город'],['2','Район']];
 function sumRows(){
  if(window.BonusEngine)return window.BonusEngine.computeSummaryRows(B);
  const out=[];
  B.forEach(c=>{
   const items=[];let cs=0;
   c.subs.forEach(s=>{
    const parts=[];
    SUMM.forEach(x=>{
     if(s.one&&x[0]==='2')return;
     const n=num(s['qty'+x[0]]),p=num(s['price'+x[0]]);
     if(n>0)parts.push({l:s.one?'':x[1],n:n,p:p,v:n*p});
    });
    if(parts.length){items.push({name:s.name,parts:parts});parts.forEach(z=>{cs+=z.v})}
   });
   if(items.length)out.push({name:c.name,sum:cs,items:items});
  });
  return out;
 }
 // ===== Итоги: сохранение по кнопке и просмотр =====
 const cqOf=c=>window.BonusEngine?window.BonusEngine.categoryQuantity(c):(c&&Array.isArray(c.items)?c.items:[]).reduce((a,it)=>a+(it&&Array.isArray(it.parts)?it.parts:[]).reduce((b,z)=>b+(+z.n||0),0),0);
 const MK=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
 const HIST=()=>_carHist||{};
 const qtyOf=rows=>window.BonusEngine?window.BonusEngine.totalQuantity(rows):(Array.isArray(rows)?rows:[]).reduce((a,c)=>a+cqOf(c),0);
 const sumOf=rows=>window.BonusEngine?window.BonusEngine.totalSum(rows):(Array.isArray(rows)?rows:[]).reduce((a,c)=>a+(+c.sum||0),0);
 // ===== Названия месяцев на текущем языке =====
 const MN={ru:['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'],hy:['Հունվար','Փետրվար','Մարտ','Ապրիլ','Մայիս','Հունիս','Հուլիս','Օգոստոս','Սեպտեմբեր','Հոկտեմբեր','Նոյեմբեր','Դեկտեմբեր'],en:['January','February','March','April','May','June','July','August','September','October','November','December']};
 function curLang(){try{return window.getLang?window.getLang():'ru'}catch(e){return 'ru'}}
 function capName(n){return n.charAt(0).toUpperCase()+n.slice(1)}
 function monthName(k,forceLang){
  const p=String(k).split('-');if(p.length<2)return String(k);
  const L=forceLang||curLang(),arr=MN[L==='ru_plain'?'ru':L]||MN.ru,mi=+p[1]-1;
  if(!Number.isInteger(mi)||mi<0||mi>=arr.length)return String(k);
  const nm=capName(arr[mi]);
  return L==='ru'?nm+' '+p[0]+' г.':nm+' '+p[0];
 }
 // Окно выбора месяца и года, возвращает 'YYYY-MM' или null
 function pickMonth(defaultMK){return new Promise(res=>{
  const old=g('mPick');if(old){const c=old.querySelector&&old.querySelector('#pkNo');if(c)c.click();else old.remove();}
  const now=new Date(),L=curLang(),names=MN[L]||MN.ru;
  let defY=now.getFullYear(),defM=now.getMonth();
  if(typeof defaultMK==='string'&&/^\d{4}-\d{2}$/.test(defaultMK)){
   const p=defaultMK.split('-');defY=+p[0];defM=+p[1]-1;
  }
  const opts=names.map((n,i)=>'<option value="'+(i+1)+'"'+(i===defM?' selected':'')+'>'+capName(n)+'</option>').join('');
  const m=document.createElement('div');m.id='mPick';m.className='cm open';
  m.innerHTML='<div class="cm-b bn-pk"><div class="cm-i"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg></div><div class="cm-t">Выберите месяц и год</div>'
   +'<div class="bn-pkr"><select id="pkM">'+opts+'</select><input id="pkY" type="number" inputmode="numeric" min="2000" max="2100" value="'+defY+'"></div>'
   +'<div class="cm-r"><button id="pkNo">Отмена</button><button id="pkOk" class="cm-ok">Сохранить</button></div></div>';
  document.body.appendChild(m);
  const done=(v,instant)=>{if(!instant&&window.closeSheet)window.closeSheet(m,()=>m.remove());else m.remove();res(v)};
  if(window.bindSheetDrag)window.bindSheetDrag(m,m.querySelector('.cm-b'),m.querySelector('.cm-b'),()=>done(null,true));
  g('pkNo').onclick=()=>done(null);
  g('pkOk').onclick=()=>{
   const mo=+g('pkM').value,y=+g('pkY').value;
   if(!(y>=2000&&y<=2100)){tst('Укажите год от 2000 до 2100','err');return}
   done(y+'-'+String(mo).padStart(2,'0'));
  };
  m.onclick=e=>{if(e.target===m)done(null)};
 })}
 function isDetOpen(){const d=g('bnDet');return !!(d&&d.classList.contains('open')&&!d.classList.contains('closing'));}
 function setFoot(k){
  const b=g('bnSave');
  if(b){b.textContent='💾 Сохранить';b.classList.remove('bn-del');b.onclick=saveMonth;}
  const bd=g('bnDetSave');if(!bd)return;
  if(k&&k!=='cur'&&HIST()[k]){bd.textContent='🗑️ Удалить';bd.classList.add('bn-del');bd.onclick=()=>deleteMonth(k)}
  else{bd.textContent='💾 Сохранить';bd.classList.remove('bn-del');bd.onclick=saveMonth}
 }
 async function deleteMonth(k){
  if(window.checkUserPerm&&!checkUserPerm('bon_save'))return;
  const d=HIST()[k];if(!d)return;
  if(!CAR_CODE){showNoCrewAlert();return}
  if(!fbReady()){tst('Нет связи с базой','err');return}
  if(_bonOpBusy)return;
  const y=await askC('Удалить эти итоги? Это действие нельзя отменить.','Удалить','🗑️');
  if(!y)return;
  if(!CAR_CODE||!fbReady()){tst('Нет связи с базой','err');return}
  if(_bonOpBusy)return;
  _bonOpBusy=true;
  const saveBtn=g('bnSave'),detSaveBtn=g('bnDetSave');
  if(saveBtn)saveBtn.disabled=true;if(detSaveBtn)detSaveBtn.disabled=true;
  const targetCar=CAR_CODE;
  try{
   await firebase.database().ref('cars/'+targetCar).update({['hist/'+k]:null,['histDocs/'+k]:null});
   if(CAR_CODE===targetCar){
    const h=HIST();delete h[k];
    delete _histDocsCache[targetCar+'|'+k];
    closeDetail(true);
    histView();
   }
   tst('Итоги удалены');
  }catch(e){
   tst('Нет связи с базой','err');
  }finally{
   _bonOpBusy=false;
   if(saveBtn)saveBtn.disabled=false;if(detSaveBtn)detSaveBtn.disabled=false;
  }
 }
 function rowHtml(k,name,sub,sum,qty,cur){
  return '<div class="bn-mr'+(cur?' bn-mr-cur':'')+'" data-m="'+esc(k)+'" role="button">'
   +'<span class="bn-mi">'+(cur?'🟢':'📅')+'</span>'
   +'<span class="bn-mtx"><span class="bn-mn">'+esc(name)+'</span><span class="bn-mq">'+fm(qty)+' шт'+(sub?' · '+esc(sub):'')+'</span></span>'
   +'<span class="bn-mv">'+fm(sum)+' '+CUR+'</span><span class="bn-mc">›</span></div>';
 }
 function buildModernDetail(rows,title,sub,withBack){
  rows=Array.isArray(rows)?rows:[];
  let totS=0,totQ=0,cityS=0,regS=0,oneS=0;
  rows.forEach(c=>(c&&Array.isArray(c.items)?c.items:[]).forEach(it=>(it&&Array.isArray(it.parts)?it.parts:[]).forEach(z=>{
   const zv=+z.v||0,zn=+z.n||0;
   totS+=zv;totQ+=zn;
   if(z.l==='Район')regS+=zv;else if(z.l==='Город')cityS+=zv;else oneS+=zv;
  })));
  const pCity=totS?Math.round(cityS*100/totS):0,pReg=totS?Math.min(100-pCity,Math.round(regS*100/totS)):0,pOne=Math.max(0,100-pCity-pReg);
  let html=(withBack?'<div class="bn-back" data-m="back">← Все итоги</div>':'')
   +'<div class="sum-dash"><div class="sum-lbl">'+esc(title)+(sub?' · '+esc(sub):'')+'</div><div class="sum-top"><div class="sum-val">'+fm(totS)+' <span>'+CUR+'</span></div>'
   +'<div class="sum-kpis"><div class="sum-kpi"><b>'+fm(totQ)+'</b> <span>штук</span></div><div class="sum-kpi"><b>'+rows.length+'</b> <span>катег.</span></div></div></div>'
   +(totS>0&&((cityS>0&&regS>0)||oneS>0)?'<div class="sum-bar-w"><div class="sum-bar">'
    +(pCity?'<i style="width:'+pCity+'%;background:#38bdf8"></i>':'')+(pReg?'<i style="width:'+pReg+'%;background:#a78bfa"></i>':'')+(pOne?'<i style="width:'+pOne+'%;background:#34d399"></i>':'')
    +'</div><div class="sum-leg">'
    +(cityS?'<span><i style="background:#38bdf8"></i>Город '+pCity+'% ('+fm(cityS)+')</span>':'')
    +(regS?'<span><i style="background:#a78bfa"></i>Район '+pReg+'% ('+fm(regS)+')</span>':'')
    +(oneS?'<span><i style="background:#34d399"></i>Фикс '+pOne+'% ('+fm(oneS)+')</span>':'')
    +'</div></div>':'')+'</div>';
  if(!rows.length)return html+'<div class="bn-empty-card"><div class="bn-empty-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg></div><div class="bn-empty-t">Начислений пока нет</div><div class="bn-empty-s">Накладные и бонусы появятся здесь после сканирования</div></div>';
  html+='<div class="sum-tools"><div class="sum-seg" id="bnSeg"><button type="button" class="on" data-f="all">Все</button><button type="button" data-f="Город">Город</button><button type="button" data-f="Район">Район</button><button type="button" data-f="Шт">Фикс</button></div><input id="bnSrch" class="sum-srch" type="search" placeholder="Поиск позиции..."></div>';
  html+='<div id="bnCats">'+rows.map((c,idx)=>{
   const cq=cqOf(c),cSum=+c.sum||0,pct=totS?Math.round(cSum*100/totS):0;
   const body=(c&&Array.isArray(c.items)?c.items:[]).map(it=>'<div class="sum-it" data-name="'+esc(furnitureName(it.name).toLowerCase())+'"><div class="sum-it-t">'+esc(furnitureName(it.name))+'</div>'
    +(it&&Array.isArray(it.parts)?it.parts:[]).map(z=>{const cls=z.l==='Район'?'reg':(z.l?'city':'one');return '<div class="sum-r" data-zone="'+esc(z.l||'Шт')+'" data-q="'+(+z.n||0)+'" data-v="'+(+z.v||0)+'"><span class="bn-tag '+cls+'">'+esc(z.l||'Шт')+'</span><span class="sum-f"><b>'+fm(z.n)+'</b> × '+fm(z.p)+' '+CUR+'</span><b class="sum-v">'+fm(z.v)+' '+CUR+'</b></div>';}).join('')+'</div>').join('');
   return '<div class="sum-cat" data-ci="'+idx+'"><div class="sum-cat-h" data-tog="1"><div class="sum-cat-l"><span class="sum-chv">▸</span><div><div class="sum-cat-n">'+esc(furnitureName(c.name))+'</div><div class="sum-cat-s">'+fm(cq)+' шт · '+pct+'% от суммы</div></div></div><div class="sum-cat-r">'+fm(cSum)+' '+CUR+'</div></div><div class="sum-cat-b">'+body+'</div></div>';
  }).join('')+'</div>';
  return html;
 }
 function bindSumTools(root){
  if(!root)return;
  if(root._sumBound){if(root._resetSumTools)root._resetSumTools();return;}
  root._sumBound=true;
  let flt='all',q='';
  root._resetSumTools=()=>{flt='all';q='';};
  const apply=()=>{
   let gS=0,gQ=0,gC=0;
   const catStats=[];
   root.querySelectorAll('#bnCats .sum-cat').forEach(cat=>{
    let cS=0,cQ=0,vc=0;
    cat.querySelectorAll('.sum-it').forEach(it=>{
     const mn=!q||(it.dataset.name||'').includes(q);
     let vr=0;
     it.querySelectorAll('.sum-r').forEach(r=>{
      const ok=mn&&(flt==='all'||r.dataset.zone===flt);
      r.style.display=ok?'':'none';
      if(ok){
       vr++;
       cQ+=parseFloat(r.dataset.q)||0;
       cS+=parseFloat(r.dataset.v)||0;
      }
     });
     it.style.display=vr?'':'none';
     if(vr)vc++;
    });
    cat.style.display=vc?'':'none';
    if(vc){gS+=cS;gQ+=cQ;gC++;catStats.push({cat,cS,cQ})}
   });
   catStats.forEach(({cat,cS,cQ})=>{
    const rEl=cat.querySelector('.sum-cat-r');
    const sEl=cat.querySelector('.sum-cat-s');
    const pct=gS?Math.round(cS*100/gS):0;
    if(rEl)rEl.textContent=fm(cS)+' '+CUR;
    if(sEl)sEl.textContent=fm(cQ)+' шт · '+pct+'% от суммы';
   });
   const vEl=root.querySelector('.sum-val');
   const kpis=root.querySelectorAll('.sum-kpi b');
   if(vEl)vEl.innerHTML=fm(gS)+' <span>'+CUR+'</span>';
   if(kpis[0])kpis[0].textContent=fm(gQ);
   if(kpis[1])kpis[1].textContent=fm(gC);
  };
  const applyDocFilter=(dq)=>{
   const ql=String(dq||'').trim().toLowerCase();
   let vis=0;
   root.querySelectorAll('.sum-doc-card').forEach(el=>{
    const ok=!ql||(el.dataset.docHay||'').includes(ql);
    el.style.display=ok?'':'none';
    if(ok)vis++;
   });
   root.querySelectorAll('.adm-doc-day').forEach(dayEl=>{
    const hasVis=[...dayEl.querySelectorAll('.sum-doc-card')].some(c=>c.style.display!=='none');
    dayEl.style.display=hasVis?'':'none';
    if(ql&&hasVis){dayEl.classList.remove('col');const ch=dayEl.querySelector('.adm-doc-day-chv');if(ch)ch.textContent='▾'}
   });
   const emp=root.querySelector('[data-doc-empty]');
   if(emp)emp.style.display=(ql&&vis===0)?'':'none';
  };
  root.addEventListener('click',e=>{
   const dTog=e.target.closest('[data-doc-day-tog]');if(dTog){const d=dTog.closest('.adm-doc-day');if(d){d.classList.toggle('col');const ch=d.querySelector('.adm-doc-day-chv');if(ch)ch.textContent=d.classList.contains('col')?'▸':'▾'}return}
   const fb=e.target.closest('#bnSeg button');if(fb){flt=fb.dataset.f;root.querySelectorAll('#bnSeg button').forEach(b=>b.classList.toggle('on',b===fb));apply();return}
   const tg=e.target.closest('[data-tog]');if(tg){const card=tg.closest('.sum-cat');if(card){card.classList.toggle('open');const ch=card.querySelector('.sum-chv');if(ch)ch.textContent=card.classList.contains('open')?'▾':'▸'}}
  });
  root.addEventListener('input',e=>{if(e.target&&e.target.matches('[data-docsrch]')){applyDocFilter(e.target.value);return}if(e.target&&e.target.id==='bnSrch'){q=e.target.value.trim().toLowerCase();apply()}});
 }
 let CUR_VIEW={k:"cur",title:"Текущий месяц",rows:null};
 let _histDocsCache={},_curDocsCache={};
 function preloadCurDocs(car){
  const c=car||CAR_CODE;
  if(!c||!fbReady())return Promise.resolve(null);
  return firebase.database().ref('cars/'+c+'/docs').once('value').then(snap=>{
   const val=(snap&&typeof snap.val==='function'?snap.val():null)||{};
   _curDocsCache[c]=val;
   return val;
  }).catch(()=>null);
 }
 function buildArchiveDocsHtml(docsObj,loading){
  if(loading)return '<div class="sum-cat"><div class="sum-cat-h" style="cursor:default"><div class="sum-cat-l"><div><div class="sum-cat-n">📜 История накладных</div><div class="sum-cat-s">Загрузка...</div></div></div></div></div>';
  const dObj=(docsObj&&typeof docsObj==='object')?docsObj:{};
  const dList=Object.keys(dObj).map(k=>dObj[k]?Object.assign({_k:k},dObj[k]):null).filter(Boolean).sort((a,b)=>(+b.t||0)-(+a.t||0));
  if(!dList.length)return '';
  const normDocIt=v=>Array.isArray(v)?v.filter(Boolean):(v&&typeof v==='object'?Object.values(v).filter(Boolean):[]);
  const bonItemKey=(cd,z)=>{const idx=String(cd||'').indexOf('_');if(idx<0)return String(cd||'');const pk=cd.slice(0,idx),sk=cd.slice(idx+1);const c=PRE.find(y=>y.pk===pk),s=c&&c.subs.find(y=>y.sk===sk);return (s&&!s.one&&z===2)?cd+'_2':cd};
  const docDayKey=ts=>{if(!ts)return 'unknown';const d=new Date(ts),p=n=>n<10?'0'+n:String(n);return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())};
  const fmtDocDay=dk=>{if(dk==='unknown')return 'Без даты';const now=Date.now(),t=docDayKey(now),y=docDayKey(now-86400000);if(dk===t)return 'Сегодня';if(dk===y)return 'Вчера';const ps=dk.split('-');return ps.length===3?ps[2]+'.'+ps[1]+'.'+ps[0]:dk};
  const dTotS=dList.reduce((a,x)=>a+(+x.sum||0),0),dTotQ=dList.reduce((a,x)=>a+(+x.qty||0),0);
  const docCounts={};
  dList.forEach(x=>{if(x&&x.type!=='manual'){const dn=String(x.doc||'').trim().toLowerCase();if(dn)docCounts[dn]=(docCounts[dn]||0)+1}});
  const renderCard=x=>{
   const isMan=x.type==='manual';
   const dd=x.t?new Date(x.t):null,tm=dd?(String(dd.getHours()).padStart(2,'0')+':'+String(dd.getMinutes()).padStart(2,'0')):'';
   const zn=!isMan?((x.z===1||x.z===2||(x.p&&Object.keys(x.p).some(k=>k.endsWith('_2'))))?(x.z===2?'Район':'Город'):''):'';
   const dnKey=!isMan?String(x.doc||'').trim().toLowerCase():'';
   const rp=(!isMan&&x.rep>1&&(docCounts[dnKey]||0)>1)?' <span class="sum-doc-rep">\u{1f501} Повтор'+(x.rep>2?' \u00d7'+x.rep:'')+'</span>':'';
   const edBdg=(!isMan&&x.ed)?' <span class="sum-doc-ed">✏️ <span>Испр.</span></span>':'';
   const qv=+x.qty||0,sv=+x.sum||0;
   const rSum=(sv||qv)?'<span class="sum-v" style="'+(sv<0?'color:#fca5a5':'')+'">'+(isMan&&sv>0?'+':'')+fm(sv)+' '+CUR+'</span>':'';
   const hdTitle=isMan?'✏️ Вручную':('🧾 № <span data-no-i18n="1">'+esc(x.doc||'—')+'</span>');
   const rawIt=!isMan?normDocIt(x.it):[];
   let itsHtml='',hayParts=[x.doc||'',x.by||'',x.addr||'',x.phone||''];
   const phonePills=p=>String(p||'').split(/[,;]+/).map(s=>s.trim()).filter(Boolean).map(numStr=>{const dig=numStr.replace(/[^0-9+]/g,'');return dig.length>=6?'<a class="sum-doc-tel" href="tel:'+esc(dig)+'" data-no-i18n="1">📞 '+esc(numStr)+'</a>':'<span class="sum-doc-tel" data-no-i18n="1">📞 '+esc(numStr)+'</span>'}).join('');
   const contactHtml=(!isMan&&(x.addr||x.phone))?'<div class="sum-doc-meta">'+(x.addr?'<div class="sum-doc-addr">📍 <span data-no-i18n="1">'+esc(x.addr)+'</span></div>':'')+(x.phone?'<div class="sum-doc-phones">'+phonePills(x.phone)+'</div>':'')+'</div>':'';
   if(rawIt.length){
    itsHtml='<div class="sum-doc-its">'+rawIt.map(it=>{
     const k=bonItemKey(it.c,x.z),pr=bonKeyPrice(k),dv=(+it.q||0)*pr,lbl=bonKeyLabel(k);
     hayParts.push(it.n||'',lbl);
     return '<div class="sum-doc-it"><div class="sum-doc-it-l">'+(it.n?'<div class="sum-doc-it-nm" data-no-i18n="1">'+esc(it.n)+'</div>':'')+'<div class="sum-doc-it-ct">'+esc(lbl)+'</div></div><b style="color:#6ee7b7">+'+fm(+it.q||0)+' шт'+(dv?' ('+fm(dv)+' '+CUR+')':'')+'</b></div>';
    }).join('')+'</div>';
   }else if(x.p&&typeof x.p==='object'&&Object.keys(x.p).length){
    itsHtml='<div class="sum-doc-its">'+Object.keys(x.p).map(k=>{
     const dn=+x.p[k]||0,pr=bonKeyPrice(k),dv=dn*pr,lbl=bonKeyLabel(k),col=dn<0?'#fca5a5':'#6ee7b7';
     hayParts.push(lbl);
     return '<div class="sum-doc-it"><span>'+esc(lbl)+'</span><b style="color:'+col+'">'+(dn>0?'+':'')+fm(dn)+' шт'+(dv?' ('+fm(dv)+' '+CUR+')':'')+'</b></div>';
    }).join('')+'</div>';
   }
   const hay=esc(hayParts.join(' ').toLowerCase());
   return '<div class="sum-it sum-doc-card" data-doc-hay="'+hay+'"><div class="sum-doc-hd"><div class="sum-it-t" style="margin:0">'+hdTitle+(zn?' <span class="sum-doc-z'+(zn==='Район'?' reg':'')+'">'+zn+'</span>':'')+rp+edBdg+'</div>'+rSum+'</div>'+contactHtml+itsHtml+'<div class="sum-doc-ft"><span class="sum-f">'+(x.by?'<span data-no-i18n="1">'+esc(x.by)+'</span>':'<span>Водитель</span>')+(tm?' · <span data-no-i18n="1">'+tm+'</span>':'')+(qv?' · <span>'+(isMan&&qv>0?'+':'')+fm(qv)+' шт</span>':'')+'</span></div></div>';
  };
  const dGroups=[],dMap={};
  dList.forEach(x=>{const dk=docDayKey(x.t);if(!dMap[dk]){dMap[dk]={dk,items:[],sum:0,qty:0};dGroups.push(dMap[dk])}dMap[dk].items.push(x);dMap[dk].sum+=(+x.sum||0);dMap[dk].qty+=(+x.qty||0)});
  const daysHtml=dGroups.map(gr=>{
   const dCol=gr.sum<0?'#fca5a5':'#fde047';
   const dR=(gr.qty||gr.sum)?'<span class="adm-doc-day-r"><span>'+fm(gr.qty)+' шт</span> · <b style="color:'+dCol+'">'+fm(gr.sum)+' '+CUR+'</b></span>':'';
   return '<div class="adm-doc-day col"><div class="adm-doc-day-h" data-doc-day-tog="1"><span class="adm-doc-day-l"><span class="adm-doc-day-chv">▸</span><span>'+esc(fmtDocDay(gr.dk))+'</span><span class="adm-doc-day-cnt">'+gr.items.length+'</span></span>'+dR+'</div><div class="adm-doc-day-b">'+gr.items.map(renderCard).join('')+'</div></div>';
  }).join('');
  return '<div class="sum-cat" data-docs-cat="1"><div class="sum-cat-h" data-tog="1"><div class="sum-cat-l"><span class="sum-chv">▸</span><div><div class="sum-cat-n"><span class="sum-ic sum-ic-doc"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg></span><span>История накладных</span></div><div class="sum-cat-s">Записей: '+dList.length+(dTotQ?' · '+fm(dTotQ)+' шт':'')+'</div></div></div><div class="sum-cat-r'+(dTotS?'':' sum-cat-r-cnt')+'">'+(dTotS?fm(dTotS)+' '+CUR:dList.length+' шт')+'</div></div><div class="sum-cat-b">'
   +(dList.length>2?'<input class="sum-srch" data-docsrch="1" type="search" placeholder="Поиск по номеру, водителю или товару..." style="margin:6px 0 8px!important">':'')
   +daysHtml+'<div class="mut" data-doc-empty="1" style="display:none;text-align:center;padding:12px">Ничего не найдено</div></div></div>';
 }
 function histView(){if(!isDetOpen()){if(window.NavBack)window.NavBack.remove('bon:detail');CUR_VIEW={k:"cur",title:"Текущий месяц",rows:null};setFoot();}
  const h=HIST(),ks=Object.keys(h).sort((a,b)=>(h[b].t||0)-(h[a].t||0));
  const cr=sumRows(),cs=sumOf(cr),cq=qtyOf(cr);
  let html='<div class="sum-dash sum-dash-btn" data-m="cur"><div class="sum-top"><div><div class="sum-lbl">Текущий месяц · открыть ›</div><div class="sum-val">'+fm(cs)+' <span>'+CUR+'</span></div></div><div class="sum-kpis"><div class="sum-kpi"><b>'+fm(cq)+'</b> <span>шт</span></div></div></div></div>';
  html+='<div class="bn-sec">Архив по месяцам ('+ks.length+')</div>';
  if(ks.length){
   html+='<div class="bn-arch-grp">';
   ks.forEach(k=>{const d=h[k];if(!d)return;const dc=+d.docsCount||0;const sub=new Date(d.t||0).toLocaleDateString(curLang()==='hy'?'hy-AM':(curLang()==='en'?'en-US':'ru-RU'),{day:'numeric',month:'short'})+(dc>0?' · '+dc+' док.':'');html+=rowHtml(k,monthName(d.m||k),sub,d.sum,d.qty,false)});
   html+='</div>';
  }else{
   html+='<div class="bn-empty-card"><div class="bn-empty-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg></div><div class="bn-empty-t">Архив пока пуст</div><div class="bn-empty-s">Нажмите «Сохранить», когда захотите зафиксировать итоги месяца</div></div>';
  }
  const box=g('bnSmList');box.innerHTML=html;bindSumTools(box);
 }
 function closeDetail(instant){
  const d=g('bnDet');
  if(window.NavBack)window.NavBack.remove('bon:detail');
  CUR_VIEW={k:'cur',title:'Текущий месяц',rows:null};
  setFoot();
  if(!d||(!instant&&(!d.classList.contains('open')||d.classList.contains('closing'))))return;
  if(!instant&&window.closeSheet)window.closeSheet(d);else d.classList.remove('open','closing','drag-closing');
 }
 function detailView(rows,title,sub,histKey,docsCount){
  if(window.NavBack){
   window.NavBack.push('bon:detail',()=>{closeDetail()},{
    isOpen:()=>isDetOpen()
   });
  }
  rows=Array.isArray(rows)?rows:[];
  const box=g('bnDetList')||g('bnSmList');
  const dt=g('bnDetT'),ds=g('bnDetS');
  if(dt)dt.textContent=title||'Итоги';
  if(ds)ds.textContent=sub||'Детализация начислений';
  let html=buildModernDetail(rows,title,sub,false);
  const isCur=!histKey;
  const cacheKey=histKey&&CAR_CODE?(CAR_CODE+'|'+histKey):'';
  const hasCached=cacheKey&&Object.prototype.hasOwnProperty.call(_histDocsCache,cacheKey);
  const hasCurCached=isCur&&CAR_CODE&&Object.prototype.hasOwnProperty.call(_curDocsCache,CAR_CODE);
  if((histKey&&docsCount>0)||(isCur&&CAR_CODE&&fbReady())){
   const initDocsHtml=histKey?buildArchiveDocsHtml(hasCached?_histDocsCache[cacheKey]:null,!hasCached):(hasCurCached?buildArchiveDocsHtml(_curDocsCache[CAR_CODE],false):'');
   const docsBox='<div id="bnHistDocsBox">'+initDocsHtml+'</div>';
   const idx=html.indexOf('<div class="sum-tools">');
   html=idx>=0?(html.slice(0,idx)+docsBox+html.slice(idx)):(html+docsBox);
  }
  box.innerHTML=html;bindSumTools(box);
  const det=g('bnDet');
  if(det){
   if(window.bindSheetDrag)window.bindSheetDrag(det,det.querySelector('.bn-b'),det.querySelector('.bn-hd'),()=>closeDetail(true));
   if(!det.classList.contains('open')){if(window.openSheet)window.openSheet(det);else det.classList.add('open');}
  }
  if(histKey&&docsCount>0&&!hasCached&&fbReady()&&CAR_CODE){
   const targetCar=CAR_CODE;
   firebase.database().ref('cars/'+targetCar+'/histDocs/'+histKey).once('value').then(snap=>{
    const val=(snap&&typeof snap.val==='function'?snap.val():null)||{};
    _histDocsCache[targetCar+'|'+histKey]=val;
    if(CUR_VIEW.k===histKey&&CAR_CODE===targetCar){
     const hd=g('bnHistDocsBox');
     if(hd)hd.innerHTML=buildArchiveDocsHtml(val,false);
    }
   }).catch(()=>{
    if(CUR_VIEW.k===histKey){
     const hd=g('bnHistDocsBox');
     if(hd)hd.innerHTML='';
    }
   });
  }else if(isCur&&CAR_CODE&&fbReady()){
   const targetCar=CAR_CODE;
   firebase.database().ref('cars/'+targetCar+'/docs').once('value').then(snap=>{
    const val=(snap&&typeof snap.val==='function'?snap.val():null)||{};
    _curDocsCache[targetCar]=val;
    if(CUR_VIEW.k==='cur'&&CAR_CODE===targetCar){
     const hd=g('bnHistDocsBox');
     if(hd){
      const nextHtml=buildArchiveDocsHtml(val,false);
      if(hd.innerHTML!==nextHtml)hd.innerHTML=nextHtml;
     }
    }
   }).catch(()=>{});
  }
 }
 function showMonth(k){
  if(k==='back')return histView();
  if(k==='cur'){CUR_VIEW={k:'cur',m:'',title:'Текущий месяц',rows:null};setFoot();return detailView(sumRows(),'Текущий месяц','')}
  const d=HIST()[k];if(!d)return;
  const safeRows=Array.isArray(d.rows)?d.rows:[];
  CUR_VIEW={k:k,m:d.m||k,title:monthName(d.m||k),rows:safeRows};
  setFoot(k);detailView(safeRows,monthName(d.m||k),new Date(d.t||0).toLocaleDateString(curLang()==='hy'?'hy-AM':(curLang()==='en'?'en-US':'ru-RU'),{day:'numeric',month:'long'}),k,+d.docsCount||0);
 }
 async function saveMonth(defaultMK){
  if(window.checkUserPerm&&!checkUserPerm('bon_save'))return;
  if(!CAR_CODE){showNoCrewAlert();return}
  if(!fbReady()){tst('Нет связи с базой','err');return}
  if(_bonOpBusy)return;
  if(!sumRows().length){tst('Пока ничего не выбрано','err');return}
  const mk=await pickMonth(typeof defaultMK==='string'?defaultMK:'');if(!mk)return;
  const ok=await askC('Сохранить итоги за выбранный месяц и обнулить количества?','Сохранить','💾');
  if(!ok)return;
  if(!CAR_CODE||!fbReady()){tst('Нет связи с базой','err');return}
  if(_bonOpBusy)return;
  const rows=sumRows();
  if(!rows.length){tst('Пока ничего не выбрано','err');return}
  _bonOpBusy=true;
  const saveBtn=g('bnSave');if(saveBtn)saveBtn.disabled=true;
  clearTimeout(_qtyTimer);_qtyTimer=null;
  clearTimeout(_manTimer);_manTimer=null;
  const now=new Date(),ts=now.getTime(),id=ts.toString(36);
  const targetCar=CAR_CODE;
  try{
   const docsSnap=await firebase.database().ref('cars/'+targetCar+'/docs').once('value');
   const rawDocs=docsSnap&&typeof docsSnap.val==='function'?docsSnap.val():null;
   const hasDocs=!!(rawDocs&&typeof rawDocs==='object'&&Object.keys(rawDocs).length>0);
   const docsCount=hasDocs?Object.keys(rawDocs).length:0;
   const rec={m:mk,t:ts,sum:sumOf(rows),qty:qtyOf(rows),rows:rows};
   if(docsCount>0)rec.docsCount=docsCount;
   const patch={['hist/'+id]:rec,qty:null,docs:null,t:ts};
   if(hasDocs)patch['histDocs/'+id]=rawDocs;
   await firebase.database().ref('cars/'+targetCar).update(patch);
   if(CAR_CODE===targetCar){
    delete _curDocsCache[targetCar];
    _qtyBuf={};_qtyCar='';
    _manBuf={};_manCar='';
    HIST()[id]=rec;
    B.forEach(c=>c.subs.forEach(s=>{s.qty=0;s.qty2=0}));
    render();histView();
   }
   tst('Итоги сохранены');
  }catch(e){
   if(CAR_CODE===targetCar){
    if(_qtyCar===targetCar&&Object.keys(_qtyBuf).length)_qtyTimer=setTimeout(()=>flushQty(targetCar),400);
    if(_manCar===targetCar&&Object.keys(_manBuf).length)_manTimer=setTimeout(()=>flushManualLog(targetCar),1800);
   }
   tst('Нет связи с базой','err');
  }finally{
   _bonOpBusy=false;
   if(saveBtn)saveBtn.disabled=false;
  }
 }
 function openSum(){
  if(window.checkUserPerm&&!checkUserPerm('bon_sum'))return;
  preloadCurDocs(CAR_CODE);
  histView();
  const o=g('bnSm');
  if(window.bindSheetDrag)window.bindSheetDrag(o,o.querySelector('.bn-b'),o.querySelector('.bn-hd'),()=>closeSum(true));
  if(window.openSheet)window.openSheet(o);else o.classList.add('open');
 }
 function closeSum(instant){
  const o=g('bnSm');if(!o||(!instant&&(!o.classList.contains('open')||o.classList.contains('closing'))))return;
  if(window.NavBack)window.NavBack.remove('bon:detail');
  const d=g('bnDet');if(d)d.classList.remove('open','closing','drag-closing');
  if(!instant&&window.closeSheet)window.closeSheet(o);else o.classList.remove('open','closing','drag-closing');
 }
 function downloadBonusCsv(filename,rows){
  if(!rows||!rows.length){tst('Нет данных для выгрузки','err');return}
  const csvContent='\uFEFF'+rows.map(r=>r.map(v=>{
   const s=String(v===null||v===undefined?'':v).replace(/"/g,'""');
   return /[",\n\r;]/.test(s)?('"'+s+'"'):s;
  }).join(';')).join('\r\n');
  const blob=new Blob([csvContent],{type:'text/csv;charset=utf-8;'});
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);
  link.download=filename;
  document.body.appendChild(link);
  link.click();
  setTimeout(()=>{link.remove();URL.revokeObjectURL(link.href)},500);
  tst('Таблица Excel скачана');
 }
 async function exportBonusMonthCsv(){
  if(window.checkUserPerm&&!checkUserPerm('bon_excel'))return;
  const isCur=!CUR_VIEW||CUR_VIEW.k==='cur';
  const rows=isCur?sumRows():(CUR_VIEW.rows||[]);
  if(!rows.length){tst('Пока ничего не выбрано','err');return}
  const ruPeriod=isCur?'Текущий месяц':monthName(CUR_VIEW.m||CUR_VIEW.k,'ru_plain');
  const fn=('EuroBaza_'+(CAR_CODE||'CREW')+'_'+(isCur?'Текущий_месяц':ruPeriod).replace(/[\s\/:*?"<>|]+/g,'_')+'.csv');
  if(window.TableViewer){
   const ruHeader=['Категория','Позиция мебели','Зона','Кол-во (шт)','Тариф (֏)','Сумма (֏)'];
   const ruData=[];let totQ=0,totS=0;
   rows.forEach(c=>{
    (c&&Array.isArray(c.items)?c.items:[]).forEach(it=>{
     (it&&Array.isArray(it.parts)?it.parts:[]).forEach(z=>{
      const zn=z.l==='Район'?'Район':(z.l==='Город'?'Город':'Шт');
      totQ+=+z.n||0;totS+=+z.v||0;
      ruData.push([nmRu(c.name),nmRu(it.name),zn,+z.n||0,+z.p||0,+z.v||0]);
     });
    });
   });
   const ruTotal=['ИТОГО','','',totQ,'',totS];
   let docsObj=null;
   try{
    if(isCur){
     if(fbReady()&&CAR_CODE&&navigator.onLine!==false){
      const snap=await firebase.database().ref('cars/'+CAR_CODE+'/docs').once('value');
      docsObj=(snap&&typeof snap.val==='function'?snap.val():null)||null;
     }
    }else if(CUR_VIEW.k&&CAR_CODE){
     const ck=CAR_CODE+'|'+CUR_VIEW.k;
     if(Object.prototype.hasOwnProperty.call(_histDocsCache,ck)){
      docsObj=_histDocsCache[ck];
     }else if(fbReady()&&navigator.onLine!==false){
      const snap=await firebase.database().ref('cars/'+CAR_CODE+'/histDocs/'+CUR_VIEW.k).once('value');
      docsObj=(snap&&typeof snap.val==='function'?snap.val():null)||{};
      _histDocsCache[ck]=docsObj;
     }
    }
   }catch(e){}
   const extraSheets=(docsObj&&typeof TableViewer.buildDocsSheets==='function')?TableViewer.buildDocsSheets(docsObj):[];
   const tvOpts={
    title:(CAR_CODE?'Экипаж '+CAR_CODE+' · ':'')+ruPeriod,
    filename:fn,
    headers:ruHeader,
    rows:ruData,
    totalRow:ruTotal
   };
   if(extraSheets.length){
    tvOpts.sheets=[{name:'Итоги',headers:ruHeader,rows:ruData,totalRow:ruTotal},...extraSheets];
   }
   TableViewer.open(tvOpts);
   return;
  }
  const L=curLang();
  const H={
   ru:['Категория','Позиция мебели','Зона','Кол-во (шт)','Тариф (֏)','Сумма (֏)','ИТОГО'],
   hy:['Կատեգորիա','Ապրանքի անվանում','Գոտի','Քանակ (հատ)','Սակագին (֏)','Գումար (֏)','ԸՆԴԱՄԵՆԸ'],
   en:['Category','Furniture item','Zone','Quantity (pcs)','Rate (֏)','Amount (֏)','TOTAL']
  }[L]||['Категория','Позиция мебели','Зона','Кол-во (шт)','Тариф (֏)','Сумма (֏)','ИТОГО'];
  const header=[H[0],H[1],H[2],H[3],H[4],H[5]];
  const data=[];let totQ=0,totS=0;
  rows.forEach(c=>{
   (c&&Array.isArray(c.items)?c.items:[]).forEach(it=>{
    (it&&Array.isArray(it.parts)?it.parts:[]).forEach(z=>{
     const zn=z.l==='Район'?(L==='hy'?'Մարզ':(L==='en'?'Region':'Район')):(z.l==='Город'?(L==='hy'?'Քաղաք':(L==='en'?'City':'Город')):(L==='hy'?'Հատ':(L==='en'?'Pcs':'Шт')));
     totQ+=+z.n||0;totS+=+z.v||0;
     data.push([furnitureName(c.name),furnitureName(it.name),zn,+z.n||0,+z.p||0,+z.v||0]);
    });
   });
  });
  const totalRow=[H[6],'','',totQ,'',totS];
  downloadBonusCsv(fn,[header,...data,totalRow]);
 }
 function copySum(){
  const isCur=!CUR_VIEW||CUR_VIEW.k==='cur';
  const rows=isCur?sumRows():(CUR_VIEW.rows||[]);
  if(!rows.length){tst('Пока ничего не выбрано','err');return}
  let t=0,q=0,s=(isCur?'Итоги':('Итоги · '+CUR_VIEW.title))+'\n';
  rows.forEach(c=>{
   const cSum=+c.sum||0;
   t+=cSum;s+='\n'+furnitureName(c.name)+' — '+fm(cSum)+' '+CUR+'\n';
   (c&&Array.isArray(c.items)?c.items:[]).forEach(it=>{
    s+='• '+furnitureName(it.name)+'\n';
    (it&&Array.isArray(it.parts)?it.parts:[]).forEach(z=>{q+=+z.n||0;s+='   '+(z.l?z.l+': ':'')+fm(z.n)+' × '+fm(z.p)+' = '+fm(z.v)+' '+CUR+'\n'});
   });
  });
  s+='\nВсего штук: '+fm(q)+'\nОбщая сумма: '+fm(t)+' '+CUR;
  try{navigator.clipboard.writeText(window.i18nCopy?i18nCopy(s):s).then(()=>tst('Скопировано')).catch(()=>tst('Не удалось скопировать','err'))}catch(e){tst('Не удалось скопировать','err')}
 }

 function bonKeyLabel(k){
  const is2=String(k||'').endsWith('_2'),base=is2?String(k).slice(0,-2):String(k||'');
  const idx=base.indexOf('_');if(idx<0)return k;
  const pk=base.slice(0,idx),sk=base.slice(idx+1);
  const c=PRE.find(x=>x.pk===pk),s=c&&c.subs.find(x=>x.sk===sk);
  if(!c||!s)return k;
  const zn=s.one?'':(is2?' (Район)':' (Город)');
  return furnitureName(c.name)+' · '+furnitureName(s.name)+zn;
 }
 function bonKeyPrice(k){
  const is2=String(k||'').endsWith('_2'),base=is2?String(k).slice(0,-2):String(k||'');
  const idx=base.indexOf('_');if(idx<0)return 0;
  const pk=base.slice(0,idx),sk=base.slice(idx+1);
  const c=PRE.find(x=>x.pk===pk),s=c&&c.subs.find(x=>x.sk===sk);
  return s?(is2?num(s.price2):num(s.price)):0;
 }
 async function openDocsLog(opts){
  if(window.checkUserPerm&&!checkUserPerm('bon_docs'))return;
  if(!CAR_CODE){showNoCrewAlert();return}
  const histKey=(opts&&typeof opts==='object'&&typeof opts.histKey==='string'&&opts.histKey)?opts.histKey:'';
  const histTitle=(histKey&&typeof opts.title==='string')?opts.title:'';
  if(!histKey){
   flushQty();
   flushManualLog();
  }
  let m=g('bnDocsMdl');if(m)m.remove();m=document.createElement('div');m.id='bnDocsMdl';m.className='cm open';
  const subTitle='<span>Экипаж</span> <span data-no-i18n="1">'+esc(CAR_CODE)+'</span>'+(histTitle?' · <span data-no-i18n="1">'+esc(histTitle)+'</span>':'');
  m.innerHTML='<div class="cm-b ob-pk-box" style="max-width:420px;height:min(82dvh,580px);display:flex;flex-direction:column;padding:0;overflow:hidden"><div class="ob-pk-hd" style="padding:14px 16px;flex-shrink:0"><div><b>История накладных</b><small>'+subTitle+'</small></div><button type="button" class="pt-x" id="bdX">✕</button></div><div style="padding:8px 12px;background:rgba(0,0,0,.18);border-bottom:1px solid rgba(255,255,255,.07);flex-shrink:0"><input id="bdSearch" type="search" placeholder="Поиск по имени, накладной или товару..." style="width:100%;height:36px;padding:0 12px;border-radius:10px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);color:#f8fafc;font-size:12.5px;outline:none;box-sizing:border-box"></div><div class="ob-pk-list" id="bdList" style="flex:1;overflow:auto;padding:12px"><div class="pt-empty">Загрузка...</div></div></div>';
  document.body.appendChild(m);const cl=instant=>{if(!instant&&window.closeSheet)window.closeSheet(m,()=>m.remove());else m.remove()};g('bdX').onclick=()=>cl();m.onclick=ev=>{if(ev.target===m)cl()};if(window.bindSheetDrag)window.bindSheetDrag(m,m.querySelector('.ob-pk-box'),m.querySelector('.ob-pk-hd'),()=>cl(true));
  try{
   if(!fbReady()&&window._fbAuthReady){await Promise.race([window._fbAuthReady,new Promise((_,rej)=>setTimeout(()=>rej(new Error('auth')),6000))])}
   if(!fbReady())throw new Error('offline');
   const ref=histKey
    ?firebase.database().ref('cars/'+CAR_CODE+'/histDocs/'+histKey)
    :firebase.database().ref('cars/'+CAR_CODE+'/docs');
   const val=(await ref.once('value')).val()||{};
   const allList=Object.keys(val).map(k=>val[k]).filter(Boolean).sort((a,b)=>(+b.t||0)-(+a.t||0)),box=g('bdList');if(!box)return;
   if(!allList.length){box.innerHTML='<div class="pt-empty">'+(histKey?'Накладных за этот месяц нет.':'Изменений пока нет.')+'</div>';return}

   const normDocIt=v=>Array.isArray(v)?v.filter(Boolean):(v&&typeof v==='object'?Object.values(v).filter(Boolean):[]);
   const bonItemKey=(cd,z)=>{
    const idx=String(cd||'').indexOf('_');if(idx<0)return String(cd||'');
    const pk=cd.slice(0,idx),sk=cd.slice(idx+1);
    const c=PRE.find(y=>y.pk===pk),s=c&&c.subs.find(y=>y.sk===sk);
    return (s&&!s.one&&z===2)?cd+'_2':cd;
   };
   const docDayKey=ts=>{
    if(!ts)return 'unknown';
    const d=new Date(ts),p=n=>n<10?'0'+n:String(n);
    return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());
   };
   const fmtDocDay=dk=>{
    if(dk==='unknown')return 'Без даты';
    const now=Date.now(),t=docDayKey(now),y=docDayKey(now-86400000);
    if(dk===t)return 'Сегодня';
    if(dk===y)return 'Вчера';
    const ps=dk.split('-');
    return ps.length===3?ps[2]+'.'+ps[1]+'.'+ps[0]:dk;
   };
   const renderDocs=list=>{
    if(!list.length){box.innerHTML='<div class="pt-empty">Ничего не найдено</div>';return}
    let totS=0,totQ=0;list.forEach(x=>{totS+=(+x.sum||0);totQ+=(+x.qty||0)});
    const headHtml='<div class="bd-sum"><span>Записей: <b>'+list.length+'</b></span>'+((totQ||totS)?'<span><b>'+fm(totQ)+' шт</b> · <b style="color:#fde047">'+fm(totS)+' '+CUR+'</b></span>':'')+'</div>';
    const groups=[],gMap={};
    list.forEach(x=>{
     const dk=docDayKey(x.t);
     if(!gMap[dk]){gMap[dk]={dk,items:[],sum:0,qty:0};groups.push(gMap[dk])}
     gMap[dk].items.push(x);
     gMap[dk].sum+=(+x.sum||0);
     gMap[dk].qty+=(+x.qty||0);
    });
    const docCounts={};
    list.forEach(x=>{if(x&&x.type!=='manual'){const dn=String(x.doc||'').trim().toLowerCase();if(dn)docCounts[dn]=(docCounts[dn]||0)+1}});
    const renderCard=x=>{
     const isMan=x.type==='manual';
     const d=x.t?new Date(x.t):null,tm=d?String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'):'';
     const zn=!isMan?(x.z===1?'Город':(x.z===2?'Район':'')):'';
     const dnKey=!isMan?String(x.doc||'').trim().toLowerCase():'';
     const rp=(!isMan&&x.rep>1&&(docCounts[dnKey]||0)>1)?'<span class="bd-rep">\u{1f501} <span>Повтор</span>'+(x.rep>2?' \u00d7'+x.rep:'')+'</span>':'';
     const edBdg=(!isMan&&x.ed)?'<span class="bd-rep" style="background:rgba(56,189,248,.16);border-color:rgba(56,189,248,.42);color:#7dd3fc">✏️ <span>Испр.</span></span>':'';
     const qv=+x.qty||0,sv=+x.sum||0;
     const signS=sv>0?'+':'',signQ=qv>0?'+':'';
     const sumCol=sv<0?'#fca5a5':'#fde047';
     const right=(qv||sv)?'<div class="bd-r"><b style="color:'+sumCol+'">'+(isMan?signS:'')+fm(sv)+' '+CUR+'</b><small>'+(isMan?signQ:'')+fm(qv)+' шт</small></div>':'';
     const titleHtml=isMan?'<span>Вручную</span>':'<span>№ <span data-no-i18n="1">'+esc(x.doc||'—')+'</span></span>';
     const rawIt=!isMan?normDocIt(x.it):[];
     let itemsHtml='';
     if(rawIt.length){
      itemsHtml='<div style="margin-top:7px;padding-top:6px;border-top:1px dashed rgba(255,255,255,.08);display:flex;flex-direction:column;gap:5px">'+rawIt.map(it=>{
       const k=bonItemKey(it.c,x.z),dn=+it.q||0,pr=bonKeyPrice(k),dv=dn*pr;
       const nmHtml=it.n?'<div data-no-i18n="1" style="color:#f1f5f9;font-weight:600;line-height:1.25;word-break:break-word">'+esc(it.n)+'</div>':'';
       return '<div class="bd-it"><div style="min-width:0;flex:1">'+nmHtml+'<div class="bd-it-ct">'+esc(bonKeyLabel(k))+'</div></div><b style="white-space:nowrap;color:#6ee7b7;flex-shrink:0">+'+fm(dn)+' шт'+(dv?' · '+fm(dv)+' '+CUR:'')+'</b></div>';
      }).join('')+'</div>';
     }else if(x.p&&typeof x.p==='object'&&Object.keys(x.p).length){
      itemsHtml='<div style="margin-top:7px;padding-top:6px;border-top:1px dashed rgba(255,255,255,.08);display:flex;flex-direction:column;gap:3px">'+Object.keys(x.p).map(k=>{
       const dn=+x.p[k]||0,pr=bonKeyPrice(k),dv=dn*pr;
       const col=dn<0?'#fca5a5':'#6ee7b7';
       return '<div style="display:flex;justify-content:space-between;gap:8px;font-size:11.5px;color:#cbd5e1"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(bonKeyLabel(k))+'</span><b style="white-space:nowrap;color:'+col+'">'+(dn>0?'+':'')+fm(dn)+' шт'+(dv?' · '+fm(dv)+' '+CUR:'')+'</b></div>';
      }).join('')+'</div>';
     }
     const phonePills=p=>String(p||'').split(/[,;]+/).map(s=>s.trim()).filter(Boolean).map(numStr=>{const dig=numStr.replace(/[^0-9+]/g,'');return dig.length>=6?'<a class="bd-tel" href="tel:'+esc(dig)+'" data-no-i18n="1">📞 '+esc(numStr)+'</a>':'<span class="bd-tel" data-no-i18n="1">📞 '+esc(numStr)+'</span>'}).join('');
     const contactHtml=(!isMan&&(x.addr||x.phone))?'<div class="bd-contact">'+(x.addr?'<div class="bd-contact-a">📍 <span data-no-i18n="1">'+esc(x.addr)+'</span></div>':'')+(x.phone?'<div class="bd-contact-p">'+phonePills(x.phone)+'</div>':'')+'</div>':'';
     return '<div class="bd-card"><div class="bd-top"><div class="bd-l"><span class="bd-ic">'+(isMan?'✏️':'🧾')+'</span><div><div class="bd-num">'+titleHtml+(zn?'<span class="bd-z'+(zn==='Район'?' reg':'')+'">'+zn+'</span>':'')+rp+edBdg+'</div><div class="bd-meta"><span data-no-i18n="1">'+esc(x.by||'Водитель')+'</span>'+(tm?' · '+tm:'')+'</div></div></div>'+right+'</div>'+contactHtml+itemsHtml+'</div>';
    };
    const srchEl=g('bdSearch'),isSrch=!!(srchEl&&srchEl.value.trim());
    box.innerHTML=headHtml+groups.map(gr=>{
     const dSumCol=gr.sum<0?'#fca5a5':'#fde047';
     const dRight=(gr.qty||gr.sum)?'<span class="bd-day-r"><span>'+fm(gr.qty)+' шт</span> · <b style="color:'+dSumCol+'">'+fm(gr.sum)+' '+CUR+'</b></span>':'';
     return '<div class="bd-day'+(isSrch?'':' col')+'"><div class="bd-day-hd" data-bd-day="1"><span class="bd-day-l"><span class="bd-day-chv">'+(isSrch?'▾':'▸')+'</span><span>'+esc(fmtDocDay(gr.dk))+'</span><span class="bd-day-cnt">'+gr.items.length+'</span></span>'+dRight+'</div><div class="bd-day-body">'+gr.items.map(renderCard).join('')+'</div></div>';
    }).join('');
    box.querySelectorAll('[data-bd-day]').forEach(hd=>{
     hd.onclick=()=>{
      const d=hd.closest('.bd-day');if(!d)return;
      d.classList.toggle('col');
      const ch=hd.querySelector('.bd-day-chv');
      if(ch)ch.textContent=d.classList.contains('col')?'▸':'▾';
     };
    });
   };
   renderDocs(allList);

   const sinp=g('bdSearch');
   if(sinp){
    sinp.oninput=()=>{
     const q=sinp.value.trim().toLowerCase();
     if(!q){renderDocs(allList);return}
     renderDocs(allList.filter(x=>{
      const docNum=String(x.doc||'').toLowerCase();
      const who=String(x.by||'').toLowerCase();
      const addrTx=String(x.addr||'').toLowerCase();
      const phoneTx=String(x.phone||'').toLowerCase();
      const pText=x.p&&typeof x.p==='object'?Object.keys(x.p).map(k=>k+' '+bonKeyLabel(k)).join(' ').toLowerCase():'';
      const itText=normDocIt(x.it).map(it=>String(it.n||'')).join(' ').toLowerCase();
      return docNum.includes(q)||who.includes(q)||addrTx.includes(q)||phoneTx.includes(q)||pText.includes(q)||itText.includes(q);
     }));
    };
   }
  }catch(e){const box=g('bdList');if(box)box.innerHTML='<div class="pt-empty">Ошибка загрузки истории</div>'}
 }
 function ensure(){
  let m=g('bnMdl');if(m)return m;
  m=document.createElement('div');m.id='bnMdl';m.className='mdl';
  m.innerHTML='<div class="mdl-b bn-b"><div class="bn-hd"><div class="bn-hd-l"><div class="bn-hd-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="16" y1="14" x2="16" y2="18"/><path d="M16 10h.01M12 10h.01M8 10h.01M12 14h.01M8 14h.01M12 18h.01M8 18h.01"/></svg></div><div><div class="bn-hd-t">Бонусы</div><div class="bn-hd-s">Расчёт по категориям мебели</div></div></div><div style="display:flex;align-items:center;gap:7px;flex-shrink:0"><button type="button" class="bn-cam-btn bn-docs-btn" id="bnDocsBtn" title="История накладных" aria-label="История накладных"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="14" y2="17"/></svg></button><button type="button" class="bn-cam-btn" id="bnCamBtn" title="Сканировать накладную" aria-label="Сканировать накладную"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg></button><button type="button" class="bn-x-btn" id="bnX" aria-label="Закрыть">✕</button></div></div>'
   +'<div id="bnList"></div>'
   +'<div class="bn-ft"><div class="bn-tr"><span>Общая сумма</span><b id="bnTot">0</b></div>'
   +'<div class="bn-tr bn-sm"><span>Всего штук: <b id="bnQty">0</b></span></div>'
   +'<div class="bn-btns"><button id="bnSumB"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6M9 16h6"/></svg><span>Итоги</span></button><button id="bnRst"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg><span>Обнулить</span></button></div></div></div>'
   +'<div class="bn-ov" id="bnSm"><div class="mdl-b bn-b"><div class="bn-hd"><div class="bn-hd-l"><div class="bn-hd-ic bn-hd-ic2"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6M9 16h6"/></svg></div><div><div class="bn-hd-t">Итоги</div><div class="bn-hd-s">Сводка и история начислений</div></div></div><button type="button" class="bn-x-btn" id="bnSmX" aria-label="Закрыть">✕</button></div><div id="bnSmList"></div>'
   +'<div class="bn-ft">'
   +'<div class="bn-btns"><button id="bnSave">💾 Сохранить</button><button id="bnSmCsv" style="background:linear-gradient(135deg,rgba(56,189,248,.24),rgba(14,165,233,.16))!important;color:#7dd3fc!important;border:1px solid rgba(56,189,248,.42)!important">📥 Excel</button></div></div></div></div>'
   +'<div class="bn-ov" id="bnDet"><div class="mdl-b bn-b"><div class="bn-hd"><div class="bn-hd-l"><div class="bn-hd-ic bn-hd-ic2"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6M9 16h6"/></svg></div><div><div class="bn-hd-t" id="bnDetT">Итоги</div><div class="bn-hd-s" id="bnDetS">Детализация начислений</div></div></div><button type="button" class="bn-x-btn" id="bnDetX" aria-label="Закрыть">✕</button></div><div id="bnDetList"></div>'
   +'<div class="bn-ft">'
   +'<div class="bn-btns"><button id="bnDetSave">💾 Сохранить</button><button id="bnDetCsv" style="background:linear-gradient(135deg,rgba(56,189,248,.24),rgba(14,165,233,.16))!important;color:#7dd3fc!important;border:1px solid rgba(56,189,248,.42)!important">📥 Excel</button></div></div></div></div>';
  document.body.appendChild(m);
  m.onclick=e=>{if(e.target===m)closeBon()};
  g('bnX').onclick=()=>closeBon();if(window.bindSheetDrag)window.bindSheetDrag(m,m.querySelector('.bn-b'),m.querySelector('.bn-hd'),()=>closeBon(true));if(g('bnDocsBtn'))g('bnDocsBtn').onclick=openDocsLog;if(g('bnCamBtn'))g('bnCamBtn').onclick=()=>{if(window.checkUserPerm&&!checkUserPerm('ocr_cam'))return;if(!CAR_CODE){showNoCrewAlert();return}loadOcr().then(()=>{if(window.openBonusScanner)window.openBonusScanner()}).catch(()=>{})};
  g('bnRst').onclick=resetQty;
  g('bnSumB').onclick=openSum;g('bnSmList').addEventListener('click',e=>{const r=e.target.closest('[data-m]');if(r)showMonth(r.dataset.m)});g('bnSmX').onclick=()=>closeSum();if(g('bnSmCsv'))g('bnSmCsv').onclick=exportBonusMonthCsv;g('bnSave').onclick=saveMonth;g('bnSm').onclick=e=>{if(e.target===g('bnSm'))closeSum()};
  g('bnDetX').onclick=()=>closeDetail();g('bnDet').onclick=e=>{if(e.target===g('bnDet'))closeDetail()};if(g('bnDetCsv'))g('bnDetCsv').onclick=exportBonusMonthCsv;if(g('bnDetSave'))g('bnDetSave').onclick=saveMonth;
  const l=g('bnList');
  l.addEventListener('input',onInput);
  l.addEventListener('click',onClick);
  return m;
 }

 let _prevCheckKey='',_prevCheckBusy=false;
 function showPrevMonthAlert(prevMK){
  let m=g('prevMonthMdl');if(m)m.remove();
  const L=curLang(),mName=monthName(prevMK);
  const T={
   ru:{
    pill:'Прошлый месяц',
    title:'Бонусы за '+mName,
    text:'Текущие бонусы остались с предыдущего месяца. Проверьте, все ли накладные за прошлый месяц добавлены, и сохраните итоги, чтобы начать новый месяц с нуля.',
    hint:'Как сохранить: нажмите «📋 Итоги» → «💾 Сохранить» и выберите '+mName+'.',
    save:'💾 Сохранить',
    ok:'Понятно'
   },
   hy:{
    pill:'Անցած ամիս',
    title:'Բոնուսներ՝ '+mName,
    text:'Ընթացիկ բոնուսները մնացել են նախորդ ամսից։ Ստուգեք, արդյոք անցած ամսվա բոլոր ապրանքագրերը ավելացված են, և պահպանեք արդյունքները՝ նոր ամիսը զրոյից սկսելու համար։',
    hint:'Ինչպես պահպանել՝ բացեք «📋 Արդյունքներ» → սեղմեք «💾 Պահպանել» և ընտրեք '+mName+'։',
    save:'💾 Պահպանել',
    ok:'Պարզ է'
   },
   en:{
    pill:'Previous month',
    title:'Bonuses from '+mName,
    text:'Current bonuses are from the previous month. Please check that all invoices from last month are added and save the totals to start the new month fresh.',
    hint:'How to save: open “📋 Summary” → tap “💾 Save” and select '+mName+'.',
    save:'💾 Save',
    ok:'Got it'
   }
  }[L]||{
   pill:'Прошлый месяц',
   title:'Бонусы за '+mName,
   text:'Текущие бонусы остались с предыдущего месяца. Проверьте, все ли накладные за прошлый месяц добавлены, и сохраните итоги, чтобы начать новый месяц с нуля.',
   hint:'Как сохранить: нажмите «📋 Итоги» → «💾 Сохранить» и выберите '+mName+'.',
   save:'💾 Сохранить',
   ok:'Понятно'
  };
  m=document.createElement('div');m.id='prevMonthMdl';m.className='cm open';
  m.innerHTML='<div class="cm-b nc-box">'
   +'<button type="button" class="pm-x" id="pmWarnX" aria-label="Закрыть">✕</button>'
   +'<div class="nc-ring"><div class="nc-in"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><path d="M12 14v3"/><path d="M12 19h.01"/></svg></div></div>'
   +'<div class="nc-pill"><i></i><span>'+esc(T.pill)+'</span></div>'
   +'<div class="nc-t">'+esc(T.title)+'</div>'
   +'<div class="nc-s">'+esc(T.text)+'</div>'
   +'<div style="margin:0 0 14px;padding:9px 11px;border-radius:12px;background:rgba(251,191,36,.09);border:1px solid rgba(251,191,36,.24);color:#fde68a;font-size:12px;line-height:1.45;text-align:left">'+esc(T.hint)+'</div>'
   +'<div class="nc-acts">'
   +'<button type="button" class="nc-chat" id="pmWarnSave">'+esc(T.save)+'</button>'
   +'<button type="button" class="nc-ok" id="pmWarnOk">'+esc(T.ok)+'</button>'
   +'</div></div>';
  document.body.appendChild(m);
  const close=instant=>{if(!instant&&window.closeSheet)window.closeSheet(m,()=>m.remove());else m.remove()};
  g('pmWarnX').onclick=()=>close();
  g('pmWarnOk').onclick=()=>close();
  m.onclick=ev=>{if(ev.target===m)close()};
  if(window.bindSheetDrag)window.bindSheetDrag(m,m.querySelector('.nc-box'),m.querySelector('.nc-box'),()=>close(true));
  g('pmWarnSave').onclick=()=>{
   close(true);
   openSum();
   saveMonth(prevMK);
  };
 }
 async function checkPrevMonthWarning(){
  if(!CAR_CODE||_prevCheckBusy)return;
  const bn=g('bnMdl');if(!bn||!bn.classList.contains('open'))return;
  if(!sumRows().length)return;
  const curMK=MK(new Date()),key=CAR_CODE+'_'+curMK;
  try{if(sessionStorage.getItem('BON_PREV_WARNED_'+key)==='1')return}catch(e){}
  if(_prevCheckKey===key)return;
  if(!fbReady()){
   if(window._fbAuthReady)window._fbAuthReady.then(()=>{checkPrevMonthWarning()});
   return;
  }
  _prevCheckBusy=true;
  try{
   const snap=await firebase.database().ref('cars/'+CAR_CODE+'/docs').once('value');
   const val=snap.val()||{};
   _prevCheckKey=key;
   const bnNow=g('bnMdl');
   if(!bnNow||!bnNow.classList.contains('open')||!sumRows().length)return;
   let prevMK='';
   Object.keys(val).forEach(k=>{
    const rec=val[k];
    const t=rec&&+rec.t||0;
    if(!t)return;
    const mk=MK(new Date(t));
    if(mk<curMK&&(!prevMK||mk<prevMK))prevMK=mk;
   });
   if(prevMK&&!g('prevMonthMdl')){
    try{sessionStorage.setItem('BON_PREV_WARNED_'+key,'1')}catch(e){}
    showPrevMonthAlert(prevMK);
   }
  }catch(e){}finally{_prevCheckBusy=false}
 }

 function openBon(noPush){
  if(noPush===true){try{const raw=window.StorageService?window.StorageService.get('USER_PERMS',''):(localStorage.getItem('USER_PERMS')||'');const pm=raw?JSON.parse(raw):{};if(pm&&pm.bon_open)return}catch(e){}}
  else if(window.checkUserPerm&&!checkUserPerm('bon_open'))return;
  if (!CAR_CODE) {
   try{sessionStorage.removeItem('BON_WAS_OPEN')}catch(e){}
   showNoCrewAlert();
   return;
  }
  if(!_carRef&&window.firebase&&firebase.apps&&firebase.apps.length&&window._fbAuthDone)bindCarPool(CAR_CODE);
  const m=ensure();updCarBadge();render();
  if(window.openSheet)window.openSheet(m);else m.classList.add('open');
  lock(true);
  try{sessionStorage.setItem('BON_WAS_OPEN','1')}catch(e){}
  loadOcr().catch(()=>{});
  checkPrevMonthWarning();
 }
 function closeBon(instant){
  flushQty();
  flushManualLog();
  const m=g('bnMdl');if(!m||(!instant&&(!m.classList.contains('open')||m.classList.contains('closing'))))return;
  if(window.NavBack)window.NavBack.remove('bon:detail');
  const ov=g('bnSm');if(ov)ov.classList.remove('open','closing','drag-closing');
  const dv=g('bnDet');if(dv)dv.classList.remove('open','closing','drag-closing');
  if(!instant&&window.closeSheet)window.closeSheet(m,()=>lock(false));else{m.classList.remove('open','closing','drag-closing');lock(false);}
  try{sessionStorage.removeItem('BON_WAS_OPEN')}catch(e){}
 }
 const restoreBon=()=>{
  try{
   if(sessionStorage.getItem('BON_WAS_OPEN')==='1'&&(!g('bnMdl')||!g('bnMdl').classList.contains('open')))openBon(true);
   const rawDraft=sessionStorage.getItem('OCR_BON_DRAFT');
   if(rawDraft&&!g('ocrBonMdl')){
    const d=JSON.parse(rawDraft);
    let curCar='',curUid='';
    try{curCar=(localStorage.getItem('USER_CAR')||'').trim().toUpperCase()}catch(e){}
    try{curUid=(localStorage.getItem('ADM_UID')||'').trim()}catch(e){}
    if(!d||(d.car&&d.car!==curCar)||(d.uid&&d.uid!==curUid))sessionStorage.removeItem('OCR_BON_DRAFT');
    else if(Array.isArray(d.rows)&&d.rows.length)loadOcr().catch(()=>{});
   }
  }catch(e){}
 };setTimeout(restoreBon,120);document.addEventListener('visibilitychange',()=>{if(!document.hidden)setTimeout(restoreBon,150)});

 // Обновление цен в реальном времени при изменении тарифов из админки
 if (typeof CAT.onTariffsChange === 'function') {
  CAT.onTariffsChange(() => {
   B.forEach((c, ci) => {
    const pc = PRE[ci];
    if (!pc) return;
    c.subs.forEach((s, si) => {
     const ps = pc.subs[si];
     if (!ps) return;
     s.price = ps.price;
     s.price2 = ps.one ? 0 : ps.price2;
    });
   });
   const m = g('bnMdl');
   if (m && m.classList.contains('open')) {
    render();
    const sm = g('bnSm');
    if (sm && sm.classList.contains('open')) {
     histView();
     if (isDetOpen() && CUR_VIEW && CUR_VIEW.k === 'cur') showMonth('cur');
    }
   }
  });
 }

 // Перерисовка названий мебели при смене языка приложения
 new MutationObserver(()=>{
  const m=g('bnMdl');
  if(m && m.classList.contains('open')) {
   render();
   const sm=g('bnSm');
   if(sm && sm.classList.contains('open')) {
    histView();
    if(isDetOpen() && CUR_VIEW && CUR_VIEW.k) {
     if(CUR_VIEW.k==='cur' || _carHist[CUR_VIEW.k]) showMonth(CUR_VIEW.k);
     else closeDetail(true);
    }
   }
  }
 }).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});

 window.openBon=openBon;window.closeBon=closeBon;
 window._bonusUi={num,r3,fm,sumRows,monthName,capName,rowHtml,buildModernDetail,exportBonusMonthCsv,saveMonth,resetQty,deleteMonth,openDocsLog,bindCarPool,save,flushQty,queueManualLog,flushManualLog,openBon,pickMonth,copySum,getB:()=>B,getHist:HIST};

 const f=document.createElement('button');
 f.className='fab fab-l';f.innerHTML='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6M9 16h6"/></svg><span>Бонусы</span>';f.onclick=()=>openBon(false);
 document.body.appendChild(f);
})();
