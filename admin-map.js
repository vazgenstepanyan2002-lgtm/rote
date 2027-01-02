// EuroBaza Admin · Map: живая карта водителей и маршрутизатор отдела доставки (MapLibre GL)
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
    parseDev, accByUid, profName, dispName, dispHtml, srvNow, isLive, devs, aggMonths,
    downloadCsv, exportCrewMonthCsv, exportCarDetailCsv, copyReport, detail,
    openDialog, ask, askInput
  } = Adm;
 // ===== Живая карта водителей =====
 const BASE_PT={lat:40.120847,lon:44.514271,name:"База EuroBaza (Арин Берд 7)"};
 const ADM_CDNS=[{css:"https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css",js:"https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js"},{css:"https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/maplibre-gl.css",js:"https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/maplibre-gl.js"}];
 const ADM_STYLE="https://tiles.openfreemap.org/styles/liberty";
 const ADM_SAT_URL="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
 function initAdmStyle(map,onReady){
  let sr=false,fc=0,om=[],hs=false;
  const own=new Set(["adm-sat-layer","sat-housenum","kentron-fill","kentron-line","saralanj-glow","saralanj-line","sub-route-glow","sub-route-dash","sub-route-solid"]);
  const schemeRoadColor=id=>{
   if(/rail_hatching/.test(id))return"#1D2432";
   if(/rail/.test(id))return"#2E3749";
   if(/casing/.test(id)){
    if(/^tunnel_/.test(id))return"#3B465D";
    if(/service_track|path_pedestrian/.test(id))return"#3D485E";
    if(/minor|street/.test(id)||(/link/.test(id)&&!/motorway_link/.test(id)))return"#4B5973";
    if(/secondary_tertiary/.test(id))return"#51607D";
    return"#586987";
   }
   if(/^tunnel_/.test(id))return"#2A3345";
   if(/path_pedestrian/.test(id))return"#293244";
   if(/service_track/.test(id))return"#2F384A";
   if(/minor|bridge_street/.test(id))return"#343E52";
   if(/link/.test(id)&&!/motorway_link/.test(id))return"#364156";
   if(/secondary_tertiary/.test(id))return"#384359";
   return"#3E4A63";
  };
  const applySchemeBase=()=>{
   if(S._map!==map)return;
   const setP=(id,prop,val)=>{if(!map.getLayer(id))return;try{map.setPaintProperty(id,prop,val)}catch(e){}};
   setP("background","background-color","#1D2432");
   setP("park","fill-color","#1F332D");
   setP("park","fill-opacity",0.85);
   setP("park","fill-outline-color","#264037");
   setP("park_outline","line-color","#264037");
   setP("landcover_wood","fill-color","#1F332D");
   setP("landcover_wood","fill-opacity",0.8);
   setP("landcover_grass","fill-color","#1F332D");
   setP("landcover_grass","fill-opacity",0.8);
   setP("landuse_residential","fill-color","#232B3B");
   setP("landuse_pitch","fill-color","#1F2F2B");
   setP("landuse_track","fill-color","#1F2F2B");
   setP("landuse_cemetery","fill-color","#202837");
   setP("landuse_hospital","fill-color","#202837");
   setP("landuse_school","fill-color","#202837");
   setP("landcover_sand","fill-color","#242B38");
   setP("landcover_ice","fill-color","#263244");
   setP("aeroway_fill","fill-color","#212938");
   setP("aeroway_fill","fill-opacity",0.85);
   setP("aeroway_runway","line-color","#323D52");
   setP("aeroway_taxiway","line-color","#323D52");
   setP("water","fill-color","#132238");
   setP("waterway_river","line-color","#132238");
   setP("waterway_other","line-color","#132238");
   setP("waterway_tunnel","line-color","#132238");
   setP("building","fill-color","#2B3446");
   setP("building","fill-outline-color","#3A465E");
   setP("boundary_2","line-color","#475569");
   setP("boundary_3","line-color","#475569");
   setP("boundary_disputed","line-color","#475569");
  };
  const boostLabels=sat=>{
   if(S._map!==map)return;
   const tc=sat?"#ffffff":"#E6EDF5",hc=sat?"#0f172a":"#1D2432",hw=sat?1.5:1.7;
   const lng=(typeof window.getLang==="function"?window.getLang():(()=>{try{return localStorage.getItem("LANG")}catch(e){return""}})())||"ru";
   const nameExpr=lng==="hy"
    ?["coalesce",["get","name:hy"],["get","name:arm"],["get","name"],["get","name:ru"],["get","name_en"]]
    :lng==="en"
    ?["coalesce",["get","name:en"],["get","name_en"],["get","name"],["get","name:ru"],["get","name:hy"]]
    :["coalesce",["get","name:ru"],["get","name"],["get","name:hy"],["get","name_en"]];
   om.forEach(l=>{
    if(l.type!=="symbol"||!map.getLayer(l.id)||l.id==="sat-housenum")return;
    if(/oneway|one_way|arrow/i.test(l.id)){try{map.setPaintProperty(l.id,"icon-opacity",sat?0.7:0.45)}catch(e){}return}
    if(/shield|housenum|ref|number/i.test(l.id))return;
    const isPoi=/^poi_/.test(l.id);
    try{
     if(map.getLayoutProperty(l.id,"text-field")!==undefined)map.setLayoutProperty(l.id,"text-field",nameExpr);
     if(isPoi)map.setPaintProperty(l.id,"icon-opacity",sat?0.9:0.78);
     if(map.getPaintProperty(l.id,"text-color")!==undefined){
      map.setPaintProperty(l.id,"text-color",isPoi?(sat?"#e2e8f0":"#B4C0D4"):tc);
      map.setPaintProperty(l.id,"text-halo-color",isPoi?(sat?"#0f172a":"#1B222F"):hc);
      map.setPaintProperty(l.id,"text-halo-width",isPoi?1.4:hw);
      map.setPaintProperty(l.id,"text-halo-blur",0.4);
     }
    }catch(e){}
   });
   if(map.getLayer("sat-housenum")){
    try{map.setPaintProperty("sat-housenum","text-color",sat?"#f8fafc":"#98A3B5");map.setPaintProperty("sat-housenum","text-halo-color",sat?"#0f172a":"#1D2432");map.setLayoutProperty("sat-housenum","text-size",sat?11:11.5)}catch(e){}
   }
  };
  S._applyAdmSat=sat=>{
   if(S._map!==map||!map.getLayer("adm-sat-layer"))return;
   if(!hs){
    map.setLayoutProperty("adm-sat-layer","visibility","visible");
    return;
   }
   map.setLayoutProperty("adm-sat-layer","visibility",sat?"visible":"none");
   om.forEach(l=>{
    if(!map.getLayer(l.id))return;
    let v=l.vis;
    const isRoad=/^(road_|bridge_|tunnel_|highway_)/.test(l.id)&&!/rail|one_way|area_pattern/.test(l.id);
    const isRail=/rail/.test(l.id)&&!/one_way|area_pattern/.test(l.id);
    const hideInScheme=/^(natural_earth|landcover_wetland|road_area_pattern|building-3d)$/.test(l.id);
    if(l.type==="symbol"&&/shield|motorway/i.test(l.id)){v="none"}
    else if(sat){
     if(l.type==="symbol")v=l.vis;
     else if(l.type==="line"&&(isRoad||/admin|boundary/i.test(l.id)))v=l.vis;
     else v="none";
    }else if(hideInScheme){v="none"}
    try{
     map.setLayoutProperty(l.id,"visibility",v);
     if(l.type==="line"&&(isRoad||isRail)){
      if(sat&&isRoad){
       const isCasing=/casing/i.test(l.id),isMinor=/minor|service|path/i.test(l.id);
       map.setPaintProperty(l.id,"line-color",isCasing?"rgba(15,23,42,0.75)":isMinor?"rgba(226,232,240,0.62)":"rgba(254,240,138,0.72)");
      }else if(!sat){map.setPaintProperty(l.id,"line-color",schemeRoadColor(l.id))}
     }
    }catch(e){}
   });
   boostLabels(sat);
  };
  S._boostAdmLabels=()=>boostLabels(hs?S.ADM_SAT:true);
  map.on("style.load",()=>{
   if(S._map!==map)return;
   sr=true;
   const st=map.getStyle(),ls=(st&&st.layers)?st.layers.slice():[];
   om=ls.filter(l=>!own.has(l.id)).map(l=>({id:l.id,type:l.type,vis:(l.layout&&l.layout.visibility)||"visible",color:(l.paint&&l.paint["line-color"])!==undefined?l.paint["line-color"]:undefined}));
   const sym=ls.find(l=>l.type==="symbol"),fid=sym?sym.id:undefined;
   const firstVec=ls.find(l=>l.type!=="background"&&l.type!=="raster"),satBeforeId=firstVec?firstVec.id:fid;
   hs=!!fid;
   S._admHasSym=hs;
   const sb=g("admSatBtn");if(sb)sb.style.display=hs?"":"none";
   let routeBeforeId;
   for(let i=ls.length-1;i>=0;i--){if(ls[i].type==="line"){routeBeforeId=ls[i+1]?ls[i+1].id:undefined;break}}
   if(!routeBeforeId)routeBeforeId=fid;
   if(!map.getSource("adm-sat-src")){
    map.addSource("adm-sat-src",{type:"raster",tiles:[ADM_SAT_URL],tileSize:256,maxzoom:18});
    map.addLayer({id:"adm-sat-layer",type:"raster",source:"adm-sat-src",layout:{visibility:S.ADM_SAT?"visible":"none"}},satBeforeId);
   }
   if(map.getSource("openmaptiles")&&!map.getLayer("sat-housenum")){
    try{
     const symText=ls.find(l=>l.type==="symbol"&&/name|label/i.test(l.id)&&l.layout&&l.layout["text-font"])||ls.find(l=>l.type==="symbol"&&l.layout&&l.layout["text-font"]);
     if(symText){
      map.addLayer({id:"sat-housenum",type:"symbol",source:"openmaptiles","source-layer":"housenumber",minzoom:15,layout:{"text-field":["get","housenumber"],"text-size":11,"text-font":symText.layout["text-font"],visibility:"visible"},paint:{"text-color":"#f8fafc","text-halo-color":"#0f172a","text-halo-width":1.4}});
     }
    }catch(e){}
   }
   if(typeof onReady==="function")onReady(map,routeBeforeId);
   applySchemeBase();
   S._applyAdmSat(hs?S.ADM_SAT:true);
  });
  map.on("error",ev=>{
   if(ev&&ev.sourceId==="adm-sat-src")return;
   if(!sr&&S._map===map){
    fc++;
    try{if(fc===1)map.setStyle({version:8,sources:{"adm-sat-src":{type:"raster",tiles:[ADM_SAT_URL],tileSize:256,maxzoom:18}},layers:[{id:"adm-sat-layer",type:"raster",source:"adm-sat-src"}]})}catch(e){}
   }
  });
 }
 function ensureMapLibre(){
  if(window.maplibregl&&maplibregl.Map)return Promise.resolve();
  if(S._lfProm)return S._lfProm;
  S._lfProm=new Promise((res,rej)=>{let idx=0;const go=()=>{const s0=ADM_CDNS[idx],c=document.createElement("link");c.rel="stylesheet";c.href=s0.css;document.head.appendChild(c);const s=document.createElement("script");s.src=s0.js;s.onload=()=>{if(window.maplibregl&&maplibregl.Map)res();else fail()};const fail=()=>{s.remove();c.remove();idx++;if(idx<ADM_CDNS.length)go();else{S._lfProm=null;rej(new Error("Ошибка загрузки MapLibre"))}};s.onerror=fail;document.head.appendChild(s)};go()});
  return S._lfProm;
 }
function destroyMap(){document.body.classList.remove('adm-map-fs');if(window.NavBack)window.NavBack.remove('adm-map-fs');S._mapTok++;S._subSearchTok=(S._subSearchTok||0)+1;if(S._subSugT){clearTimeout(S._subSugT);S._subSugT=null}S._admHasSym=undefined;if(S._mapRO){try{S._mapRO.disconnect()}catch(e){}S._mapRO=null}if(S._map){try{S._map.remove()}catch(e){}S._map=null}S._markers={};S._baseMk=null;S._subMk=null;S._subFit=null;S._subRouteTok++;S._didFit=false;S._applyAdmSat=null;S._boostAdmLabels=null;try{delete window._subClearPt;delete window._subRenderHist;delete window._subShowPt}catch(e){window._subClearPt=null;window._subRenderHist=null;window._subShowPt=null}}
 const devGeo=d=>{
  const g0=S.GEO&&S.GEO[d.id];
  if(g0&&typeof g0.lat==="number"&&typeof g0.lon==="number")return g0;
  if(d&&d.u&&typeof d.u.lat==="number"&&typeof d.u.lon==="number")return d.u;
  return null;
 };
 function fitAllDrivers(){
  if(!S._map||!window.maplibregl)return;
  const baseLL=[BASE_PT.lon,BASE_PT.lat],pts=[baseLL];
  devs().forEach(d=>{const g0=devGeo(d);if(!g0)return;if(S.MAP_ONLY_ONLINE&&!isLive(d))return;pts.push([g0.lon,g0.lat])});
  if(pts.length===1)S._map.easeTo({center:baseLL,zoom:13,duration:300});
  else{const b=new maplibregl.LngLatBounds();pts.forEach(p=>b.extend(p));S._map.fitBounds(b,{padding:44,maxZoom:15,duration:350})}
 }
 function syncMapMarkers(){
  if(!S._map||!window.maplibregl)return;
  const seen={};let cnt=0;
  devs().forEach(d=>{
   const g0=devGeo(d);if(!g0)return;
   const live=isLive(d);if(S.MAP_ONLY_ONLINE&&!live)return;
   seen[d.id]=true;cnt++;
   const title=dispName(d),spd=typeof g0.spd==="number"&&g0.spd>2?" · "+g0.spd+" км/ч":"",gpsAge=g0.gt?" · GPS "+ago(g0.gt):"";
   const popHtml='<div class="pop-t" data-no-i18n="1">'+esc(title)+'</div><div class="pop-s">'+(live?"🟢 В сети"+esc(gpsAge):"⚪ Был(а) "+ago(g0.gt||d.u.t))+esc(spd)+'</div>';
   const htmlPin='<div class="drv-b'+(live?"":" off")+'"><i></i><span data-no-i18n="1">'+esc(title)+'</span></div>';
   if(S._markers[d.id]){
    S._markers[d.id].setLngLat([g0.lon,g0.lat]);
    const el=S._markers[d.id].getElement();if(el)el.innerHTML=htmlPin;
    if(S._markers[d.id].getPopup())S._markers[d.id].getPopup().setHTML(popHtml);
   }else{
    const el=document.createElement("div");el.className="drv-pin";el.innerHTML=htmlPin;
    S._markers[d.id]=new maplibregl.Marker({element:el,anchor:"center"}).setLngLat([g0.lon,g0.lat]).setPopup(new maplibregl.Popup({offset:18}).setHTML(popHtml)).addTo(S._map);
   }
  });
  Object.keys(S._markers).forEach(id=>{if(!seen[id]){S._markers[id].remove();delete S._markers[id]}});
  if(!S._didFit&&cnt>0){S._didFit=true;fitAllDrivers()}
 }
 async function drawSubMap(){
  if(!S._subHistLoaded){
   S._subHistLoaded=true;
   try{const sv=JSON.parse(localStorage.getItem('ADM_SUBMAP_HIST')||'[]');if(Array.isArray(sv))S._subHist=sv}catch(e){}
  }
  const cleanLbl=t=>String(t||'').replace(/[\s]*[\u{1F50E}\u{1F4CD}]\s*$/u,'').trim();
  const fmtMin=sec=>{
   const m=Math.max(1,Math.round(sec/60));
   if(m<60)return m+' мин';
   const h=Math.floor(m/60),r=m%60;
   return h+' ч'+(r?' '+r+' мин':'');
  };
  const renderSubHist=()=>{
   const el=g('subMapHist');if(!el)return;
   if(!S._subHist.length){el.innerHTML='';return}
   el.innerHTML='<div class="sec">Недавние проверки</div>'+S._subHist.map((it,idx)=>
    '<div class="subm-hist-it" data-act="submap-hist" data-idx="'+idx+'"><div style="min-width:0;flex:1"><div style="font-size:13px;font-weight:700;color:#f1f5f9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" data-no-i18n="1">'+esc(it.name)+'</div>'
    +((it.km||it.tm)?'<div style="font-size:11.5px;color:#94a3b8;margin-top:2px">'+esc(it.km||'')+(it.km&&it.tm?' · ':'')+esc(it.tm||'')+'</div>':'')
    +'</div><span class="subm-bdg '+(it.inK?'eve':'day')+'">'+(it.inK?'🌙 Вечер':'☀️ День')+'</span>'
    +'<button type="button" class="subm-del" data-act="submap-hdel" data-idx="'+idx+'" aria-label="Удалить">✕</button></div>'
   ).join('');
  };
  const renderSubRes=(pt,routeInfo)=>{
   const el=g('subMapRes');if(!el)return;
   if(!pt){
    el.className='subm-res';
    el.innerHTML='<div class="subm-sub" style="margin:0">Введите адрес выше или нажмите на точку на карте — красная зона показывает Кентрон (запрет днём до 21:00)</div>';
    return;
   }
   el.className='subm-res '+(pt.inK?'eve':'day');
   const zoneSub=pt.zone==='saralanj'?'Дорога Сараландж — камеры штрафа для грузовых днём (до 21:00)':(pt.inK?'Адрес в зоне Кентрон — въезд грузовым до 21:00 запрещён':'Адрес вне запретных зон — ограничений нет');
   let h='<div class="subm-res-top"><div class="subm-verdict">'+(pt.inK?'🌙 Только вечером (после 21:00)':'☀️ Можно ставить днём')+'</div>'
    +'<button type="button" class="subm-del" data-act="submap-clear" aria-label="Удалить">✕</button></div>'
    +'<div class="subm-sub">'+zoneSub+'</div>'
    +'<div class="subm-adr" data-no-i18n="1">📍 '+esc(pt.name)+'</div>';
   if(pt.exact===false){
    h+='<div class="subm-warn">⚠️ Неточный адрес: найден только район или город</div>';
   }
   if(routeInfo){
    h+='<div class="subm-pills">'
     +(routeInfo.tm?'<span class="subm-pill tm">Время: <b>'+esc(routeInfo.tm)+'</b></span>':'')
     +(routeInfo.km?'<span class="subm-pill km">Путь: <b>'+esc(routeInfo.km)+'</b></span>':'')
     +'</div>';
   }
   el.innerHTML=h;
  };
  const clearSubPoint=()=>{
   if(S._subSugT){clearTimeout(S._subSugT);S._subSugT=null}
   S._subCurPt=null;
   S._subFit=null;
   S._subRouteTok++;
   if(S._subMk){try{S._subMk.remove()}catch(e){}S._subMk=null}
   if(S._map&&S._map.getSource('sub-route-src')){
    S._map.getSource('sub-route-src').setData({type:'Feature',geometry:{type:'LineString',coordinates:[]}});
    if(S._map.getLayer('sub-route-dash'))S._map.setLayoutProperty('sub-route-dash','visibility','none');
    if(S._map.getLayer('sub-route-solid'))S._map.setLayoutProperty('sub-route-solid','visibility','none');
   }
   if(S._map)S._map.easeTo({center:[44.515,40.181],zoom:12.2,duration:300});
   const inp=g('subMapInp'),clr=g('subMapClr');
   if(inp)inp.value='';
   if(clr)clr.hidden=true;
   renderSubRes(null,null);
  };
  window._subClearPt=clearSubPoint;
  window._subRenderHist=renderSubHist;
  const showSubPoint=(pt,saveHist)=>{
   if(!S._map||!window.maplibregl)return;
   const zone=window.ZoneService&&ZoneService.getZone?ZoneService.getZone(pt.lat,pt.lon):(typeof inKentron==='function'&&inKentron(pt.lat,pt.lon)?'kentron':null);
   const inK=!!zone;
   const item={name:cleanLbl(pt.name)||(pt.lat.toFixed(5)+', '+pt.lon.toFixed(5)),lat:pt.lat,lon:pt.lon,exact:pt.exact!==false,inK:inK,zone:zone,km:'',tm:''};
   S._subCurPt=item;
   if(S._subMk){try{S._subMk.remove()}catch(e){}S._subMk=null}
   const mel=document.createElement('div');
   mel.className='subm-mk '+(item.exact?(inK?'eve':'day'):'bad');
   mel.textContent=inK?'🌙':'☀️';
   const popHtml='<div class="pop-t" data-no-i18n="1">'+esc(item.name)+'</div><div class="pop-s">'+(inK?'🌙 Только вечером (после 21:00)':'☀️ Можно ставить днём')+'</div>';
   S._subMk=new maplibregl.Marker({element:mel,anchor:'center'}).setLngLat([item.lon,item.lat]).setPopup(new maplibregl.Popup({offset:18}).setHTML(popHtml)).addTo(S._map);

   const baseLL=[BASE_PT.lon,BASE_PT.lat],ptLL=[item.lon,item.lat];
   const straight=[baseLL,ptLL];
   if(S._map.getSource('sub-route-src')){
    S._map.getSource('sub-route-src').setData({type:'Feature',geometry:{type:'LineString',coordinates:straight}});
    if(S._map.getLayer('sub-route-dash'))S._map.setLayoutProperty('sub-route-dash','visibility','visible');
    if(S._map.getLayer('sub-route-solid'))S._map.setLayoutProperty('sub-route-solid','visibility','none');
   }
   S._subFit=()=>{
    if(!S._map)return;
    const b=new maplibregl.LngLatBounds();b.extend(baseLL);b.extend(ptLL);
    S._map.fitBounds(b,{padding:48,maxZoom:15,duration:350});
   };
   S._subFit();

   const approxKm=Math.max(1,Math.round(Math.hypot((item.lat-BASE_PT.lat)*111,(item.lon-BASE_PT.lon)*85)*1.25));
   item.km='~'+approxKm+' км';
   renderSubRes(item,{km:item.km,tm:'…'});
   if(saveHist){
    const idx=S._subHist.findIndex(x=>x.name===item.name);
    if(idx>=0)S._subHist.splice(idx,1);
    S._subHist.unshift(item);
    if(S._subHist.length>6)S._subHist.pop();
    try{localStorage.setItem('ADM_SUBMAP_HIST',JSON.stringify(S._subHist))}catch(e){}
    renderSubHist();
   }

   const tok=++S._subRouteTok;
   const routeProm=(window.ZoneService&&ZoneService.fetchSafeRoute)
    ? ZoneService.fetchSafeRoute(BASE_PT,item,!item.inK)
    : (()=>{
     const coords=baseLL.join(',')+';'+ptLL.join(',');
     const loadRoad=u=>{const ac=typeof AbortController!=='undefined'?new AbortController():null,tm=ac?setTimeout(()=>ac.abort(),9000):null;return fetch(u+coords+'?overview=full&geometries=geojson',ac?{signal:ac.signal}:undefined).then(r=>r.json()).then(j=>{
      const r0=j.routes&&j.routes[0];
      if(!r0||!r0.geometry||!r0.geometry.coordinates||!r0.geometry.coordinates.length)throw 0;
      return r0;
     }).finally(()=>{if(tm)clearTimeout(tm)})};
     return loadRoad('https://router.project-osrm.org/route/v1/driving/').catch(()=>loadRoad('https://routing.openstreetmap.de/routed-car/route/v1/driving/'));
    })();
   routeProm.then(r0=>{
    if(tok!==S._subRouteTok||!S._map||S.TAB!=='map')return;
    const rc=r0.geometry&&r0.geometry.coordinates;
    if(!rc||!rc.length)return;
    if(S._map.getSource('sub-route-src')){
     S._map.getSource('sub-route-src').setData({type:'Feature',geometry:{type:'LineString',coordinates:rc}});
     if(S._map.getLayer('sub-route-dash'))S._map.setLayoutProperty('sub-route-dash','visibility','none');
     if(S._map.getLayer('sub-route-solid'))S._map.setLayoutProperty('sub-route-solid','visibility','visible');
    }
    item.km=Math.max(1,Math.round((r0.distance||0)/1000))+' км';
    item.tm=fmtMin(r0.duration||0);
    const hIt=S._subHist.find(x=>x&&x.name===item.name);
    if(hIt&&hIt!==item){hIt.km=item.km;hIt.tm=item.tm}
    try{localStorage.setItem('ADM_SUBMAP_HIST',JSON.stringify(S._subHist))}catch(e){}
    renderSubRes(item,{km:item.km,tm:item.tm});
    renderSubHist();
   }).catch(()=>{
    if(tok!==S._subRouteTok||S.TAB!=='map')return;
    renderSubRes(item,{km:item.km,tm:''});
   });
  };
  window._subShowPt=showSubPoint;

  if(!g('admMap')||(!S._map&&!S._lfProm)){
   g('view').innerHTML=''
    +'<div class="subm-srch">'
    +'<div class="subm-inpw"><input id="subMapInp" type="search" autocomplete="off" placeholder="Введите адрес для проверки..."><button type="button" id="subMapClr" class="subm-clr" hidden>✕</button></div>'
    +'<button type="button" id="subMapGo" class="subm-go">Найти</button>'
    +'</div>'
    +'<div id="subMapSug" class="subm-sug"></div>'
    +'<div id="subMapRes" class="subm-res"></div>'
    +'<div class="map-wrap"><div id="admMap"></div><div class="map-bar">'
    +'<button type="button" id="admSatBtn" class="map-btn" data-act="mapsat"></button>'
    +'</div></div>'
    +'<div id="subMapHist"></div>';

   renderSubRes(S._subCurPt,S._subCurPt?{km:S._subCurPt.km,tm:S._subCurPt.tm}:null);
   renderSubHist();

   const inp=g('subMapInp'),clr=g('subMapClr'),goBtn=g('subMapGo'),sugBox=g('subMapSug');
   const clearSubSugT=()=>{if(S._subSugT){clearTimeout(S._subSugT);S._subSugT=null}};
   let _picked=null;
   const showSugs=list=>{
    if(!sugBox)return;
    sugBox.innerHTML='';
    (list||[]).forEach(it=>{
     const b=document.createElement('button');
     b.type='button';
     b.className='subm-sug-it';
     b.setAttribute('data-no-i18n','1');
     b.textContent=it.name;
     b.onclick=()=>{
      clearSubSugT();
      _picked=it;
      if(inp){inp.value=cleanLbl(it.name);inp.focus()}
      if(clr)clr.hidden=false;
      showSugs([]);
     };
     sugBox.appendChild(b);
    });
   };
   const resolveAndShow=async it=>{
    S._subSearchTok=(S._subSearchTok||0)+1;const stok=S._subSearchTok;
    let lat=it.lat,lon=it.lon,name=cleanLbl(it.name),exact=it.exact!==false;
    if(lat==null||lon==null){
     const q=cleanLbl(it.text||it.name);
     const hit=typeof ADR_CACHE!=='undefined'&&ADR_CACHE.find(x=>x&&x.name===q&&x.lat!=null);
     if(hit){lat=hit.lat;lon=hit.lon;name=hit.name;exact=hit.exact!==false}
     else if(typeof yan==='function'){
      const resEl=g('subMapRes');
      if(resEl){resEl.className='subm-res';resEl.innerHTML='<div class="subm-sub" style="margin:0">Ищу адрес...</div>'}
      const l=await yan(q);
      if(stok!==S._subSearchTok||S.TAB!=='map')return;
      if(!l.length){toast('Адрес не найден',true);renderSubRes(S._subCurPt,S._subCurPt?{km:S._subCurPt.km,tm:S._subCurPt.tm}:null);return}
      lat=l[0].lat;lon=l[0].lon;name=cleanLbl(l[0].name);exact=l[0].exact;
     }
    }
    if(lat==null||lon==null){toast('Адрес не найден',true);return}
    if(typeof saveAdrCache==='function')saveAdrCache({name:name,lat:lat,lon:lon,exact:exact});
    showSubPoint({name:name,lat:lat,lon:lon,exact:exact},true);
   };
   const runSearch=async()=>{
    clearSubSugT();
    const q=(inp&&inp.value||'').trim();
    if(!q)return;
    if(_picked&&cleanLbl(_picked.name)===q){await resolveAndShow(_picked);return}
    showSugs([]);
    if(typeof yan!=='function')return;
    S._subSearchTok=(S._subSearchTok||0)+1;const stok=S._subSearchTok;
    const resEl=g('subMapRes');
    if(resEl){resEl.className='subm-res';resEl.innerHTML='<div class="subm-sub" style="margin:0">Ищу адрес...</div>'}
    const l=await yan(q);
    if(stok!==S._subSearchTok||S.TAB!=='map')return;
    if(!l.length){toast('Адрес не найден',true);renderSubRes(S._subCurPt,S._subCurPt?{km:S._subCurPt.km,tm:S._subCurPt.tm}:null);return}
    if(l.length===1&&l[0].exact){await resolveAndShow(l[0]);return}
    showSugs(l);
    renderSubRes(S._subCurPt,S._subCurPt?{km:S._subCurPt.km,tm:S._subCurPt.tm}:null);
   };
   if(inp){
    inp.addEventListener('input',()=>{
     _picked=null;
     const q=inp.value.trim();
     if(clr)clr.hidden=!q;
     clearSubSugT();
     if(q.length<2){showSugs([]);return}
     S._subSugT=setTimeout(async()=>{
      S._subSugT=null;
      if(S.TAB!=='map'||!g('subMapInp')||typeof sugList!=='function')return;
      const l=await sugList(q);
      if(S.TAB==='map'&&inp.value.trim()===q)showSugs(l);
     },350);
    });
    inp.addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();runSearch()}});
   }
   if(goBtn)goBtn.onclick=runSearch;
   if(clr)clr.onclick=()=>{clearSubSugT();if(inp){inp.value='';inp.focus()}clr.hidden=true;_picked=null;showSugs([])};

   try{
    const mTok=++S._mapTok;
    await ensureMapLibre();if(mTok!==S._mapTok||S.TAB!=='map'||!g('admMap'))return;
    if(S._mapRO){try{S._mapRO.disconnect()}catch(e){}S._mapRO=null}
    if(S._map){try{S._map.remove()}catch(e){}S._map=null}
    const kentronCenter=[44.515,40.181];
    const baseLL=[BASE_PT.lon,BASE_PT.lat];
    S._map=new maplibregl.Map({container:'admMap',style:ADM_STYLE,center:kentronCenter,zoom:12.2,maxParallelImageRequests:6,fadeDuration:0,refreshExpiredTiles:false,attributionControl:false});
    S._map.addControl(new maplibregl.NavigationControl({showCompass:true,showZoom:true}),'top-left');
    const bel=document.createElement('div');bel.className='drv-pin';bel.innerHTML='<div class="drv-b base"><i></i><span>База EuroBaza</span></div>';
    S._baseMk=new maplibregl.Marker({element:bel,anchor:'center'}).setLngLat(baseLL).setPopup(new maplibregl.Popup({offset:18}).setHTML('<div class="pop-t">🏁 '+esc(BASE_PT.name)+'</div>')).addTo(S._map);
    initAdmStyle(S._map,(m,fid)=>{
     if(typeof KENTRON_POLY!=='undefined'&&!m.getSource('kentron-src')){
      const ring=KENTRON_POLY.map(p=>[p[1],p[0]]);ring.push(ring[0]);
      m.addSource('kentron-src',{type:'geojson',data:{type:'Feature',geometry:{type:'Polygon',coordinates:[ring]}}});
      m.addLayer({id:'kentron-fill',type:'fill',source:'kentron-src',paint:{'fill-color':'#ef4444','fill-opacity':0.2}},fid);
      m.addLayer({id:'kentron-line',type:'line',source:'kentron-src',paint:{'line-color':'#ef4444','line-width':2.4,'line-dasharray':[3,3]}},fid);
     }
     if(typeof SARALANJ_LINE!=='undefined'&&SARALANJ_LINE.length>1&&!m.getSource('saralanj-src')){
      const sLine=SARALANJ_LINE.map(p=>[p[1],p[0]]);
      m.addSource('saralanj-src',{type:'geojson',data:{type:'Feature',geometry:{type:'LineString',coordinates:sLine}}});
      m.addLayer({id:'saralanj-glow',type:'line',source:'saralanj-src',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#ef4444','line-width':14,'line-opacity':0.28}},fid);
      m.addLayer({id:'saralanj-line',type:'line',source:'saralanj-src',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#ef4444','line-width':3.2,'line-dasharray':[3,2]}},fid);
     }
     if(!m.getSource('sub-route-src')){
      m.addSource('sub-route-src',{type:'geojson',data:{type:'Feature',geometry:{type:'LineString',coordinates:[]}}});
      m.addLayer({id:'sub-route-glow',type:'line',source:'sub-route-src',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#0284c7','line-width':10,'line-opacity':0.42}},fid);
      m.addLayer({id:'sub-route-dash',type:'line',source:'sub-route-src',layout:{'line-cap':'round','line-join':'round',visibility:'none'},paint:{'line-color':'#38bdf8','line-width':4.5,'line-opacity':0.98,'line-dasharray':[2,2]}},fid);
      m.addLayer({id:'sub-route-solid',type:'line',source:'sub-route-src',layout:{'line-cap':'round','line-join':'round',visibility:'none'},paint:{'line-color':'#38bdf8','line-width':4.5,'line-opacity':1}},fid);
     }
     if(S._subCurPt)showSubPoint(S._subCurPt,false);
    });
    S._map.on('click',ev=>{
     if(!ev||!ev.lngLat)return;
     if(ev.originalEvent&&ev.originalEvent.target&&ev.originalEvent.target.closest('.maplibregl-marker,.maplibregl-popup'))return;
     const lat=ev.lngLat.lat,lon=ev.lngLat.lng;
     showSubPoint({name:lat.toFixed(5)+', '+lon.toFixed(5),lat:lat,lon:lon,exact:true},true);
    });
    if(typeof ResizeObserver!=='undefined'&&g('admMap')){S._mapRO=new ResizeObserver(()=>{if(S._map)S._map.resize()});S._mapRO.observe(g('admMap'))}
    setTimeout(()=>{if(S._map)S._map.resize()},80);setTimeout(()=>{if(S._map)S._map.resize()},350);
   }catch(e){const am=g('admMap');if(am)am.remove();if(g('subMapRes'))g('subMapRes').innerHTML='<div class="box mut">Ошибка карты: '+esc((e&&e.message)||e)+'</div>';return}
  }
  const icLayers='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>';
  const sBtn=g('admSatBtn');if(sBtn){sBtn.style.display=S._admHasSym===false?'none':'';sBtn.classList.toggle('on',S.ADM_SAT);sBtn.innerHTML=icLayers+'<span>'+(S.ADM_SAT?'Спутник':'Схема')+'</span>'}
 }

 async function drawMap(){
  if(isSubAdm()){return drawSubMap()}
  const Llist=devs();
  const withGeo=Llist.filter(d=>!!devGeo(d)&&(!S.MAP_ONLY_ONLINE||isLive(d)));
  if(!g("admMap")||(!S._map&&!S._lfProm)){
   g("view").innerHTML='<div class="map-wrap"><div id="admMap"></div><div class="map-bar"><button type="button" id="admSatBtn" class="map-btn" data-act="mapsat"></button><button type="button" id="mapFilterBtn" class="map-btn" data-act="mapfilter">⚪ Все водители</button><button type="button" id="mapFsBtn" class="map-btn map-fs-btn" data-act="mapfs" aria-label="На весь экран" title="На весь экран"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg></button></div></div><div id="mapCards"></div>';
   try{
    const mTok=++S._mapTok;
    await ensureMapLibre();if(mTok!==S._mapTok||S.TAB!=="map"||!g("admMap"))return;
    if(S._mapRO){try{S._mapRO.disconnect()}catch(e){}S._mapRO=null}
    if(S._map){try{S._map.remove()}catch(e){}S._map=null}
    const baseLL=[BASE_PT.lon,BASE_PT.lat];
    S._map=new maplibregl.Map({container:"admMap",style:ADM_STYLE,center:baseLL,zoom:12,maxParallelImageRequests:6,fadeDuration:0,refreshExpiredTiles:false,attributionControl:false});
    S._map.addControl(new maplibregl.NavigationControl({showCompass:true,showZoom:true}),"top-left");
    const bel=document.createElement("div");bel.className="drv-pin";bel.innerHTML='<div class="drv-b base"><i></i><span>База EuroBaza</span></div>';
    S._baseMk=new maplibregl.Marker({element:bel,anchor:"center"}).setLngLat(baseLL).setPopup(new maplibregl.Popup({offset:18}).setHTML('<div class="pop-t">🏁 '+esc(BASE_PT.name)+'</div>')).addTo(S._map);
    initAdmStyle(S._map);
    setTimeout(()=>{if(S._map)S._map.resize()},80);setTimeout(()=>{if(S._map)S._map.resize()},350);
    if(typeof ResizeObserver!=='undefined'&&g('admMap')){S._mapRO=new ResizeObserver(()=>{if(S._map)S._map.resize()});S._mapRO.observe(g('admMap'))}
   }catch(e){const am=g("admMap");if(am)am.remove();if(g("mapCards"))g("mapCards").innerHTML='<div class="box mut">Ошибка карты: '+esc((e&&e.message)||e)+'</div>';return}
  }
  const icLayers='<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>';
  const sBtn=g("admSatBtn");if(sBtn){sBtn.style.display=S._admHasSym===false?"none":"";sBtn.classList.toggle("on",S.ADM_SAT);sBtn.innerHTML=icLayers+'<span>'+(S.ADM_SAT?"Спутник":"Схема")+'</span>'}
  const fBtn=g("mapFilterBtn");if(fBtn){fBtn.classList.toggle("on",S.MAP_ONLY_ONLINE);fBtn.innerHTML='<i class="m-dot'+(S.MAP_ONLY_ONLINE?" on":"")+'"></i><span>'+(S.MAP_ONLY_ONLINE?"Только онлайн":"Все водители")+'</span>'}
  try{syncMapMarkers()}catch(e){}
  let ch='<div class="sec">'+(S.MAP_ONLY_ONLINE?'Сейчас на линии (':'На карте (')+withGeo.length+')</div>';
  if(!withGeo.length)ch+='<div class="map-empty"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg><span>'+(S.MAP_ONLY_ONLINE?'Сейчас нет водителей в сети с активной геолокацией.':'Пока ни одно устройство не передало координаты.')+'</span></div>';
  else ch+=withGeo.map(d=>{const g0=devGeo(d)||{},live=isLive(d),spd=typeof g0.spd==="number"&&g0.spd>2?" · "+g0.spd+" км/ч":"",gpsAge=g0.gt?" · GPS "+ago(g0.gt):"";return'<div class="row map-drv-row" data-act="focus" data-id="'+esc(d.id)+'"><div class="rm"><div class="rt" style="display:flex;align-items:center;gap:6px"><span class="dot'+(live?" on":"")+'"></span><span class="u-nm" data-no-i18n="1">'+esc(dispName(d))+'</span></div><div class="rs">'+(live?'<span class="u-live">На линии</span>'+esc(gpsAge):"обновлено "+ago(g0.gt||d.u.t))+esc(spd)+'</div></div><span class="map-chv">›</span></div>'}).join("");
  if(g("mapCards"))g("mapCards").innerHTML=ch;
 }

 Object.assign(Adm, { destroyMap, fitAllDrivers, syncMapMarkers, drawSubMap, drawMap });
 const preLoadAdmMap=()=>{if(navigator.onLine!==false)setTimeout(()=>ensureMapLibre().catch(()=>{}),3500)};
 if(document.readyState==="complete")preLoadAdmMap();
 else window.addEventListener("load",preLoadAdmMap,{once:true});
})(window.Adm);
