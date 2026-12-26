;(function(){
 const ERR_Q_KEY='EB_ERR_Q';
 const ERR_DEDUPE_MS=300000;
 const ERR_MAX_Q=5;
 const _seenErr=new Map();
 let _flushingErr=false;

 const cleanMsg=s=>{
  let t=String(s==null?'':s).replace(/\s+/g,' ').trim();
  t=t.replace(/Bearer\s+[A-Za-z0-9._-]+/gi,'Bearer ***')
     .replace(/\btok_[A-Za-z0-9_-]{8,}/g,'tok_***')
     .replace(/(pin["']?\s*[:=]\s*["']?)\d{4,12}/gi,'$1***');
  return t.slice(0,250);
 };
 const safeSrc=s=>String(s==null?'':s).split('?')[0].split('#')[0].split('/').slice(-2).join('/').slice(0,120);
 const lsGet=k=>{try{return localStorage.getItem(k)||''}catch(e){return ''}};
 const lsSet=(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}};
 const lsDel=k=>{try{localStorage.removeItem(k)}catch(e){}};
 const readQueue=()=>{
  try{
   const raw=lsGet(ERR_Q_KEY);
   const arr=raw?JSON.parse(raw):[];
   return Array.isArray(arr)?arr:[];
  }catch(e){return []}
 };
 const saveQueue=arr=>{
  try{
   if(!arr||!arr.length)lsDel(ERR_Q_KEY);
   else lsSet(ERR_Q_KEY,JSON.stringify(arr.slice(-ERR_MAX_Q)));
  }catch(e){}
 };
 const makeRec=(type,msg,src)=>{
  const ua=String((typeof navigator!=='undefined'&&navigator.userAgent)||'').slice(0,120);
  const net=(typeof navigator!=='undefined'&&navigator.onLine===false)?'offline':'online';
  return {
   type:String(type||'JS').slice(0,24),
   msg:cleanMsg(msg)||'unknown',
   src:safeSrc(src||''),
   ver:lsGet('APP_V').slice(0,32),
   ua,
   car:lsGet('USER_CAR').slice(0,24),
   name:lsGet('USER_NAME').slice(0,60),
   net,
   t:Date.now()
  };
 };
 const sendOne=rec=>{
  try{
   const uid=lsGet('ADM_UID').trim();
   if(!uid||!/^[A-Za-z0-9_-]{2,64}$/.test(uid))return Promise.resolve(false);
   if(typeof navigator!=='undefined'&&navigator.onLine===false)return Promise.resolve(false);
   if(!window.firebase||!firebase.apps||!firebase.apps.length||!firebase.auth||!firebase.database)return Promise.resolve(false);
   const u=firebase.auth().currentUser;
   if(!u||!u.uid)return Promise.resolve(false);
   const id=String(rec.t||Date.now())+'_'+Math.random().toString(36).slice(2,8);
   return firebase.database().ref('clientErrors/'+uid+'/'+id).set(rec).then(()=>{
    try{
     const last=+lsGet('ERR_SPIKE_PING_T')||0;
     const now=Date.now();
     const wUrl=window.EuroPush&&typeof window.EuroPush.getWorkerUrl==='function'?window.EuroPush.getWorkerUrl():'';
     if(wUrl&&now-last>300000&&typeof u.getIdToken==='function'&&typeof fetch==='function'){
      lsSet('ERR_SPIKE_PING_T',String(now));
      u.getIdToken().then(tok=>fetch(wUrl+'/push',{
       method:'POST',
       headers:{'Content-Type':'application/json','Authorization':'Bearer '+tok},
       body:JSON.stringify({type:'error_spike'})
      })).catch(()=>{});
     }
    }catch(e){}
    return true;
   }).catch(()=>false);
  }catch(e){return Promise.resolve(false)}
 };
 const flushQueue=()=>{
  if(_flushingErr)return Promise.resolve(0);
  const q=readQueue();
  if(!q.length)return Promise.resolve(0);
  if(typeof navigator!=='undefined'&&navigator.onLine===false)return Promise.resolve(0);
  const uid=lsGet('ADM_UID').trim();
  if(!uid||!window.firebase||!firebase.apps||!firebase.apps.length||!firebase.auth||!firebase.auth().currentUser)return Promise.resolve(0);
  _flushingErr=true;
  const keep=[];
  let sent=0;
  return q.reduce((p,item)=>p.then(()=>sendOne(item).then(ok=>{if(ok)sent++;else keep.push(item)})),Promise.resolve())
   .then(()=>{saveQueue(keep);return sent})
   .finally(()=>{_flushingErr=false});
 };
 const reportErr=(type,msg,src)=>{
  try{
   const cMsg=cleanMsg(msg);
   if(!cMsg||/ResizeObserver loop/i.test(cMsg))return false;
   const cSrc=safeSrc(src||'');
   const dk=String(type||'JS')+'|'+cMsg+'|'+cSrc;
   const now=Date.now();
   const prev=_seenErr.get(dk)||0;
   if(now-prev<ERR_DEDUPE_MS)return false;
   _seenErr.set(dk,now);
   if(_seenErr.size>40){
    const oldest=_seenErr.keys().next().value;
    if(oldest)_seenErr.delete(oldest);
   }
   const rec=makeRec(type,cMsg,cSrc);
   sendOne(rec).then(ok=>{
    if(!ok){
     const q=readQueue();
     q.push(rec);
     saveQueue(q);
    }
   });
   return true;
  }catch(e){return false}
 };
 window._ebReportErr=reportErr;
 window._ebFlushErrQueue=flushQueue;
 window._ebCleanErrMsg=cleanMsg;
 window.addEventListener('error',e=>{
  const msg=(e&&e.message)||'неизвестно';
  const src=e&&e.filename?(e.filename+(e.lineno?':'+e.lineno:'')):'';
  reportErr('JS',msg,src);
  window.toast&&toast('Ошибка: '+msg,'err');
 });
 window.addEventListener('unhandledrejection',e=>{
  const msg=(e&&e.reason&&(e.reason.message||e.reason))||'неизвестно';
  reportErr('Promise',msg,'');
  window.toast&&toast('Ошибка: '+msg,'err');
 });
 window.addEventListener('online',()=>{setTimeout(flushQueue,1500)});
 setTimeout(flushQueue,6000);
})();
let _iosSw=null;
function iosHaptic(){
 try{
  if(!_iosSw){
   const lb=document.createElement('label');
   lb.setAttribute('for','_iosHapticSw');
   lb.setAttribute('aria-hidden','true');
   lb.style.cssText='position:fixed;bottom:0;right:0;width:1px;height:1px;opacity:0.001;overflow:hidden;z-index:-1;margin:0;padding:0';
   const cb=document.createElement('input');
   cb.id='_iosHapticSw';cb.type='checkbox';cb.setAttribute('switch','');cb.tabIndex=-1;
   cb.style.display='none';
   document.body.appendChild(cb);document.body.appendChild(lb);
   _iosSw=lb;
  }
  _iosSw.click();
 }catch(e){}
}
function vib(p){
 try{
  if(localStorage.getItem('NO_VIB')==='1')return;
  if(navigator.vibrate){navigator.vibrate(p);return;}
  if(/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)){
   iosHaptic();
   if(Array.isArray(p)&&p.length>1)setTimeout(iosHaptic,90);
  }
 }catch(e){}
}
function toast(msg,type){
 const kind=(type===true)?'err':(type||'ok');
 let t=document.getElementById('toast');
 if(!t){t=document.createElement('div');t.id='toast';document.body.appendChild(t)}
 t.textContent=msg;t.className='show '+kind;
 clearTimeout(toast._t);toast._t=setTimeout(()=>{t.className=''},2600);
 if(kind==='err')vib([60,40,60]);
}
let _busyN=0;
function busy(on){
 _busyN=Math.max(0,_busyN+(on?1:-1));
 let e=document.getElementById('busy');
 if(!e){e=document.createElement('div');e.id='busy';document.body.appendChild(e)}
 e.className=_busyN?'on':'';
}
['go','add','addSpec'].forEach(n=>{
 const o=window[n];if(typeof o!=='function')return;
 window[n]=async function(){busy(1);try{return await o.apply(this,arguments)}finally{busy(0)}};
});

function updHint(){
 const l=document.getElementById('l');if(!l)return;
 let h=document.getElementById('hint');
 if(!h){h=document.createElement('div');h.id='hint';h.textContent='Пока нет адресов. Введите адрес выше или нажмите 🎤 и продиктуйте';l.after(h)}
 h.className=(typeof P!=='undefined'&&P.length)?'':'show';
}
(function(){const d=window.draw;if(typeof d==='function'){window.draw=function(){d.apply(this,arguments);updHint()}}updHint()})();

window.getVerText=function(cb){
 const f=v=>/^\d{14}$/.test(v||'')?'Версия от '+v.slice(6,8)+'.'+v.slice(4,6)+'.'+v.slice(0,4)+' '+v.slice(8,10)+':'+v.slice(10,12):'Версия: нет данных';
 let v=null;try{v=localStorage.getItem('APP_V')}catch(x){}
 if(v)return cb(f(v));
 fetch('version.json?t='+Date.now(),{cache:'no-store'}).then(r=>r.json()).then(j=>cb(f(j.v))).catch(()=>cb(f('')));
};
window.openChangelogModal=async function(curVer){
 const _e=s=>String(s||'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
 const lang=(typeof window.getLang==='function'?window.getLang():'ru')||'ru';
 const _tr=val=>val&&typeof val==='object'?(val[lang]||val.ru||val.en||val.hy||''):(val||'');
 const fmtV=v=>/^\d{14}$/.test(v||'')?v.slice(6,8)+'.'+v.slice(4,6)+'.'+v.slice(0,4)+' '+v.slice(8,10)+':'+v.slice(10,12):(v||'');
 const toMs=v=>/^\d{14}$/.test(v||'')?Date.UTC(+v.slice(0,4),+v.slice(4,6)-1,+v.slice(6,8),+v.slice(8,10),+v.slice(10,12),+v.slice(12,14)):0;
 let list=window._ebChangelog;
 if(!Array.isArray(list)){
  try{const r=await fetch('changelog.json?t='+Date.now(),{cache:'no-store'});if(r.ok)list=await r.json()}catch(e){}
  if(!Array.isArray(list)){try{const r2=await fetch('changelog.json');if(r2.ok)list=await r2.json()}catch(e){}}
  if(Array.isArray(list))window._ebChangelog=list;else list=[];
 }
 let v=curVer||'';
 if(!v){try{v=localStorage.getItem('APP_V')||''}catch(e){}}
 let curIdx=-1;
 if(v&&list.length){
  curIdx=list.findIndex(x=>x&&x.v===v);
  if(curIdx<0&&v.length>=12)curIdx=list.findIndex(x=>x&&x.v&&x.v.slice(0,12)===v.slice(0,12));
  if(curIdx<0){const tv=toMs(v);let bd=300001;list.forEach((x,i)=>{const tx=toMs(x&&x.v);if(!tx)return;const d=Math.abs(tx-tv);if(d<bd){bd=d;curIdx=i}})}
 }
 const old=document.getElementById('verChMdl');if(old)old.remove();
 const m=document.createElement('div');m.id='verChMdl';m.className='cm sheet-ov open';
 let body='';
 if(!list.length){
  body='<div style="padding:14px;text-align:center;color:#94a3b8;font-size:13.5px">История обновлений пока недоступна</div>';
 }else{
  body=list.slice(0,6).map((it,idx)=>{
   const isCur=idx===curIdx||(curIdx<0&&idx===0&&!v);
   return '<div style="background:'+(isCur?'rgba(34,197,94,.08)':'rgba(255,255,255,.04)')+';border:1px solid '+(isCur?'rgba(34,197,94,.32)':'rgba(255,255,255,.08)')+';border-radius:14px;padding:12px 14px;margin-bottom:10px">'
    +'<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">'
    +'<span data-no-i18n="1" style="font-size:12px;font-weight:700;color:'+(isCur?'#4ade80':'#38bdf8')+'">'+_e(fmtV(it.v))+'</span>'
    +(isCur?'<span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:rgba(34,197,94,.16);color:#4ade80">Текущая</span>':'')
    +'</div>'
    +(Array.isArray(it.items)&&it.items.length?'<ul data-no-i18n="1" style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:4px;font-size:13px;line-height:1.4;color:#cbd5e1">'+it.items.map(x=>'<li>'+_e(_tr(x))+'</li>').join('')+'</ul>':'')
    +'</div>';
  }).join('');
 }
 m.innerHTML='<div class="sheet-b" style="padding-bottom:0"><div class="sheet-grab"></div><button type="button" class="sheet-x" id="verChX">✕</button>'
  +'<div style="font-size:18px;font-weight:800;color:#f8fafc;margin-bottom:4px">История обновлений</div>'
  +(v?'<div style="font-size:12.5px;color:#94a3b8;margin-bottom:14px" data-no-i18n="1">'+_e(fmtV(v))+'</div>':'<div style="margin-bottom:12px"></div>')
  +'<div class="ver-ch-list" style="max-height:60vh;overflow-y:auto;padding-right:2px;padding-bottom:calc(20px + env(safe-area-inset-bottom,0px))">'+body+'</div></div>';
 document.body.appendChild(m);
 const close=instant=>{if(!instant&&window.closeSheet)window.closeSheet(m,()=>m.remove());else m.remove()};
 m.onclick=ev=>{if(ev.target===m)close()};
 const xb=document.getElementById('verChX');if(xb)xb.onclick=()=>close();
 if(window.bindSheetDrag)window.bindSheetDrag(m,m.querySelector('.sheet-b'),m.querySelector('.sheet-b'),()=>close(true));
};
function gmapsUrl(h){
 const q=new URLSearchParams(h.split('?')[1]||''),via=[];
 for(let i=0;q.has('lat_via_'+i);i++)via.push(q.get('lat_via_'+i)+','+q.get('lon_via_'+i));
 return 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination='+q.get('lat_to')+','+q.get('lon_to')+(via.length?'&waypoints='+encodeURIComponent(via.join('|')):'');
}
document.addEventListener('click',e=>{
 const a=e.target.closest&&e.target.closest('a[href^="yandexnavi://"]');if(!a)return;
 const h=a.getAttribute('href');let left=false;const f=()=>{left=true};
 document.addEventListener('visibilitychange',f);window.addEventListener('pagehide',f);window.addEventListener('blur',f);
 setTimeout(async()=>{
  document.removeEventListener('visibilitychange',f);window.removeEventListener('pagehide',f);window.removeEventListener('blur',f);
  if(left||document.hidden)return;
  if(await askC('Яндекс Навигатор не открылся. Открыть маршрут в Google Maps?','Открыть','🧭'))window.open(gmapsUrl(h),'_blank');
 },2500);
});

// TAPVIB: лёгкая вибрация при нажатии на кнопки
document.addEventListener('click',e=>{
 if(!e.isTrusted)return;
 const t=e.target&&e.target.closest&&e.target.closest('button,a,.inp-x,.inp-mic,.inst-x,.ret-box');
 if(t)vib(40);
},true);

// NAVSYS: открывать навигатор по умолчанию вместо Яндекса
function navMode(){try{return localStorage.getItem('NAV')==='ya'?'ya':'sys'}catch(e){return 'sys'}}
function sysUrl(h){
 const q=new URLSearchParams(h.split('?')[1]||'');
 if(q.has('lat_via_0'))return gmapsUrl(h);
 const la=q.get('lat_to'),lo=q.get('lon_to');
 const isIOS=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 return isIOS?('https://maps.apple.com/?daddr='+la+','+lo+'&dirflg=d'):('geo:'+la+','+lo+'?q='+la+','+lo);
}
document.addEventListener('click',e=>{
 if(navMode()!=='sys')return;
 const a=e.target.closest&&e.target.closest('a[href^="yandexnavi://"]');if(!a)return;
 e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();
 const url=sysUrl(a.getAttribute('href'));
 if(url.indexOf('geo:')===0){const t=document.createElement('a');t.href=url;document.body.appendChild(t);t.click();t.remove()}
 else window.open(url,'_blank');
},true);
(function(){
 window.mountNavSwitch=function(){
  const o=document.getElementById('o');if(!o)return;
  const navA=o.querySelector('a.nav');if(!navA)return;
  let b=document.getElementById('navBtn');
  if(!b){
   b=document.createElement('button');b.id='navBtn';b.type='button';b.className='nav-sw';
   b.onclick=()=>{
    try{localStorage.setItem('NAV',navMode()==='ya'?'sys':'ya')}catch(e){}
    lab();window.toast&&toast(navMode()==='ya'?'Откроется Яндекс Навигатор':'Откроется навигатор по умолчанию');
   };
   navA.before(b);
  }
  const lab=()=>{
   const ya=navMode()==='ya';
   b.innerHTML='<span class="nav-sw-l"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg><span>Навигатор</span></span><span class="nav-sw-v">'+(ya?'Яндекс':'По умолчанию')+' ⇄</span>';
  };
  lab();
 };
 const o=document.getElementById('o');
 if(o)new MutationObserver(window.mountNavSwitch).observe(o,{childList:true});
 window.mountNavSwitch();
})();

// NET: уведомления о смене статуса сети
(function(){
 window.addEventListener('online',()=>{window.toast&&toast('Интернет восстановлен','ok')});
 window.addEventListener('offline',()=>{window.toast&&toast('Нет интернета. Работаю в офлайн-режиме','err')});
})();

// CHAT-DOCK-BTN
(function(){
 if(document.getElementById('chatDockBtn'))return;
 const b=document.createElement('button');b.id='chatDockBtn';b.className='fab fab-c';
 b.innerHTML='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg><span>Чат</span><span id="dockChatBdg" class="dock-bdg" hidden>0</span>';
 b.onclick=()=>{if(window.openChat)window.openChat()};
 document.body.appendChild(b);
})();
// DOCK-AUTO-HIDE: автоматическое скрытие нижнего док-бара при открытии Бонусов, Точек или модалок
(function(){
  let rafId = 0;
  const KEEP_DOCK = new Set(['permDenyMdl','bnMdl','bnSm','bnDet','chatMdl','dmMdl','ptMdl','ptAddMdl','histMdl','profMdl','setMdl','verChMdl','lgM','cm','mPick','bnDocsMdl','noCrewMdl','prevMonthMdl','kzMdl','ocrSrcMdl','ocrBonMdl','ocrCatMdl']);
  function syncDockNow(){
    rafId = 0;
    const els = document.querySelectorAll(".ov, .mdl, [role='dialog']");
    let hasModal = false;
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      if (el.hidden || KEEP_DOCK.has(el.id)) continue;
      if (el.classList.contains("open") || el.classList.contains("show")) { hasModal = true; break; }
      const st = getComputedStyle(el);
      if (st.display !== "none" && st.visibility !== "hidden" && parseFloat(st.opacity || "1") > 0.05) {
        hasModal = true;
        break;
      }
    }
    document.body.classList.toggle("dock-hide", hasModal);
  }
  function scheduleSyncDock(){
    if (rafId) return;
    rafId = requestAnimationFrame(syncDockNow);
  }
  const MODAL_SEL = ".ov, .mdl, [role='dialog']";
  function isModalNode(node){
    if (!node || node.nodeType !== 1 || node.id === 'permDenyMdl') return false;
    if (typeof node.matches === 'function' && node.matches(MODAL_SEL)) return true;
    return typeof node.querySelector === 'function' && !!node.querySelector(MODAL_SEL);
  }
  function onDockMutations(muts){
    if (!Array.isArray(muts)) { scheduleSyncDock(); return; }
    for (let i = 0; i < muts.length; i++) {
      const m = muts[i];
      if (!m) continue;
      if (m.type === 'attributes') {
        const tgt = m.target;
        if (!tgt || tgt.nodeType !== 1 || tgt.id === 'permDenyMdl') continue;
        if (typeof tgt.matches === 'function' && tgt.matches(MODAL_SEL)) {
          scheduleSyncDock();
          return;
        }
        continue;
      }
      if (m.type === 'childList') {
        const added = m.addedNodes, removed = m.removedNodes;
        for (let j = 0; added && j < added.length; j++) {
          if (isModalNode(added[j])) { scheduleSyncDock(); return; }
        }
        for (let j = 0; removed && j < removed.length; j++) {
          if (isModalNode(removed[j])) { scheduleSyncDock(); return; }
        }
      }
    }
  }
  const mo = new MutationObserver(onDockMutations);
  if (document.body) {
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "hidden"] });
    syncDockNow();
  }
})();

// PERMS: проверка запретов функций от администратора
(function(){
  const TXT = {
    ru: { title: 'Доступ ограничен', body: 'Администратор запретил данную функцию для вашего аккаунта.', ok: 'Понятно' },
    hy: { title: 'Մուտքը սահմանափակված է', body: 'Ադմինիստրատորը արգելել է այս գործառույթը ձեր հաշվի համար։', ok: 'Հասկանալի է' },
    en: { title: 'Access restricted', body: 'The administrator has disabled this feature for your account.', ok: 'Got it' }
  };
  function readPerms(){
    if (window._userPerms && typeof window._userPerms === 'object') return window._userPerms;
    try {
      const raw = window.StorageService ? window.StorageService.get('USER_PERMS', '') : (localStorage.getItem('USER_PERMS') || '');
      const obj = raw ? JSON.parse(raw) : {};
      return (obj && typeof obj === 'object') ? obj : {};
    } catch(e){ return {}; }
  }
  let _permTm = null;
  window.showPermDenied = function(){
    try { if (typeof vib === 'function') vib([50, 30, 50]); } catch(e){}
    const lang = (typeof window.getLang === 'function' ? window.getLang() : 'ru') || 'ru';
    const tr = TXT[lang] || TXT.ru;
    let el = document.getElementById('permDenyMdl');
    if (!el) {
      el = document.createElement('div');
      el.id = 'permDenyMdl';
      el.className = 'perm-deny-toast';
      el.setAttribute('data-no-i18n', '1');
      document.body.appendChild(el);
    }
    el.innerHTML =
      '<div class="perm-deny-ic"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></div>' +
      '<div class="perm-deny-txt"><div class="perm-deny-t">' + tr.title + '</div><div class="perm-deny-b">' + tr.body + '</div></div>';
    clearTimeout(_permTm);
    el.classList.remove('open');
    requestAnimationFrame(() => el.classList.add('open'));
    _permTm = setTimeout(() => {
      el.classList.remove('open');
    }, 2800);
  };
  window.checkUserPerm = function(key){
    if (!key) return true;
    const perms = readPerms();
    if (!perms || !perms[key]) return true;
    window.showPermDenied();
    return false;
  };
})();

/* ===== LIQUID-GLASS-SVG (SDF-карта преломления + хроматическая аберрация RGB) ===== */
(function(){
  function canUseSvgBackdrop(){
    try {
      if (typeof navigator === 'undefined' || typeof CSS === 'undefined' || !CSS.supports) return false;
      const ua = navigator.userAgent || '';
      const isIos = /iPhone|iPad|iPod/i.test(ua);
      const isChromium = /Chrome|Chromium|Edg|OPR|SamsungBrowser/i.test(ua) && !isIos;
      if (!isChromium) return false;
      return CSS.supports('backdrop-filter', 'url(#ebLiquidGlass)');
    } catch(e){ return false; }
  }

  function buildLiquidDispMap(w, h, bezelRatio){
    const W = Math.max(32, Math.round(w || 160));
    const H = Math.max(16, Math.round(h || 48));
    const R = H / 2;
    const bezel = Math.max(4, Math.min(R, R * (bezelRatio || 0.62)));
    const data = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        // SDF скруглённой капсулы (pill)
        const px = x + 0.5 - W / 2;
        const py = y + 0.5 - H / 2;
        const qx = Math.abs(px) - (W / 2 - R);
        const cx = Math.max(qx, 0);
        const distOut = Math.hypot(cx, py) - R;
        const depth = -distOut; // >0 внутри капсулы
        let dx = 0, dy = 0;
        if (depth >= 0 && depth < bezel) {
          const t = 1 - depth / bezel; // 0 на внутреннем краю, 1 на внешней границе
          // Гладкий профиль изогнутой линзы (приближение закона Снеллиуса)
          const mag = Math.pow(t, 1.85);
          let nx = 0, ny = 0;
          if (qx > 0) {
            const len = Math.hypot(cx, py) || 1;
            nx = (px >= 0 ? 1 : -1) * (cx / len);
            ny = py / len;
          } else {
            ny = py >= 0 ? 1 : -1;
          }
          // Пиксели у края смещаются внутрь (эффект увеличительной линзы)
          dx = -nx * mag;
          dy = -ny * mag;
        }
        const i = (y * W + x) * 4;
        data[i] = Math.max(0, Math.min(255, Math.round(128 + dx * 127)));
        data[i + 1] = Math.max(0, Math.min(255, Math.round(128 + dy * 127)));
        data[i + 2] = 128;
        data[i + 3] = 255;
      }
    }
    return { width: W, height: H, data };
  }
  window.buildLiquidDispMap = buildLiquidDispMap;

  function isIosDevice(){
    try {
      const ua = String(navigator.userAgent || '');
      return /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints) > 1);
    } catch(e){ return false; }
  }

  function isLowEndDevice(){
    try {
      const mem = Number(navigator.deviceMemory) || 0;
      const cores = Number(navigator.hardwareConcurrency) || 0;
      if (mem > 0 && mem <= 3) return true;
      // В iOS Safari deviceMemory не отдаётся, а hardwareConcurrency жёстко ограничен 4
      if (!isIosDevice() && cores > 0 && cores <= 4) return true;
      return false;
    } catch(e){ return false; }
  }
  window.isLowEndDevice = isLowEndDevice;

  function initPerfTier(){
    try {
      const root = document.documentElement;
      if (root && root.classList && isIosDevice()) {
        root.classList.add('eb-ios');
      }
      const low = isLowEndDevice();
      if (low && root && root.classList) {
        root.classList.add('eb-low-end');
      }
      if (!low) initDockLiquidLens();
    } catch(e){}
  }

  function initDockLiquidLens(){
    try {
      // Реактивный блик от касания — только на нажатой кнопке дока
      let activeFab = null;
      const resetGlint = () => {
        if (!activeFab) return;
        try {
          activeFab.style.removeProperty('--lg-x');
          activeFab.style.removeProperty('--lg-y');
        } catch(e){}
        activeFab = null;
      };
      document.addEventListener('pointerdown', ev => {
        resetGlint();
        const btn = ev.target && ev.target.closest ? ev.target.closest('.fab') : null;
        if (!btn) return;
        const r = btn.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const xp = Math.max(10, Math.min(90, Math.round(((ev.clientX - r.left) / r.width) * 100)));
        const yp = Math.max(0, Math.min(100, Math.round(((ev.clientY - r.top) / r.height) * 100)));
        btn.style.setProperty('--lg-x', xp + '%');
        btn.style.setProperty('--lg-y', yp + '%');
        activeFab = btn;
      }, { passive: true });
      document.addEventListener('pointerup', resetGlint, { passive: true });
      document.addEventListener('pointercancel', resetGlint, { passive: true });

      // SVG-линза преломления (SDF + RGB) — только для 3 нижних кнопок и только на Chromium/Android
      if (!canUseSvgBackdrop()) return false;
      if (document.getElementById('ebLiquidSvg')) return true;
      const c = document.createElement('canvas');
      if (!c || typeof c.getContext !== 'function') return false;
      const map = buildLiquidDispMap(160, 48, 0.65);
      c.width = map.width;
      c.height = map.height;
      const ctx = c.getContext('2d');
      if (!ctx || typeof ctx.createImageData !== 'function') return false;
      const img = ctx.createImageData(map.width, map.height);
      img.data.set(map.data);
      ctx.putImageData(img, 0, 0);
      const href = c.toDataURL('image/png');
      if (!href || href.length < 32) return false;

      const wrap = document.createElement('div');
      wrap.setAttribute('aria-hidden', 'true');
      wrap.style.cssText = 'position:fixed;width:0;height:0;overflow:hidden;pointer-events:none;opacity:0';
      wrap.innerHTML =
        '<svg id="ebLiquidSvg" xmlns="http://www.w3.org/2000/svg" width="0" height="0">' +
        '<defs><filter id="ebLiquidGlass" x="-12%" y="-12%" width="124%" height="124%" color-interpolation-filters="sRGB">' +
        '<feImage href="' + href + '" x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="disp"/>' +
        '<feDisplacementMap in="SourceGraphic" in2="disp" scale="16" xChannelSelector="R" yChannelSelector="G" result="rRaw"/>' +
        '<feColorMatrix in="rRaw" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="rCh"/>' +
        '<feDisplacementMap in="SourceGraphic" in2="disp" scale="13" xChannelSelector="R" yChannelSelector="G" result="gRaw"/>' +
        '<feColorMatrix in="gRaw" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="gCh"/>' +
        '<feDisplacementMap in="SourceGraphic" in2="disp" scale="10" xChannelSelector="R" yChannelSelector="G" result="bRaw"/>' +
        '<feColorMatrix in="bRaw" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="bCh"/>' +
        '<feBlend in="rCh" in2="gCh" mode="screen" result="rg"/>' +
        '<feBlend in="rg" in2="bCh" mode="screen" result="rgb"/>' +
        '</filter></defs></svg>';
      document.body.appendChild(wrap);
      document.documentElement.classList.add('eb-liquid-svg');
      return true;
    } catch(e){ return false; }
  }

  if (document.body) initPerfTier();
  else document.addEventListener('DOMContentLoaded', initPerfTier, { once: true });

})();

// Единый трекер всех модальных окон основного приложения для кнопки «Назад»
(function(){
  if (!window.NavBack || typeof MutationObserver === 'undefined') return;
  const g = id => document.getElementById(id);
  const SHEET_BOX_SEL = '.bn-b, .ch-box, .pt-box, .sheet-b, .ios-set, .cm-b, .ob-pk-box, .ob-box, .nc-box, .kz-box, .ocr-src-box';
  window.openSheet = function(el) {
    if (!el) return;
    if (el._closeTimer) { clearTimeout(el._closeTimer); el._closeTimer = null; }
    el.classList.remove('closing', 'drag-closing', 'sheet-dragging');
    el.style.opacity = '';
    el.style.transition = '';
    el.style.pointerEvents = '';
    const b = el.querySelector(SHEET_BOX_SEL);
    if (b) { b.style.transform = ''; b.style.transition = ''; b.style.removeProperty('animation'); }
    el.classList.add('open');
  };
  window.closeSheet = function(el, onDone) {
    if (!el) return;
    if (el.classList.contains('closing')) return;
    const b = el.querySelector(SHEET_BOX_SEL);
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || !el.classList.contains('open')) {
      if (el._closeTimer) { clearTimeout(el._closeTimer); el._closeTimer = null; }
      el.classList.remove('open', 'closing', 'drag-closing', 'sheet-dragging');
      if (b) { b.style.transform = ''; b.style.transition = ''; b.style.removeProperty('animation'); }
      if (typeof onDone === 'function') onDone();
      return;
    }
    if (b) { b.style.removeProperty('animation'); b.style.transform = ''; b.style.transition = ''; }
    el.classList.remove('sheet-dragging');
    el.classList.add('closing');
    el._closeTimer = setTimeout(() => {
      el._closeTimer = null;
      el.classList.remove('open', 'closing', 'drag-closing');
      if (typeof onDone === 'function') onDone();
    }, 395);
  };
  window.bindSheetDrag = function(overlay, box, handle, onClose) {
    if (!overlay || !box || !handle) return;
    handle._sheetOnClose = onClose;
    if (handle._sheetDragBound) return;
    handle._sheetDragBound = true;
    let startY = 0, startX = 0, startT = 0, dy = 0, boxH = 400, touchId = null;
    let vY = 0, vT = 0, instVel = 0, dragging = false, snapTimer = null, dragRaf = 0;
    const cancelRaf = () => { if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; } };
    const resetStyles = keepAnimOff => {
      cancelRaf();
      box.style.transform = '';
      box.style.transition = '';
      if (!keepAnimOff) box.style.removeProperty('animation');
      overlay.style.opacity = '';
      overlay.style.transition = '';
      overlay.style.pointerEvents = '';
      if (!keepAnimOff) overlay.classList.remove('sheet-dragging');
    };
    const paintDrag = () => {
      dragRaf = 0;
      box.style.transform = 'translate3d(0,' + dy + 'px,0)';
      const ratio = Math.min(1, dy / boxH);
      overlay.style.opacity = String(Math.max(0.15, 1 - ratio * 0.85));
    };
    const findTouch = list => {
      for (let i = 0; i < list.length; i++) if (list[i].identifier === touchId) return list[i];
      return null;
    };
    handle.addEventListener('touchstart', e => {
      if (e.touches.length !== 1 || overlay.classList.contains('closing')) return;
      if (handle === box && e.target && e.target.closest && e.target.closest('.ios-set-body, .ver-ch-list, #bnList, #bnSmList, #bnDetList, .pt-list, .ch-list, .ob-pk-list')) return;
      if (e.target && e.target.closest && e.target.closest('button, a, input, select')) return;
      if (snapTimer) { clearTimeout(snapTimer); snapTimer = null; }
      cancelRaf();
      const t = e.touches[0];
      touchId = t.identifier;
      startY = vY = t.clientY;
      startX = t.clientX;
      startT = vT = Date.now();
      instVel = 0;
      dy = 0;
      boxH = box.offsetHeight || 400;
      dragging = false;
    }, { passive: true });
    handle.addEventListener('touchmove', e => {
      if (touchId === null || !startT) return;
      const t = findTouch(e.touches);
      if (!t) return;
      const now = Date.now();
      const curY = t.clientY - startY;
      const curX = t.clientX - startX;
      if (!dragging) {
        if (curY > 7 && Math.abs(curY) > Math.abs(curX)) {
          dragging = true;
          overlay.classList.add('sheet-dragging');
          box.style.setProperty('animation', 'none', 'important');
          box.style.transition = 'none';
          overlay.style.transition = 'none';
        } else if (Math.abs(curX) > 12 || curY < -8) {
          startT = 0; touchId = null; return;
        } else return;
      }
      if (e.cancelable) e.preventDefault();
      dy = Math.max(0, curY);
      const dtV = now - vT;
      if (dtV >= 40) {
        instVel = (t.clientY - vY) / dtV;
        vY = t.clientY;
        vT = now;
      }
      if (!dragRaf) dragRaf = requestAnimationFrame(paintDrag);
    }, { passive: false });
    const finish = e => {
      if (!dragging) { startT = 0; touchId = null; return; }
      cancelRaf();
      const now = Date.now();
      const dtV = now - vT;
      if (dtV > 0 && e.changedTouches) {
        const ct = findTouch(e.changedTouches);
        if (ct) instVel = (ct.clientY - vY) / Math.max(1, dtV);
      }
      const distClose = dy > Math.min(120, boxH * 0.25);
      const flickClose = dy > 28 && instVel > 0.35;
      const pulledBack = instVel < -0.25;
      const shouldClose = e.type !== 'touchcancel' && !pulledBack && (distClose || flickClose);
      dragging = false;
      startT = 0;
      touchId = null;
      if (shouldClose) {
        overlay.classList.remove('sheet-dragging');
        if (overlay._closeTimer) { clearTimeout(overlay._closeTimer); overlay._closeTimer = null; }
        const rem = Math.max(0, boxH - dy);
        const dur = Math.max(260, Math.min(380, Math.round(rem / Math.max(0.85, (instVel || 0.85) * 0.75))));
        overlay.classList.add('closing', 'drag-closing');
        overlay.style.pointerEvents = 'none';
        box.style.transform = 'translate3d(0,' + dy + 'px,0)';
        void box.offsetWidth;
        box.style.transition = 'transform ' + dur + 'ms cubic-bezier(.22,1,.36,1)';
        box.style.transform = 'translate3d(0,100%,0)';
        overlay.style.transition = 'opacity ' + dur + 'ms ease';
        overlay.style.opacity = '0';
        overlay._closeTimer = setTimeout(() => {
          overlay._closeTimer = null;
          overlay.classList.remove('open', 'closing', 'drag-closing');
          resetStyles(false);
          if (typeof handle._sheetOnClose === 'function') handle._sheetOnClose(true);
        }, dur + 25);
      } else {
        box.style.transform = 'translate3d(0,' + dy + 'px,0)';
        void box.offsetWidth;
        box.style.transition = 'transform 320ms cubic-bezier(.22,1,.36,1)';
        box.style.transform = 'translate3d(0,0,0)';
        overlay.style.transition = 'opacity 280ms ease';
        overlay.style.opacity = '';
        snapTimer = setTimeout(() => { snapTimer = null; resetStyles(true); }, 340);
      }
    };
    handle.addEventListener('touchend', finish, { passive: true });
    handle.addEventListener('touchcancel', finish, { passive: true });
  };
  const PERSISTENT_IDS = ['ptMdl', 'ptAddMdl', 'histMdl', 'mapM', 'bnMdl', 'bnSm', 'chatMdl', 'dmMdl', 'lgM', 'cm'];
  const DYNAMIC_IDS = ['kzMdl', 'noCrewMdl', 'mPick', 'bnDocsMdl', 'prevMonthMdl', 'ocrBonMdl', 'ocrSrcMdl', 'ocrCatMdl', 'ocrLiveCam', 'setMdl', 'profMdl', 'verChMdl', 'permDenyMdl'];
  const ALL_IDS = PERSISTENT_IDS.concat(DYNAMIC_IDS);
  const PERSISTENT_SET = new Set(PERSISTENT_IDS);

  const isOpen = id => {
    const el = g(id);
    if (!el || el.hidden || el.classList.contains('closing')) return false;
    if (PERSISTENT_SET.has(id)) return el.classList.contains('open') && !el.classList.contains('closing');
    if (id === 'ocrLiveCam' || id === 'setMdl' || id === 'permDenyMdl') return true;
    return el.classList.contains('open') || !el.classList.contains('mdl');
  };

  const clickOr = (btnId, fallback) => {
    const b = g(btnId);
    if (b) b.click();
    else if (fallback) fallback();
  };

  const closeById = id => {
    const el = g(id);
    if (!el) return;
    if (id === 'mapM') { if (window.closeMap) window.closeMap('pop'); else el.classList.remove('open'); return; }
    if (id === 'bnMdl') { if (window.closeBon) window.closeBon('pop'); else el.classList.remove('open'); return; }
    if (id === 'bnSm') { clickOr('bnSmX', () => el.classList.remove('open')); return; }
    if (id === 'ptAddMdl') { if (window.closeAddSpec) window.closeAddSpec(true); else el.classList.remove('open'); return; }
    if (id === 'cm') { clickOr('cmNo'); return; }
    if (id === 'kzMdl') { clickOr('kzX', () => el.remove()); return; }
    if (id === 'bnDocsMdl') { clickOr('bdX', () => el.remove()); return; }
    if (id === 'mPick') { clickOr('pkNo', () => el.remove()); return; }
    if (id === 'ocrLiveCam') { clickOr('olcClose', () => el.remove()); return; }
    if (id === 'ocrCatMdl') { clickOr('obPkX', () => el.remove()); return; }
    if (id === 'ocrSrcMdl') { clickOr('ocrPickNo', () => el.remove()); return; }
    if (id === 'ocrBonMdl') { clickOr('obX', () => el.remove()); return; }
    if (id === 'chatMdl') { clickOr('chClose', () => el.classList.remove('open')); return; }
    if (id === 'dmMdl') { clickOr('dmClose', () => el.classList.remove('open')); return; }
    if (id === 'setMdl') { clickOr('stX', () => el.remove()); return; }
    if (id === 'profMdl') { clickOr('pmX', () => el.remove()); return; }
    if (id === 'ptMdl') { if (window.closePts) window.closePts(true); else el.classList.remove('open'); return; }
    if (id === 'histMdl') { if (window.closeAddrHist) window.closeAddrHist(true); else el.classList.remove('open'); return; }
    if (id === 'lgM') { el.classList.remove('open'); return; }
    const btn = el.querySelector('.sheet-x, .pm-x, .pt-x, [aria-label="Закрыть"]');
    if (btn) btn.click();
    else el.remove();
  };

  const tracked = new Set();
  let rafId = 0;
  const sync = () => {
    rafId = 0;
    for (const id of Array.from(tracked)) {
      if (!isOpen(id)) {
        tracked.delete(id);
        window.NavBack.remove('mdl:' + id);
      }
    }
    for (const id of ALL_IDS) {
      if (!tracked.has(id) && isOpen(id)) {
        tracked.add(id);
        window.NavBack.push('mdl:' + id, () => closeById(id), { isOpen: () => isOpen(id) });
      }
    }
  };
  const scheduleSync = () => { if (!rafId) rafId = requestAnimationFrame(sync); };
  const start = () => {
    if (!document.body) return;
    new MutationObserver(scheduleSync).observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'hidden']
    });
    sync();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
