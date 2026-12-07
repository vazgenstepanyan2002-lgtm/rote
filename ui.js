window.addEventListener('error',e=>{window.toast&&toast('Ошибка: '+(e.message||'неизвестно'),'err')});
window.addEventListener('unhandledrejection',e=>{window.toast&&toast('Ошибка: '+((e.reason&&e.reason.message)||e.reason||'неизвестно'),'err')});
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
 let t=document.getElementById('toast');
 if(!t){t=document.createElement('div');t.id='toast';document.body.appendChild(t)}
 t.textContent=msg;t.className='show '+(type||'ok');
 clearTimeout(toast._t);toast._t=setTimeout(()=>{t.className=''},2600);
 if(type==='err')vib([60,40,60]);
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
    +(it.title?'<div data-no-i18n="1" style="font-size:14.5px;font-weight:700;color:#f8fafc;margin-bottom:6px">'+_e(_tr(it.title))+'</div>':'')
    +(Array.isArray(it.items)&&it.items.length?'<ul data-no-i18n="1" style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:4px;font-size:13px;line-height:1.4;color:#cbd5e1">'+it.items.map(x=>'<li>'+_e(_tr(x))+'</li>').join('')+'</ul>':'')
    +'</div>';
  }).join('');
 }
 m.innerHTML='<div class="sheet-b"><div class="sheet-grab"></div><button type="button" class="sheet-x" id="verChX">✕</button>'
  +'<div style="font-size:18px;font-weight:800;color:#f8fafc;margin-bottom:4px">История обновлений</div>'
  +(v?'<div style="font-size:12.5px;color:#94a3b8;margin-bottom:14px" data-no-i18n="1">'+_e(fmtV(v))+'</div>':'<div style="margin-bottom:12px"></div>')
  +'<div style="max-height:60vh;overflow-y:auto;padding-right:2px">'+body+'</div></div>';
 document.body.appendChild(m);
 const close=()=>m.remove();
 m.onclick=ev=>{if(ev.target===m)close()};
 const xb=document.getElementById('verChX');if(xb)xb.onclick=close;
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
  function syncDockNow(){
    rafId = 0;
    const els = document.querySelectorAll(".ov, .mdl, [role='dialog']");
    let hasModal = false;
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      if (el.hidden) continue;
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
  const mo = new MutationObserver(scheduleSyncDock);
  if (document.body) {
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "hidden"] });
    syncDockNow();
  }
})();

// THEME-SWITCH: Ночь / День / Авто
(function(){
  const KEY='EB_THEME';
  const CYCLE=['dark','light','auto'];
  const ICONS={
    dark:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
    light:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>',
    auto:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3v18"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" opacity=".35"/></svg>'
  };
  const LABELS={
    dark:'Тема: Ночь',
    light:'Тема: День',
    auto:'Тема: Авто (день/ночь)'
  };
  function getThemePref(){
    try{
      const p=localStorage.getItem(KEY);
      return (p==='light'||p==='dark'||p==='auto')?p:'dark';
    }catch(e){return 'dark'}
  }
  function resolveTheme(pref,now){
    const p=(pref==='light'||pref==='dark'||pref==='auto')?pref:getThemePref();
    if(p!=='auto')return p;
    const h=(now instanceof Date?now:new Date()).getHours();
    return (h>=7&&h<19)?'light':'dark';
  }
  function applyTheme(pref){
    if(pref==='light'||pref==='dark'||pref==='auto'){
      try{localStorage.setItem(KEY,pref)}catch(e){}
    }
    const cur=getThemePref();
    const t=resolveTheme(cur);
    if(document.documentElement&&document.documentElement.dataset){
      document.documentElement.dataset.theme=t;
    }
    const meta=typeof document.querySelector==='function'?document.querySelector('meta[name="theme-color"]'):null;
    if(meta&&typeof meta.setAttribute==='function')meta.setAttribute('content',t==='light'?'#f1f5f9':'#0f1722');
    const btn=document.getElementById('themeBtn');
    if(btn){
      btn.setAttribute('data-pref',cur);
      btn.innerHTML=ICONS[cur]||ICONS.dark;
      const tip=typeof window.tr==='function'?window.tr(LABELS[cur]):LABELS[cur];
      btn.setAttribute('title',tip);
      btn.setAttribute('aria-label',tip);
    }
    return t;
  }
  function cycleTheme(){
    const cur=getThemePref();
    const next=CYCLE[(CYCLE.indexOf(cur)+1)%CYCLE.length];
    applyTheme(next);
    if(window.toast)window.toast(LABELS[next]);
    return next;
  }
  function mountThemeBtn(){
    if(document.getElementById('themeBtn'))return;
    const hdr=typeof document.querySelector==='function'?document.querySelector('h2'):null;
    if(!hdr)return;
    const b=document.createElement('button');
    b.id='themeBtn';
    b.type='button';
    b.className='hdr-th';
    b.onclick=cycleTheme;
    const lg=document.getElementById('lgBtn');
    if(lg&&lg.parentNode===hdr&&typeof hdr.insertBefore==='function')hdr.insertBefore(b,lg);
    else hdr.appendChild(b);
    applyTheme();
  }
  window.getThemePref=getThemePref;
  window.resolveTheme=resolveTheme;
  window.applyTheme=applyTheme;
  window.cycleTheme=cycleTheme;
  applyTheme();
  mountThemeBtn();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&getThemePref()==='auto')applyTheme()});
})();
