// ONLINE: счётчик присутствия через Firebase Realtime Database
(function(){
  const g = id => document.getElementById(id);
  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyCR8uHLrEMGDd-sbMidapnuaRdFK3fNdng",
    authDomain: "eurobaza-c5aa5.firebaseapp.com",
    databaseURL: "https://eurobaza-c5aa5-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "eurobaza-c5aa5"
  };

  let _authReadyRes = null;
  window._fbAuthDone = false;
  window._fbAuthReady = new Promise(r => { _authReadyRes = r; });

  function loadScript(src){
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => res();
      s.onerror = () => rej(new Error(src));
      document.head.appendChild(s);
    });
  }

  function loadSDK(){
    if (window.firebase && window.firebase.database && window.firebase.auth) return Promise.resolve();
    const base = 'https://www.gstatic.com/firebasejs/10.12.2/';
    const pApp = window.firebase ? Promise.resolve() : loadScript(base + 'firebase-app-compat.js');
    return pApp.then(() => Promise.all([
      window.firebase && window.firebase.auth ? Promise.resolve() : loadScript(base + 'firebase-auth-compat.js'),
      window.firebase && window.firebase.database ? Promise.resolve() : loadScript(base + 'firebase-database-compat.js')
    ]));
  }

  function syncFbSession(uid, key){
    try {
      if (!window.firebase || !firebase.apps || !firebase.apps.length) return Promise.resolve(false);
      const u = firebase.auth().currentUser;
      const cleanUid = String(uid || '').trim();
      if (!u || !u.uid || !cleanUid) return Promise.resolve(false);
      const rec = { uid: cleanUid, t: Date.now() };
      const cleanKey = String(key || '').trim();
      if (cleanKey) rec.key = cleanKey;
      return Promise.race([
        firebase.database().ref('sessions/' + u.uid).set(rec).then(() => true).catch(() => false),
        new Promise(res => setTimeout(() => res(false), 2500))
      ]);
    } catch(e){ return Promise.resolve(false); }
  }
  function clearFbSession(){
    try {
      if (!window.firebase || !firebase.apps || !firebase.apps.length) return Promise.resolve(false);
      const u = firebase.auth().currentUser;
      if (!u || !u.uid) return Promise.resolve(false);
      return Promise.race([
        firebase.database().ref('sessions/' + u.uid).remove().then(() => true).catch(() => false),
        new Promise(res => setTimeout(() => res(false), 1200))
      ]);
    } catch(e){ return Promise.resolve(false); }
  }
  window._syncFbSession = syncFbSession;
  window._clearFbSession = clearFbSession;

  function ensureClientAuth(){
    try { firebase.initializeApp(FIREBASE_CONFIG); } catch(e){}
    const auth = firebase.auth();
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = u => {
        if (settled) return;
        settled = true;
        let savedUid = '', savedKey = '';
        try { savedUid = localStorage.getItem('ADM_UID') || ''; savedKey = localStorage.getItem('USER_KEY') || ''; } catch(e){}
        const finish = () => {
          window._fbAuthDone = true;
          if (_authReadyRes) { _authReadyRes(u); _authReadyRes = null; }
          resolve(u);
        };
        if (u && u.uid && savedUid && savedKey) {
          syncFbSession(savedUid, savedKey).then(finish, finish);
        } else {
          finish();
        }
      };
      const unsub = auth.onAuthStateChanged(u => {
        if (u) {
          try { unsub(); } catch(e){}
          done(u);
        } else {
          auth.signInAnonymously().then(cred => {
            try { unsub(); } catch(e){}
            done(cred && cred.user ? cred.user : auth.currentUser);
          }).catch(err => {
            try { unsub(); } catch(e){}
            reject(err);
          });
        }
      });
    });
  }

  function ensureBadge(){
    let b = g('onlineBadge');
    if (b) return b;
    b = document.createElement('span');
    b.id = 'onlineBadge';
    b.className = 'online-badge';
    b.title = 'Сейчас в приложении';
    b.innerHTML = '<i class="on-dot"></i><b id="onCnt">-</b>';
    const h = document.querySelector('h2 .badge');
    if (h) h.after(b);
    else document.querySelector('h2')?.appendChild(b);
    return b;
  }

  function setCount(n){
    const b = ensureBadge();
    const connState = window._firebaseConnected !== false && navigator.onLine;
    const dotClass = !navigator.onLine ? "on-dot off" : (window._firebaseConnected === false ? "on-dot connecting" : "on-dot");
    b.innerHTML = '<i class="' + dotClass + '"></i><b id="onCnt">' + n + '</b>';
    b.dataset.n = n;
  }

  let db = null, ref = null, hbTimer = null, renderTimer = null;
  let bgOffTimer = null, bgGoOffTimer = null, isBgOffline = false;
  const TTL = 60 * 1000, HB = 20 * 1000, BG_OFFLINE_MS = 45 * 1000;
  let last = {};

  function syncConnStatus(connected){
    window._firebaseConnected = connected;
    const b = g('onlineBadge');
    if (!b) return;
    const dot = b.querySelector('.on-dot');
    if (!dot) return;
    if (!navigator.onLine){
      dot.className = 'on-dot off';
      b.title = 'Офлайн (нет интернета)';
    } else if (!connected){
      dot.className = 'on-dot connecting';
      b.title = 'Подключение к серверу...';
    } else {
      dot.className = 'on-dot';
      b.title = 'Сейчас в приложении: ' + (b.dataset.n || '1');
    }
  }

  function start(){
    if (!window.firebase) return;
    try { firebase.initializeApp(FIREBASE_CONFIG); } catch(e){ }
    db = firebase.database();
    ref = db.ref('online');
    ref.on('value', snap => { last = snap.val() || {}; render(); });

    db.ref('.info/connected').on('value', snap => {
      syncConnStatus(!!snap.val());
    });
    window.addEventListener('online', () => syncConnStatus(true));
    window.addEventListener('offline', () => syncConnStatus(false));

    const beat = () => {
      if (document.hidden || isBgOffline) return;
      let u = "", aid = ""; try { u = localStorage.getItem("USER_NAME") || ""; aid = localStorage.getItem("ADM_UID") || ""; } catch(e){}
      if (!u || !aid) return;
      ref.child(aid).set({ t: Date.now() }).catch(()=>{});
    };
    window._onlineBeatNow = beat;
    beat();
    hbTimer = setInterval(beat, HB);
    renderTimer = setInterval(render, 5000);

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        try { if (window._flushBonusPending) window._flushBonusPending(); } catch(e){}
        clearTimeout(bgOffTimer);
        clearTimeout(bgGoOffTimer);
        bgOffTimer = setTimeout(() => {
          if (!document.hidden || !db) return;
          const finishOff = () => {
            clearTimeout(bgGoOffTimer); bgGoOffTimer = null;
            if (!document.hidden || !db || isBgOffline) return;
            isBgOffline = true;
            try { db.goOffline(); } catch(e){}
          };
          bgGoOffTimer = setTimeout(finishOff, 1200);
          try {
            const aid = localStorage.getItem('ADM_UID');
            if (ref && aid) {
              ref.child(aid).set({ t: 0 }).catch(() => {}).finally(finishOff);
              return;
            }
          } catch(e){}
          finishOff();
        }, BG_OFFLINE_MS);
      } else {
        clearTimeout(bgOffTimer); bgOffTimer = null;
        clearTimeout(bgGoOffTimer); bgGoOffTimer = null;
        if (isBgOffline && db) {
          isBgOffline = false;
          try { db.goOnline(); } catch(e){}
        }
        beat();
      }
    });
  }

  function render(){
    const now = Date.now();
    let n = 0;
    for (const k in last){
      const t = last[k] && last[k].t;
      if (typeof t === 'number' && now - t < TTL) n++;
    }
    setCount(n);
  }

  window.addEventListener('pagehide', () => {
    try { if (window._flushBonusPending) window._flushBonusPending(); } catch(e){}
    try { const aid = localStorage.getItem('ADM_UID'); if (ref && aid) ref.child(aid).set({ t: 0 }).catch(() => {}); } catch(e){}
  });

  let _sdkStarted = false, _sdkBooting = false, _sdkRetryTimer = null, _sdkRetryDelay = 4000;
  function tryBootOnline(){
    if (_sdkStarted || _sdkBooting) return;
    clearTimeout(_sdkRetryTimer); _sdkRetryTimer = null;
    _sdkBooting = true;
    ensureBadge();
    loadSDK().then(() => ensureClientAuth()).then(() => {
      _sdkBooting = false;
      _sdkStarted = true;
      _sdkRetryDelay = 4000;
      start();
    }).catch(() => {
      _sdkBooting = false;
      ensureBadge();
      syncConnStatus(false);
      if (navigator.onLine) {
        _sdkRetryTimer = setTimeout(tryBootOnline, _sdkRetryDelay);
        _sdkRetryDelay = Math.min(_sdkRetryDelay * 2, 30000);
      }
    });
  }
  window._retryFbBoot = tryBootOnline;
  function boot(){
    tryBootOnline();
    window.addEventListener('online', () => { if (!_sdkStarted) { _sdkRetryDelay = 4000; tryBootOnline(); } });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !_sdkStarted) tryBootOnline(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

// ADMIN-SYNC: данные для административной панели (users/<id>) и команда обновления (config/forceUpdate)
(function(){
  const ls = k => { try { return localStorage.getItem(k); } catch(e){ return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch(e){} };
  // Отдельный закрытый идентификатор: не совпадает с публичным ONLINE_UID
  let AID = ls('ADM_UID') || '';
  let DEV_ID = ls('DEV_ID');
  if (!DEV_ID){ DEV_ID = 'd' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36); lsSet('DEV_ID', DEV_ID); }
  if (!ls('ADM_FIRST')) lsSet('ADM_FIRST', String(Date.now()));

  function curSummary(){
    let rows = [];
    try { rows = JSON.parse(ls('BON') || '[]'); } catch(e){}
    if (!Array.isArray(rows)) rows = [];
    let sum = 0, qty = 0;
    const cats = [];
    rows.forEach(c => {
      if (!c || !Array.isArray(c.subs)) return;
      let cs = 0, cq = 0;
      c.subs.forEach(s => {
        const q1 = +s.qty || 0, q2 = +s.qty2 || 0;
        cs += q1 * (+s.price || 0) + q2 * (+s.price2 || 0);
        cq += q1 + q2;
      });
      if (cq > 0) cats.push({ n: c.name, q: cq, s: cs });
      sum += cs; qty += cq;
    });
    return { sum: sum, qty: qty, cats: cats };
  }

  function payload(){
    const uname = ls('USER_NAME') || '';
    const ukey = ls('USER_KEY') || '';
    const rawBon = ls('BON');
    const specPts = ls('SPEC') || '';
    let addr = 0;
    try { addr = typeof P !== 'undefined' && Array.isArray(P) ? P.length : 0; } catch(e){}
    const out = {
      t: Date.now(),
      v: ls('APP_V') || '',
      lang: ls('LANG') || 'ru',
      ua: (navigator.userAgent || '').slice(0, 160),
      scr: screen.width + 'x' + screen.height,
      first: +ls('ADM_FIRST') || Date.now(),
      addr: addr,
      devId: DEV_ID,
      uname: uname,
      ukey: ukey,
      specPts: specPts,
      hist: ls('BON_HIST') || '{}'
    };
    if (rawBon !== null) {
      out.bonRaw = rawBon;
      out.cur = JSON.stringify(curSummary());
    }
    return out;
  }

  let dbRef = null, lastSig = '', lastUid = '';
  function push(){
    const curUid = ls("ADM_UID") || "";
    if (!dbRef || !curUid || !ls("USER_NAME") || !ls("USER_KEY")) return;
    const ref = dbRef.ref("users/" + curUid);
    if (curUid !== lastUid){ lastUid = curUid; lastSig = ""; }
    const p = payload();
    const sig = [p.devId, p.uname, p.ukey, p.cur, p.hist, p.specPts, p.v, p.lang, p.addr].join('|');
    if (sig === lastSig){ ref.child('t').set(Date.now()).catch(() => {}); return; }
    lastSig = sig;
    ref.update(p).catch(() => { lastSig = ''; });
  }

  // Принудительное обновление: применяется, когда в приложении ничего не заполняется
  let pendingFU = 0;
  function busy(){
    if (window._ocrScanning) return true;
    const g = id => document.getElementById(id);
    const open = id => g(id) && g(id).classList.contains('open');
    return !!((g('a') && g('a').value.trim()) || (g('pn') && g('pn').value.trim()) ||
      ['ptMdl','ptAddMdl','cm','mapM','bnMdl','chatMdl','dmMdl','setMdl','authMdl','profMdl','lgM','tvMdl','ocrBonMdl','ocrCatMdl','ocrSrcMdl','kzMdl'].some(open) || !!g('ocrLiveCam'));
  }
  async function applyFU(){
    lsSet('FU_SEEN', String(pendingFU));
    pendingFU = 0;
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations){
        const rs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(rs.map(r => r.update().catch(() => {})));
      }
    } catch(e){}
    location.reload();
  }
  function tryFU(){
    if (pendingFU && !document.hidden && !busy()) applyFU();
  }

  function init(){
    const db = firebase.database();
    dbRef = db;

    let _watchedCarUid = "", _carRefW = null, _carFnW = null;
    const watchCar = () => {
      const uid = ls("ADM_UID") || "";
      if (!uid || uid === _watchedCarUid) return;
      if (_carRefW && _carFnW) { try { _carRefW.off("value", _carFnW); } catch(e){} }
      _watchedCarUid = uid;
      _carRefW = db.ref("users/" + uid + "/car");
      _carFnW = _carRefW.on("value", snap => {
        const c = String(snap.val() || "").trim().toUpperCase();
        lsSet("USER_CAR", c);
        if (window._setDriverCar) window._setDriverCar(c);
      }, () => {});
    };

    const normKey = s => String(s || "").trim().toLowerCase().replace(/[.#$\[\]\/]+/g, "_").replace(/\s+/g, " ");
    const applySrvName = val => {
      const srv = String(val || "").trim();
      if (!srv || srv === ls("USER_NAME")) return;
      lsSet("USER_NAME", srv);
      const nk = normKey(srv);
      lsSet("USER_KEY", nk);
      const curUid = ls("ADM_UID") || "";
      if (curUid && window._syncFbSession) window._syncFbSession(curUid, nk);
      lastSig = "";
      if (window._renderUserBtn) window._renderUserBtn();
      const pm = document.getElementById("profMdl");
      if (pm) {
        const sn = pm.querySelector(".sh-name");
        if (sn) sn.textContent = srv;
        const av = document.getElementById("pmAvBox");
        if (av && !av.querySelector("img")) av.textContent = srv.slice(0, 2).toUpperCase();
      }
    };
    let _watchedNameUid = "", _nameRefW = null, _nameFnW = null;
    const watchName = () => {
      const uid = ls("ADM_UID") || "";
      if (!uid || uid === _watchedNameUid) return;
      if (_nameRefW && _nameFnW) { try { _nameRefW.off("value", _nameFnW); } catch(e){} }
      _watchedNameUid = uid;
      _nameRefW = db.ref("users/" + uid + "/uname");
      _nameFnW = _nameRefW.on("value", snap => {
        applySrvName(snap.val());
      }, () => {});
    };

    let _pushedUid = "";
    const syncPushCtx = () => {
      const uCur = ls("ADM_UID") || "";
      if (window.EuroPush && uCur && uCur !== _pushedUid) {
        _pushedUid = uCur;
        window.EuroPush.init({ role: 'driver', uid: uCur, db: db, auth: firebase.auth() });
      }
    };
    watchCar();
    watchName();
    syncPushCtx();
    setInterval(() => {
      watchCar(); watchName(); syncPushCtx();
    }, 3000);

    window._admPushNow = push;
    const initUid = ls("ADM_UID") || "";
    if (initUid) {
      db.ref("users/" + initUid + "/uname").once("value").then(snap => {
        applySrvName(snap.val());
        push();
      }).catch(() => push());
    } else {
      push();
    }
    setInterval(() => { if (!document.hidden) push(); }, 30000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden){ push(); tryFU(); } });
    db.ref('config/forceUpdate').on('value', snap => {
      const v = +snap.val() || 0;
      const seen = ls('FU_SEEN');
      if (seen === null){ lsSet('FU_SEEN', String(v)); return; }  // новое устройство: не перезагружаем
      if (v > (+seen || 0)){ pendingFU = v; tryFU(); }
    }, () => {});
    db.ref('config/tariffs').on('value', snap => {
      const v = snap.val() || {};
      if (window.EB_CATALOG && typeof window.EB_CATALOG.applyTariffs === 'function') {
        window.EB_CATALOG.applyTariffs(v);
      }
    }, () => {});
    setInterval(tryFU, 10000);
  }

  if (window._fbAuthReady) {
    window._fbAuthReady.then(() => {
      if (window.firebase && firebase.apps && firebase.apps.length && firebase.database) init();
    });
  } else {
    let tries = 0;
    const wait = setInterval(() => {
      tries++;
      if (window.firebase && firebase.apps && firebase.apps.length && firebase.database && window._fbAuthDone){
        clearInterval(wait);
        init();
      } else if (tries > 60) clearInterval(wait);
    }, 500);
  }
})();

// ADMIN-GEO: передача только текущего местоположения для карты админа
(function(){
  const ls = k => { try { return localStorage.getItem(k); } catch(e){ return null; } };
  let lastGeo = 0;

  async function canLocate(){
    if(window.GeoService)return window.GeoService.hasPermission();
    if (!navigator.geolocation) return false;
    try {
      if (navigator.permissions && navigator.permissions.query){
        const st = await navigator.permissions.query({ name: "geolocation" });
        return st.state === "granted";
      }
    } catch(e){}
    return false;
  }

  async function sendGeo(force){
    if ((document.hidden && !force) || !ls("USER_NAME")) return;
    const now = Date.now();
    if (!force && now - lastGeo < 25000) return;
    if (!force && !(await canLocate())) return;
    const aid = ls("ADM_UID");
    if (!aid || !window.firebase || !firebase.apps || !firebase.apps.length || !window._fbAuthDone) return;

    if (window.GeoService) {
      window.GeoService.getPosition({ timeout: 10000, maximumAge: force ? 0 : 15000 }).then(g => {
        lastGeo = Date.now();
        firebase.database().ref("users/" + aid).update({
          lat: +g.lat.toFixed(6),
          lon: +g.lon.toFixed(6),
          spd: g.speed,
          gt: lastGeo
        }).catch(() => {});
      }).catch(() => {});
      return;
    }

    navigator.geolocation.getCurrentPosition(pos => {
      lastGeo = Date.now();
      const lat = +pos.coords.latitude.toFixed(6);
      const lon = +pos.coords.longitude.toFixed(6);
      const spd = pos.coords.speed != null && isFinite(pos.coords.speed) ? Math.round(pos.coords.speed * 3.6) : null;
      firebase.database().ref("users/" + aid).update({
        lat: lat,
        lon: lon,
        spd: spd,
        gt: lastGeo
      }).catch(() => {});
    }, () => {}, { enableHighAccuracy: true, timeout: 10000, maximumAge: force ? 0 : 15000 });
  }

  window._sendGeoNow = force => {
    if (force) lastGeo = 0;
    return sendGeo(!!force);
  };
  setInterval(() => sendGeo(false), 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) setTimeout(() => sendGeo(false), 1500); });
  setTimeout(() => sendGeo(false), 4000);
  if (typeof location !== "undefined" && /[?&]ping_loc=1/.test(location.search || "")) {
    const runPing = () => {
      sendGeo(true);
      try { history.replaceState(null, "", location.pathname); } catch(e){}
      if (window.toast) window.toast("Координаты обновлены");
    };
    if (window._fbAuthReady) window._fbAuthReady.then(() => setTimeout(runPing, 600));
    else setTimeout(runPing, 2000);
  }
})();
