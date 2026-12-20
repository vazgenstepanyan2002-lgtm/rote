const $ = id => document.getElementById(id);
const esc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let P=(()=>{try{return(window.StorageService?window.StorageService.getJSON('P',[]):JSON.parse(localStorage.getItem('P')||'[]'))||[]}catch(e){return[]}})();
function save(){if(window.StorageService)window.StorageService.setJSON('P',P);else try{localStorage.setItem('P',JSON.stringify(P))}catch(e){}draw()}
function syncGoGrp(){const g=$('goGrp');if(g)g.classList.toggle('show',P.length>0||!!($('o')&&$('o').innerHTML.trim()))}
function clearDone(){if(window.checkUserPerm&&!checkUserPerm('route_clear'))return;P=P.filter(p=>!p.done);save();window.toast&&toast('Выполненные адреса убраны')}
function _syncDoneOne(list,src,doneVal){
 if(!Array.isArray(list)||!src)return false;
 const targetDone=!!doneVal;
 const isBase=it=>!it||String(it.name||'').indexOf('🏁')===0;
 const byName=list.filter(it=>!isBase(it)&&it.name===src.name);
 if(byName.length){
  const pick=byName.find(it=>!!it.done!==targetDone)||byName[0];
  if(!!pick.done===targetDone)return false;
  pick.done=targetDone;
  return true;
 }
 let best=null,bestD=35;
 list.forEach(it=>{
  if(isBase(it))return;
  if(typeof it.lat!=='number'||typeof it.lon!=='number'||typeof src.lat!=='number'||typeof src.lon!=='number')return;
  const d=Math.hypot((it.lat-src.lat)*111000,(it.lon-src.lon)*85000);
  if(d<35&&(!best||(!!it.done!==targetDone&&!!best.done===targetDone)||(!!it.done===!!best.done&&d<bestD))){
   best=it;bestD=d;
  }
 });
 if(!best||!!best.done===targetDone)return false;
 best.done=targetDone;
 return true;
}
function toggleP(i){
 if(!P[i])return;
 P[i].done=!P[i].done;
 const p=P[i];
 if(window.CUR&&_syncDoneOne(window.CUR,p,p.done)){
  let sv={};
  try{sv=JSON.parse(localStorage.getItem('R_SAVE')||'{}')||{}}catch(e){}
  sv.curOrder=window.CUR;
  try{localStorage.setItem('R_SAVE',JSON.stringify(sv))}catch(e){}
  renderOut(window.CUR,sv.startPt,sv.totT,sv.totD,sv.approx);
 }
 save();
}
function draw(){
 const actCnt=P.filter(p=>!p.done).length;if($('cnt'))$('cnt').textContent=actCnt;syncGoGrp();
 const hasRoute=!!($('o')&&$('o').innerHTML.trim());if(!hasRoute||!P.length)window._lCol=false;
 let lt=$('lTog');
 if(P.length&&hasRoute){if(!lt){lt=document.createElement('button');lt.id='lTog';lt.type='button';lt.className='l-tog';lt.onclick=()=>{window._lCol=!window._lCol;try{localStorage.setItem('L_COL',window._lCol?'1':'0')}catch(e){}draw()};$('l').before(lt)}lt.innerHTML='<span class="l-tog-l"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg><span>Адреса в списке ('+P.length+')</span></span><span>'+(window._lCol?'▸ Показать':'▾ Скрыть')+'</span>'}else if(lt)lt.remove();
 $('l').classList.toggle('col',!!(window._lCol&&hasRoute));
 $('l').innerHTML=P.map((p,i)=>{const kz=inKentron(p.lat,p.lon)?' <span style="color:#fca5a5;font-size:12px;font-weight:700">⛔ Покр Кентрон</span>':'';return`<li class="${p.pin?'pin':''}${p.done?' done':''}"><span class="done-btn" onclick="toggleP(${i})" title="Выполнено">✓</span><span class="pt-txt" style="flex:1">${esc(p.name)}${kz}</span><div class="cbtns"><a class="st ${p.pin?'on':''}" href="#" onclick="pin(${i});return false">${p.pin?'⭐':'☆'}</a><a class="x" href="#" onclick="del(${i});return false">✕</a></div></li>`}).join('');
 const dn=P.filter(p=>p.done).length;let cb=$('clrDoneBtn');
 if(dn){if(!cb){cb=document.createElement('button');cb.id='clrDoneBtn';cb.type='button';cb.onclick=clearDone;$('l').after(cb)}cb.textContent='🧹 Убрать выполненные ('+dn+')';cb.classList.toggle('col',!!(window._lCol&&hasRoute))}else if(cb)cb.remove();
}
function del(i){P.splice(i,1);save();window.toast&&toast('Адрес удалён')}
function pin(i){const v=!P[i].pin;P.forEach(x=>x.pin=false);P[i].pin=v;save()}

function pos(){
  if(window.GeoService)return window.GeoService.getPosition();
  return new Promise((ok,no)=>navigator.geolocation.getCurrentPosition(p=>ok({lat:p.coords.latitude,lon:p.coords.longitude}),no,{enableHighAccuracy:true,timeout:15000}));
}
$('a').onkeydown=ev=>{if(ev.key==='Enter')add()};
draw();

let _sr=null,_srTimer=null;
function voice(){
 if(window.checkUserPerm&&!checkUserPerm('route_voice'))return;
 const isIOS=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const isPWA=window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone===true;
 const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
 const inp=$('a'),m=$('mic'),st=$('s');
 if(!SR||(isIOS&&isPWA)){
  inp.focus();
  st.textContent='Нажмите микрофон 🎙 на клавиатуре iPhone и продиктуйте';
  return;
 }
 if(_sr){
  try{_sr.stop()}catch(e){}
  _sr=null;clearTimeout(_srTimer);m.classList.remove('rec');st.textContent='';
  return;
 }
 let lang=window.LANG_SR||'ru-RU';
 if(isIOS&&lang==='hy-AM')lang='ru-RU';
 const r=new SR();_sr=r;
 r.lang=lang;
 r.interimResults=true;
 r.continuous=false;
 const stopRec=()=>{clearTimeout(_srTimer);if(_sr===r){_sr=null;try{r.stop()}catch(e){}}m.classList.remove('rec')};
 r.onstart=()=>{m.classList.add('rec');st.textContent=isIOS?'Говорите адрес (или нажмите 🎙 на клавиатуре)...':'Говорите адрес...'};
 r.onend=()=>{clearTimeout(_srTimer);if(_sr===r)_sr=null;m.classList.remove('rec');if(inp.value.trim())st.textContent=''};
 r.onerror=ev=>{
  clearTimeout(_srTimer);if(_sr===r)_sr=null;m.classList.remove('rec');
  if(ev&&ev.error==='aborted')return;
  if(isIOS){inp.focus();st.textContent='Нажмите микрофон 🎙 на клавиатуре iPhone и продиктуйте';}
  else st.textContent='Не удалось распознать голос';
 };
 r.onresult=e=>{
  let full='';
  for(let i=0;i<e.results.length;i++){
   full+=e.results.item(i).item(0).transcript;
  }
  const txt=full.trim();
  if(txt){
   inp.value=txt;
   st.textContent='';
   inp.dispatchEvent(new Event('input'));
  }
  if(isIOS){
   clearTimeout(_srTimer);
   _srTimer=setTimeout(stopRec,2000);
  }
 };
 try{r.start()}catch(e){
  _sr=null;m.classList.remove('rec');
  if(isIOS){inp.focus();st.textContent='Нажмите микрофон 🎙 на клавиатуре iPhone и продиктуйте';}
  else st.textContent='Не удалось распознать голос';
 }
}
;
let SPEC_PTS=(()=>{try{const v=JSON.parse(localStorage.getItem('SPEC')||'null');if(Array.isArray(v))return v}catch(e){}return[{name:'Артак',lat:40.163019,lon:44.388218},{name:'Геворг Спайка',lat:40.127240,lon:44.490112}]})();
let _spTok=0;
function saveSpec(){try{localStorage.setItem('SPEC',JSON.stringify(SPEC_PTS))}catch(e){}if(window._admPushNow)window._admPushNow()}
function drawSpec(me,dists,durs){
 if(!SPEC_PTS.length){$('ptList').innerHTML='<div class="pt-empty">Список пуст. Добавьте точку ниже.</div>';return}
 $('ptList').innerHTML=SPEC_PTS.map((p,i)=>{
  let info='';
  if(durs&&durs[i]!=null){
   const d=dists&&dists[i],km=d?' • '+(d<10000?(d/1000).toFixed(1):Math.round(d/1000))+' км':'';
   info='<span class="t-tag" style="color:#34d399">⏱ ~'+fmtT(durs[i])+km+'</span>';
  }else if(me){
   const d=Math.hypot((me.lat-p.lat)*111000,(me.lon-p.lon)*85000)*1.35,t=d/11;
   const km=' • '+(d<10000?(d/1000).toFixed(1):Math.round(d/1000))+' км';
   info='<span class="t-tag" style="color:#34d399">⏱ ~'+fmtT(t)+km+'</span>';
  }else{
   info='<span class="t-tag" style="color:#94a3b8">Определяю геопозицию...</span>';
  }
  return '<div class="pt-r"><a class="pt-i" href="yandexnavi://build_route_on_map?lat_to='+p.lat+'&lon_to='+p.lon+'"><span class="pt-ic"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg></span><span class="pt-tx"><b>'+esc(p.name)+'</b>'+info+'</span><span class="pt-go">🧭 Поехали</span></a><a class="pt-del" href="#" onclick="delSpec('+i+');return false" aria-label="Удалить">✕</a></div>';
 }).join('');
}
async function delSpec(i){
 if(window.checkUserPerm&&!checkUserPerm('route_pts_add'))return;
 if(!SPEC_PTS[i])return;
 if(!await askC('Удалить точку «'+SPEC_PTS[i].name+'»?','Удалить'))return;
 SPEC_PTS.splice(i,1);saveSpec();window.toast&&toast('Точка удалена');openPts();
}
function openAddSpec(){
 if(window.checkUserPerm&&!checkUserPerm('route_pts_add'))return;
 $('pn').value='';$('pc').value='';$('ptMsg').textContent='';
 $('ptAddMdl').classList.add('open');
}
function closeAddSpec(){
 $('ptAddMdl').classList.remove('open');
 $('ptMsg').textContent='';
}
let _addSpecBusy=false;
async function addSpec(){
 if(_addSpecBusy)return;
 const n=$('pn').value.trim(),c=$('pc').value.trim(),m=$('ptMsg');
 if(!n){m.textContent='Введите название точки';return}
 let lat,lon;
 _addSpecBusy=true;
 try{
  if(c){
   const nums=c.match(/-?\d+(?:[.,]\d+)?/g);
   if(!nums||nums.length!==2){m.textContent='Нужно два числа: 40.1630, 44.3882';return}
   lat=parseFloat(nums[0].replace(',','.'));lon=parseFloat(nums[1].replace(',','.'));
   if(lat>43&&lon<43){const t=lat;lat=lon;lon=t}
   if(!(lat>38.8&&lat<41.3&&lon>43.4&&lon<46.7)){m.textContent='Координаты вне Армении, проверьте';return}
  }else{
   m.textContent='Определяю вашу геопозицию...';
   try{const me=await pos();lat=me.lat;lon=me.lon}catch(e){m.textContent='Нет доступа к геолокации. Введите координаты вручную';return}
  }
  SPEC_PTS.push({name:n,lat:+lat.toFixed(6),lon:+lon.toFixed(6)});saveSpec();
  closeAddSpec();window.toast&&toast('Точка добавлена');openPts();
 }finally{
  _addSpecBusy=false;
 }
}
async function fillPos(){
 const m=$('ptMsg');
 m.textContent='Определяю вашу геопозицию...';
 try{const me=await pos();$('pc').value=me.lat.toFixed(6)+', '+me.lon.toFixed(6);m.textContent='Координаты подставлены. Введите название и нажмите «Сохранить»'}
 catch(e){m.textContent='Нет доступа к геолокации. Разрешите её для Chrome'}
}
async function openPts(){
 if(window.checkUserPerm&&!checkUserPerm('route_pts'))return;
 const tok=++_spTok;
 $('ptMdl').classList.add('open');
 drawSpec(null,null,null);
 if(!SPEC_PTS.length)return;
 let me;
 try{me=await pos()}catch(e){
  if(tok!==_spTok)return;
  $('ptList').querySelectorAll('.t-tag').forEach(t=>{t.textContent='Включите геолокацию для расчёта времени';t.style.color='#fbbf24'});
  return;
 }
 if(tok!==_spTok)return;
 drawSpec(me,null,null);
 try{
  const all=[me].concat(SPEC_PTS);
  const r=await fT('https://router.project-osrm.org/table/v1/driving/'+all.map(p=>p.lon+','+p.lat).join(';')+'?sources=0&annotations=duration,distance');
  const j=await r.json();
  if(tok!==_spTok)return;
  if(j.durations&&j.durations[0]&&j.distances&&j.distances[0])drawSpec(me,j.distances[0].slice(1),j.durations[0].slice(1));
 }catch(e){}
}
;
let _defPrompt=null;window._pwaPrompt=null;window._updAuthInst=null;
const isStandalone=window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone===true;
let _instHide=false;try{_instHide=!!localStorage.getItem('INST_HIDE')}catch(e){}
if(!isStandalone&&!_instHide){
 window.addEventListener('beforeinstallprompt',e=>{
  e.preventDefault();
  _defPrompt=e;window._pwaPrompt=e;if(window._updAuthInst)window._updAuthInst();
  $('instTxt').textContent='📲 Установить EuroBaza на главный экран';
  $('instBtn').style.display='block';
  $('instBar').style.display='flex';
 });
 const isIOS=/iphone|ipad|ipod/i.test(navigator.userAgent);
 if(isIOS){
  $('instTxt').innerHTML='📲 Чтобы установить на iPhone: нажмите <b>Поделиться</b> (квадрат со стрелкой) → <b>На экран «Домой»</b>';
  $('instBar').style.display='flex';
 }
}
async function runInstall(){
 if(!_defPrompt)return;
 _defPrompt.prompt();
 const res=await _defPrompt.userChoice;
 if(res.outcome==='accepted')$('instBar').style.display='none';
 _defPrompt=null;window._pwaPrompt=null;if(window._updAuthInst)window._updAuthInst();
}
window.addEventListener('appinstalled',()=>{window._pwaPrompt=null;$('instBar').style.display='none';if(window._updAuthInst)window._updAuthInst()});
;
const fT=async u=>{let last;for(let i=0;i<2;i++){const ac=typeof AbortController!=='undefined'?new AbortController():null;const tm=ac?setTimeout(()=>ac.abort(),9000):null;try{return await fetch(u,ac?{signal:ac.signal}:undefined)}catch(e){last=e;if(!navigator.onLine)throw e;await new Promise(r=>setTimeout(r,400*(i+1)))}finally{if(tm)clearTimeout(tm)}}throw last};
const BASE={name:'🏁 Возврат на базу (Арин Берд 7)',lat:40.120847,lon:44.514271};
function solve(D,n,bIdx){
 if(n<=0)return[];
 if(n===1)return[1];
 const pI=P.findIndex(x=>x&&x.pin)+1,ALPHA=0.22;
 if(n<=13){
  const N=1<<n,FULL=N-1,dp=new Float64Array(N*n),par=new Int8Array(N*n),pc=new Uint8Array(N);
  for(let i=1;i<N;i++)pc[i]=pc[i>>1]+(i&1);
  dp.fill(Infinity);par.fill(-1);
  const w0=1+ALPHA;
  if(pI>0){dp[(1<<(pI-1))*n+(pI-1)]=D[0][pI]*w0}
  else{for(let i=0;i<n;i++)dp[(1<<i)*n+i]=D[0][i+1]*w0}
  for(let mask=1;mask<FULL;mask++){
   const w=1+ALPHA*(n-pc[mask])/n;
   for(let last=0;last<n;last++){
    if(!(mask&(1<<last)))continue;
    const curC=dp[mask*n+last];
    if(curC===Infinity)continue;
    const row=D[last+1];
    for(let nxt=0;nxt<n;nxt++){
     if(mask&(1<<nxt))continue;
     const nm=mask|(1<<nxt),nc=curC+row[nxt+1]*w,idx=nm*n+nxt;
     if(nc<dp[idx]){dp[idx]=nc;par[idx]=last}
    }
   }
  }
  let bc=Infinity,bl=0;
  for(let last=0;last<n;last++){
   const c=dp[FULL*n+last]+(bIdx?D[last+1][bIdx]:0);
   if(c<bc){bc=c;bl=last}
  }
  const res=new Array(n);let m=FULL,cur=bl;
  for(let k=n-1;k>=0;k--){res[k]=cur+1;const pr=par[m*n+cur];m^=(1<<cur);cur=pr}
  return res;
 }
 const st=pI>0?1:0;
 const cost=p=>{
  let c=0,l=0;
  for(let k=0;k<p.length;k++){c+=D[l][p[k]]*(1+ALPHA*(n-k)/n);l=p[k]}
  return c+(bIdx?D[l][bIdx]:0);
 };
 const nn=first=>{
  const used=Array(n+2).fill(0),arr=[];let cur=0;
  if(first>0){used[first]=1;arr.push(first);cur=first}
  while(arr.length<n){
   let b=-1,bv=Infinity;
   for(let i=1;i<=n;i++)if(!used[i]){const v=D[cur][i];if(v<bv){bv=v;b=i}}
   used[b]=1;arr.push(b);cur=b;
  }
  return arr;
 };
 const opt=arr=>{
  let p=arr.slice(),pc=cost(p),imp=true,it=0;
  while(imp&&it++<40){
   imp=false;
   for(let i=st;i<n-1;i++)for(let j=i+1;j<n;j++){
    const q=p.slice(0,i).concat(p.slice(i,j+1).reverse(),p.slice(j+1)),qc=cost(q);
    if(qc<pc-1e-6){p=q;pc=qc;imp=true}
   }
   for(const len of[1,2]){
    for(let i=st;i<=n-len;i++){
     const seg=p.slice(i,i+len),rest=p.slice(0,i).concat(p.slice(i+len));
     for(let j=st;j<=rest.length;j++){
      if(j===i)continue;
      const q=rest.slice(0,j).concat(seg,rest.slice(j)),qc=cost(q);
      if(qc<pc-1e-6){p=q;pc=qc;imp=true}
     }
    }
   }
  }
  return{p,c:pc};
 };
 const seeds=pI>0?[nn(pI)]:Array.from({length:n},(_,i)=>nn(i+1)).sort((a,b)=>cost(a)-cost(b)).slice(0,6);
 let best=[],bc=Infinity;
 for(const sd of seeds){const r=opt(sd);if(r.c<bc){bc=r.c;best=r.p}}
 return best;
}
function etaBase(){let d=null,t0=0;try{d=localStorage.getItem('DEP');t0=+localStorage.getItem('R_T0')}catch(e){}if(d&&/^\d\d:\d\d$/.test(d)){const x=new Date();x.setHours(+d.slice(0,2),+d.slice(3,5),0,0);return x.getTime()}return t0||Date.now()}
function hm(ms){const x=new Date(ms),p=n=>String(n).padStart(2,'0');return p(x.getHours())+':'+p(x.getMinutes())}
function setDep(v){try{if(v)localStorage.setItem('DEP',v);else{localStorage.removeItem('DEP');localStorage.setItem('R_T0',Date.now())}}catch(e){}updEta()}
function updEta(){}
function fmtT(s){const m=Math.round(s/60);return m<60?m+' мин':Math.floor(m/60)+' ч '+(m%60)+' мин'}
function buildNav(arr){const active=arr.filter(x=>!x.done);if(!active.length)return"#";const to=active[active.length-1],via=active.slice(0,-1);let u='yandexnavi://build_route_on_map?lat_to='+to.lat+'&lon_to='+to.lon;via.forEach((p,i)=>u+='&lat_via_'+i+'='+p.lat+'&lon_via_'+i+'='+p.lon);return u}

function segCrossesKentron(a,b){
  if(!a||!b)return false;
  if(window.ZoneService&&ZoneService.segmentIntersectsKentron)return ZoneService.segmentIntersectsKentron(a,b);
  if(inKentron(a.lat,a.lon)||inKentron(b.lat,b.lon))return true;
  for(let k=1;k<=11;k++){const t=k/12;if(inKentron(a.lat+(b.lat-a.lat)*t,a.lon+(b.lon-a.lon)*t))return true;}
  return false;
}
function getShift(){try{return localStorage.getItem("SHIFT_MODE")==="night"?"night":"day"}catch(e){return"day"}}
function setShift(mode){
 if(window.checkUserPerm&&!checkUserPerm('route_shift'))return;
  const m=mode==="night"?"night":"day";
  try{localStorage.setItem("SHIFT_MODE",m)}catch(e){}
  const dBtn=$("shDay"),nBtn=$("shNight");
  if(dBtn)dBtn.classList.toggle("on",m==="day");
  if(nBtn)nBtn.classList.toggle("on",m==="night");
  window.toast&&toast(m==="day"?"☀️ Дневная смена: порядок в обход Покр Кентрона до 21:00":"🌙 Ночная смена: въезд в Покр Кентрон разрешён");
}
setShift(getShift());
let _goInFlight=false;
async function go(){
 if(_goInFlight)return;
 if(window.checkUserPerm&&!checkUserPerm('route_go'))return;
 if(!P.length)return;
 _goInFlight=true;
 try{
  const isDay=getShift()==="day",back=$("ret").checked;
  let activeP=P.filter(p=>!p.done),allowKentron=false;
  if(!activeP.length){window.toast&&toast("Все адреса уже выполнены","err");return}
  if(isDay){
    const blocked=activeP.filter(p=>inKentron(p.lat,p.lon));
    if(blocked.length){
      const act=await askKentron(blocked);
      if(!act)return;
      if(act==="keep"){
        allowKentron=true;
      }else if(act==="del"){
        P=P.filter(p=>!inKentron(p.lat,p.lon));
        save();
        activeP=P.filter(p=>!p.done);
        window.toast&&toast("Адреса в Покр Кентроне удалены");
        if(!activeP.length){$("o").innerHTML="";$("s").textContent="";return}
      }
    }
  }
  $("o").innerHTML="";$("s").textContent="Определяю местоположение...";
  let me;try{me=await pos()}catch(e){$("s").textContent="Разрешите доступ к геолокации для Chrome";window.toast&&toast("Нет доступа к геолокации","err");return}
  const pts=back?[me,...activeP,BASE]:[me,...activeP],bIdx=back?pts.length-1:0;
  $("s").textContent=(isDay&&!allowKentron)?"Считаю порядок в обход Покр Кентрона...":"Считаю лучший порядок...";
  let D,approx=false;
  const osrmJson=async(kind,coords,qs)=>{
    const h1=["router","project-osrm","org"].join(".");
    const h2=["routing","openstreetmap","de"].join(".");
    const urls=[
      ["https:","",h1,kind,"v1","driving",coords].join("/")+qs,
      ["https:","",h2,"routed-car",kind,"v1","driving",coords].join("/")+qs
    ];
    for(const u of urls){
      try{
        const r=await fT(u);
        if(!r.ok)continue;
        const j=await r.json();
        if(j&&j.code==="Ok")return j;
      }catch(e){}
    }
    throw 0;
  };
  let Dist=null;
  try{
    const j=await osrmJson("table",pts.map(p=>p.lon+","+p.lat).join(";"),"?annotations=duration,distance");
    D=j.durations;if(!D)throw 0;
    D=D.map((row,i)=>row.map((v,k)=>{if(v==null){approx=true;return Math.hypot((pts[i].lat-pts[k].lat)*111,(pts[i].lon-pts[k].lon)*85)*90}return v}));
    if(j.distances)Dist=j.distances.map((row,i)=>row.map((v,k)=>v!=null?v:Math.hypot((pts[i].lat-pts[k].lat)*111000,(pts[i].lon-pts[k].lon)*85000)*1.35));
  }catch(e){approx=true;D=pts.map(a=>pts.map(b=>Math.hypot((a.lat-b.lat)*111,(a.lon-b.lon)*85)*90))}
  if(!Dist)Dist=pts.map(a=>pts.map(b=>Math.hypot((a.lat-b.lat)*111000,(a.lon-b.lon)*85000)*1.35));
  const M=D.map((row,i)=>row.map((v,k)=>{
    if(i===k)return 0;
    const dMin=Math.min(v,D[k][i]),sMin=Math.min(Dist[i][k],Dist[k][i]);
    const dur=(v-dMin<=480)?(0.6*v+0.4*dMin):v;
    const dst=(Dist[i][k]-sMin<=3000)?(0.6*Dist[i][k]+0.4*sMin):Dist[i][k];
    let c=dur+0.045*dst;
    if(isDay&&!allowKentron&&segCrossesKentron(pts[i],pts[k]))c+=420;
    return c;
  }));
  const origP=P;P=activeP;const idx=solve(M,activeP.length,bIdx);P=origP;
  if(back)idx.push(bIdx);
  try{
    const rPts=[pts[0],...idx.map(i=>pts[i])];
    const j2=await osrmJson("route",rPts.map(p=>p.lon+","+p.lat).join(";"),"?overview=false");
    const legs=j2.routes&&j2.routes[0]&&j2.routes[0].legs;
    if(legs){
      approx=false;
      legs.forEach((leg,k)=>{const a=k===0?0:idx[k-1],b=idx[k];D[a][b]=leg.duration;Dist[a][b]=leg.distance});
    }else approx=true;
  }catch(e){approx=true}
  let prev=0,totT=0,totD=0;
  let curOrder=idx.map(i=>{
    const dT=D[prev][i],sT=(bIdx&&i===bIdx?0:600)+dT,sD=Dist[prev][i];totT+=sT;totD+=sD;prev=i;
    const sKm=sD?" • "+(sD<10000?(sD/1000).toFixed(1):Math.round(sD/1000))+" км":"";
    return{name:pts[i].name,lat:pts[i].lat,lon:pts[i].lon,st:sT,drv:dT,sub:"+"+fmtT(sT)+sKm};
  });
  $("s").textContent="";try{localStorage.removeItem("DEP");localStorage.setItem("R_T0",Date.now())}catch(e){}
  renderOut(curOrder,pts[0],totT,totD,approx);
  if(P.length){window._lCol=true;try{localStorage.setItem('L_COL','1')}catch(e){}draw()}setTimeout(()=>{const o=$("o");if(o)o.scrollIntoView({behavior:"smooth",block:"start"})},90);
  window.toast&&toast(approx?"Маршрут построен (время приблизительно)":"Маршрут построен",approx?"err":"ok");
 }finally{
  _goInFlight=false;
 }
}
function toggleDone(k){
 const c=window.CUR;
 if(!c||!c[k])return;
 c[k].done=!c[k].done;
 const it=c[k];
 if(String(it.name||'').indexOf('🏁')!==0&&_syncDoneOne(P,it,it.done))save();
 let sv={};
 try{sv=JSON.parse(localStorage.getItem('R_SAVE')||'{}')||{}}catch(e){}
 sv.curOrder=c;
 try{localStorage.setItem('R_SAVE',JSON.stringify(sv))}catch(e){}
 renderOut(c,sv.startPt,sv.totT,sv.totD,sv.approx);
 window.toast&&toast(c[k].done?'✅ Адрес отмечен как выполненный':'↩️ Адрес возвращён в маршрут');
}
function renderOut(curOrder,startPt,totT,totD,approx){
 syncGoGrp();
 window.CUR=curOrder;
 try{localStorage.setItem('R_SAVE',JSON.stringify({curOrder:curOrder,startPt:startPt,totT:totT,totD:totD,approx:!!approx}))}catch(e){}
 const km=totD?' • '+Math.round(totD/1000)+' км':'';
 const liHtml=curOrder.map(it=>`<li class="${it.done?'done':''}"><span class="done-btn" title="Выполнено">✓</span><span class="ord-txt" style="flex:1"><span data-no-i18n="1">${esc(it.name)}</span><span class="t-tag">(${esc(it.sub||'')})</span></span>${it.done?'':'<a class="pt-nav" href="yandexnavi://build_route_on_map?lat_to='+it.lat+'&lon_to='+it.lon+'" title="Навигатор">🧭</a>'}<span class="dh">☰</span></li>`).join('');
 $('o').innerHTML=`<h3>Порядок (потяните ☰):</h3><div class="stat">⏱ Весь путь: ~${fmtT(totT)}${km}${approx?' ⚠ приблизительно':''}</div><ol>${liHtml}</ol><a class="nav" href="${buildNav(curOrder)}" onclick="if(this.getAttribute('href')==='#'){event.preventDefault();window.toast&&toast('Все адреса в маршруте уже выполнены','err');}"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg><span>Открыть в навигаторе</span></a>`;
 updEta();
 const ol=$('o').querySelector('ol');
 if(!ol)return;
 ol.addEventListener('click',ev=>{
  const btn=ev.target&&ev.target.closest&&ev.target.closest('.done-btn');
  if(!btn)return;
  const li=btn.closest('li');
  if(!li)return;
  const idx=Array.from(ol.children).indexOf(li);
  if(idx>=0)toggleDone(idx);
 });
 let dragEl=null,dragTok=0;
 const moveDrag=(cx,cy)=>{
  const over=document.elementFromPoint(cx,cy),target=over&&over.closest('#o ol li');
  if(target&&target!==dragEl){
   const items=Array.from(ol.children),fromI=items.indexOf(dragEl),toI=items.indexOf(target);
   if(fromI<toI)target.after(dragEl);else target.before(dragEl);
   const moved=curOrder.splice(fromI,1)[0];
   if(moved)curOrder.splice(toI,0,moved);
  }
 };
 const endDrag=async()=>{
  if(!dragEl)return;
  dragEl.classList.remove('drag');dragEl=null;
  if(window.CUR!==curOrder)return;
  const tok=++dragTok;
  const navA=document.querySelector('#o a.nav');
  if(navA)navA.href=buildNav(curOrder);
  let prevSv=null;try{prevSv=JSON.parse(localStorage.getItem('R_SAVE')||'null')}catch(e){}
  let tT=(prevSv&&prevSv.totT!=null)?prevSv.totT:totT,tD=(prevSv&&prevSv.totD!=null)?prevSv.totD:totD,ap=!!approx;
  try{localStorage.setItem('R_SAVE',JSON.stringify({curOrder:curOrder,startPt:startPt,totT:tT,totD:tD,approx:ap}))}catch(e){}
  try{
   if(!startPt)throw 0;
   const active=curOrder.map((it,idx)=>({it,idx})).filter(x=>!x.it.done);
   if(!active.length){tT=0;tD=0;ap=false}
   else{
    const rPts=[startPt].concat(active.map(x=>x.it)),rc=rPts.map(p=>p.lon+','+p.lat).join(';');
    const getLegs=async u=>{const r=await fT(u+rc+'?overview=false');if(!r.ok)throw 0;const j=await r.json();if(!j.routes||!j.routes[0])throw 0;return j.routes[0].legs};
    let legs=null;
    try{legs=await getLegs('https://router.project-osrm.org/route/v1/driving/')}
    catch(e){legs=await getLegs('https://routing.openstreetmap.de/routed-car/route/v1/driving/')}
    if(window.CUR!==curOrder||tok!==dragTok)return;
    if(legs){
     ap=false;tT=0;tD=0;
     const lis=ol.querySelectorAll('li');
     legs.forEach((leg,k)=>{
      const entry=active[k],item=entry&&entry.it,isBase=String((item&&item.name)||'').indexOf('🏁')===0,sT=(isBase?0:600)+leg.duration,sD=leg.distance;
      tT+=sT;tD+=sD;
      const sKm=sD?' • '+(sD<10000?(sD/1000).toFixed(1):Math.round(sD/1000))+' км':'',sub='+'+fmtT(sT)+sKm;
      if(item){item.sub=sub;item.st=sT;item.drv=leg.duration}
      const li=entry&&lis.item(entry.idx),tag=li&&li.querySelector('.t-tag');
      if(tag)tag.textContent='('+sub+')';
     });
    }
   }
   if(window.CUR!==curOrder||tok!==dragTok)return;
   const st=document.querySelector('#o .stat');
   if(st)st.textContent='⏱ Весь путь: ~'+fmtT(tT)+(tD?' • '+Math.round(tD/1000)+' км':'')+(ap?' ⚠ приблизительно':'');
  }catch(e){
   if(window.CUR!==curOrder||tok!==dragTok)return;
   ap=true;
  }
  if(window.CUR!==curOrder||tok!==dragTok)return;
  try{localStorage.setItem('R_SAVE',JSON.stringify({curOrder:curOrder,startPt:startPt,totT:tT,totD:tD,approx:ap}))}catch(e){}
  updEta();
 };
 ol.addEventListener('touchstart',ev=>{const h=ev.target.closest('.dh');if(!h)return;dragEl=h.closest('li');dragEl.classList.add('drag')},{passive:true});
 ol.addEventListener('touchmove',ev=>{if(!dragEl)return;ev.preventDefault();const t=ev.touches&&ev.touches[0];if(t)moveDrag(t.clientX,t.clientY)},{passive:false});
 ol.addEventListener('touchend',endDrag);
 ol.addEventListener('touchcancel',endDrag);
 ol.addEventListener('mousedown',ev=>{const h=ev.target.closest('.dh');if(!h)return;ev.preventDefault();dragEl=h.closest('li');dragEl.classList.add('drag');const onMm=e=>moveDrag(e.clientX,e.clientY),onMu=()=>{document.removeEventListener('mousemove',onMm);document.removeEventListener('mouseup',onMu);endDrag()};document.addEventListener('mousemove',onMm);document.addEventListener('mouseup',onMu)});
}
try{const sv=JSON.parse(localStorage.getItem('R_SAVE')||'null');if(sv&&sv.curOrder&&sv.curOrder.length){window._lCol=localStorage.getItem('L_COL')==='1';renderOut(sv.curOrder,sv.startPt,sv.totT,sv.totD,sv.approx);draw()}}catch(e){}
;
(function(){
 const K='APP_V',g=id=>document.getElementById(id);
 function isAppBusy(){
  const m=g('mapM'),b=g('busy');
  return !!(window._ocrScanning||(m&&m.classList.contains('nav'))||(b&&b.classList.contains('on'))||(g('a')&&g('a').value.trim())||(g('pn')&&g('pn').value.trim())||['ptMdl','ptAddMdl','cm','mapM','bnMdl','chatMdl','dmMdl','setMdl','authMdl','profMdl','lgM','tvMdl','ocrBonMdl','ocrCatMdl','ocrSrcMdl','kzMdl'].some(id=>g(id)&&g(id).classList.contains('open'))||g('ocrLiveCam'));
 }

 // 1. Слушаем обновление Service Worker'а
 const hadController = ('serviceWorker' in navigator) && !!navigator.serviceWorker.controller;
 let _swReloaded = false;
 let _pendingReload = false;
 let _pendingSw = null;
 let _pendingVer = null;
 let _waitTm = null;

 function doReload(){
  if(_swReloaded)return;
  _swReloaded=true;
  _pendingReload=false;
  _pendingSw=null;
  if(_waitTm){clearInterval(_waitTm);_waitTm=null}
  window.location.reload();
 }
 function flushPending(){
  if(_swReloaded||isAppBusy())return;
  if(_pendingSw){
   const w=_pendingSw;
   _pendingSw=null;
   if(_pendingVer){try{localStorage.setItem(K,_pendingVer)}catch(e){}_pendingVer=null}
   if(w.state==='installed'){
    try{w.postMessage({type:'SKIP_WAITING'});return}catch(e){}
   }
   doReload();
   return;
  }
  if(_pendingReload){
   if(_pendingVer){try{localStorage.setItem(K,_pendingVer)}catch(e){}_pendingVer=null}
   doReload();
  }
 }
 function ensureWaitTimer(){
  if(_waitTm||_swReloaded)return;
  _waitTm=setInterval(()=>{
   if(_swReloaded||(!_pendingReload&&!_pendingSw)){clearInterval(_waitTm);_waitTm=null;return}
   flushPending();
  },2000);
 }
 function scheduleReload(ver){
  if(_swReloaded)return;
  if(ver)_pendingVer=ver;
  if(!isAppBusy()){
   if(_pendingVer){try{localStorage.setItem(K,_pendingVer)}catch(e){}_pendingVer=null}
   doReload();
   return;
  }
  _pendingReload=true;
  ensureWaitTimer();
 }
 function activateWaitingSw(w,ver){
  if(!w)return false;
  if(isAppBusy()){
   _pendingSw=w;
   if(ver)_pendingVer=ver;
   ensureWaitTimer();
   return true;
  }
  if(ver){try{localStorage.setItem(K,ver)}catch(e){}}
  try{w.postMessage({type:'SKIP_WAITING'});return true}catch(e){return false}
 }
 function waitInstalled(sw){
  return new Promise(resolve=>{
   if(!sw||sw.state==='installed'||sw.state==='activated'||sw.state==='redundant'){resolve(sw?sw.state:'');return}
   let done=false;
   const finish=st=>{if(done)return;done=true;clearTimeout(t);if(typeof sw.removeEventListener==='function')sw.removeEventListener('statechange',onSt);resolve(st)};
   const onSt=()=>{if(sw.state==='installed'||sw.state==='activated'||sw.state==='redundant')finish(sw.state)};
   const t=setTimeout(()=>finish(sw.state||''),12000);
   if(typeof sw.addEventListener==='function')sw.addEventListener('statechange',onSt);
   else finish(sw.state||'');
  });
 }

 if ('serviceWorker' in navigator) {
   navigator.serviceWorker.addEventListener('controllerchange', () => {
     if (hadController && !_swReloaded) {
       scheduleReload();
     }
   });
 }

 async function chk(){
  if(_pendingReload||_pendingSw)flushPending();
  if(!navigator.onLine||document.hidden)return;
  let tm=null;
  try{
   const ac=typeof AbortController!=='undefined'?new AbortController():null;
   if(ac)tm=setTimeout(()=>ac.abort(),5000);
   const r=await fetch('version.json?t='+Date.now(),ac?{cache:'no-store',signal:ac.signal}:{cache:'no-store'});
   if(!r.ok)return;
   const v=(await r.json()).v;
   let old=null;try{old=localStorage.getItem(K)}catch(e){}
   if(!old){try{localStorage.setItem(K,v)}catch(e){}return}
   if(old===v)return;
   if(isAppBusy())return;

   // 2. Если есть новый SW, ждём установки и шлём SKIP_WAITING только когда !busy (это вызовет controllerchange -> reload)
   if ('serviceWorker' in navigator) {
     navigator.serviceWorker.getRegistration().then(async reg => {
       if (reg) {
         if (!reg.waiting && !reg.installing) { try { await reg.update(); } catch(e){} }
         if (reg.waiting) {
           if (activateWaitingSw(reg.waiting, v)) return;
         }
         if (reg.installing) {
           const st = await waitInstalled(reg.installing);
           if (st === 'redundant' && !reg.waiting) return;
           if (reg.waiting) {
             if (activateWaitingSw(reg.waiting, v)) return;
           }
           if (_swReloaded || _pendingReload || _pendingSw) return;
         }
       }
       scheduleReload(v);
     }).catch(() => { scheduleReload(v); });
   } else {
     scheduleReload(v);
   }
  }catch(e){}finally{if(tm)clearTimeout(tm)}
 }
 window._ebSwCheck=chk;
 chk();
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)chk()});
 setInterval(chk,60000);
})();
;
(function lockScroll(){
 const m=document.getElementById('ptMdl');if(!m)return;
 const upd=()=>{const o=m.classList.contains('open');document.documentElement.classList.toggle('lock',o);document.body.classList.toggle('lock',o)};
 new MutationObserver(upd).observe(m,{attributes:true,attributeFilter:['class']});
 upd();
})();
;
const _ASKC_ICONS={
 '🗑️':{tone:'danger',svg:'<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>'},
 '⚠️':{tone:'warn',svg:'<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>'},
 '🧭':{tone:'info',svg:'<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>'},
 '🔄':{tone:'info',svg:'<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>'},
 '💾':{tone:'ok',svg:'<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>'},
 '📦':{tone:'ok',svg:'<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>'},
 '👤':{tone:'danger',svg:'<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>'},
 '📄':{tone:'info',svg:'<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>'}
};
let _askCPrevDone=null;
function askC(text,ok,icon,noText){return new Promise(res=>{
 if(_askCPrevDone){const prev=_askCPrevDone;_askCPrevDone=null;prev(false)}
 const g=id=>document.getElementById(id),m=g('cm'),y=g('cmOk'),n=g('cmNo');
 if(!m||!y||!n){res(false);return}
 document.body.appendChild(m);
 g('cmT').style.whiteSpace="pre-line";
 g('cmT').textContent=text;
 const icKey=icon||'🗑️',icDef=_ASKC_ICONS[icKey],icEl=g('cmI');
 if(icEl){if(icDef)icEl.innerHTML=icDef.svg;else icEl.textContent=icKey}
 m.dataset.tone=icDef?icDef.tone:'danger';
 y.textContent=ok||'OK';n.textContent=noText||'Отмена';m.classList.add('open');
 let finished=false;
 const done=v=>{if(finished)return;finished=true;if(_askCPrevDone===done)_askCPrevDone=null;m.classList.remove('open');g('cmT').style.whiteSpace="";n.textContent='Отмена';y.onclick=n.onclick=m.onclick=null;res(v)};
 _askCPrevDone=done;
 y.onclick=()=>done(true);n.onclick=()=>done(false);m.onclick=e=>{if(e.target===m)done(false)};
})}

;
(function ptBack(){
 const m=document.getElementById('ptMdl');
 const am=document.getElementById('ptAddMdl');
 const hm=document.getElementById('histMdl');
 if(!m)return;
 let ptBackTm=null,addBackTm=null,histBackTm=null,fromPop=false;
 let was=m.classList.contains('open');
 let wasAm=!!(am&&am.classList.contains('open'));
 let wasHm=!!(hm&&hm.classList.contains('open'));
 new MutationObserver(()=>{
  const now=m.classList.contains('open');
  if(now===was)return;
  was=now;
  if(ptBackTm){clearTimeout(ptBackTm);ptBackTm=null}
  if(now){
   if(!fromPop){try{history.pushState({pt:1},'')}catch(e){}}
  }else if(!fromPop){
   try{
    if(history.state&&history.state.pt){
     ptBackTm=setTimeout(()=>{ptBackTm=null;if(!m.classList.contains('open')&&history.state&&history.state.pt)history.back()},0);
    }
   }catch(e){}
  }
 }).observe(m,{attributes:true,attributeFilter:['class']});
 if(am){
  new MutationObserver(()=>{
   const now=am.classList.contains('open');
   if(now===wasAm)return;
   wasAm=now;
   if(addBackTm){clearTimeout(addBackTm);addBackTm=null}
   if(now){
    if(!fromPop){try{history.pushState({ptAdd:1},'')}catch(e){}}
   }else if(!fromPop){
    try{
     if(history.state&&history.state.ptAdd){
      addBackTm=setTimeout(()=>{addBackTm=null;if(!am.classList.contains('open')&&history.state&&history.state.ptAdd)history.back()},0);
     }
    }catch(e){}
   }
  }).observe(am,{attributes:true,attributeFilter:['class']});
 }
 if(hm){
  new MutationObserver(()=>{
   const now=hm.classList.contains('open');
   if(now===wasHm)return;
   wasHm=now;
   if(histBackTm){clearTimeout(histBackTm);histBackTm=null}
   if(now){
    if(!fromPop){try{history.pushState({histMdl:1},'')}catch(e){}}
   }else if(!fromPop){
    try{
     if(history.state&&history.state.histMdl){
      histBackTm=setTimeout(()=>{histBackTm=null;if(!hm.classList.contains('open')&&history.state&&history.state.histMdl)history.back()},0);
     }
    }catch(e){}
   }
  }).observe(hm,{attributes:true,attributeFilter:['class']});
 }
 window.addEventListener('popstate',()=>{
  if(addBackTm){clearTimeout(addBackTm);addBackTm=null}
  if(ptBackTm){clearTimeout(ptBackTm);ptBackTm=null}
  if(histBackTm){clearTimeout(histBackTm);histBackTm=null}
  fromPop=true;
  try{
   if(am&&am.classList.contains('open')){am.classList.remove('open');wasAm=false;return}
   if(hm&&hm.classList.contains('open')){hm.classList.remove('open');wasHm=false;return}
   if(m.classList.contains('open')){m.classList.remove('open');was=false}
  }finally{fromPop=false}
 });
})();

let _askKzPrevDone=null;
function askKentron(list){
  return new Promise(res=>{
    if(_askKzPrevDone){const prev=_askKzPrevDone;_askKzPrevDone=null;prev(null)}
    let m=$("kzMdl");if(m)m.remove();
    m=document.createElement("div");
    m.id="kzMdl";
    m.className="cm open";
    const items=list.map(x=>'<div class="kz-it"><span>📍</span><b>'+esc(x.name)+'</b></div>').join("");
    m.innerHTML='<div class="cm-b kz-box">'
      +'<button type="button" class="pm-x" id="kzX" aria-label="Закрыть">✕</button>'
      +'<div class="kz-ring"><div class="kz-in"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg></div></div>'
      +'<div class="kz-pill"><i></i>Покр Кентрон · до 21:00</div>'
      +'<div class="kz-t">Въезд грузовым запрещён</div>'
      +'<div class="kz-s">В дневную смену в Малом центре работают камеры фиксации для грузового транспорта.</div>'
      +'<div class="kz-list">'+items+'</div>'
      +'<div class="kz-acts">'
      +'<button type="button" class="kz-del" id="kzDel">🗑️ Удалить</button>'
      +'<button type="button" class="kz-go" id="kzGo">Продолжить</button>'
      +'</div></div>';
    document.body.appendChild(m);
    let finished=false;
    const done=v=>{if(finished)return;finished=true;if(_askKzPrevDone===done)_askKzPrevDone=null;m.remove();res(v)};
    _askKzPrevDone=done;
    $("kzX").onclick=()=>done(null);
    $("kzDel").onclick=()=>done("del");
    $("kzGo").onclick=()=>done("keep");
    m.onclick=e=>{if(e.target===m)done(null)};
  });
}

(function(){
  const HIST_KEY='ADDR_HIST',HIST_PEND_KEY='ADDR_HIST_PEND',HIST_DAYS=30;
  const normN=t=>String(t||'').toLowerCase().replace(/\s+/g,' ').trim();
  const isNear=(a,b)=>typeof a.lat==='number'&&Number.isFinite(a.lat)&&typeof a.lon==='number'&&Number.isFinite(a.lon)&&typeof b.lat==='number'&&Number.isFinite(b.lat)&&typeof b.lon==='number'&&Number.isFinite(b.lon)&&Math.hypot((a.lat-b.lat)*111000,(a.lon-b.lon)*85000)<35;
  function pad2(n){return n<10?'0'+n:String(n)}
  function histDayKey(ts){
    const d=new Date(typeof ts==='number'&&Number.isFinite(ts)?ts:Date.now());
    return d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate());
  }
  function histItemKey(it){
    if(typeof it.lat==='number'&&Number.isFinite(it.lat)&&typeof it.lon==='number'&&Number.isFinite(it.lon)){
      return 'c_'+Math.round(it.lat*10000)+'_'+Math.round(it.lon*10000);
    }
    const s=normN(it.name);let h=0;
    for(let i=0;i<s.length;i++)h=((h<<5)-h+s.charCodeAt(i))|0;
    return 'n_'+(h>>>0).toString(36);
  }
  function pruneAddrHist(map,nowMs){
    const out={},cut=(typeof nowMs==='number'?nowMs:Date.now())-HIST_DAYS*86400000;
    const cutDay=histDayKey(cut);
    if(!map||typeof map!=='object')return out;
    Object.keys(map).sort().reverse().forEach(day=>{
      if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day<cutDay)return;
      const raw=Array.isArray(map[day])?map[day]:(map[day]&&typeof map[day]==='object'?Object.values(map[day]):[]);
      const clean=raw.filter(x=>x&&typeof x.name==='string'&&x.name.trim()).map(x=>({
        name:String(x.name).trim(),
        lat:typeof x.lat==='number'&&Number.isFinite(x.lat)?x.lat:null,
        lon:typeof x.lon==='number'&&Number.isFinite(x.lon)?x.lon:null,
        ts:typeof x.ts==='number'&&Number.isFinite(x.ts)?x.ts:Date.now(),
        by:x.by?String(x.by).trim():'',
        uid:x.uid?String(x.uid).trim():''
      })).sort((a,b)=>b.ts-a.ts);
      if(clean.length)out[day]=clean;
    });
    return out;
  }
  function upsertAddrHist(map,item,nowMs){
    const cur=pruneAddrHist(map,nowMs);
    if(!item||!item.name)return{map:cur,dayKey:'',itemKey:'',entry:null};
    const ts=typeof item.ts==='number'&&Number.isFinite(item.ts)?item.ts:(typeof nowMs==='number'?nowMs:Date.now());
    const dayKey=histDayKey(ts);
    const entry={
      name:String(item.name).trim(),
      lat:typeof item.lat==='number'&&Number.isFinite(item.lat)?item.lat:null,
      lon:typeof item.lon==='number'&&Number.isFinite(item.lon)?item.lon:null,
      ts:ts,
      by:item.by?String(item.by).trim():'',
      uid:item.uid?String(item.uid).trim():''
    };
    const list=Array.isArray(cur[dayKey])?cur[dayKey].slice():[];
    const idx=list.findIndex(x=>normN(x.name)===normN(entry.name)||isNear(x,entry));
    if(idx>=0){
      if(entry.ts>=list[idx].ts)list[idx]=entry;
    }else{
      list.unshift(entry);
    }
    list.sort((a,b)=>b.ts-a.ts);
    cur[dayKey]=list;
    return{map:pruneAddrHist(cur,nowMs),dayKey:dayKey,itemKey:histItemKey(entry),entry:entry};
  }
  function mergeAddrHist(localMap,remoteMap,nowMs){
    let res=pruneAddrHist(localMap,nowMs);
    if(remoteMap&&typeof remoteMap==='object'){
      Object.keys(remoteMap).forEach(day=>{
        const raw=Array.isArray(remoteMap[day])?remoteMap[day]:(remoteMap[day]&&typeof remoteMap[day]==='object'?Object.values(remoteMap[day]):[]);
        raw.forEach(it=>{
          if(it&&it.name){
            const ts=typeof it.ts==='number'&&Number.isFinite(it.ts)?it.ts:Date.parse(day+'T12:00:00');
            res=upsertAddrHist(res,{name:it.name,lat:it.lat,lon:it.lon,ts:ts,by:it.by,uid:it.uid},nowMs).map;
          }
        });
      });
    }
    return pruneAddrHist(res,nowMs);
  }
  function loadHist(){
    try{
      const raw=window.StorageService?window.StorageService.getJSON(HIST_KEY,{}):JSON.parse(localStorage.getItem(HIST_KEY)||'{}');
      return pruneAddrHist(raw);
    }catch(e){return{}}
  }
  function saveHist(map){
    const clean=pruneAddrHist(map);
    try{
      if(window.StorageService)window.StorageService.setJSON(HIST_KEY,clean);
      else localStorage.setItem(HIST_KEY,JSON.stringify(clean));
    }catch(e){}
    return clean;
  }
  function getUserCar(){
    try{
      const c=String(localStorage.getItem('USER_CAR')||'').trim().toUpperCase();
      return c&&c!=='ADMIN'?c:'';
    }catch(e){return ''}
  }
  function getFbRef(sub){
    try{
      const uid=localStorage.getItem('ADM_UID')||'';
      if(!uid||!window.firebase||!firebase.apps||!firebase.apps.length)return null;
      const u=firebase.auth&&firebase.auth().currentUser;
      if(!u||!u.uid)return null;
      return firebase.database().ref('users/'+uid+'/addrHistory'+(sub?'/'+sub:''));
    }catch(e){return null}
  }
  function getCarFbRef(sub){
    try{
      const car=getUserCar();
      if(!car||!window.firebase||!firebase.apps||!firebase.apps.length)return null;
      const u=firebase.auth&&firebase.auth().currentUser;
      if(!u||!u.uid)return null;
      return firebase.database().ref('cars/'+car+'/addrHistory'+(sub?'/'+sub:''));
    }catch(e){return null}
  }
  function loadPend(){
    try{
      const raw=window.StorageService?window.StorageService.getJSON(HIST_PEND_KEY,{}):JSON.parse(localStorage.getItem(HIST_PEND_KEY)||'{}');
      return raw&&typeof raw==='object'?raw:{};
    }catch(e){return{}}
  }
  function savePend(map){
    try{
      if(window.StorageService)window.StorageService.setJSON(HIST_PEND_KEY,map||{});
      else localStorage.setItem(HIST_PEND_KEY,JSON.stringify(map||{}));
    }catch(e){}
  }
  function queuePend(sub,entry){
    if(!sub||!entry)return;
    const p=loadPend();p[sub]=entry;savePend(p);
  }
  function dropPend(sub){
    const p=loadPend();if(!sub){savePend({});return}
    if(sub in p){delete p[sub];savePend(p)}
  }
  function dropPendDay(day){
    if(!day)return;
    const p=loadPend();let ch=false;
    Object.keys(p).forEach(k=>{if(k.indexOf(day+'/')===0){delete p[k];ch=true}});
    if(ch)savePend(p);
  }
  let _flushingPend=false;
  async function flushAddrHistPending(){
    if(_flushingPend)return;
    if(typeof navigator!=='undefined'&&navigator.onLine===false)return;
    const pend=loadPend(),keys=Object.keys(pend);
    if(!keys.length)return;
    const baseRef=getCarFbRef('')||getFbRef('');
    if(!baseRef)return;
    _flushingPend=true;
    try{
      const done=[];
      for(const k of keys){
        const entry=pend[k];
        if(!entry||!entry.name){done.push(k);continue}
        const ref=getCarFbRef(k)||getFbRef(k);
        if(!ref)break;
        try{
          await Promise.race([
            ref.set(entry),
            new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout')),4000))
          ]);
          done.push(k);
        }catch(e){}
      }
      if(done.length){
        const cur=loadPend();
        done.forEach(k=>delete cur[k]);
        savePend(cur);
      }
    }finally{_flushingPend=false}
  }
  function recordAddrHist(item){
    if(!item||!item.name)return;
    let by='',uid='';
    try{by=String(localStorage.getItem('USER_NAME')||'').trim();uid=String(localStorage.getItem('ADM_UID')||'').trim()}catch(e){}
    const u=upsertAddrHist(loadHist(),{name:item.name,lat:item.lat,lon:item.lon,ts:item.ts,by:item.by||by,uid:item.uid||uid});
    saveHist(u.map);
    if(u.dayKey&&u.itemKey&&u.entry){
      const sub=u.dayKey+'/'+u.itemKey;
      const rc=getCarFbRef(sub);
      const target=rc||getFbRef(sub);
      const off=typeof navigator!=='undefined'&&navigator.onLine===false;
      if(!target||off){queuePend(sub,u.entry);return}
      try{
        const pr=target.set(u.entry);
        if(pr&&typeof pr.then==='function'){
          pr.then(()=>dropPend(sub)).catch(()=>queuePend(sub,u.entry));
        }
      }catch(e){queuePend(sub,u.entry)}
    }
  }
  function fmtDayTitle(day){
    const now=Date.now(),tKey=histDayKey(now),yKey=histDayKey(now-86400000);
    if(day===tKey)return 'Сегодня';
    if(day===yKey)return 'Вчера';
    const parts=day.split('-');
    return parts.length===3?parts[2]+'.'+parts[1]+'.'+parts[0]:day;
  }
  function fmtTime(ts){
    const d=new Date(ts);
    return pad2(d.getHours())+':'+pad2(d.getMinutes());
  }
  let _histData={};
  function renderAddrHist(){
    const box=$('histList');if(!box)return;
    _histData=loadHist();
    const days=Object.keys(_histData).sort().reverse();
    if(!days.length){
      box.innerHTML='<div class="pt-empty"><div class="pt-empty-ic"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg></div><b>История адресов пуста</b><span>Добавляйте адреса в маршрут — они автоматически сохранятся здесь по дням.</span></div>';
      return;
    }
    box.innerHTML=days.map(day=>{
      const list=_histData[day]||[];
      const rows=list.map((it,idx)=>
        '<div class="hist-it" onclick="addFromHist(\''+esc(day)+'\','+idx+')">'
        +'<span class="hist-ic"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg></span>'
        +'<span class="hist-tx" data-no-i18n="1">'+esc(it.name)+'</span>'
        +'<span class="hist-tm">'+fmtTime(it.ts)+'</span>'
        +'<span class="hist-add">＋</span>'
        +'</div>'
      ).join('');
      return '<div class="hist-day col">'
        +'<div class="hist-day-hd" data-hist-day="1">'
        +'<span class="hist-day-t"><span class="hist-day-chv">▸</span><span>'+esc(fmtDayTitle(day))+'</span><span class="hist-cnt">'+list.length+'</span></span>'
        +'<span class="hist-day-acts">'
        +'<button type="button" class="hist-all" onclick="event.stopPropagation();addDayFromHist(\''+esc(day)+'\')">＋ Весь день</button>'
        +'<button type="button" class="hist-del" onclick="event.stopPropagation();delHistDay(\''+esc(day)+'\')" aria-label="Удалить день">🗑️</button>'
        +'</span></div>'
        +'<div class="hist-items">'+rows+'</div>'
        +'</div>';
    }).join('');
    box.querySelectorAll('[data-hist-day]').forEach(hd=>{
      hd.onclick=e=>{
        if(e.target&&e.target.closest&&e.target.closest('button'))return;
        const d=hd.closest('.hist-day');if(!d)return;
        d.classList.toggle('col');
        const ch=hd.querySelector('.hist-day-chv');
        if(ch)ch.textContent=d.classList.contains('col')?'▸':'▾';
      };
    });
  }
  async function syncAddrHistFromServer(){
    await flushAddrHistPending();
    const rc=getCarFbRef(''),ru=getFbRef('');
    if(!rc&&!ru)return;
    try{
      const readOne=ref=>ref?Promise.race([
        ref.once('value'),
        new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout')),4000))
      ]).then(s=>s&&s.val?s.val():null).catch(()=>null):Promise.resolve(null);
      const [cVal,uVal]=await Promise.all([readOne(rc),readOne(ru)]);
      let merged=loadHist(),changed=false;
      if(uVal&&typeof uVal==='object'){merged=mergeAddrHist(merged,uVal);changed=true}
      if(cVal&&typeof cVal==='object'){merged=mergeAddrHist(merged,cVal);changed=true}
      if(changed){
        saveHist(merged);
        const m=$('histMdl');
        if(m&&m.classList.contains('open'))renderAddrHist();
      }
    }catch(e){}
  }
  function openAddrHist(){
    if(window.checkUserPerm&&!checkUserPerm('hist_open'))return;
    const m=$('histMdl');if(!m)return;
    renderAddrHist();
    m.classList.add('open');
    syncAddrHistFromServer();
  }
  async function addFromHist(day,idx){
    if(window.checkUserPerm&&(!checkUserPerm('hist_add')||!checkUserPerm('route_add')))return;
    const list=_histData[day]||[],it=list[idx];
    if(!it)return;
    const dup=P.find(x=>normN(x.name)===normN(it.name)||isNear(x,it));
    if(dup&&typeof askC==='function'){
      const ok=await askC('Адрес уже есть в списке:\n«'+dup.name+'»\n\nДобавить ещё раз?','Добавить','⚠️');
      if(!ok)return;
    }
    P.push({name:it.name,lat:it.lat,lon:it.lon});
    save();
    recordAddrHist({name:it.name,lat:it.lat,lon:it.lon});
    renderAddrHist();
    window.toast&&toast('Адрес добавлен');
  }
  function addDayFromHist(day){
    if(window.checkUserPerm&&(!checkUserPerm('hist_add')||!checkUserPerm('route_add')))return;
    const list=_histData[day]||[];
    if(!list.length)return;
    let added=0;
    list.forEach(it=>{
      const dup=P.find(x=>normN(x.name)===normN(it.name)||isNear(x,it));
      if(!dup){
        P.push({name:it.name,lat:it.lat,lon:it.lon});
        added++;
      }
    });
    if(added>0){
      save();
      window.toast&&toast('Добавлено адресов: '+added);
      const m=$('histMdl');if(m)m.classList.remove('open');
    }else{
      window.toast&&toast('Все адреса этого дня уже в списке');
    }
  }
  async function delHistDay(day){
    if(window.checkUserPerm&&!checkUserPerm('hist_del'))return;
    const ok=typeof askC==='function'?await askC('Удалить историю за '+fmtDayTitle(day)+'?','Удалить','🗑️'):true;
    if(!ok)return;
    const cur=loadHist();
    delete cur[day];
    saveHist(cur);
    dropPendDay(day);
    const rc=getCarFbRef(day);
    if(rc){try{rc.remove().catch(()=>{})}catch(e){}}
    const r=getFbRef(day);
    if(r){try{r.remove().catch(()=>{})}catch(e){}}
    renderAddrHist();
    window.toast&&toast('День удалён из истории');
  }
  async function clearAddrHist(){
    if(window.checkUserPerm&&!checkUserPerm('hist_del'))return;
    const cur=loadHist();
    if(!Object.keys(cur).length){window.toast&&toast('История уже пуста');return}
    const ok=typeof askC==='function'?await askC('Очистить всю историю адресов?','Очистить','🗑️'):true;
    if(!ok)return;
    saveHist({});
    dropPend('');
    const rc=getCarFbRef('');
    if(rc){try{rc.remove().catch(()=>{})}catch(e){}}
    const r=getFbRef('');
    if(r){try{r.remove().catch(()=>{})}catch(e){}}
    renderAddrHist();
    window.toast&&toast('История адресов очищена');
  }
  window.recordAddrHist=recordAddrHist;
  window.openAddrHist=openAddrHist;
  window.addFromHist=addFromHist;
  window.addDayFromHist=addDayFromHist;
  window.delHistDay=delHistDay;
  window.clearAddrHist=clearAddrHist;
  window.flushAddrHistPending=flushAddrHistPending;
  window._addrHistUtils={histDayKey,histItemKey,pruneAddrHist,upsertAddrHist,mergeAddrHist};
  try{
    if(typeof window.addEventListener==='function')window.addEventListener('online',()=>{flushAddrHistPending()});
    if(typeof setTimeout==='function')setTimeout(()=>{flushAddrHistPending()},3500);
  }catch(e){}
})();
