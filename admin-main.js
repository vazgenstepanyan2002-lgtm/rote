// EuroBaza Admin · Main: вкладки Онлайн/Версия, диспетчер draw(), подписки Firebase, клики #view и вход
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
    OCR_CAT_NAMES, ADM_EMAIL, SUB_EMAIL, isSubAdm, admRawName, admTag,
    admVib, toast, showErr, denied,
    parseDev, accByUid, profName, dispName, dispHtml, srvNow, isLive, devs, aggMonths,
    downloadCsv, exportCrewMonthCsv, exportCarDetailCsv, copyReport, detail,
    openDialog, closeDialog, ask, askInput
  } = Adm;
 let offs=[],tick=null;
 let _attMonthOff=null,_attMonthYm='';
 let _carQtyOffs={},_carDocsOffs={},_carDocsModalCounts={},_carHistInFlight={};
 let _dmChOffs={};
 function listen(path,cb){
  const r=db.ref(path);
  const fn=r.on('value',s=>cb(s.val()),e=>denied(e,path));
  offs.push(()=>r.off('value',fn));
 }
 function listenMap(path,handlers,errCb){
  const r=db.ref(path);
  const onErr=errCb||(e=>denied(e,path));
  const onAdd=r.on('child_added',s=>{if(handlers.add)handlers.add(s.key,s.val())},onErr);
  const onChg=r.on('child_changed',s=>{if(handlers.chg)handlers.chg(s.key,s.val())},onErr);
  const onRem=r.on('child_removed',s=>{if(handlers.rem)handlers.rem(s.key)},onErr);
  offs.push(()=>{
   r.off('child_added',onAdd);
   r.off('child_changed',onChg);
   r.off('child_removed',onRem);
  });
 }
 function pruneOlderByKey(path,firstKeptKey){
  if(isSubAdm()||!firstKeptKey)return;
  const r=db.ref(path);
  if(typeof r.orderByKey!=='function')return;
  const q=r.orderByKey().endAt(firstKeptKey).limitToFirst(100);
  q.once('value').then(snap=>{
   const obj=snap.val()||{};
   const del={};let cnt=0;
   Object.keys(obj).forEach(k=>{if(k!==firstKeptKey){del[k]=null;cnt++}});
   if(cnt>0)db.ref(path).update(del).catch(()=>{});
  }).catch(()=>{});
 }
 let _drawT=null,_lastSlPrune=0,_lastChatPrune=0,_lastUsersCrewSig='';
 function scheduleDraw(delay){
  if(_drawT)return;
  _drawT=setTimeout(()=>{_drawT=null;draw()},delay||120);
 }
 function calcUsersCrewSig(uObj){
  return Object.keys(uObj||{}).sort().map(id=>{const u=uObj[id]||{};return id+':'+(u.car||'')+':'+(u.uname||'')+':'+(u.blocked?1:0)}).join('|');
 }
 function ensureCarBucket(code){
  if(!S.CARS||typeof S.CARS!=='object')S.CARS={};
  if(!S.CARS[code]||typeof S.CARS[code]!=='object')S.CARS[code]={qty:{},t:0,docs:{},hist:{}};
  return S.CARS[code];
 }
 function getActiveCarCodes(){
  const set=new Set(getCarsList());
  const sub=isSubAdm();
  Object.keys(S.USERS||{}).forEach(uid=>{
   const c=String((S.USERS[uid]&&S.USERS[uid].car)||'').trim().toUpperCase();
   if(c&&(!sub||c!=='ADMIN'))set.add(c);
  });
  return Array.from(set);
 }
 function onCarHotUpdate(code){
  if(S.TAB==='online'||S.TAB==='totals'||S.TAB==='crews')scheduleDraw(120);
  refreshCrewsMgr();
  const sumOv=g('admSumOv');
  if(sumOv&&sumOv.classList.contains('show')&&typeof sumOv._refresh==='function'&&(!sumOv.dataset.car||sumOv.dataset.car===code))sumOv._refresh();
 }
 function syncCarQtySubs(){
  const desired=new Set(getActiveCarCodes());
  Object.keys(_carQtyOffs).forEach(code=>{
   if(!desired.has(code)){
    try{_carQtyOffs[code]()}catch(e){}
    delete _carQtyOffs[code];
   }
  });
  desired.forEach(code=>{
   if(_carQtyOffs[code])return;
   const qRef=db.ref('cars/'+code+'/qty');
   const tRef=db.ref('cars/'+code+'/t');
   const qFn=qRef.on('value',s=>{
    ensureCarBucket(code).qty=s.val()||{};
    onCarHotUpdate(code);
   },e=>denied(e,'cars/'+code+'/qty'));
   const tFn=tRef.on('value',s=>{
    ensureCarBucket(code).t=+s.val()||0;
   },e=>denied(e,'cars/'+code+'/t'));
   _carQtyOffs[code]=()=>{qRef.off('value',qFn);tRef.off('value',tFn)};
  });
 }
 function syncCarDocsSubs(){
  const desired=new Set();
  if(S.TAB==='totals'){
   const cl=getCarsList();
   if(S.SEL!=='all'&&cl.includes(S.SEL))desired.add(S.SEL);
   else cl.forEach(c=>desired.add(c));
  }
  Object.keys(_carDocsModalCounts).forEach(code=>{
   if(_carDocsModalCounts[code]>0)desired.add(code);
  });
  Object.keys(_carDocsOffs).forEach(code=>{
   if(!desired.has(code)){
    try{_carDocsOffs[code]()}catch(e){}
    delete _carDocsOffs[code];
   }
  });
  desired.forEach(code=>{
   if(_carDocsOffs[code])return;
   const dRef=db.ref('cars/'+code+'/docs');
   const dFn=dRef.on('value',s=>{
    ensureCarBucket(code).docs=s.val()||{};
    if(S.TAB==='totals')scheduleDraw(120);
    const sumOv=g('admSumOv');
    if(sumOv&&sumOv.classList.contains('show')&&typeof sumOv._refresh==='function'&&(!sumOv.dataset.car||sumOv.dataset.car===code))sumOv._refresh();
   },e=>denied(e,'cars/'+code+'/docs'));
   _carDocsOffs[code]=()=>dRef.off('value',dFn);
  });
 }
 function watchCarDocs(code){
  if(!code)return()=>{};
  _carDocsModalCounts[code]=(_carDocsModalCounts[code]||0)+1;
  syncCarDocsSubs();
  let stopped=false;
  return()=>{
   if(stopped)return;
   stopped=true;
   _carDocsModalCounts[code]=(_carDocsModalCounts[code]||1)-1;
   if(_carDocsModalCounts[code]<=0)delete _carDocsModalCounts[code];
   syncCarDocsSubs();
  };
 }
 async function ensureCarsDocsLoaded(codes){
  const tok=S._sessTok;
  const list=(Array.isArray(codes)&&codes.length)?codes:getCarsList();
  const need=list.filter(code=>code&&!_carDocsOffs[code]);
  if(!need.length)return;
  await Promise.all(need.map(code=>db.ref('cars/'+code+'/docs').once('value').then(s=>{
   if(tok!==S._sessTok)return;
   ensureCarBucket(code).docs=s.val()||{};
  }).catch(e=>{if(tok===S._sessTok)denied(e,'cars/'+code+'/docs')})));
 }
 async function ensureCarsHistLoaded(codes,opts){
  const tok=S._sessTok;
  const force=!!(opts&&opts.force);
  const ttl=(opts&&opts.ttl)||60000;
  const list=(Array.isArray(codes)&&codes.length)?codes:getCarsList();
  const now=Date.now();
  const need=list.filter(code=>{
   if(!code)return false;
   if(_carHistInFlight[code])return true;
   if(force)return true;
   const at=S._carsHistAt&&S._carsHistAt[code];
   return !(at&&(now-at<ttl));
  });
  if(!need.length)return;
  S._carsHistLoading=true;
  const tasks=need.map(code=>{
   if(_carHistInFlight[code])return _carHistInFlight[code];
   const p=db.ref('cars/'+code+'/hist').once('value').then(s=>{
    if(tok!==S._sessTok)return;
    ensureCarBucket(code).hist=s.val()||{};
    if(!S._carsHistAt)S._carsHistAt={};
    S._carsHistAt[code]=Date.now();
   }).catch(e=>{if(tok===S._sessTok)denied(e,'cars/'+code+'/hist')}).finally(()=>{
    if(_carHistInFlight[code]===p)delete _carHistInFlight[code];
   });
   _carHistInFlight[code]=p;
   return p;
  });
  try{
   await Promise.all(tasks);
  }finally{
   if(tok===S._sessTok&&!Object.keys(_carHistInFlight).length){
    S._carsHistLoading=false;
    if(S.TAB==='totals'||S.TAB==='crews'){scheduleDraw(60);refreshCrewsMgr()}
   }
  }
 }
 function syncAttMonthSub(forceYm){
  if(S.TAB!=='att'){
   if(_attMonthOff){try{_attMonthOff()}catch(e){}_attMonthOff=null;_attMonthYm=''}
   S.ATT_LOADING=false;
   S.ATT_SCROLLED_YM='';
   return;
  }
  const ym=forceYm||S.ATT_YM;
  if(_attMonthOff&&_attMonthYm===ym)return;
  if(_attMonthOff){try{_attMonthOff()}catch(e){}_attMonthOff=null}
  _attMonthYm=ym;
  const hasCached=!!(S.ATT&&S.ATT.months&&Object.prototype.hasOwnProperty.call(S.ATT.months,ym));
  S.ATT_LOADING=!hasCached;
  const mRef=db.ref('attendance/months/'+ym);
  const mFn=mRef.on('value',s=>{
   if(!S.ATT||typeof S.ATT!=='object')S.ATT={};
   if(!S.ATT.months||typeof S.ATT.months!=='object')S.ATT.months={};
   S.ATT.months[ym]=s.val()||{};
   S.ATT_ERR=false;
   S.ATT_LOADING=false;
   if(S.TAB==='att'&&S.ATT_YM===ym)scheduleDraw(80);
  },e=>{
   S.ATT_ERR=true;
   S.ATT_LOADING=false;
   if(window._admPushErr)window._admPushErr('FB_DENIED','attendance/months/'+ym+': '+((e&&e.message)||e));
   if(S.TAB==='att')scheduleDraw(120);
  });
  _attMonthOff=()=>mRef.off('value',mFn);
 }
 function syncDmSubs(){
  const uids=new Set(Object.keys(S.USERS||{}));
  if(S.DM_UID)uids.add(S.DM_UID);
  const channels=isSubAdm()?['dlv']:['adm','dlv'];
  const desired=new Set();
  uids.forEach(uid=>{channels.forEach(ch=>desired.add(uid+':'+ch))});
  Object.keys(_dmChOffs).forEach(key=>{
   if(!desired.has(key)){
    try{_dmChOffs[key]()}catch(e){}
    delete _dmChOffs[key];
    if(S._admDmChInit)delete S._admDmChInit[key];
    const uid=key.split(':')[0];
    if(!uids.has(uid)&&S.DMS)delete S.DMS[uid];
   }
  });
  const lim=isSubAdm()?50:55;
  uids.forEach(uid=>{
   channels.forEach(ch=>{
    const key=uid+':'+ch;
    if(_dmChOffs[key])return;
    const baseRef=db.ref('dm/'+uid+'/'+ch);
    const q=typeof baseRef.limitToLast==='function'?baseRef.limitToLast(lim):baseRef;
    const fn=q.on('value',s=>{
     if(typeof Adm.onDmChannelSnap==='function')Adm.onDmChannelSnap(uid,ch,s.val());
    },e=>denied(e,'dm/'+uid+'/'+ch));
    _dmChOffs[key]=()=>q.off('value',fn);
   });
  });
 }
 function syncTabSubscriptions(){
  syncAttMonthSub();
  syncCarDocsSubs();
  if(S.TAB==='totals'){
   const cl=getCarsList();
   const arch=(S.ARCHIVED_CREWS||[]).map(x=>x.code);
   ensureCarsHistLoaded((S.SEL!=='all'&&cl.includes(S.SEL))?[S.SEL]:[...cl,...arch]);
  }else if(S.TAB==='crews'&&!isSubAdm()){
   ensureCarsHistLoaded([...S.CARS_LIST,...(S.ARCHIVED_CREWS||[]).map(x=>x.code)]);
  }
 }
 function stop(){
  S._sessTok=(S._sessTok||0)+1;
  offs.forEach(f=>{try{f()}catch(e){}});offs=[];
  if(_attMonthOff){try{_attMonthOff()}catch(e){}_attMonthOff=null;_attMonthYm=''}
  Object.keys(_carQtyOffs).forEach(k=>{try{_carQtyOffs[k]()}catch(e){}});_carQtyOffs={};
  Object.keys(_carDocsOffs).forEach(k=>{try{_carDocsOffs[k]()}catch(e){}});_carDocsOffs={};
  _carDocsModalCounts={};_carHistInFlight={};
  Object.keys(_dmChOffs).forEach(k=>{try{_dmChOffs[k]()}catch(e){}});_dmChOffs={};
  clearInterval(tick);tick=null;clearTimeout(_drawT);_drawT=null;
  if(typeof closeDialog==='function')closeDialog();
  if(typeof Adm.destroyMap==='function')Adm.destroyMap();
  if(typeof Adm.clearOcrPruneCache==='function')Adm.clearOcrPruneCache();
  if(typeof Adm.resetAiState==='function')Adm.resetAiState();
  if(typeof Adm.resetTariffsDraft==='function')Adm.resetTariffsDraft();
  if(typeof Adm.clearAttBusy==='function')Adm.clearAttBusy();
  _lastUsersCrewSig='';
  S.USERS={};S.ONLINE={};S.GEO={};S.SRV_OFF=0;S.LABELS={};S.ACCOUNTS={};S.CARS={};S.OCR_MAP={};S.OCR_Q='';S.TARIFFS={};
  S.CHAT=[];S.CHAT_OPEN=false;S.DMS={};S.DM_UID=null;S.DM_TAB='adm';
  S.ATT={};S.ATT_ERR=false;S.ATT_LOADING=false;S.ATT_SCROLLED_YM='';
  S._carsHistAt={};S._carsHistLoading=false;
  S.SUB_LOG=[];S.SUB_LOG_ERR=false;S.SUB_LOG_OPEN=false;S.SUB_LOG_CAT='all';S.SUB_LOG_Q='';
  S.OPEN={};S.ONL_CAR='all';S.ONL_Q='';
  S._admChatInit=false;S._admDmInit=false;S._admDmChInit={};S._admDmLegacyLoaded={};S._admDmNotif={};
  S._subCurPt=null;S._subFit=null;
 }
 function start(){
  stop();
  _lastUsersCrewSig='';
  S.USERS={};S.ONLINE={};S.GEO={};S.DMS={};S._admDmChInit={};S._admDmLegacyLoaded={};
  S._carsHistAt={};S._carsHistLoading=false;S.ATT_LOADING=false;
  if(!S.ATT||typeof S.ATT!=='object')S.ATT={};
  const onUsersPatch=(uid,val,type)=>{
   if(type==='rem'){delete S.USERS[uid]}
   else{S.USERS[uid]=val||{};showErr('')}
   const cSig=calcUsersCrewSig(S.USERS);
   const crewChanged=cSig!==_lastUsersCrewSig;
   _lastUsersCrewSig=cSig;
   if(type==='add'||type==='rem')syncDmSubs();
   if(crewChanged)syncCarQtySubs();
   Adm.updOcrTabBdg();
   if(S.TAB==='online')scheduleDraw(250);
   else if(S.TAB==='map'){if(!isSubAdm())scheduleDraw(350)}
   else if(S.TAB==='ocr'){scheduleDraw(200)}
   else if(S.TAB==='att'){if(crewChanged)scheduleDraw(200)}
   else if(S.TAB==='totals'){if(crewChanged)scheduleDraw(200)}
   else if(S.TAB==='ver'){scheduleDraw(400)}
   if(crewChanged)refreshCrewsMgr();
  };
  listenMap('users',{
   add:(k,v)=>onUsersPatch(k,v,'add'),
   chg:(k,v)=>onUsersPatch(k,v,'chg'),
   rem:k=>onUsersPatch(k,null,'rem')
  });
  {
   const offRef=db.ref('.info/serverTimeOffset');
   const offFn=offRef.on('value',s=>{S.SRV_OFF=Number(s.val())||0},()=>{});
   offs.push(()=>offRef.off('value',offFn));
   const connRef=db.ref('.info/connected');
   const connFn=connRef.on('value',s=>{if(typeof Adm.setLiveConn==='function')Adm.setLiveConn(!!s.val())},()=>{});
   offs.push(()=>connRef.off('value',connFn));
  }
  const onOnlinePatch=(uid,val,type)=>{
   if(type==='rem')delete S.ONLINE[uid];
   else S.ONLINE[uid]=val||{};
   if(S.TAB==='online')scheduleDraw(200);
   else if(S.TAB==='map'&&!isSubAdm())scheduleDraw(120);
  };
  listenMap('online',{
   add:(k,v)=>onOnlinePatch(k,v,'add'),
   chg:(k,v)=>onOnlinePatch(k,v,'chg'),
   rem:k=>onOnlinePatch(k,null,'rem')
  });
  if(!isSubAdm()){
   const onGeoPatch=(uid,val,type)=>{
    if(type==='rem')delete S.GEO[uid];
    else S.GEO[uid]=val||{};
    if(S.TAB==='map')scheduleDraw(120);
   };
   listenMap('geo',{
    add:(k,v)=>onGeoPatch(k,v,'add'),
    chg:(k,v)=>onGeoPatch(k,v,'chg'),
    rem:k=>onGeoPatch(k,null,'rem')
   });
  }else{
   S.GEO={};
  }
  syncCarQtySubs();
  listen('labels',v=>{
   S.LABELS=v||{};
   syncCrewsFromLabels();
   syncCarQtySubs();
   if(S.TAB==='totals')syncCarDocsSubs();
   if(!g('pushMgrOv'))scheduleDraw(120);
   refreshCrewsMgr();
  });
  if(!isSubAdm()){
   listen('accounts',v=>{S.ACCOUNTS=v||{};scheduleDraw(120)});
  }else{
   S.ACCOUNTS={};
  }
  syncDmSubs();
  listen('config/forceUpdate',v=>{S.FU=+v||0;if(S.TAB==='ver')scheduleDraw(120)});
  listen('config/ocrMap',v=>{S.OCR_MAP=v||{};Adm.updOcrTabBdg();if(S.TAB==='ocr')scheduleDraw(120)});
  listen('config/tariffs',v=>{
   S.TARIFFS=(v&&typeof v==='object')?v:{};
   if(window.EB_CATALOG&&typeof window.EB_CATALOG.applyTariffs==='function')window.EB_CATALOG.applyTariffs(S.TARIFFS);
   updTarTabBdg();
   const noUnsaved=!(typeof Adm.hasUnsavedTariffs==='function'&&Adm.hasUnsavedTariffs());
   if(noUnsaved&&typeof Adm.resetTariffsDraft==='function')Adm.resetTariffsDraft();
   if(S.TAB==='online'||S.TAB==='totals'||(S.TAB==='tariffs'&&noUnsaved))scheduleDraw(120);
   const sumOv=g('admSumOv');
   if(sumOv&&sumOv.classList.contains('show')&&typeof sumOv._refresh==='function')sumOv._refresh();
  });
  if(auth.currentUser&&auth.currentUser.uid){
   if(window.EuroPush){
    EuroPush.init({role:isSubAdm()?'subadmin':'admin',uid:isSubAdm()?'dlv':'admin',db,auth});
   }
  }
  {
   const onAttErr=(path,e)=>{
    S.ATT_ERR=true;
    if(window._admPushErr)window._admPushErr('FB_DENIED',path+': '+((e&&e.message)||e));
    if(S.TAB==='att')scheduleDraw(120);
   };
   const wRef=db.ref('attendance/workers');
   const wFn=wRef.on('value',s=>{
    if(!S.ATT||typeof S.ATT!=='object')S.ATT={};
    S.ATT.workers=s.val()||{};S.ATT_ERR=false;
    if(S.TAB==='att')scheduleDraw(120);
    refreshCrewsMgr();
   },e=>onAttErr('attendance/workers',e));
   offs.push(()=>wRef.off('value',wFn));
   const oRef=db.ref('attendance/crewOff');
   const oFn=oRef.on('value',s=>{
    if(!S.ATT||typeof S.ATT!=='object')S.ATT={};
    S.ATT.crewOff=s.val()||{};S.ATT_ERR=false;
    if(S.TAB==='att')scheduleDraw(120);
    refreshCrewsMgr();
   },e=>onAttErr('attendance/crewOff',e));
   offs.push(()=>oRef.off('value',oFn));
  }
  if(!isSubAdm()){
   const slBase=db.ref('subadminLog');
   const slRef=typeof slBase.limitToLast==='function'?slBase.limitToLast(305):slBase;
   const slFn=slRef.on('value',s=>{
    S.SUB_LOG_ERR=false;
    const obj=s.val()||{};
    const all=Object.keys(obj).map(k=>Object.assign({k:k},obj[k])).sort((a,b)=>(+b.t||0)-(+a.t||0));
    if(all.length>300){
     S.SUB_LOG=all.slice(0,300);
     if(Date.now()-_lastSlPrune>10000){
      _lastSlPrune=Date.now();
      const del={};all.slice(300).forEach(x=>{del[x.k]=null});
      db.ref('subadminLog').update(del).catch(()=>{});
      if(all.length>=305&&S.SUB_LOG.length)pruneOlderByKey('subadminLog',S.SUB_LOG[S.SUB_LOG.length-1].k);
     }
    }else{
     S.SUB_LOG=all;
    }
    if(S.SUB_LOG_OPEN&&!document.hidden){
     Adm.renderSubLog();
     markSubLogSeen();
    }else{
     updSubLogBdg();
    }
   },e=>{
    S.SUB_LOG_ERR=true;
    S.SUB_LOG=[];
    if(window._admPushErr)window._admPushErr('FB_DENIED','subadminLog: '+((e&&e.message)||e));
    updSubLogBdg();
    if(S.SUB_LOG_OPEN)Adm.renderSubLog();
   });
   offs.push(()=>slRef.off('value',slFn));
  }else{
   S.SUB_LOG=[];S.SUB_LOG_ERR=false;updSubLogBdg();
  }
  {
   const chatBase=db.ref('chat');
   const chatRef=typeof chatBase.limitToLast==='function'?chatBase.limitToLast(55):chatBase;
   const chatFn=chatRef.on('value',s=>{
    const obj=s.val()||{};
    const all=Object.keys(obj).map(k=>Object.assign({k:k},obj[k])).sort((a,b)=>(+a.t||0)-(+b.t||0));
    let list=all;
    if(all.length>50){
     list=all.slice(-50);
     if(!isSubAdm()&&Date.now()-_lastChatPrune>10000){
      _lastChatPrune=Date.now();
      const del={};all.slice(0,all.length-50).forEach(x=>{del[x.k]=null});
      db.ref('chat').update(del).catch(()=>{});
      if(all.length>=55&&list.length)pruneOlderByKey('chat',list[0].k);
     }
    }
    if(S._admChatInit){
     const fresh=list.filter(m=>(+m.t||0)>S._admLastNotifT&&!m.adm);
     if(fresh.length){
      const lm=fresh[fresh.length-1];
      S._admLastNotifT=+lm.t||Date.now();
      try{localStorage.setItem('ADM_CHAT_NOTIF_T',String(S._admLastNotifT))}catch(e){}
      if(!S.CHAT_OPEN||document.hidden)Adm.admNotify((lm.name||'Водитель'),String(lm.txt||'').slice(0,140));
     }
    }else if(list.length){
     const mx=Math.max.apply(null,list.map(m=>+m.t||0));
     if(mx>S._admLastNotifT){S._admLastNotifT=mx;try{localStorage.setItem('ADM_CHAT_NOTIF_T',String(S._admLastNotifT))}catch(e){}}
    }
    S._admChatInit=true;S.CHAT=list;
    if(S.CHAT_OPEN&&!document.hidden){Adm.markAdmChatSeen();Adm.renderAdmChat()}else Adm.updAdmChatBdg();
   },e=>denied(e,'chat'));
   offs.push(()=>chatRef.off('value',chatFn));
  }
  loadPub();
  tick=setInterval(()=>{if(document.hidden)return;if(S.TAB==='online'||S.TAB==='ver'||(S.TAB==='map'&&!isSubAdm()))draw()},15000);
  if(auth.currentUser&&auth.currentUser.uid){
   const roleRef=db.ref('roles/'+auth.currentUser.uid);
   const roleFn=roleRef.on('value',s=>{
    const rv=s.val();
    const em=String((auth.currentUser&&auth.currentUser.email)||'').toLowerCase();
    let nextRole=(rv==='admin'||rv==='subadmin')?rv:null;
    if(!nextRole){
     if(em===ADM_EMAIL)nextRole='admin';
     else if(em===SUB_EMAIL)nextRole='subadmin';
    }
    if(!nextRole){
     toast('Доступ к админ-панели отозван',true);
     auth.signOut().catch(()=>{});
     return;
    }
    if(nextRole!==S.MY_ROLE){
     const wasSub=isSubAdm();
     S.MY_ROLE=nextRole;
     const nowSub=isSubAdm();
     if(wasSub!==nowSub){
      showErr('');
      if(typeof closeDialog==='function')closeDialog();
      if(typeof Adm.destroyMap==='function')Adm.destroyMap();
      if(nowSub&&(S.TAB==='crews'||S.TAB==='push'||S.TAB==='sublog'))S.TAB='online';
      S.DM_UID=null;S.CHAT_OPEN=false;
      document.querySelectorAll('.ov').forEach(o=>{if(o.id==='cOv')return;if(o.id==='dlgOv'){o.classList.remove('show');o.hidden=true}else if(typeof o._close==='function')o._close();else o.remove()});
      if(g('who')&&auth.currentUser)g('who').innerHTML=(nowSub?'<span>Доставка</span> · ':'')+'<span data-no-i18n="1">'+esc(auth.currentUser.email||'')+'</span>';
      start();draw();
      if(nowSub&&!S._subLoginLogged){
       S._subLoginLogged=true;
       logSubAct('sys','login','Вход в админ-панель',devInfo(navigator.userAgent));
      }
     }
    }
   },()=>{});
   offs.push(()=>roleRef.off('value',roleFn));
  }
 }
 async function loadPub(){
  if(!navigator.onLine){S.PUB=null;draw();return}
  let tm=null;
  try{
   const ac=typeof AbortController!=='undefined'?new AbortController():null;
   if(ac)tm=setTimeout(()=>ac.abort(),5000);
   const r=await fetch('version.json?t='+Date.now(),ac?{cache:'no-store',signal:ac.signal}:{cache:'no-store'});
   S.PUB=r.ok?((await r.json()).v||''):null;
  }catch(e){S.PUB=null}
  finally{if(tm)clearTimeout(tm)}
  draw();
 }

 // ===== Вкладки =====
 function drawOnline(){
  const L=devs(),now=srvNow();
  const on=L.filter(d=>isLive(d)).length,day=L.filter(d=>now-(d.u.t||0)<864e5).length;
  let h='<div class="tiles"><div class="tile"><b id="onlTileOn">'+on+'</b><span>онлайн</span></div><div class="tile"><b id="onlTileDay">'+day+'</b><span>за 24 часа</span></div><div class="tile"><b id="onlTileAll">'+L.length+'</b><span>всего</span></div></div>';

  const crewCount = c => L.filter(d => String(d.u.car||'').toUpperCase() === c).length;
  const crewOnCount = c => L.filter(d => String(d.u.car||'').toUpperCase() === c && isLive(d)).length;
  const noCrewCount = L.filter(d => !String(d.u.car||'').trim()).length;
  const noCrewOnCount = L.filter(d => !String(d.u.car||'').trim() && isLive(d)).length;

  let btnLabel = '🚚 Все экипажи';
  let btnBadge = '<span class="onl-badge">' + S.CARS_LIST.length + '</span>';
  if(S.ONL_CAR === 'none'){
    btnLabel = '🚫 Без экипажа';
    btnBadge = '<span class="onl-badge' + (noCrewOnCount ? ' on' : '') + '">' + (noCrewOnCount ? '🟢 ' : '') + noCrewCount + '</span>';
  } else if(S.ONL_CAR !== 'all'){
    const cc = crewCount(S.ONL_CAR), co = crewOnCount(S.ONL_CAR);
    btnLabel = '🚚 <span data-no-i18n="1">' + esc(S.ONL_CAR) + '</span>';
    btnBadge = '<span class="onl-badge' + (co ? ' on' : '') + '">' + (co ? '🟢 ' : '') + cc + '</span>';
  }

  h += '<div class="onl-bar">'
     + '<button type="button" id="btnCrewFlt" class="onl-btn' + (S.ONL_CAR !== 'all' ? ' active' : '') + '" data-act="open-onl-flt">'
     + '<span>' + btnLabel + '</span>' + btnBadge + '<span style="opacity:.6;font-size:10px;margin-left:2px">▾</span></button>'
     + '<input id="onlSrch" class="sum-srch" type="search" value="' + esc(S.ONL_Q) + '" placeholder="Поиск...">'
     + '</div><div id="onlRows">';
  const FL=S.ONL_CAR==='all'?L:S.ONL_CAR==='none'?L.filter(d=>!String(d.u.car||'').trim()):L.filter(d=>String(d.u.car||'').toUpperCase()===S.ONL_CAR);
  const qn=S.ONL_Q.trim().toLowerCase(),FL2=qn?FL.filter(d=>(dispName(d)+' '+(d.u.car||'')+' '+devName(d.u.ua)).toLowerCase().includes(qn)):FL;
  const rowsHtml=(!FL2.length?'<div class="mut box">'+(L.length?'Ничего не найдено.':'Данных пока нет.')+'</div>':'')+FL2.map(d=>{
   const live=isLive(d),acc=accByUid(d.id),blk=!!((acc&&acc.blocked)||d.u.blocked);
   const sub=isSubAdm();
   const car=String(d.u.car||'').toUpperCase();
   const metaParts=[
    esc(devInfo(d.u.ua)),
    esc((d.u.lang||'ru').toUpperCase()),
    esc(String(verFmt(d.u.v)||'').replace(/.20dd/,''))
   ].filter(Boolean);
   const pCfg=(S.LABELS&&S.LABELS.__push&&typeof S.LABELS.__push==='object')?S.LABELS.__push:null;
   const pushOffHtml=(!sub&&pCfg&&(pCfg.enabled===false||(pCfg.off&&pCfg.off[d.id])))?' <span class="u-chip u-off">🔕 Push выкл</span>':'';
   const metaHtml='<div class="u-meta">'+metaParts.join('<span class="u-sep">·</span>')+pushOffHtml+'</div>';
   const timeHtml='<span class="u-time'+(live?' live':'')+'">'+(live?'В сети':esc(ago(d.u.t)))+'</span>';
   if(!sub&&pCfg&&(pCfg.enabled===false||(pCfg.off&&pCfg.off[d.id]))){
    row2.push(pill('🔕 Push выкл','background:rgba(239,68,68,.12);border:1px solid rgba(239,68,68,.3);color:#fca5a5;'));
   }


   const blkBadge=blk?' <span style="display:inline-block;background:rgba(239,68,68,.2);border:1px solid rgba(239,68,68,.45);color:#fca5a5;font-size:10px;font-weight:800;padding:1px 6px;border-radius:99px;vertical-align:middle;margin-left:4px">🚫 БЛОК</span>':'';
   const icMsg='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>';
   const icEd='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
   const icKey='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>';
   const icBlk='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m4.9 4.9 14.2 14.2"/></svg>';
   const icOk='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
   const icPerm='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
   const icX='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
   const un=Adm.dmUnread(d.id);
   const dmBtn='<button class="dm-btn" data-act="dm" data-id="'+esc(d.id)+'" aria-label="Личный чат">'+icMsg+(un?'<span class="dm-bdg">'+(un>99?'99+':un)+'</span>':'')+'</button>';
   const editNameBtn=sub?'':'<button class="xb" style="background:rgba(168,85,247,.16);border-color:rgba(192,132,252,.38);color:#d8b4fe;display:inline-flex;align-items:center;justify-content:center" data-act="editname" data-id="'+esc(d.id)+'" aria-label="Изменить имя">'+icEd+'</button>';
   const parsePermsObj=raw=>{try{const o=typeof raw==='string'?JSON.parse(raw):raw;return(o&&typeof o==='object')?o:{}}catch(e){return{}}};
   const uPermsObj=parsePermsObj(d.u.perms);
   const deniedCnt=Object.keys(uPermsObj).filter(k=>uPermsObj[k]).length;
   const permBtn=sub?'':'<button type="button" class="perm-top-btn'+(deniedCnt?' has-deny':'')+'" data-act="perms" data-id="'+esc(d.id)+'" aria-label="Права и ограничения">'+icPerm+(deniedCnt?'<span>'+deniedCnt+'</span>':'')+'</button>';
   const pinBtn=(!sub&&acc)?'<button class="xb" style="background:rgba(250,204,21,.14);border-color:rgba(250,204,21,.35);color:#fde047;display:inline-flex;align-items:center;justify-content:center" data-act="pin" data-key="'+esc(acc.key)+'" aria-label="ПИН">'+icKey+'</button>':'';
   const blkBtn=sub?'':(blk
    ?'<button class="xb" style="background:rgba(16,185,129,.18);border-color:rgba(52,211,153,.4);color:#34d399;display:inline-flex;align-items:center;justify-content:center" data-act="block" data-id="'+esc(d.id)+'" data-key="'+esc(acc?acc.key:'')+'" data-blk="1" aria-label="Разблокировать">'+icOk+'</button>'
    :'<button class="xb" style="background:rgba(249,115,22,.16);border-color:rgba(249,115,22,.38);color:#fb923c;display:inline-flex;align-items:center;justify-content:center" data-act="block" data-id="'+esc(d.id)+'" data-key="'+esc(acc?acc.key:'')+'" data-blk="0" aria-label="Заблокировать">'+icBlk+'</button>');
   const delBtn=sub?'':'<button class="xb" style="display:inline-flex;align-items:center;justify-content:center" data-act="del" data-id="'+esc(d.id)+'" aria-label="Удалить">'+icX+'</button>';
   const rawSum=car==="ADMIN"?0:(car?Adm.parseCar(car).sum:d.cur.sum);
   const isZeroOrAdm=car==="ADMIN"||!(Number(rawSum)>0);
   const sumVal=car==="ADMIN"?'Админ':money(rawSum);

   return '<div class="row'+(blk?' blk-row':'')+'" style="cursor:default">'
    +'<div class="rm"><div class="rt" style="margin-bottom:3px;display:flex;align-items:center;gap:6px"><span class="dot'+(live&&!blk?' on':'')+'"></span><div'+(sub?' style="min-width:0;flex:1;display:flex;align-items:baseline;gap:6px;overflow:hidden"':' data-act="rename" data-id="'+esc(d.id)+'" style="min-width:0;flex:1;display:flex;align-items:baseline;gap:6px;overflow:hidden;cursor:pointer"')+'><span class="u-nm">'+dispHtml(d)+'</span>'+blkBadge+timeHtml+'</div>'+permBtn+(car==="ADMIN"?(sub?'<span style="flex-shrink:0;display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:11px;background:rgba(139,92,246,.16);border:1px solid rgba(167,139,250,.32);color:#c4b5fd;font-size:12.5px;font-weight:800;letter-spacing:.3px;line-height:1"><span style="font-size:13px">🛡️</span><span data-no-i18n="1">Admin</span></span>':'<button type="button" data-act="setcar" data-id="'+esc(d.id)+'" style="flex-shrink:0;display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:10px;background:rgba(139,92,246,.16);border:1px solid rgba(167,139,250,.32);color:#c4b5fd;font-size:12.5px;font-weight:800;letter-spacing:.3px;cursor:pointer;line-height:1"><span style="font-size:13px">🛡️</span><span data-no-i18n="1">Admin</span><span style="opacity:.65;font-size:10px">▾</span></button>'):car?'<button type="button" data-act="setcar" data-id="'+esc(d.id)+'" style="flex-shrink:0;display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:10px;background:rgba(16,185,129,.16);border:1px solid rgba(52,211,153,.32);color:#6ee7b7;font-size:12.5px;font-weight:800;letter-spacing:.4px;cursor:pointer;line-height:1"><span style="font-size:14px">🚚</span><span data-no-i18n="1">'+esc(car)+'</span><span style="opacity:.65;font-size:10px">▾</span></button>':'<button type="button" data-act="setcar" data-id="'+esc(d.id)+'" style="flex-shrink:0;display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:10px;background:rgba(245,158,11,.13);border:1px dashed rgba(251,191,36,.42);color:#fbbf24;font-size:11.5px;font-weight:700;cursor:pointer;line-height:1"><span>🚚</span><span>Экипаж</span><span style="opacity:.7;font-size:10px">▾</span></button>')+'</div>'
    +metaHtml+'</div>'
    +'<div class="rv'+(isZeroOrAdm?' rv-zero':'')+'">'+sumVal+'</div>'
    +dmBtn+editNameBtn+pinBtn+blkBtn+delBtn+'</div>';
  }).join('');
  const tail='</div>'+(L.length&&!isSubAdm()?'<div class="mut hint">Нажмите на имя водителя, чтобы задать префикс. Кнопка ✏️ меняет имя профиля.</div>':'');
  if(g('onlSrch')&&document.activeElement===g('onlSrch')&&g('onlRows')){
   if(g('onlTileOn'))g('onlTileOn').textContent=String(on);
   if(g('onlTileDay'))g('onlTileDay').textContent=String(day);
   if(g('onlTileAll'))g('onlTileAll').textContent=String(L.length);
   g('onlRows').innerHTML=rowsHtml;
   return;
  }
  g('view').innerHTML=h+rowsHtml+tail;
  const si=g('onlSrch');if(si)si.oninput=e=>{S.ONL_Q=e.target.value;drawOnline()};
 }
 

 function drawVer(){
  const L=devs(),by={};
  L.forEach(d=>{const v=d.u.v||'';by[v]=(by[v]||0)+1});
  const icRef='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>';
  let h='<div class="hero" style="padding:14px 16px"><span>Опубликованная версия</span><div class="hero-row"><b data-act="verInfo" data-ver="'+(S.PUB?esc(S.PUB):'')+'" style="font-size:22px;margin:0;'+(S.PUB?'cursor:pointer;text-decoration:underline dotted rgba(255,255,255,.35)':'')+'">'+(S.PUB===undefined?'…':S.PUB===null?'нет связи':esc(verFmt(S.PUB)))+'</b><a href="#" class="hero-re" data-act="pub">'+icRef+'<span>Проверить</span></a></div></div>';
  h+='<div class="sec">Версии на устройствах</div>';
  if(!L.length)h+='<div class="empty-box">Данных пока нет.</div>';
  h+=Object.keys(by).sort().reverse().map(v=>{
   const old=S.PUB&&v!==S.PUB;
   return '<div class="mr" data-act="verInfo" data-ver="'+esc(v)+'" style="cursor:pointer"><div class="rm"><div class="rt">'+esc(verFmt(v))+'</div><div class="rs">'+(old?'не последняя версия':'актуальная')+'</div></div><div class="rv'+(old?' warn':'')+'">'+by[v]+' устр. <span style="opacity:.6;margin-left:4px">›</span></div></div>';
  }).join('');
  h+='<div class="sec">Принудительное обновление</div>'
   +'<div class="box"><span>Отправляет всем устройствам команду перезагрузить приложение с сервера. Устройство обновится, когда приложение открыто и в нём не заполняется форма.</span><br><br>'
   +'<span>Последняя команда:</span> '+(S.FU?'<b data-no-i18n="1">'+esc(new Date(S.FU).toLocaleString(admLoc()))+'</b> (<b>'+esc(ago(S.FU))+'</b>)':'<b>ещё не отправлялась</b>')+'</div>'
   +'<button class="btn" style="display:flex;align-items:center;justify-content:center;gap:7px" data-act="force">'+icRef+'<span>Обновить у всех</span></button>';
  g('view').innerHTML=h;
 }
 function parseVerMs(v){
  if(!/^\d{14}$/.test(v||''))return 0;
  return Date.UTC(+v.slice(0,4),+v.slice(4,6)-1,+v.slice(6,8),+v.slice(8,10),+v.slice(10,12),+v.slice(12,14));
 }
 async function loadChangelog(){
  if(Array.isArray(S.CHANGELOG))return S.CHANGELOG;
  const fetchJson=async(u,opts)=>{
   let tm=null;
   try{
    const ac=typeof AbortController!=='undefined'?new AbortController():null;
    if(ac)tm=setTimeout(()=>ac.abort(),5000);
    const r=await fetch(u,ac?Object.assign({},opts,{signal:ac.signal}):opts);
    return r.ok?await r.json():null;
   }catch(e){return null}
   finally{if(tm)clearTimeout(tm)}
  };
  if(navigator.onLine){
   const d=await fetchJson('changelog.json?t='+Date.now(),{cache:'no-store'});
   if(d){S.CHANGELOG=d;return S.CHANGELOG}
  }
  const d2=await fetchJson('changelog.json',{});
  if(d2){S.CHANGELOG=d2;return S.CHANGELOG}
  return [];
 }
 function findChangelogEntry(list,v){
  if(!Array.isArray(list)||!list.length||!v)return null;
  let f=list.find(x=>x&&x.v===v);if(f)return f;
  if(v.length>=12){f=list.find(x=>x&&x.v&&x.v.slice(0,12)===v.slice(0,12));if(f)return f;}
  const tv=parseVerMs(v);if(!tv)return null;
  let best=null,bestD=300001;
  list.forEach(x=>{const tx=parseVerMs(x&&x.v);if(!tx)return;const d=Math.abs(tx-tv);if(d<bestD){bestD=d;best=x}});
  return best;
 }
 async function openVerInfoModal(v){
  if(!v)return;
  const lang=(typeof window.getLang==='function'?window.getLang():'ru')||'ru';
  const tr=val=>val&&typeof val==='object'?(val[lang]||val.ru||val.en||val.hy||''):(val||'');
  const list=await loadChangelog();
  const entry=findChangelogEntry(list,v);
  const onThisVer=devs().filter(d=>(d.u.v||'')===v);
  const isPub=S.PUB&&v===S.PUB;
  const ov=document.createElement('div');ov.className='ov';
  let body='<div style="padding:12px 14px">';
  body+='<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px">'
   +'<span style="font-size:12px;font-weight:700;padding:4px 9px;border-radius:999px;background:'+(isPub?'rgba(34,197,94,.16);color:#4ade80':'rgba(245,158,11,.16);color:#fbbf24')+'">'+(isPub?'Актуальная версия':'Не последняя версия')+'</span>'
   +'<span style="font-size:12px;color:#94a3b8">'+(onThisVer.length?onThisVer.length+' устр.':'На устройствах не найдена')+'</span></div>';
  if(entry){
   body+='<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:12px;padding:12px 14px;margin-bottom:12px">';
   if(Array.isArray(entry.items)&&entry.items.length){
    body+='<ul data-no-i18n="1" style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px;font-size:13px;line-height:1.4;color:#cbd5e1">'
     +entry.items.map(it=>'<li>'+esc(tr(it))+'</li>').join('')+'</ul>';
   }
   body+='</div>';
  }else{
   body+='<div style="background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:12px;padding:12px 14px;margin-bottom:12px;font-size:13px;color:#94a3b8">Подробное описание для этой версии не сохранено.</div>';
   if(list.length){
    body+='<div style="font-size:12px;font-weight:700;color:#94a3b8;text-transform:uppercase;margin:8px 0 6px">Что нового в последних версиях</div>';
    body+=list.slice(0,3).map(it=>'<div style="background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.06);border-radius:10px;padding:10px 12px;margin-bottom:8px"><div style="font-size:12px;color:#38bdf8;font-weight:700;margin-bottom:4px" data-no-i18n="1">'+esc(verFmt(it.v))+'</div><ul data-no-i18n="1" style="margin:0;padding-left:16px;font-size:12px;color:#cbd5e1;display:flex;flex-direction:column;gap:3px">'+(it.items||[]).map(x=>'<li>'+esc(tr(x))+'</li>').join('')+'</ul></div>').join('');
   }
  }
  if(onThisVer.length){
   body+='<div style="font-size:12px;font-weight:700;color:#94a3b8;text-transform:uppercase;margin:8px 0 6px">Устройства с этой версией</div>';
   body+='<div style="display:flex;flex-wrap:wrap;gap:6px">'+onThisVer.map(d=>{
    const car=String(d.u.car||'').trim().toUpperCase();
    return '<span data-no-i18n="1" style="font-size:12px;padding:4px 9px;border-radius:8px;background:rgba(148,163,184,.12);color:#e2e8f0">'+esc(dispName(d))+(car?' ('+esc(car)+')':'')+'</span>';
   }).join('')+'</div>';
  }
  body+='</div>';
  ov.innerHTML='<div class="dlg sel-dlg"><div class="sel-hd"><b>📦 <span data-no-i18n="1">'+esc(verFmt(v))+'</span></b><button type="button" class="sel-x">✕</button></div><div class="sel-list" style="max-height:70vh;overflow-y:auto">'+body+'</div></div>';
  document.body.appendChild(ov);
  const close=()=>{ov.classList.remove('show');setTimeout(()=>ov.remove(),180)};
  ov.querySelector('.sel-x').onclick=close;
  ov.onclick=e=>{if(e.target===ov)close()};
  requestAnimationFrame(()=>ov.classList.add('show'));
 }
 function updTarTabBdg(){
  const b=g('tarTabBdg');if(!b)return;
  if(isSubAdm()){b.hidden=true;return}
  const n=window.EB_CATALOG&&typeof window.EB_CATALOG.getCustomTariffsCount==='function'?window.EB_CATALOG.getCustomTariffsCount():0;
  b.hidden=!n;b.textContent=n>99?'99+':String(n);
 }
 let _nbLastTab=null,_nbFromTabPop=false,_nbTabSeq=0;
 function draw(){
  if(g('panel').hidden)return;
  Adm.updOcrTabBdg();
  updSubLogBdg();
  updTarTabBdg();
  const sub=isSubAdm();
  if(sub&&(S.TAB==='crews'||S.TAB==='sublog'))S.TAB='online';
  if(S.TAB!=='sublog')S.SUB_LOG_OPEN=false;
  if(_nbLastTab===null){_nbLastTab=S.TAB}
  else if(S.TAB!==_nbLastTab){
   if(!_nbFromTabPop&&window.NavBack){
    const prevTab=_nbLastTab;
    window.NavBack.push('admTab:'+(++_nbTabSeq),()=>{
     _nbFromTabPop=true;S.TAB=prevTab;
     try{draw()}finally{_nbFromTabPop=false}
    });
   }
   _nbLastTab=S.TAB;
  }
  const tabsEl=document.querySelector('.tabs');
  if(tabsEl){
   tabsEl.classList.toggle('sub-tabs',sub);
   tabsEl.style.gridTemplateColumns='';
  }
  const mapTab=document.querySelector('.tabs button[data-tab="map"]');
  const attTab=document.querySelector('.tabs button[data-tab="att"]');
  const ocrTab=document.querySelector('.tabs button[data-tab="ocr"]');
  const verTab=document.querySelector('.tabs button[data-tab="ver"]');
  const pushTab=document.querySelector('.tabs button[data-tab="push"]');
  const tariffsTab=document.querySelector('.tabs button[data-tab="tariffs"]');
  const sublogTab=document.querySelector('.tabs button[data-tab="sublog"]');
  const diagTab=document.querySelector('.tabs button[data-tab="diag"]');
  const admAttBtn=g('admAttBtn');
  const admAiBtn=g('admAiBtn');
  if(mapTab)mapTab.hidden=false;
  if(attTab)attTab.hidden=false;
  if(verTab)verTab.hidden=false;
  if(ocrTab)ocrTab.hidden=false;
  if(pushTab)pushTab.hidden=sub;
  if(tariffsTab)tariffsTab.hidden=false;
  if(sublogTab)sublogTab.hidden=sub;
  if(diagTab)diagTab.hidden=false;
  if(admAttBtn){admAttBtn.hidden=true;}
  if(admAiBtn){admAiBtn.hidden=sub;}
  if(sub&&S.SEL==='ADMIN')S.SEL='all';
  if(auth.currentUser&&!auth.currentUser.isAnonymous&&!g('panel').hidden)syncTabSubscriptions();
  document.querySelectorAll('.tabs button').forEach(b=>b.classList.toggle('on',!!b.dataset.tab&&b.dataset.tab===S.TAB));
  const st=window.scrollY;
  const keepAttScroll=S.TAB==='att'&&!!g('attWrap');
  if(S.TAB!=='map'&&typeof Adm.destroyMap==='function')Adm.destroyMap();
  if(S.TAB==='online')drawOnline();
  else if(S.TAB==='map')Adm.drawMap();
  else if(S.TAB==='att')Adm.drawAtt();
  else if(S.TAB==='totals')Adm.drawTotals();
  else if(S.TAB==='ocr')Adm.drawOcr();
  else if(S.TAB==='push')Adm.drawPushMgr();
  else if(S.TAB==='crews')drawCrews();
  else if(S.TAB==='tariffs')Adm.drawTariffs();
  else if(S.TAB==='sublog')Adm.drawSubLog();
  else if(S.TAB==='diag')Adm.drawDiag();
  else drawVer();
  if(!keepAttScroll)window.scrollTo(0,st);
 }

 
function openOnlCrewModal(){
  const L=devs();
  const crewCount = c => L.filter(d => String(d.u.car||'').toUpperCase() === c).length;
  const crewOnCount = c => L.filter(d => String(d.u.car||'').toUpperCase() === c && isLive(d)).length;
  const noCrewCount = L.filter(d => !String(d.u.car||'').trim()).length;
  const noCrewOnCount = L.filter(d => !String(d.u.car||'').trim() && isLive(d)).length;
  const onTotal = L.filter(d => isLive(d)).length;

  const ov=document.createElement('div');ov.className='ov';
  let items = '<div class="sel-it' + (S.ONL_CAR === 'all' ? ' on' : '') + '" data-c="all">'
            + '<div class="sel-it-l"><span class="sel-ic">🌐</span><div><div class="sel-it-nm">Все экипажи</div><div class="sel-it-sb">Все водители и устройства</div></div></div>'
            + '<div class="sel-it-r"><span class="onl-badge' + (onTotal ? ' on' : '') + '">' + S.CARS_LIST.length + '</span></div></div>';

  S.CARS_LIST.forEach(c => {
    const total = crewCount(c), on = crewOnCount(c);
    const badge = '<span class="onl-badge' + (on ? ' on' : '') + '">' + (on ? '🟢 ' + on + ' / ' : '') + total + '</span>';
    const crewNames = devs().filter(x => String(x.u.car||'').toUpperCase() === c).map(x => dispName(x)).join(', ');
    items += '<div class="sel-it' + (S.ONL_CAR === c ? ' on' : '') + '" data-c="' + c + '">'
           + '<div class="sel-it-l"><span class="sel-ic">🚚</span><div><div class="sel-it-nm"><span>Экипаж</span> <span data-no-i18n="1">' + c + '</span></div><div class="sel-it-sb">' + (crewNames ? '<span data-no-i18n="1">' + esc(crewNames) + '</span>' : 'Нет назначенных водителей') + '</div></div></div>'
           + '<div class="sel-it-r">' + badge + '</div></div>';
  });

  items += '<div class="sel-it' + (S.ONL_CAR === 'none' ? ' on' : '') + '" data-c="none">'
         + '<div class="sel-it-l"><span class="sel-ic" style="background:rgba(245,158,11,.14);border-color:rgba(245,158,11,.35);color:#fbbf24">🚫</span><div><div class="sel-it-nm">Без экипажа</div><div class="sel-it-sb">Водители без назначенного экипажа</div></div></div>'
         + '<div class="sel-it-r"><span class="onl-badge' + (noCrewOnCount ? ' on' : '') + '">' + (noCrewOnCount ? '🟢 ' + noCrewOnCount + ' / ' : '') + noCrewCount + '</span></div></div>';

  ov.innerHTML = '<div class="dlg sel-dlg"><div class="sel-hd"><b>🚚 Фильтр по экипажам</b><button type="button" class="sel-x">✕</button></div><div class="sel-list">' + items + '</div></div>';
  document.body.appendChild(ov);
  const close = () => { ov.classList.remove('show'); setTimeout(() => ov.remove(), 180); };
  ov.querySelector('.sel-x').onclick = close;
  ov.onclick = e => {
    if(e.target === ov){ close(); return; }
    const it = e.target.closest('.sel-it'); if(!it) return;
    S.ONL_CAR = it.dataset.c || 'all';
    close();
    drawOnline();
  };
  requestAnimationFrame(() => ov.classList.add('show'));
}

function openPermsModal(uid){
  if(isSubAdm()||!uid||!S.USERS[uid])return;
  const d=parseDev(uid,S.USERS[uid]);
  const curPerms=(()=>{try{const o=typeof d.u.perms==='string'?JSON.parse(d.u.perms):d.u.perms;return Object.assign({},(o&&typeof o==='object')?o:{})}catch(e){return{}}})();
  const GROUPS=[
    {title:'Маршруты и навигация',items:[
      {k:'route_add',n:'Добавление адресов'},
      {k:'route_voice',n:'Голосовой ввод адреса'},
      {k:'route_go',n:'Построение маршрута'},
      {k:'route_clear',n:'Очистка списка / маршрута'},
      {k:'route_shift',n:'Переключение смены (День/Ночь)'},
      {k:'route_map',n:'Карта маршрута'},
      {k:'route_pts',n:'Точки без адреса (просмотр)'},
      {k:'route_pts_add',n:'Добавление / удаление точек'},
      {k:'hist_open',n:'История адресов (просмотр)'},
      {k:'hist_add',n:'Добавление из истории адресов'},
      {k:'hist_del',n:'Удаление / очистка истории адресов'}
    ]},
    {title:'Бонусы и накладные',items:[
      {k:'bon_open',n:'Открытие раздела «Бонусы»'},
      {k:'bon_edit',n:'Изменение количества (+ / − / ввод)'},
      {k:'bon_save',n:'Сохранение / удаление итогов месяца'},
      {k:'bon_reset',n:'Обнуление количеств'},
      {k:'bon_sum',n:'Просмотр итогов и сумм'},
      {k:'bon_excel',n:'Выгрузка таблицы Excel'},
      {k:'bon_docs',n:'История накладных'}
    ]},
    {title:'Сканер и связь',items:[
      {k:'ocr_cam',n:'Сканер накладных (OCR)'},
      {k:'chat',n:'Общий чат'},
      {k:'dm',n:'Личные сообщения (ЛС)'}
    ]},
    {title:'Профиль и настройки',items:[
      {k:'pin',n:'Смена ПИН-кода'},
      {k:'lang',n:'Смена языка'}
    ]}
  ];
  const totalPerms=GROUPS.reduce((a,g)=>a+g.items.length,0);
  const icLock='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
  const icLockSm='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
  const icUnlkSm='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>';
  const countDenied=()=>Object.keys(curPerms).filter(k=>curPerms[k]).length;
  const ov=document.createElement('div');ov.className='ov';
  const renderList=()=>{
    let h='<div class="perm-hint">Включите переключатель на функции, чтобы <b>запретить</b> её для этого пользователя.</div>';
    h+='<div class="perm-qacts"><button type="button" class="perm-qbtn deny" id="permAllDeny">'+icLockSm+'<span>Запретить всё</span></button><button type="button" class="perm-qbtn allow" id="permAllAllow">'+icUnlkSm+'<span>Разрешить всё</span></button></div>';
    GROUPS.forEach(gr=>{
      h+='<div class="perm-grp-t">'+esc(gr.title)+'</div><div class="perm-grp-card">';
      gr.items.forEach(it=>{
        const denied=!!curPerms[it.k];
        h+='<div class="perm-row'+(denied?' is-denied':'')+'" data-pk="'+it.k+'"><div><div class="perm-row-t">'+esc(it.n)+'</div><div class="perm-row-s">'+(denied?'Запрещено администратором':'Разрешено')+'</div></div><div class="perm-sw"></div></div>';
      });
      h+='</div>';
    });
    return h;
  };
  ov.innerHTML='<div class="dlg perm-dlg"><div class="perm-hd"><div class="perm-hd-l"><div class="perm-hd-ic">'+icLock+'</div><div style="min-width:0"><div class="perm-hd-t" data-no-i18n="1">'+esc(dispName(d))+'</div><div class="perm-hd-s" id="permHdStat"></div></div></div><button type="button" class="perm-hd-x" aria-label="Закрыть">✕</button></div><div class="perm-body" id="permBody">'+renderList()+'</div><div class="perm-ft"><button type="button" class="perm-cnl" id="permCnl">Отмена</button><button type="button" class="perm-save" id="permSave">Сохранить</button></div></div>';
  document.body.appendChild(ov);
  requestAnimationFrame(()=>ov.classList.add('show'));
  const close=()=>{ov.classList.remove('show');setTimeout(()=>ov.remove(),180)};
  ov.querySelector('.perm-hd-x').onclick=close;
  ov.querySelector('#permCnl').onclick=close;
  ov.onclick=e=>{if(e.target===ov)close()};
  const body=ov.querySelector('#permBody'),statEl=ov.querySelector('#permHdStat');
  const syncRows=()=>{
    const dc=countDenied();
    if(statEl)statEl.textContent=dc?('Запрещено функций: '+dc+' из '+totalPerms):'Все функции разрешены';
    body.querySelectorAll('.perm-row').forEach(r=>{
      const k=r.dataset.pk,denied=!!curPerms[k];
      r.classList.toggle('is-denied',denied);
      const sb=r.querySelector('.perm-row-s');
      if(sb)sb.textContent=denied?'Запрещено администратором':'Разрешено';
    });
  };
  syncRows();
  body.addEventListener('click',e=>{
    if(e.target.closest('#permAllDeny')){GROUPS.forEach(g=>g.items.forEach(it=>{curPerms[it.k]=true}));syncRows();return}
    if(e.target.closest('#permAllAllow')){Object.keys(curPerms).forEach(k=>delete curPerms[k]);syncRows();return}
    const row=e.target.closest('.perm-row');
    if(!row)return;
    const k=row.dataset.pk;
    if(curPerms[k])delete curPerms[k];else curPerms[k]=true;
    syncRows();
  });
  ov.querySelector('#permSave').onclick=async()=>{
    const btn=ov.querySelector('#permSave');btn.disabled=true;btn.textContent='Сохранение...';
    const out={};
    Object.keys(curPerms).forEach(k=>{if(curPerms[k])out[k]=true});
    try{
      await db.ref('users/'+uid+'/perms').set(Object.keys(out).length?JSON.stringify(out):null);
      toast('Права пользователя обновлены');
      close();
    }catch(err){
      btn.disabled=false;btn.textContent='Сохранить';
      toast('Ошибка сохранения прав',true);
    }
  };
}

function openCarModal(uid){
  if(!uid||!S.USERS[uid])return;
  const d=parseDev(uid,S.USERS[uid]),curCar=String(d.u.car||'').toUpperCase();
  if(isSubAdm()&&curCar==='ADMIN'){toast('Нельзя менять экипаж администратора',true);return}
  const ov=document.createElement('div');ov.className='ov';
  const crewOf=c=>devs().filter(x=>String(x.u.car||'').toUpperCase()===c).map(x=>dispName(x)).join(', ');
  let items='<div class="sel-it'+(!curCar?' on':'')+'" data-c=""><div class="sel-it-l"><span class="sel-ic" style="background:rgba(245,158,11,.14);border-color:rgba(245,158,11,.35);color:#fbbf24">🚫</span><div><div class="sel-it-nm">Без экипажа</div><div class="sel-it-sb">Начисление бонусов заблокировано</div></div></div><div class="sel-it-r"><span class="sel-chk">✓</span></div></div>';
  items+=S.CARS_LIST.map(c=>{
   const on=curCar===c,crew=crewOf(c),nt=(S.CREWS_META[c]&&S.CREWS_META[c].note)||'';
   const sb=nt&&crew?('<span data-no-i18n="1">'+esc(nt)+'</span> · <span data-no-i18n="1">'+esc(crew)+'</span>'):(crew?'<span data-no-i18n="1">'+esc(crew)+'</span>':(nt?'<span data-no-i18n="1">'+esc(nt)+'</span>':'Экипаж свободен'));
   return '<div class="sel-it'+(on?' on':'')+'" data-c="'+c+'"><div class="sel-it-l"><span class="sel-ic">🚚</span><div><div class="sel-it-nm"><span>Экипаж</span> <span data-no-i18n="1">'+c+'</span></div><div class="sel-it-sb">'+sb+'</div></div></div><div class="sel-it-r"><span class="sel-chk">✓</span></div></div>';
  }).join('');
  if(!isSubAdm()){
   items+='<div class="sel-it'+(curCar==="ADMIN"?' on':'')+'" data-c="ADMIN"><div class="sel-it-l"><span class="sel-ic" style="background:rgba(167,139,250,.15);border-color:rgba(167,139,250,.4);color:#c4b5fd">🛡️</span><div><div class="sel-it-nm" data-no-i18n="1">Admin</div><div class="sel-it-sb">Открыть бонусы (скрыто из списков)</div></div></div><div class="sel-it-r"><span class="sel-chk">✓</span></div></div>';
  }
  ov.innerHTML='<div class="dlg sel-dlg"><div class="sel-hd"><b>🚚 <span>Экипаж</span>: <span data-no-i18n="1">'+esc(dispName(d))+'</span></b><button type="button" class="sel-x">✕</button></div><div class="sel-list">'+items+'</div></div>';
  document.body.appendChild(ov);
  const close=()=>{ov.classList.remove('show');setTimeout(()=>ov.remove(),180)};
  ov.querySelector('.sel-x').onclick=close;
  ov.onclick=async e=>{
   if(e.target===ov){close();return}
   const it=e.target.closest('.sel-it');if(!it)return;
   const nc=it.dataset.c;close();
   try{
    await db.ref('users/'+uid+'/car').set(nc||null);
    let moved = false, attMoved = false;
    if (nc && nc !== "ADMIN") {
     const hasOld = !isSubAdm() && ((+d.cur.sum > 0) || (d.hist && Object.keys(d.hist).length > 0));
     if (hasOld && await ask("У водителя есть личные бонусы (" + money(d.cur.sum) + "). Перенести их в общий котёл экипажа " + nc + "?", { title: "Перенос бонусов", okText: "Перенести" })) {
      moved = await Adm.migrateDevToCar(uid, nc);
     }
     const wObj = (S.ATT && S.ATT.workers) || {};
     const uNames = [S.LABELS[uid], profName(d)].filter(Boolean).map(s => String(s).trim().toLowerCase());
     const matchWid = Object.keys(wObj).find(k => {
      const w = wObj[k];
      if (!w || !w.name) return false;
      return String(w.car || '').toUpperCase() === nc && uNames.includes(String(w.name).trim().toLowerCase());
     });
     if (matchWid && await ask('В табеле экипажа ' + nc + ' уже есть добавленный вручную «' + wObj[matchWid].name + '». Перенести всю его статистику на этот аккаунт и убрать дубликат?', { title: 'Перенос табеля', okText: 'Перенести' })) {
      await Adm.attMergeManualToApp(matchWid, uid);
      attMoved = true;
     }
    }
    if (nc !== curCar || moved || attMoved) {
     const drvNm = dispName(d);
     const det = drvNm + ': ' + (curCar || 'Без экипажа') + ' → ' + (nc || 'Без экипажа') + (moved ? ' · бонусы перенесены' : '') + (attMoved ? ' · табель перенесён' : '');
     logSubAct('crew', 'set_car', nc ? 'Назначен экипаж водителю' : 'Снят экипаж у водителя', det, { car: nc || curCar, target: drvNm });
    }
    toast(nc === "ADMIN" ? "Включён режим Админ" : (nc ? ('Назначен экипаж ' + nc + (moved ? ' · бонусы перенесены' : '') + (attMoved ? ' · табель перенесён' : '')) : 'Экипаж снят'));
   }catch(err){toast('Ошибка сохранения',true)}
  };
  requestAnimationFrame(()=>ov.classList.add('show'));
 }

function openSelectModal(){
  const CL=Adm.allCars(),ov=document.createElement('div');ov.className='ov';
  const totSum=CL.reduce((a,c)=>a+c.sum,0);
  let items='<div class="sel-it'+(S.SEL==='all'?' on':'')+'" data-val="all"><div class="sel-it-l"><span class="sel-ic">🚚</span><div><div class="sel-it-nm">Все экипажи</div><div class="sel-it-sb">Экипажей: '+S.CARS_LIST.length+'</div></div></div><div class="sel-it-r"><span class="sel-it-sm">'+money(totSum)+'</span><span class="sel-chk">✓</span></div></div>';
  items+=CL.map(c=>{
   const on=S.SEL===c.code,isAdm=c.code==='ADMIN';
   const ic=isAdm?'<span class="sel-ic" style="background:rgba(167,139,250,.15);border-color:rgba(167,139,250,.4);color:#c4b5fd">🛡️</span>':'<span class="sel-ic" data-no-i18n="1" style="font-weight:800;font-size:13px">'+c.code+'</span>';
   const nm=isAdm?'<span data-no-i18n="1">Admin</span>':('<span>Экипаж</span> <span data-no-i18n="1">'+c.code+'</span>');
   const nt=!isAdm&&S.CREWS_META[c.code]&&S.CREWS_META[c.code].note||'';
   const subTxt=c.crew.length?((nt?'<span data-no-i18n="1">'+esc(nt)+'</span> · ':'')+'<span data-no-i18n="1">'+esc(c.crew.join(', '))+'</span>'):(isAdm?'Администратор':(nt?'<span data-no-i18n="1">'+esc(nt)+'</span>':'Экипаж не назначен'));
   return '<div class="sel-it'+(on?' on':'')+'" data-val="'+c.code+'"><div class="sel-it-l">'+ic+'<div><div class="sel-it-nm">'+nm+'</div><div class="sel-it-sb">'+subTxt+'</div></div></div><div class="sel-it-r"><span class="sel-it-sm">'+money(c.sum)+'</span><span class="sel-chk">✓</span></div></div>';
  }).join('');
  const mgrBtn=!isSubAdm()?'<button type="button" class="cmg-sel-mgr" id="selCrewsMgr">⚙️ Управление экипажами</button>':'';
  ov.innerHTML='<div class="dlg sel-dlg"><div class="sel-hd"><b>Выберите экипаж</b><button type="button" class="sel-x">✕</button></div><div class="sel-list">'+items+'</div>'+mgrBtn+'</div>';
  document.body.appendChild(ov);
  const close=()=>{ov.classList.remove('show');setTimeout(()=>ov.remove(),180)};
  ov.querySelector('.sel-x').onclick=close;
  const mb=ov.querySelector('#selCrewsMgr');
  if(mb)mb.onclick=()=>{close();setTimeout(()=>openCrewsManagerModal(),190)};
  ov.onclick=e=>{if(e.target===ov){close();return}const it=e.target.closest('.sel-it');if(it){S.SEL=it.dataset.val;close();draw()}};
  requestAnimationFrame(()=>ov.classList.add('show'));
 }
 function renderCrewsListInto(listEl, tEl){
  if(!listEl)return;
  const offRank=wd=>(wd>=1&&wd<=6)?wd:(wd===0?7:8);
  const ordered=S.CARS_LIST.map((cd,idx)=>({cd,idx})).sort((a,b)=>(offRank(getCrewOff(a.cd))-offRank(getCrewOff(b.cd)))||(a.idx-b.idx));
  const wObj=(S.ATT&&S.ATT.workers)||{};
  let busyCnt=0;
  const icEd='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
  const icArch='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="5" rx="1"/><path d="M4 9v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9"/><path d="M10 13h4"/></svg>';
  const icRest='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>';
  const icSum='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6M9 16h6"/></svg>';
  const icDel='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
  const cards=ordered.map(({cd})=>{
   const offLbl=getCrewOffLbl(cd);
   const note=(S.CREWS_META[cd]&&S.CREWS_META[cd].note)||'';
   const appDrvs=devs().filter(d=>{
    if(String(d.u.car||'').toUpperCase()!==cd)return false;
    const acc=accByUid(d.id);
    return !((acc&&acc.blocked)||d.u.blocked);
   }).map(d=>S.LABELS[d.id]||profName(d)||devName(d.u.ua));
   const manDrvs=Object.keys(wObj).map(k=>wObj[k]).filter(w=>w&&w.name&&String(w.car||'').toUpperCase()===cd).map(w=>String(w.name).trim());
   const allMems=[...appDrvs,...manDrvs];
   if(allMems.length)busyCnt++;
   const carInfo=Adm.parseCar(cd);
   const histCnt=Object.keys(carInfo.hist||{}).filter(k=>carInfo.hist[k]).length;
   const metaParts=[];
   if(carInfo.sum>0||carInfo.qty>0)metaParts.push('<span>'+money(carInfo.sum)+'</span> · <span style="color:#94a3b8">'+fm(carInfo.qty)+' шт</span>');
   if(histCnt>0)metaParts.push('<span style="color:#94a3b8">Архив: '+histCnt+'</span>');
   return '<div class="cmg-card">'
    +'<div class="cmg-card-l"><span class="cmg-code" data-no-i18n="1">'+esc(cd)+'</span>'
    +'<div class="cmg-info"><div class="cmg-top"><span class="cmg-nm"><span>Экипаж</span> <span data-no-i18n="1">'+esc(cd)+'</span></span><span class="cmg-off">'+(offLbl?offLbl:'Без вых.')+'</span></div>'
    +(note?'<div class="cmg-note" data-no-i18n="1">'+esc(note)+'</div>':'')
    +'<div class="cmg-sub">'+(allMems.length?'<span data-no-i18n="1">'+esc(allMems.join(', '))+'</span>':'Свободен')+'</div>'
    +(metaParts.length?'<div class="cmg-meta">'+metaParts.join(' · ')+'</div>':'')
    +'</div></div>'
    +'<div class="cmg-acts">'
    +'<button type="button" class="cmg-act ed" data-cmg="edit" data-code="'+esc(cd)+'" aria-label="Настроить">'+icEd+'</button>'
    +'<button type="button" class="cmg-act ar" data-cmg="arch" data-code="'+esc(cd)+'" aria-label="В архив" title="В архив">'+icArch+'</button>'
    +'<button type="button" class="cmg-act dl" data-cmg="del" data-code="'+esc(cd)+'" aria-label="Удалить">'+icDel+'</button>'
    +'</div></div>';
  });
  const sAll=g('cmgStatAll'),sBusy=g('cmgStatBusy'),sFree=g('cmgStatFree');
  if(sAll)sAll.textContent=String(S.CARS_LIST.length);
  if(sBusy)sBusy.textContent=String(busyCnt);
  if(sFree)sFree.textContent=String(Math.max(0,S.CARS_LIST.length-busyCnt));
  if(tEl)tEl.textContent='Все экипажи ('+S.CARS_LIST.length+')';
  const archList=S.ARCHIVED_CREWS||[];
  let html=cards.length?cards.join(''):'<div class="empty-box">Экипажей пока нет. Нажмите «Добавить новый экипаж».</div>';
  if(archList.length){
   const archCards=archList.map(x=>{
    const cd=x.code,carInfo=Adm.parseCar(cd);
    const histCnt=Object.keys(carInfo.hist||{}).filter(k=>carInfo.hist[k]).length;
    const dStr=x.archivedAt?new Date(x.archivedAt).toLocaleDateString('ru-RU'):'';
    const metaParts=[];
    if(carInfo.sum>0||carInfo.qty>0)metaParts.push('<span>'+money(carInfo.sum)+'</span> · <span style="color:#94a3b8">'+fm(carInfo.qty)+' шт</span>');
    if(histCnt>0)metaParts.push('<span style="color:#94a3b8">Месяцев: '+histCnt+'</span>');
    return '<div class="cmg-card cmg-arch">'
     +'<div class="cmg-card-l"><span class="cmg-code" data-no-i18n="1">'+esc(cd)+'</span>'
     +'<div class="cmg-info"><div class="cmg-top"><span class="cmg-nm"><span>Экипаж</span> <span data-no-i18n="1">'+esc(cd)+'</span></span><span class="cmg-arch-bdg">Архив</span></div>'
     +(x.note?'<div class="cmg-note" data-no-i18n="1">'+esc(x.note)+'</div>':'')
     +(dStr?'<div class="cmg-sub">В архиве с '+esc(dStr)+'</div>':'')
     +(metaParts.length?'<div class="cmg-meta">'+metaParts.join(' · ')+'</div>':'')
     +'</div></div>'
     +'<div class="cmg-acts">'
     +'<button type="button" class="cmg-act sm" data-cmg="sum" data-code="'+esc(cd)+'" aria-label="Итоги" title="Итоги">'+icSum+'</button>'
     +'<button type="button" class="cmg-act rs" data-cmg="restore" data-code="'+esc(cd)+'" aria-label="Восстановить" title="Восстановить">'+icRest+'</button>'
     +'<button type="button" class="cmg-act dl" data-cmg="del-arch" data-code="'+esc(cd)+'" aria-label="Удалить навсегда" title="Удалить навсегда">'+icDel+'</button>'
     +'</div></div>';
   });
   html+='<div class="sec cmg-arch-sec">Архив экипажей ('+archList.length+')</div>'+archCards.join('');
  }
  listEl.innerHTML=html;
 }
 function refreshCrewsMgr(){
  if(S.TAB==='totals'){scheduleDraw(60);return}
  if(S.TAB==='crews'&&!isSubAdm()){
   renderCrewsListInto(g('cmgList'),g('cmgTitle'));
  }
 }
 function drawCrews(inTotals){
  if(isSubAdm()){S.TAB='online';drawOnline();return}
  const icPlus='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
  const seg=inTotals?'<div class="tot-seg"><button type="button" data-act="tot-sub" data-sub="totals"><span>Итоги</span></button><button type="button" class="on" data-act="tot-sub" data-sub="crews"><span>Экипажи</span><span class="tot-seg-cnt" data-no-i18n="1">'+S.CARS_LIST.length+'</span></button></div>':'';
  g('view').innerHTML=seg+'<div class="tiles">'
   +'<div class="tile"><b id="cmgStatAll" data-no-i18n="1">'+S.CARS_LIST.length+'</b><span>экипажей</span></div>'
   +'<div class="tile"><b id="cmgStatBusy" data-no-i18n="1">0</b><span>с водителями</span></div>'
   +'<div class="tile"><b id="cmgStatFree" data-no-i18n="1">0</b><span>свободных</span></div>'
   +'</div>'
   +'<button type="button" class="cmg-add-btn" id="cmgAddBtn">'+icPlus+'<span>Добавить новый экипаж</span></button>'
   +'<div class="sec" id="cmgTitle">Все экипажи ('+S.CARS_LIST.length+')</div>'
   +'<div class="cmg-list in-view" id="cmgList"></div>';
  ensureCarsHistLoaded([...S.CARS_LIST,...(S.ARCHIVED_CREWS||[]).map(x=>x.code)]);
  renderCrewsListInto(g('cmgList'),g('cmgTitle'));
  const ab=g('cmgAddBtn');if(ab)ab.onclick=()=>openCrewEditModal(null);
  const lb=g('cmgList');
  if(lb)lb.onclick=e=>{
   const btn=e.target.closest('[data-cmg]');if(!btn)return;
   const act=btn.dataset.cmg,code=btn.dataset.code;
   if(act==='edit')openCrewEditModal(code);
   else if(act==='arch')archiveCrew(code);
   else if(act==='restore')restoreCrew(code);
   else if(act==='sum')(async()=>{await ensureCarsHistLoaded([code]);const bkt=ensureCarBucket(code);if((!bkt.docs||!Object.keys(bkt.docs).length)&&db){try{const s=await db.ref('cars/'+code+'/docs').once('value');bkt.docs=(s&&s.val())||{}}catch(e){}}const c=Adm.parseCar(code),hasCur=c.qty>0||c.sum>0||Object.keys(bkt.docs||{}).length>0;if(hasCur){Adm.openAdmSumModal(code,'cur',true);return}const ks=Object.keys(c.hist||{}).filter(k=>c.hist[k]).sort((a,b)=>{const x=c.hist[a],y=c.hist[b];return(y.m||'')<(x.m||'')?-1:(y.m||'')>(x.m||'')?1:(y.t||0)-(x.t||0)});if(ks.length)Adm.openAdmSumModal(code,ks[0],true,{mergeMonth:true});else Adm.openAdmSumModal(code,'cur')})();
   else if(act==='del-arch')deleteCrew(code,true);
   else if(act==='del')deleteCrew(code);
  };
 }
 function openCrewsManagerModal(){
  if(isSubAdm())return;
  S.TAB='crews';
  draw();
 }
 function openCrewEditModal(editCode){
  if(isSubAdm())return;
  const isEdit=!!editCode;
  const oldCode=isEdit?String(editCode).trim().toUpperCase():'';
  const old=g('crewEditOv');if(old){if(typeof old._close==='function')old._close();else old.remove()}
  let selOff=isEdit?getCrewOff(oldCode):0;
  const curNote=isEdit&&S.CREWS_META[oldCode]?S.CREWS_META[oldCode].note||'':'';
  const allDrvs=devs().filter(d=>{
   const acc=accByUid(d.id),blk=!!((acc&&acc.blocked)||d.u.blocked);
   const c=String(d.u.car||'').toUpperCase();
   return !blk&&c!=='ADMIN';
  }).sort((a,b)=>(S.LABELS[a.id]||profName(a)||'').localeCompare(S.LABELS[b.id]||profName(b)||'','ru'));
  const selectedUids=new Set(isEdit?allDrvs.filter(d=>String(d.u.car||'').toUpperCase()===oldCode).map(d=>d.id):[]);
  const dayOpts=[[1,'Пн'],[2,'Вт'],[3,'Ср'],[4,'Чт'],[5,'Пт'],[6,'Сб'],[0,'Вс'],[-1,'Нет']];
  const ov=document.createElement('div');ov.id='crewEditOv';ov.className='ov';
  ov.innerHTML='<div class="dlg cmg-dlg">'
   +'<div class="sel-hd"><b>'+(isEdit?'<span>✏️ Настройка экипажа</span> <span data-no-i18n="1">'+esc(oldCode)+'</span>':'➕ Новый экипаж')+'</b><button type="button" class="sel-x">✕</button></div>'
   +'<div class="cmg-form">'
   +'<div class="cmg-lbl">Код экипажа (2–6 лат. букв/цифр)</div>'
   +'<input id="ceCode" class="dlg-inp cmg-code-inp" maxlength="6" autocomplete="off" autocapitalize="characters" placeholder="KK" value="'+esc(oldCode)+'">'
   +'<div class="cmg-lbl">Выходной день</div>'
   +'<div class="cmg-days" id="ceDays">'+dayOpts.map(([wd,lb])=>'<button type="button" class="cmg-day'+(wd===selOff?' on':'')+'" data-wd="'+wd+'">'+lb+'</button>').join('')+'</div>'
   +'<div class="cmg-lbl">Описание / авто (необязательно)</div>'
   +'<input id="ceNote" class="dlg-inp" maxlength="40" placeholder="Например: Газель, госномер..." value="'+esc(curNote)+'" style="margin-bottom:4px">'
   +'<div class="cmg-lbl">Водители в экипаже ('+allDrvs.length+')</div>'
   +'<div class="cmg-drv-box" id="ceDrvs">'+(allDrvs.length?allDrvs.map(d=>{
    const nm=S.LABELS[d.id]||profName(d)||devName(d.u.ua);
    const dCar=String(d.u.car||'').toUpperCase();
    const isOn=selectedUids.has(d.id);
    const carTag=dCar&&dCar!==oldCode?('<span class="cmg-drv-car"><span>сейчас:</span> <b data-no-i18n="1">'+esc(dCar)+'</b></span>'):(!dCar?'<span class="cmg-drv-car">Свободен</span>':'');
    return '<div class="cmg-drv'+(isOn?' on':'')+'" data-uid="'+esc(d.id)+'"><div style="min-width:0;flex:1"><div class="cmg-drv-nm" data-no-i18n="1">'+esc(nm)+'</div>'+carTag+'</div><span class="cmg-drv-chk">✓</span></div>';
   }).join(''):'<div class="mut" style="text-align:center;padding:10px;font-size:12px">Нет активных водителей</div>')+'</div>'
   +'<div id="ceErr" class="cmg-err"></div>'
   +'</div>'
   +'<div class="cmg-ft"><button type="button" class="dlg-no" id="ceNo">Отмена</button><button type="button" class="dlg-ok" id="ceSave">💾 Сохранить</button></div>'
   +'</div>';
  document.body.appendChild(ov);
  let closed=false,saving=false;
  const close=()=>{if(closed)return;closed=true;ov.classList.remove('show');document.removeEventListener('keydown',onK);setTimeout(()=>ov.remove(),180)};
  ov._close=close;
  const onK=e=>{if(e.key==='Escape'&&(!g('cOv')||g('cOv').hidden)){e.preventDefault();e.stopImmediatePropagation();close()}};
  document.addEventListener('keydown',onK);
  const codeInp=ov.querySelector('#ceCode'),noteInp=ov.querySelector('#ceNote'),errEl=ov.querySelector('#ceErr'),saveBtn=ov.querySelector('#ceSave');
  codeInp.oninput=()=>{
   const clean=codeInp.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6);
   if(codeInp.value!==clean)codeInp.value=clean;
   errEl.textContent='';
  };
  ov.querySelector('#ceDays').onclick=e=>{
   const b=e.target.closest('.cmg-day');if(!b)return;
   selOff=+b.dataset.wd;
   ov.querySelectorAll('#ceDays .cmg-day').forEach(x=>x.classList.toggle('on',x===b));
  };
  ov.querySelector('#ceDrvs').onclick=e=>{
   const row=e.target.closest('.cmg-drv');if(!row)return;
   const uid=row.dataset.uid;
   if(selectedUids.has(uid)){selectedUids.delete(uid);row.classList.remove('on')}
   else{selectedUids.add(uid);row.classList.add('on')}
  };
  ov.querySelector('.sel-x').onclick=close;
  ov.querySelector('#ceNo').onclick=close;
  ov.onclick=e=>{if(e.target===ov)close()};
  saveBtn.onclick=async()=>{
   if(saving)return;
   const newCode=codeInp.value.trim().toUpperCase();
   const newNote=noteInp.value.trim().slice(0,40);
   if(!isValidCrewCode(newCode)){
    errEl.textContent='Код: 2–6 латинских букв/цифр (минимум 1 буква, кроме ADMIN)';
    codeInp.focus();return;
   }
   const isRename=isEdit&&newCode!==oldCode;
   if((!isEdit||isRename)&&S.CARS_LIST.includes(newCode)){
    errEl.textContent='Экипаж «'+newCode+'» уже существует';
    codeInp.focus();return;
   }
   if((!isEdit||isRename)&&(S.ARCHIVED_CREWS||[]).some(x=>x.code===newCode)){
    errEl.textContent='Экипаж «'+newCode+'» в архиве — восстановите его в списке ниже';
    codeInp.focus();return;
   }
   if(isRename){
    const okRen=await ask('Переименовать экипаж «'+oldCode+'» → «'+newCode+'»?\n\nВсе водители, бонусы, архив и сотрудники табеля будут перенесены на новый код.',{title:'Переименование экипажа',okText:'Переименовать'});
    if(!okRen)return;
   }
   saving=true;saveBtn.disabled=true;
   const wasSel=isRename&&S.SEL===oldCode,wasOnl=isRename&&S.ONL_CAR===oldCode;
   try{
    const list=getCrewsConfigList();
    if(isEdit){
     const idx=list.findIndex(x=>x.code===oldCode);
     if(idx>=0)list[idx]={code:newCode,off:selOff,note:newNote};
     else list.push({code:newCode,off:selOff,note:newNote});
    }else{
     list.push({code:newCode,off:selOff,note:newNote});
    }
    let oldSnap=null;
    if(isRename){
     oldSnap=(await db.ref('cars/'+oldCode).once('value')).val();
     if(oldSnap){
      await db.ref('cars/'+newCode).set(oldSnap);
     }
     const wObj=(S.ATT&&S.ATT.workers)||{};
     const wOps=[];
     Object.keys(wObj).forEach(wid=>{
      if(wObj[wid]&&String(wObj[wid].car||'').toUpperCase()===oldCode){
       wOps.push(db.ref('attendance/workers/'+wid+'/car').set(newCode));
      }
     });
     if(wOps.length)await Promise.all(wOps);
     await db.ref('attendance/crewOff/'+oldCode).remove().catch(()=>{});
    }
    await db.ref('attendance/crewOff/'+newCode).remove().catch(()=>{});
    await saveCrewsConfig(list);
    // Применяем изменения состава водителей (включая перенос заблокированных при переименовании)
    const drvOps=[],handledUids=new Set();
    allDrvs.forEach(d=>{
     handledUids.add(d.id);
     const curC=String(d.u.car||'').toUpperCase();
     const wantIn=selectedUids.has(d.id);
     if(wantIn&&curC!==newCode){
      drvOps.push(db.ref('users/'+d.id+'/car').set(newCode));
     }else if(!wantIn&&isEdit&&curC===oldCode){
      drvOps.push(db.ref('users/'+d.id+'/car').set(null));
     }
    });
    if(isRename){
     devs().forEach(d=>{
      if(!handledUids.has(d.id)&&String(d.u.car||'').toUpperCase()===oldCode){
       drvOps.push(db.ref('users/'+d.id+'/car').set(newCode));
      }
     });
    }
    if(drvOps.length)await Promise.all(drvOps);
    if(isRename){
     if(oldSnap)await db.ref('cars/'+oldCode).remove();
     if(S._carsHistAt){delete S._carsHistAt[oldCode];delete S._carsHistAt[newCode]}
     if(S.CARS){delete S.CARS[oldCode];if(oldSnap)S.CARS[newCode]=oldSnap}
    }
    if(wasSel)S.SEL=newCode;
    if(wasOnl)S.ONL_CAR=newCode;
    close();
    draw();
    toast(isEdit?('Экипаж '+newCode+' обновлён'):('Экипаж '+newCode+' добавлен'));
   }catch(err){
    errEl.textContent='Ошибка сохранения: '+((err&&err.message)||err);
    saving=false;saveBtn.disabled=false;
   }
  };
  requestAnimationFrame(()=>{ov.classList.add('show');if(!isEdit)codeInp.focus()});
 }
 let _delCrewBusy=false;
 async function archiveCrew(carCode){
  if(isSubAdm()||_delCrewBusy)return;
  const code=String(carCode||'').trim().toUpperCase();
  if(!code||!S.CARS_LIST.includes(code))return;
  _delCrewBusy=true;
  try{
   const drvIds=devs().filter(d=>String(d.u.car||'').toUpperCase()===code).map(d=>d.id);
   const wObj=(S.ATT&&S.ATT.workers)||{};
   const manIds=Object.keys(wObj).filter(wid=>wObj[wid]&&String(wObj[wid].car||'').toUpperCase()===code);
   const lines=['Перенести экипаж «'+code+'» в архив?'];
   if(drvIds.length||manIds.length){
    const p=[];
    if(drvIds.length)p.push('водителей: '+drvIds.length);
    if(manIds.length)p.push('рабочих в табеле: '+manIds.length);
    lines.push('• Будут переведены в «Без экипажа» ('+p.join(', ')+').');
   }
   lines.push('• Все бонусы, накладные и история по месяцам сохранятся. Экипаж можно восстановить в любой момент.');
   const ok=await ask(lines.join('\n\n'),{title:'Архивация экипажа',okText:'В архив'});
   if(!ok)return;
   try{
    const nextList=getCrewsConfigList().filter(x=>x.code!==code);
    const archItem={code,off:getCrewDefOff(code),note:(S.CREWS_META[code]&&S.CREWS_META[code].note)||'',archivedAt:Date.now()};
    const nextArch=[archItem,...(S.ARCHIVED_CREWS||[]).filter(x=>x.code!==code)];
    await saveCrewsConfig(nextList,nextArch);
    const ops=[];
    drvIds.forEach(uid=>ops.push(db.ref('users/'+uid+'/car').set(null)));
    manIds.forEach(wid=>ops.push(db.ref('attendance/workers/'+wid+'/car').set('')));
    if(ops.length)await Promise.all(ops);
    if(S.SEL===code)S.SEL='all';
    if(S.ONL_CAR===code)S.ONL_CAR='all';
    toast('Экипаж '+code+' перенесён в архив');
   }catch(err){toast('Ошибка архивации',true)}
  }finally{_delCrewBusy=false}
 }
 async function restoreCrew(carCode){
  if(isSubAdm()||_delCrewBusy)return;
  const code=String(carCode||'').trim().toUpperCase();
  const item=(S.ARCHIVED_CREWS||[]).find(x=>x.code===code);
  if(!item)return;
  _delCrewBusy=true;
  try{
   const nextArch=(S.ARCHIVED_CREWS||[]).filter(x=>x.code!==code);
   const nextList=[...getCrewsConfigList().filter(x=>x.code!==code),{code:item.code,off:item.off,note:item.note||''}];
   await saveCrewsConfig(nextList,nextArch);
   toast('Экипаж '+code+' восстановлен');
  }catch(err){toast('Ошибка восстановления',true)}
  finally{_delCrewBusy=false}
 }
 async function deleteCrew(carCode,fromArchive){
  if(isSubAdm()||_delCrewBusy)return;
  const code=String(carCode||'').trim().toUpperCase();
  if(!code)return;
  if(fromArchive){if(!(S.ARCHIVED_CREWS||[]).some(x=>x.code===code))return}
  else if(!S.CARS_LIST.includes(code))return;
  _delCrewBusy=true;
  try{
  await ensureCarsHistLoaded([code]);
  const drvIds=fromArchive?[]:devs().filter(d=>String(d.u.car||'').toUpperCase()===code).map(d=>d.id);
  const wObj=(S.ATT&&S.ATT.workers)||{};
  const manIds=fromArchive?[]:Object.keys(wObj).filter(wid=>wObj[wid]&&String(wObj[wid].car||'').toUpperCase()===code);
  const carInfo=Adm.parseCar(code);
  const histCnt=Object.keys(carInfo.hist||{}).filter(k=>carInfo.hist[k]).length;
  const lines=[fromArchive?'Удалить экипаж «'+code+'» из архива навсегда?':'Удалить экипаж «'+code+'»?'];
  if(drvIds.length||manIds.length){
   const p=[];
   if(drvIds.length)p.push('водителей: '+drvIds.length);
   if(manIds.length)p.push('рабочих в табеле: '+manIds.length);
   lines.push('• Будут переведены в «Без экипажа» ('+p.join(', ')+').');
  }
  if(carInfo.sum>0||carInfo.qty>0||histCnt>0){
   const p=[];
   if(carInfo.sum>0||carInfo.qty>0)p.push('текущие бонусы '+money(carInfo.sum));
   if(histCnt>0)p.push('архив ('+histCnt+' мес.)');
   lines.push('• Также будут удалены: '+p.join(' и ')+'.');
  }
  const ok=await ask(lines.join('\n\n'),{title:'Удаление экипажа',okText:'Удалить',danger:true});
  if(!ok)return;
  try{
   if(fromArchive){
    const nextArch=(S.ARCHIVED_CREWS||[]).filter(x=>x.code!==code);
    await saveCrewsConfig(getCrewsConfigList(),nextArch);
   }else{
    const nextList=getCrewsConfigList().filter(x=>x.code!==code);
    await saveCrewsConfig(nextList);
   }
   const ops=[];
   drvIds.forEach(uid=>ops.push(db.ref('users/'+uid+'/car').set(null)));
   manIds.forEach(wid=>ops.push(db.ref('attendance/workers/'+wid+'/car').set('')));
   ops.push(db.ref('attendance/crewOff/'+code).remove().catch(()=>{}));
   ops.push(db.ref('cars/'+code).remove().catch(()=>{}));
   await Promise.all(ops);
   if(S._carsHistAt)delete S._carsHistAt[code];
   if(S.CARS)delete S.CARS[code];
   if(S.SEL===code)S.SEL='all';
   if(S.ONL_CAR===code)S.ONL_CAR='all';
   toast('Экипаж '+code+' удалён');
  }catch(err){toast('Ошибка удаления',true)}
  }finally{_delCrewBusy=false}
 }
 // ===== Действия =====
 async function force(){
  if(!(await ask('Отправить всем устройствам команду обновления?', { title: 'Обновление приложения', okText: 'Обновить' })))return;
  try{
   await db.ref('config/forceUpdate').set(firebase.database.ServerValue.TIMESTAMP);
   if(window.EuroPush&&typeof EuroPush.send==='function'){
    EuroPush.send({
     type:'app_update',
     title:'Обновление',
     body:'Нажмите, чтобы обновить',
     tag:'eurobaza-update',
     action:'APP_UPDATE'
    }).catch(()=>{});
   }
   logSubAct('sys','force_upd','Принудительное обновление','Отправлена команда обновления всем устройствам');
   toast('Команда отправлена');
  }
  catch(e){toast('Не удалось: '+((e&&e.message)||e),true)}
 }
 async function rename(id){
  const cur=S.LABELS[id]||'';
  const v=await askInput('Префикс водителя', 'Оставьте поле пустым, чтобы сбросить префикс', cur, 'Введите префикс или заметку...');
  if(v===null)return;
  const t=v.trim().slice(0,40);
  try{if(t)await db.ref('labels/'+id).set(t);else await db.ref('labels/'+id).remove();toast('Сохранено')}
  catch(e){toast('Не удалось: '+((e&&e.message)||e),true)}
 }
 async function editUserName(id){
  if(!id)return;
  const du=S.USERS[id]||{},acc=accByUid(id);
  const cur=(acc&&acc.name)||du.uname||'';
  const v=await askInput('Имя пользователя', 'Новое имя профиля (для входа и отображения у водителя)', cur, 'Введите новое имя...');
  if(v===null)return;
  const newName=v.trim().slice(0,32);
  if(newName.length<2){toast('Введите имя (минимум 2 буквы)',true);return}
  const newKey=newName.toLowerCase().replace(/[.#$\[\]\/]+/g,'_').replace(/\s+/g,' ');
  if(!newKey||newKey.startsWith('__dev_')){toast('Недопустимое имя',true);return}
  if(newName===cur&&(!acc||acc.key===newKey))return;
  try{
   const exSnap=await db.ref('accounts/'+newKey).once('value');
   const ex=exSnap.val();
   if(ex&&ex.uid&&ex.uid!==id){toast('Имя «'+newName+'» уже занято',true);return}
   if(acc){
    if(newKey!==acc.key){
     const oldSnap=await db.ref('accounts/'+acc.key).once('value');
     const base=oldSnap.val()||Object.assign({},S.ACCOUNTS[acc.key]);
     const nextAcc=Object.assign({},base,{uid:id,name:newName});
     delete nextAcc.key;
     await db.ref('accounts/'+newKey).set(nextAcc);
     await db.ref('accounts/'+acc.key).remove();
    }else{
     await db.ref('accounts/'+newKey+'/name').set(newName);
    }
   }
   await db.ref('users/'+id).update({uname:newName,ukey:newKey});
   toast('Имя изменено: '+newName);
  }catch(e){toast('Не удалось: '+((e&&e.message)||e),true)}
 }
 async function del(id){
  if(!(await ask('Удалить запись об этом устройстве из панели? Данные в самом приложении останутся.', { title: 'Удалить устройство', okText: 'Удалить', danger: true })))return;
  try{
   const acc=accByUid(id);
   await db.ref('users/'+id).remove();
   await db.ref('geo/'+id).remove().catch(()=>{});
   await db.ref('labels/'+id).remove();
   if(acc)await db.ref('accounts/'+acc.key).remove();
   await db.ref('online/'+id).remove().catch(()=>{});
   try{
    const sSnap=await db.ref('sessions').once('value');
    const sessObj=(sSnap&&typeof sSnap.val==='function'?sSnap.val():null)||{};
    const ops=[];
    Object.keys(sessObj).forEach(fbUid=>{
     const s=sessObj[fbUid];
     if(s&&s.uid===id){
      ops.push(db.ref('sessions/'+fbUid).remove().catch(()=>{}));
      ops.push(db.ref('pushSubs/'+fbUid).remove().catch(()=>{}));
     }
    });
    if(ops.length)await Promise.all(ops);
   }catch(se){}
   toast('Удалено');
  }catch(e){toast('Не удалось: '+((e&&e.message)||e),true)}
 }
 g('view').addEventListener('click',async e=>{
  const b=e.target.closest('[data-act]');if(!b)return;
  const a=b.dataset.act;
  if(a==='pub'){e.preventDefault();S.PUB=undefined;draw();loadPub()}
  else if(a==='verInfo'){e.stopPropagation();if(b.dataset.ver)openVerInfoModal(b.dataset.ver)}
  else if(a==='force')force();
  else if(a==='del'){e.stopPropagation();if(!isSubAdm())del(b.dataset.id)}
  else if(a==='setcar'){e.stopPropagation();openCarModal(b.dataset.id)}
  else if(a==='perms'){e.stopPropagation();if(!isSubAdm())openPermsModal(b.dataset.id)}
  else if(a==='rename'){if(!isSubAdm())rename(b.dataset.id)}
  else if(a==='editname'){e.stopPropagation();if(!isSubAdm())editUserName(b.dataset.id)}
  else if(a==='dm'){e.stopPropagation();Adm.openAdmDm(b.dataset.id)}
  else if(a==='block'){e.stopPropagation();if(isSubAdm())return;const id=b.dataset.id,k=b.dataset.key,isBlk=b.dataset.blk==='1',du=S.USERS[id]||{};const who=dispName(parseDev(id,du));const ok=await ask(isBlk?'Разблокировать водителя и телефон «'+who+'»?':'Заблокировать водителя и этот телефон («'+who+'»)? Он сразу выйдет и не сможет войти даже под новым именем.',{title:isBlk?'Разблокировка':'Блокировка',okText:isBlk?'Разблокировать':'Заблокировать',danger:!isBlk});if(!ok)return;try{const nv=isBlk?null:true;await db.ref('users/'+id+'/blocked').set(nv);if(k)await db.ref('accounts/'+k+'/blocked').set(nv);if(du.devId)await db.ref('accounts/__dev_'+du.devId).set(isBlk?null:{blocked:true});if(!isBlk)await db.ref('online/'+id).remove();toast(isBlk?'Разблокировано':'Заблокировано')}catch(err){toast('Ошибка сохранения',true)}}
  else if(a==='pin'){e.stopPropagation();if(isSubAdm())return;const k=b.dataset.key,cur=S.ACCOUNTS[k]&&S.ACCOUNTS[k].pin||'';const np=await askInput('Смена ПИН-кода','Введите новый 4-значный код для водителя',cur,'Например: 1234');if(np===null)return;const clean=np.replace(/\D/g,'');if(clean.length!==4){toast('Нужно ровно 4 цифры',true);return}try{await db.ref('accounts/'+k+'/pin').set(clean);toast('ПИН-код обновлён')}catch(err){toast('Ошибка сохранения',true)}}
  else if(a==='month'){S.OPEN[b.dataset.key]=!S.OPEN[b.dataset.key];draw()}
  else if(a==='crew-add'){e.stopPropagation();if(!isSubAdm())openCrewEditModal(null)}
  else if(a==='crew-edit'){e.stopPropagation();if(!isSubAdm())openCrewEditModal(b.dataset.code)}
  else if(a==='crew-arch'){e.stopPropagation();if(!isSubAdm())archiveCrew(b.dataset.code)}
  else if(a==='crew-restore'){e.stopPropagation();if(!isSubAdm())restoreCrew(b.dataset.code)}
  else if(a==='crew-del-arch'){e.stopPropagation();if(!isSubAdm())deleteCrew(b.dataset.code,true)}
  else if(a==='crew-arch-tog'){S.OPEN['arch_crews']=!S.OPEN['arch_crews'];draw()}
  else if(a==='crew-sum'){e.stopPropagation();const code=b.dataset.code;if(code)(async()=>{await ensureCarsHistLoaded([code]);const bkt=ensureCarBucket(code);if((!bkt.docs||!Object.keys(bkt.docs).length)&&db){try{const s=await db.ref('cars/'+code+'/docs').once('value');bkt.docs=(s&&s.val())||{}}catch(er){}}const c=Adm.parseCar(code),hasCur=c.qty>0||c.sum>0||Object.keys(bkt.docs||{}).length>0;if(hasCur){Adm.openAdmSumModal(code,'cur',true);return}const ks=Object.keys(c.hist||{}).filter(k=>c.hist[k]).sort((a1,b1)=>{const x=c.hist[a1],y=c.hist[b1];return(y.m||'')<(x.m||'')?-1:(y.m||'')>(x.m||'')?1:(y.t||0)-(x.t||0)});if(ks.length)Adm.openAdmSumModal(code,ks[0],true,{mergeMonth:true});else Adm.openAdmSumModal(code,'cur')})();}
  else if(a==='tot-sub'){const sub=b.dataset.sub==='crews'?'crews':'totals';if(S.TOT_SUB!==sub){S.TOT_SUB=sub;draw()}}
  else if(a==='subopen'){Adm.openAdmSumModal(S.SEL,b.dataset.sub)}
  else if(a==='subback'){delete S.OPEN['sub|'+S.SEL];draw()}
  else if(a==='open-car-sum'){e.stopPropagation();Adm.openAdmSumModal(b.dataset.id,b.dataset.sub||"cur")}
  else if(a==='open-car-addr-hist'){e.stopPropagation();if(typeof Adm.openCarAddrHistModal==='function')Adm.openCarAddrHistModal(b.dataset.id)}
  else if(a==='open-car-month'){e.stopPropagation();const cv=Adm.parseCar(b.dataset.id);const hk=Object.keys(cv.hist).find(k=>cv.hist[k]&&cv.hist[k].m===b.dataset.m);if(hk)Adm.openAdmSumModal(b.dataset.id,hk,false,{mergeMonth:true});else{S.SEL=b.dataset.id;draw()}}
  else if(a==='opensel'){e.stopPropagation();openSelectModal()}
  else if(a==='open-tariffs'){e.stopPropagation();Adm.openTariffsModal()}
  else if(a==='cpcur'){e.stopPropagation();const curList=Adm.allCars().filter(c=>c.qty>0||c.sum>0).map(c=>({name:'Экипаж '+c.code+(c.crew.length?' ('+c.crew.join(', ')+')':''),sum:c.sum,qty:c.qty})).sort((a,b)=>b.sum-a.sum);copyReport('Текущий месяц (по экипажам)',curList,curList.reduce((a,x)=>a+x.qty,0),curList.reduce((a,x)=>a+x.sum,0))}
  else if(a==='csvcur'){
   e.stopPropagation();
   const curList=Adm.allCars().filter(c=>c.qty>0||c.sum>0||c.crew.length>0).sort((a,b)=>b.sum-a.sum);
   exportCrewMonthCsv('Текущий_месяц_по_экипажам',curList,curList.reduce((a,x)=>a+x.qty,0),curList.reduce((a,x)=>a+x.sum,0));
  }
  else if(a==='cpmonth'){e.stopPropagation();const mObj=Adm.aggCarMonths(Adm.allCars(true)).find(x=>x.m===b.dataset.m);if(mObj)copyReport(monthName(mObj.m),mObj.cars,mObj.qty,mObj.sum)}
  else if(a==='csvmonth'){
   e.stopPropagation();
   try{
    const mObj=Adm.aggCarMonths(Adm.allCars(true)).find(x=>x.m===b.dataset.m);
    if(mObj)exportCrewMonthCsv(monthName(mObj.m),mObj.cars,mObj.qty,mObj.sum,true);
    else toast('Нет данных за месяц '+b.dataset.m,true);
   }catch(err){toast('Ошибка Excel: '+((err&&err.message)||err),true)}
  }
  else if(a==='ocr-ok'){e.stopPropagation();const uid=b.dataset.uid,k=b.dataset.k,cd=b.dataset.code;if(!uid||!k||!cd)return;try{const rawP=S.USERS[uid]&&S.USERS[uid].ocrPending&&S.USERS[uid].ocrPending[k];const fixedRaw=rawP&&rawP.raw&&typeof window.ocrFixName==='function'?window.ocrFixName(rawP.raw):(typeof window.ocrFixName==='function'?window.ocrFixName(k):k);const mapK=Adm.admFbKey(fixedRaw)||k;await db.ref('config/ocrMap/'+mapK).set(cd);const pendDels=[];Object.keys(S.USERS).forEach(u=>{const op=S.USERS[u]&&S.USERS[u].ocrPending;if(!op)return;if(op[k])pendDels.push(db.ref('users/'+u+'/ocrPending/'+k).remove());if(mapK!==k&&op[mapK])pendDels.push(db.ref('users/'+u+'/ocrPending/'+mapK).remove());});if(!pendDels.length)pendDels.push(db.ref('users/'+uid+'/ocrPending/'+k).remove());await Promise.all(pendDels);const who=S.USERS[uid]?dispName(parseDev(uid,S.USERS[uid])):uid;logSubAct('ocr','ocr_ok','Одобрена заявка OCR',mapK+' → '+(OCR_CAT_NAMES[cd]||cd)+' (от '+who+')',{target:mapK});toast('Правило добавлено для всех');if(!isSubAdm()){await ensureCarsDocsLoaded();const plan=Adm.findAffectedDocsByRule(mapK,cd);if(plan.length)Adm.openRecalcModal(plan,'Найдены накладные с этим товаром')}}catch(err){toast('Ошибка сохранения',true)}}
  else if(a==='ocr-recalc'){e.stopPropagation();if(isSubAdm())return;await ensureCarsDocsLoaded();const plan=Adm.findAffectedDocsByAllRules();if(!plan.length)toast('Все накладные уже актуальны');else Adm.openRecalcModal(plan,'Сверка накладных со словарём OCR и правилами кода')}
  else if(a==='ocr-add'){e.stopPropagation();Adm.openOcrRuleModal('','',true)}
  else if(a==='ocr-edit'){e.stopPropagation();const k=b.dataset.k;if(k)Adm.openOcrRuleModal(k,S.OCR_MAP[k]||'',false)}
  else if(a==='ocr-del'){e.stopPropagation();const k=b.dataset.k;if(!k)return;if(!(await ask('Удалить правило «'+k+'» из общего словаря?',{title:'Удаление правила',okText:'Удалить',danger:true})))return;try{await db.ref('config/ocrMap/'+k).remove();logSubAct('ocr','ocr_del','Удалено правило OCR',k,{target:k,danger:true});toast('Правило удалено')}catch(err){toast('Ошибка удаления',true)}}
  else if(a==='ocr-no'){e.stopPropagation();const uid=b.dataset.uid,k=b.dataset.k;if(!uid||!k)return;try{await db.ref('users/'+uid+'/ocrPending/'+k).remove();const who=S.USERS[uid]?dispName(parseDev(uid,S.USERS[uid])):uid;logSubAct('ocr','ocr_no','Отклонена заявка OCR',k+' (от '+who+')',{target:k,danger:true});toast('Запрос отклонён')}catch(err){toast('Ошибка удаления',true)}}
  else if(a==='onlcar'){S.ONL_CAR=b.dataset.c||'all';drawOnline()}
  else if(a==='open-onl-flt'){openOnlCrewModal()}
  else if(a==='del-car-hist'){e.stopPropagation();if(isSubAdm())return;const car=b.dataset.car,hk=b.dataset.hk,rec=S.CARS[car]&&S.CARS[car].hist&&S.CARS[car].hist[hk];if(!car||!hk)return;if(!await ask('Удалить сохранённый итог за «'+monthName(rec&&rec.m||hk)+'» у экипажа '+car+'?',{title:'Удаление итога',okText:'Удалить',danger:true}))return;try{await db.ref('cars/'+car).update({['hist/'+hk]:null,['histDocs/'+hk]:null});if(S.CARS[car]&&S.CARS[car].hist)delete S.CARS[car].hist[hk];if(S.CARS[car]&&S.CARS[car].histDocs)delete S.CARS[car].histDocs[hk];draw();toast('Итог удалён')}catch(err){toast('Ошибка удаления',true)}}
  else if(a==='csv-single-cur'){e.stopPropagation();const car=b.dataset.car||S.SEL,c=Adm.parseCar(car);let dObj=(S.CARS[car]&&S.CARS[car].docs)||null;if((!dObj||!Object.keys(dObj).length)&&db){try{const s=await db.ref('cars/'+car+'/docs').once('value');dObj=(s&&typeof s.val==='function'?s.val():null)||null}catch(er){}}exportCarDetailCsv(car,'Текущий_месяц',c.rows,c.qty,c.sum,dObj)}
  else if(a==='mapfilter'){S.MAP_ONLY_ONLINE=!S.MAP_ONLY_ONLINE;S._didFit=false;Adm.drawMap()}
  else if(a==='mapsat'){S.ADM_SAT=!S.ADM_SAT;try{localStorage.setItem('ADM_MAP_SAT',S.ADM_SAT?'1':'0')}catch(e){}if(S._applyAdmSat)S._applyAdmSat(S.ADM_SAT);const sb=g('admSatBtn');if(sb){sb.classList.toggle('on',S.ADM_SAT);sb.innerHTML='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg><span>'+(S.ADM_SAT?'Спутник':'Схема')+'</span>'}}
  else if(a==='mapfs'){const mw=b.closest('.map-wrap');if(mw){const fs=mw.classList.toggle('map-fs');document.body.classList.toggle('adm-map-fs',fs);b.classList.toggle('on',fs);b.innerHTML=fs?'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>':'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';if(window.NavBack){if(fs)NavBack.push('adm-map-fs',()=>{const btn=g('mapFsBtn');if(btn&&btn.closest('.map-wrap')?.classList.contains('map-fs'))btn.click()});else NavBack.remove('adm-map-fs')}if(S._map){setTimeout(()=>S._map.resize(),40);setTimeout(()=>S._map.resize(),220)}}}
  else if(a==='submap-clear'){e.stopPropagation();if(typeof window._subClearPt==='function')window._subClearPt()}
  else if(a==='submap-hdel'){e.stopPropagation();const idx=+b.dataset.idx;if(idx>=0&&idx<S._subHist.length){const rem=S._subHist.splice(idx,1)[0];try{localStorage.setItem('ADM_SUBMAP_HIST',JSON.stringify(S._subHist))}catch(er){}if(S._subCurPt&&rem&&S._subCurPt.name===rem.name&&typeof window._subClearPt==='function')window._subClearPt();if(typeof window._subRenderHist==='function')window._subRenderHist()}}
  else if(a==='submap-hist'){const it=S._subHist[+b.dataset.idx];if(it&&typeof window._subShowPt==='function')window._subShowPt(it,false)}
  else if(a==='focus'){const mk=S._markers[b.dataset.id];if(mk&&S._map){S._map.easeTo({center:mk.getLngLat(),zoom:16,duration:400});const p=mk.getPopup();if(p&&!p.isOpen())mk.togglePopup()}}
  else if(a==='att-prev'){S.ATT_YM=Adm.attShiftYm(S.ATT_YM,-1);S.ATT_SCROLLED_YM='';syncAttMonthSub();Adm.drawAtt()}
  else if(a==='att-next'){S.ATT_YM=Adm.attShiftYm(S.ATT_YM,1);S.ATT_SCROLLED_YM='';syncAttMonthSub();Adm.drawAtt()}
  else if(a==='att-today'){S.ATT_YM=Adm.attCurYm();S.ATT_SCROLLED_YM='';syncAttMonthSub();Adm.drawAtt()}
  else if(a==='att-add'){Adm.attAddWorker(b.dataset.car)}
  else if(a==='att-off'){e.stopPropagation();Adm.openCrewOffModal(b.dataset.car)}
  else if(a==='att-tog'){Adm.attToggle(b.dataset.w,+b.dataset.d)}
  else if(a==='att-worker'){Adm.openAttWorkerModal(b.dataset.w)}
  else if(a==='att-csv'){Adm.attExportCsv()}
  else if(a==='att-copy'){Adm.attCopyReport()}
 });
 document.querySelectorAll('.tabs button').forEach(b=>b.onclick=async ()=>{
  const nextTab=b.dataset.tab;
  if(!nextTab||nextTab===S.TAB)return;
  if(isSubAdm()&&(nextTab==='crews'||nextTab==='sublog'))return;
  if(S.TAB==='tariffs'&&typeof Adm.hasUnsavedTariffs==='function'&&Adm.hasUnsavedTariffs()){
   const ok=await ask('Есть несохранённые изменения тарифов. Перейти без сохранения?',{title:'Несохранённые правки',okText:'Перейти',danger:true});
   if(!ok)return;
   if(typeof Adm.resetTariffsDraft==='function')Adm.resetTariffsDraft();
  }
  S.TAB=nextTab;
  draw();
 });

 // ===== Вход и выход =====
 const AUTH_ERR={
  'auth/invalid-credential':'Неверный email или пароль',
  'auth/wrong-password':'Неверный email или пароль',
  'auth/user-not-found':'Неверный email или пароль',
  'auth/invalid-email':'Некорректный email',
  'auth/too-many-requests':'Слишком много попыток. Подождите и повторите',
  'auth/network-request-failed':'Нет связи с сервером',
  'auth/operation-not-allowed':'В Firebase не включён вход по email и паролю'
 };
 async function login(){
  const m=g('lgMsg'),em=g('lgEm').value.trim(),pw=g('lgPw').value;
  if(!em||!pw){m.textContent='Введите email и пароль';return}
  m.textContent='Вхожу...';g('lgGo').disabled=true;
  try{await auth.signInWithEmailAndPassword(em,pw);m.textContent='';g('lgPw').value=''}
  catch(e){m.textContent=AUTH_ERR[e&&e.code]||('Ошибка входа: '+((e&&e.message)||e))}
  g('lgGo').disabled=false;
 }
 g('lgGo').onclick=login;
 g('lgPw').onkeydown=e=>{if(e.key==='Enter')login()};
 g('lgEm').onkeydown=e=>{if(e.key==='Enter')g('lgPw').focus()};
 
 let _authSeq=0;
 auth.onAuthStateChanged(async u=>{
  const seq=++_authSeq;
  if(u&&!u.isAnonymous&&u.email){
   let role=null;
   try{
    const snap=await db.ref('roles/'+u.uid).once('value');
    const rv=snap&&typeof snap.val==='function'?snap.val():null;
    if(rv==='admin'||rv==='subadmin')role=rv;
   }catch(e){}
   if(seq!==_authSeq||!auth.currentUser||auth.currentUser.uid!==u.uid)return;
   if(!role){
    const em=String(u.email||'').toLowerCase();
    if(em===ADM_EMAIL)role='admin';
    else if(em===SUB_EMAIL)role='subadmin';
   }
   if(role!=='admin'&&role!=='subadmin'){
    stop();
    S.MY_ROLE=null;
    S.TAB='online';S.SEL='all';S._subLoginLogged=false;
    syncCrewsFromLabels();updSubLogBdg();
    document.querySelectorAll('.ov').forEach(o=>{if(o.id==='cOv')return;if(o.id==='dlgOv'){o.classList.remove('show');o.hidden=true}else if(typeof o._close==='function')o._close();else o.remove()});
    g('panel').hidden=true;g('login').hidden=false;
    if(g('lgMsg'))g('lgMsg').textContent='Нет доступа к админ-панели для этого аккаунта';
    toast('Нет доступа к админ-панели',true);
    try{await auth.signOut()}catch(e){}
    return;
   }
   S.MY_ROLE=role;
   let profNick='';try{profNick=(localStorage.getItem('USER_NAME')||'').trim()}catch(e){}
   if(g('admNick'))g('admNick').textContent=profNick||'Admin';
   g('login').hidden=true;g('panel').hidden=false;g('who').innerHTML=(isSubAdm()?'<span>Доставка</span> · ':'')+'<span data-no-i18n="1">'+esc(u.email||'')+'</span>';
   start();draw();
   if(typeof Adm.flushPendingPushNav==='function')Adm.flushPendingPushNav();
   if(isSubAdm()&&!S._subLoginLogged){
    S._subLoginLogged=true;
    logSubAct('sys','login','Вход в админ-панель',devInfo(navigator.userAgent));
   }
  }else{
   stop();
   S.MY_ROLE=null;S.TAB='online';S.SEL='all';S._subLoginLogged=false;
   syncCrewsFromLabels();updSubLogBdg();
   document.querySelectorAll('.ov').forEach(o=>{if(o.id==='cOv')return;if(o.id==='dlgOv'){o.classList.remove('show');o.hidden=true}else if(typeof o._close==='function')o._close();else o.remove()});
   g('panel').hidden=true;g('login').hidden=false;
  }
 });
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden||g('panel').hidden)return;
  if(S.CHAT_OPEN)Adm.markAdmChatSeen();
  if(S.DM_UID){Adm.markAdmDmSeen(S.DM_UID,S.DM_TAB);Adm.updAdmDmTabBadges();}
  if(S.SUB_LOG_OPEN)markSubLogSeen();
  if(S.TAB==='online'||S.TAB==='ver'||(S.TAB==='map'&&!isSubAdm()))draw();
 });

 Object.assign(Adm, {
  draw, scheduleDraw, drawOnline, drawVer, drawCrews, refreshCrewsMgr, openCrewsManagerModal, loadPub, del,
  ensureCarsDocsLoaded, ensureCarsHistLoaded, watchCarDocs, syncAttMonthSub, syncDmSubs, syncTabSubscriptions, pruneOlderByKey
 });
})(window.Adm);

/* ADM-MODAL-BACK */
;(function(){
  if (!window.NavBack || typeof MutationObserver === "undefined") return;
  const getOpenOvs = () => Array.from(document.querySelectorAll(".ov")).filter(el => !el.hidden && el.classList.contains("show"));
  const closeAdmOv = (top) => {
    if (!top) return;
    const btn = top.querySelector("#cNo, #admSumX, #achX, #admDmX, #dgClose, #pwNo, #admAiX, #ahClose, #permCnl, .perm-hd-x, .sel-x, .ach-x, [aria-label='Закрыть']");
    if (btn) btn.click();
    else top.click();
  };
  const bindAdmSheetDrag = (overlay, onClose) => {
    if (!overlay || overlay._admDragBound) return;
    const box = overlay.querySelector(".dlg, .tv-box") || overlay.firstElementChild;
    if (!box) return;
    overlay._admDragBound = true;
    let startY = 0, startX = 0, startT = 0, dy = 0, boxH = 420, touchId = null;
    let vY = 0, vT = 0, instVel = 0, dragging = false, dragRaf = 0, snapTimer = null;
    const cancelRaf = () => { if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; } };
    const resetStyles = keepAnimOff => {
      cancelRaf();
      box.style.transform = "";
      box.style.transition = "";
      if (!keepAnimOff) box.style.removeProperty("animation");
      overlay.style.opacity = "";
      overlay.style.transition = "";
      overlay.style.pointerEvents = "";
      if (!keepAnimOff) overlay.classList.remove("sheet-dragging", "closing", "drag-closing");
    };
    const HD_SEL = ".sum-hd, .ach-hd, .sel-hd, .aop-hd, .perm-hd, .ai-hd, .crew-hd, .tv-hd";
    const paint = () => {
      dragRaf = 0;
      box.style.transform = "translate3d(0," + dy + "px,0)";
      const ratio = Math.min(1, dy / Math.max(200, boxH));
      overlay.style.opacity = String(Math.max(0.15, 1 - ratio * 0.85));
    };
    const findTouch = list => {
      for (let i = 0; i < list.length; i++) if (list[i].identifier === touchId) return list[i];
      return null;
    };
    box.addEventListener("touchstart", e => {
      if (e.touches.length !== 1 || overlay.classList.contains("closing") || overlay.classList.contains("drag-closing")) return;
      if (e.target && e.target.closest && e.target.closest("button, a, input, textarea, select, [contenteditable]")) return;
      const hd = box.querySelector(HD_SEL);
      const t0 = e.touches[0];
      const inTopZone = hd
        ? !!(e.target && e.target.closest && e.target.closest(HD_SEL))
        : (t0.clientY - box.getBoundingClientRect().top <= 76);
      if (!inTopZone) return;
      if (snapTimer) { clearTimeout(snapTimer); snapTimer = null; }
      cancelRaf();
      const t = t0;
      touchId = t.identifier;
      startY = vY = t.clientY;
      startX = t.clientX;
      startT = vT = Date.now();
      instVel = 0; dy = 0;
      boxH = box.offsetHeight || 420;
      dragging = false;
    }, { passive: true });
    box.addEventListener("touchmove", e => {
      if (touchId === null || !startT) return;
      const t = findTouch(e.touches);
      if (!t) return;
      const curY = t.clientY - startY, curX = t.clientX - startX;
      const now = Date.now();
      if (!dragging) {
        if (curY > 7 && Math.abs(curY) > Math.abs(curX)) {
          dragging = true;
          overlay.classList.add("sheet-dragging");
          box.style.setProperty("animation", "none", "important");
          box.style.transition = "none";
          overlay.style.transition = "none";
        } else if (Math.abs(curX) > 12 || curY < -8) {
          startT = 0; touchId = null; return;
        } else return;
      }
      if (e.cancelable) e.preventDefault();
      dy = Math.max(0, curY);
      const dtV = now - vT;
      if (dtV >= 40) { instVel = (t.clientY - vY) / dtV; vY = t.clientY; vT = now; }
      if (!dragRaf) dragRaf = requestAnimationFrame(paint);
    }, { passive: false });
    const finish = e => {
      if (!dragging) { startT = 0; touchId = null; return; }
      cancelRaf();
      const dtV = Date.now() - vT;
      if (dtV > 0 && e.changedTouches) {
        const ct = findTouch(e.changedTouches);
        if (ct) instVel = (ct.clientY - vY) / Math.max(1, dtV);
      }
      const distClose = dy > Math.min(120, boxH * 0.25);
      const flickClose = dy > 28 && instVel > 0.35;
      const pulledBack = instVel < -0.25;
      const shouldClose = e.type !== "touchcancel" && !pulledBack && (distClose || flickClose);
      dragging = false; startT = 0; touchId = null;
      if (shouldClose) {
        overlay.classList.remove("sheet-dragging");
        overlay.classList.add("closing", "drag-closing");
        overlay.style.pointerEvents = "none";
        const rem = Math.max(0, boxH - dy);
        const dur = Math.max(260, Math.min(380, Math.round(rem / Math.max(0.85, (instVel || 0.85) * 0.75))));
        box.style.transform = "translate3d(0," + dy + "px,0)";
        void box.offsetWidth;
        box.style.transition = "transform " + dur + "ms cubic-bezier(.22,1,.36,1)";
        box.style.transform = "translate3d(0,100%,0)";
        overlay.style.transition = "opacity " + dur + "ms ease";
        overlay.style.opacity = "0";
        snapTimer = setTimeout(() => {
          snapTimer = null;
          if (typeof onClose === "function") onClose();
          resetStyles(false);
        }, dur + 25);
      } else {
        box.style.transform = "translate3d(0," + dy + "px,0)";
        void box.offsetWidth;
        box.style.transition = "transform 320ms cubic-bezier(.22,1,.36,1)";
        box.style.transform = "translate3d(0,0,0)";
        overlay.style.transition = "opacity 280ms ease";
        overlay.style.opacity = "";
        snapTimer = setTimeout(() => { snapTimer = null; resetStyles(true); }, 340);
      }
    };
    box.addEventListener("touchend", finish, { passive: true });
    box.addEventListener("touchcancel", finish, { passive: true });
  };
  window.admBindSheetDrag = bindAdmSheetDrag;

  let ovSeq = 0, rafId = 0;
  const tracked = new Map();
  const sync = () => {
    rafId = 0;
    const openSet = new Set(getOpenOvs());
    for (const [el, id] of Array.from(tracked.entries())) {
      if (!openSet.has(el)) {
        tracked.delete(el);
        window.NavBack.remove(id);
      }
    }
    for (const el of openSet) {
      bindAdmSheetDrag(el, () => closeAdmOv(el));
      if (!tracked.has(el)) {
        const id = el.dataset.nbOvId || ("admOv:" + (++ovSeq));
        el.dataset.nbOvId = id;
        tracked.set(el, id);
        window.NavBack.push(id, () => closeAdmOv(el), {
          isOpen: () => el.isConnected && !el.hidden && el.classList.contains("show")
        });
      }
    }
    const tv = document.getElementById("tvMdl");
    if (tv) bindAdmSheetDrag(tv, () => { const b = tv.querySelector("#tvClose"); if (b) b.click(); else tv.remove(); });
  };
  const scheduleSync = () => { if (!rafId) rafId = requestAnimationFrame(sync); };
  new MutationObserver(scheduleSync).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden"] });
  sync();

  const viewEl = document.getElementById("view");
  if (viewEl && viewEl.addEventListener) {
    let swX = 0, swY = 0, swActive = false;
    const hasHorizScroll = (target) => {
      let el = target;
      while (el && el !== viewEl) {
        if (el.scrollWidth > el.clientWidth + 8) return true;
        el = el.parentElement;
      }
      return false;
    };
    viewEl.addEventListener("touchstart", e => {
      swActive = false;
      if (e.touches.length !== 1) return;
      if (getOpenOvs().length) return;
      const curTab = window.Adm && window.Adm.S ? window.Adm.S.TAB : "";
      if (curTab === "map" || curTab === "att") return;
      if (e.target && e.target.closest && e.target.closest("input, textarea, select")) return;
      if (hasHorizScroll(e.target)) return;
      swX = e.touches[0].clientX;
      swY = e.touches[0].clientY;
      swActive = true;
    }, { passive: true });
    viewEl.addEventListener("touchend", e => {
      if (!swActive || !e.changedTouches || !e.changedTouches.length) return;
      swActive = false;
      const dx = e.changedTouches[0].clientX - swX;
      const dy = e.changedTouches[0].clientY - swY;
      if (Math.abs(dx) < 65 || Math.abs(dx) <= Math.abs(dy) * 1.6) return;
      const tabs = Array.from(document.querySelectorAll(".tabs button")).filter(b => !b.hidden && b.style.display !== "none");
      if (tabs.length < 2) return;
      const curTab = window.Adm && window.Adm.S ? window.Adm.S.TAB : "";
      const idx = tabs.findIndex(b => b.dataset && b.dataset.tab === curTab);
      if (idx < 0) return;
      const nextIdx = dx < 0 ? idx + 1 : idx - 1;
      if (nextIdx >= 0 && nextIdx < tabs.length) {
        tabs[nextIdx].click();
        if (window.Adm && typeof window.Adm.admVib === "function") window.Adm.admVib(8);
      }
    }, { passive: true });
  }
})();
