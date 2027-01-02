// EuroBaza Admin · Bonuses: расчёты по экипажам, редактор накладных OCR, пересчёт и сводка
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
const CAR_CATALOG=EB_CAT.CAR_CATALOG||[];
function parseCar(code){
 const raw=(S.CARS&&S.CARS[code])||{},qmap=raw.qty||{},hist=raw.hist||{};let sum=0,qty=0;const rows=[];
 CAR_CATALOG.forEach(c=>{const items=[];let cs=0;c.subs.forEach(x=>{const k1=c.pk+"_"+x.sk,k2=k1+"_2",q1=+qmap[k1]||0,q2=x.one?0:(+qmap[k2]||0),parts=[];if(q1>0)parts.push({l:x.one?"":"Город",n:q1,p:x.p1,v:q1*x.p1});if(q2>0)parts.push({l:"Район",n:q2,p:x.p2,v:q2*x.p2});if(parts.length){items.push({name:x.name,parts});parts.forEach(z=>{cs+=z.v;qty+=z.n})}});if(items.length){rows.push({name:c.name,sum:cs,items});sum+=cs}});
 const crew=devs().filter(d=>String(d.u.car||"").toUpperCase()===code).map(d=>dispName(d));
 return{code,sum,qty,rows,hist,crew,t:+raw.t||0};
}
const isArchivedCar=code=>(S.ARCHIVED_CREWS||[]).some(x=>x.code===code);
const allCars=incArch=>{
 const base=getCarsList();
 if(!incArch)return base.map(parseCar);
 const extra=(S.ARCHIVED_CREWS||[]).map(x=>x.code).filter(cd=>!base.includes(cd));
 return [...base,...extra].map(parseCar);
};
const admMK=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");
function carPrevMonth(code,hasBon){
 if(!hasBon){const c=parseCar(code);if(c.qty<=0&&c.sum<=0)return"";}
 const dObj=(S.CARS&&S.CARS[code]&&S.CARS[code].docs)||{},curMK=admMK(new Date());
 let prevMK="";
 Object.keys(dObj).forEach(k=>{
  const rec=dObj[k],t=rec&&+rec.t||0;if(!t)return;
  const mk=admMK(new Date(t));
  if(mk<curMK&&(!prevMK||mk<prevMK))prevMK=mk;
 });
 return prevMK;
}
function admPickMonth(defaultMK){
 return new Promise(res=>{
  const old=g("admPickMdl");if(old)old.remove();
  const now=new Date(),names=MN||["январь","февраль","март","апрель","май","июнь","июль","август","сентябрь","октябрь","ноябрь","декабрь"];
  let defY=now.getFullYear(),defM=now.getMonth();
  if(typeof defaultMK==="string"&&/^\d{4}-\d{2}$/.test(defaultMK)){
   const p=defaultMK.split("-");defY=+p[0];defM=+p[1]-1;
  }
  const cap=s=>s?s.charAt(0).toUpperCase()+s.slice(1):"";
  const opts=names.map((n,i)=>'<option value="'+(i+1)+'"'+(i===defM?" selected":"")+">"+esc(cap(n))+"</option>").join("");
  const ov=document.createElement("div");ov.id="admPickMdl";ov.className="ov show";ov.style.zIndex="580";
  ov.innerHTML='<div class="dlg" style="max-width:340px">'
   +'<div class="dlg-ic" style="background:rgba(245,158,11,.15);border-color:rgba(251,191,36,.4);color:#fde047">📅</div>'
   +'<div class="dlg-t">Выберите месяц и год</div>'
   +'<div class="dlg-m">Укажите месяц, за который нужно сохранить текущие бонусы экипажа.</div>'
   +'<div style="display:flex;gap:8px;margin:4px 0 14px">'
   +'<select id="admPkM" class="dlg-inp" style="margin:0;flex:1;min-width:0">'+opts+'</select>'
   +'<input id="admPkY" class="dlg-inp" type="number" step="1" inputmode="numeric" min="2000" max="2100" value="'+defY+'" style="margin:0;width:96px;text-align:center">'
   +'</div>'
   +'<div class="dlg-act">'
   +'<button type="button" id="admPkNo" class="dlg-no">Отмена</button>'
   +'<button type="button" id="admPkOk" class="dlg-ok">Сохранить</button>'
   +'</div></div>';
  document.body.appendChild(ov);
  const done=v=>{ov.remove();res(v)};
  g("admPkNo").onclick=()=>done(null);
  ov.onclick=e=>{if(e.target===ov)done(null)};
  g("admPkOk").onclick=()=>{
   const mo=+g("admPkM").value,y=+g("admPkY").value;
   if(!Number.isInteger(mo)||mo<1||mo>12){toast("Укажите корректный месяц",true);return}
   if(!Number.isInteger(y)||!(y>=2000&&y<=2100)){toast("Укажите целый год от 2000 до 2100",true);return}
   done(y+"-"+String(mo).padStart(2,"0"));
  };
 });
}
function aggCarMonths(list){
 const map={};list.forEach(c=>Object.keys(c.hist).forEach(k=>{const h=c.hist[k];if(!h)return;const m=h.m||"",x=map[m]||(map[m]={m,sum:0,qty:0,byCar:{}});const sv=+h.sum||0,qv=+h.qty||0;x.sum+=sv;x.qty+=qv;const bc=x.byCar[c.code]||(x.byCar[c.code]={code:c.code,name:"Экипаж "+c.code,crew:c.crew,sum:0,qty:0});bc.sum+=sv;bc.qty+=qv}));
 return Object.keys(map).map(k=>{const x=map[k];x.cars=Object.keys(x.byCar).map(id=>x.byCar[id]).sort((a,b)=>b.sum-a.sum);return x}).sort((a,b)=>a.m<b.m?1:a.m>b.m?-1:0);
}

const _ocrU=window.OCR_UTILS||{};
const admNormText=_ocrU.normText||(s=>String(s||'').toLowerCase().replace(/և|եւ/g,'եվ').replace(/ё/g,'е').replace(/[–—−]/g,'-').replace(/\s+/g,' ').trim());
const admNormModel=_ocrU.normModel||(s=>admNormText(s).replace(/[\"'«»().,]/g,' ').replace(/\s+/g,' ').trim());
const admFbKey=_ocrU.fbKey||(k=>admNormModel(k).replace(/[.#$\[\]\/]+/g,'_').slice(0,120));
const admStripColors=_ocrU.stripColors||(s=>admNormModel(s));
const admOcrFold=_ocrU.ocrFold||(s=>admNormModel(s));
const r3=v=>{const n=Math.round((+v||0)*1000)/1000;return Math.abs(n)<1e-6?0:n};
function admDocZone(doc){
 if(doc&&(doc.z===1||doc.z===2))return doc.z;
 if(doc&&doc.p&&typeof doc.p==='object'&&Object.keys(doc.p).some(k=>k.endsWith('_2')))return 2;
 return 1;
}
function admNormDocItems(v){
 const arr=Array.isArray(v)?v:(v&&typeof v==='object'?Object.values(v):[]);
 return arr.filter(x=>x&&typeof x==='object'&&x.c&&(+x.q||0)>0).map(x=>({n:String(x.n||'').trim().slice(0,120),c:String(x.c),q:Math.max(1,Math.round(+x.q||1))}));
}
function admFindCatSub(baseCode){
 const idx=String(baseCode||'').indexOf('_');if(idx<0)return null;
 const pk=baseCode.slice(0,idx),sk=baseCode.slice(idx+1);
 const c=CAR_CATALOG.find(x=>x.pk===pk),s=c&&c.subs.find(x=>x.sk===sk);
 return (c&&s)?{c,s}:null;
}
function admDocItemKey(baseCode,z){
 const f=admFindCatSub(baseCode);
 if(!f)return String(baseCode||'');
 return (!f.s.one&&z===2)?(baseCode+'_2'):baseCode;
}
function admCalcDoc(items,z){
 const p={},clean=[];let sum=0,qty=0;
 (items||[]).forEach(it=>{
  const f=admFindCatSub(it.c),q=Math.max(0,Math.round(+it.q||0));
  if(!f||q<1)return;
  const k=(!f.s.one&&z===2)?(it.c+'_2'):it.c;
  const pr=f.s.one?(+f.s.p1||0):(z===2?(+f.s.p2||0):(+f.s.p1||0));
  p[k]=(p[k]||0)+q;
  sum+=pr*q;qty+=q;
  clean.push({n:String(it.n||'').trim().slice(0,120),c:it.c,q});
 });
 return{p,sum,qty,items:clean};
}
function admLookupRuleCode(itemName,mapObj){
 const fk=admFbKey(itemName);
 if(!fk||!mapObj||typeof mapObj!=='object')return'';
 if(mapObj[fk]&&admFindCatSub(mapObj[fk]))return mapObj[fk];
 const sc=admStripColors(itemName),fc=sc?admOcrFold(sc):'';
 let foldHit='';
 for(const k in mapObj){
  const cd=mapObj[k];if(!cd||!admFindCatSub(cd))continue;
  if(admFbKey(k.replace(/_/g,' '))===fk)return cd;
  if(sc.length>=4){
   const ksc=admStripColors(k.replace(/_/g,' '));
   if(ksc.length>=4){
    if(ksc===sc)return cd;
    if(!foldHit&&admOcrFold(ksc)===fc)foldHit=cd;
   }
  }
 }
 return foldHit;
}
function admDocKeyInfo(k){
 const is2=String(k||'').endsWith('_2'),base=is2?String(k).slice(0,-2):String(k||'');
 const f=admFindCatSub(base);
 if(!f)return{label:k,price:0};
 const zn=f.s.one?'':(is2?' (Район)':' (Город)');
 return{label:nm(f.c.name)+' · '+nm(f.s.name)+zn,price:is2?(+f.s.p2||0):(+f.s.p1||0)};
}
function admPickCategory(curCode,subtitle,noI18n){
 return new Promise(resolve=>{
  const CAT_ICO=CAT_ICO_MAP;
  const allItems=Object.keys(OCR_CAT_NAMES).map(cd=>{
   const parts=OCR_CAT_NAMES[cd].split(' · ');
   return{cd,cat:parts[0]||'Другое',name:parts[1]||OCR_CAT_NAMES[cd]};
  });
  const catsList=Array.from(new Set(allItems.map(x=>x.cat)));
  const curObj=allItems.find(x=>x.cd===curCode);
  let selCat=curObj?curObj.cat:'all',q='',done=false;
  const ov=document.createElement('div');
  ov.className='ov';ov.style.zIndex='100002';
  ov.innerHTML='<div class="dlg aop-box" style="max-width:430px;height:min(85dvh,580px)">'
   +'<div class="aop-hd"><div><b>Выберите категорию</b>'+(subtitle?'<small'+(noI18n?' data-no-i18n="1"':'')+'>'+esc(subtitle)+'</small>':'')+'</div><button type="button" class="sel-x">✕</button></div>'
   +'<div class="aop-srch"><input id="adpInp" type="search" placeholder="🔍 Быстрый поиск мебели..."></div>'
   +'<div class="aop-chips" id="adpChips"><button type="button" data-c="all" class="'+(selCat==='all'?'on':'')+'">Все</button>'
   +catsList.map(c=>'<button type="button" data-c="'+esc(c)+'" class="'+(selCat===c?'on':'')+'">'+(CAT_ICO[c]||'📦')+' '+esc(c)+'</button>').join('')
   +'</div><div class="aop-list" id="adpList"></div></div>';
  document.body.appendChild(ov);
  const finish=val=>{if(done)return;done=true;ov.classList.remove('show');setTimeout(()=>ov.remove(),180);resolve(val)};
  ov.querySelector('.sel-x').onclick=()=>finish(null);
  ov.onclick=e=>{if(e.target===ov)finish(null)};
  const drawItems=()=>{
   const box=ov.querySelector('#adpList');
   const qTokens=Adm.ocrNorm(q).split(' ').filter(Boolean);
   const list=allItems.filter(it=>{
    if(selCat!=='all'&&it.cat!==selCat)return false;
    if(!qTokens.length)return true;
    const grp=(it.cd||'').split('_')[0];
    const hay=Adm.ocrNorm(it.name+' '+it.cat+' '+(Adm.OCR_HY_KW[grp]||''));
    return qTokens.every(t=>hay.includes(t));
   });
   if(!list.length){box.innerHTML='<div class="mut" style="text-align:center;padding:20px">Ничего не найдено</div>';return}
   box.innerHTML=list.map(it=>{
    const on=it.cd===curCode;
    return '<button type="button" class="aop-it'+(on?' on':'')+'" data-cd="'+it.cd+'"><span>'+(CAT_ICO[it.cat]||'📦')+'</span><span class="aop-tx"><b>'+esc(it.name)+'</b><small>'+esc(it.cat)+'</small></span><span class="sel-chk">'+(on?'✓':'')+'</span></button>';
   }).join('');
  };
  ov.querySelector('#adpChips').onclick=e=>{
   const b=e.target.closest('button[data-c]');if(!b)return;
   selCat=b.dataset.c;
   ov.querySelectorAll('#adpChips button').forEach(x=>x.classList.toggle('on',x===b));
   drawItems();
  };
  ov.querySelector('#adpInp').oninput=e=>{q=e.target.value.trim().toLowerCase();drawItems()};
  ov.querySelector('#adpList').onclick=e=>{
   const it=e.target.closest('button[data-cd]');if(!it)return;
   finish(it.dataset.cd);
  };
  drawItems();
  requestAnimationFrame(()=>{
   ov.classList.add('show');
   const onChip=ov.querySelector('#adpChips button.on');
   if(onChip&&onChip.scrollIntoView)onChip.scrollIntoView({behavior:'auto',inline:'center',block:'nearest'});
   const onIt=ov.querySelector('#adpList .aop-it.on');
   if(onIt&&onIt.scrollIntoView)onIt.scrollIntoView({behavior:'auto',block:'center'});
  });
 });
}
async function openAdmDocEditModal(code,dk){
 if(isSubAdm()){toast('Редактирование доступно только главному админу',true);return}
 const orig=S.CARS[code]&&S.CARS[code].docs&&S.CARS[code].docs[dk];
 if(!orig){toast('Запись уже удалена',true);return}
 if(orig.type==='manual'){toast('Ручные правки можно только отменить',true);return}
 const origIt=admNormDocItems(orig.it),hadItems=origIt.length>0;
 let curZ=admDocZone(orig);
 const rows=hadItems
  ?origIt.map(it=>({n:it.n,c:it.c,q:it.q,origC:it.c}))
  :Object.keys(orig.p||{}).filter(k=>(+orig.p[k]||0)>0).map(k=>{
   const base=k.endsWith('_2')?k.slice(0,-2):k;
   return{n:'',c:base,q:Math.max(1,Math.round(+orig.p[k]||1)),origC:base};
  });
 const origCalc=admCalcDoc(rows,curZ);
 const origSum=rows.length?origCalc.sum:(+orig.sum||0),origQty=rows.length?origCalc.qty:(+orig.qty||0);
 let saveToOcr=true;
 const ov=document.createElement('div');
 ov.className='ov';ov.style.zIndex='100000';
 ov.innerHTML='<div class="dlg aop-box" style="max-width:450px;height:min(90dvh,650px)">'
  +'<div class="aop-hd"><div><b>✏️ Редактирование накладной</b><small>№ <span data-no-i18n="1">'+esc(orig.doc||'\u2014')+'</span> · <span data-no-i18n="1">'+esc(code)+'</span> · '+(orig.by?'<span data-no-i18n="1">'+esc(orig.by)+'</span>':'<span>Водитель</span>')+'</small></div><button type="button" class="sel-x">✕</button></div>'
  +'<div class="ade-zone"><button type="button" class="ade-zbtn" data-z="1">🏙️ Город</button><button type="button" class="ade-zbtn" data-z="2">🗺️ Район</button></div>'
  +'<div class="ade-list" id="adeList"></div>'
  +'<label class="ade-chk" id="adeOcrWrap" hidden><input type="checkbox" id="adeOcrChk" checked><span>Сохранить изменения в словарь OCR для будущих накладных</span></label>'
  +'<div class="ade-sum" id="adeSum"></div>'
  +'<div class="ade-ft"><button type="button" id="adeCancel" style="flex:1;height:40px;border-radius:11px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);color:#94a3b8;font-size:13px;font-weight:700;cursor:pointer">Отмена</button><button type="button" id="adeSave" style="flex:1.4;height:40px;border-radius:11px;background:linear-gradient(135deg,#10b981,#059669);border:none;color:#fff;font-size:13px;font-weight:700;cursor:pointer;box-shadow:0 4px 14px rgba(16,185,129,.35)">✓ Сохранить</button></div></div>';
 document.body.appendChild(ov);
 const close=()=>{ov.classList.remove('show');setTimeout(()=>ov.remove(),180)};
 ov.querySelector('.sel-x').onclick=close;
 ov.querySelector('#adeCancel').onclick=close;
 ov.onclick=e=>{if(e.target===ov)close()};
 const render=()=>{
  ov.querySelectorAll('.ade-zbtn').forEach(b=>b.classList.toggle('on',+b.dataset.z===curZ));
  const box=ov.querySelector('#adeList');
  const html=rows.map((r,idx)=>{
   const k=admDocItemKey(r.c,curZ),inf=admDocKeyInfo(k),lineSum=inf.price*r.q;
   const chg=r.origC&&r.c!==r.origC;
   const nmEl=r.n?'<div class="ade-rnm" data-no-i18n="1">'+esc(r.n)+'</div>':'<div class="ade-rnm mut">Позиция без названия</div>';
   return '<div class="ade-row'+(chg?' chg':'')+'">'
    +'<div class="ade-rtop">'+nmEl+'<button type="button" class="ade-rdel" data-del="'+idx+'" title="Удалить позицию">✕</button></div>'
    +'<button type="button" class="ade-cat" data-cat="'+idx+'"><span>'+esc(OCR_CAT_NAMES[r.c]||inf.label)+'</span><span>▾</span></button>'
    +'<div class="ade-rbot"><div class="ade-qty"><button type="button" class="ade-qb" data-dec="'+idx+'">−</button><span class="ade-qv">'+r.q+'</span><button type="button" class="ade-qb" data-inc="'+idx+'">+</button></div><span class="ade-rsum">'+fm(lineSum)+' '+CUR+'</span></div></div>';
  }).join('');
  box.innerHTML=html+'<button type="button" class="ade-add" id="adeAdd">+ Добавить позицию</button>';
  const hasOcrDiff=rows.some(r=>r.n&&r.c&&r.origC&&r.c!==r.origC);
  const ow=ov.querySelector('#adeOcrWrap');if(ow)ow.hidden=!hasOcrDiff;
  const calc=admCalcDoc(rows,curZ),diff=calc.sum-origSum;
  const diffTxt=diff===0?'<span style="color:#94a3b8">без изменений</span>':('<b style="color:'+(diff>0?'#6ee7b7':'#fca5a5')+'">'+(diff>0?'+':'')+fm(diff)+' '+CUR+'</b>');
  ov.querySelector('#adeSum').innerHTML='<span><span>Было</span>: <b>'+fm(origQty)+' шт · '+fm(origSum)+' '+CUR+'</b></span><span><span>Станет</span>: <b>'+fm(calc.qty)+' шт · '+fm(calc.sum)+' '+CUR+'</b> ('+diffTxt+')</span>';
 };
 ov.querySelector('.ade-zone').onclick=e=>{
  const b=e.target.closest('.ade-zbtn');if(!b)return;
  curZ=+b.dataset.z===2?2:1;render();
 };
 ov.querySelector('#adeOcrChk').onchange=e=>{saveToOcr=!!e.target.checked};
 ov.querySelector('#adeList').onclick=async e=>{
  const addB=e.target.closest('#adeAdd');
  if(addB){
   const picked=await admPickCategory('','Новая позиция',false);
   if(picked){rows.push({n:'',c:picked,q:1,origC:''});render()}
   return;
  }
  const catB=e.target.closest('[data-cat]');
  if(catB){
   const i=+catB.dataset.cat,r=rows[i];if(!r)return;
   const picked=await admPickCategory(r.c,r.n||'',true);
   if(picked){r.c=picked;render()}
   return;
  }
  const incB=e.target.closest('[data-inc]');
  if(incB){const r=rows[+incB.dataset.inc];if(r){r.q=Math.min(999,r.q+1);render()}return}
  const decB=e.target.closest('[data-dec]');
  if(decB){const r=rows[+decB.dataset.dec];if(r&&r.q>1){r.q--;render()}return}
  const delB=e.target.closest('[data-del]');
  if(delB){rows.splice(+delB.dataset.del,1);render();return}
 };
 ov.querySelector('#adeSave').onclick=async()=>{
  if(isSubAdm())return;
  const calc=admCalcDoc(rows,curZ);
  if(!calc.items.length){toast('Добавьте хотя бы одну позицию или отмените накладную',true);return}
  const btn=ov.querySelector('#adeSave');btn.disabled=true;
  try{
   const carRef=db.ref('cars/'+code);
   const preCar=(await carRef.once('value')).val();
   const pre=preCar&&preCar.docs&&preCar.docs[dk];
   if(!pre||pre.type==='manual'){close();toast('Запись уже удалена',true);return}
   let nextDoc=null,pass=0;
   const tr=await carRef.transaction(car=>{
    pass++;
    const srcCar=(pass===1&&(!car||typeof car!=='object'||!car.docs||!car.docs[dk]))?preCar:car;
    if(!srcCar||typeof srcCar!=='object'||!srcCar.docs||!srcCar.docs[dk]||srcCar.docs[dk].type==='manual'){
     nextDoc=null;
     return;
    }
    const fresh=srcCar.docs[dk];
    const oldP=(fresh.p&&typeof fresh.p==='object')?fresh.p:{};
    nextDoc={doc:fresh.doc||'\u2014',by:fresh.by||'Водитель',t:fresh.t||Date.now(),sum:calc.sum,qty:calc.qty,z:curZ,p:calc.p,ed:Date.now()};
    if(fresh.rep)nextDoc.rep=fresh.rep;
    if(hadItems||calc.items.some(it=>it.n))nextDoc.it=calc.items;
    const nextQty=(srcCar.qty&&typeof srcCar.qty==='object')?Object.assign({},srcCar.qty):{};
    const allK=new Set([...Object.keys(oldP),...Object.keys(calc.p)]);
    allK.forEach(k=>{
     const d=(+calc.p[k]||0)-(+oldP[k]||0);
     if(d!==0){
      const nv=r3(Math.max(0,(+nextQty[k]||0)+d));
      if(nv>0)nextQty[k]=nv;else delete nextQty[k];
     }
    });
    const nextDocs=Object.assign({},srcCar.docs);
    nextDocs[dk]=nextDoc;
    return Object.assign({},srcCar,{docs:nextDocs,qty:Object.keys(nextQty).length?nextQty:null,t:Date.now()});
   });
   if(!tr.committed||!nextDoc){close();toast('Запись уже удалена',true);return}
   const sv=tr.snapshot&&tr.snapshot.val();
   if(sv&&typeof sv==='object'){
    if(!S.CARS[code])S.CARS[code]={qty:{},t:0,docs:{},hist:{}};
    S.CARS[code].docs=sv.docs||{};
    S.CARS[code].qty=sv.qty||{};
    S.CARS[code].t=+sv.t||Date.now();
   }else if(S.CARS[code]){
    if(!S.CARS[code].docs)S.CARS[code].docs={};
    S.CARS[code].docs[dk]=nextDoc;
   }
   const savedRules=[];
   let ocrErr=false;
   if(saveToOcr){
    try{
     const seenFk=new Set();
     for(const r of rows){
      if(r.n&&r.c&&r.origC&&r.c!==r.origC){
       const fk=admFbKey(r.n);
       if(fk&&!seenFk.has(fk)){
        seenFk.add(fk);
        await db.ref('config/ocrMap/'+fk).set(r.c);
        savedRules.push({key:fk,code:r.c});
       }
      }
     }
    }catch(oErr){ocrErr=true}
   }
   close();
   const sumOv=g('admSumOv');if(sumOv&&sumOv._refresh)sumOv._refresh();
   if(ocrErr)toast('Накладная обновлена, но не удалось обновить словарь OCR',true);
   else toast(savedRules.length?'Накладная обновлена · словарь OCR обновлён':'Накладная обновлена');
   if(savedRules.length){
    try{
     if(typeof Adm.ensureCarsDocsLoaded==='function')await Adm.ensureCarsDocsLoaded();
     const rMap={};savedRules.forEach(x=>{rMap[x.key]=x.code});
     const plan=findAffectedDocsByRuleMap(rMap);
     if(plan.length)openRecalcModal(plan,'Найдены другие накладные с этим товаром');
    }catch(re){}
   }
  }catch(err){btn.disabled=false;toast('Ошибка сохранения накладной',true)}
 };
 render();
 requestAnimationFrame(()=>ov.classList.add('show'));
}
function findAffectedDocsByRuleMap(ruleMapObj,useCodeFallback){
 if(isSubAdm())return[];
 const hasMap=ruleMapObj&&typeof ruleMapObj==='object';
 if(!hasMap&&!useCodeFallback)return[];
 const plan=[];
 getCarsList().forEach(carCode=>{
  const docs=(S.CARS[carCode]&&S.CARS[carCode].docs)||{};
  Object.keys(docs).forEach(dk=>{
   const x=docs[dk];if(!x||x.type==='manual')return;
   const items=admNormDocItems(x.it);if(!items.length)return;
   const z=admDocZone(x);
   const edits=[],newItems=[];
   items.forEach((it,idx)=>{
    const fbCode=(hasMap&&it.n)?admLookupRuleCode(it.n,ruleMapObj):'';
    let mapped=fbCode,src=fbCode?'firebase':'';
    if(!mapped&&useCodeFallback&&it.n&&typeof window.ocrClassifyByCode==='function'){
     const r=window.ocrClassifyByCode(it.n);
     if(r&&!r.ignore&&r.code&&admFindCatSub(r.code)){mapped=r.code;src='code'}
    }
    if(mapped&&mapped!==it.c){
     edits.push({idx,n:it.n,q:it.q,from:it.c,to:mapped,src});
     newItems.push({n:it.n,c:mapped,q:it.q});
    }else newItems.push(it);
   });
   if(!edits.length)return;
   const oldCalc=admCalcDoc(items,z),calc=admCalcDoc(newItems,z),oldSum=oldCalc.sum;
   plan.push({carCode,dk,doc:x.doc||'\u2014',by:x.by||'Водитель',t:+x.t||0,z,edits,oldSum,newSum:calc.sum,diffSum:calc.sum-oldSum});
  });
 });
 return plan.sort((a,b)=>b.t-a.t);
}
function findAffectedDocsByRule(ruleKey,newCode){
 if(isSubAdm()||!ruleKey||!newCode||!admFindCatSub(newCode))return[];
 const m={};m[ruleKey]=newCode;
 return findAffectedDocsByRuleMap(m,false);
}
function findAffectedDocsByAllRules(){
 if(isSubAdm())return[];
 return findAffectedDocsByRuleMap(S.OCR_MAP,true);
}
async function applyBatchRecalc(plan){
 if(isSubAdm()||!plan||!plan.length)return 0;
 const byCar={};
 plan.forEach(p=>{(byCar[p.carCode]||(byCar[p.carCode]=[])).push(p)});
 let updatedCount=0;
 for(const carCode of Object.keys(byCar)){
  const carRef=db.ref('cars/'+carCode);
  const preCar=(await carRef.once('value')).val();
  if(!preCar||!preCar.docs)continue;
  let carUpdated=0;
  const tr=await carRef.transaction(car=>{
   carUpdated=0;
   const srcCar=(car&&typeof car==='object'&&car.docs)?car:preCar;
   if(!srcCar||typeof srcCar!=='object'||!srcCar.docs)return;
   const nextDocs=Object.assign({},srcCar.docs);
   const nextQty=(srcCar.qty&&typeof srcCar.qty==='object')?Object.assign({},srcCar.qty):{};
   for(const item of byCar[carCode]){
    const fresh=nextDocs[item.dk];
    if(!fresh||fresh.type==='manual')continue;
    const curItems=admNormDocItems(fresh.it);if(!curItems.length)continue;
    const z=admDocZone(fresh);
    let changed=false;
    const nextItems=curItems.map(it=>{
     const hit=item.edits.find(e=>e.n===it.n&&e.from===it.c);
     if(hit){changed=true;return{n:it.n,c:hit.to,q:it.q}}
     return it;
    });
    if(!changed)continue;
    const calc=admCalcDoc(nextItems,z);
    const oldP=(fresh.p&&typeof fresh.p==='object')?fresh.p:{};
    const nextDoc={doc:fresh.doc||'\u2014',by:fresh.by||'Водитель',t:fresh.t||Date.now(),sum:calc.sum,qty:calc.qty,z,p:calc.p,it:calc.items,ed:Date.now()};
    if(fresh.rep)nextDoc.rep=fresh.rep;
    nextDocs[item.dk]=nextDoc;
    const allK=new Set([...Object.keys(oldP),...Object.keys(calc.p)]);
    allK.forEach(k=>{
     const d=(+calc.p[k]||0)-(+oldP[k]||0);
     if(d!==0){
      const nv=r3(Math.max(0,(+nextQty[k]||0)+d));
      if(nv>0)nextQty[k]=nv;else delete nextQty[k];
     }
    });
    carUpdated++;
   }
   if(!carUpdated)return;
   return Object.assign({},srcCar,{docs:nextDocs,qty:Object.keys(nextQty).length?nextQty:null,t:Date.now()});
  });
  if(!tr.committed||!carUpdated)continue;
  updatedCount+=carUpdated;
  const sv=tr.snapshot&&tr.snapshot.val();
  if(sv&&typeof sv==='object'){
   if(!S.CARS[carCode])S.CARS[carCode]={qty:{},t:0,docs:{},hist:{}};
   S.CARS[carCode].docs=sv.docs||{};
   S.CARS[carCode].qty=sv.qty||{};
   S.CARS[carCode].t=+sv.t||Date.now();
  }
 }
 const sumOv=g('admSumOv');if(sumOv&&sumOv._refresh)sumOv._refresh();
 return updatedCount;
}
function openRecalcModal(plan,subtitle){
 if(isSubAdm()||!plan||!plan.length)return;
 const picked=plan.map(()=>true);
 const ov=document.createElement('div');
 ov.className='ov';ov.style.zIndex='100001';
 const listHtml=plan.map((p,i)=>{
  const dCol=p.diffSum>0?'#6ee7b7':(p.diffSum<0?'#fca5a5':'#94a3b8');
  const dTxt=(p.diffSum>0?'+':'')+fm(p.diffSum)+' '+CUR;
  const lns=p.edits.map(e=>{
   const bdg=e.src==='code'?'<span class="arc-src cd">⚙️ <span>Код</span></span>':(e.src==='firebase'?'<span class="arc-src fb">☁️ <span>Словарь</span></span>':'');
   return '<div class="arc-ln"><div style="color:#f8fafc;font-weight:600"><span data-no-i18n="1">'+esc(e.n)+' ×'+e.q+'</span>'+bdg+'</div><div><span style="color:#fca5a5">'+esc(OCR_CAT_NAMES[e.from]||e.from)+'</span> → <b style="color:#6ee7b7">'+esc(OCR_CAT_NAMES[e.to]||e.to)+'</b></div></div>';
  }).join('');
  return '<div class="arc-it" data-arc-card="'+i+'"><div class="arc-hd"><label class="arc-lbl"><input type="checkbox" data-arc-idx="'+i+'" checked><span class="arc-car" data-no-i18n="1">'+esc(p.carCode)+'</span><span>🧾 № <span data-no-i18n="1">'+esc(p.doc)+'</span></span></label><b style="color:'+dCol+'">'+dTxt+'</b></div>'+lns+'</div>';
 }).join('');
 ov.innerHTML='<div class="dlg aop-box" style="max-width:460px;height:min(86dvh,620px)">'
  +'<div class="aop-hd"><div><b>🔄 <span>Пересчёт накладных</span> (<span id="arcHdCnt" data-no-i18n="1">'+plan.length+'</span>)</b><small>'+esc(subtitle||'Обновление уже сохранённых накладных текущего месяца')+'</small></div><button type="button" class="sel-x">✕</button></div>'
  +'<div class="ade-list" id="arcList">'+listHtml+'</div>'
  +'<div class="ade-sum" id="arcSum"></div>'
  +'<div class="ade-ft"><button type="button" id="arcNo" style="flex:1;height:40px;border-radius:11px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);color:#94a3b8;font-size:13px;font-weight:700;cursor:pointer">Не менять</button><button type="button" id="arcGo" style="flex:1.4;height:40px;border-radius:11px;background:linear-gradient(135deg,#0ea5e9,#0284c7);border:none;color:#fff;font-size:13px;font-weight:700;cursor:pointer;box-shadow:0 4px 14px rgba(14,165,233,.35)">🔄 <span>Пересчитать</span> (<span id="arcBtnCnt" data-no-i18n="1">'+plan.length+'</span>)</button></div></div>';
 document.body.appendChild(ov);
 const close=()=>{ov.classList.remove('show');setTimeout(()=>ov.remove(),180)};
 const syncSum=()=>{
  const sel=plan.filter((_,i)=>picked[i]);
  const totDiff=sel.reduce((a,x)=>a+x.diffSum,0);
  const totCol=totDiff>0?'#6ee7b7':(totDiff<0?'#fca5a5':'#94a3b8');
  ov.querySelector('#arcSum').innerHTML='<span><span>Накладных</span>: <b data-no-i18n="1">'+sel.length+' / '+plan.length+'</b></span><span><span>Итого разница</span>: <b style="color:'+totCol+'">'+(totDiff>0?'+':'')+fm(totDiff)+' '+CUR+'</b></span>';
  const bc=ov.querySelector('#arcBtnCnt');if(bc)bc.textContent=String(sel.length);
  const btn=ov.querySelector('#arcGo');if(btn)btn.disabled=sel.length===0;
 };
 ov.querySelector('#arcList').onchange=e=>{
  const cb=e.target.closest('[data-arc-idx]');if(!cb)return;
  const i=+cb.dataset.arcIdx;picked[i]=!!cb.checked;
  const card=ov.querySelector('[data-arc-card="'+i+'"]');if(card)card.classList.toggle('off',!picked[i]);
  syncSum();
 };
 ov.querySelector('.sel-x').onclick=close;
 ov.querySelector('#arcNo').onclick=close;
 ov.onclick=e=>{if(e.target===ov)close()};
 ov.querySelector('#arcGo').onclick=async()=>{
  const sel=plan.filter((_,i)=>picked[i]);
  if(!sel.length){toast('Выберите хотя бы одну накладную',true);return}
  const btn=ov.querySelector('#arcGo');btn.disabled=true;
  try{
   const cnt=await applyBatchRecalc(sel);
   close();
   toast('Пересчитано накладных: '+cnt);
  }catch(err){btn.disabled=false;toast('Ошибка пересчёта накладных',true)}
 };
 syncSum();
 requestAnimationFrame(()=>ov.classList.add('show'));
}
async function cancelAdmDoc(code,dk,btn){
 if(isSubAdm()){toast('Удаление доступно только главному админу',true);return}
 const x=S.CARS[code]&&S.CARS[code].docs&&S.CARS[code].docs[dk];
 if(!x){toast('Запись уже удалена',true);return}
 const isMan=x.type==='manual';
 const hp=x.p&&typeof x.p==='object'&&Object.keys(x.p).length>0;
 const lbl=isMan?('ручное изменение от «'+(x.by||'Водитель')+'»'):('накладную № '+(x.doc||'\u2014'));
 const m=hp?('Отменить '+lbl+' ('+fm(+x.qty||0)+' шт · '+fm(+x.sum||0)+' '+CUR+')?\n\nПозиции будут откачены в итогах экипажа '+code+'.'):('Удалить запись ('+lbl+') из истории?\n\nДля старой записи состав не сохранён — удалится только запись.');
 if(!(await ask(m,{title:isMan?'Отмена изменения':'Отмена накладной',okText:'Отменить',danger:true})))return;
 if(btn)btn.disabled=true;
 try{
  const carRef=db.ref('cars/'+code);
  const preCar=(await carRef.once('value')).val();
  if(!preCar||!preCar.docs||!preCar.docs[dk]){toast('Запись уже удалена',true);return}
  let pass=0;
  const tr=await carRef.transaction(car=>{
   pass++;
   const srcCar=(pass===1&&(!car||typeof car!=='object'||!car.docs||!car.docs[dk]))?preCar:car;
   if(!srcCar||typeof srcCar!=='object'||!srcCar.docs||!srcCar.docs[dk])return;
   const cur=srcCar.docs[dk];
   const pToSub=(cur.p&&typeof cur.p==='object'&&Object.keys(cur.p).length)?cur.p:null;
   const nextDocs=Object.assign({},srcCar.docs);
   delete nextDocs[dk];
   const delNum=cur.type!=='manual'?String(cur.doc||'').trim().toLowerCase():'';
   if(delNum){
    const sameKeys=Object.keys(nextDocs).filter(k=>nextDocs[k]&&nextDocs[k].type!=='manual'&&String(nextDocs[k].doc||'').trim().toLowerCase()===delNum).sort((a,b)=>(+nextDocs[a].t||0)-(+nextDocs[b].t||0));
    sameKeys.forEach((k,idx)=>{
     const cloned=Object.assign({},nextDocs[k]);
     if(idx===0)delete cloned.rep;else cloned.rep=idx+1;
     nextDocs[k]=cloned;
    });
   }
   const nextQty=(srcCar.qty&&typeof srcCar.qty==='object')?Object.assign({},srcCar.qty):{};
   if(pToSub){
    Object.keys(pToSub).forEach(k=>{
     const nv=r3(Math.max(0,(+nextQty[k]||0)-(+pToSub[k]||0)));
     if(nv>0)nextQty[k]=nv;else delete nextQty[k];
    });
   }
   return Object.assign({},srcCar,{docs:Object.keys(nextDocs).length?nextDocs:null,qty:Object.keys(nextQty).length?nextQty:null,t:Date.now()});
  });
  if(!tr.committed){toast('Запись уже удалена',true);return}
  const delDoc=preCar.docs[dk];
  if(!isSubAdm()&&code!=='ADMIN'&&delDoc&&(delDoc.addr||delDoc.phone)){
   try{
    const normM=s=>String(s||'').toLowerCase().replace(/[«»"'`]+/g,' ').replace(/\s+/g,' ').trim();
    const aKey=(()=>{const k=normM(delDoc.addr).replace(/[.#$\[\]\/]+/g,'_').slice(0,120);return k.length>=8?k:''})();
    const pKeys=(()=>{const out=new Set();String(delDoc.phone||'').split(/[,;\/\n]+/).forEach(p=>{const d=p.replace(/\D+/g,'');if(d.length>=8)out.add(d.slice(-8))});return Array.from(out)})();
    const sameRef=rec=>rec&&typeof rec==='object'&&rec.car===code&&((delDoc.doc&&rec.doc===delDoc.doc)||Math.abs((+rec.t||0)-(+delDoc.t||0))<20000);
    const patch={};
    const checks=[];
    if(aKey)checks.push(db.ref('deliveryIdx/addrs/'+aKey).once('value').then(s=>{if(sameRef(s&&s.val?s.val():null))patch['addrs/'+aKey]=null}).catch(()=>{}));
    pKeys.forEach(pk=>checks.push(db.ref('deliveryIdx/phones/'+pk).once('value').then(s=>{if(sameRef(s&&s.val?s.val():null))patch['phones/'+pk]=null}).catch(()=>{})));
    if(checks.length){
     await Promise.all(checks);
     if(Object.keys(patch).length)await db.ref('deliveryIdx').update(patch);
    }
   }catch(e){}
  }
  const sv=tr.snapshot&&tr.snapshot.val();
  if(sv&&typeof sv==='object'){
   if(!S.CARS[code])S.CARS[code]={qty:{},t:0,docs:{},hist:{}};
   S.CARS[code].docs=sv.docs||{};
   S.CARS[code].qty=sv.qty||{};
   S.CARS[code].t=+sv.t||Date.now();
  }else if(S.CARS[code]&&S.CARS[code].docs){
   delete S.CARS[code].docs[dk];
  }
  const ov=g('admSumOv');if(ov&&ov._refresh)ov._refresh();else openAdmSumModal(code,'cur',false);toast(isMan?'Изменение отменено':'Накладная отменена');
 }catch(e){if(btn)btn.disabled=false;toast('Ошибка отмены',true)}
}
function mergeHistRecs(recs){
 const cats={},out={m:recs[0].m,sum:0,qty:0,t:0,docsCount:0,rows:[]};
 recs.forEach(r=>{out.sum+=+r.sum||0;out.qty+=+r.qty||0;out.t=Math.max(out.t,+r.t||0);out.docsCount+=+r.docsCount||0;
  (r.rows||[]).forEach(c=>{const ck=c.name,cat=cats[ck]||(cats[ck]={name:c.name,sum:0,items:[],_im:{}});cat.sum+=+c.sum||0;
   (c.items||[]).forEach(it=>{const im=cat._im[it.name]||(cat._im[it.name]={name:it.name,parts:[],_pm:{}});im.name=it.name;
    (it.parts||[]).forEach(z=>{const zp=+z.p||0,lk=(z.l||"")+"|"+zp,pm=im._pm[lk];if(pm){pm.n=r3(pm.n+(+z.n||0));pm.v+=+z.v||0}else{const np={l:z.l,n:+z.n||0,p:zp,v:+z.v||0};im._pm[lk]=np;im.parts.push(np)}})})})});
 Object.keys(cats).forEach(k=>{const c=cats[k];c.items=Object.keys(c._im).map(i=>{const im=c._im[i];return{name:im.name,parts:im.parts}});delete c._im;out.rows.push(c)});
 return out;
}
function openAdmSumModal(code,subKey,openDocs,opts){
 if(!getCarsList().includes(code)&&!isArchivedCar(code))return;const old=g("admSumOv");if(old){if(typeof old._stopWatch==="function")old._stopWatch();old.remove()}
 const c=parseCar(code),isCur=subKey==="cur",rec0=isCur?null:c.hist[subKey];if(!isCur&&!rec0)return;
 const mergeMonth=!!(opts&&opts.mergeMonth);
 const grpKeys=isCur?[]:(mergeMonth&&rec0.m?Object.keys(c.hist).filter(k=>c.hist[k]&&c.hist[k].m===rec0.m):[subKey]);
 const rec=isCur?null:(grpKeys.length>1?mergeHistRecs(grpKeys.map(k=>c.hist[k])):rec0);
 const title=isCur?"Текущий месяц":monthName(rec.m||subKey),sub=isCur?"не сохранён":("сохранено "+ago(rec.t));
 let docQ="",addrQ="",docsOpenState=!!openDocs,ahOpenState=false;
 const openDocDays=new Set(),openAddrDays=new Set(),openSumCats=new Set();
 let lastHtml="";
 let histDocsState="idle",histDocsObj={};
 const syncHistDocsFromCache=()=>{
  if(isCur)return false;
  const cache=(S.CARS[code]&&S.CARS[code].histDocs)||{};
  if(!grpKeys.every(hk=>Object.prototype.hasOwnProperty.call(cache,hk)))return false;
  const merged={};
  grpKeys.forEach(hk=>{
   const hd=cache[hk];
   if(hd&&typeof hd==="object"){
    Object.keys(hd).forEach(dk=>{if(hd[dk])merged[grpKeys.length>1?(hk+"_"+dk):dk]=hd[dk]});
   }
  });
  histDocsObj=merged;
  histDocsState="loaded";
  return true;
 };
 if(!isCur)syncHistDocsFromCache();
 const _svg=(p,sz)=>'<svg width="'+(sz||15)+'" height="'+(sz||15)+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>';
 const icTruck=_svg('<rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>',18);
 const icSave=_svg('<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',14);
 const icExcel=_svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',14);
 const icTrash=_svg('<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',14);
 const icDoc=_svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',15);
 const icPin=_svg('<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',15);
 const icWarn=_svg('<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',15);
 const build=(op)=>{
  const c=parseCar(code);
  const prevMK=isCur?carPrevMonth(code,c.qty>0||c.sum>0):"";
  const rows=isCur?c.rows:(rec.rows||[]),totS=isCur?c.sum:(+rec.sum||0),totQ=isCur?c.qty:(+rec.qty||0);
 const dObj=isCur?((S.CARS[code]&&S.CARS[code].docs)||{}):histDocsObj;
 const dList=Object.keys(dObj).map(k=>dObj[k]?Object.assign({_k:k},dObj[k]):null).filter(Boolean).sort((a,b)=>(+b.t||0)-(+a.t||0));
 const dTotS=dList.reduce((a,x)=>a+(+x.sum||0),0),dTotQ=dList.reduce((a,x)=>a+(+x.qty||0),0);
 const canDel=isCur&&!isSubAdm();
 const admDocDayKey=ts=>{if(!ts)return "unknown";const d=new Date(ts),p=n=>n<10?"0"+n:String(n);return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate())};
 const fmtAdmDocDay=dk=>{if(dk==="unknown")return "Без даты";const now=Date.now(),t=admDocDayKey(now),y=admDocDayKey(now-86400000);if(dk===t)return "Сегодня";if(dk===y)return "Вчера";const ps=dk.split("-");return ps.length===3?ps[2]+"."+ps[1]+"."+ps[0]:dk};
 const docCounts={};
 dList.forEach(x=>{if(x&&x.type!=='manual'){const dn=String(x.doc||'').trim().toLowerCase();if(dn)docCounts[dn]=(docCounts[dn]||0)+1}});
 const renderAdmDocCard=x=>{
  const isMan=x.type==='manual';
  const dd=x.t?new Date(x.t):null,tm=dd?(String(dd.getHours()).padStart(2,'0')+':'+String(dd.getMinutes()).padStart(2,'0')):'';
  const docZ=!isMan?admDocZone(x):1;
  const zn=!isMan?((x.z===1||x.z===2||(x.p&&Object.keys(x.p).some(k=>k.endsWith('_2'))))?(docZ===2?'Район':'Город'):''):'';
  const dnKey=!isMan?String(x.doc||'').trim().toLowerCase():'';
  const rp=(!isMan&&x.rep>1&&(docCounts[dnKey]||0)>1)?' <span class="sum-doc-rep">\u{1f501} Повтор'+(x.rep>2?' \u00d7'+x.rep:'')+'</span>':'';
  const edBdg=(!isMan&&x.ed)?' <span class="sum-doc-ed">✏️ <span>Испр.</span></span>':'';
  const qv=+x.qty||0,sv=+x.sum||0;
  const rSum=(sv||qv)?'<span class="sum-v" style="'+(sv<0?'color:#fca5a5':'')+'">'+(isMan&&sv>0?'+':'')+fm(sv)+' '+CUR+'</span>':'';
  const hdTitle=isMan?'✏️ Вручную':('🧾 № <span data-no-i18n="1">'+esc(x.doc||'\u2014')+'</span>');
  const rawIt=!isMan?admNormDocItems(x.it):[];
  let itsHtml='',hayParts=[x.doc||'',x.by||'',x.addr||'',x.phone||''];
  const phonePills=p=>String(p||'').split(/[,;]+/).map(s=>s.trim()).filter(Boolean).map(numStr=>{const dig=numStr.replace(/[^0-9+]/g,'');return dig.length>=6?'<a class="sum-doc-tel" href="tel:'+esc(dig)+'" data-no-i18n="1">📞 '+esc(numStr)+'</a>':'<span class="sum-doc-tel" data-no-i18n="1">📞 '+esc(numStr)+'</span>'}).join('');
  const contactHtml=(!isMan&&(x.addr||x.phone))?'<div class="sum-doc-meta">'+(x.addr?'<div class="sum-doc-addr">📍 <span data-no-i18n="1">'+esc(x.addr)+'</span></div>':'')+(x.phone?'<div class="sum-doc-phones">'+phonePills(x.phone)+'</div>':'')+'</div>':'';
  if(rawIt.length){
   itsHtml='<div class="sum-doc-its">'+rawIt.map(it=>{
    const k=admDocItemKey(it.c,docZ),inf=admDocKeyInfo(k),dv=it.q*inf.price;
    hayParts.push(it.n,inf.label);
    return '<div class="sum-doc-it"><div class="sum-doc-it-l">'+(it.n?'<div class="sum-doc-it-nm" data-no-i18n="1">'+esc(it.n)+'</div>':'')+'<div class="sum-doc-it-ct">'+esc(inf.label)+'</div></div><b style="color:#6ee7b7">+'+fm(it.q)+' шт'+(dv?' ('+fm(dv)+' '+CUR+')':'')+'</b></div>';
   }).join('')+'</div>';
  }else if(x.p&&typeof x.p==='object'&&Object.keys(x.p).length){
   itsHtml='<div class="sum-doc-its">'+Object.keys(x.p).map(k=>{
    const dn=+x.p[k]||0,inf=admDocKeyInfo(k),dv=dn*inf.price;
    const col=dn<0?'#fca5a5':'#6ee7b7';
    hayParts.push(inf.label);
    return '<div class="sum-doc-it"><span>'+esc(inf.label)+'</span><b style="color:'+col+'">'+(dn>0?'+':'')+fm(dn)+' шт'+(dv?' ('+fm(dv)+' '+CUR+')':'')+'</b></div>';
   }).join('')+'</div>';
  }
  const canEdit=canDel&&!isMan&&(rawIt.length>0||(x.p&&Object.keys(x.p).length>0));
  const editBtnHtml=canEdit?'<button type="button" class="sum-doc-edit" data-doc-edit="'+esc(x._k)+'" title="Изменить накладную"><span style="font-size:12px">✏️</span> Изменить</button>':'';
  const delBtnHtml=canDel?'<button type="button" class="sum-doc-del" data-doc-del="'+esc(x._k)+'" title="Отменить запись"><span style="font-size:12px">🗑️</span> Отменить</button>':'';
  const btnsHtml=(editBtnHtml||delBtnHtml)?'<div class="sum-doc-btns">'+editBtnHtml+delBtnHtml+'</div>':'';
  const hay=esc(hayParts.join(' ').toLowerCase());
  return '<div class="sum-it sum-doc-card" data-doc-hay="'+hay+'"><div class="sum-doc-hd"><div class="sum-it-t" style="margin:0">'+hdTitle+(zn?' <span class="sum-doc-z'+(docZ===2?' reg':'')+'">'+zn+'</span>':'')+rp+edBdg+'</div>'+rSum+'</div>'+contactHtml+itsHtml+'<div class="sum-doc-ft"><span class="sum-f">'+(x.by?'<span data-no-i18n="1">'+esc(x.by)+'</span>':'<span>Водитель</span>')+(tm?' · <span data-no-i18n="1">'+tm+'</span>':'')+(qv?' · <span>'+(isMan&&qv>0?'+':'')+fm(qv)+' шт</span>':'')+'</span>'+btnsHtml+'</div></div>';
 };
 const dGroups=[],dMap={};
 dList.forEach(x=>{const dk=admDocDayKey(x.t);if(!dMap[dk]){dMap[dk]={dk,items:[],sum:0,qty:0};dGroups.push(dMap[dk])}dMap[dk].items.push(x);dMap[dk].sum+=(+x.sum||0);dMap[dk].qty+=(+x.qty||0)});
 const docsDaysHtml=dGroups.map(gr=>{
  const dCol=gr.sum<0?'#fca5a5':'#fde047';
  const dR=(gr.qty||gr.sum)?'<span class="adm-doc-day-r"><span>'+fm(gr.qty)+' шт</span> · <b style="color:'+dCol+'">'+fm(gr.sum)+' '+CUR+'</b></span>':'';
  const isDayOpen=openDocDays.has(gr.dk);
  return '<div class="adm-doc-day'+(isDayOpen?'':' col')+'" data-doc-day="'+esc(gr.dk)+'"><div class="adm-doc-day-h" data-doc-day-tog="1"><span class="adm-doc-day-l"><span class="adm-doc-day-chv">'+(isDayOpen?'▾':'▸')+'</span><span>'+esc(fmtAdmDocDay(gr.dk))+'</span><span class="adm-doc-day-cnt">'+gr.items.length+'</span></span>'+dR+'</div><div class="adm-doc-day-b">'+gr.items.map(renderAdmDocCard).join('')+'</div></div>';
 }).join('');
 const docsHtml=dList.length?'<div class="sum-cat'+(op?' open':'')+'" data-docs-cat="1"><div class="sum-cat-h" data-atog="1"><div class="sum-cat-l"><span class="sum-chv">'+(op?'▾':'\u25b8')+'</span><div><div class="sum-cat-n"><span class="sum-ic sum-ic-doc">'+icDoc+'</span><span>История накладных</span></div><div class="sum-cat-s">Записей: '+dList.length+(dTotQ?' · '+fm(dTotQ)+' шт':'')+'</div></div></div><div class="sum-cat-r'+(dTotS?'':' sum-cat-r-cnt')+'">'+(dTotS?fm(dTotS)+' '+CUR:dList.length+' шт')+'</div></div><div class="sum-cat-b">'
  +(dList.length>2?'<input class="sum-srch" data-docsrch="1" type="search" value="'+esc(docQ)+'" placeholder="Поиск по номеру, водителю или товару..." style="margin:6px 0 8px!important">':'')
  +docsDaysHtml+'<div class="mut" data-doc-empty="1" style="display:none;text-align:center;padding:12px">Ничего не найдено</div></div></div>'
  :((!isCur&&histDocsState==="loading")?'<div class="sum-cat"><div class="sum-cat-h" style="cursor:default"><div class="sum-cat-l"><div><div class="sum-cat-n"><span class="sum-ic sum-ic-doc">'+icDoc+'</span><span>История накладных</span></div><div class="sum-cat-s">Загрузка...</div></div></div></div></div>':'');
 const ahMap=(isCur&&code!=="ADMIN")?collectCarAddrHist(code):{};
 const ahDays=Object.keys(ahMap).sort().reverse();
 const ahTotPts=ahDays.reduce((a,d)=>a+((ahMap[d]||[]).length),0);
 const ahSub=!isSubAdm();
 const ahDaysHtml=ahDays.map(day=>{
  const list=ahMap[day]||[];
  const rows=list.map(it=>{
   const hay=esc((it.name+" "+(it.by||"")).toLowerCase());
   const nmStr=String(it.name||""),sepI=nmStr.indexOf(" · ");
   const nmHtml=sepI>0?('<span class="ah-dist">'+esc(nmStr.slice(0,sepI))+'</span> · '+esc(nmStr.slice(sepI+3))):esc(nmStr);
   return '<div class="sum-it sum-doc-card" data-addr-card="1" data-addr-hay="'+hay+'" style="cursor:default"><div class="sum-doc-hd"><div class="ah-addr-row"><span class="ah-dot" aria-hidden="true"></span><div class="sum-it-t" style="margin:0;word-break:break-word;flex:1;min-width:0" data-no-i18n="1">'+nmHtml+'</div></div><span class="ah-time">'+esc(_ahFmtTime(it.ts))+'</span></div>'+(it.by?'<div class="sum-doc-ft"><span class="sum-f" data-no-i18n="1">'+esc(it.by)+'</span></div>':'')+'</div>';
  }).join('');
  const delDayBtn=ahSub?'<button type="button" class="ah-day-del" data-ah-day-del="'+esc(day)+'" aria-label="Удалить день">'+icTrash+'</button>':'';
  const isAhOpen=openAddrDays.has(day);
  return '<div class="adm-doc-day'+(isAhOpen?'':' col')+'" data-addr-day="'+esc(day)+'"><div class="adm-doc-day-h" data-doc-day-tog="1"><span class="adm-doc-day-l"><span class="adm-doc-day-chv">'+(isAhOpen?'▾':'▸')+'</span><span>'+esc(_ahFmtDay(day))+'</span><span class="adm-doc-day-cnt">'+list.length+'</span></span>'+delDayBtn+'</div><div class="adm-doc-day-b">'+rows+'</div></div>';
 }).join('');
 const addrHtml=(isCur&&code!=="ADMIN"&&ahTotPts>0)?'<div class="sum-cat'+(ahOpenState?' open':'')+'" data-addr-cat="1"><div class="sum-cat-h" data-atog="1"><div class="sum-cat-l"><span class="sum-chv">'+(ahOpenState?'▾':'\u25b8')+'</span><div><div class="sum-cat-n"><span class="sum-ic sum-ic-pin">'+icPin+'</span><span>История адресов</span></div><div class="sum-cat-s">Адресов: '+ahTotPts+' · Дней: '+ahDays.length+'</div></div></div><div class="sum-cat-r sum-cat-r-cnt">'+ahTotPts+' шт</div></div><div class="sum-cat-b">'
  +(ahTotPts>2?'<input class="sum-srch" data-addrsrch="1" type="search" value="'+esc(addrQ)+'" placeholder="Поиск по адресу или водителю..." style="margin:6px 0 8px!important">':'')
  +ahDaysHtml
  +(ahSub?'<button type="button" class="cp-btn ah-clr-btn" data-ah-clr="1"><span class="sum-ic">'+icTrash+'</span><span>Очистить историю</span></button>':'')
  +'<div class="mut ah-empty" data-addr-empty="1" style="display:none">Ничего не найдено</div></div></div>':'';
 const headLbl=isCur?'<span>Текущий месяц</span> · <span>не сохранён</span>':('<span>'+esc(title)+'</span> · <span>сохранено</span> <span>'+esc(ago(rec.t))+'</span>');
 const prevBanner=(isCur&&prevMK)?'<div style="display:flex;align-items:flex-start;gap:8px;margin:0 0 10px;padding:9px 12px;border-radius:12px;background:rgba(245,158,11,.13);border:1px solid rgba(251,191,36,.38);color:#fde047;font-size:12.5px;line-height:1.4"><span class="sum-ic" style="color:#fde047;margin-top:1px">'+icWarn+'</span><span><b>Бонусы с прошлого месяца (<span data-no-i18n="1">'+esc(monthName(prevMK))+'</span>).</b> Проверьте накладные и сохраните итоги.</span></div>':'';
 const head="<div class=\"tot-hero\"><div class=\"tot-hero-l\"><div class=\"tot-hero-lbl\">"+headLbl+"</div><div class=\"tot-hero-val\" id=\"admTotVal\">"+fm(totS)+" <span>"+CUR+"</span></div></div><div class=\"tot-hero-stats\"><div class=\"tot-hero-stat\"><b id=\"admTotQty\">"+fm(totQ)+"</b> <span>штук</span></div><div class=\"tot-hero-stat\"><b id=\"admTotCat\">"+rows.length+"</b> <span>катег.</span></div></div></div>";
 const bodyRowsHtml=rows.length?detail(rows):('<div class="sum-empty-card"><div class="sum-empty-ic">'+icDoc+'</div><div class="sum-empty-t">Начислений пока нет</div><div class="sum-empty-s">Накладные и бонусы экипажа появятся здесь после сканирования</div></div>');
  return head+prevBanner+docsHtml+addrHtml+bodyRowsHtml;
 };
 const subHdHtml=c.crew.length?('<span data-no-i18n="1">'+esc(c.crew.join(", "))+'</span>'):'<span>Водители не назначены</span>';
 const ov=document.createElement("div");ov.id="admSumOv";ov.className="ov";ov.dataset.car=code;
 const stopDocsWatch=(isCur&&typeof Adm.watchCarDocs==="function")?Adm.watchCarDocs(code):null;
 const hasCurData=(c.qty>0||c.sum>0)||Object.keys((S.CARS[code]&&S.CARS[code].docs)||{}).length>0;
 const saveH=(isCur&&!isSubAdm())?"<button type=\"button\" id=\"admSumSave\" class=\"ach-clr\""+((c.qty>0||c.sum>0)?"":" hidden")+" style=\"background:rgba(245,158,11,.18);border-color:rgba(251,191,36,.45);color:#fde047\">"+icSave+"<span>Сохранить</span></button>":"";
 const delH=(!isCur&&!isSubAdm())?"<button type=\"button\" id=\"admSumDel\" class=\"ach-clr\">"+icTrash+"<span>Удалить</span></button>":"";
 const expH="<button type=\"button\" id=\"admSumCsv\" class=\"ach-clr\" style=\"background:rgba(16,185,129,.16);border-color:rgba(52,211,153,.4);color:#6ee7b7\">"+icExcel+"<span>Excel</span></button>";
 const initHtml=build(openDocs);
 lastHtml=initHtml;
 ov.innerHTML="<div class=\"dlg ach-box\" style=\"max-width:440px;height:auto;max-height:88dvh\"><div class=\"ach-hd\"><div class=\"ach-hd-l\"><div class=\"ach-hd-ic\">"+icTruck+"</div><div><b>Экипаж <span data-no-i18n=\"1\">"+esc(code)+"</span></b><small>"+subHdHtml+"</small></div></div><div class=\"ach-acts\"><button type=\"button\" id=\"admSumX\" class=\"ach-x\">✕</button></div></div><div class=\"sum-act-bar\""+((isCur&&!hasCurData)?" hidden":"")+">"+saveH+expH+delH+"</div><div id=\"admSumB\" class=\"ach-list sum-body\">"+initHtml+"</div></div>";
 document.body.appendChild(ov);
 const close=()=>{if(stopDocsWatch)stopDocsWatch();ov.classList.remove("show");setTimeout(()=>ov.remove(),180)};
 ov._stopWatch=()=>{if(stopDocsWatch)stopDocsWatch()};
 ov._close=close;
 const saveBtn=ov.querySelector("#admSumSave");
 let _savingSum=false;
 if(saveBtn)saveBtn.onclick=async()=>{
  if(_savingSum||isSubAdm())return;
  const defMK=carPrevMonth(code,true)||admMK(new Date());
  const mk=await admPickMonth(defMK);if(!mk)return;
  if(!await ask("Сохранить итоги экипажа "+code+" за «"+monthName(mk)+"» и обнулить текущие бонусы?",{title:"Сохранение месяца",okText:"Сохранить"}))return;
  _savingSum=true;
  saveBtn.disabled=true;
  try{
   const freshSnap=await db.ref("cars/"+code).once("value");
   const freshCar=freshSnap&&typeof freshSnap.val==="function"?freshSnap.val():null;
   if(freshCar&&typeof freshCar==="object"){
    if(!S.CARS[code])S.CARS[code]={qty:{},t:0,docs:{},hist:{}};
    S.CARS[code].qty=freshCar.qty||{};
    S.CARS[code].docs=freshCar.docs||{};
    if(freshCar.hist)S.CARS[code].hist=freshCar.hist;
   }
   const cNow=parseCar(code);
   if(!cNow.rows.length){_savingSum=false;saveBtn.disabled=false;toast("Нет данных для сохранения",true);return}
   const freshDocs=(freshCar&&freshCar.docs&&typeof freshCar.docs==="object")?freshCar.docs:null;
   const docsCount=freshDocs?Object.keys(freshDocs).filter(k=>freshDocs[k]).length:0;
   const nowMs=Date.now(),id=nowMs.toString(36);
   const rec={m:mk,t:nowMs,sum:cNow.sum,qty:cNow.qty,rows:cNow.rows};
   if(docsCount>0)rec.docsCount=docsCount;
   const patch={["hist/"+id]:rec,qty:null,docs:null,t:nowMs};
   if(docsCount>0)patch["histDocs/"+id]=freshDocs;
   await db.ref("cars/"+code).update(patch);
   if(!S.CARS[code])S.CARS[code]={qty:{},t:0,docs:{},hist:{}};
   if(!S.CARS[code].hist)S.CARS[code].hist={};
   S.CARS[code].hist[id]=rec;
   if(docsCount>0){
    if(!S.CARS[code].histDocs)S.CARS[code].histDocs={};
    S.CARS[code].histDocs[id]=freshDocs;
   }
   S.CARS[code].qty={};
   S.CARS[code].docs={};
   S.CARS[code].t=nowMs;
   close();
   if(typeof Adm.draw==="function")Adm.draw();
   toast("Итоги за "+monthName(mk)+" сохранены");
  }catch(e){
   _savingSum=false;
   saveBtn.disabled=false;
   toast("Ошибка сохранения итогов",true);
  }
 };
 const csvBtn=ov.querySelector("#admSumCsv");
 if(csvBtn)csvBtn.onclick=async()=>{
  const cNow=parseCar(code),rowsNow=isCur?cNow.rows:(rec.rows||[]),totSNow=isCur?cNow.sum:(+rec.sum||0),totQNow=isCur?cNow.qty:(+rec.qty||0);
  let dObjNow=isCur?((S.CARS[code]&&S.CARS[code].docs)||null):histDocsObj;
  try{
   if(isCur&&(!dObjNow||!Object.keys(dObjNow).length)&&db){
    const s=await db.ref("cars/"+code+"/docs").once("value");
    dObjNow=(s&&typeof s.val==="function"?s.val():null)||null;
   }else if(!isCur&&histDocsState!=="loaded"&&(+rec.docsCount||0)>0&&grpKeys.length&&db){
    const merged={};
    await Promise.all(grpKeys.map(hk=>db.ref("cars/"+code+"/histDocs/"+hk).once("value").then(s=>{
     const v=(s&&typeof s.val==="function"?s.val():null)||{};
     Object.keys(v).forEach(k=>{if(v[k])merged[hk+"__"+k]=v[k]});
    }).catch(()=>{})));
    dObjNow=merged;
   }
  }catch(e){}
  exportCarDetailCsv(code,title,rowsNow,totQNow,totSNow,dObjNow);
 };
 const delBtn=ov.querySelector("#admSumDel");
 if(delBtn)delBtn.onclick=async()=>{
  const keysToDel=grpKeys.length?grpKeys:[subKey];
  const delMsg=keysToDel.length>1
   ?("Удалить все "+keysToDel.length+" сохранённых итогов за «"+title+"» у экипажа "+code+"?")
   :("Удалить сохранённый итог за «"+title+"» у экипажа "+code+"?");
  if(!await ask(delMsg,{title:"Удаление итога",okText:"Удалить",danger:true}))return;
  try{
   const patch={};
   keysToDel.forEach(hk=>{patch["hist/"+hk]=null;patch["histDocs/"+hk]=null});
   await db.ref("cars/"+code).update(patch);
   if(S.CARS[code]&&S.CARS[code].hist)keysToDel.forEach(hk=>{delete S.CARS[code].hist[hk]});
   if(S.CARS[code]&&S.CARS[code].histDocs)keysToDel.forEach(hk=>{delete S.CARS[code].histDocs[hk]});
   close();
   if(typeof Adm.draw==="function")Adm.draw();
   toast("Итог удалён");
  }catch(e){toast("Ошибка удаления",true)}
 };
 ov.querySelector("#admSumX").onclick=close;ov.onclick=e=>{if(e.target===ov)close()};
 const root=ov.querySelector("#admSumB");let flt="all",q="";
 const applyDocFilter=()=>{
  const ql=docQ.trim().toLowerCase();
  let vis=0;
  root.querySelectorAll(".sum-doc-card").forEach(el=>{
   const ok=!ql||(el.dataset.docHay||"").includes(ql);
   el.style.display=ok?"":"none";
   if(ok)vis++;
  });
  root.querySelectorAll(".adm-doc-day:not([data-addr-day])").forEach(dayEl=>{
   const hasVis=[...dayEl.querySelectorAll(".sum-doc-card")].some(c=>c.style.display!=="none");
   dayEl.style.display=hasVis?"":"none";
   if(ql&&hasVis){dayEl.classList.remove("col");const ch=dayEl.querySelector(".adm-doc-day-chv");if(ch)ch.textContent="▾"}
  });
  const emp=root.querySelector("[data-doc-empty]");
  if(emp)emp.style.display=(ql&&vis===0)?"":"none";
 };
 const applyAddrFilter=()=>{
  const ql=addrQ.trim().toLowerCase();
  let vis=0;
  root.querySelectorAll("[data-addr-card]").forEach(el=>{
   const ok=!ql||(el.dataset.addrHay||"").includes(ql);
   el.style.display=ok?"":"none";
   if(ok)vis++;
  });
  root.querySelectorAll("[data-addr-day]").forEach(dayEl=>{
   const hasVis=[...dayEl.querySelectorAll("[data-addr-card]")].some(c=>c.style.display!=="none");
   dayEl.style.display=hasVis?"":"none";
   if(ql&&hasVis){dayEl.classList.remove("col");const ch=dayEl.querySelector(".adm-doc-day-chv");if(ch)ch.textContent="▾"}
  });
  const emp=root.querySelector("[data-addr-empty]");
  if(emp)emp.style.display=(ql&&vis===0)?"":"none";
 };
 const apply=()=>{
  let gS=0,gQ=0,gC=0;
  const catStats=[];
  root.querySelectorAll(".adm-sum .sum-cat").forEach(cat=>{
   let cS=0,cQ=0,vc=0;
   cat.querySelectorAll(".sum-it").forEach(it=>{
    const mn=!q||(it.dataset.name||"").includes(q);
    let vr=0;
    it.querySelectorAll(".sum-r").forEach(r=>{
     const ok=mn&&(flt==="all"||r.dataset.zone===flt);
     r.style.display=ok?"":"none";
     if(ok){
      vr++;
      cQ+=parseFloat(r.dataset.q)||0;
      cS+=parseFloat(r.dataset.v)||0;
     }
    });
    it.style.display=vr?"":"none";
    if(vr)vc++;
   });
   cat.style.display=vc?"":"none";
   if(vc){gS+=cS;gQ+=cQ;gC++;catStats.push({cat,cS,cQ})}
  });
  catStats.forEach(({cat,cS,cQ})=>{
   const rEl=cat.querySelector(".sum-cat-r");
   const sEl=cat.querySelector(".sum-cat-s");
   const pct=gS?Math.round(cS*100/gS):0;
   if(rEl)rEl.textContent=money(cS);
   if(sEl)sEl.textContent=fm(cQ)+" шт · "+pct+"% от суммы";
  });
  const vEl=g("admTotVal"),qEl=g("admTotQty"),cEl=g("admTotCat");
  if(vEl)vEl.innerHTML=fm(gS)+" <span>"+CUR+"</span>";
  if(qEl)qEl.textContent=fm(gQ);
  if(cEl)cEl.textContent=fm(gC);
 };
 root.addEventListener("click",async e=>{
  const aDel=e.target.closest("[data-ah-day-del]");
  if(aDel){
   e.stopPropagation();
   if(isSubAdm())return;
   const day=aDel.dataset.ahDayDel;if(!day)return;
   const ok=await ask("Удалить историю адресов экипажа "+code+" за "+_ahFmtDay(day)+"?",{title:"Удаление дня",okText:"Удалить",danger:true});
   if(!ok)return;
   try{
    const crew=Object.keys(S.USERS||{}).filter(uid=>String((S.USERS[uid]&&S.USERS[uid].car)||"").trim().toUpperCase()===code);
    const ops=[db.ref("cars/"+code+"/addrHistory/"+day).remove()];
    crew.forEach(uid=>{if(S.USERS[uid]&&S.USERS[uid].addrHistory&&S.USERS[uid].addrHistory[day])ops.push(db.ref("users/"+uid+"/addrHistory/"+day).remove())});
    await Promise.all(ops);
    if(S.CARS[code]&&S.CARS[code].addrHistory)delete S.CARS[code].addrHistory[day];
    crew.forEach(uid=>{if(S.USERS[uid]&&S.USERS[uid].addrHistory)delete S.USERS[uid].addrHistory[day]});
    if(ov._refresh)ov._refresh();
    toast("День удалён из истории");
   }catch(err){toast("Ошибка удаления",true)}
   return;
  }
  const aClr=e.target.closest("[data-ah-clr]");
  if(aClr){
   e.stopPropagation();
   if(isSubAdm())return;
   const ok=await ask("Очистить всю историю адресов экипажа "+code+"?",{title:"Очистка истории",okText:"Очистить",danger:true});
   if(!ok)return;
   try{
    const crew=Object.keys(S.USERS||{}).filter(uid=>String((S.USERS[uid]&&S.USERS[uid].car)||"").trim().toUpperCase()===code);
    const ops=[db.ref("cars/"+code+"/addrHistory").remove()];
    crew.forEach(uid=>{if(S.USERS[uid]&&S.USERS[uid].addrHistory)ops.push(db.ref("users/"+uid+"/addrHistory").remove())});
    await Promise.all(ops);
    if(S.CARS[code])delete S.CARS[code].addrHistory;
    crew.forEach(uid=>{if(S.USERS[uid])delete S.USERS[uid].addrHistory});
    if(ov._refresh)ov._refresh();
    toast("История адресов очищена");
   }catch(err){toast("Ошибка удаления",true)}
   return;
  }
  const dTog=e.target.closest("[data-doc-day-tog]");if(dTog){const d=dTog.closest(".adm-doc-day");if(d){const isOpen=!d.classList.toggle("col");const ch=d.querySelector(".adm-doc-day-chv");if(ch)ch.textContent=isOpen?"▾":"▸";if(d.dataset.docDay){if(isOpen)openDocDays.add(d.dataset.docDay);else openDocDays.delete(d.dataset.docDay)}if(d.dataset.addrDay){if(isOpen)openAddrDays.add(d.dataset.addrDay);else openAddrDays.delete(d.dataset.addrDay)}}return}const ed=e.target.closest("[data-doc-edit]");if(ed){if(!isCur)return;openAdmDocEditModal(code,ed.dataset.docEdit);return}const dl=e.target.closest("[data-doc-del]");if(dl){if(!isCur)return;cancelAdmDoc(code,dl.dataset.docDel,dl);return}const fb=e.target.closest("[data-aseg] button");if(fb){flt=fb.dataset.f;root.querySelectorAll("[data-aseg] button").forEach(b=>b.classList.toggle("on",b===fb));apply();return}const tg=e.target.closest("[data-atog]");if(tg){const card=tg.closest(".sum-cat");if(card){card.classList.toggle("open");if(card.hasAttribute("data-docs-cat"))docsOpenState=card.classList.contains("open");else if(card.hasAttribute("data-addr-cat"))ahOpenState=card.classList.contains("open");else{const nm=(card.querySelector(".sum-cat-n")||{}).textContent||"";if(nm){if(card.classList.contains("open"))openSumCats.add(nm);else openSumCats.delete(nm)}}const ch=card.querySelector(".sum-chv");if(ch)ch.textContent=card.classList.contains("open")?"▾":"▸"}}});
 root.addEventListener("input",e=>{if(e.target&&e.target.matches("[data-addrsrch]")){addrQ=e.target.value;applyAddrFilter();return}if(e.target&&e.target.matches("[data-docsrch]")){docQ=e.target.value;applyDocFilter();return}if(e.target&&e.target.matches("[data-asrch]")){q=e.target.value.trim().toLowerCase();apply()}});
 ov._refresh=()=>{const nextHtml=build(docsOpenState);
  if(isCur){const cNow=parseCar(code);const actBar=ov.querySelector(".sum-act-bar");const hasData=(cNow.qty>0||cNow.sum>0)||Object.keys((S.CARS[code]&&S.CARS[code].docs)||{}).length>0;if(actBar)actBar.hidden=!hasData;if(saveBtn)saveBtn.hidden=!(cNow.qty>0||cNow.sum>0)}
  if(nextHtml===lastHtml)return;
  const st=root.scrollTop;
  const ae=document.activeElement;
  let focSel="",focPos=null;
  if(ae&&root.contains(ae)&&ae.matches&&ae.matches("[data-docsrch],[data-addrsrch],[data-asrch]")){
   if(ae.hasAttribute("data-docsrch"))focSel="[data-docsrch]";
   else if(ae.hasAttribute("data-addrsrch"))focSel="[data-addrsrch]";
   else if(ae.hasAttribute("data-asrch"))focSel="[data-asrch]";
   try{focPos=[ae.selectionStart,ae.selectionEnd]}catch(e){}
  }
  root.innerHTML=nextHtml;
  lastHtml=nextHtml;
  if(openSumCats.size)root.querySelectorAll(".adm-sum .sum-cat").forEach(cat=>{const nm=(cat.querySelector(".sum-cat-n")||{}).textContent||"";if(openSumCats.has(nm)){cat.classList.add("open");const ch=cat.querySelector(".sum-chv");if(ch)ch.textContent="▾"}});
  if(flt!=="all")root.querySelectorAll("[data-aseg] button").forEach(b=>b.classList.toggle("on",b.dataset.f===flt));
  const si=root.querySelector("[data-asrch]");if(si&&q)si.value=q;
  if(flt!=="all"||q)apply();
  if(docQ)applyDocFilter();
  if(addrQ)applyAddrFilter();
  root.scrollTop=st;
  if(focSel){const fi=root.querySelector(focSel);if(fi){try{fi.focus();if(focPos&&focPos[0]!=null)fi.setSelectionRange(focPos[0],focPos[1])}catch(e){}}}};
 if(!isCur&&histDocsState!=="loaded"&&(+rec.docsCount||0)>0){
  histDocsState="loading";
  if(ov._refresh)ov._refresh();
  Promise.all(grpKeys.map(hk=>db.ref("cars/"+code+"/histDocs/"+hk).once("value").then(s=>{
   const val=s&&s.val?s.val():null;
   if(!S.CARS[code])S.CARS[code]={qty:{},t:0,docs:{},hist:{}};
   if(!S.CARS[code].histDocs)S.CARS[code].histDocs={};
   S.CARS[code].histDocs[hk]=(val&&typeof val==="object")?val:{};
  }))).then(()=>{
   syncHistDocsFromCache();
   if(ov.isConnected&&ov._refresh)ov._refresh();
  }).catch(()=>{
   histDocsState="error";
   if(ov.isConnected&&ov._refresh)ov._refresh();
  });
 }
 if(isCur&&code!=="ADMIN"){
  try{
   db.ref("cars/"+code+"/addrHistory").once("value").then(snap=>{
    const val=snap&&snap.val?snap.val():null;
    if(!S.CARS[code])S.CARS[code]={qty:{},t:0,docs:{},hist:{}};
    if(val&&typeof val==="object")S.CARS[code].addrHistory=val;
    else delete S.CARS[code].addrHistory;
    if(ov.isConnected&&ov._refresh)ov._refresh();
    if(!isSubAdm())migrateCarAddrHist(code);
   }).catch(()=>{});
  }catch(e){}
 }
 if(openDocs)ov.classList.add("show");else requestAnimationFrame(()=>ov.classList.add("show"));
}
function drawTotals(){
 const CL=allCars(),carList=getCarsList();if(S.SEL!=="all"&&!carList.includes(S.SEL)&&!isArchivedCar(S.SEL))S.SEL="all";
 const curSelLabel=S.SEL==="all"?"Все экипажи":(S.SEL==="ADMIN"?"Админ":"Экипаж "+S.SEL+(isArchivedCar(S.SEL)?" (Архив)":""));
 const icTruck="<svg width=\"15\" height=\"15\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M10 17h4V5H2v12h3\"/><path d=\"M14 9h4l4 4v4h-3\"/><circle cx=\"7.5\" cy=\"17.5\" r=\"2.5\"/><circle cx=\"17.5\" cy=\"17.5\" r=\"2.5\"/></svg>";
 const icDl="<svg width=\"15\" height=\"15\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\"/><polyline points=\"7 10 12 15 17 10\"/><line x1=\"12\" y1=\"15\" x2=\"12\" y2=\"3\"/></svg>";
 const icAdd="<svg width=\"18\" height=\"18\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.4\" stroke-linecap=\"round\"><path d=\"M12 5v14M5 12h14\"/></svg>";
 const icEd="<svg width=\"13\" height=\"13\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 20h9\"/><path d=\"M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z\"/></svg>";
 const icArch="<svg width=\"13\" height=\"13\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"2\" y=\"4\" width=\"20\" height=\"5\" rx=\"1\"/><path d=\"M4 9v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9\"/><path d=\"M10 13h4\"/></svg>";
 const icRest="<svg width=\"13\" height=\"13\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 12a9 9 0 1 0 3-6.7L3 8\"/><path d=\"M3 3v5h5\"/></svg>";
 const icDel="<svg width=\"13\" height=\"13\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><polyline points=\"3 6 5 6 21 6\"/><path d=\"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2\"/></svg>";
 let h="<div class=\"tot-sel-row\"><button type=\"button\" class=\"sel-btn\" data-act=\"opensel\"><span class=\"sel-btn-l\"><span class=\"sel-ic\">"+icTruck+"</span><span class=\"sel-btn-t\">"+esc(curSelLabel)+"</span></span><svg class=\"sel-chev\" width=\"18\" height=\"18\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"m6 9 6 6 6-6\"/></svg></button>"+(!isSubAdm()?"<button type=\"button\" class=\"tot-add-btn\" data-act=\"crew-add\" aria-label=\"Добавить экипаж\" title=\"Добавить экипаж\">"+icAdd+"</button>":"")+"</div>";
 const badge=cd=>cd==="ADMIN"?"<span style=\"min-width:36px;height:34px;padding:0 6px;border-radius:11px;background:linear-gradient(135deg,rgba(167,139,250,.24),rgba(124,58,237,.12));border:1px solid rgba(167,139,250,.5);color:#c4b5fd;font-weight:800;font-size:12px;display:flex;align-items:center;justify-content:center;flex-shrink:0\">🛡️</span>":"<span data-no-i18n=\"1\" style=\"min-width:36px;height:34px;padding:0 6px;border-radius:11px;background:rgba(16,185,129,.16);border:1px solid rgba(52,211,153,.35);color:#6ee7b7;font-weight:800;font-size:13px;display:flex;align-items:center;justify-content:center;flex-shrink:0\">"+esc(cd)+"</span>";
 if(S.SEL==="all"){
  const curList=CL.filter(c=>(c.code!=="ADMIN"&&(c.qty>0||c.sum>0||c.crew.length>0))||(c.code==="ADMIN"&&(c.qty>0||c.sum>0))).sort((a,b)=>b.sum-a.sum);
  const sum=curList.reduce((a,x)=>a+x.sum,0),qty=curList.reduce((a,x)=>a+x.qty,0);
  const prevCars=curList.map(x=>({code:x.code,pm:carPrevMonth(x.code,x.qty>0||x.sum>0)})).filter(x=>x.pm);
  if(prevCars.length){
   h+="<div style=\"margin-bottom:10px;padding:10px 12px;border-radius:14px;background:rgba(245,158,11,.13);border:1px solid rgba(251,191,36,.38);color:#fde047;font-size:12.5px;line-height:1.45\">⚠️ <b>Несохранённые бонусы с прошлого месяца:</b> "+prevCars.map(x=>"<span data-no-i18n=\"1\" style=\"font-weight:800;text-decoration:underline;cursor:pointer\" data-act=\"open-car-sum\" data-id=\""+esc(x.code)+"\" data-sub=\"cur\">"+esc(x.code)+"</span> ("+esc(monthName(x.pm))+")").join(", ")+"</div>";
  }
  const wObj=(S.ATT&&S.ATT.workers)||{};
  const displayList=!isSubAdm()?CL.filter(c=>c.code!=="ADMIN"||c.qty>0||c.sum>0).sort((a,b)=>(b.sum-a.sum)||((b.crew.length>0)-(a.crew.length>0))):curList;
  h+="<div class=\"tot-hero\"><div class=\"tot-hero-l\"><div class=\"tot-hero-lbl\">Текущий месяц</div><div class=\"tot-hero-val\">"+fm(sum)+" <span>"+CUR+"</span></div><div class=\"tot-hero-sub\">"+fm(qty)+" шт · "+displayList.length+" экип.</div></div>"+(curList.length?"<button type=\"button\" class=\"tot-xl-btn\" data-act=\"csvcur\">"+icDl+"<span>Excel</span></button>":"")+"</div>";
  if(displayList.length){h+="<div class=\"sec\">Экипажи ("+displayList.length+")</div><div class=\"ios-grp-list\">"+displayList.map(x=>{const dc=Object.keys((S.CARS[x.code]&&S.CARS[x.code].docs)||{}).length,pm=carPrevMonth(x.code,x.qty>0||x.sum>0),pmTag=pm?"<span style=\"display:inline-flex;align-items:center;gap:3px;margin-left:4px;padding:1px 6px;border-radius:99px;background:rgba(245,158,11,.16);border:1px solid rgba(251,191,36,.42);color:#fde047;font-size:10px;font-weight:700\">⚠️ "+esc(monthName(pm))+"</span>":"",offLbl=x.code!=="ADMIN"?getCrewOffLbl(x.code):"",note=(S.CREWS_META&&S.CREWS_META[x.code]&&S.CREWS_META[x.code].note)||"",manDrvs=x.code!=="ADMIN"?Object.keys(wObj).map(k=>wObj[k]).filter(w=>w&&w.name&&String(w.car||"").toUpperCase()===x.code).map(w=>String(w.name).trim()):[],allMems=[...x.crew,...manDrvs],subParts=[];if(x.qty>0||dc>0)subParts.push("<span>"+fm(x.qty)+" шт</span>"+(dc?" · "+dc+" док.":""));if(allMems.length)subParts.push("<span data-no-i18n=\"1\">"+esc(allMems.join(", "))+"</span>");else if(x.code!=="ADMIN")subParts.push("Свободен");const actsHtml=(!isSubAdm()&&x.code!=="ADMIN")?"<div class=\"crew-tot-acts\"><button type=\"button\" class=\"crew-tot-btn ed\" data-act=\"crew-edit\" data-code=\""+esc(x.code)+"\" aria-label=\"Настроить\">"+icEd+"</button><button type=\"button\" class=\"crew-tot-btn ar\" data-act=\"crew-arch\" data-code=\""+esc(x.code)+"\" aria-label=\"В архив\">"+icArch+"</button></div>":"";return"<div class=\"st-row crew-tot-row\" data-act=\"open-car-sum\" data-id=\""+esc(x.code)+"\" data-sub=\"cur\"><div style=\"display:flex;align-items:center;gap:9px;min-width:0;flex:1\">"+badge(x.code)+"<div style=\"min-width:0;flex:1\"><div class=\"st-nm\" style=\"display:flex;align-items:center;gap:5px;flex-wrap:wrap\"><span>Экипаж</span> <span data-no-i18n=\"1\">"+esc(x.code)+"</span>"+(offLbl?"<span class=\"cmg-off\">"+esc(offLbl)+"</span>":"")+pmTag+"</div>"+(note?"<div class=\"cmg-note\" data-no-i18n=\"1\">"+esc(note)+"</div>":"")+"<div class=\"st-qt\">"+subParts.join(" · ")+"</div></div></div><div class=\"crew-tot-r\"><span class=\"tot-sum"+(x.sum>0?"":" zero")+"\">"+money(x.sum)+"</span>"+actsHtml+"</div></div>"}).join("")+"</div>"}
  const ms=aggCarMonths(allCars(true));h+="<div class=\"sec\">Архив сохранённых месяцев ("+ms.length+")</div>";
  if(!ms.length)h+="<div class=\"empty-box\">"+(S._carsHistLoading?"Загрузка архивов...":"Сохранённых итогов по экипажам пока нет.")+"</div>";
  else h+="<div class=\"ios-grp-list\">"+ms.map(x=>{const key="all|"+x.m,op=!!S.OPEN[key];return"<div class=\"mr col\" data-act=\"month\" data-key=\""+esc(key)+"\"><div class=\"mrt\"><div class=\"rm\"><div class=\"rt\">"+esc(monthName(x.m))+"</div><div class=\"rs\"><span>"+fm(x.qty)+" шт</span> · <span>машин: "+x.cars.length+"</span></div></div><div class=\"rv\">"+money(x.sum)+"</div><span class=\"ar\">"+(op?"▾":"▸")+"</span></div>"+(op?"<div class=\"dt\">"+x.cars.map(cv=>"<div class=\"st-row\" data-act=\"open-car-month\" data-id=\""+esc(cv.code)+"\" data-m=\""+esc(x.m)+"\"><div style=\"display:flex;align-items:center;gap:10px;min-width:0\">"+badge(cv.code)+"<div style=\"min-width:0\"><div class=\"st-nm\" style=\"display:flex;align-items:center;gap:6px\"><span>Экипаж</span> <span data-no-i18n=\"1\">"+esc(cv.code)+"</span>"+(isArchivedCar(cv.code)?"<span class=\"cmg-arch-bdg\">Архив</span>":"")+"</div><div class=\"st-qt\"><span>"+fm(cv.qty)+" шт</span>"+(cv.crew&&cv.crew.length?" · <span data-no-i18n=\"1\">"+esc(cv.crew.join(", "))+"</span>":"")+"</div></div></div><div class=\"rv\" style=\"font-size:13.5px\">"+money(cv.sum)+"<span class=\"rv-chev\">›</span></div></div>").join("")+"<button type=\"button\" class=\"cp-btn\" style=\"background:rgba(56,189,248,.16);border-color:rgba(56,189,248,.4);color:#7dd3fc\" data-act=\"csvmonth\" data-m=\""+esc(x.m)+"\">"+icDl+"<span>Скачать Excel за "+esc(monthName(x.m))+"</span></button></div>":"")+"</div>"}).join("")+"</div>";
  const archCrews=!isSubAdm()?(S.ARCHIVED_CREWS||[]):[];
  if(archCrews.length){
   const aOp=!!S.OPEN["arch_crews"];
   const aCards=archCrews.map(x=>{const cd=x.code,ci=parseCar(cd),hc=Object.keys(ci.hist||{}).filter(k=>ci.hist[k]).length,ds=x.archivedAt?new Date(x.archivedAt).toLocaleDateString("ru-RU"):"",mp=[];if(ci.sum>0||ci.qty>0)mp.push("<span>"+money(ci.sum)+"</span> · <span style=\"color:#94a3b8\">"+fm(ci.qty)+" шт</span>");if(hc>0)mp.push("<span style=\"color:#94a3b8\">Месяцев: "+hc+"</span>");return"<div class=\"cmg-card cmg-arch\"><div class=\"cmg-card-l\"><span class=\"cmg-code\" data-no-i18n=\"1\">"+esc(cd)+"</span><div class=\"cmg-info\"><div class=\"cmg-top\"><span class=\"cmg-nm\"><span>Экипаж</span> <span data-no-i18n=\"1\">"+esc(cd)+"</span></span><span class=\"cmg-arch-bdg\">Архив</span></div>"+(x.note?"<div class=\"cmg-note\" data-no-i18n=\"1\">"+esc(x.note)+"</div>":"")+(ds?"<div class=\"cmg-sub\">В архиве с "+esc(ds)+"</div>":"")+(mp.length?"<div class=\"cmg-meta\">"+mp.join(" · ")+"</div>":"")+"</div></div><div class=\"cmg-acts\"><button type=\"button\" class=\"cmg-act rs\" data-act=\"crew-restore\" data-code=\""+esc(cd)+"\" aria-label=\"Восстановить\">"+icRest+"</button><button type=\"button\" class=\"cmg-act dl\" data-act=\"crew-del-arch\" data-code=\""+esc(cd)+"\" aria-label=\"Удалить навсегда\">"+icDel+"</button></div></div>"}).join("");
   h+="<div class=\"tot-arch-wrap\"><div class=\"tot-arch-hd\" data-act=\"crew-arch-tog\"><div class=\"tot-arch-l\"><span>Архив экипажей</span><span class=\"tot-arch-cnt\" data-no-i18n=\"1\">"+archCrews.length+"</span></div><span class=\"ar\">"+(aOp?"▾":"▸")+"</span></div>"+(aOp?"<div class=\"tot-arch-body\">"+aCards+"</div>":"")+"</div>";
  }
 }else{
  const c=parseCar(S.SEL);
  const curDocsCount=Object.keys((S.CARS[S.SEL]&&S.CARS[S.SEL].docs)||{}).length;
  const singlePrevMK=carPrevMonth(S.SEL,c.qty>0||c.sum>0);
  if(singlePrevMK){
   h+="<div style=\"margin-bottom:10px;padding:10px 12px;border-radius:14px;background:rgba(245,158,11,.13);border:1px solid rgba(251,191,36,.38);color:#fde047;font-size:12.5px;line-height:1.45;cursor:pointer\" data-act=\"subopen\" data-sub=\"cur\">⚠️ <b>Бонусы с прошлого месяца (<span data-no-i18n=\"1\">"+esc(monthName(singlePrevMK))+"</span>).</b> Нажмите, чтобы проверить и сохранить итоги.</div>";
  }
  h+="<div class=\"sum-dash sum-dash-btn\" data-act=\"subopen\" data-sub=\"cur\"><div class=\"sum-lbl\">Текущий месяц · открыть ›</div><div class=\"sum-top\"><div><div class=\"sum-val\">"+fm(c.sum)+" <span>"+CUR+"</span></div><div style=\"font-size:12px;color:#8b9bb4;margin-top:4px\">"+(c.crew.length?"<span>Экипаж</span>: <span data-no-i18n=\"1\">"+esc(c.crew.join(", "))+"</span>":"<span>Экипаж не назначен</span>")+"</div></div><div class=\"sum-kpis\"><div class=\"sum-kpi\"><b>"+fm(c.qty)+"</b><span>штук</span></div>"+(curDocsCount?"<div class=\"sum-kpi\"><b style=\"color:#fde047\">"+curDocsCount+"</b><span>записей</span></div>":"")+"</div></div>"+(c.qty>0||c.sum>0||curDocsCount>0?"<button type=\"button\" class=\"cp-btn\" style=\"margin-top:12px;background:rgba(56,189,248,.16);border-color:rgba(56,189,248,.4);color:#7dd3fc\" data-act=\"csv-single-cur\" data-car=\""+esc(S.SEL)+"\">"+icDl+"<span>Открыть таблицу / Excel</span></button>":"")+"</div><div class=\"sec\">Сохранённые итоги</div>";
  const ks=Object.keys(c.hist).filter(k=>c.hist[k]).sort((a,b)=>{const x=c.hist[a],y=c.hist[b];return(y.m||"")<(x.m||"")?-1:(y.m||"")>(x.m||"")?1:(y.t||0)-(x.t||0)});
  if(!ks.length)h+="<div class=\"empty-box\">"+(S._carsHistLoading?"Загрузка архивов...":("У экипажа "+esc(S.SEL)+" нет сохранённых итогов."))+"</div>";
  h+=ks.map(k=>{const x=c.hist[k];const dc=+x.docsCount||0;const dBtn=!isSubAdm()?"<button type=\"button\" class=\"xb\" data-act=\"del-car-hist\" data-car=\""+esc(S.SEL)+"\" data-hk=\""+esc(k)+"\" aria-label=\"Удалить\">✕</button>":"";return"<div class=\"mr\" style=\"cursor:pointer\" data-act=\"subopen\" data-sub=\""+esc(k)+"\"><div class=\"rm\"><div class=\"rt\">"+esc(monthName(x.m))+"</div><div class=\"rs\"><span>"+fm(x.qty)+" шт</span>"+(dc?" · "+dc+" док.":"")+" · <span>сохранено</span> <span>"+esc(ago(x.t))+"</span></div></div><div class=\"rv\">"+money(x.sum)+"</div>"+dBtn+"<span class=\"ar\">›</span></div>"}).join("");
 }
 g("view").innerHTML=h;
}
 
 async function migrateDevToCar(uid, carCode){
  if(isSubAdm() || !uid || !carCode || !S.USERS[uid]) return false;
  const u = S.USERS[uid];
  let raw = [];
  try { raw = JSON.parse(u.bonRaw || "[]"); } catch(e){}
  const qtyDelta = {};
  if (Array.isArray(raw)) {
   raw.forEach(c => {
    if (!c || !Array.isArray(c.subs)) return;
    c.subs.forEach(sub => {
     const q1 = +sub.qty || 0, q2 = sub.one ? 0 : (+sub.qty2 || 0);
     const k1 = c.pk + "_" + sub.sk, k2 = k1 + "_2";
     if (q1 > 0) qtyDelta[k1] = (qtyDelta[k1] || 0) + q1;
     if (q2 > 0) qtyDelta[k2] = (qtyDelta[k2] || 0) + q2;
    });
   });
  }
  let histObj = {};
  try { histObj = JSON.parse(u.hist || "{}"); } catch(e){}
  const hasQty = Object.keys(qtyDelta).length > 0;
  const hasHist = histObj && typeof histObj === "object" && Object.keys(histObj).length > 0;
  if (!hasQty && !hasHist) return false;
  if (hasQty) {
   await db.ref("cars/" + carCode + "/qty").transaction(cur => {
    const next = (cur && typeof cur === "object") ? Object.assign({}, cur) : {};
    Object.keys(qtyDelta).forEach(k => { next[k] = (+next[k] || 0) + qtyDelta[k]; });
    return next;
   });
   await db.ref("cars/" + carCode + "/t").set(Date.now());
  }
  if (hasHist) {
   await db.ref("cars/" + carCode + "/hist").update(histObj);
   if (S.CARS[carCode]) S.CARS[carCode].hist = Object.assign({}, S.CARS[carCode].hist || {}, histObj);
   if (S._carsHistAt) delete S._carsHistAt[carCode];
  }
  await db.ref("users/" + uid).update({ bonRaw: "[]", cur: JSON.stringify({ sum: 0, qty: 0, cats: [] }), hist: "{}" });
  return true;
 }


 const _tarState={draft:null,savedSnap:null,q:"",onlyMod:false,openCats:{}};
 const _tarParsePrice=v=>{
  const str=String(v==null?"":v).trim();
  if(!/^\d+$/.test(str))return null;
  const n=parseInt(str,10);
  return Number.isFinite(n)&&n>=0&&n<=1000000?n:null;
 };
 const _tarIsDiffFromDef=d=>d.p1!==d.defP1||(!d.one&&d.p2!==d.defP2);
 function _tarEnsureDraft(){
  if(_tarState.draft&&_tarState.savedSnap)return;
  const cats=EB_CAT.CATEGORIES||[],defs=EB_CAT.DEFAULT_TARIFFS||{};
  const draft={},savedSnap={};
  cats.forEach(c=>{
   c.subs.forEach(s=>{
    const code=c.pk+"_"+s.sk;
    const def=defs[code]||{p1:s.p1,p2:s.one?s.p1:s.p2,one:!!s.one};
    const cur=typeof EB_CAT.getTariff==="function"?EB_CAT.getTariff(code):{p1:s.p1,p2:s.one?s.p1:s.p2,one:!!s.one};
    draft[code]={p1:cur.p1,p2:def.one?cur.p1:cur.p2,one:def.one,defP1:def.p1,defP2:def.p2,raw1:String(cur.p1),raw2:String(def.one?cur.p1:cur.p2)};
    savedSnap[code]={p1:cur.p1,p2:def.one?cur.p1:cur.p2};
   });
  });
  _tarState.draft=draft;_tarState.savedSnap=savedSnap;
 }
 function _tarDirtyCodes(){
  if(!_tarState.draft||!_tarState.savedSnap)return[];
  return Object.keys(_tarState.draft).filter(cd=>{
   const d=_tarState.draft[cd],sv=_tarState.savedSnap[cd];
   const p1=_tarParsePrice(d.raw1),p2=d.one?p1:_tarParsePrice(d.raw2);
   if(p1===null||p2===null)return true;
   return p1!==sv.p1||(!d.one&&p2!==sv.p2);
  });
 }
 function hasUnsavedTariffs(){return _tarDirtyCodes().length>0}
 function resetTariffsDraft(){_tarState.draft=null;_tarState.savedSnap=null}

 function drawTariffs(){
  _tarEnsureDraft();
  const cats=EB_CAT.CATEGORIES||[];
  const furnNm=EB_CAT.furnitureName||nm;
  const icoMap=EB_CAT.ICO||{};
  const draft=_tarState.draft,savedSnap=_tarState.savedSnap;

  const icSrch="<svg width=\"14\" height=\"14\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\"><circle cx=\"11\" cy=\"11\" r=\"7\"/><path d=\"m20 20-3.5-3.5\"/></svg>";
  g("view").innerHTML="<div class=\"tot-hero\"><div class=\"tot-hero-l\"><div class=\"tot-hero-lbl\">Тарифы бонусов</div><div class=\"tot-hero-val\" style=\"font-size:17px\"><span data-no-i18n=\"1\" style=\"color:#fff;font-weight:800\">"+Object.keys(draft).length+"</span> <span>поз.</span> · <b id=\"tarModKpi\" style=\"color:#fde047\" data-no-i18n=\"1\">0</b> <span>изм.</span></div><div class=\"tot-hero-sub\" id=\"tarSub\"></div></div></div>"
   +"<div class=\"tar-ctrl\">"
   +"<div class=\"tar-srch\"><span class=\"tar-srch-ic\">"+icSrch+"</span><input id=\"tarQ\" type=\"search\" placeholder=\"Поиск...\" value=\""+esc(_tarState.q)+"\"><button type=\"button\" id=\"tarQClr\" class=\"tar-srch-clr\""+(_tarState.q?"":" hidden")+">✕</button></div>"
   +"<button type=\"button\" id=\"tarOnlyBtn\" class=\"tar-flt-btn\">Только изм.</button>"
   +"</div>"
   +"<div id=\"tarList\" class=\"tar-list\"></div>"
   +"<div class=\"tar-foot\">"
   +"<div class=\"tar-foot-acts\">"
   +"<button type=\"button\" id=\"tarResetAll\" class=\"tar-rst-btn\">↺ Сбросить всё</button>"
   +"<button type=\"button\" id=\"tarSaveBtn\" class=\"tar-save-btn\">Сохранить тарифы</button>"
   +"</div></div>";

  const getInvalidCodes=()=>Object.keys(draft).filter(cd=>{
   const d=draft[cd];
   return _tarParsePrice(d.raw1)===null||(!d.one&&_tarParsePrice(d.raw2)===null);
  });

  const updHeader=()=>{
   const customCnt=Object.keys(draft).filter(cd=>_tarIsDiffFromDef(draft[cd])).length;
   const dirtyCnt=_tarDirtyCodes().length;
   const invCnt=getInvalidCodes().length;
   const sub=g("tarSub");
   if(sub)sub.textContent=customCnt?("Изменено от базовых: "+customCnt+" из "+Object.keys(draft).length):"Все позиции по базовому тарифу";
   const mk=g("tarModKpi");if(mk)mk.textContent=String(customCnt);
   const ob=g("tarOnlyBtn");
   if(ob){
    ob.classList.toggle("on",_tarState.onlyMod);
    ob.textContent=customCnt?("Изменённые ("+customCnt+")"):"Только изменённые";
   }
   const sb=g("tarSaveBtn");
   if(sb){
    sb.disabled=invCnt>0||dirtyCnt===0;
    sb.textContent=invCnt>0?"Проверьте цены":(dirtyCnt>0?("Сохранить ("+dirtyCnt+")"):"Нет изменений");
   }
   const rb=g("tarResetAll");
   if(rb)rb.disabled=customCnt===0;
  };

  const renderList=()=>{
   const box=g("tarList");if(!box)return;
   const ql=_tarState.q.trim().toLowerCase();
   let html="",shown=0;
   cats.forEach(c=>{
    const cLabel=furnNm(c.hy);
    const cMatch=!ql||cLabel.toLowerCase().includes(ql)||c.ru.toLowerCase().includes(ql)||c.hy.toLowerCase().includes(ql)||c.en.toLowerCase().includes(ql);
    const matchedSubs=[];
    let catModCnt=0;
    c.subs.forEach(s=>{
     const code=c.pk+"_"+s.sk,d=draft[code];
     const sLabel=furnNm(s.hy);
     const mod=_tarIsDiffFromDef(d);
     if(_tarState.onlyMod&&!mod)return;
     const sMatch=cMatch||sLabel.toLowerCase().includes(ql)||s.ru.toLowerCase().includes(ql)||s.hy.toLowerCase().includes(ql)||s.en.toLowerCase().includes(ql)||(s.ocrRu||"").toLowerCase().includes(ql);
     if(!sMatch)return;
     shown++;
     if(mod)catModCnt++;
     matchedSubs.push({s,code,d,sLabel,mod});
    });
    if(!matchedSubs.length)return;
    const isOpen=!!(ql||_tarState.onlyMod||_tarState.openCats[c.pk]);
    let bodyHtml="";
    if(isOpen){
     bodyHtml="<div class=\"tar-cat-body\">"+matchedSubs.map(({code,d,sLabel,mod})=>{
      const bad1=_tarParsePrice(d.raw1)===null;
      const bad2=!d.one&&_tarParsePrice(d.raw2)===null;
      const defHint=mod?("<div class=\"tar-def\">База: <span data-no-i18n=\"1\">"+fm(d.defP1)+(d.one?"":(" / "+fm(d.defP2)))+" "+CUR+"</span></div>"):"";
      const rstBtn=mod?("<button type=\"button\" class=\"tar-row-rst\" data-rst=\""+esc(code)+"\" title=\"Вернуть базовый тариф\">↺</button>"):"";
      const inp2=d.one
       ?"<div class=\"tar-fix-tag\">Единый тариф</div>"
       :("<label class=\"tar-fld\"><span>Район</span><input type=\"number\" inputmode=\"numeric\" min=\"0\" max=\"1000000\" step=\"10\" class=\"tar-inp"+(bad2?" bad":"")+"\" data-cd=\""+esc(code)+"\" data-z=\"2\" value=\""+esc(d.raw2)+"\"></label>");
      return "<div class=\"tar-row"+(mod?" mod":"")+"\" data-tar-row=\""+esc(code)+"\">"
       +"<div class=\"tar-row-top\"><div class=\"tar-row-nm\"><b>"+esc(sLabel)+"</b>"+(mod?"<span class=\"tar-mod-dot\">изм.</span>":"")+defHint+"</div>"+rstBtn+"</div>"
       +"<div class=\"tar-inputs\">"
       +"<label class=\"tar-fld\"><span>"+(d.one?"Тариф":"Город")+"</span><input type=\"number\" inputmode=\"numeric\" min=\"0\" max=\"1000000\" step=\"10\" class=\"tar-inp"+(bad1?" bad":"")+"\" data-cd=\""+esc(code)+"\" data-z=\"1\" value=\""+esc(d.raw1)+"\"></label>"
       +inp2+"</div></div>";
     }).join("")+"</div>";
    }
    const modBdg=catModCnt?"<span class=\"tar-cat-mod\"><span>изм.</span> <span data-no-i18n=\"1\">"+catModCnt+"</span></span>":"";
    html+="<div class=\"tar-cat"+(isOpen?" open":"")+(catModCnt?" has-mod":"")+"\" data-cat-box=\""+esc(c.pk)+"\">"
     +"<button type=\"button\" class=\"tar-cat-hd\" data-tar-cat=\""+esc(c.pk)+"\">"
     +"<span class=\"tar-cat-l\"><span class=\"tar-cat-ic\">"+(icoMap[c.pk]||"📦")+"</span><span class=\"tar-cat-nm\">"+esc(cLabel)+"</span></span>"
     +"<span class=\"tar-cat-r\">"+modBdg+"<span class=\"tar-cat-cnt\" data-no-i18n=\"1\">"+matchedSubs.length+"</span><span class=\"tar-cat-ar\">"+(isOpen?"▾":"▸")+"</span></span>"
     +"</button>"+bodyHtml+"</div>";
   });
   if(!shown){
    box.innerHTML="<div class=\"mut\" style=\"text-align:center;padding:28px 12px\">"+(_tarState.onlyMod?"Изменённых тарифов нет":"Ничего не найдено")+"</div>";
   }else{
    box.innerHTML=html;
   }
   updHeader();
  };

  const qInp=g("tarQ"),qClr=g("tarQClr");
  if(qInp)qInp.oninput=e=>{_tarState.q=e.target.value||"";if(qClr)qClr.hidden=!_tarState.q;renderList()};
  if(qClr)qClr.onclick=()=>{_tarState.q="";if(qInp)qInp.value="";qClr.hidden=true;renderList();if(qInp)qInp.focus()};
  const onlyB=g("tarOnlyBtn");
  if(onlyB)onlyB.onclick=()=>{_tarState.onlyMod=!_tarState.onlyMod;renderList()};

  const listEl=g("tarList");
  if(listEl){
   listEl.addEventListener("input",e=>{
    const inp=e.target.closest(".tar-inp");if(!inp)return;
    const cd=inp.dataset.cd,z=inp.dataset.z,d=draft[cd];if(!d)return;
    const val=inp.value;
    if(z==="1")d.raw1=val;else d.raw2=val;
    const p1=_tarParsePrice(d.raw1),p2=d.one?p1:_tarParsePrice(d.raw2);
    if(p1!==null)d.p1=p1;
    if(p2!==null)d.p2=p2;
    inp.classList.toggle("bad",(z==="1"?p1:p2)===null);
    const row=inp.closest(".tar-row");
    if(row)row.classList.toggle("mod",_tarIsDiffFromDef(d));
    updHeader();
   });
   listEl.addEventListener("click",e=>{
    const catBtn=e.target.closest("[data-tar-cat]");
    if(catBtn){
     const pk=catBtn.dataset.tarCat;
     if(pk&&!_tarState.q.trim()&&!_tarState.onlyMod){_tarState.openCats[pk]=!_tarState.openCats[pk];renderList()}
     return;
    }
    const rb=e.target.closest("[data-rst]");if(!rb)return;
    const cd=rb.dataset.rst,d=draft[cd];if(!d)return;
    d.p1=d.defP1;d.p2=d.defP2;d.raw1=String(d.defP1);d.raw2=String(d.defP2);
    renderList();
   });
  }

  const rstAllB=g("tarResetAll");
  if(rstAllB)rstAllB.onclick=async()=>{
   const ok=await ask("Сбросить все тарифы в редакторе к заводским значениям? После этого нажмите «Сохранить», чтобы применить для всех.",{title:"Сброс тарифов",okText:"Сбросить",danger:true});
   if(!ok)return;
   Object.keys(draft).forEach(cd=>{const d=draft[cd];d.p1=d.defP1;d.p2=d.defP2;d.raw1=String(d.defP1);d.raw2=String(d.defP2)});
   renderList();
  };

  const saveB=g("tarSaveBtn");
  if(saveB)saveB.onclick=async()=>{
   const inv=getInvalidCodes();
   if(inv.length){toast("Введите корректные целые цены (от 0 до 1 000 000)",true);return}
   const dirty=_tarDirtyCodes();
   if(!dirty.length){toast("Изменений нет");return}
   const previewLines=dirty.slice(0,5).map(cd=>{
    const d=draft[cd],sv=savedSnap[cd];
    const label=(EB_CAT.OCR_CAT_NAMES&&EB_CAT.OCR_CAT_NAMES[cd])||cd;
    return "• "+label+": "+fm(sv.p1)+(d.one?"":("/"+fm(sv.p2)))+" → "+fm(d.p1)+(d.one?"":("/"+fm(d.p2)))+" "+CUR;
   });
   if(dirty.length>5)previewLines.push("... и ещё "+(dirty.length-5));
   const ok=await ask("Сохранить новые тарифы ("+dirty.length+" поз.) для всех устройств?\n\n"+previewLines.join("\n"),{title:"Сохранение тарифов",okText:"Сохранить",danger:false});
   if(!ok)return;
   saveB.disabled=true;saveB.textContent="Сохранение...";
   try{
    const tarRef=db.ref("config/tariffs");
    await tarRef.once("value").catch(()=>null);
    const tr=await tarRef.transaction(cur=>{
     const base=(cur&&typeof cur==="object")?Object.assign({},cur):{};
     dirty.forEach(cd=>{
      const d=draft[cd];
      if(!d)return;
      const p1=_tarParsePrice(d.raw1),p2=d.one?p1:_tarParsePrice(d.raw2);
      if(p1===null||p2===null)return;
      if(d.one){
       if(p1!==d.defP1)base[cd]={p1:p1};
       else delete base[cd];
      }else{
       if(p1!==d.defP1||p2!==d.defP2)base[cd]={p1:p1,p2:p2};
       else delete base[cd];
      }
     });
     const cleaned=typeof EB_CAT.sanitizeTariffsMap==="function"?EB_CAT.sanitizeTariffsMap(base):base;
     return Object.keys(cleaned).length?cleaned:null;
    });
    const finalMap=(tr&&tr.snapshot&&tr.snapshot.val())||{};
    S.TARIFFS=finalMap;
    if(typeof EB_CAT.applyTariffs==="function")EB_CAT.applyTariffs(finalMap);
    Object.keys(draft).forEach(cd=>{
     const d=draft[cd];
     const curT=typeof EB_CAT.getTariff==="function"?EB_CAT.getTariff(cd):{p1:d.p1,p2:d.p2};
     d.p1=curT.p1;d.p2=d.one?curT.p1:curT.p2;
     d.raw1=String(d.p1);d.raw2=String(d.p2);
     savedSnap[cd]={p1:d.p1,p2:d.p2};
    });
    logSubAct("sys","tariffs_save","Обновлены тарифы бонусов",previewLines.join("; ").slice(0,220));
    toast("Тарифы обновлены для всех устройств");
    renderList();
    const b=g("tarTabBdg");
    if(b){const n=typeof EB_CAT.getCustomTariffsCount==="function"?EB_CAT.getCustomTariffsCount():0;b.hidden=!n;b.textContent=n>99?"99+":String(n)}
   }catch(err){
    toast("Ошибка сохранения тарифов (проверьте правила Firebase)",true);
    updHeader();
   }
  };

  renderList();
 }

 function openTariffsModal(){
  S.TAB="tariffs";
  if(Adm.draw)Adm.draw();
 }

 function _ahPad2(n){return n<10?"0"+n:String(n)}
 function _ahDayKey(ts){const d=new Date(typeof ts==="number"&&Number.isFinite(ts)?ts:Date.now());return d.getFullYear()+"-"+_ahPad2(d.getMonth()+1)+"-"+_ahPad2(d.getDate())}
 function _ahNormN(t){return String(t||"").toLowerCase().replace(/\s+/g," ").trim()}
 function _ahNear(a,b){return typeof a.lat==="number"&&Number.isFinite(a.lat)&&typeof a.lon==="number"&&Number.isFinite(a.lon)&&typeof b.lat==="number"&&Number.isFinite(b.lat)&&typeof b.lon==="number"&&Number.isFinite(b.lon)&&Math.hypot((a.lat-b.lat)*111000,(a.lon-b.lon)*85000)<35}
 function _ahFmtDay(day){
  const now=Date.now(),t=_ahDayKey(now),y=_ahDayKey(now-86400000);
  if(day===t)return "Сегодня";
  if(day===y)return "Вчера";
  const p=String(day||"").split("-");
  return p.length===3?p[2]+"."+p[1]+"."+p[0]:day;
 }
 function _ahFmtTime(ts){const d=new Date(ts);return _ahPad2(d.getHours())+":"+_ahPad2(d.getMinutes())}
 function _ahMergeSource(out,src,fallbackBy,fallbackUid){
  if(!src||typeof src!=="object")return;
  Object.keys(src).forEach(day=>{
   if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return;
   const raw=Array.isArray(src[day])?src[day]:(src[day]&&typeof src[day]==="object"?Object.values(src[day]):[]);
   if(!out[day])out[day]=[];
   const list=out[day];
   raw.forEach(it=>{
    if(!it||typeof it.name!=="string"||!it.name.trim())return;
    const ts=typeof it.ts==="number"&&Number.isFinite(it.ts)?it.ts:(Date.parse(day+"T12:00:00")||Date.now());
    const entry={
     name:String(it.name).trim(),
     lat:typeof it.lat==="number"&&Number.isFinite(it.lat)?it.lat:null,
     lon:typeof it.lon==="number"&&Number.isFinite(it.lon)?it.lon:null,
     ts:ts,
     by:String(it.by||fallbackBy||"").trim(),
     uid:String(it.uid||fallbackUid||"").trim()
    };
    const idx=list.findIndex(x=>_ahNormN(x.name)===_ahNormN(entry.name)||_ahNear(x,entry));
    if(idx>=0){
     if(entry.ts>=list[idx].ts)list[idx]=Object.assign({},list[idx],entry,{by:entry.by||list[idx].by,uid:entry.uid||list[idx].uid});
    }else list.push(entry);
   });
   list.sort((a,b)=>b.ts-a.ts);
   if(!list.length)delete out[day];
  });
 }
 function collectCarAddrHist(code,carsMap,usersMap){
  const out={},cm=carsMap||S.CARS||{},um=usersMap||S.USERS||{};
  const car=String(code||"").trim().toUpperCase();
  if(!car)return out;
  if(cm[car]&&cm[car].addrHistory)_ahMergeSource(out,cm[car].addrHistory,"","");
  Object.keys(um).forEach(uid=>{
   const u=um[uid];if(!u)return;
   if(String(u.car||"").trim().toUpperCase()!==car)return;
   if(u.addrHistory){
    let nm="";
    try{nm=typeof Adm.dispName==="function"?Adm.dispName(Adm.parseDev(uid,u)):(u.uname||"")}catch(e){nm=u.uname||""}
    _ahMergeSource(out,u.addrHistory,nm,uid);
   }
  });
  return out;
 }
 function _ahItemKey(it){
  if(typeof it.lat==="number"&&Number.isFinite(it.lat)&&typeof it.lon==="number"&&Number.isFinite(it.lon)){
   return "c_"+Math.round(it.lat*10000)+"_"+Math.round(it.lon*10000);
  }
  const s=_ahNormN(it.name);let h=0;
  for(let i=0;i<s.length;i++)h=((h<<5)-h+s.charCodeAt(i))|0;
  return "n_"+(h>>>0).toString(36);
 }
 const _migratedAddrCars=new Set();
 async function migrateCarAddrHist(code){
  if(isSubAdm())return 0;
  const car=String(code||"").trim().toUpperCase();
  if(!car||car==="ADMIN"||_migratedAddrCars.has(car))return 0;
  const um=S.USERS||{};
  const srcUids=Object.keys(um).filter(uid=>{
   const u=um[uid];
   return u&&String(u.car||"").trim().toUpperCase()===car&&u.addrHistory&&typeof u.addrHistory==="object"&&Object.keys(u.addrHistory).length>0;
  });
  if(!srcUids.length){_migratedAddrCars.add(car);return 0}
  _migratedAddrCars.add(car);
  try{
   const curCarHist=(S.CARS[car]&&S.CARS[car].addrHistory&&typeof S.CARS[car].addrHistory==="object")?S.CARS[car].addrHistory:{};
   const updates={};
   let moved=0;
   srcUids.forEach(uid=>{
    const u=um[uid];
    let nm="";
    try{nm=typeof Adm.dispName==="function"?Adm.dispName(Adm.parseDev(uid,u)):(u.uname||"")}catch(e){nm=u.uname||""}
    Object.keys(u.addrHistory).forEach(day=>{
     if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return;
     const raw=Array.isArray(u.addrHistory[day])?u.addrHistory[day]:(u.addrHistory[day]&&typeof u.addrHistory[day]==="object"?Object.values(u.addrHistory[day]):[]);
     raw.forEach(it=>{
      if(!it||typeof it.name!=="string"||!it.name.trim())return;
      const ts=typeof it.ts==="number"&&Number.isFinite(it.ts)?it.ts:(Date.parse(day+"T12:00:00")||Date.now());
      const entry={
       name:String(it.name).trim(),
       lat:typeof it.lat==="number"&&Number.isFinite(it.lat)?it.lat:null,
       lon:typeof it.lon==="number"&&Number.isFinite(it.lon)?it.lon:null,
       ts:ts,
       by:String(it.by||nm||"").trim(),
       uid:String(it.uid||uid||"").trim()
      };
      const ik=_ahItemKey(entry);
      const exDay=curCarHist[day];
      const ex=exDay&&typeof exDay==="object"?exDay[ik]:null;
      if(!ex||ts>=(+ex.ts||0)){
       updates[day+"/"+ik]=entry;
       moved++;
      }
     });
    });
   });
   if(Object.keys(updates).length){
    await db.ref("cars/"+car+"/addrHistory").update(updates);
    if(!S.CARS[car])S.CARS[car]={qty:{},t:0,docs:{},hist:{}};
    if(!S.CARS[car].addrHistory)S.CARS[car].addrHistory={};
    Object.keys(updates).forEach(k=>{
     const [d,ik]=k.split("/");
     if(!S.CARS[car].addrHistory[d])S.CARS[car].addrHistory[d]={};
     S.CARS[car].addrHistory[d][ik]=updates[k];
    });
   }
   await Promise.all(srcUids.map(uid=>db.ref("users/"+uid+"/addrHistory").remove()));
   srcUids.forEach(uid=>{if(S.USERS[uid])delete S.USERS[uid].addrHistory});
   return moved;
  }catch(e){
   _migratedAddrCars.delete(car);
   return 0;
  }
 }
 function countCarAddrHist(code){
  const m=collectCarAddrHist(code);
  let n=0;Object.keys(m).forEach(d=>{n+=(m[d]||[]).length});
  return n;
 }
 function openCarAddrHistModal(code){
  const car=String(code||"").trim().toUpperCase();
  if(!car||car==="ADMIN")return;
  const sub=isSubAdm();
  const ov=document.createElement("div");ov.className="ov";
  let flt="all",q="",hist=collectCarAddrHist(car);
  const icPin="<svg width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.1\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z\"/><circle cx=\"12\" cy=\"10\" r=\"3\"/></svg>";
  const icTrash="<svg width=\"13\" height=\"13\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><polyline points=\"3 6 5 6 21 6\"/><path d=\"M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6\"/><path d=\"M10 11v6M14 11v6\"/></svg>";
  const close=()=>{ov.classList.remove("show");setTimeout(()=>ov.remove(),180)};
  const crewUids=()=>Object.keys(S.USERS||{}).filter(uid=>String((S.USERS[uid]&&S.USERS[uid].car)||"").trim().toUpperCase()===car);
  const renderBody=()=>{
   const body=ov.querySelector("#ahBody"),stat=ov.querySelector("#ahStat"),clrBtn=ov.querySelector("#ahClrAll");
   if(!body)return;
   const now=Date.now(),tKey=_ahDayKey(now),yKey=_ahDayKey(now-86400000);
   const ql=q.toLowerCase().trim();
   let days=Object.keys(hist).sort().reverse();
   if(flt==="today")days=days.filter(d=>d===tKey);
   else if(flt==="yest")days=days.filter(d=>d===yKey);
   let totalPts=0;
   const blocks=[];
   days.forEach(day=>{
    const items=(hist[day]||[]).filter(it=>!ql||it.name.toLowerCase().includes(ql)||(it.by&&it.by.toLowerCase().includes(ql)));
    if(!items.length)return;
    totalPts+=items.length;
    const rows=items.map(it=>"<div style=\"display:flex;align-items:flex-start;gap:8px;padding:8px 10px;border-top:1px solid rgba(255,255,255,.06)\"><div style=\"min-width:0;flex:1\"><div data-no-i18n=\"1\" style=\"font-size:13px;color:#e2e8f0;line-height:1.35;word-break:break-word\">"+esc(it.name)+"</div>"+(it.by?"<div data-no-i18n=\"1\" style=\"font-size:11px;color:#94a3b8;margin-top:2px\">"+esc(it.by)+"</div>":"")+"</div><div style=\"font-size:11.5px;color:#7dd3fc;font-weight:700;flex-shrink:0;padding-top:1px\">"+esc(_ahFmtTime(it.ts))+"</div></div>").join("");
    const delDayBtn=sub?"":"<button type=\"button\" data-ah-del=\""+esc(day)+"\" style=\"background:rgba(239,68,68,.14);border:1px solid rgba(248,113,113,.35);color:#fca5a5;border-radius:8px;padding:3px 7px;font-size:11px;cursor:pointer;display:inline-flex;align-items:center;gap:4px\" aria-label=\"Удалить день\">"+icTrash+"</button>";
    blocks.push("<div class=\"adm-doc-day"+(ql?"":" col")+"\" style=\"margin-bottom:8px\"><div class=\"adm-doc-day-h\" data-ah-day-tog=\"1\"><span class=\"adm-doc-day-l\"><span class=\"adm-doc-day-chv\">"+(ql?"▾":"▸")+"</span><span>"+esc(_ahFmtDay(day))+"</span><span class=\"adm-doc-day-cnt\">"+items.length+"</span></span>"+delDayBtn+"</div><div class=\"adm-doc-day-b\">"+rows+"</div></div>");
   });
   if(stat)stat.textContent=totalPts?("Адресов: "+totalPts+" · Дней: "+blocks.length):"Адресов пока нет";
   if(clrBtn)clrBtn.style.display=(!sub&&Object.keys(hist).length)?"":"none";
   body.innerHTML=blocks.length?blocks.join(""):"<div class=\"empty-box\">История адресов экипажа пуста.</div>";
   body.querySelectorAll("[data-ah-day-tog]").forEach(hd=>{hd.onclick=e=>{if(e.target&&e.target.closest&&e.target.closest("button"))return;const d=hd.closest(".adm-doc-day");if(!d)return;const isOpen=!d.classList.toggle("col");const ch=hd.querySelector(".adm-doc-day-chv");if(ch)ch.textContent=isOpen?"▾":"▸"}});
   if(!sub){
    body.querySelectorAll("[data-ah-del]").forEach(btn=>{
     btn.onclick=async()=>{
      const day=btn.getAttribute("data-ah-del");if(!day)return;
      const ok=await ask("Удалить историю адресов экипажа "+car+" за "+_ahFmtDay(day)+"?",{title:"Удаление дня",okText:"Удалить",danger:true});
      if(!ok)return;
      try{
       const ops=[db.ref("cars/"+car+"/addrHistory/"+day).remove()];
       crewUids().forEach(uid=>{if(S.USERS[uid]&&S.USERS[uid].addrHistory&&S.USERS[uid].addrHistory[day])ops.push(db.ref("users/"+uid+"/addrHistory/"+day).remove())});
       await Promise.all(ops);
       if(S.CARS[car]&&S.CARS[car].addrHistory)delete S.CARS[car].addrHistory[day];
       crewUids().forEach(uid=>{if(S.USERS[uid]&&S.USERS[uid].addrHistory)delete S.USERS[uid].addrHistory[day]});
       hist=collectCarAddrHist(car);
       renderBody();
       if(Adm.draw)Adm.draw();
       toast("День удалён из истории");
      }catch(e){toast("Ошибка удаления",true)}
     };
    });
   }
  };
  ov.innerHTML="<div class=\"dlg perm-dlg\"><div class=\"perm-hd\"><div class=\"perm-hd-l\"><div class=\"perm-hd-ic\" style=\"background:rgba(56,189,248,.16);color:#7dd3fc\">"+icPin+"</div><div style=\"min-width:0\"><div class=\"perm-hd-t\"><span>Экипаж</span> <span data-no-i18n=\"1\">"+esc(car)+"</span></div><div class=\"perm-hd-s\" id=\"ahStat\"></div></div></div><button type=\"button\" class=\"perm-hd-x\" aria-label=\"Закрыть\">✕</button></div><div style=\"padding:10px 14px 4px\"><input type=\"search\" id=\"ahSrch\" placeholder=\"Поиск по адресу или водителю...\" style=\"width:100%;padding:8px 11px;border-radius:10px;border:1px solid rgba(255,255,255,.12);background:rgba(15,23,42,.55);color:#f8fafc;font-size:13px;outline:none\"><div style=\"display:flex;gap:6px;margin-top:8px\"><button type=\"button\" class=\"perm-qbtn allow\" data-ah-f=\"all\" style=\"flex:1;justify-content:center\">Все</button><button type=\"button\" class=\"perm-qbtn\" data-ah-f=\"today\" style=\"flex:1;justify-content:center\">Сегодня</button><button type=\"button\" class=\"perm-qbtn\" data-ah-f=\"yest\" style=\"flex:1;justify-content:center\">Вчера</button></div></div><div class=\"perm-body\" id=\"ahBody\"></div><div class=\"perm-ft\">"+(sub?"":"<button type=\"button\" class=\"perm-cnl\" id=\"ahClrAll\" style=\"color:#fca5a5;border-color:rgba(248,113,113,.35)\">Очистить</button>")+"<button type=\"button\" class=\"perm-save\" id=\"ahClose\">Закрыть</button></div></div>";
  document.body.appendChild(ov);
  requestAnimationFrame(()=>ov.classList.add("show"));
  ov.querySelector(".perm-hd-x").onclick=close;
  ov.querySelector("#ahClose").onclick=close;
  ov.onclick=e=>{if(e.target===ov)close()};
  const si=ov.querySelector("#ahSrch");
  if(si)si.oninput=e=>{q=e.target.value||"";renderBody()};
  ov.querySelectorAll("[data-ah-f]").forEach(btn=>{
   btn.onclick=()=>{
    flt=btn.getAttribute("data-ah-f")||"all";
    ov.querySelectorAll("[data-ah-f]").forEach(b=>b.classList.toggle("allow",b===btn));
    renderBody();
   };
  });
  const clrAll=ov.querySelector("#ahClrAll");
  if(clrAll&&!sub){
   clrAll.onclick=async()=>{
    const ok=await ask("Очистить всю историю адресов экипажа "+car+"?",{title:"Очистка истории",okText:"Очистить",danger:true});
    if(!ok)return;
    try{
     const ops=[db.ref("cars/"+car+"/addrHistory").remove()];
     crewUids().forEach(uid=>{if(S.USERS[uid]&&S.USERS[uid].addrHistory)ops.push(db.ref("users/"+uid+"/addrHistory").remove())});
     await Promise.all(ops);
     if(S.CARS[car])delete S.CARS[car].addrHistory;
     crewUids().forEach(uid=>{if(S.USERS[uid])delete S.USERS[uid].addrHistory});
     hist={};
     renderBody();
     if(Adm.draw)Adm.draw();
     toast("История адресов очищена");
    }catch(e){toast("Ошибка удаления",true)}
   };
  }
  renderBody();
  try{
   db.ref("cars/"+car+"/addrHistory").once("value").then(snap=>{
    const val=snap&&snap.val?snap.val():null;
    if(!S.CARS[car])S.CARS[car]={qty:{},t:0,docs:{},hist:{}};
    if(val&&typeof val==="object")S.CARS[car].addrHistory=val;
    else delete S.CARS[car].addrHistory;
    if(ov.isConnected){hist=collectCarAddrHist(car);renderBody()}
   }).catch(()=>{});
  }catch(e){}
 }

 Object.assign(Adm, {
  CAR_CATALOG, parseCar, allCars, aggCarMonths, admFbKey, admDocZone, mergeHistRecs,
  findAffectedDocsByRule, findAffectedDocsByAllRules, applyBatchRecalc, cancelAdmDoc,
  openRecalcModal, openAdmSumModal, openTariffsModal, drawTariffs, hasUnsavedTariffs, resetTariffsDraft, drawTotals, migrateDevToCar,
  collectCarAddrHist, countCarAddrHist, migrateCarAddrHist, openCarAddrHistModal
 });
})(window.Adm);

;(function(){
  const v = document.getElementById('view');
  if (!v) return;
  const apply = box => {
    const flt = box.dataset.flt || 'all';
    const q = (box.dataset.q || '').toLowerCase();
    box.querySelectorAll('.sum-cat').forEach(cat => {
      let vc = 0;
      cat.querySelectorAll('.sum-it').forEach(it => {
        const mn = !q || (it.dataset.name || '').includes(q);
        let vr = 0;
        it.querySelectorAll('.sum-r').forEach(r => {
          const ok = mn && (flt === 'all' || r.dataset.zone === flt);
          r.style.display = ok ? '' : 'none';
          if (ok) vr++;
        });
        it.style.display = vr ? '' : 'none';
        if (vr) vc++;
      });
      cat.style.display = vc ? '' : 'none';
    });
  };
  v.addEventListener('click', e => {
    const fb = e.target.closest('[data-aseg] button');
    if (fb) {
      e.stopPropagation();
      const box = fb.closest('.adm-sum');
      box.dataset.flt = fb.dataset.f;
      box.querySelectorAll('[data-aseg] button').forEach(b => b.classList.toggle('on', b === fb));
      apply(box);
      return;
    }
    const tg = e.target.closest('[data-atog]');
    if (tg) {
      e.stopPropagation();
      const card = tg.closest('.sum-cat');
      if (card) {
        card.classList.toggle('open');
        const ch = card.querySelector('.sum-chv');
        if (ch) ch.textContent = card.classList.contains('open') ? '▾' : '▸';
      }
    }
  });
  v.addEventListener('input', e => {
    if (e.target && e.target.matches('[data-asrch]')) {
      const box = e.target.closest('.adm-sum');
      box.dataset.q = e.target.value.trim();
      apply(box);
    }
  });
})();
