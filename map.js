(function(){if(document.getElementById('mapCss'))return;var t=document.createElement('style');t.id='mapCss';t.textContent=`
.mapm{position:fixed;inset:0;z-index:150;background:#070b14;display:none;flex-direction:column;overscroll-behavior:contain}
.mapm.open{display:flex;animation:cmIn .16s ease-out}
.mapm-h{position:relative;display:flex;justify-content:space-between;align-items:center;gap:8px;padding:calc(10px + env(safe-area-inset-top,0px)) 12px 10px;background:rgba(13,19,31,.94);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border-bottom:1px solid rgba(255,255,255,.12);z-index:500;flex-shrink:0}
.mapm-h::before{content:'';position:absolute;top:0;left:16px;right:16px;height:1px;background:linear-gradient(90deg,transparent,rgba(56,189,248,.6),rgba(52,211,153,.55),transparent);pointer-events:none}
.mapm-t{display:flex;align-items:center;gap:8px;font-size:16px;font-weight:800;color:#f8fafc;min-width:0;white-space:nowrap}
.mapm-tic{width:32px;height:32px;border-radius:10px;background:linear-gradient(135deg,rgba(56,189,248,.24),rgba(16,185,129,.18));border:1px solid rgba(56,189,248,.45);color:#38bdf8;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.mapm-b{display:flex;align-items:center;gap:6px;flex-shrink:0}
.mapm-b button{width:auto!important;height:34px!important;margin:0!important;padding:0 11px!important;border-radius:11px!important;font-size:12.5px!important;font-weight:700!important;background:rgba(255,255,255,.07)!important;border:1px solid rgba(255,255,255,.16)!important;color:#e2e8f0!important;display:inline-flex!important;align-items:center;justify-content:center;gap:5px;box-shadow:none!important;transition:.14s}
.mapm-b button svg{color:#38bdf8;flex-shrink:0}
.mapm-b button:active{transform:scale(.95);border-color:#38bdf8!important}
.mapm-b .mapm-c{width:34px!important;padding:0!important;background:rgba(244,63,94,.14)!important;border-color:rgba(244,63,94,.38)!important;color:#fda4af!important}
#mapBox{flex:1;min-height:0;background:#1D2432;position:relative;overflow:hidden}
.map-sat{position:absolute;top:10px;right:10px;z-index:10;height:36px!important;width:auto!important;margin:0!important;padding:0 12px!important;border-radius:12px!important;background:rgba(13,19,31,.88)!important;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1px solid rgba(255,255,255,.18)!important;color:#e2e8f0!important;font-size:12.5px!important;font-weight:700!important;display:inline-flex!important;align-items:center;justify-content:center;gap:6px;box-shadow:0 6px 18px rgba(0,0,0,.48)!important;transition:.14s}
.map-sat.on{background:rgba(6,78,59,.9)!important;border-color:rgba(52,211,153,.55)!important;color:#6ee7b7!important}
.map-sat:active{transform:scale(.95)}
#mapInfo{flex-shrink:0;padding:11px 14px calc(12px + env(safe-area-inset-bottom,0px));background:rgba(13,19,31,.96);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border-top:1px solid rgba(255,255,255,.14);box-shadow:0 -10px 28px rgba(0,0,0,.45);z-index:500;max-height:22vh;overflow-y:auto}
.map-stats{display:flex;flex-wrap:wrap;gap:7px;align-items:center}
.map-pill{display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:10px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);font-size:13px;font-weight:700;color:#f1f5f9}
.map-pill b{color:#fde047}
.map-pill.tm b{color:#34d399}
.map-pill.km b{color:#38bdf8}
.map-note{margin-top:7px;font-size:12.5px;color:#94a3b8;display:flex;align-items:center;gap:6px;line-height:1.35}
.map-note i{display:inline-block;width:7px;height:7px;border-radius:50%;background:#38bdf8;box-shadow:0 0 8px #38bdf8;flex-shrink:0}
#mapInfo .w{color:#fbbf24;font-size:12.5px;font-weight:600;margin-top:6px;padding:6px 9px;border-radius:9px;background:rgba(251,191,36,.1);border:1px solid rgba(251,191,36,.28)}
.mk{width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;color:#fff;border:2.5px solid #0f172a;box-shadow:0 4px 12px rgba(0,0,0,.65),0 0 0 2px rgba(255,255,255,.35);cursor:pointer;user-select:none}
.mk.bad{background:linear-gradient(135deg,#facc15,#eab308);color:#0f172a}
.mk.base{background:linear-gradient(135deg,#34d399,#059669)}
.mk.ok{background:linear-gradient(135deg,#38bdf8,#0284c7)}
.mk.me{background:linear-gradient(135deg,#f43f5e,#e11d48);font-size:11px}
#mapBox .maplibregl-ctrl-group{background:rgba(13,19,31,.88)!important;backdrop-filter:blur(12px);border:1px solid rgba(255,255,255,.16)!important;border-radius:13px!important;overflow:hidden;box-shadow:0 8px 22px rgba(0,0,0,.55)!important}
#mapBox .maplibregl-ctrl-group button{width:36px!important;height:36px!important;margin:0!important;padding:0!important;background:transparent!important;border:none!important;border-bottom:1px solid rgba(255,255,255,.12)!important;box-shadow:none!important;border-radius:0!important}
#mapBox .maplibregl-ctrl-group button:last-child{border-bottom:none!important}
#mapBox .maplibregl-ctrl-group button .maplibregl-ctrl-icon{filter:invert(1) brightness(1.15)}
#mapBox .maplibregl-ctrl-attrib{background:rgba(9,14,26,.65)!important;color:rgba(148,163,184,.65)!important;font-size:9.5px!important;border-top-left-radius:8px}
#mapBox .maplibregl-ctrl-attrib a{color:#7dd3fc!important}
#mapBox .maplibregl-popup-content{background:#111827!important;color:#f8fafc!important;border:1px solid rgba(255,255,255,.16);border-radius:14px!important;padding:10px 26px 10px 12px!important;font-size:13px;line-height:1.45;box-shadow:0 10px 26px rgba(0,0,0,.65)}
#mapBox .maplibregl-popup-tip{border-top-color:#111827!important;border-bottom-color:#111827!important}
#mapBox .maplibregl-popup{max-width:min(300px,86vw)!important}.mp-acts{display:flex;align-items:center;gap:8px;margin-top:10px}#mapBox .mp-nav,#mapBox .mp-done{display:inline-flex!important;align-items:center;justify-content:center;gap:6px;flex:1 0 auto;width:auto!important;height:34px!important;margin:0!important;padding:0 12px!important;border-radius:10px!important;font-size:12.5px!important;font-weight:700!important;text-decoration:none;cursor:pointer;box-sizing:border-box;font-family:inherit;line-height:1!important;white-space:nowrap;box-shadow:none!important;transition:transform .12s}#mapBox .mp-nav svg,#mapBox .mp-done svg{flex-shrink:0}#mapBox .mp-nav{background:linear-gradient(135deg,rgba(250,204,21,.22),rgba(234,179,8,.14))!important;border:1px solid rgba(250,204,21,.52)!important;color:#fde047!important}#mapBox .mp-done{background:linear-gradient(135deg,rgba(16,185,129,.24),rgba(5,150,105,.16))!important;border:1px solid rgba(52,211,153,.52)!important;color:#6ee7b7!important}#mapBox .mp-nav:active,#mapBox .mp-done:active{transform:scale(.96)}.mp-nav{background:rgba(250,204,21,.2);border:1px solid rgba(250,204,21,.5);color:#fde047}.mp-done{background:rgba(16,185,129,.22);border:1px solid rgba(52,211,153,.5);color:#6ee7b7}
#mapBox .maplibregl-popup-close-button{width:24px!important;height:24px!important;margin:0!important;padding:0!important;border:none!important;background:transparent!important;box-shadow:none!important;color:#94a3b8!important;font-size:16px!important;right:4px!important;top:4px!important}
.mk-cam{width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:10.5px;color:#fff;background:#1e293b;border:2.5px solid #ef4444;box-shadow:0 3px 10px rgba(0,0,0,.65);cursor:pointer;user-select:none}
.mk-drv{position:absolute;left:0;top:0;z-index:15;width:58px;height:58px;background:transparent;border:none;display:flex;align-items:center;justify-content:center;pointer-events:none;will-change:transform}
.mk-drv svg{width:54px;height:54px;filter:drop-shadow(0 6px 10px rgba(0,0,0,.82))}
.mapm.nav .mk.me{display:none!important}
.mapm.nav .mapm-h{display:none}
.nav-hud{position:absolute;top:10px;left:10px;z-index:25;display:none;align-items:center;gap:12px;padding:10px 16px 10px 10px;border-radius:18px;background:rgba(13,19,31,.94);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border:1.5px solid rgba(56,189,248,.55);box-shadow:0 10px 26px rgba(0,0,0,.6);color:#f8fafc;width:auto;transition:border-color .2s,box-shadow .2s}
.mapm.nav .nav-hud{display:inline-flex;top:calc(12px + env(safe-area-inset-top,0px));left:12px}
.nav-hud-ic{width:48px;height:48px;border-radius:14px;background:rgba(56,189,248,.18);border:1.5px solid rgba(56,189,248,.42);color:#38bdf8;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.nav-hud-ic svg{width:32px;height:32px}
.nav-hud-d{font-size:28px;font-weight:900;color:#fde047;line-height:1;letter-spacing:-.5px;white-space:nowrap}
.nav-hud.soon{border-color:rgba(250,204,21,.92);box-shadow:0 10px 28px rgba(250,204,21,.34),0 0 0 2px rgba(250,204,21,.22)}
.nav-hud.soon .nav-hud-ic{background:rgba(250,204,21,.22);border-color:rgba(250,204,21,.65);color:#fde047}
.nav-hud.now{border-color:#f97316;box-shadow:0 10px 30px rgba(249,115,22,.48),0 0 0 3px rgba(249,115,22,.28)}
.nav-hud.now .nav-hud-ic{background:rgba(249,115,22,.28);border-color:rgba(251,146,60,.8);color:#fdba74}
.mapm.nav .map-sat{top:calc(12px + env(safe-area-inset-top,0px));right:64px;height:44px!important;padding:0 13px!important;font-size:13.5px!important;border-radius:14px!important}
.nav-exit{position:absolute;top:calc(12px + env(safe-area-inset-top,0px));right:12px;z-index:25;display:none;align-items:center;justify-content:center;width:44px!important;height:44px!important;margin:0!important;padding:0!important;border-radius:14px!important;background:rgba(127,29,29,.92)!important;border:1.5px solid rgba(251,113,133,.55)!important;color:#fecdd3!important;box-shadow:0 8px 22px rgba(0,0,0,.55)!important}
.mapm.nav .nav-exit{display:inline-flex!important}
.nav-exit:active{transform:scale(.94)}
.nav-zoom{position:absolute;right:12px;bottom:74px;z-index:20;display:none;flex-direction:column;gap:8px}
.mapm.nav .nav-zoom{display:flex}
.nav-zoom button{width:46px!important;height:46px!important;margin:0!important;padding:0!important;border-radius:14px!important;background:rgba(13,19,31,.92)!important;backdrop-filter:blur(12px);border:1.5px solid rgba(255,255,255,.24)!important;color:#f8fafc!important;font-size:24px!important;font-weight:800!important;line-height:1!important;display:inline-flex!important;align-items:center;justify-content:center;box-shadow:0 8px 20px rgba(0,0,0,.52)!important}
.nav-zoom button:active{transform:scale(.94);border-color:#38bdf8!important}
.nav-center{position:absolute;right:12px;bottom:16px;z-index:20;display:none;align-items:center;gap:7px;height:46px!important;width:auto!important;margin:0!important;padding:0 16px!important;border-radius:14px!important;background:rgba(13,19,31,.94)!important;border:1.5px solid rgba(56,189,248,.6)!important;color:#38bdf8!important;font-size:15px!important;font-weight:800!important;box-shadow:0 8px 22px rgba(0,0,0,.55)!important}
.nav-center.show{display:inline-flex!important}
.map-nav-go{width:100%!important;height:44px!important;margin:8px 0 0!important;padding:0 14px!important;border-radius:13px!important;background:linear-gradient(135deg,#0284c7,#0ea5e9)!important;border:1px solid rgba(125,211,252,.5)!important;color:#fff!important;font-size:15px!important;font-weight:800!important;display:flex!important;align-items:center;justify-content:center;gap:7px;box-shadow:0 6px 18px rgba(2,132,199,.35)!important}
.mapm.nav #mapInfo{padding:10px 12px calc(12px + env(safe-area-inset-bottom,0px));max-height:none}
.nav-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(78px,1fr));gap:8px;align-items:stretch}
.nav-card{background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);border-radius:14px;padding:9px 8px;text-align:center;display:flex;flex-direction:column;justify-content:center;gap:3px}
.nav-card-v{font-size:23px;font-weight:900;line-height:1.1;color:#f8fafc}
.nav-card-l{font-size:12px;font-weight:700;color:#94a3b8;letter-spacing:.2px}
.nav-card.spd .nav-card-v{color:#fde047}
.nav-card.km .nav-card-v{color:#38bdf8}
.nav-card.tm .nav-card-v{color:#34d399}
.nav-card.cam .nav-card-v{color:#f87171}
#mapBox .mp-nav-in{display:inline-flex!important;align-items:center;justify-content:center;gap:6px;flex:1 0 auto;width:auto!important;height:34px!important;margin:0!important;padding:0 12px!important;border-radius:10px!important;font-size:12.5px!important;font-weight:700!important;cursor:pointer;background:linear-gradient(135deg,rgba(56,189,248,.26),rgba(2,132,199,.18))!important;border:1px solid rgba(56,189,248,.55)!important;color:#7dd3fc!important;box-shadow:none!important}
`;document.head.appendChild(t)})();
(function(){
 const g=id=>document.getElementById(id);
 const esc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
 const CDNS=[
  {css:'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css',js:'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js'},
  {css:'https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/maplibre-gl.css',js:'https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/maplibre-gl.js'}
 ];
 const STYLE_PRIMARY='https://tiles.openfreemap.org/styles/liberty';
 const SAT_URL='https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
 let _lp=null,_map=null,_tok=0,_fit=null,_routeCtrl=null;
 function getSat(){try{return localStorage.getItem('MAP_SAT')!=='0'}catch(e){return true}}
 function setSat(v){try{localStorage.setItem('MAP_SAT',v?'1':'0')}catch(e){}}
 function lock(on){document.documentElement.classList.toggle('lock',on);document.body.classList.toggle('lock',on)}
 function loadMapLibre(){
  if(window.maplibregl&&maplibregl.Map)return Promise.resolve();
  if(_lp)return _lp;
  _lp=new Promise((res,rej)=>{
   let idx=0;
   const go=()=>{
    const src=CDNS[idx];
    let done=false;
    const c=document.createElement('link');c.rel='stylesheet';c.href=src.css;document.head.appendChild(c);
    const s=document.createElement('script');s.src=src.js;
    const tid=setTimeout(()=>{if(!done)fail()},12000);
    const fail=()=>{if(done)return;done=true;clearTimeout(tid);s.remove();c.remove();idx++;if(idx<CDNS.length)go();else{_lp=null;rej(new Error('maplibre'))}};
    s.onload=()=>{if(done)return;done=true;clearTimeout(tid);if(window.maplibregl&&maplibregl.Map)res();else{done=false;fail()}};
    s.onerror=fail;
    document.head.appendChild(s);
   };
   go();
  });
  return _lp;
 }
 function ensureModal(){
  let m=g('mapM');if(m)return m;
  m=document.createElement('div');m.id='mapM';m.className='mapm';
  m.innerHTML='<div class="mapm-h"><span class="mapm-t"><span class="mapm-tic"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg></span><span>Карта</span></span><span class="mapm-b"><button class="mdl-x" id="mapN"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 19 21 12 17 5 21 12 2"/></svg><span>Север</span></button><button class="mdl-x" id="mapFit"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg><span>Весь маршрут</span></button><button class="mdl-x mapm-c" id="mapX" aria-label="Закрыть"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button></span></div><div id="mapBox"></div><div id="mapInfo"></div>';
  document.body.appendChild(m);
  g('mapX').onclick=()=>closeMap();
  g('mapFit').onclick=()=>{if(typeof stopNav==='function'&&_nav&&_nav.on){stopNav();return;}if(_fit)_fit()};
  g('mapN').onclick=()=>{if(_map)_map.easeTo({bearing:0,pitch:0,duration:350})};
  return m;
 }
 let _camsP=null,_camMarkers=[],_nav=null,_startNavFn=null;
 function loadCams(){
  if(_camsP)return _camsP;
  const ac=typeof AbortController!=='undefined'?new AbortController():null;
  const tm=ac?setTimeout(()=>ac.abort(),5000):null;
  _camsP=fetch('cameras.json',ac?{signal:ac.signal}:undefined)
   .then(r=>{if(!r.ok)throw 0;return r.json()})
   .then(a=>Array.isArray(a)?a:[])
   .catch(()=>{_camsP=null;return []})
   .finally(()=>{if(tm)clearTimeout(tm)});
  return _camsP;
 }
 function clearCamMarkers(){
  _camMarkers.forEach(m=>{try{m.remove()}catch(e){}});
  _camMarkers=[];
 }
 function ptSegDistM(lat,lon,la1,lo1,la2,lo2){
  const ky=111132,kx=85000;
  const px=(lon-lo1)*kx,py=(lat-la1)*ky;
  const dx=(lo2-lo1)*kx,dy=(la2-la1)*ky;
  const l2=dx*dx+dy*dy;
  let t=l2>0?(px*dx+py*dy)/l2:0;
  if(t<0)t=0;else if(t>1)t=1;
  return Math.hypot(px-t*dx,py-t*dy);
 }
 function distToRouteM(lat,lon,coords){
  let best=1e9;
  for(let i=0;i<coords.length-1;i++){
   const d=ptSegDistM(lat,lon,coords[i][1],coords[i][0],coords[i+1][1],coords[i+1][0]);
   if(d<best)best=d;
  }
  return best;
 }
 function routeLenM(coords){
  let d=0;
  for(let i=0;i<coords.length-1;i++){
   d+=Math.hypot((coords[i+1][1]-coords[i][1])*111132,(coords[i+1][0]-coords[i][0])*85000);
  }
  return d;
 }
 function routeDistTo(lat,lon,coords){
  if(!coords||coords.length<2)return 0;
  const s=snapToRoute(lat,lon,coords);
  if(s.dist>65)return Math.hypot((lat-coords[0][1])*111132,(lon-coords[0][0])*85000);
  let d=0;
  for(let i=0;i<s.idx;i++){
   d+=Math.hypot((coords[i+1][1]-coords[i][1])*111132,(coords[i+1][0]-coords[i][0])*85000);
  }
  d+=Math.hypot((s.lat-coords[s.idx][1])*111132,(s.lon-coords[s.idx][0])*85000);
  return d;
 }
 function angDiffDeg(a,b){
  return Math.abs(((a-b+540)%360)-180);
 }
 function snapToRoute(lat,lon,coords,curBearing,maxWindowM){
  const ky=111132,kx=85000;
  const hasBrg=curBearing!=null&&Number.isFinite(curBearing);
  const useWin=maxWindowM!=null&&Number.isFinite(maxWindowM)&&maxWindowM>0;
  const scan=limitM=>{
   let best=1e9,bLat=lat,bLon=lon,bBrg=null,bIdx=0,bAlong=0;
   let bestAl=1e9,alLat=lat,alLon=lon,alBrg=null,alIdx=0,alAlong=0;
   let cumLen=0;
   for(let i=0;i<coords.length-1;i++){
    const la1=coords[i][1],lo1=coords[i][0],la2=coords[i+1][1],lo2=coords[i+1][0];
    const px=(lon-lo1)*kx,py=(lat-la1)*ky,dx=(lo2-lo1)*kx,dy=(la2-la1)*ky;
    const l2=dx*dx+dy*dy;
    const segLen=Math.sqrt(l2);
    let t=l2>0?(px*dx+py*dy)/l2:0;
    if(t<0)t=0;else if(t>1)t=1;
    const sLa=la1+(la2-la1)*t,sLo=lo1+(lo2-lo1)*t;
    const d=Math.hypot((lat-sLa)*ky,(lon-sLo)*kx);
    const sBrg=l2>4?calcBearing(la1,lo1,la2,lo2):null;
    const along=cumLen+segLen*t;
    if(d<best){best=d;bLat=sLa;bLon=sLo;bIdx=i;bBrg=sBrg;bAlong=along;}
    if(hasBrg&&(sBrg==null||angDiffDeg(sBrg,curBearing)<75)){
     if(d<bestAl){bestAl=d;alLat=sLa;alLon=sLo;alIdx=i;alBrg=sBrg;alAlong=along;}
    }
    cumLen+=segLen;
    if(limitM>0&&cumLen>=limitM)break;
   }
   if(hasBrg&&bestAl<=40)return{lat:alLat,lon:alLon,dist:bestAl,bearing:alBrg,idx:alIdx,along:alAlong};
   return{lat:bLat,lon:bLon,dist:best,bearing:bBrg,idx:bIdx,along:bAlong};
  };
  if(useWin){
   const winRes=scan(maxWindowM);
   if(winRes.dist<=40)return winRes;
  }
  return scan(0);
 }
 function advanceAlongRoute(lat,lon,coords,distM){
  if(!coords||coords.length<2||!(distM>0))return null;
  const ky=111132,kx=85000;
  const maxSegs=Math.min(coords.length-1,60);
  let best=1e9,bIdx=0,bT=0,cumLen=0;
  for(let i=0;i<maxSegs;i++){
   const la1=coords[i][1],lo1=coords[i][0],la2=coords[i+1][1],lo2=coords[i+1][0];
   const px=(lon-lo1)*kx,py=(lat-la1)*ky,dx=(lo2-lo1)*kx,dy=(la2-la1)*ky;
   const l2=dx*dx+dy*dy;
   let t=l2>0?(px*dx+py*dy)/l2:0;
   if(t<0)t=0;else if(t>1)t=1;
   const d=Math.hypot(px-dx*t,py-dy*t);
   if(d<best){best=d;bIdx=i;bT=t;}
   cumLen+=Math.sqrt(l2);
   if(cumLen>=150&&best<=35)break;
  }
  let rem=distM,idx=bIdx,t=bT;
  while(idx<coords.length-1){
   const la1=coords[idx][1],lo1=coords[idx][0],la2=coords[idx+1][1],lo2=coords[idx+1][0];
   const segLen=Math.hypot((la2-la1)*ky,(lo2-lo1)*kx);
   if(segLen<0.5){idx++;t=0;continue;}
   const left=segLen*(1-t);
   if(rem<=left){
    const nt=t+(rem/segLen);
    return{lat:la1+(la2-la1)*nt,lon:lo1+(lo2-lo1)*nt,bearing:segLen>2?calcBearing(la1,lo1,la2,lo2):null,idx:idx};
   }
   rem-=left;idx++;t=0;
  }
  const last=coords[coords.length-1];
  return{lat:last[1],lon:last[0],bearing:null,idx:coords.length-2};
 }
 function mapStepsToRoute(steps,coords){
  if(!Array.isArray(steps)||!steps.length||!Array.isArray(coords)||coords.length<2)return[];
  const ky=111132,kx=85000;
  const cum=new Array(coords.length);
  cum[0]=0;
  for(let i=0;i<coords.length-1;i++){
   cum[i+1]=cum[i]+Math.hypot((coords[i+1][1]-coords[i][1])*ky,(coords[i+1][0]-coords[i][0])*kx);
  }
  const total=cum[coords.length-1];
  const out=new Array(steps.length);
  let minIdx=0,prevAlong=0;
  for(let s=0;s<steps.length;s++){
   const st=steps[s];
   if(s===0){out[s]=0;continue;}
   if(s===steps.length-1&&st&&st.maneuver&&st.maneuver.type==='arrive'){out[s]=total;continue;}
   const expStep=steps[s-1]&&Number.isFinite(steps[s-1].distance)?steps[s-1].distance:null;
   const expAlong=expStep!=null?(prevAlong+expStep):null;
   const loc=st&&st.maneuver&&st.maneuver.location;
   if(loc&&loc.length>=2){
    const lat=loc[1],lon=loc[0];
    let bestScore=1e18,bestD=1e9,bIdx=minIdx,bAlong=prevAlong;
    let closeScore=1e18,closeIdx=minIdx,closeAlong=prevAlong,hasClose=false;
    for(let i=minIdx;i<coords.length-1;i++){
     const la1=coords[i][1],lo1=coords[i][0],la2=coords[i+1][1],lo2=coords[i+1][0];
     const px=(lon-lo1)*kx,py=(lat-la1)*ky,dx=(lo2-lo1)*kx,dy=(la2-la1)*ky;
     const l2=dx*dx+dy*dy;
     let t=l2>0?(px*dx+py*dy)/l2:0;
     if(t<0)t=0;else if(t>1)t=1;
     const d=Math.hypot(px-dx*t,py-dy*t);
     const along=cum[i]+Math.sqrt(l2)*t;
     if(along<prevAlong-1)continue;
     if(d<=35){
      const sc=expAlong!=null?(Math.abs(along-expAlong)+d*2):(along-prevAlong+d*4);
      if(sc<closeScore){closeScore=sc;closeIdx=i;closeAlong=along;hasClose=true;}
     }
     const gSc=d+(expAlong!=null?Math.abs(along-expAlong)*0.05:0);
     if(d<bestD||(Math.abs(d-bestD)<1&&gSc<bestScore)){bestD=d;bestScore=gSc;bIdx=i;bAlong=along;}
    }
    const chosenIdx=hasClose?closeIdx:bIdx;
    const chosenAlong=hasClose?closeAlong:bAlong;
    out[s]=Math.min(total,Math.max(prevAlong,chosenAlong));
    minIdx=chosenIdx;
    prevAlong=out[s];
   }else{
    const nextA=expAlong!=null?Math.min(total,expAlong):prevAlong;
    out[s]=Math.max(prevAlong,nextA);
    prevAlong=out[s];
   }
  }
  return out;
 }
 function advanceStepIdx(stepIdx,steps,stepAlongM,routeTotalM,remLenM,posLat,posLon,onRoute){
  if(!Array.isArray(steps)||steps.length<=1)return 0;
  let idx=Math.max(0,Math.min(stepIdx||0,steps.length-1));
  const useAlong=onRoute&&Array.isArray(stepAlongM)&&stepAlongM.length===steps.length&&routeTotalM>0&&Number.isFinite(remLenM);
  if(useAlong){
   const progM=Math.max(0,routeTotalM-remLenM);
   while(idx+1<steps.length-1){
    const tgtAlong=stepAlongM[idx+1];
    const dAlong=tgtAlong-progM;
    if(dAlong<=20){idx++;continue;}
    const curSt=steps[idx+1],loc1=curSt&&curSt.maneuver&&curSt.maneuver.location;
    if(dAlong<=45&&loc1&&Number.isFinite(posLat)&&Number.isFinite(posLon)){
     const d1=Math.hypot((loc1[1]-posLat)*111132,(loc1[0]-posLon)*85000);
     if(d1<28){idx++;continue;}
    }
    break;
   }
   return idx;
  }
  while(idx+1<steps.length-1){
   const curSt=steps[idx+1],nxtSt=steps[idx+2];
   const loc1=curSt&&curSt.maneuver&&curSt.maneuver.location;
   const d1=(loc1&&Number.isFinite(posLat)&&Number.isFinite(posLon))?Math.hypot((loc1[1]-posLat)*111132,(loc1[0]-posLon)*85000):1e9;
   if(d1<30){idx++;continue;}
   const loc2=nxtSt&&nxtSt.maneuver&&nxtSt.maneuver.location;
   if(loc2&&Number.isFinite(posLat)&&Number.isFinite(posLon)){
    const d2=Math.hypot((loc2[1]-posLat)*111132,(loc2[0]-posLon)*85000);
    if(d2+25<d1&&d1>45){idx++;continue;}
   }
   break;
  }
  return idx;
 }
 function evalGpsStep(rawSpd,dtGps,stepM,acc,firstGps,hasPrev){
  const staleGps=dtGps>15&&(acc==null||acc<=60);
  let effSpd=rawSpd;
  if(effSpd==null&&!firstGps&&hasPrev&&dtGps>=0.4&&(dtGps<=15||staleGps)&&stepM>=4&&(acc==null||acc<=(staleGps?60:45))){
   const est=stepM/dtGps;
   if(est>=1.2&&est<=42)effSpd=est;
  }
  const moving=effSpd!=null?effSpd>=0.7:false;
  const rejectJump=!firstGps&&hasPrev&&!moving&&!staleGps&&stepM>18&&(acc==null||acc>15);
  return{effSpd,moving,staleGps,rejectJump};
 }
 function renderCameras(map,coords,onDone){
  clearCamMarkers();
  if(!coords||coords.length<2){if(onDone)onDone(0);return}
  let minLa=90,maxLa=-90,minLo=180,maxLo=-180;
  for(let i=0;i<coords.length;i++){
   const lo=coords[i][0],la=coords[i][1];
   if(la<minLa)minLa=la;if(la>maxLa)maxLa=la;
   if(lo<minLo)minLo=lo;if(lo>maxLo)maxLo=lo;
  }
  minLa-=0.002;maxLa+=0.002;minLo-=0.002;maxLo+=0.002;
  loadCams().then(cams=>{
   if(_map!==map||!_nav||!_nav.on)return;
   clearCamMarkers();
   let cnt=0;
   cams.forEach(c=>{
    const la=c[0],lo=c[1],spd=c[2]||0;
    if(la<minLa||la>maxLa||lo<minLo||lo>maxLo)return;
    if(distToRouteM(la,lo,coords)>65)return;
    cnt++;
    const el=document.createElement('div');
    el.className='mk-cam';
    el.textContent=spd?String(spd):'📷';
    const html='<b>📷 Камера скорости</b>'+(spd?'<br>Ограничение: <b>'+spd+' км/ч</b>':'');
    const pop=new maplibregl.Popup({offset:14,closeOnClick:true}).setHTML(html);
    _camMarkers.push(new maplibregl.Marker({element:el,anchor:'center'}).setLngLat([lo,la]).setPopup(pop).addTo(map));
   });
   if(onDone)onDone(cnt);
  });
 }
 function fmtDistM(m){
  if(!Number.isFinite(m)||m<0)return '0 м';
  if(m<1000)return (m<50?Math.round(m):Math.round(m/10)*10)+' м';
  return (m/1000).toFixed(1)+' км';
 }
 function calcBearing(la1,lo1,la2,lo2){
  const r=Math.PI/180,y=Math.sin((lo2-lo1)*r)*Math.cos(la2*r);
  const x=Math.cos(la1*r)*Math.sin(la2*r)-Math.sin(la1*r)*Math.cos(la2*r)*Math.cos((lo2-lo1)*r);
  return (Math.atan2(y,x)*180/Math.PI+360)%360;
 }
 function turnInfo(st){
  if(!st||!st.maneuver)return{txt:'Двигайтесь прямо',ic:'up'};
  const mn=st.maneuver,tp=mn.type||'',md=mn.modifier||'',nm=st.name?(' на '+st.name):'';
  if(tp==='arrive')return{txt:'Вы прибыли к точке',ic:'ok'};
  if(tp==='depart')return{txt:'Начните движение'+(st.name?' по '+st.name:''),ic:'up'};
  if(tp==='roundabout'||tp==='rotary')return{txt:'Круговое движение'+(mn.exit?' (съезд '+mn.exit+')':'')+nm,ic:'round'};
  if(md==='uturn')return{txt:'Развернитесь'+nm,ic:'uturn'};
  if(md==='sharp left')return{txt:'Резко налево'+nm,ic:'left'};
  if(md==='left')return{txt:'Поверните налево'+nm,ic:'left'};
  if(md==='slight left')return{txt:'Левее'+nm,ic:'sleft'};
  if(md==='sharp right')return{txt:'Резко направо'+nm,ic:'right'};
  if(md==='right')return{txt:'Поверните направо'+nm,ic:'right'};
  if(md==='slight right')return{txt:'Правее'+nm,ic:'sright'};
  return{txt:'Прямо'+(st.name?' по '+st.name:''),ic:'up'};
 }
 function turnSvg(ic){
  if(ic==='ok')return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#34d399" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
  if(ic==='left')return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5v5.5"/></svg>';
  if(ic==='right')return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14l5-5-5-5"/><path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5V20"/></svg>';
  if(ic==='sleft')return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M7 11V4h7"/><path d="M7 4l9 9v7"/></svg>';
  if(ic==='sright')return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M17 11V4h-7"/><path d="M17 4l-9 9v7"/></svg>';
  if(ic==='uturn')return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a5 5 0 0 1 0 10h-3"/></svg>';
  if(ic==='round')return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="14" r="5"/><path d="M12 9V3m-3 3l3-3 3 3"/></svg>';
  return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5m-6 6l6-6 6 6"/></svg>';
 }
 function stopNav(silent){
  const n=_nav;_nav=null;
  if(n){
   if(n.raf){try{cancelAnimationFrame(n.raf)}catch(e){}}
   if(n.watchId!=null&&navigator.geolocation){try{navigator.geolocation.clearWatch(n.watchId)}catch(e){}}
   if(n.ctrl){try{n.ctrl.abort()}catch(e){}}
   if(n.wl){try{n.wl.release()}catch(e){}n.wl=null}
   if(n.onMapMove&&_map){try{_map.off('move',n.onMapMove)}catch(e){}}
   if(n.onVis){try{document.removeEventListener('visibilitychange',n.onVis)}catch(e){}}
   if(n.mk){try{n.mk.remove()}catch(e){}}
   if(n.drvEl){try{n.drvEl.remove()}catch(e){}}
  }
  const m=g('mapM');if(m)m.classList.remove('nav');
  const cb=g('navCenter');if(cb)cb.classList.remove('show');
  const nh=g('navHud');if(nh)nh.classList.remove('soon','now');
  if(!silent&&_map){
   try{if(_map.getSource('route-head-src'))_map.getSource('route-head-src').setData({type:'Feature',geometry:{type:'LineString',coordinates:[]}})}catch(e){}
   if(typeof _resetView==='function')_resetView(true);
   else _map.easeTo({pitch:0,bearing:0,padding:{top:0,bottom:0,left:0,right:0},duration:350});
  }
 }
 let _resetView=null,_mapRO=null,_mapBackTm=null;
 function closeMap(src){
  stopNav(true);
  clearCamMarkers();
  _tok++;_fit=null;_resetView=null;_startNavFn=null;
  if(_mapBackTm){clearTimeout(_mapBackTm);_mapBackTm=null}
  if(_mapRO){try{_mapRO.disconnect()}catch(e){}_mapRO=null}
  if(_routeCtrl){try{_routeCtrl.abort()}catch(e){}_routeCtrl=null}
  if(src!=='pop'){try{if(history.state&&history.state.map){const t=_tok;_mapBackTm=setTimeout(()=>{_mapBackTm=null;if(_tok===t&&history.state&&history.state.map)history.back()},0)}}catch(e){}}
  if(_map){try{_map.remove()}catch(e){}_map=null}
  const m=g('mapM');if(m)m.classList.remove('open');
  lock(false);
 }
 function mkEl(cls,label){
  const el=document.createElement('div');
  el.className='mk '+cls;
  el.textContent=label;
  return el;
 }
 async function openMap(){
  if(window.checkUserPerm&&!checkUserPerm('route_map'))return;
  const cur=(window.CUR||[]).map((x,idx)=>Object.assign({},x,{_origIdx:idx})).filter(x=>!x.done);
  if(!cur||!cur.length){window.toast&&toast('Сначала постройте маршрут','err');return}
  let sv={};try{sv=JSON.parse(localStorage.getItem('R_SAVE')||'{}')||{}}catch(e){}
  const start=sv.startPt&&typeof sv.startPt.lat==='number'&&Number.isFinite(sv.startPt.lat)&&typeof sv.startPt.lon==='number'&&Number.isFinite(sv.startPt.lon)?sv.startPt:null;
  const m=ensureModal(),tok=++_tok;
  if(_mapBackTm){clearTimeout(_mapBackTm);_mapBackTm=null}
  m.classList.add('open');lock(true);try{if(!(history.state&&history.state.map))history.pushState({map:1},'')}catch(e){}
  g('mapInfo').textContent='Загружаю карту...';
  try{await loadMapLibre()}catch(e){
   if(tok!==_tok)return;
   closeMap();window.toast&&toast('Не удалось загрузить карту. Проверьте интернет','err');return;
  }
  if(tok!==_tok)return;
  draw(cur,start,sv,tok);
 }
 function draw(cur,start,sv,tok){
  stopNav(true);
  clearCamMarkers();
  if(_mapRO){try{_mapRO.disconnect()}catch(e){}_mapRO=null}
  if(_routeCtrl){try{_routeCtrl.abort()}catch(e){}_routeCtrl=null}
  if(_map){try{_map.remove()}catch(e){}_map=null}
  const box=g('mapBox');box.innerHTML='';
  const ll=[];let bad=0;
  const markers=[];
  if(start){
   ll.push([start.lon,start.lat]);
   markers.push({lngLat:[start.lon,start.lat],cls:'me',lbl:'Вы',html:'<b>Вы здесь</b><br>Старт маршрута'});
  }
  cur.forEach((it,k)=>{
   const lat=+it.lat,lon=+it.lon;
   if(!Number.isFinite(lat)||!Number.isFinite(lon))return;
   const name=String(it.name),base=name.indexOf('🏁')===0,inex=name.indexOf('📍')>=0;
   if(inex)bad++;
   ll.push([lon,lat]);
   let h='<b data-no-i18n="1">'+esc(name)+'</b>';
   if(it.sub)h+='<br><span data-no-i18n="1">'+esc(it.sub)+'</span>';
   if(inex)h+='<br><span style="color:#fbbf24">⚠️ Неточный адрес: Яндекс нашёл только район или город</span>';
   h+='<div class="mp-acts"><button type="button" class="mp-nav-in" data-cidx="'+k+'"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>Навигация</button><a class="mp-nav" href="yandexnavi://build_route_on_map?lat_to='+lat+'&lon_to='+lon+'">Я.Нав</a>'+(base?'':'<button type="button" class="mp-done" data-oidx="'+it._origIdx+'"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>Готово</button>')+'</div>';
   markers.push({lngLat:[lon,lat],cls:base?'base':inex?'bad':'ok',lbl:base?'🏁':String(k+1),html:h});
  });

  const bounds=new maplibregl.LngLatBounds();
  ll.forEach(pt=>bounds.extend(pt));
  const map=new maplibregl.Map({
   container:box,
   style:STYLE_PRIMARY,
   center:ll[0]||[44.514271,40.120847],
   zoom:12,
   maxZoom:19,
   maxParallelImageRequests:6,
   fadeDuration:0,
   refreshExpiredTiles:false,
   pitchWithRotate:true,
   dragRotate:true,
   touchZoomRotate:true,
   attributionControl:{compact:true}
  });
  _map=map;

  let isSat=getSat();
  const satBtn=document.createElement('button');
  satBtn.type='button';
  satBtn.id='mapSatBtn';
  satBtn.className='map-sat'+(isSat?' on':'');
  const syncSatBtn=()=>{
   satBtn.classList.toggle('on',isSat);
   satBtn.textContent=isSat?'🛰️ Спутник':'🗺️ Схема';
  };
  syncSatBtn();
  box.appendChild(satBtn);

  const navPad=()=>{
   const h=(map.getContainer&&map.getContainer().clientHeight)||window.innerHeight||700;
   return{top:Math.round(h*0.48),bottom:24,left:0,right:0};
  };
  const navZoom=n=>{
   const spd=(n&&n.spd)||0;
   const t=Math.max(0,Math.min(1,(spd-10)/55));
   const base=18.3-t*1.4;
   return Math.max(14.5,Math.min(19.2,base+((n&&n.zoomBias)||0)));
  };
  const hud=document.createElement('div');hud.id='navHud';hud.className='nav-hud';box.appendChild(hud);
  const exitBtn=document.createElement('button');exitBtn.type='button';exitBtn.id='navExit';exitBtn.className='nav-exit';exitBtn.setAttribute('aria-label','Выйти из навигации');exitBtn.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg>';box.appendChild(exitBtn);
  exitBtn.onclick=()=>stopNav();
  const zWrap=document.createElement('div');zWrap.className='nav-zoom';
  const zIn=document.createElement('button');zIn.type='button';zIn.textContent='+';zIn.setAttribute('aria-label','Приблизить');
  const zOut=document.createElement('button');zOut.type='button';zOut.textContent='−';zOut.setAttribute('aria-label','Отдалить');
  const adjZoom=d=>{
   if(!_nav||!_nav.on)return;
   _nav.zoomBias=Math.max(-2.0,Math.min(1.8,((_nav.zoomBias||0)+d)));
   if(!_nav.follow){
    map.zoomTo(Math.max(12,Math.min(19.5,map.getZoom()+d)),{duration:220});
   }
  };
  zIn.onclick=()=>adjZoom(0.6);
  zOut.onclick=()=>adjZoom(-0.6);
  zWrap.appendChild(zIn);zWrap.appendChild(zOut);box.appendChild(zWrap);
  const cBtn=document.createElement('button');cBtn.type='button';cBtn.id='navCenter';cBtn.className='nav-center';cBtn.textContent='⌖ Центр';box.appendChild(cBtn);
  cBtn.onclick=()=>{if(_nav&&_nav.on){_nav.follow=true;cBtn.classList.remove('show');const cp=_nav.visPos||_nav.lastPos;const cb=_nav.camBrg!=null?_nav.camBrg:(_nav.visBrg!=null?_nav.visBrg:(_nav.bearing||0));const nz=navZoom(_nav);_nav.visZoom=nz;if(cp){_nav.centeringUntil=performance.now()+360;_map.easeTo({center:[cp.lon,cp.lat],zoom:nz,pitch:58,bearing:cb,padding:navPad(),duration:350})}}};
  map.on('dragstart',()=>{if(_nav&&_nav.on&&_nav.follow){_nav.follow=false;cBtn.classList.add('show')}});

  _fit=(resetOrient)=>{
   if(_map!==map||!ll.length)return;
   const reset=resetOrient===true;
   if(ll.length===1){
    const o={center:ll[0],zoom:15,duration:350};
    if(reset){o.pitch=0;o.bearing=0;o.padding={top:0,bottom:0,left:0,right:0};}
    map.easeTo(o);
   }else{
    map.fitBounds(bounds,{padding:46,maxZoom:16,bearing:reset?0:map.getBearing(),pitch:reset?0:map.getPitch(),duration:350});
   }
  };
  if(ll.length>1)map.fitBounds(bounds,{padding:46,maxZoom:16,duration:0});
  else if(ll.length===1)map.jumpTo({center:ll[0],zoom:15});

  box.onclick=ev=>{
   const nb=ev.target.closest&&ev.target.closest('.mp-nav-in');
   if(nb){
    const ci=+nb.dataset.cidx;
    if(cur[ci]&&typeof _startNavFn==='function'){
     box.querySelectorAll('.maplibregl-popup').forEach(p=>p.remove());
     _startNavFn(cur[ci]);
    }
    return;
   }
   const db=ev.target.closest&&ev.target.closest('.mp-done');
   if(!db)return;
   const oi=+db.dataset.oidx;
   if(typeof window.toggleDone==='function')window.toggleDone(oi);
   const nx=(window.CUR||[]).map((x,idx)=>Object.assign({},x,{_origIdx:idx})).filter(x=>!x.done);
   if(!nx.length){closeMap();return}
   let sv2={};try{sv2=JSON.parse(localStorage.getItem('R_SAVE')||'{}')||{}}catch(e){}
   draw(nx,start,sv2,++_tok);
  };
  markers.forEach(mk=>{
   const pop=new maplibregl.Popup({offset:18,closeOnClick:true}).setHTML(mk.html);
   new maplibregl.Marker({element:mkEl(mk.cls,mk.lbl),anchor:'center'}).setLngLat(mk.lngLat).setPopup(pop).addTo(map);
  });

  let routeCoords=ll.slice(),routeDashed=true,styleReady=false,failCount=0,origMeta=[],hasSym=false;
  const schemeRoadColor=id=>{
   if(/rail_hatching/.test(id))return'#1D2432';
   if(/rail/.test(id))return'#2E3749';
   if(/casing/.test(id)){
    if(/^tunnel_/.test(id))return'#3B465D';
    if(/service_track|path_pedestrian/.test(id))return'#3D485E';
    if(/minor|street/.test(id)||(/link/.test(id)&&!/motorway_link/.test(id)))return'#4B5973';
    if(/secondary_tertiary/.test(id))return'#51607D';
    return'#586987';
   }
   if(/^tunnel_/.test(id))return'#2A3345';
   if(/path_pedestrian/.test(id))return'#293244';
   if(/service_track/.test(id))return'#2F384A';
   if(/minor|bridge_street/.test(id))return'#343E52';
   if(/link/.test(id)&&!/motorway_link/.test(id))return'#364156';
   if(/secondary_tertiary/.test(id))return'#384359';
   return'#3E4A63';
  };
  const applyYandexSchemeBase=()=>{
   if(_map!==map)return;
   const setP=(id,prop,val)=>{if(!map.getLayer(id))return;try{map.setPaintProperty(id,prop,val)}catch(e){}};
   setP('background','background-color','#1D2432');
   setP('park','fill-color','#1F332D');
   setP('park','fill-opacity',0.85);
   setP('park','fill-outline-color','#264037');
   setP('park_outline','line-color','#264037');
   setP('landcover_wood','fill-color','#1F332D');
   setP('landcover_wood','fill-opacity',0.8);
   setP('landcover_grass','fill-color','#1F332D');
   setP('landcover_grass','fill-opacity',0.8);
   setP('landuse_residential','fill-color','#232B3B');
   setP('landuse_pitch','fill-color','#1F2F2B');
   setP('landuse_track','fill-color','#1F2F2B');
   setP('landuse_cemetery','fill-color','#202837');
   setP('landuse_hospital','fill-color','#202837');
   setP('landuse_school','fill-color','#202837');
   setP('landcover_sand','fill-color','#242B38');
   setP('landcover_ice','fill-color','#263244');
   setP('aeroway_fill','fill-color','#212938');
   setP('aeroway_fill','fill-opacity',0.85);
   setP('aeroway_runway','line-color','#323D52');
   setP('aeroway_taxiway','line-color','#323D52');
   setP('water','fill-color','#132238');
   setP('waterway_river','line-color','#132238');
   setP('waterway_other','line-color','#132238');
   setP('waterway_tunnel','line-color','#132238');
   setP('building','fill-color','#2B3446');
   setP('building','fill-outline-color','#3A465E');
   setP('boundary_2','line-color','#475569');
   setP('boundary_3','line-color','#475569');
   setP('boundary_disputed','line-color','#475569');
  };
  const boostMapLabels=sat=>{
   if(_map!==map)return;
   const tc=sat?'#ffffff':'#E6EDF5';
   const hc=sat?'#0f172a':'#1D2432';
   const hw=sat?1.5:1.7;
   const lng=((typeof window.getLang==='function'?window.getLang():'')||(function(){try{return localStorage.getItem('LANG')}catch(e){return ''}})()||'ru');
   const nameExpr=lng==='hy'
    ?['coalesce',['get','name:hy'],['get','name:arm'],['get','name'],['get','name:ru'],['get','name_en']]
    :lng==='en'
    ?['coalesce',['get','name:en'],['get','name_en'],['get','name'],['get','name:ru'],['get','name:hy']]
    :['coalesce',['get','name:ru'],['get','name'],['get','name:hy'],['get','name_en']];
   origMeta.forEach(l=>{
    if(l.type!=='symbol'||!map.getLayer(l.id)||l.id==='sat-housenum')return;
    if(/oneway|one_way|arrow/i.test(l.id)){
     try{map.setPaintProperty(l.id,'icon-opacity',sat?0.7:0.45)}catch(e){}
     return;
    }
    if(/shield|housenum|ref|number/i.test(l.id))return;
    const isPoi=/^poi_/.test(l.id);
    try{
     if(map.getLayoutProperty(l.id,'text-field')!==undefined){
      map.setLayoutProperty(l.id,'text-field',nameExpr);
     }
     if(isPoi){
      map.setPaintProperty(l.id,'icon-opacity',sat?0.9:0.78);
     }
     if(map.getPaintProperty(l.id,'text-color')!==undefined){
      map.setPaintProperty(l.id,'text-color',isPoi?(sat?'#e2e8f0':'#B4C0D4'):tc);
      map.setPaintProperty(l.id,'text-halo-color',isPoi?(sat?'#0f172a':'#1B222F'):hc);
      map.setPaintProperty(l.id,'text-halo-width',isPoi?(sat?1.4:1.4):hw);
      map.setPaintProperty(l.id,'text-halo-blur',0.4);
     }
    }catch(e){}
   });
   if(map.getLayer('sat-housenum')){
    try{
     map.setPaintProperty('sat-housenum','text-color',sat?'#f8fafc':'#98A3B5');
     map.setPaintProperty('sat-housenum','text-halo-color',sat?'#0f172a':'#1D2432');
     map.setLayoutProperty('sat-housenum','text-size',sat?11:11.5);
    }catch(e){}
   }
  };
  const applySat=sat=>{
   if(_map!==map||!map.getLayer('sat-layer'))return;
   if(!hasSym){
    map.setLayoutProperty('sat-layer','visibility','visible');
    return;
   }
   map.setLayoutProperty('sat-layer','visibility',sat?'visible':'none');
   origMeta.forEach(l=>{
    if(!map.getLayer(l.id))return;
    let v=l.vis;
    const isRoad=/^(road_|bridge_|tunnel_|highway_)/.test(l.id)&&!/rail|one_way|area_pattern/.test(l.id);
    const isRail=/rail/.test(l.id)&&!/one_way|area_pattern/.test(l.id);
    const hideInScheme=/^(natural_earth|landcover_wetland|road_area_pattern|building-3d)$/.test(l.id);
    if(l.type==='symbol'&&/shield|motorway/i.test(l.id)){
     v='none';
    }else if(sat){
     if(l.type==='symbol')v=l.vis;
     else if(l.type==='line'&&(isRoad||/admin|boundary/i.test(l.id)))v=l.vis;
     else v='none';
    }else if(hideInScheme){
     v='none';
    }
    try{
     map.setLayoutProperty(l.id,'visibility',v);
     if(l.type==='line'&&(isRoad||isRail)){
      if(sat&&isRoad){
       const isCasing=/casing/i.test(l.id);
       const isMinor=/minor|service|path/i.test(l.id);
       map.setPaintProperty(l.id,'line-color',isCasing?'rgba(15,23,42,0.75)':isMinor?'rgba(226,232,240,0.62)':'rgba(254,240,138,0.72)');
      }else if(!sat){
       map.setPaintProperty(l.id,'line-color',schemeRoadColor(l.id));
      }
     }
    }catch(e){}
   });
   boostMapLabels(sat);
  };
  satBtn.onclick=()=>{
   isSat=!isSat;
   setSat(isSat);
   syncSatBtn();
   applySat(isSat);
  };

   const onKentronClick=e=>{
    new maplibregl.Popup().setLngLat(e.lngLat).setHTML('<b>⛔ Зона Кентрон</b><br>Въезд грузовым машинам до 21:00 запрещён').addTo(map);
   };
   const onSaralanjClick=e=>{
    new maplibregl.Popup().setLngLat(e.lngLat).setHTML('<b>⛔ Дорога Сараландж</b><br>Камеры штрафа для грузовых днём (до 21:00)').addTo(map);
   };
   const setupLayers=()=>{
    if(_map!==map)return;
    styleReady=true;
    const stObj=map.getStyle();
    const layers=(stObj&&stObj.layers)?stObj.layers.slice():[];
    const own=new Set(['sat-layer','sat-housenum','kentron-fill','kentron-line','saralanj-glow','saralanj-line','route-glow','route-dash','route-solid','route-head-glow','route-head-dash','route-head-solid']);
    origMeta=layers.filter(l=>!own.has(l.id)).map(l=>({id:l.id,type:l.type,vis:(l.layout&&l.layout.visibility)||'visible',color:(l.paint&&l.paint['line-color'])!==undefined?l.paint['line-color']:undefined}));
    const sym=layers.find(l=>l.type==='symbol');
    const firstSymId=sym?sym.id:undefined;
    const firstVec=layers.find(l=>l.type!=='background'&&l.type!=='raster');
    const satBeforeId=firstVec?firstVec.id:firstSymId;
    hasSym=!!firstSymId;
    let routeBeforeId;
    for(let i=layers.length-1;i>=0;i--){
     if(layers[i].type==='line'){routeBeforeId=layers[i+1]?layers[i+1].id:undefined;break;}
    }
    if(!routeBeforeId)routeBeforeId=firstSymId;

    if(!map.getSource('sat-src')){
     map.addSource('sat-src',{type:'raster',tiles:[SAT_URL],tileSize:256,maxzoom:18,attribution:'Tiles © Esri'});
     map.addLayer({id:'sat-layer',type:'raster',source:'sat-src',layout:{visibility:isSat?'visible':'none'}},satBeforeId);
    }
    if(map.getSource('openmaptiles')&&!map.getLayer('sat-housenum')){
     try{
      const symText=layers.find(l=>l.type==='symbol'&&/name|label/i.test(l.id)&&l.layout&&l.layout['text-font'])||layers.find(l=>l.type==='symbol'&&l.layout&&l.layout['text-font']);
      if(symText){
       const lay={id:'sat-housenum',type:'symbol',source:'openmaptiles','source-layer':'housenumber',minzoom:15,layout:{'text-field':['get','housenumber'],'text-size':11,'text-font':symText.layout['text-font'],visibility:'visible'},paint:{'text-color':'#f8fafc','text-halo-color':'#0f172a','text-halo-width':1.4}};
       map.addLayer(lay);
      }
     }catch(e){}
    }
    if(typeof KENTRON_POLY!=='undefined'&&typeof getShift==='function'&&getShift()==='day'&&!map.getSource('kentron-src')){
     const ring=KENTRON_POLY.map(p=>[p[1],p[0]]);
     ring.push(ring[0]);
     map.addSource('kentron-src',{type:'geojson',data:{type:'Feature',geometry:{type:'Polygon',coordinates:[ring]}}});
     map.addLayer({id:'kentron-fill',type:'fill',source:'kentron-src',paint:{'fill-color':'#ef4444','fill-opacity':0.16}},routeBeforeId);
     map.addLayer({id:'kentron-line',type:'line',source:'kentron-src',paint:{'line-color':'#ef4444','line-width':2.2,'line-dasharray':[3,3]}},routeBeforeId);
     map.off('click','kentron-fill',onKentronClick);
     map.on('click','kentron-fill',onKentronClick);
    }
    if(typeof SARALANJ_LINE!=='undefined'&&SARALANJ_LINE.length>1&&typeof getShift==='function'&&getShift()==='day'&&!map.getSource('saralanj-src')){
     const sLine=SARALANJ_LINE.map(p=>[p[1],p[0]]);
     map.addSource('saralanj-src',{type:'geojson',data:{type:'Feature',geometry:{type:'LineString',coordinates:sLine}}});
     map.addLayer({id:'saralanj-glow',type:'line',source:'saralanj-src',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#ef4444','line-width':14,'line-opacity':0.28}},routeBeforeId);
     map.addLayer({id:'saralanj-line',type:'line',source:'saralanj-src',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#ef4444','line-width':3.2,'line-dasharray':[3,2]}},routeBeforeId);
     map.off('click','saralanj-glow',onSaralanjClick);
     map.on('click','saralanj-glow',onSaralanjClick);
    }
   if(!map.getSource('route-src')){
    map.addSource('route-src',{type:'geojson',data:{type:'Feature',geometry:{type:'LineString',coordinates:routeCoords}}});
    map.addLayer({id:'route-glow',type:'line',source:'route-src',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#065f46','line-width':['interpolate',['linear'],['zoom'],12,11,16,16,19,24],'line-opacity':0.78}},routeBeforeId);
    map.addLayer({id:'route-dash',type:'line',source:'route-src',layout:{'line-cap':'round','line-join':'round',visibility:routeDashed?'visible':'none'},paint:{'line-color':'#4ade80','line-width':['interpolate',['linear'],['zoom'],12,5.5,16,8,19,12],'line-opacity':0.98,'line-dasharray':[2,2]}},routeBeforeId);
    map.addLayer({id:'route-solid',type:'line',source:'route-src',layout:{'line-cap':'round','line-join':'round',visibility:routeDashed?'none':'visible'},paint:{'line-color':'#22c55e','line-width':['interpolate',['linear'],['zoom'],12,6.5,16,10,19,16],'line-opacity':1}},routeBeforeId);
   }
   if(!map.getSource('route-head-src')){
    map.addSource('route-head-src',{type:'geojson',data:{type:'Feature',geometry:{type:'LineString',coordinates:[]}}});
    map.addLayer({id:'route-head-glow',type:'line',source:'route-head-src',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#065f46','line-width':['interpolate',['linear'],['zoom'],12,11,16,16,19,24],'line-opacity':0.78}},routeBeforeId);
    map.addLayer({id:'route-head-dash',type:'line',source:'route-head-src',layout:{'line-cap':'round','line-join':'round',visibility:routeDashed?'visible':'none'},paint:{'line-color':'#4ade80','line-width':['interpolate',['linear'],['zoom'],12,5.5,16,8,19,12],'line-opacity':0.98,'line-dasharray':[2,2]}},routeBeforeId);
    map.addLayer({id:'route-head-solid',type:'line',source:'route-head-src',layout:{'line-cap':'round','line-join':'round',visibility:routeDashed?'none':'visible'},paint:{'line-color':'#22c55e','line-width':['interpolate',['linear'],['zoom'],12,6.5,16,10,19,16],'line-opacity':1}},routeBeforeId);
   }
   satBtn.style.display=hasSym?'':'none';
   applyYandexSchemeBase();
   applySat(hasSym?isSat:true);
  };
  map.on('style.load',setupLayers);
  map.on('error',ev=>{
   if(ev&&ev.sourceId==='sat-src')return;
   if(!styleReady&&_map===map){
    failCount++;
    try{
     if(failCount===1)map.setStyle({version:8,sources:{'sat-src':{type:'raster',tiles:[SAT_URL],tileSize:256,maxzoom:18}},layers:[{id:'sat-layer',type:'raster',source:'sat-src'}]});
    }catch(e){}
   }
  });
  setTimeout(()=>{if(_map===map){map.resize();if(!(_nav&&_nav.on)&&ll.length>1)map.fitBounds(bounds,{padding:46,maxZoom:16,duration:0})}},160);
  if(typeof ResizeObserver!=='undefined'&&box){_mapRO=new ResizeObserver(()=>{if(_map===map)map.resize()});_mapRO.observe(box);}

  let note='Линия по прямой (загружаю дороги...)',_camCount=0;
  const setRouteLine=(c,dashed)=>{
   routeCoords=c;routeDashed=!!dashed;
   if(styleReady&&map.getSource('route-src')){
    map.getSource('route-src').setData({type:'Feature',geometry:{type:'LineString',coordinates:c}});
    if(map.getSource('route-head-src'))map.getSource('route-head-src').setData({type:'Feature',geometry:{type:'LineString',coordinates:[]}});
    if(_nav)_nav.lastTailHead=null;
    if(map.getLayer('route-dash'))map.setLayoutProperty('route-dash','visibility',dashed?'visible':'none');
    if(map.getLayer('route-solid'))map.setLayoutProperty('route-solid','visibility',dashed?'none':'visible');
    if(map.getLayer('route-head-dash'))map.setLayoutProperty('route-head-dash','visibility',dashed?'visible':'none');
    if(map.getLayer('route-head-solid'))map.setLayoutProperty('route-head-solid','visibility',dashed?'none':'visible');
   }
  };
  let _overviewCoords=ll.slice(),_overviewDashed=true;
  _resetView=(resetOrient)=>{
   clearCamMarkers();
   _camCount=0;
   setRouteLine(_overviewCoords,_overviewDashed);
   info();
   if(_fit)_fit(resetOrient);
  };
  function info(){
   const gi=g('mapInfo');if(!gi)return;
   if(_nav&&_nav.on){
    const n=_nav;
    const remKm=n.remD>=1000?(n.remD/1000).toFixed(1)+' км':Math.round(n.remD||0)+' м';
    const remMin=Math.max(1,Math.round((n.remT||0)/60))+' мин';
    let h='<div class="nav-grid">';
    h+='<div class="nav-card spd"><div class="nav-card-v">'+(n.spd||0)+' км/ч</div><div class="nav-card-l">Скорость</div></div>';
    h+='<div class="nav-card km"><div class="nav-card-v">'+remKm+'</div><div class="nav-card-l">Осталось</div></div>';
    h+='<div class="nav-card tm"><div class="nav-card-v">'+remMin+'</div><div class="nav-card-l">В пути</div></div>';
    if(_camCount)h+='<div class="nav-card cam"><div class="nav-card-v">📷 '+_camCount+'</div><div class="nav-card-l">Камеры</div></div>';
    h+='</div>';
    if(gi._navHtml!==h){gi._navHtml=h;gi.innerHTML=h;}
    return;
   }
   gi._navHtml='';
   let h='<div class="map-stats"><span class="map-pill">Точек: <b>'+cur.length+'</b></span>';
   if(sv.totT&&typeof fmtT==='function')h+='<span class="map-pill tm">Время: <b>'+fmtT(sv.totT)+'</b></span>';
   if(sv.totD)h+='<span class="map-pill km">Путь: <b>'+Math.round(sv.totD/1000)+' км</b></span>';
   h+='</div><div class="map-note"><i></i><span>'+esc(note)+'</span></div>';
   if(bad)h+='<div class="w">⚠️ Неточных адресов: '+bad+' (жёлтые маркеры). Маршрут приведёт в центр района, уточните улицу и дом.</div>';
   if(cur.length)h+='<button type="button" class="map-nav-go" id="mapNavGo"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg><span>Начать навигацию</span></button>';
   gi.innerHTML=h;
   const ng=g('mapNavGo');
   if(ng)ng.onclick=()=>startNav(cur[0]);
  }
  const isDay=typeof getShift==='function'&&getShift()==='day';
  const fetchNavRoute=async(fromPt,toPt,signal)=>{
   if(window.ZoneService&&ZoneService.fetchSafeRoute){
    return await ZoneService.fetchSafeRoute(fromPt,toPt,isDay,signal,true);
   }
   const c=fromPt.lon+','+fromPt.lat+';'+toPt.lon+','+toPt.lat;
   const runOsrm=useBrg=>{
    const hasBrg=useBrg&&Number.isFinite(fromPt.bearing);
    const q='?overview=full&geometries=geojson&steps=true'+(hasBrg?'&bearings='+(((Math.round(fromPt.bearing)%360)+360)%360)+',45;':'');
    const one=u=>{
     const ctrl=typeof AbortController!=='undefined'?new AbortController():null;
     const onExt=()=>ctrl&&ctrl.abort();
     if(signal&&ctrl){if(signal.aborted)ctrl.abort();else signal.addEventListener('abort',onExt,{once:true})}
     const tid=ctrl?setTimeout(()=>ctrl.abort(),7000):null;
     return fetch(u+c+q,ctrl?{signal:ctrl.signal}:undefined).finally(()=>{if(tid)clearTimeout(tid);if(signal)signal.removeEventListener('abort',onExt)}).then(r=>{if(!r.ok)throw 0;return r.json()}).then(j=>{const r0=j&&j.routes&&j.routes[0];if(!r0||!r0.geometry)throw 0;return r0});
    };
    return one('https://router.project-osrm.org/route/v1/driving/').catch(e=>{if(signal&&signal.aborted)throw e;return one('https://routing.openstreetmap.de/routed-car/route/v1/driving/')}).catch(e=>{if((signal&&signal.aborted)||!hasBrg)throw e;return runOsrm(false)});
   };
   return runOsrm(true);
  };
  const updHud=()=>{
   if(!_nav||!_nav.on)return;
   const n=_nav,st=n.steps[n.stepIdx]||n.steps[n.steps.length-1];
   const dToTgt=n.lastPos?Math.hypot((n.target.lat-n.lastPos.lat)*111132,(n.target.lon-n.lastPos.lon)*85000):Infinity;
   if(n.lastPos&&dToTgt<35){
    hud.classList.remove('soon','now');
    const hh='<div class="nav-hud-ic">'+turnSvg('ok')+'</div><div class="nav-hud-d">✓</div>';
    if(hud._html!==hh){hud._html=hh;hud.innerHTML=hh;}
    return;
   }
   const showIdx=n.stepIdx+1<n.steps.length?n.stepIdx+1:n.stepIdx;
   const showSt=n.steps[showIdx]||st;
   let dStep=0;
   if(n.onRoute&&Array.isArray(n.stepAlongM)&&n.stepAlongM[showIdx]!=null&&n.routeTotalM>0&&n.coords.length>=2){
    const curLen=routeLenM(n.coords);
    dStep=Math.max(0,n.stepAlongM[showIdx]-(n.routeTotalM-curLen));
   }else if(showSt&&showSt.maneuver&&showSt.maneuver.location&&n.lastPos){
    const loc=showSt.maneuver.location;
    dStep=n.coords.length>=2?routeDistTo(loc[1],loc[0],n.coords):Math.hypot((loc[1]-n.lastPos.lat)*111132,(loc[0]-n.lastPos.lon)*85000);
   }else if(n.lastPos&&Number.isFinite(dToTgt)){
    dStep=dToTgt;
   }
   hud.classList.toggle('soon',dStep>0&&dStep<=150);
   hud.classList.toggle('now',dStep>0&&dStep<=50);
   const sti=turnInfo(showSt);
   const dTxt=(!n.lastPos&&!n.steps.length)?'...':fmtDistM(dStep);
   const hh='<div class="nav-hud-ic">'+turnSvg(sti.ic)+'</div><div class="nav-hud-d">'+dTxt+'</div>';
   if(hud._html!==hh){hud._html=hh;hud.innerHTML=hh;}
  };
  const buildNavPath=async(fromPt,n)=>{
   if(!_nav||_nav!==n||_map!==map)return;
   n.rerouting=true;n.lastReroute=Date.now();
   if(n.ctrl){try{n.ctrl.abort()}catch(e){}}
   const myCtrl=typeof AbortController!=='undefined'?new AbortController():null;
   n.ctrl=myCtrl;
   try{
    const r0=await fetchNavRoute(fromPt,{lat:+n.target.lat,lon:+n.target.lon},myCtrl?myCtrl.signal:undefined);
    if(_nav!==n||_map!==map||n.ctrl!==myCtrl)return;
    const rc=r0&&r0.geometry&&r0.geometry.coordinates;
    if(rc&&rc.length){
     n.coords=rc;
     const geomLen=routeLenM(rc);
     n.routeTotalM=geomLen;
     n.remD=r0.distance||geomLen;
     n.remT=r0.duration||Math.round(n.remD/11);
     n.origD=n.remD;n.origT=n.remT;
     n.steps=(r0.legs||[]).flatMap(lg=>lg.steps||[]);
     n.stepAlongM=mapStepsToRoute(n.steps,rc);
     n.stepIdx=0;
     if(!n.hasHeading&&rc.length>=2){
      n.bearing=calcBearing(rc[0][1],rc[0][0],rc[1][1],rc[1][0]);
      n.tgtBrg=n.bearing;
      if(!n.hasGps){n.visBrg=n.bearing;n.camBrg=n.bearing;}
      if(n.follow&&n.lastPos){n.centeringUntil=performance.now()+360;map.easeTo({center:[n.lastPos.lon,n.lastPos.lat],zoom:navZoom(n),pitch:58,bearing:n.bearing,padding:navPad(),duration:350})}
     }
     setRouteLine(rc,false);
     renderCameras(map,rc,cnt=>{_camCount=cnt;info()});
     updHud();info();
    }
   }catch(e){
    if(n.ctrl!==myCtrl)return;
    if(!e||e.name!=='AbortError'){
     n.lastReroute=Date.now()+4500;
     if(!n.lastNetErr||Date.now()-n.lastNetErr>20000){
      n.lastNetErr=Date.now();
      window.toast&&toast('Нет связи для перестроения маршрута','err');
     }
    }
   }finally{if(n.ctrl===myCtrl)n.rerouting=false}
  };
  const startNav=target=>{
   if(!target||!Number.isFinite(+target.lat)||!Number.isFinite(+target.lon))return;
   if(!navigator.geolocation){window.toast&&toast('Геолокация не поддерживается','err');return}
   stopNav(true);
   const drvEl=document.createElement('div');
   drvEl.className='mk-drv';
   drvEl.innerHTML='<svg viewBox="0 0 36 36"><path d="M18 3L31 30L18 24.5L5 30Z" fill="#fde047" stroke="#78350f" stroke-width="1.6" stroke-linejoin="round"/><path d="M18 3L31 30L18 24.5Z" fill="#f59e0b"/><path d="M18 24.5L31 30L18 28L5 30Z" fill="#b45309"/></svg>';
   const initPos=start?{lat:start.lat,lon:start.lon}:{lat:+target.lat,lon:+target.lon};
   box.appendChild(drvEl);
   const n={on:true,watchId:null,ctrl:null,wl:null,mk:null,drvEl:drvEl,onMapMove:null,onVis:null,target:target,follow:true,onRoute:false,steps:[],stepAlongM:[],routeTotalM:0,stepIdx:0,coords:[[initPos.lon,initPos.lat],[+target.lon,+target.lat]],remD:0,remT:0,origD:0,origT:0,lastPos:start?{lat:start.lat,lon:start.lon}:null,visPos:{lat:initPos.lat,lon:initPos.lon},tgtPos:{lat:initPos.lat,lon:initPos.lon},anchorPos:start?{lat:start.lat,lon:start.lon}:null,hasGps:false,hasHeading:false,lastReroute:0,rerouting:false,spd:0,rawSpdMs:0,bearing:0,visBrg:0,camBrg:0,tgtBrg:0,visZoom:18.3,lastGpsAt:0,lastHeadSyncAt:0,headNext:null,lastTailHead:null,centeringUntil:0,zoomBias:0};
   _nav=n;
   const syncDrvEl=()=>{
    if(_nav!==n||!drvEl)return;
    const nowMs=performance.now();
    let tr='';
    if(n.follow&&!(n.centeringUntil&&nowMs<n.centeringUntil)){
     const p=navPad(),h=box.clientHeight||window.innerHeight||700,w=box.clientWidth||window.innerWidth||360;
     const sx=w/2,sy=p.top+(h-p.top-p.bottom)/2;
     const rel=n.visBrg-n.camBrg;
     tr='translate3d('+sx.toFixed(1)+'px,'+sy.toFixed(1)+'px,0) translate(-50%,-50%) perspective(520px) rotateX(55deg) rotateZ('+rel.toFixed(2)+'deg)';
    }else{
     const pt=map.project([n.visPos.lon,n.visPos.lat]);
     const rel=n.visBrg-map.getBearing();
     const pit=map.getPitch();
     tr='translate3d('+pt.x.toFixed(1)+'px,'+pt.y.toFixed(1)+'px,0) translate(-50%,-50%) perspective(520px) rotateX('+pit.toFixed(1)+'deg) rotateZ('+rel.toFixed(2)+'deg)';
    }
    if(drvEl._lastTr!==tr){drvEl._lastTr=tr;drvEl.style.transform=tr;}
   };
   n.onMapMove=()=>{if(_nav===n&&(!n.follow||(n.centeringUntil&&performance.now()<n.centeringUntil)))syncDrvEl()};
   map.on('move',n.onMapMove);
   const mEl=g('mapM');if(mEl)mEl.classList.add('nav');
   hud.classList.remove('soon','now');
   hud._html='<div class="nav-hud-ic">'+turnSvg('up')+'</div><div class="nav-hud-d">...</div>';
   hud.innerHTML=hud._html;
   info();
   const reqWakeLock=()=>{try{if(!document.hidden&&navigator.wakeLock&&navigator.wakeLock.request)navigator.wakeLock.request('screen').then(w=>{if(_nav===n){if(n.wl&&n.wl!==w){try{n.wl.release()}catch(e){}}n.wl=w;}else{try{w.release()}catch(e){}}}).catch(()=>{})}catch(e){}};
   reqWakeLock();
   n.onVis=()=>{if(_nav!==n)return;if(!document.hidden){reqWakeLock();prevT=performance.now();if(!n.raf)n.raf=requestAnimationFrame(tick)}};
   document.addEventListener('visibilitychange',n.onVis);
   if(n.lastPos){
    map.jumpTo({center:[n.lastPos.lon,n.lastPos.lat],zoom:navZoom(n),pitch:58,padding:navPad()});
    buildNavPath(n.lastPos,n);
   }
   syncDrvEl();
   let prevT=performance.now(),lastRenderLon=null,lastRenderLat=null,lastRenderBrg=null,lastRenderCamBrg=null,lastRenderZoom=null;
   const tick=now=>{
    if(_nav!==n||_map!==map){n.raf=0;return}
    if(document.hidden){n.raf=0;return}
    const dt=Math.min(80,Math.max(4,now-prevT));
    prevT=now;
    if(n.onRoute&&n.rawSpdMs>=0.8&&n.lastGpsAt>0&&(now-n.lastGpsAt)<2500&&n.coords.length>=2){
     const adv=advanceAlongRoute(n.tgtPos.lat,n.tgtPos.lon,n.coords,n.rawSpdMs*(dt/1000));
     if(adv){
      n.tgtPos.lat=adv.lat;n.tgtPos.lon=adv.lon;
      if(adv.bearing!=null)n.tgtBrg=adv.bearing;
     }
    }
    const aimLat=n.tgtPos.lat,aimLon=n.tgtPos.lon;
    const gapM=Math.hypot((aimLat-n.visPos.lat)*111132,(aimLon-n.visPos.lon)*85000);
    const tauPos=n.rawSpdMs<2.5?360:220;
    const aPos=gapM>120?1:(1-Math.exp(-dt/tauPos));
    n.visPos.lat+=(aimLat-n.visPos.lat)*aPos;
    n.visPos.lon+=(aimLon-n.visPos.lon)*aPos;
    const dBrg=((n.tgtBrg-n.visBrg+540)%360)-180;
    const tauBrg=n.rawSpdMs<2.5?360:220;
    const aBrg=1-Math.exp(-dt/tauBrg);
    n.visBrg=(n.visBrg+dBrg*aBrg+360)%360;
    const dCamBrg=((n.tgtBrg-n.camBrg+540)%360)-180;
    const tauCamBrg=n.rawSpdMs<2.5?460:320;
    let stepCam=dCamBrg*(1-Math.exp(-dt/tauCamBrg));
    const maxStepCam=(110*dt)/1000;
    if(Math.abs(stepCam)>maxStepCam)stepCam=Math.sign(stepCam)*maxStepCam;
    n.camBrg=(n.camBrg+stepCam+360)%360;
    const tz=navZoom(n);
    const aZoom=1-Math.exp(-dt/450);
    n.visZoom+=(tz-n.visZoom)*aZoom;
    const posMoved=lastRenderLon==null||Math.abs(n.visPos.lon-lastRenderLon)>0.0000005||Math.abs(n.visPos.lat-lastRenderLat)>0.0000005;
    const brgMoved=lastRenderBrg==null||Math.abs(((n.visBrg-lastRenderBrg+540)%360)-180)>0.04;
    const camBrgMoved=lastRenderCamBrg==null||Math.abs(((n.camBrg-lastRenderCamBrg+540)%360)-180)>0.03;
    const zoomMoved=lastRenderZoom==null||Math.abs(n.visZoom-lastRenderZoom)>0.0015;
    if(n.follow&&!(n.centeringUntil&&now<n.centeringUntil)&&(posMoved||camBrgMoved||zoomMoved)){
     map.jumpTo({center:[n.visPos.lon,n.visPos.lat],zoom:n.visZoom,pitch:58,bearing:n.camBrg,padding:navPad()});
     lastRenderCamBrg=n.camBrg;
     lastRenderZoom=n.visZoom;
    }
    if(posMoved||brgMoved||camBrgMoved){
     syncDrvEl();
     if(posMoved&&n.onRoute&&styleReady&&n.coords.length>=2){
      const visSnap=advanceAlongRoute(n.visPos.lat,n.visPos.lon,n.coords,0.01);
      const tail=visSnap?n.coords.slice(visSnap.idx+1):[];
      if(tail.length){
       n.headNext=tail[0];
       if(n.lastTailHead!==tail[0]){
        n.lastTailHead=tail[0];
        if(map.getSource('route-src')){
         map.getSource('route-src').setData({type:'Feature',geometry:{type:'LineString',coordinates:tail.length>=2?tail:[]}});
        }
       }
       if(map.getSource('route-head-src')){
        const vx=n.headNext[0]-n.visPos.lon,vy=n.headNext[1]-n.visPos.lat;
        const vl=Math.hypot(vx*85000,vy*111132);
        const back=vl>1?(3/vl):0;
        map.getSource('route-head-src').setData({type:'Feature',geometry:{type:'LineString',coordinates:[[n.visPos.lon-vx*back,n.visPos.lat-vy*back],n.headNext]}});
       }
      }
     }
     lastRenderLon=n.visPos.lon;lastRenderLat=n.visPos.lat;
     lastRenderBrg=n.visBrg;
    }
    n.raf=requestAnimationFrame(tick);
   };
   n.raf=requestAnimationFrame(tick);
   n.watchId=navigator.geolocation.watchPosition(pos=>{
    if(_nav!==n||_map!==map)return;
    const acc=pos.coords.accuracy;
    if(acc!=null&&Number.isFinite(acc)&&acc>(n.hasGps?75:90)&&n.lastPos)return;
    const lat=pos.coords.latitude,lon=pos.coords.longitude;
    const prev=n.lastPos;
    const firstGps=!n.hasGps;
    n.hasGps=true;
    const nowTs=performance.now();
    const dtGps=n.lastGpsAt>0?(nowTs-n.lastGpsAt)/1000:0;
    const rawSpd=(pos.coords.speed!=null&&Number.isFinite(pos.coords.speed)&&pos.coords.speed>=0)?pos.coords.speed:null;
    const snapBrg=(n.hasHeading&&(rawSpd==null||rawSpd>=0.8))?n.bearing:null;
    const snap=n.coords.length>=2?snapToRoute(lat,lon,n.coords,snapBrg,500):null;
    const onRoute=snap&&snap.dist<=32;
    const dispLat=onRoute?snap.lat:lat;
    const dispLon=onRoute?snap.lon:lon;
    const stepM=prev?Math.hypot((dispLat-prev.lat)*111132,(dispLon-prev.lon)*85000):999;
    const gEv=evalGpsStep(rawSpd,dtGps,stepM,acc,firstGps,!!prev);
    const effSpd=gEv.effSpd,moving=gEv.moving;
    if(gEv.rejectJump)return;
    const minStep=onRoute?(moving?0.5:((acc!=null&&acc<=30)?1.2:3.5)):((acc!=null&&acc<=25)?2.5:6);
    if(!firstGps&&prev&&!moving&&stepM<minStep){
     if(n.spd!==0||n.rawSpdMs!==0){n.spd=0;n.rawSpdMs=0;info();}
     return;
    }
    if(!firstGps&&prev&&onRoute&&!moving&&stepM<8&&n.coords.length>=2){
     const nxt=n.coords[snap.idx+1];
     if(nxt){
      const vx=(nxt[0]-prev.lon)*85000,vy=(nxt[1]-prev.lat)*111132;
      const dx=(dispLon-prev.lon)*85000,dy=(dispLat-prev.lat)*111132;
      if(vx*dx+vy*dy<0){if(n.spd!==0||n.rawSpdMs!==0){n.spd=0;n.rawSpdMs=0;info();}return;}
     }
    }
    let brg=n.bearing;
    if(onRoute&&snap.bearing!=null&&(moving||stepM>=1.5)){
     brg=snap.bearing;n.hasHeading=true;n.anchorPos={lat:dispLat,lon:dispLon};
    }else if(moving&&pos.coords.heading!=null&&Number.isFinite(pos.coords.heading)){
     brg=pos.coords.heading;n.hasHeading=true;n.anchorPos={lat:dispLat,lon:dispLon};
    }else if(!n.anchorPos){
     n.anchorPos={lat:dispLat,lon:dispLon};
    }else{
     const movedM=Math.hypot((dispLat-n.anchorPos.lat)*111132,(dispLon-n.anchorPos.lon)*85000);
     if(movedM>=10){
      brg=calcBearing(n.anchorPos.lat,n.anchorPos.lon,dispLat,dispLon);
      n.hasHeading=true;n.anchorPos={lat:dispLat,lon:dispLon};
     }
    }
    n.onRoute=!!onRoute;
    n.bearing=brg;
    n.tgtBrg=brg;
    n.rawSpdMs=(effSpd!=null&&effSpd>=0.8)?effSpd:0;
    n.spd=(effSpd!=null&&effSpd>=0.8)?Math.round(effSpd*3.6):0;
    n.lastGpsAt=nowTs;
    n.lastPos={lat:dispLat,lon:dispLon};
    n.tgtPos={lat:dispLat,lon:dispLon};
    if(!prev){n.visPos={lat:dispLat,lon:dispLon};n.visBrg=brg;n.camBrg=brg;}
    const tailCoords=onRoute?n.coords.slice(snap.idx+1):null;
    if(onRoute&&tailCoords&&tailCoords.length){
     n.coords=[[dispLon,dispLat]].concat(tailCoords);
     n.headNext=tailCoords[0];
     if(n.lastTailHead!==tailCoords[0]){
      n.lastTailHead=tailCoords[0];
      if(styleReady&&map.getSource('route-src')){
       map.getSource('route-src').setData({type:'Feature',geometry:{type:'LineString',coordinates:tailCoords.length>=2?tailCoords:[]}});
      }
     }
     if(styleReady&&map.getSource('route-head-src')){
      n.lastHeadSyncAt=nowTs;
      map.getSource('route-head-src').setData({type:'Feature',geometry:{type:'LineString',coordinates:[[n.visPos.lon,n.visPos.lat],n.headNext]}});
     }
    }else if(!onRoute&&n.headNext){
     n.headNext=null;n.lastTailHead=null;
     if(styleReady&&map.getSource('route-head-src')){
      map.getSource('route-head-src').setData({type:'Feature',geometry:{type:'LineString',coordinates:[]}});
     }
     if(styleReady&&map.getSource('route-src')){
      map.getSource('route-src').setData({type:'Feature',geometry:{type:'LineString',coordinates:n.coords}});
     }
    }
    if(firstGps&&(!prev||Math.hypot((lat-prev.lat)*111132,(lon-prev.lon)*85000)>25)){
     buildNavPath({lat:lat,lon:lon},n);return;
    }
    if(!prev){buildNavPath({lat:dispLat,lon:dispLon},n);return}
    if(n.coords.length>=2&&!n.rerouting&&Date.now()-n.lastReroute>4500){
     if(distToRouteM(lat,lon,n.coords)>38){
      const brgOut=(n.hasHeading&&n.rawSpdMs>=1.5)?Math.round(n.bearing):undefined;
      buildNavPath({lat:lat,lon:lon,bearing:brgOut},n);
     }
    }
    let liveD=n.remD;
    if(n.coords.length>=2){
     liveD=routeLenM(n.coords);
     n.remD=liveD;
     if(n.origD>0&&n.origT>0)n.remT=Math.max(0,Math.round(n.origT*(liveD/n.origD)));
    }
    if(n.steps.length>1&&n.stepIdx+1<n.steps.length){
     n.stepIdx=advanceStepIdx(n.stepIdx,n.steps,n.stepAlongM,n.routeTotalM,liveD,dispLat,dispLon,!!onRoute);
    }
    updHud();info();
    const dToTgt=Math.hypot((n.target.lat-lat)*111132,(n.target.lon-lon)*85000);
    if(dToTgt>60&&n.arrived)n.arrived=false;
    if(dToTgt<35&&!n.arrived){
     n.arrived=true;
     const isBase=String(n.target.name).indexOf('🏁')===0;
     if(isBase){
      window.toast&&toast('Вы прибыли на базу!');
     }else if(typeof window.askC==='function'){
      askC('Вы прибыли на точку:\n«'+n.target.name+'»\n\nОтметить как доставлено?','Доставлено','📦').then(ok=>{
       if(!ok)return;
       const wasNav=(_nav===n&&n.on);
       if(typeof window.toggleDone==='function'){
        const curList=window.CUR||[];
        const realIdx=curList.findIndex(x=>x&&!x.done&&x.name===n.target.name&&Math.abs(x.lat-n.target.lat)<1e-5&&Math.abs(x.lon-n.target.lon)<1e-5);
        window.toggleDone(realIdx>=0?realIdx:n.target._origIdx);
       }
       window.toast&&toast('Точка доставлена');
       if(_map!==map)return;
       const nx=(window.CUR||[]).map((x,idx)=>Object.assign({},x,{_origIdx:idx})).filter(x=>!x.done);
       if(!nx.length){closeMap();return}
       let sv2={};try{sv2=JSON.parse(localStorage.getItem('R_SAVE')||'{}')||{}}catch(e){}
       if(!wasNav){
        draw(nx,start,sv2,++_tok);
        return;
       }
       const curStart=n.lastPos?{lat:n.lastPos.lat,lon:n.lastPos.lon}:start;
       stopNav(true);
       draw(nx,curStart,sv2,++_tok);
       if(typeof _startNavFn==='function')_startNavFn(nx[0]);
      });
     }else{
      window.toast&&toast('Вы прибыли на точку: '+n.target.name);
     }
    }
   },err=>{
    if(_nav!==n)return;
    window.toast&&toast('Нет сигнала GPS: '+(err&&err.message?err.message:'включите геолокацию'),'err');
   },{enableHighAccuracy:true,maximumAge:1000,timeout:12000});
  };
  _startNavFn=startNav;

  info();
  if(ll.length<2){note='';info();return}

  const coords=ll.map(p=>p.join(',')).join(';');
  const cacheKey=coords+'|'+(isDay?1:0);
  try{
   const rc=JSON.parse(localStorage.getItem('ROUTE_GEO_CACHE')||'null');
   if(rc&&rc.key===cacheKey&&Array.isArray(rc.coords)&&rc.coords.length>=2){
    _overviewCoords=rc.coords;_overviewDashed=false;
    if(!_nav||!_nav.on)setRouteLine(rc.coords,false);
    note='Линия построена по дорогам';info();
    return;
   }
  }catch(e){}
  if(!navigator.onLine){
   note='Офлайн: линия по прямой';info();
   return;
  }
  const routeCtrl=typeof AbortController!=='undefined'?new AbortController():null;
  _routeCtrl=routeCtrl;
  const q='?overview=full&geometries=geojson';
  const loadRoad=u=>{
   const ctrl=typeof AbortController!=='undefined'?new AbortController():null;
   const onExt=()=>ctrl&&ctrl.abort();
   if(routeCtrl&&ctrl){if(routeCtrl.signal.aborted)ctrl.abort();else routeCtrl.signal.addEventListener('abort',onExt,{once:true})}
   const tid=ctrl?setTimeout(()=>ctrl.abort(),7000):null;
   return fetch(u+coords+q,ctrl?{signal:ctrl.signal}:undefined).finally(()=>{if(tid)clearTimeout(tid);if(routeCtrl)routeCtrl.signal.removeEventListener('abort',onExt)}).then(r=>{if(!r.ok)throw 0;return r.json()}).then(j=>{
    const r0=j&&j.routes&&j.routes[0];
    const c=r0&&r0.geometry&&r0.geometry.coordinates;
    if(!c||!c.length)throw 0;
    return c;
   });
  };
  const loadAllRoad=()=>loadRoad('https://router.project-osrm.org/route/v1/driving/').catch(e=>{if(routeCtrl&&routeCtrl.signal.aborted)throw e;return loadRoad('https://routing.openstreetmap.de/routed-car/route/v1/driving/')});
  const loadSafe=async()=>{
   let fastC=null;
   try{
    fastC=await loadAllRoad();
   }catch(e){
    if(routeCtrl&&routeCtrl.signal.aborted)throw e;
   }
   if(fastC){
    if(!isDay||!window.ZoneService||!ZoneService.countRouteHits||ZoneService.countRouteHits(fastC)===0){
     return fastC;
    }
    if(tok===_tok&&_map===map&&(!_nav||!_nav.on)){
     _overviewCoords=fastC;_overviewDashed=false;
     setRouteLine(fastC,false);
    }
   }
   if(isDay&&window.ZoneService&&ZoneService.fetchSafeRoute&&ll.length<=25){
    const total=ll.length-1,segs=new Array(total);let okAny=false,hasDirect=false,cursor=0;
    const worker=async()=>{
     while(cursor<total){
      const i=cursor++;
      if(tok!==_tok||_map!==map)throw 0;
      const a={lat:ll[i][1],lon:ll[i][0]},b={lat:ll[i+1][1],lon:ll[i+1][0]};
      try{
       const r0=await ZoneService.fetchSafeRoute(a,b,isDay,routeCtrl?routeCtrl.signal:undefined);
       const rc=r0&&r0.geometry&&r0.geometry.coordinates;
       if(rc&&rc.length){segs[i]=i===0?rc:rc.slice(1);okAny=true;continue}
      }catch(e){if(routeCtrl&&routeCtrl.signal.aborted)throw e}
      hasDirect=true;
      segs[i]=i===0?[ll[i],ll[i+1]]:[ll[i+1]];
     }
    };
    await Promise.all(Array.from({length:Math.min(3,total)},worker));
    if(okAny){
     const out=segs.flat();
     out._partial=hasDirect;
     return out;
    }
   }
   if(fastC)return fastC;
   throw 0;
  };
  loadSafe().then(c=>{
   if(tok!==_tok||_map!==map)return;
   const isPartial=!!(c&&c._partial);
   _overviewCoords=c;_overviewDashed=false;
   if(!isPartial){
    try{if(Array.isArray(c)&&c.length>=2&&c.length<=6000)localStorage.setItem('ROUTE_GEO_CACHE',JSON.stringify({key:cacheKey,coords:c}))}catch(e){}
   }
   if(!_nav||!_nav.on){
    setRouteLine(c,false);
   }
   note=isPartial?'Дороги не загрузились, линия по прямой':'Линия построена по дорогам';info();
  }).catch(()=>{
   if(tok!==_tok||_map!==map)return;
   note='Дороги не загрузились, линия по прямой';info();
  });
 }
 window.openMap=openMap;window.closeMap=closeMap;
 window.addEventListener('popstate',()=>{const x=g('mapM');if(x&&x.classList.contains('open'))closeMap('pop')});

 function inject(){
  const o=g('o');if(!o)return;
  const nav=o.querySelector('a.nav');
  if(nav&&!g('mapBtn')){
   const b=document.createElement('button');b.id='mapBtn';b.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg><span>Показать на карте</span>';b.onclick=openMap;nav.before(b);
  }
 }
 const o=g('o');
 if(o)new MutationObserver(inject).observe(o,{childList:true});
 inject();
 const preLoadMap=()=>{if(navigator.onLine!==false)setTimeout(()=>loadMapLibre().catch(()=>{}),3500)};
 if(document.readyState==='complete')preLoadMap();
 else window.addEventListener('load',preLoadMap,{once:true});
 window._mapGeo={ptSegDistM,distToRouteM,routeLenM,routeDistTo,snapToRoute,advanceAlongRoute,mapStepsToRoute,advanceStepIdx,evalGpsStep,fmtDistM,calcBearing,turnInfo};
})();
