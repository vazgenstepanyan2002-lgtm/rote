// EuroBaza Admin · Comms: общий чат, ЛС (изолированные метки админ/субадмин), журнал, меню и диагностика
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
 function reqAdmNotify(){
  try{
   const N=window.Notification;
   if(N){
    if(N.permission==='default'){
     N.requestPermission().then(p=>{
      if(p==='granted'&&window.EuroPush)EuroPush.syncSubscription(false).catch(()=>{});
     }).catch(()=>{});
    }else if(N.permission==='granted'&&window.EuroPush){
     EuroPush.syncSubscription(false).catch(()=>{});
    }
   }
  }catch(e){}
 }
 function admNotify(title,body,opts){
  opts=opts||{};
  try{
   const N=window.Notification,nav=window.navigator;
   if(!N||N.permission!=='granted')return;
   const tag=opts.tag||'eurobaza-adm-chat',action=opts.action||'OPEN_CHAT',uid=opts.uid||'',ch=opts.ch||'';
   if(nav&&nav.serviceWorker&&nav.serviceWorker.controller){
    nav.serviceWorker.controller.postMessage({type:'NOTIFY',title:title,body:body,tag:tag,action:action,uid:uid,ch:ch,url:'admin.html'});
    return;
   }
   if(nav&&nav.serviceWorker&&nav.serviceWorker.ready){
    nav.serviceWorker.ready.then(reg=>{
     if(reg&&reg.showNotification)return reg.showNotification(title,{body:body,icon:'icon-192.png',badge:'badge-72.png',tag:tag,renotify:true,data:{url:'admin.html',action:action,uid:uid,ch:ch}});
     try{new N(title,{body:body,icon:'icon-192.png',tag:tag})}catch(e){}
    }).catch(()=>{});
    return;
   }
   new N(title,{body:body,icon:'icon-192.png',tag:tag});
  }catch(e){}
 }
 function getDmNotifStorageKey(ch){
  if(isSubAdm())return 'SUBADM_DM_NOTIF_DLV';
  return ch==='dlv'?'ADM_DM_NOTIF_DLV':'ADM_DM_NOTIF_ADM';
 }
 function getDmNotifMap(ch){
  const key=getDmNotifStorageKey(ch);
  if(!S._admDmNotif||typeof S._admDmNotif!=='object')S._admDmNotif={};
  if(!S._admDmNotif[key]){
   try{S._admDmNotif[key]=JSON.parse(localStorage.getItem(key)||'{}');}
   catch(e){S._admDmNotif[key]={};}
  }
  return S._admDmNotif[key];
 }
 function setDmNotifVal(ch,uid,ts){
  const key=getDmNotifStorageKey(ch);
  const map=getDmNotifMap(ch);
  map[uid]=ts;
  try{localStorage.setItem(key,JSON.stringify(map));}catch(e){}
 }
 function getDmSeenDlvStorageKey(){
  return isSubAdm() ? 'SUBADM_DM_SEEN_DLV' : 'ADM_DM_SEEN_DLV';
 }
 function getDmSeenDlv(){
  try{ return JSON.parse(localStorage.getItem(getDmSeenDlvStorageKey())||'{}'); }catch(e){ return {}; }
 }
 function setDmSeenDlv(obj){
  try{ localStorage.setItem(getDmSeenDlvStorageKey(), JSON.stringify(obj)); }catch(e){}
 }
 function getDmList(uid, channel){
  const obj=S.DMS[uid]||{};
  const ch=channel||(isSubAdm()?'dlv':S.DM_TAB);
  if(Array.isArray(obj)) return ch==='dlv'?[]:obj;
  const list=(ch==='dlv'?obj.dlv:obj.adm)||[];
  return Array.isArray(list)?list:[];
 }
 function dmUnreadAdm(uid){
  const seen=+(S._admDmSeenAdm[uid]||0);
  const lAdm=getDmList(uid,'adm');
  return lAdm.filter(m=>(+m.t||0)>seen&&!m.adm).length;
 }
 function dmUnreadDlv(uid){
  const seen=+(getDmSeenDlv()[uid]||0);
  const lDlv=getDmList(uid,'dlv');
  return lDlv.filter(m=>(+m.t||0)>seen&&!m.adm).length;
 }
 function dmUnread(uid){
  if(isSubAdm()){
   return dmUnreadDlv(uid);
  }
  return dmUnreadAdm(uid) + dmUnreadDlv(uid);
 }
 function markAdmDmSeen(uid, ch){
  const targetCh = ch || (isSubAdm()?'dlv':S.DM_TAB);
  const list=getDmList(uid, targetCh);
  if(!list.length)return;
  const mx=Math.max.apply(null,list.map(m=>+m.t||0));
  if(mx>0){
   if(targetCh === 'dlv' || isSubAdm()){
    const curDlv = getDmSeenDlv();
    curDlv[uid]=mx;
    setDmSeenDlv(curDlv);
    if(db)try{const p=db.ref('adminSeen/'+(isSubAdm()?'subadmin':'admin')+'/dmDlv/'+uid).set(mx);if(p&&p.catch)p.catch(()=>{})}catch(e){}
   } else {
    S._admDmSeenAdm[uid]=mx;
    try{localStorage.setItem('ADM_DM_SEEN_ADM',JSON.stringify(S._admDmSeenAdm))}catch(e){}
    if(db)try{const p=db.ref('adminSeen/admin/dmAdm/'+uid).set(mx);if(p&&p.catch)p.catch(()=>{})}catch(e){}
   }
  }
  updAdmDmTabBadges();
 }
 function updAdmDmTabBadges(){
  if(!S.DM_UID || isSubAdm()) return;
  const uAdm = dmUnreadAdm(S.DM_UID), uDlv = dmUnreadDlv(S.DM_UID);
  const setB = (id, v) => { const el = g(id); if (el){ el.textContent = v > 99 ? '99+' : String(v); el.hidden = v === 0; } };
  setB('admDmTabAdmBdg', uAdm);
  setB('admDmTabDlvBdg', uDlv);
 }
 const _lastDmPrune={};
 function parseDmChannelRaw(data){
  if(!data||typeof data!=='object')return[];
  return Object.keys(data)
   .filter(k=>k!=='adm'&&k!=='dlv'&&data[k]&&typeof data[k]==='object'&&('txt' in data[k]||'t' in data[k]))
   .map(k=>Object.assign({k:k},data[k]))
   .sort((a,b)=>(+a.t||0)-(+b.t||0));
 }
 function parseDmChannel(data){return parseDmChannelRaw(data).slice(-50)}
 function onDmChannelSnap(uid,ch,v){
  if(!uid||(ch!=='adm'&&ch!=='dlv'))return;
  if(isSubAdm()&&ch!=='dlv')return;
  const all=parseDmChannelRaw(v);
  const msgs=all.slice(-50);
  if(!isSubAdm()&&all.length>50){
   const pKey=uid+':'+ch,now=Date.now();
   if(now-(_lastDmPrune[pKey]||0)>10000){
    _lastDmPrune[pKey]=now;
    const del={};all.slice(0,all.length-50).forEach(x=>{del[x.k]=null});
    const chPath='dm/'+uid+'/'+ch;
    db.ref(chPath).update(del).catch(()=>{});
    if(all.length>=55&&msgs.length&&typeof Adm.pruneOlderByKey==='function')Adm.pruneOlderByKey(chPath,msgs[0].k);
   }
  }
  if(!S.DMS[uid]||typeof S.DMS[uid]!=='object')S.DMS[uid]={adm:[],dlv:[]};
  let finalMsgs=msgs;
  if(ch==='adm'&&!isSubAdm()&&S._admDmLegacyLoaded&&Array.isArray(S._admDmLegacyLoaded[uid])&&S._admDmLegacyLoaded[uid].length){
   const byKey={};
   S._admDmLegacyLoaded[uid].forEach(m=>{byKey[m.k]=m});
   msgs.forEach(m=>{byKey[m.k]=m});
   finalMsgs=Object.keys(byKey).map(k=>byKey[k]).sort((a,b)=>(+a.t||0)-(+b.t||0)).slice(-50);
  }
  S.DMS[uid][ch]=finalMsgs;
  if(!S._admDmChInit)S._admDmChInit={};
  const initKey=uid+':'+ch;
  const notifMap=getDmNotifMap(ch);
  if(S._admDmChInit[initKey]){
   const prevN=+(notifMap[uid]||0);
   const fresh=msgs.filter(m=>(+m.t||0)>prevN&&!m.adm);
   if(fresh.length){
    const lm=fresh[fresh.length-1];
    setDmNotifVal(ch,uid,+lm.t||Date.now());
    const activeCh=isSubAdm()?'dlv':S.DM_TAB;
    if(S.DM_UID!==uid||activeCh!==ch||document.hidden){
     const who=S.USERS[uid]?dispName(parseDev(uid,S.USERS[uid])):(lm.name||trAdm('Водитель'));
     admNotify(who,String(lm.txt||'').slice(0,140),{tag:'eurobaza-dm-'+uid+'-'+ch,action:'OPEN_DM',uid:uid,ch:ch});
    }
   }
  }else if(msgs.length){
   const mx=Math.max.apply(null,msgs.map(m=>+m.t||0));
   if(mx>(+(notifMap[uid]||0)))setDmNotifVal(ch,uid,mx);
  }
  S._admDmChInit[initKey]=true;
  if(S.DM_UID===uid){
   const activeCh=isSubAdm()?'dlv':S.DM_TAB;
   if(!document.hidden&&activeCh===ch)markAdmDmSeen(S.DM_UID,activeCh);
   updAdmDmTabBadges();
   renderAdmDm();
  }
  if(S.TAB==='online'){
   if(typeof Adm.scheduleDraw==='function')Adm.scheduleDraw(120);
   else if(typeof Adm.drawOnline==='function')Adm.drawOnline();
  }
 }
 function onDmSnap(v){
  const raw=v||{},next={};
  const chs=isSubAdm()?['dlv']:['adm','dlv'];
  Object.keys(raw).forEach(uid=>{
   const obj=raw[uid]||{};
   let admMsgs=[],dlvMsgs=[];
   if(obj.dlv&&typeof obj.dlv==='object'){
    dlvMsgs=parseDmChannel(obj.dlv);
    admMsgs=obj.adm&&typeof obj.adm==='object'?parseDmChannel(obj.adm):parseDmChannel(obj);
   }else if(obj.adm&&typeof obj.adm==='object'){
    admMsgs=parseDmChannel(obj.adm);
   }else{
    admMsgs=parseDmChannel(obj);
   }
   next[uid]={adm:admMsgs,dlv:dlvMsgs};
   chs.forEach(ch=>{
    const chMsgs=ch==='dlv'?dlvMsgs:admMsgs;
    const notifMap=getDmNotifMap(ch);
    if(S._admDmInit){
     const prevN=+(notifMap[uid]||0);
     const fresh=chMsgs.filter(m=>(+m.t||0)>prevN&&!m.adm);
     if(fresh.length){
      const lm=fresh[fresh.length-1];
      setDmNotifVal(ch,uid,+lm.t||Date.now());
      const activeCh=isSubAdm()?'dlv':S.DM_TAB;
      if(S.DM_UID!==uid||activeCh!==ch||document.hidden){
       const who=S.USERS[uid]?dispName(parseDev(uid,S.USERS[uid])):(lm.name||trAdm('Водитель'));
       admNotify(who,String(lm.txt||'').slice(0,140),{tag:'eurobaza-dm-'+uid+'-'+ch,action:'OPEN_DM',uid:uid,ch:ch});
      }
     }
    }else if(chMsgs.length){
     const mx=Math.max.apply(null,chMsgs.map(m=>+m.t||0));
     if(mx>(+(notifMap[uid]||0)))setDmNotifVal(ch,uid,mx);
    }
   });
  });
  S._admDmInit=true;
  S.DMS=next;
  if(S.DM_UID){
   if(!document.hidden)markAdmDmSeen(S.DM_UID, S.DM_TAB);
   updAdmDmTabBadges();
   renderAdmDm();
  }
  if(S.TAB==='online')Adm.drawOnline();
 }
 function getAdmChatSeenKey(){return isSubAdm()?'SUBADM_CHAT_SEEN':'ADM_CHAT_SEEN'}
 function updAdmChatBdg(){
  const b=g('admChatBdg');if(!b)return;
  let seen=0;try{seen=+(localStorage.getItem(getAdmChatSeenKey())||0)}catch(e){}
  const n=S.CHAT.filter(m=>(+m.t||0)>seen&&!m.adm).length;
  b.textContent=n>99?'99+':String(n);b.hidden=n===0;
 }
 function markAdmChatSeen(){
  if(!S.CHAT.length)return;
  const mx=Math.max.apply(null,S.CHAT.map(m=>+m.t||0));
  if(mx>0){
   try{localStorage.setItem(getAdmChatSeenKey(),String(mx))}catch(e){}
   if(db)try{const p=db.ref('adminSeen/'+(isSubAdm()?'subadmin':'admin')+'/chat').set(mx);if(p&&p.catch)p.catch(()=>{})}catch(e){}
  }
  updAdmChatBdg();
 }
 function applyCloudSeen(v){
  const cld=(v&&typeof v==='object')?v:{};
  const sub=isSubAdm();
  const roleKey=sub?'subadmin':'admin';
  const patch={};
  const chatKey=getAdmChatSeenKey();
  let curC=0;try{curC=+(localStorage.getItem(chatKey)||0)||0}catch(e){}
  const cldC=+cld.chat||0;
  if(cldC>curC){try{localStorage.setItem(chatKey,String(cldC))}catch(e){}}
  else if(curC>cldC){patch.chat=curC}
  if(!sub){
   const curSL=subLogSeen();
   const cldSL=+cld.subLog||0;
   if(cldSL>curSL){try{localStorage.setItem(SUB_LOG_SEEN_KEY,String(cldSL))}catch(e){}}
   else if(curSL>cldSL){patch.subLog=curSL}
   const cldAdm=(cld.dmAdm&&typeof cld.dmAdm==='object')?cld.dmAdm:{};
   const locAdm=(S._admDmSeenAdm&&typeof S._admDmSeenAdm==='object')?S._admDmSeenAdm:{};
   let admChg=false;
   const keysA=new Set([...Object.keys(locAdm),...Object.keys(cldAdm)]);
   keysA.forEach(uid=>{
    const lt=+locAdm[uid]||0,ct=+cldAdm[uid]||0;
    if(ct>lt){locAdm[uid]=ct;admChg=true}
    else if(lt>ct){patch['dmAdm/'+uid]=lt}
   });
   if(admChg){S._admDmSeenAdm=locAdm;try{localStorage.setItem('ADM_DM_SEEN_ADM',JSON.stringify(locAdm))}catch(e){}}
  }
  const cldDlv=(cld.dmDlv&&typeof cld.dmDlv==='object')?cld.dmDlv:{};
  const locDlv=getDmSeenDlv();
  let dlvChg=false;
  const keysD=new Set([...Object.keys(locDlv),...Object.keys(cldDlv)]);
  keysD.forEach(uid=>{
   const lt=+locDlv[uid]||0,ct=+cldDlv[uid]||0;
   if(ct>lt){locDlv[uid]=ct;dlvChg=true}
   else if(lt>ct){patch['dmDlv/'+uid]=lt}
  });
  if(dlvChg)setDmSeenDlv(locDlv);
  if(Object.keys(patch).length&&db){
   try{const p=db.ref('adminSeen/'+roleKey).update(patch);if(p&&p.catch)p.catch(()=>{})}catch(e){}
  }
  updAdmChatBdg();
  updSubLogBdg();
  updAdmDmTabBadges();
  if(S.TAB==='online'&&typeof Adm.drawOnline==='function')Adm.drawOnline();
 }
 function crewBadgeHtml(car){
  const c=String(car||'').trim().toUpperCase();
  if(!c)return '';
  if(c==='ADMIN')return '<span class="ch-crew adm-c">🛡️ <span data-no-i18n="1">Admin</span></span>';
  return '<span class="ch-crew">🚚 <span data-no-i18n="1">'+esc(c)+'</span></span>';
 }
 function renderAdmChat(){
  const box=g('achList');if(!box)return;
  if(!S.CHAT.length){box.innerHTML='<div class="mut" style="text-align:center;padding:24px">Сообщений пока нет</div>';return}
  box.innerHTML=S.CHAT.map(m=>{
   const d=m.t?new Date(m.t):null,tm=d?String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'):'';
   const isMainAdm=m.adm===true&&m.role!=='subadmin'&&m.role!=='delivery'&&m.name!=='Доставка';
   const isDeliv=m.adm===true&&!isMainAdm;
   const uCar=(m.uid&&S.USERS[m.uid]&&S.USERS[m.uid].car)?String(S.USERS[m.uid].car).toUpperCase():'';
   const msgCar=m.car?String(m.car).toUpperCase():'';
   const car=!m.adm?(uCar||(msgCar!=='ADMIN'?msgCar:'')):'';
   const drvName=(m.uid&&S.USERS[m.uid])?dispName(parseDev(m.uid,S.USERS[m.uid])):(m.name||'Водитель');
   const who=m.adm===true?(isDeliv?'👩‍💼 Доставка':'👑 Администратор'):(crewBadgeHtml(car)+'<span data-no-i18n="1">'+esc(drvName)+'</span>');
   const cls=m.adm===true?(isDeliv?' dlv':' adm'):'';
   return '<div class="ach-m'+cls+'"><div class="ach-mt"><span>'+who+'</span>'+(isSubAdm()?'':'<button type="button" class="ach-del" data-ck="'+esc(m.k)+'" aria-label="Удалить">✕</button>')+'</div><div class="ach-bd"><span class="ach-tx" data-no-i18n="1">'+esc(m.txt||'')+'</span><span class="ach-tm">'+tm+'</span></div></div>';
  }).join('');
  box.scrollTop=box.scrollHeight;
 }
 function openAdmChat(){
  reqAdmNotify();
  const oldChat=g('admChatOv');if(oldChat){if(typeof oldChat._close==='function')oldChat._close();else oldChat.remove()}
  S.CHAT_OPEN=true;markAdmChatSeen();
  const ov=document.createElement('div');ov.id='admChatOv';ov.className='ov';
  ov.innerHTML='<div class="dlg ach-box"><div class="ach-hd"><div class="ach-hd-l"><div class="ach-hd-ic">💬</div><div><b>Общий чат</b><small>Канал водителей (до 50 сообщ.)</small></div></div><div class="ach-acts"><button type="button" id="achClr" class="ach-clr">Очистить</button><button type="button" id="achX" class="ach-x">✕</button></div></div><div id="achList" class="ach-list"></div><div class="ach-bar"><input id="achInp" maxlength="300" placeholder="Написать водителям..."><button type="button" id="achSnd" aria-label="Отправить"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg></button></div></div>';
  document.body.appendChild(ov);
  let closed=false;
  const close=()=>{if(closed)return;closed=true;S.CHAT_OPEN=false;ov.classList.remove('show');document.removeEventListener('keydown',onK);setTimeout(()=>ov.remove(),180)};
  ov._close=close;
  const onK=e=>{if(e.key==='Escape'&&(!g('cOv')||g('cOv').hidden)){e.preventDefault();close()}};
  g('achX').onclick=close;ov.onclick=e=>{if(e.target===ov)close()};
  if(isSubAdm())g('achClr').hidden=true;
  g('achClr').onclick=async()=>{if(!isSubAdm()&&await ask('Удалить всю переписку в общем чате?',{title:'Очистка чата',okText:'Очистить',danger:true}))db.ref('chat').remove().then(()=>toast('Чат очищен')).catch(()=>toast('Ошибка',true))};
  g('achList').onclick=e=>{if(isSubAdm())return;const b=e.target.closest('[data-ck]');if(b)db.ref('chat/'+b.dataset.ck).remove().catch(()=>{})};
  const inp=g('achInp'),snd=g('achSnd');
  const send=async()=>{
   const txt=inp.value.trim();if(!txt)return;
   inp.value='';snd.disabled=true;
   try{
    const cref=db.ref('chat');
    await cref.push({uid:admTag(),name:admRawName(),role:isSubAdm()?'subadmin':'admin',adm:true,txt:txt,t:firebase.database.ServerValue.TIMESTAMP});
    if(window.EuroPush){
     EuroPush.send({type:'chat',title:isSubAdm()?'Доставка':'Админ',body:txt.slice(0,140),tag:'eurobaza-chat',action:'OPEN_CHAT'});
    }
    logSubAct('chat','chat_msg','Сообщение в общий чат',txt.slice(0,140));
    if(!isSubAdm()){
     try{
      const q=typeof cref.limitToLast==='function'?cref.limitToLast(55):cref;
      const s=await q.once('value'),av=s.val()||{},ks=Object.keys(av).filter(k=>av[k]&&typeof av[k]==='object').sort((a,b)=>(+(av[a]&&av[a].t)||0)-(+(av[b]&&av[b].t)||0));
      if(ks.length>50){
       const del={};ks.slice(0,ks.length-50).forEach(k=>{del[k]=null});
       cref.update(del).catch(()=>{});
       if(ks.length>=55&&typeof Adm.pruneOlderByKey==='function')Adm.pruneOlderByKey('chat',ks[ks.length-50]);
      }
     }catch(pe){}
    }
   }catch(e){inp.value=txt;toast('Не удалось отправить',true)}
   snd.disabled=false;inp.blur();
  };
  snd.onclick=send;inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();send()}};
  document.addEventListener('keydown',onK);
  requestAnimationFrame(()=>{ov.classList.add('show');renderAdmChat()});
 }

 function renderAdmDm(){
  const box=g('admDmList');if(!box||!S.DM_UID)return;
  const curCh=isSubAdm()?'dlv':S.DM_TAB;
  const list=getDmList(S.DM_UID,curCh);
  if(!list.length){
   const emptyHint=curCh==='dlv'?'Сообщений от доставки пока нет. Напишите водителю!':'Личных сообщений от админа пока нет.';
   box.innerHTML='<div class="mut" style="text-align:center;padding:24px">'+emptyHint+'</div>';
   return;
  }
  box.innerHTML=list.map(m=>{
   const d=m.t?new Date(m.t):null,tm=d?String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'):'';
   const isDeliv=m.adm===true&&(m.role==='subadmin'||m.role==='delivery'||m.name==='Доставка');
   const car=!m.adm?String((S.USERS[S.DM_UID]&&S.USERS[S.DM_UID].car)||m.car||'').toUpperCase():'';
   const drvName=S.USERS[S.DM_UID]?dispName(parseDev(S.DM_UID,S.USERS[S.DM_UID])):(m.name||'Водитель');
   const who=m.adm?(isDeliv?'👩‍💼 Доставка':'👑 Администратор'):(crewBadgeHtml(car)+'<span data-no-i18n="1">'+esc(drvName)+'</span>');
   const dBtn=!isSubAdm()?'<button type="button" class="ach-del" data-dk="'+esc(m.k)+'" aria-label="Удалить">✕</button>':'';
   return '<div class="ach-m'+(m.adm?(isDeliv?' dlv':' adm'):'')+'"><div class="ach-mt"><span>'+who+'</span>'+dBtn+'</div><div class="ach-bd"><span class="ach-tx" data-no-i18n="1">'+esc(m.txt||'')+'</span><span class="ach-tm">'+tm+'</span></div></div>';
  }).join('');
  box.scrollTop=box.scrollHeight;
 }
 function openAdmDm(uid,preferredCh){
  if(!uid)return;
  reqAdmNotify();
  const old=g('admDmOv');if(old){if(typeof old._close==='function')old._close();else old.remove()}
  if(isSubAdm()){
   S.DM_TAB='dlv';
  } else if(preferredCh==='adm'||preferredCh==='dlv'){
   S.DM_TAB=preferredCh;
  } else {
   const uAdm = dmUnreadAdm(uid), uDlv = dmUnreadDlv(uid);
   if(uAdm > 0) S.DM_TAB = 'adm';
   else if(uDlv > 0) S.DM_TAB = 'dlv';
   else S.DM_TAB = 'adm';
  }
  S.DM_UID=uid;
  if(typeof Adm.syncDmSubs==='function')Adm.syncDmSubs();
  if(!isSubAdm()){
   if(!S._admDmLegacyLoaded)S._admDmLegacyLoaded={};
   if(!S._admDmLegacyLoaded[uid]){
    const sessTok=S._sessTok;
    S._admDmLegacyLoaded[uid]=[];
    const baseRef=db.ref('dm/'+uid);
    const lq=typeof baseRef.limitToLast==='function'?baseRef.limitToLast(50):baseRef;
    lq.once('value').then(snap=>{
     if(sessTok!==S._sessTok)return;
     const val=snap.val();
     if(!val||typeof val!=='object')return;
     const legacy=parseDmChannel(val);
     S._admDmLegacyLoaded[uid]=legacy;
     if(!legacy.length)return;
     const cur=(S.DMS[uid]&&S.DMS[uid].adm)||[];
     const byKey={};
     legacy.forEach(m=>{byKey[m.k]=m});
     cur.forEach(m=>{byKey[m.k]=m});
     const merged=Object.keys(byKey).map(k=>byKey[k]).sort((a,b)=>(+a.t||0)-(+b.t||0)).slice(-50);
     if(!S.DMS[uid])S.DMS[uid]={adm:[],dlv:[]};
     S.DMS[uid].adm=merged;
     if(S.DM_UID===uid){
      if(!document.hidden&&S.DM_TAB==='adm')markAdmDmSeen(uid,'adm');
      updAdmDmTabBadges();
      renderAdmDm();
     }
     if(S.TAB==='online'&&typeof Adm.scheduleDraw==='function')Adm.scheduleDraw(120);
    }).catch(()=>{
     if(sessTok===S._sessTok&&S._admDmLegacyLoaded)delete S._admDmLegacyLoaded[uid];
    });
   }
  }
  markAdmDmSeen(uid, S.DM_TAB);if(S.TAB==='online')Adm.drawOnline();
  const who=S.USERS[uid]?dispName(parseDev(uid,S.USERS[uid])):'Водитель';
  const hdCar=S.USERS[uid]?String(S.USERS[uid].car||'').toUpperCase():'';
  const ov=document.createElement('div');ov.id='admDmOv';ov.className='ov';
  
  const tabsHtml=!isSubAdm()
   ? '<div style="display:flex;gap:6px;padding:8px 14px 4px;background:#131c2c;border-bottom:1px solid rgba(255,255,255,.08)">'
     + '<button type="button" id="admDmTabAdm" style="display:inline-flex;align-items:center;justify-content:center;flex:1;padding:6px;border-radius:10px;font-size:12px;font-weight:700;border:1px solid '+(S.DM_TAB==='adm'?'rgba(250,204,21,.5)':'transparent')+';background:'+(S.DM_TAB==='adm'?'rgba(250,204,21,.18)':'transparent')+';color:'+(S.DM_TAB==='adm'?'#fde047':'#94a3b8')+';cursor:pointer"><span>👑 Чат с Админом</span><span id="admDmTabAdmBdg" class="dm-tab-bdg" hidden>0</span></button>'
     + '<button type="button" id="admDmTabDlv" style="display:inline-flex;align-items:center;justify-content:center;flex:1;padding:6px;border-radius:10px;font-size:12px;font-weight:700;border:1px solid '+(S.DM_TAB==='dlv'?'rgba(56,189,248,.5)':'transparent')+';background:'+(S.DM_TAB==='dlv'?'rgba(56,189,248,.18)':'transparent')+';color:'+(S.DM_TAB==='dlv'?'#7dd3fc':'#94a3b8')+';cursor:pointer"><span>🚚 Чат с Доставкой</span><span id="admDmTabDlvBdg" class="dm-tab-bdg" hidden>0</span></button>'
     + '</div>'
   : '';

  ov.innerHTML='<div class="dlg ach-box"><div class="ach-hd"><div class="ach-hd-l"><div class="ach-hd-ic">✉️</div><div><b style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap">'+crewBadgeHtml(hdCar)+'<span data-no-i18n="1">'+esc(who)+'</span></b><small>'+(isSubAdm()?'Личный чат с Отделом доставки':'Личные чаты (Админ / Доставка)')+'</small></div></div><div class="ach-acts">'+(isSubAdm()?'':'<button type="button" id="admDmClr" class="ach-clr">Очистить</button>')+'<button type="button" id="admDmX" class="ach-x">✕</button></div></div>'+tabsHtml+'<div id="admDmList" class="ach-list"></div><div class="ach-bar"><input id="admDmInp" maxlength="300" placeholder="'+(isSubAdm()?'Сообщение водителю от отдела доставки...':'Личное сообщение водителю...')+'"><button type="button" id="admDmSnd" aria-label="Отправить"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg></button></div></div>';
  document.body.appendChild(ov);
  updAdmDmTabBadges();
  let closed=false;
  const close=()=>{if(closed)return;closed=true;if(S.DM_UID===uid){S.DM_UID=null;if(typeof Adm.syncDmSubs==='function')Adm.syncDmSubs();}ov.classList.remove('show');document.removeEventListener('keydown',onK);setTimeout(()=>ov.remove(),180)};
  ov._close=close;
  const onK=e=>{if(e.key==='Escape'&&(!g('cOv')||g('cOv').hidden)){e.preventDefault();close()}};
  g('admDmX').onclick=close;ov.onclick=e=>{if(e.target===ov)close()};

  if(!isSubAdm()){
   const tAdm=g('admDmTabAdm'), tDlv=g('admDmTabDlv');
   if(tAdm&&tDlv){
    tAdm.onclick=()=>{
     S.DM_TAB='adm';
     tAdm.style.borderColor='rgba(250,204,21,.5)'; tAdm.style.background='rgba(250,204,21,.18)'; tAdm.style.color='#fde047';
     tDlv.style.borderColor='transparent'; tDlv.style.background='transparent'; tDlv.style.color='#94a3b8';
     markAdmDmSeen(uid, 'adm');
     if(S.TAB==='online')Adm.drawOnline();
     renderAdmDm();
    };
    tDlv.onclick=()=>{
     S.DM_TAB='dlv';
     tDlv.style.borderColor='rgba(56,189,248,.5)'; tDlv.style.background='rgba(56,189,248,.18)'; tDlv.style.color='#7dd3fc';
     tAdm.style.borderColor='transparent'; tAdm.style.background='transparent'; tAdm.style.color='#94a3b8';
     markAdmDmSeen(uid, 'dlv');
     if(S.TAB==='online')Adm.drawOnline();
     renderAdmDm();
    };
   }
  }

  const clrBtn=g('admDmClr');
  if(clrBtn){
   clrBtn.onclick=async()=>{
    const curCh=isSubAdm()?'dlv':S.DM_TAB;
    if(await ask('Удалить переписку ('+(curCh==='dlv'?'Доставка':'Админ')+') с водителем «'+who+'»?',{title:'Очистка чата',okText:'Очистить',danger:true})){
     try{
      if(curCh==='dlv'){
       await db.ref('dm/'+uid+'/dlv').remove();
       if(S.DMS[uid])S.DMS[uid].dlv=[];
      }else{
       const snap=await db.ref('dm/'+uid).once('value'),val=snap.val()||{};
       const patch={adm:null};
       Object.keys(val).forEach(k=>{if(k!=='dlv'&&k!=='adm')patch[k]=null});
       await db.ref('dm/'+uid).update(patch);
       if(S._admDmLegacyLoaded)S._admDmLegacyLoaded[uid]=[];
       if(S.DMS[uid])S.DMS[uid].adm=[];
      }
      renderAdmDm();
      updAdmDmTabBadges();
      toast('Переписка очищена');
     }catch(err){toast('Ошибка',true)}
    }
   };
  }
  g('admDmList').onclick=e=>{
   if(isSubAdm())return;
   const b=e.target.closest('[data-dk]');
   if(b){
    const curCh=isSubAdm()?'dlv':S.DM_TAB,dk=b.dataset.dk;
    if(curCh==='dlv'){
     db.ref('dm/'+uid+'/dlv/'+dk).remove().catch(()=>{});
    }else{
     db.ref('dm/'+uid+'/adm/'+dk).remove().catch(()=>{});
     if(dk!=='dlv'&&dk!=='adm')db.ref('dm/'+uid+'/'+dk).remove().catch(()=>{});
     if(S._admDmLegacyLoaded&&Array.isArray(S._admDmLegacyLoaded[uid])){
      S._admDmLegacyLoaded[uid]=S._admDmLegacyLoaded[uid].filter(m=>m.k!==dk);
      if(S.DMS[uid]&&Array.isArray(S.DMS[uid].adm)){
       S.DMS[uid].adm=S.DMS[uid].adm.filter(m=>m.k!==dk);
       renderAdmDm();
      }
     }
    }
   }
  };
  const inp=g('admDmInp'),snd=g('admDmSnd');
  const send=async()=>{
   const txt=inp.value.trim();if(!txt)return;
   inp.value='';snd.disabled=true;
   const curCh=isSubAdm()?'dlv':S.DM_TAB;
   try{
    const chPath='dm/'+uid+(curCh==='dlv'?'/dlv':'/adm');
    const dref=db.ref(chPath);
    await dref.push({
     uid:admTag(),
     name:admRawName(),
     role:isSubAdm()?'subadmin':'admin',
     adm:true,
     txt:txt,
     t:firebase.database.ServerValue.TIMESTAMP
    });
    if(window.EuroPush){
     const isDlvCh=curCh==='dlv';
     EuroPush.send({
      type:'dm_to_drv',
      toUid:uid,
      channel:curCh,
      title:isDlvCh?'Доставка':'Админ',
      body:txt.slice(0,140),
      tag:'eurobaza-dm-'+curCh,
      action:'OPEN_DM',
      uid:curCh
     });
    }
    logSubAct('chat','dm_msg','Личное сообщение водителю',who+': '+txt.slice(0,140),{car:hdCar,target:who});
    if(!isSubAdm()){
     try{
      const q=typeof dref.limitToLast==='function'?dref.limitToLast(55):dref;
      const s=await q.once('value'),av=s.val()||{},ks=Object.keys(av).filter(k=>av[k]&&typeof av[k]==='object').sort((a,b)=>(+(av[a]&&av[a].t)||0)-(+(av[b]&&av[b].t)||0));
      if(ks.length>50){
       const del={};ks.slice(0,ks.length-50).forEach(k=>{del[k]=null});
       dref.update(del).catch(()=>{});
       if(ks.length>=55&&typeof Adm.pruneOlderByKey==='function')Adm.pruneOlderByKey(chPath,ks[ks.length-50]);
      }
     }catch(pe){}
    }
   }catch(e){inp.value=txt;toast('Не удалось отправить',true)}
   snd.disabled=false;inp.blur();
  };
  snd.onclick=send;inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();send()}};
  document.addEventListener('keydown',onK);
  requestAnimationFrame(()=>{ov.classList.add('show');renderAdmDm()});
 }
 function handlePushNav(data){
  if(!data||!data.type)return;
  const panel=g('panel');
  if(!panel||panel.hidden){
   S._pendingPushNav={type:data.type,uid:data.uid||'',ch:data.ch||data.channel||''};
   return;
  }
  if(data.type==='OPEN_DM'&&data.uid)openAdmDm(data.uid,data.ch||data.channel||'');
  else if(data.type==='OPEN_CHAT')openAdmChat();
  else if(data.type==='OPEN_OCR'){S.TAB='ocr';if(Adm.draw)Adm.draw()}
 }
 function flushPendingPushNav(){
  const nav=S._pendingPushNav;
  if(!nav)return;
  const panel=g('panel');
  if(!panel||panel.hidden)return;
  S._pendingPushNav=null;
  handlePushNav(nav);
 }
 try{
  const sp=new URLSearchParams((typeof location!=='undefined'&&location.search)||'');
  const pa=sp.get('push_action')||sp.get('action')||'';
  const pu=sp.get('push_uid')||sp.get('uid')||'';
  const pc=sp.get('push_ch')||sp.get('ch')||sp.get('channel')||'';
  if(pa==='OPEN_DM'||pa==='OPEN_CHAT'||pa==='OPEN_OCR'){
   S._pendingPushNav={type:pa,uid:pu,ch:pc};
   if(typeof history!=='undefined'&&typeof history.replaceState==='function'){
    sp.delete('push_action');sp.delete('push_uid');sp.delete('push_ch');
    const qs=sp.toString();
    const cleanUrl=((typeof location!=='undefined'&&location.pathname)||'')+(qs?'?'+qs:'')+((typeof location!=='undefined'&&location.hash)||'');
    try{history.replaceState(history.state,'',cleanUrl||location.href)}catch(e){}
   }
  }
 }catch(e){}
 if(navigator.serviceWorker){navigator.serviceWorker.addEventListener('message',e=>{if(!e||!e.data)return;handlePushNav(e.data)})}
 function openChangePw(){
  const u=auth.currentUser;
  if(!u||!u.email){toast('Нет активной сессии',true);return}
  const old=g('pwOv');if(old){if(typeof old._close==='function')old._close();else old.remove()}
  const ov=document.createElement('div');ov.id='pwOv';ov.className='ov';
  ov.innerHTML='<div class="dlg" style="max-width:380px;text-align:left"><div class="dlg-ic" style="background:rgba(250,204,21,.14);border-color:rgba(250,204,21,.38);color:#fde047">🔑</div><div class="dlg-t" style="text-align:center">Смена пароля</div><div class="dlg-m" style="text-align:center;margin-bottom:14px">'+esc(u.email)+'</div><input id="pwOld" class="dlg-inp" type="password" autocomplete="current-password" placeholder="Текущий пароль" style="margin-bottom:10px"><input id="pwNew1" class="dlg-inp" type="password" autocomplete="new-password" placeholder="Новый пароль (минимум 6 символов)" style="margin-bottom:10px"><input id="pwNew2" class="dlg-inp" type="password" autocomplete="new-password" placeholder="Повторите новый пароль" style="margin-bottom:10px"><div id="pwErr" style="color:#f87171;font-size:12.5px;min-height:18px;margin-bottom:10px;text-align:center"></div><div class="dlg-act"><button type="button" id="pwNo" class="dlg-no">Отмена</button><button type="button" id="pwOk" class="dlg-ok">Сохранить</button></div></div>';
  document.body.appendChild(ov);
  let closed=false;
  const close=()=>{if(closed)return;closed=true;ov.classList.remove('show');document.removeEventListener('keydown',onK);setTimeout(()=>ov.remove(),180)};
  ov._close=close;
  const onK=e=>{if(e.key==='Escape'&&(!g('cOv')||g('cOv').hidden)){e.preventDefault();close()}};
  g('pwNo').onclick=close;ov.onclick=e=>{if(e.target===ov)close()};
  const ok=g('pwOk'),err=g('pwErr'),p0=g('pwOld'),p1=g('pwNew1'),p2=g('pwNew2');
  ok.onclick=async()=>{
   err.textContent='';
   const v0=p0.value,v1=p1.value,v2=p2.value;
   if(!v0){err.textContent='Введите текущий пароль';p0.focus();return}
   if(v1.length<6){err.textContent='Новый пароль должен быть не короче 6 символов';p1.focus();return}
   if(v1!==v2){err.textContent='Новые пароли не совпадают';p2.focus();return}
   if(v0===v1){err.textContent='Новый пароль совпадает со старым';p1.focus();return}
   ok.disabled=true;ok.textContent='Сохраняю...';
   try{
    const cred=firebase.auth.EmailAuthProvider.credential(u.email,v0);
    await u.reauthenticateWithCredential(cred);
    await u.updatePassword(v1);
    logSubAct('sys','pw_change','Смена пароля','Обновлён пароль аккаунта доставки');
    close();
    toast('Пароль успешно изменён');
   }catch(e){
    const c=e&&e.code;
    err.textContent=(c==='auth/wrong-password'||c==='auth/invalid-credential')?'Неверный текущий пароль':(c==='auth/weak-password'?'Слишком простой пароль (минимум 6 символов)':(c==='auth/too-many-requests'?'Слишком много попыток, попробуйте позже':('Ошибка: '+((e&&e.message)||e))));
    ok.disabled=false;ok.textContent='Сохранить';
   }
  };
  p2.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();ok.click()}};
  document.addEventListener('keydown',onK);
  requestAnimationFrame(()=>{ov.classList.add('show');});
 }
 function openAdmLangModal(){
  const cur=window.getLang?window.getLang():'ru';
  const langs=[{k:'ru',n:'Русский'},{k:'hy',n:'Հայերեն'},{k:'en',n:'English'}];
  const ov=document.createElement('div');ov.id='admLangOv';ov.className='ov';
  ov.innerHTML='<div class="dlg adm-lg-box"><button type="button" class="adm-lg-x" aria-label="Close"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>'
   +'<div class="adm-lg-ic"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg></div>'
   +'<div class="adm-lg-t" data-no-i18n="1">Язык / Լեզու / Language</div>'
   +'<div class="adm-lg-r">'
   +langs.map(x=>'<button type="button" class="'+(cur===x.k?'on':'')+'" data-l="'+x.k+'"><span class="adm-lg-code" data-no-i18n="1">'+x.k.toUpperCase()+'</span><span class="adm-lg-name" data-no-i18n="1">'+x.n+'</span><span class="adm-lg-chk" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></span></button>').join('')
   +'</div></div>';
  document.body.appendChild(ov);
  const close=()=>{ov.classList.remove('show');setTimeout(()=>ov.remove(),180)};
  ov.querySelector('.adm-lg-x').onclick=close;
  ov.onclick=e=>{
   if(e.target===ov){close();return}
   const b=e.target.closest('button[data-l]');if(!b)return;
   const l=b.dataset.l;
   ov.querySelectorAll('button[data-l]').forEach(x=>x.classList.toggle('on',x.dataset.l===l));
   if(l&&window.setAppLang){
    window.setAppLang(l);
    if(typeof S._boostAdmLabels==='function')S._boostAdmLabels();
   }
  };
  requestAnimationFrame(()=>ov.classList.add('show'));
 }
 function exportSubLogCsv(list){
  const src=list||S.SUB_LOG;
  if(!src.length){toast('Нет данных для выгрузки',true);return}
  const headers=['Дата','Время','Категория','Действие','Подробности','Экипаж'];
  const catNames={att:'Табель',crew:'Экипажи',chat:'Чаты',ocr:'Словарь',sys:'Система'};
  const rows=src.map(x=>{
   const d=x.t?new Date(+x.t):null;
   const dt=d?(String(d.getDate()).padStart(2,'0')+'.'+String(d.getMonth()+1).padStart(2,'0')+'.'+d.getFullYear()):'';
   const tm=d?(String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')):'';
   return [dt,tm,catNames[x.cat]||x.cat||'',x.title||'',x.detail||'',x.car||''];
  });
  const now=new Date(),fn='EuroBaza_Лог_субадмина_'+now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0')+'.csv';
  if(window.TableViewer){
   TableViewer.open({title:'Лог субадмина',filename:fn,headers:headers,rows:rows});
   return;
  }
  downloadCsv(fn,[headers,...rows]);
 }
 function renderSubLog(){
  const box=g('slogList'),statsEl=g('slogStats'),chipsEl=g('slogChips'),subEl=g('slogSub');
  if(!box)return;
  const now=new Date(),y=now.getFullYear(),m=now.getMonth(),d0=now.getDate(),tdStart=new Date(y,m,d0).getTime(),wkStart=new Date(y,m,d0-6).getTime();
  const tdCnt=S.SUB_LOG.filter(x=>(+x.t||0)>=tdStart).length;
  const wkCnt=S.SUB_LOG.filter(x=>(+x.t||0)>=wkStart).length;
  if(statsEl){
   statsEl.innerHTML='<div class="tile"><b data-no-i18n="1">'+tdCnt+'</b><span>сегодня</span></div>'
    +'<div class="tile"><b data-no-i18n="1">'+wkCnt+'</b><span>за 7 дней</span></div>'
    +'<div class="tile"><b data-no-i18n="1">'+S.SUB_LOG.length+'</b><span>всего</span></div>';
  }
  const cats=[
   {k:'all',n:'Все'},
   {k:'att',n:'Табель'},
   {k:'crew',n:'Экипажи'},
   {k:'chat',n:'Чаты'},
   {k:'ocr',n:'Словарь'},
   {k:'sys',n:'Система'}
  ];
  if(chipsEl){
   chipsEl.innerHTML=cats.map(c=>{
    const cnt=c.k==='all'?S.SUB_LOG.length:S.SUB_LOG.filter(x=>x.cat===c.k).length;
    return '<button type="button" class="slog-chip'+(S.SUB_LOG_CAT===c.k?' on':'')+'" data-cat="'+c.k+'"><span>'+c.n+'</span><span class="cnt" data-no-i18n="1">'+cnt+'</span></button>';
   }).join('');
  }
  if(S.SUB_LOG_ERR){
   const ruleSnippet='"subadminLog": {\n  ".read": "auth != null && root.child(\'roles\').child(auth.uid).val() == \'admin\'",\n  ".write": "auth != null && root.child(\'roles\').child(auth.uid).val() == \'admin\'",\n  "$id": {\n    ".write": "auth != null && root.child(\'roles\').child(auth.uid).val() == \'subadmin\' && !data.exists() && newData.exists()",\n    ".validate": "newData.hasChildren([\'cat\', \'act\', \'t\']) && newData.child(\'t\').isNumber()"\n  }\n}';
   box.innerHTML='<div class="slog-rule"><b>⚠️ Требуется правило в Firebase Realtime Database</b><div style="margin-top:4px"><span>Добавьте узел</span> <code data-no-i18n="1">subadminLog</code> <span>в консоли Firebase (Rules), чтобы сохранять и читать журнал действий субадмина:</span></div><pre data-no-i18n="1">'+esc(ruleSnippet)+'</pre><button type="button" id="slogCopyRule">📋 Скопировать правило</button></div>';
   const cp=g('slogCopyRule');
   if(cp)cp.onclick=()=>{
    const done=()=>toast('Правило скопировано в буфер');
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(ruleSnippet).then(done).catch(()=>toast('Не удалось скопировать',true));
    else toast('Скопируйте вручную из окна',true);
   };
   return;
  }
  const q=(S.SUB_LOG_Q||'').trim().toLowerCase();
  const filt=S.SUB_LOG.filter(x=>{
   if(S.SUB_LOG_CAT!=='all'&&x.cat!==S.SUB_LOG_CAT)return false;
   if(!q)return true;
   const hay=((x.title||'')+' '+(x.detail||'')+' '+(x.car||'')+' '+(x.target||'')).toLowerCase();
   return hay.includes(q);
  });
  if(!filt.length){
   box.innerHTML='<div class="empty-box">'+(S.SUB_LOG.length?'По выбранному фильтру записей нет':'Действий субадмина пока не зафиксировано')+'</div>';
   return;
  }
  const catIc={
   att:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><path d="m9 16 2 2 4-4"/></svg>',
   crew:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M10 17h4V5H2v12h3"/><path d="M14 9h4l4 4v4h-3"/><circle cx="7.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>',
   chat:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
   ocr:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>',
   sys:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
   del:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>'
  };
  const catLbl={att:'Табель',crew:'Экипажи',chat:'Чаты',ocr:'Словарь',sys:'Система'};
  const yestStart=new Date(y,m,d0-1).getTime();
  const monRu=['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
  const dayKey=ts=>{
   if(!ts)return 'Без даты';
   if(ts>=tdStart)return 'Сегодня';
   if(ts>=yestStart)return 'Вчера';
   const d=new Date(ts);
   return d.getDate()+' '+monRu[d.getMonth()]+' '+d.getFullYear();
  };
  const groups=[],gMap={};
  filt.forEach(x=>{
   const dk=dayKey(+x.t||0);
   if(!gMap[dk]){gMap[dk]={label:dk,items:[]};groups.push(gMap[dk])}
   gMap[dk].items.push(x);
  });
  const fmtSubLogDet=x=>{
   const raw=String(x&&x.detail||'');
   if(!raw)return '';
   if(x.cat==='chat'||x.act==='ocr_del'||x.act==='login'||x.act==='logout')return '<div class="slog-det" data-no-i18n="1">'+esc(raw)+'</div>';
   if(x.act==='force_upd'||x.act==='pw_change'||x.act==='att_off')return '<div class="slog-det">'+esc(raw)+'</div>';
   if(x.act==='att_add'||x.act==='att_del'||x.act==='att_mark'||x.act==='att_unmark'){
    const ps=raw.split(' · ');
    return '<div class="slog-det"><span data-no-i18n="1">'+esc(ps[0])+'</span>'+(ps.length>1?' · '+ps.slice(1).map(p=>'<span>'+esc(p)+'</span>').join(' · '):'')+'</div>';
   }
   if(x.act==='att_link'||x.act==='att_ren'){
    const ps=raw.split(' · ');
    return '<div class="slog-det"><span data-no-i18n="1">'+esc(ps[0])+'</span>'+(ps.length>1?' · '+ps.slice(1).map(p=>'<span>'+esc(p)+'</span>').join(' · '):'')+'</div>';
   }
   if(x.act==='att_car'||x.act==='set_car'){
    const ci=raw.indexOf(': ');
    if(ci>0){
     const who=raw.slice(0,ci),rest=raw.slice(ci+2).split(' · ');
     const arr=rest[0].split(' → ');
     const aHtml=arr.length===2?('<span>'+esc(arr[0])+'</span> → <span>'+esc(arr[1])+'</span>'):'<span>'+esc(rest[0])+'</span>';
     return '<div class="slog-det"><span data-no-i18n="1">'+esc(who)+'</span>: '+aHtml+(rest.length>1?' · '+rest.slice(1).map(p=>'<span>'+esc(p)+'</span>').join(' · '):'')+'</div>';
    }
   }
   if(x.act==='ocr_add'||x.act==='ocr_edit'||x.act==='ocr_ok'||x.act==='ocr_no'){
    const mFrom=raw.match(/^(.*)\s+\(от\s+(.+)\)$/);
    const body=mFrom?mFrom[1]:raw,byWho=mFrom?mFrom[2]:'';
    const ai=body.indexOf(' → ');
    const mainHtml=ai>0?('<span data-no-i18n="1">'+esc(body.slice(0,ai))+'</span> → <span>'+esc(body.slice(ai+3))+'</span>'):'<span data-no-i18n="1">'+esc(body)+'</span>';
    return '<div class="slog-det">'+mainHtml+(byWho?' (<span>от</span> <span data-no-i18n="1">'+esc(byWho)+'</span>)':'')+'</div>';
   }
   return '<div class="slog-det" data-no-i18n="1">'+esc(raw)+'</div>';
  };
  let html='';
  groups.forEach(gr=>{
   html+='<div class="slog-day"><span>'+esc(gr.label)+'</span><b data-no-i18n="1">'+gr.items.length+'</b></div><div class="ios-grp-list slog-day-grp">';
   gr.items.forEach(x=>{
    const d=x.t?new Date(+x.t):null;
    const tm=d?(String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')):'—';
    const isNew=(+x.t||0)>S.SUB_LOG_PREV_SEEN;
    const safeCat=Object.prototype.hasOwnProperty.call(catLbl,x.cat)?x.cat:'sys';
    const cls='slog-it c-'+(x.danger?'del':safeCat)+(isNew?' is-new':'');
    const ic=x.danger?catIc.del:catIc[safeCat];
    const tags=(x.car?'<span class="slog-tag car" data-no-i18n="1">'+esc(x.car)+'</span>':'')+'<span class="slog-tag">'+catLbl[safeCat]+'</span>';
    const detHtml=fmtSubLogDet(x);
    html+='<div class="'+cls+'">'
     +'<div class="slog-ic">'+ic+'</div>'
     +'<div class="slog-body">'
     +'<div class="slog-top"><div class="slog-ttl">'+esc(x.title||'Действие')+'</div><div class="slog-meta">'+(isNew?'<span class="slog-new">НОВОЕ</span>':'')+'<span class="slog-tm" data-no-i18n="1">'+tm+'</span></div></div>'
     +'<div class="slog-bot">'+(detHtml||'<div class="slog-det"></div>')+'<div class="slog-tags">'+tags+'</div></div>'
     +'</div></div>';
   });
   html+='</div>';
  });
  box.innerHTML=html;
 }
 function drawSubLog(){
  if(isSubAdm()){S.TAB='online';if(Adm.drawOnline)Adm.drawOnline();return}
  if(!S.SUB_LOG_OPEN){
   S.SUB_LOG_PREV_SEEN=subLogSeen();
   S.SUB_LOG_CAT='all';S.SUB_LOG_Q='';
   S.SUB_LOG_OPEN=true;
  }
  const icSrch='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
  const icDl='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';
  const icDel='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
  g('view').innerHTML='<div id="slogStats" class="tiles"></div>'
   +'<div class="slog-ctrl">'
   +'<div class="slog-top-bar">'
   +'<div class="slog-srch"><span class="slog-srch-ic">'+icSrch+'</span><input id="slogInp" type="search" placeholder="Поиск..." value="'+esc(S.SUB_LOG_Q)+'"><button type="button" id="slogClrQ" class="slog-srch-clr"'+(S.SUB_LOG_Q?'':' hidden')+'>✕</button></div>'
   +'<button type="button" id="slogCsv" class="slog-btn csv" title="Выгрузить в Excel" aria-label="Выгрузить в Excel">'+icDl+'</button>'
   +'<button type="button" id="slogClr" class="slog-btn clr" title="Очистить журнал" aria-label="Очистить журнал">'+icDel+'</button>'
   +'</div>'
   +'<div id="slogChips" class="slog-chips"></div>'
   +'</div>'
   +'<div id="slogList" class="slog-list in-view"></div>';
  const inp=g('slogInp'),clrQ=g('slogClrQ');
  if(inp)inp.oninput=e=>{S.SUB_LOG_Q=e.target.value||'';if(clrQ)clrQ.hidden=!S.SUB_LOG_Q;renderSubLog()};
  if(clrQ)clrQ.onclick=()=>{if(inp)inp.value='';S.SUB_LOG_Q='';clrQ.hidden=true;renderSubLog();if(inp)inp.focus()};
  const chips=g('slogChips');
  if(chips)chips.onclick=e=>{
   const b=e.target.closest('.slog-chip');if(!b)return;
   S.SUB_LOG_CAT=b.dataset.cat||'all';
   renderSubLog();
  };
  const csvB=g('slogCsv');
  if(csvB)csvB.onclick=()=>{
   const q=(S.SUB_LOG_Q||'').trim().toLowerCase();
   const filt=S.SUB_LOG.filter(x=>(S.SUB_LOG_CAT==='all'||x.cat===S.SUB_LOG_CAT)&&(!q||((x.title||'')+' '+(x.detail||'')+' '+(x.car||'')+' '+(x.target||'')).toLowerCase().includes(q)));
   exportSubLogCsv(filt);
  };
  const clrB=g('slogClr');
  if(clrB)clrB.onclick=async()=>{
   if(!S.SUB_LOG.length){toast('Журнал уже пуст');return}
   if(!(await ask('Очистить весь журнал действий субадмина ('+S.SUB_LOG.length+' зап.)? Это действие необратимо.',{title:'Очистка журнала',okText:'Очистить',danger:true})))return;
   try{await db.ref('subadminLog').remove();toast('Журнал очищен')}catch(err){toast('Ошибка очистки',true)}
  };
  renderSubLog();
  markSubLogSeen();
 }
 function openSubLogModal(){
  if(isSubAdm())return;
  S.TAB='sublog';
  if(Adm.draw)Adm.draw();
 }
 function getPushCfg(){
  const raw=S.LABELS&&S.LABELS.__push&&typeof S.LABELS.__push==='object'?S.LABELS.__push:{};
  return { enabled: raw.enabled !== false, off: (raw.off && typeof raw.off === 'object') ? raw.off : {} };
 }
 function openPushMgrModal(){
  if(isSubAdm())return;
  const old=g('pushMgrOv');if(old)old.remove();
  const ov=document.createElement('div');ov.id='pushMgrOv';ov.className='ov';
  ov.innerHTML='<div class="dlg sel-dlg" style="max-width:430px"><div class="sel-hd"><b>📢 Управление Push</b><button type="button" class="sel-x">✕</button></div>'
   +'<div id="pmGlob"></div>'
   +'<div class="sec" style="margin:6px 2px 8px">Водители (нажмите для вкл/выкл)</div>'
   +'<div class="sel-list" id="pmList" style="max-height:48vh"></div>'
   +'<div class="mut hint" style="margin-top:10px">Водители не могут сами отключать уведомления в приложении — управляет только админ.</div></div>';
  let subUids=new Set(),dirty=false,saving=false;
  const isAllOff=(cfg,list)=>!cfg.enabled||(list.length>0&&list.every(d=>cfg.off[d.id]===true));
  const render=()=>{
   const cfg=getPushCfg();
   const list=devs();
   const effEnabled=!isAllOff(cfg,list);
   const offCnt=list.filter(d=>!effEnabled||cfg.off[d.id]===true).length;
   const subCnt=list.filter(d=>subUids.has(d.id)).length;
   const globBg=effEnabled?'background:rgba(16,185,129,.16);border-color:rgba(52,211,153,.45)':'background:rgba(239,68,68,.14);border-color:rgba(248,113,113,.4)';
   const globBdg=effEnabled
    ?'<span style="padding:4px 10px;border-radius:99px;font-size:11.5px;font-weight:800;background:rgba(16,185,129,.22);color:#6ee7b7;border:1px solid rgba(52,211,153,.45)">Вкл</span>'
    :'<span style="padding:4px 10px;border-radius:99px;font-size:11.5px;font-weight:800;background:rgba(239,68,68,.2);color:#fca5a5;border:1px solid rgba(248,113,113,.45)">Выкл</span>';
   const rows=list.length?list.map(d=>{
    const effOff=!effEnabled||cfg.off[d.id]===true;
    const hasSub=subUids.has(d.id);
    const car=String(d.u.car||'').toUpperCase();
    const stTxt=(hasSub?'<span style="color:#6ee7b7">● Подписан</span>':'<span style="color:#64748b">○ Нет подписки</span>')+(car?' · <span data-no-i18n="1">'+esc(car)+'</span>':'');
    const bdg=effOff
     ?'<span style="padding:3px 9px;border-radius:99px;font-size:11px;font-weight:800;background:rgba(239,68,68,.18);color:#fca5a5;border:1px solid rgba(248,113,113,.4)">Выкл</span>'
     :'<span style="padding:3px 9px;border-radius:99px;font-size:11px;font-weight:800;background:rgba(16,185,129,.18);color:#6ee7b7;border:1px solid rgba(52,211,153,.4)">Вкл</span>';
    return '<div class="sel-it" data-pm-uid="'+esc(d.id)+'" style="'+(effOff?'opacity:.65;border-color:rgba(239,68,68,.26)':'')+'"><div class="sel-it-l" style="min-width:0;flex:1"><div style="min-width:0"><div class="sel-it-nm" data-no-i18n="1">'+esc(dispName(d))+'</div><div class="sel-it-sb">'+stTxt+'</div></div></div><div class="sel-it-r">'+bdg+'</div></div>';
   }).join(''):'<div class="empty-box">Водителей пока нет</div>';
   const pmGlob=ov.querySelector('#pmGlob');
   const pmList=ov.querySelector('#pmList');
   if(pmGlob){
    pmGlob.innerHTML='<div class="sel-it" data-pm-glob="1" style="margin-bottom:10px;'+globBg+'"><div class="sel-it-l"><span class="sel-ic" style="background:rgba(56,189,248,.16);border-color:rgba(56,189,248,.4);color:#7dd3fc">🔔</span><div><div class="sel-it-nm">Фоновые Push для всех</div><div class="sel-it-sb">'+(effEnabled?('Подписано: '+subCnt+' из '+list.length+(offCnt?' · откл: '+offCnt:'')):'Рассылка остановлена для всех')+'</div></div></div><div class="sel-it-r">'+globBdg+'</div></div>';
   }
   if(pmList){
    const prevTop=pmList.scrollTop;
    pmList.innerHTML=rows;
    pmList.scrollTop=prevTop;
   }
  };
  render();
  document.body.appendChild(ov);
  const close=()=>{ov.classList.remove('show');setTimeout(()=>{ov.remove();if(dirty&&Adm.scheduleDraw)Adm.scheduleDraw(40);},180)};
  ov.onclick=async e=>{
   if(e.target===ov||e.target.closest('.sel-x')){close();return}
   if(saving)return;
   const gRow=e.target.closest('[data-pm-glob]');
   if(gRow){
    const cur=getPushCfg();
    const list=devs();
    const next=isAllOff(cur,list);
    saving=true;
    try{
     if(next){
      await db.ref('labels/__push').set({enabled:true});
      S.LABELS.__push={enabled:true};
     }else{
      await db.ref('labels/__push').set({enabled:false});
      S.LABELS.__push={enabled:false};
     }
     dirty=true;
     render();
    }catch(err){toast('Ошибка сохранения',true)}
    finally{saving=false}
    return;
   }
   const uRow=e.target.closest('[data-pm-uid]');
   if(uRow){
    const uid=uRow.dataset.pmUid;
    if(!uid)return;
    const cur=getPushCfg();
    const list=devs();
    saving=true;
    try{
     if(isAllOff(cur,list)){
      const nextOffMap={};
      list.forEach(d=>{if(d.id&&d.id!==uid)nextOffMap[d.id]=true;});
      const nextCfg={enabled:true,off:nextOffMap};
      await db.ref('labels/__push').set(nextCfg);
      S.LABELS.__push=nextCfg;
     }else{
      const nextOff=!(cur.off[uid]===true);
      if(nextOff&&list.length>0&&list.every(d=>d.id===uid?true:cur.off[d.id]===true)){
       await db.ref('labels/__push').set({enabled:false});
       S.LABELS.__push={enabled:false};
      }else{
       await db.ref('labels/__push/off/'+uid).set(nextOff?true:null);
       if(!S.LABELS.__push||typeof S.LABELS.__push!=='object')S.LABELS.__push={};
       if(!S.LABELS.__push.off||typeof S.LABELS.__push.off!=='object')S.LABELS.__push.off={};
       if(nextOff)S.LABELS.__push.off[uid]=true;
       else delete S.LABELS.__push.off[uid];
      }
     }
     dirty=true;
     render();
    }catch(err){toast('Ошибка сохранения',true)}
    finally{saving=false}
   }
  };
  requestAnimationFrame(()=>ov.classList.add('show'));
  db.ref('pushSubs').once('value').then(snap=>{
   const raw=snap.val()||{};
   const nextSet=new Set();
   Object.values(raw).forEach(devMap=>{
    if(!devMap||typeof devMap!=='object')return;
    Object.values(devMap).forEach(sub=>{
     if(sub&&sub.role==='driver'&&sub.uid)nextSet.add(String(sub.uid));
    });
   });
   subUids=nextSet;
   if(ov.isConnected)render();
  }).catch(()=>{});
 }

 function drawPushMgr(){
  if(isSubAdm()){S.TAB='online';if(Adm.drawOnline)Adm.drawOnline();return}
  let subUids=(S._pushSubUids instanceof Set)?S._pushSubUids:new Set();
  let saving=false;
  const isAllOff=(cfg,list)=>!cfg.enabled||(list.length>0&&list.every(d=>cfg.off[d.id]===true));
  const v=g('view');if(!v)return;
  v.innerHTML='<div id="pmTabGlob"></div>'
   +'<div class="sec">Водители</div>'
   +'<div id="pmTabList"></div>'
   +'<div class="mut hint">Водители не могут сами отключать уведомления — управляет только админ.</div>';
  const icBell='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>';
  const render=()=>{
   const cfg=getPushCfg(),list=devs(),effEnabled=!isAllOff(cfg,list);
   const offCnt=list.filter(d=>!effEnabled||cfg.off[d.id]===true).length;
   const subCnt=list.filter(d=>subUids.has(d.id)).length;
   const gEl=g('pmTabGlob');
   if(gEl)gEl.innerHTML='<div class="pm-glob '+(effEnabled?'on':'off')+'" data-pm-glob="1">'
    +'<div style="display:flex;align-items:center;gap:10px;min-width:0"><span class="pm-ic">'+icBell+'</span>'
    +'<div style="min-width:0"><div class="sel-it-nm">Фоновые Push для всех</div>'
    +'<div class="sel-it-sb">'+(effEnabled?('Подписано: '+subCnt+' из '+list.length+(offCnt?' · выкл: '+offCnt:'')):'Рассылка остановлена для всех')+'</div></div></div>'
    +'<span class="ios-sw'+(effEnabled?' on':'')+'"></span></div>';
   const lEl=g('pmTabList');
   if(lEl)lEl.innerHTML=list.length?'<div class="ios-grp-list">'+list.map(d=>{
    const effOff=!effEnabled||cfg.off[d.id]===true,hasSub=subUids.has(d.id),car=String(d.u.car||'').toUpperCase();
    const stTxt=(hasSub?'<span style="color:#34d399">Подписан</span>':'<span style="color:#64748b">Нет подписки</span>')+(car?' · <span data-no-i18n="1">'+esc(car)+'</span>':'');
    return '<div class="pm-row-it'+(effOff?' off':'')+'" data-pm-uid="'+esc(d.id)+'"><div class="rm"><div class="rt" style="display:flex;align-items:center;gap:6px"><span class="dot'+(hasSub&&!effOff?' on':'')+'"></span><span class="u-nm" data-no-i18n="1">'+esc(dispName(d))+'</span></div><div class="rs">'+stTxt+'</div></div><span class="ios-sw'+(effOff?'':' on')+'"></span></div>';
   }).join('')+'</div>':'<div class="empty-box">Водителей пока нет</div>';
  };
  render();
  v.onclick=async e=>{
   if(S.TAB!=='push'||saving)return;
   const gRow=e.target.closest('[data-pm-glob]');
   if(gRow){
    const cur=getPushCfg(),list=devs(),next=isAllOff(cur,list);
    saving=true;
    try{
     await db.ref('labels/__push').set({enabled:next});
     S.LABELS.__push={enabled:next};
     render();
    }catch(err){toast('Ошибка сохранения',true)}
    finally{saving=false}
    return;
   }
   const uRow=e.target.closest('[data-pm-uid]');
   if(uRow){
    const uid=uRow.dataset.pmUid;if(!uid)return;
    const cur=getPushCfg(),list=devs();
    saving=true;
    try{
     if(isAllOff(cur,list)){
      const nextOffMap={};list.forEach(d=>{if(d.id&&d.id!==uid)nextOffMap[d.id]=true;});
      const nextCfg={enabled:true,off:nextOffMap};
      await db.ref('labels/__push').set(nextCfg);S.LABELS.__push=nextCfg;
     }else{
      const nextOff=!(cur.off[uid]===true);
      if(nextOff&&list.length>0&&list.every(d=>d.id===uid?true:cur.off[d.id]===true)){
       await db.ref('labels/__push').set({enabled:false});S.LABELS.__push={enabled:false};
      }else{
       await db.ref('labels/__push/off/'+uid).set(nextOff?true:null);
       if(!S.LABELS.__push||typeof S.LABELS.__push!=='object')S.LABELS.__push={};
       if(!S.LABELS.__push.off||typeof S.LABELS.__push.off!=='object')S.LABELS.__push.off={};
       if(nextOff)S.LABELS.__push.off[uid]=true;else delete S.LABELS.__push.off[uid];
      }
     }
     render();
    }catch(err){toast('Ошибка сохранения',true)}
    finally{saving=false}
   }
  };
  db.ref('pushSubs').once('value').then(snap=>{
   const raw=snap.val()||{},nextSet=new Set();
   Object.values(raw).forEach(devMap=>{if(!devMap||typeof devMap!=='object')return;Object.values(devMap).forEach(sub=>{if(sub&&sub.role==='driver'&&sub.uid)nextSet.add(String(sub.uid));});});
   subUids=nextSet;S._pushSubUids=nextSet;
   if(S.TAB==='push'&&g('pmTabList'))render();
  }).catch(()=>{});
 }

 function openAdmMenu(){
  reqAdmNotify();
  const u=auth.currentUser;
  const curL=window.getLang?window.getLang():'ru';
  const lName=curL==='hy'?'Հայերեն':(curL==='en'?'English':'Русский');
  const ov=document.createElement('div');ov.className='ov';
  const items='<div class="sel-it" data-op="lang"><div class="sel-it-l"><span class="sel-ic" style="background:rgba(16,185,129,.16);border-color:rgba(52,211,153,.4);color:#6ee7b7">🌐</span><div><div class="sel-it-nm">Язык</div><div class="sel-it-sb" data-no-i18n="1">'+lName+'</div></div></div></div>'
   +(!isSubAdm()?'<div class="sel-it" data-op="anl"><div class="sel-it-l"><span class="sel-ic" style="background:rgba(139,92,246,.16);border-color:rgba(167,139,250,.4);color:#ddd6fe">📊</span><div><div class="sel-it-nm">Аналитика</div><div class="sel-it-sb">Графики и итоги за месяц</div></div></div></div>':'')
   +'<div class="sel-it" data-op="pw"><div class="sel-it-l"><span class="sel-ic" style="background:rgba(250,204,21,.14);border-color:rgba(250,204,21,.38);color:#fde047">🔑</span><div><div class="sel-it-nm">Сменить пароль</div><div class="sel-it-sb">'+(u&&u.email?'<span data-no-i18n="1">'+esc(u.email)+'</span>':'Безопасность аккаунта')+'</div></div></div></div>'
   +'<div class="sel-it" data-op="out" style="border-color:rgba(239,68,68,.3)"><div class="sel-it-l"><span class="sel-ic" style="background:rgba(239,68,68,.15);border-color:rgba(239,68,68,.38);color:#f87171">🚪</span><div><div class="sel-it-nm" style="color:#fca5a5">Выйти из админки</div><div class="sel-it-sb">Завершить текущую сессию</div></div></div></div>';
  ov.innerHTML='<div class="dlg sel-dlg"><div class="sel-hd"><b>⚙️ Меню управления</b><button type="button" class="sel-x">✕</button></div><div class="sel-list">'+items+'</div></div>';
  document.body.appendChild(ov);
  const close=()=>{ov.classList.remove('show');setTimeout(()=>ov.remove(),180)};
  ov.querySelector('.sel-x').onclick=close;
  ov.onclick=async e=>{
   if(e.target===ov){close();return}
   const it=e.target.closest('.sel-it');if(!it)return;
   const op=it.dataset.op;
   close();
   if(op==='push-mgr'){openPushMgrModal()}
   else if(op==='anl'){if(typeof Adm.openAnalyticsModal==='function')Adm.openAnalyticsModal()}
   else if(op==='lang'){openAdmLangModal()}
   else if(op==='pw'){openChangePw()}
   else if(op==='out'){
    if(await ask('Выйти из панели администратора?',{title:'Выход',okText:'Выйти',danger:true})){
     if(window.EuroPush){try{await Promise.race([EuroPush.disable(false),new Promise(r=>setTimeout(r,600))])}catch(err){}}
     if(isSubAdm())await Promise.race([logSubAct('sys','logout','Выход из админ-панели',devInfo(navigator.userAgent)),new Promise(r=>setTimeout(r,600))]);
     auth.signOut();
    }
   }
  };
  requestAnimationFrame(()=>ov.classList.add('show'));
 }
 if(g('admMenuBtn'))g('admMenuBtn').onclick=openAdmMenu;
 if(g('admChatBtn'))g('admChatBtn').onclick=openAdmChat;

 Object.assign(Adm, {
  admNotify, getDmNotifStorageKey, dmUnread, markAdmDmSeen, updAdmDmTabBadges, onDmSnap, onDmChannelSnap,
  updAdmChatBdg, markAdmChatSeen, applyCloudSeen, renderAdmChat, openAdmChat, openAdmDm, handlePushNav, flushPendingPushNav,
  renderSubLog, drawSubLog, openSubLogModal, openPushMgrModal, drawPushMgr, openAdmMenu
 });
})(window.Adm);

;(function(){
  const ERR_LOG = [];
  const escD = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const pushErr = (t, m) => {
    ERR_LOG.unshift({ t: new Date().toLocaleTimeString('ru-RU'), type: t, msg: String(m || '').slice(0, 220) });
    if (ERR_LOG.length > 20) ERR_LOG.pop();
  };
  window._admPushErr = pushErr;
  window.addEventListener('error', e => pushErr('JS', (e.message || 'Resource error') + (e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : '')));
  window.addEventListener('unhandledrejection', e => pushErr('Promise', e.reason && (e.reason.message || e.reason)));

  let _admFbConn = null;
  const trDiag = s => (window.i18nTranslateText ? window.i18nTranslateText(s) : s);
  const pulseLive = () => {
    const pill = document.getElementById('livePill');
    const el = document.getElementById('liveTxt');
    const dot = pill ? pill.querySelector('i') : null;
    if (!pill || !el) return;
    if (!navigator.onLine) {
      el.textContent = trDiag('Офлайн');
      pill.style.background = 'rgba(239,68,68,.15)';
      pill.style.borderColor = 'rgba(248,113,113,.4)';
      pill.style.color = '#fca5a5';
      if (dot) { dot.style.background = '#ef4444'; dot.style.boxShadow = '0 0 6px #ef4444'; }
    } else if (_admFbConn === false) {
      el.textContent = trDiag('Подключение...');
      pill.style.background = 'rgba(245,158,11,.15)';
      pill.style.borderColor = 'rgba(251,191,36,.4)';
      pill.style.color = '#fde047';
      if (dot) { dot.style.background = '#facc15'; dot.style.boxShadow = '0 0 6px #facc15'; }
    } else {
      el.textContent = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      pill.style.background = 'rgba(16,185,129,.14)';
      pill.style.borderColor = 'rgba(52,211,153,.32)';
      pill.style.color = '#6ee7b7';
      if (dot) { dot.style.background = '#10b981'; dot.style.boxShadow = '0 0 6px #10b981'; }
    }
  };
  if (window.Adm) window.Adm.setLiveConn = ok => { _admFbConn = ok; pulseLive(); };
  window.addEventListener('online', pulseLive);
  window.addEventListener('offline', pulseLive);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pulseLive(); });
  setInterval(() => { if (!document.hidden) pulseLive(); }, 15000);
  setTimeout(pulseLive, 1500);

  const maskKey = k => (!k || typeof k !== 'string') ? 'не найден' : (k.slice(0, 6) + '...' + k.slice(-4));

  function fetchT(url, opts, ms) {
    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const tm = ac ? setTimeout(() => { try { ac.abort(); } catch (e) {} }, ms || 5000) : null;
    const o = ac ? Object.assign({}, opts || {}, { signal: ac.signal }) : opts;
    return fetch(url, o).finally(() => { if (tm) clearTimeout(tm); });
  }

  async function probe(name, keyInfo, fn) {
    const t0 = performance.now();
    try {
      const res = await fn();
      const ms = Math.round(performance.now() - t0);
      return { name, keyInfo, ok: res.ok, detail: res.detail + ' (' + ms + ' мс)' };
    } catch (e) {
      const ms = Math.round(performance.now() - t0);
      const msg = (e && e.name === 'AbortError') ? 'Таймаут (5с)' : ('Ошибка: ' + ((e && e.message) || e));
      return { name, keyInfo, ok: false, detail: msg + ' (' + ms + ' мс)' };
    }
  }

  let _dgRunTok = 0;

  async function drawDiag() {
    const view = document.getElementById('view');
    if (!view) return;
    const myTok = ++_dgRunTok;
    const icRef = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>';
    const icDel = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
    view.innerHTML = '<div class="tot-hero dg-hero">'
      + '<div class="tot-hero-l"><div class="tot-hero-lbl">Диагностика и API</div>'
      + '<div class="tot-hero-val" id="dgSummary" style="font-size:19px">Проверка...</div>'
      + '<div class="tot-hero-sub">Ошибок JS: <b id="dgErrKpi" style="color:' + (ERR_LOG.length ? '#f87171' : '#6ee7b7') + '" data-no-i18n="1">' + ERR_LOG.length + '</b></div></div>'
      + '<div class="ocr-hd-acts"><button type="button" id="dgRe" class="tot-xl-btn">' + icRef + '<span>Проверить</span></button><button type="button" id="dgClrCache" class="tot-xl-btn red" aria-label="Сбросить кэш" title="Сбросить кэш">' + icDel + '<span>Кэш</span></button></div>'
      + '</div><div id="dgBody"></div>';
    const clrBtn = document.getElementById('dgClrCache');
    if (clrBtn) clrBtn.onclick = async () => {
      if ('caches' in window) { const ks = await caches.keys(); await Promise.all(ks.map(k => caches.delete(k))); }
      if ('serviceWorker' in navigator) { const regs = await navigator.serviceWorker.getRegistrations(); await Promise.all(regs.map(r => r.unregister())); }
      location.reload();
    };
    const run = async () => {
      const box = document.getElementById('dgBody');
      if (!box) return;
      const runTok = ++_dgRunTok;
      const sumEl = document.getElementById('dgSummary');
      if (sumEl) sumEl.textContent = 'Проверка сервисов...';
      box.innerHTML = '<div class="empty-box">Проверка сервисов...</div>';
      const admAuth = window.Adm && window.Adm.auth;
      const admDb = window.Adm && window.Adm.db;
      const fbOpts = (admAuth && admAuth.app && admAuth.app.options)
        || (admDb && admDb.app && admDb.app.options)
        || ((window.firebase && firebase.apps && firebase.apps.length && typeof firebase.app === 'function' && firebase.app().options) || {});
      const fbKey = fbOpts.apiKey || '', fbDb = fbOpts.databaseURL || '';
      const curU = (admAuth && admAuth.currentUser) || null;
      const idTok = (curU && typeof curU.getIdToken === 'function') ? await curU.getIdToken().catch(() => '') : '';
      const authHdr = idTok ? { Authorization: 'Bearer ' + idTok } : {};
      const proxyUrl = (window.EuroPush && EuroPush.getWorkerUrl && EuroPush.getWorkerUrl())
        || (typeof window.EB_API_PROXY === 'function' ? window.EB_API_PROXY() : '')
        || 'https://eurobaza.vazgenstepanyan2002.workers.dev';
      const p4 = ['https:', '', 'router.project-osrm.org', 'route', 'v1', 'driving', '44.4425,40.0686;44.4500,40.0750?overview=false'].join('/');
      const p5 = ['https:', '', 'routing.openstreetmap.de', 'routed-car', 'route', 'v1', 'driving', '44.4425,40.0686;44.4500,40.0750?overview=false'].join('/');
      let srvVer = '—';
      const checks = await Promise.all([
        probe('Firebase Auth', maskKey(fbKey), async () => { const ok = Boolean(fbKey && fbKey.startsWith('AIza') && curU); return { ok, detail: ok ? 'Сессия ОК' : 'Нет сессии' }; }),
        probe('Realtime DB', 'europe-west1', async () => { const r = await fetchT(fbDb + '/config/forceUpdate.json' + (idTok ? '?auth=' + idTok : ''), null, 5000); return { ok: r.ok, detail: r.ok ? 'HTTP 200' : 'HTTP ' + r.status }; }),
        probe('Яндекс Геокодер', 'Cloudflare Worker', async () => { const r = await fetchT(proxyUrl + '/yandex/geocode?q=44.4425,40.0686', { headers: authHdr }, 5000); return { ok: r.ok, detail: r.ok ? 'HTTP 200' : 'HTTP ' + r.status }; }),
        probe('Яндекс Подсказки', 'Cloudflare Worker', async () => { const r = await fetchT(proxyUrl + '/yandex/suggest?q=Masis', { headers: authHdr }, 5000); return { ok: r.ok, detail: r.ok ? 'HTTP 200' : 'HTTP ' + r.status }; }),
        probe('OSRM Основной', 'project-osrm', async () => { const r = await fetchT(p4, null, 5000); const d = await r.json().catch(() => ({})); return { ok: r.ok && d.code === 'Ok', detail: (r.ok && d.code === 'Ok') ? 'Маршрут ОК' : 'HTTP ' + r.status }; }),
        probe('OSRM Резервный', 'osm.de', async () => { const r = await fetchT(p5, null, 5000); const d = await r.json().catch(() => ({})); return { ok: r.ok && d.code === 'Ok', detail: (r.ok && d.code === 'Ok') ? 'Маршрут ОК' : 'HTTP ' + r.status }; }),
        probe('OpenRouteService', 'Cloudflare Worker', async () => {
          const r = await fetchT(proxyUrl + '/ors/route', {
            method: 'POST',
            headers: Object.assign({ 'Content-Type': 'application/json' }, authHdr),
            body: JSON.stringify({ coordinates: [[44.4425, 40.0686], [44.4500, 40.0750]], includeClosures: false, steps: false })
          }, 5000);
          const d = await r.json().catch(() => null);
          if (r.ok && d && d.ok) return { ok: true, detail: 'Маршрут ОК' };
          return { ok: false, detail: (d && d.error) ? String(d.error).slice(0, 32) : ('HTTP ' + r.status) };
        }),
        probe('Gemini OCR', 'Cloudflare Worker', async () => {
          const r = await fetchT(proxyUrl + '/ocr-health', { headers: authHdr }, 5000);
          const d = r.ok ? await r.json().catch(() => null) : null;
          if (!r.ok || !d) return { ok: false, detail: 'HTTP ' + r.status };
          return { ok: Boolean(d.ok), detail: d.okCnt === d.total ? (d.okCnt + '/' + d.total + ' OK') : (d.okCnt + '/' + d.total + ' (HTTP ' + (d.bad || 'ERR') + ')') };
        }),
        probe('Домен', location.host || 'local', async () => {
          const r = await fetchT('version.json?t=' + Date.now(), { cache: 'no-store' }, 5000);
          const d = r.ok ? await r.json().catch(() => null) : null;
          if (d && d.v) srvVer = d.v;
          const proto = location.protocol === 'https:' ? 'HTTPS' : location.protocol.replace(':', '').toUpperCase();
          return { ok: r.ok, detail: r.ok ? proto + ' · OK' : 'HTTP ' + r.status };
        }),
        (() => {
          let hostInfo = 'не настроен';
          if (proxyUrl) { try { hostInfo = new URL(proxyUrl).host; } catch (_) { hostInfo = proxyUrl; } }
          return probe('Push-сервер', hostInfo, async () => {
            if (!proxyUrl) return { ok: false, detail: 'Не настроен' };
            const r = await fetchT(proxyUrl + '/health', { cache: 'no-store' }, 5000);
            const d = r.ok ? await r.json().catch(() => null) : null;
            const ok = Boolean(r.ok && d && d.ok && d.hasVapid && d.hasFirebase && d.hasGemini && d.hasYandex);
            if (ok) return { ok: true, detail: 'OK · VAPID + API' };
            if (r.ok && d && d.ok) return { ok: false, detail: 'Нет секретов Worker' };
            return { ok: false, detail: 'HTTP ' + r.status };
          });
        })()
      ]);
      if (runTok !== _dgRunTok || !document.getElementById('dgBody')) return;
      let swInfo = 'Нет', cacheList = 'пусто';
      try { if (navigator && navigator.serviceWorker && typeof navigator.serviceWorker.getRegistration === 'function') { const reg = await navigator.serviceWorker.getRegistration(); swInfo = reg && reg.active ? reg.active.state : 'не активен'; } } catch (_) {}
      try { if ('caches' in window && caches && typeof caches.keys === 'function') { const ks = await caches.keys(); if (ks.length) cacheList = ks.join(', '); } } catch (_) {}
      if (runTok !== _dgRunTok) return;
      const curBox = document.getElementById('dgBody');
      if (!curBox) return;
      const okAll = checks.filter(c => c.ok).length;
      const sEl = document.getElementById('dgSummary');
      if (sEl) sEl.innerHTML = '<span style="color:' + (okAll === checks.length ? '#34d399' : '#fbbf24') + '" data-no-i18n="1">' + okAll + ' / ' + checks.length + '</span> <span>онлайн</span>';
      const eKpi = document.getElementById('dgErrKpi');
      if (eKpi) { eKpi.textContent = String(ERR_LOG.length); eKpi.style.color = ERR_LOG.length ? '#f87171' : '#6ee7b7'; }
      const grid = '<div class="sec">Сервисы и API</div><div class="ios-grp-list">' + checks.map(c => {
        const stCol = c.ok ? '#6ee7b7' : '#fca5a5';
        return '<div class="dg-row' + (c.ok ? '' : ' bad') + '"><div class="dg-row-l"><span class="ver-dot ' + (c.ok ? 'on' : 'err') + '"></span><span class="dg-row-nm">' + escD(c.name) + '</span></div><span class="dg-row-st" title="' + escD(c.detail) + '" style="color:' + stCol + '">' + escD(c.detail) + '</span></div>';
      }).join('') + '</div>';
      const errRow = ERR_LOG.length
        ? '<div class="dg-sys-row"><span style="color:#fca5a5">Ошибки (' + ERR_LOG.length + ')</span><span data-no-i18n="1" style="color:#fecaca;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + escD(ERR_LOG[0] && ERR_LOG[0].msg) + '</span></div>'
        : '<div class="dg-sys-row"><span>Журнал ошибок JS</span><span style="color:#6ee7b7;font-weight:700">0 ошибок</span></div>';
      const isMainAdm = !(window.Adm && typeof window.Adm.isSubAdm === 'function' && window.Adm.isSubAdm());
      const icBell = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>';
      const pushBtnHtml = isMainAdm
        ? '<button type="button" id="dgPushCfg" class="dg-push-row"><span class="dg-push-l">' + icBell + '<span>Настроить Push-сервер</span></span><span class="map-chv">›</span></button>'
        : '';
      const mobErrHtml = isMainAdm
        ? '<div class="sec" style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:14px;flex-wrap:wrap"><span>Ошибки с телефонов</span><span style="display:flex;gap:6px;align-items:center"><button type="button" id="dgMobErrOld" class="ab-btn" style="padding:3px 9px;font-size:11px;min-height:0" hidden>Старше 7 дн.</button><button type="button" id="dgMobErrClr" class="ab-btn" style="padding:3px 10px;font-size:11px;min-height:0" hidden>Очистить все</button></span></div><div id="dgMobErrBox" class="ios-grp-list dg-mob-box"><div class="dg-sys-r"><span class="mut">Загрузка...</span></div></div>'
        : '';
      curBox.innerHTML = grid + '<div class="sec">Система и кэш</div><div class="ios-grp-list"><div class="dg-sys-row"><span>Версия на сервере</span><code data-no-i18n="1" style="color:#fde047;font-weight:700">' + escD(srvVer) + '</code></div><div class="dg-sys-row"><span>Service Worker</span><span style="color:#e2e8f0;font-weight:600">' + escD(swInfo) + '</span></div><div class="dg-sys-row"><span style="flex-shrink:0">Cache</span><code' + (cacheList === 'пусто' ? '' : ' data-no-i18n="1"') + ' style="color:#7dd3fc;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right">' + escD(cacheList) + '</code></div>' + errRow + pushBtnHtml + '</div>' + mobErrHtml;
      if (isMainAdm) {
        const mobBox = document.getElementById('dgMobErrBox');
        const oldBtn = document.getElementById('dgMobErrOld');
        const clrBtn = document.getElementById('dgMobErrClr');
        const rtdb = admDb || (typeof firebase !== 'undefined' && firebase.database ? firebase.database() : null);
        const shortOs = ua => /iPhone|iPad|iPod/i.test(ua || '') ? 'iOS' : (/Android/i.test(ua || '') ? 'Android' : 'Web');
        const fmtTime = ts => {
          if (!ts) return '—';
          try {
            const d = new Date(ts);
            return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
          } catch (e) { return '—'; }
        };
        let rawMobErrs = null;
        let lastMobGroups = [];
        let lastOldPaths = [];
        const deleteMobPaths = async paths => {
          if (!rtdb || !Array.isArray(paths) || !paths.length) return false;
          const updates = {};
          paths.forEach(p => { updates[p] = null; });
          await rtdb.ref().update(updates);
          if (rawMobErrs && typeof rawMobErrs === 'object') {
            paths.forEach(p => {
              const parts = String(p).split('/');
              if (parts.length === 3 && parts[0] === 'clientErrors' && rawMobErrs[parts[1]]) {
                delete rawMobErrs[parts[1]][parts[2]];
                if (!Object.keys(rawMobErrs[parts[1]]).length) delete rawMobErrs[parts[1]];
              }
            });
          }
          return true;
        };
        const renderMobErrs = val => {
          rawMobErrs = val && typeof val === 'object' ? val : null;
          if (!mobBox) return;
          const agg = groupClientErrors(rawMobErrs, Date.now());
          lastMobGroups = agg.groups;
          lastOldPaths = agg.oldPaths;
          if (clrBtn) clrBtn.hidden = !agg.total;
          if (oldBtn) {
            oldBtn.hidden = !agg.oldCount;
            if (agg.oldCount) oldBtn.textContent = 'Старше 7 дн. (' + agg.oldCount + ')';
          }
          if (!agg.groups.length) {
            mobBox.innerHTML = '<div class="dg-sys-r"><span>Ошибок с телефонов</span><span style="color:#6ee7b7;font-weight:700">0 ошибок</span></div>';
            return;
          }
          const spikeHtml = agg.spike
            ? '<div class="dg-sys-r" style="background:rgba(239,68,68,.12);border:1px solid rgba(239,68,68,.35);border-radius:8px;padding:6px 9px;margin-bottom:6px"><span style="color:#fca5a5;font-weight:700">Всплеск ошибок</span><span data-no-i18n="1" style="color:#fecaca;font-size:11px;font-weight:700">' + agg.recent1h + ' / 1h</span></div>'
            : '';
          const summaryHtml = '<div class="dg-sys-r" style="font-size:11px;color:#94a3b8;padding-bottom:6px;border-bottom:1px solid rgba(255,255,255,.08)"><span>Групп ошибок</span><span data-no-i18n="1" style="color:#e2e8f0;font-weight:700">' + agg.groups.length + ' (' + agg.total + ')</span></div>';
          mobBox.innerHTML = spikeHtml + summaryHtml + agg.groups.slice(0, 25).map((g, gi) => {
            const verTag = g.vers.length ? g.vers.slice(0, 3).map(v => 'v' + v).join(', ') + (g.vers.length > 3 ? '…' : '') : '';
            const meta = [fmtTime(g.lastT), shortOs(g.lastUa), verTag, g.lastNet === 'offline' ? 'offline' : ''].filter(Boolean).join(' · ');
            const whoInfo = g.userCount > 1 ? (g.lastWho + ' +' + (g.userCount - 1)) : g.lastWho;
            const badge = g.count > 1
              ? '<span data-no-i18n="1" style="background:rgba(239,68,68,.2);color:#fca5a5;border:1px solid rgba(239,68,68,.35);border-radius:999px;padding:0 6px;font-size:10px;font-weight:700">×' + g.count + '</span>'
              : '';
            return '<div class="dg-sys-r" style="flex-direction:column;align-items:stretch;gap:3px;padding:8px 0;border-bottom:1px solid rgba(255,255,255,.06)">'
              + '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:11px">'
              + '<span style="display:flex;align-items:center;gap:6px;min-width:0"><b data-no-i18n="1" style="color:#fde68a;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + escD(whoInfo) + '</b>' + badge + '</span>'
              + '<button type="button" class="ab-btn dg-mob-grp-del" data-gi="' + gi + '" style="padding:2px 7px;font-size:10px;min-height:0;flex-shrink:0">Удалить</button>'
              + '</div>'
              + '<div data-no-i18n="1" style="font-size:10.5px;color:#8b9bb4">' + escD(meta) + '</div>'
              + '<div data-no-i18n="1" style="font-size:11.5px;color:#fecaca;word-break:break-word">' + escD('[' + (g.type || 'JS') + '] ' + g.msg + (g.src ? ' (' + g.src + ')' : '')) + '</div>'
              + '</div>';
          }).join('');
          mobBox.querySelectorAll('.dg-mob-grp-del').forEach(btn => {
            btn.onclick = async () => {
              const g = lastMobGroups[Number(btn.getAttribute('data-gi'))];
              if (!g || !g.paths.length) return;
              const ok = window.Adm && typeof window.Adm.ask === 'function'
                ? await window.Adm.ask('Удалить эту группу ошибок (' + g.count + ')?', { title: 'Очистка', okText: 'Удалить', danger: true })
                : false;
              if (!ok) return;
              try {
                await deleteMobPaths(g.paths);
                renderMobErrs(rawMobErrs);
                if (window.Adm.toast) window.Adm.toast('Группа ошибок удалена');
              } catch (err) {
                if (window.Adm.toast) window.Adm.toast('Ошибка очистки', true);
              }
            };
          });
        };
        if (!rtdb) {
          if (mobBox) mobBox.innerHTML = '<div class="dg-sys-r"><span style="color:#fca5a5">Нет доступа к clientErrors</span></div>';
        } else {
          if (oldBtn) oldBtn.onclick = async () => {
            if (!lastOldPaths.length) return;
            const ok = window.Adm && typeof window.Adm.ask === 'function'
              ? await window.Adm.ask('Удалить старые ошибки старше 7 дней (' + lastOldPaths.length + ')?', { title: 'Очистка', okText: 'Удалить', danger: true })
              : false;
            if (!ok) return;
            try {
              await deleteMobPaths(lastOldPaths);
              renderMobErrs(rawMobErrs);
              if (window.Adm.toast) window.Adm.toast('Старые ошибки удалены');
            } catch (err) {
              if (window.Adm.toast) window.Adm.toast('Ошибка очистки', true);
            }
          };
          if (clrBtn) clrBtn.onclick = async () => {
            const ok = window.Adm && typeof window.Adm.ask === 'function'
              ? await window.Adm.ask('Очистить журнал ошибок с телефонов?', { title: 'Очистка', okText: 'Очистить', danger: true })
              : false;
            if (!ok) return;
            try {
              await rtdb.ref('clientErrors').remove();
              renderMobErrs(null);
              if (window.Adm.toast) window.Adm.toast('Журнал ошибок очищен');
            } catch (err) {
              if (window.Adm.toast) window.Adm.toast('Ошибка очистки', true);
            }
          };
          let mobDone = false;
          const mobTm = setTimeout(() => {
            if (!mobDone && mobBox && runTok === _dgRunTok) {
              mobBox.innerHTML = '<div class="dg-sys-r"><span style="color:#fbbf24">Таймаут clientErrors</span></div>';
            }
          }, 6000);
          rtdb.ref('clientErrors').once('value')
            .then(s => { mobDone = true; clearTimeout(mobTm); if (runTok === _dgRunTok) renderMobErrs(s.val()); })
            .catch(err => {
              mobDone = true; clearTimeout(mobTm);
              if (mobBox && runTok === _dgRunTok) {
                const em = (err && (err.code || err.message)) || 'error';
                mobBox.innerHTML = '<div class="dg-sys-r"><span style="color:#fca5a5">Нет доступа к clientErrors</span><span data-no-i18n="1" style="font-size:10.5px;color:#fecaca">' + escD(em) + '</span></div>';
              }
            });
        }
      }
      const pCfg = document.getElementById('dgPushCfg');
      if (pCfg) pCfg.onclick = async () => {
        if (!window.Adm || typeof window.Adm.askInput !== 'function' || !window.EuroPush) return;
        const cur = EuroPush.getWorkerUrl();
        const val = await window.Adm.askInput('Push-сервер (Cloudflare Worker)', 'Укажите HTTPS-адрес вашего Cloudflare Worker (или оставьте пустым для отключения)', cur, 'https://eurobaza-push....workers.dev', 256);
        if (val === null) return;
        try {
          const saved = await EuroPush.setWorkerUrl(val);
          if (window.Adm.toast) window.Adm.toast(saved ? 'Адрес Push-сервера сохранён' : 'Push-сервер отключён');
          run();
        } catch (err) {
          if (window.Adm.toast) window.Adm.toast((err && err.message) || 'Ошибка сохранения', true);
        }
      };
    };
    const reBtn = document.getElementById('dgRe');
    if (reBtn) reBtn.onclick = run;
    if (myTok === _dgRunTok) return run();
  }

  function groupClientErrors(val, nowTs) {
    const now = Number.isFinite(nowTs) ? nowTs : Date.now();
    const OLD_MS = 7 * 86400000;
    const HOUR_MS = 3600000;
    const map = new Map();
    const oldPaths = [];
    let total = 0;
    let recent1h = 0;
    if (val && typeof val === 'object') {
      Object.keys(val).forEach(uid => {
        const bucket = val[uid];
        if (!bucket || typeof bucket !== 'object') return;
        Object.keys(bucket).forEach(id => {
          const it = bucket[id];
          if (!it || typeof it !== 'object' || !it.msg) return;
          const t = Number(it.t) || 0;
          const path = 'clientErrors/' + uid + '/' + id;
          total += 1;
          if (t > 0 && now - t <= HOUR_MS) recent1h += 1;
          if (t > 0 && now - t > OLD_MS) oldPaths.push(path);
          const type = String(it.type || 'JS').trim() || 'JS';
          const msg = String(it.msg).trim();
          const src = String(it.src || '').trim();
          const key = type + '\0' + msg + '\0' + src;
          const who = [it.name || uid, it.car ? ('#' + it.car) : ''].filter(Boolean).join(' ');
          const verShort = it.ver ? String(it.ver).slice(-6) : '';
          let g = map.get(key);
          if (!g) {
            g = {
              key,
              type,
              msg,
              src,
              count: 0,
              lastT: 0,
              firstT: t || 0,
              lastWho: who,
              lastUa: it.ua || '',
              lastNet: it.net || '',
              vers: [],
              _verSet: new Set(),
              _userSet: new Set(),
              paths: []
            };
            map.set(key, g);
          }
          g.count += 1;
          g.paths.push(path);
          if (who) g._userSet.add(who);
          if (verShort && !g._verSet.has(verShort)) {
            g._verSet.add(verShort);
            g.vers.push(verShort);
          }
          if (t > 0 && (!g.firstT || t < g.firstT)) g.firstT = t;
          if (t >= g.lastT) {
            g.lastT = t;
            g.lastWho = who;
            g.lastUa = it.ua || '';
            g.lastNet = it.net || '';
          }
        });
      });
    }
    const groups = Array.from(map.values()).map(g => {
      const userCount = g._userSet.size;
      delete g._verSet;
      delete g._userSet;
      g.userCount = userCount;
      return g;
    }).sort((a, b) => (b.lastT - a.lastT) || (b.count - a.count));
    return {
      total,
      recent1h,
      spike: recent1h >= 5,
      oldCount: oldPaths.length,
      oldPaths,
      groups
    };
  }

  function openDiag() {
    if (window.Adm && window.Adm.S) {
      window.Adm.S.TAB = 'diag';
      if (typeof window.Adm.draw === 'function') { window.Adm.draw(); return; }
    }
    drawDiag();
  }

  if (window.Adm) {
    window.Adm.drawDiag = drawDiag;
    window.Adm.groupClientErrors = groupClientErrors;
  }
  window._openAdmDiag = openDiag;
  document.addEventListener('click', e => {
    if (e.target && e.target.closest('#diagBtn')) openDiag();
  });
})();
