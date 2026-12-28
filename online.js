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

  function loadScript(src, timeoutMs){
    return new Promise((res, rej) => {
      let done = false;
      const s = document.createElement('script');
      const tm = setTimeout(() => {
        if (done) return;
        done = true;
        try { s.remove(); } catch(e){}
        rej(new Error('timeout:' + src));
      }, timeoutMs || 12000);
      s.src = src;
      s.onload = () => { if (done) return; done = true; clearTimeout(tm); res(); };
      s.onerror = () => { if (done) return; done = true; clearTimeout(tm); try { s.remove(); } catch(e){} rej(new Error(src)); };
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

  const WORKER_AUTH_URL = 'https://eurobaza.vazgenstepanyan2002.workers.dev';
  async function callWorkerAuth(path, payload){
    if (!window.firebase || !firebase.apps || !firebase.apps.length) throw new Error('no-firebase');
    const u = firebase.auth().currentUser;
    if (!u) throw new Error('no-auth');
    const tok = await u.getIdToken();
    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const tm = ac ? setTimeout(() => ac.abort(), 12000) : null;
    try {
      const res = await fetch(WORKER_AUTH_URL + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + tok },
        body: JSON.stringify(payload || {}),
        signal: ac ? ac.signal : undefined
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, data };
    } finally {
      if (tm) clearTimeout(tm);
    }
  }
  window._callWorkerAuth = callWorkerAuth;

  let _refreshInFlight = null;
  function trySilentRefresh(expectedUid){
    if (_refreshInFlight) return _refreshInFlight;
    let key = '', devId = '', devToken = '';
    try {
      key = localStorage.getItem('USER_KEY') || '';
      devId = localStorage.getItem('DEV_ID') || '';
      devToken = localStorage.getItem('DEV_TOKEN') || '';
    } catch(e){}
    if (!key || !devId || !devToken) return Promise.resolve(false);
    if (navigator.onLine === false) return Promise.resolve(null);
    _refreshInFlight = Promise.race([
      callWorkerAuth('/auth/refresh', { key, devId, devToken }).then(res => {
        if (!res) return null;
        const data = res.data || {};
        if (res.ok && data.ok) {
          const gotUid = String(data.uid || '').trim();
          if (expectedUid && gotUid && gotUid !== String(expectedUid).trim()) return false;
          window._fbSessionMissing = false;
          window._sessReauthShown = false;
          return true;
        }
        if (data.code === 'TOKEN_INVALID') {
          try { localStorage.removeItem('DEV_TOKEN'); } catch(e){}
          return false;
        }
        if (res.status === 401) {
          return null;
        }
        if (res.status === 403 && (data.code === 'DEV_BLOCKED' || data.code === 'ACC_BLOCKED')) {
          try { localStorage.removeItem('DEV_TOKEN'); } catch(e){}
          return false;
        }
        return null;
      }).catch(() => null),
      new Promise(res => setTimeout(() => res(null), 6000))
    ]).finally(() => { _refreshInFlight = null; });
    return _refreshInFlight;
  }

  function verifyFbSession(uid){
    try {
      if (!window.firebase || !firebase.apps || !firebase.apps.length) return Promise.resolve(null);
      if (navigator.onLine === false) return Promise.resolve(null);
      const u = firebase.auth().currentUser;
      const cleanUid = String(uid || '').trim();
      if (!u || !u.uid || !cleanUid) return Promise.resolve(null);
      try { localStorage.setItem('FB_ANON_UID', String(u.uid)); } catch(e){}
      const readOnce = () => firebase.database().ref('sessions/' + u.uid + '/uid').once('value').then(s => String(s.val() || '') === cleanUid).catch(() => null);
      return Promise.race([
        readOnce().then(ok => {
          if (ok === true) { window._fbSessionMissing = false; return true; }
          if (ok === null) return null;
          return new Promise(r => setTimeout(r, 800)).then(readOnce).then(ok2 => {
            if (ok2 === true) { window._fbSessionMissing = false; return true; }
            if (ok2 === null) return null;
            return trySilentRefresh(cleanUid).then(refOk => {
              if (refOk === true) { window._fbSessionMissing = false; return true; }
              if (refOk === null) return null;
              window._fbSessionMissing = true;
              return false;
            });
          });
        }),
        new Promise(res => setTimeout(() => res(null), 11000))
      ]);
    } catch(e){ return Promise.resolve(null); }
  }
  function clearFbSession(){
    try {
      if (!window.firebase || !firebase.apps || !firebase.apps.length) return Promise.resolve(false);
      const u = firebase.auth().currentUser;
      if (!u || !u.uid) return Promise.resolve(false);
      let key = '', devId = '';
      try { key = localStorage.getItem('USER_KEY') || ''; devId = localStorage.getItem('DEV_ID') || ''; } catch(e){}
      return Promise.race([
        callWorkerAuth('/auth/logout', { key, devId }).then(r => r.ok).catch(() => false),
        new Promise(res => setTimeout(() => res(false), 1500))
      ]);
    } catch(e){ return Promise.resolve(false); }
  }
  window._clearFbSession = clearFbSession;

  function ensureClientAuth(){
    try { firebase.initializeApp(FIREBASE_CONFIG); } catch(e){}
    const auth = firebase.auth();
    const setPersist = () => {
      try {
        if (auth.setPersistence && firebase.auth && firebase.auth.Auth && firebase.auth.Auth.Persistence && firebase.auth.Auth.Persistence.LOCAL) {
          return auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {});
        }
      } catch(e){}
      return Promise.resolve();
    };
    return setPersist().then(() => new Promise((resolve, reject) => {
      let settled = false;
      let unsub = null;
      const tm = setTimeout(() => {
        if (settled) return;
        settled = true;
        try { if (unsub) unsub(); } catch(e){}
        reject(new Error('auth-timeout'));
      }, 12000);
      const done = u => {
        if (settled) return;
        settled = true;
        clearTimeout(tm);
        let savedUid = '', savedKey = '';
        try { savedUid = localStorage.getItem('ADM_UID') || ''; savedKey = localStorage.getItem('USER_KEY') || ''; } catch(e){}
        const finish = () => {
          window._fbAuthDone = true;
          if (window._triggerGeo) setTimeout(() => window._triggerGeo(true), 300);
          if (_authReadyRes) { _authReadyRes(u); _authReadyRes = null; }
          resolve(u);
        };
        if (u && u.uid && savedUid && savedKey) {
          verifyFbSession(savedUid).then(finish, finish);
        } else {
          finish();
        }
      };
      unsub = auth.onAuthStateChanged(u => {
        if (u) {
          try { if (unsub) unsub(); } catch(e){}
          done(u);
        } else {
          auth.signInAnonymously().then(cred => {
            try { if (unsub) unsub(); } catch(e){}
            done(cred && cred.user ? cred.user : auth.currentUser);
          }).catch(err => {
            if (settled) return;
            settled = true;
            clearTimeout(tm);
            try { if (unsub) unsub(); } catch(e){}
            reject(err);
          });
        }
      });
    }));
  }

  function ensureBadge(){
    let b = g('onlineBadge');
    if (b) return b;
    b = document.createElement('span');
    b.id = 'onlineBadge';
    b.className = 'online-badge';
    const initCls = !navigator.onLine ? 'on-dot off' : (window._firebaseConnected === true ? 'on-dot' : 'on-dot connecting');
    b.title = !navigator.onLine ? 'Офлайн (нет интернета)' : 'Подключение к серверу...';
    b.innerHTML = '<i class="' + initCls + '"></i><b id="onCnt">-</b>';
    const h = document.querySelector('h2 .badge');
    if (h) h.after(b);
    else document.querySelector('h2')?.appendChild(b);
    return b;
  }

  function setCount(n){
    const b = ensureBadge();
    const dotClass = !navigator.onLine ? 'on-dot off' : (window._firebaseConnected === true ? 'on-dot' : 'on-dot connecting');
    const dot = b.querySelector('.on-dot');
    const cnt = b.querySelector('#onCnt');
    if (dot && cnt) {
      if (dot.className !== dotClass) dot.className = dotClass;
      const txt = String(n);
      if (cnt.textContent !== txt) cnt.textContent = txt;
    } else {
      b.innerHTML = '<i class="' + dotClass + '"></i><b id="onCnt">' + n + '</b>';
    }
    b.dataset.n = n;
    b.title = !navigator.onLine ? 'Офлайн (нет интернета)' : (window._firebaseConnected === true ? 'Сейчас в приложении: ' + n : 'Подключение к серверу...');
  }

  let db = null, ref = null, hbTimer = null, renderTimer = null;
  let bgOffTimer = null, bgGoOffTimer = null, reconnTimer = null, reconnResumeTimer = null, isBgOffline = false, isSoftOffline = false;
  let serverOffset = 0, armedUid = '', lastSessFix = 0;
  const TTL = 60 * 1000, HB = 20 * 1000, BG_OFFLINE_MS = 45 * 1000;
  let last = {};
  const srvNow = () => Date.now() + serverOffset;
  const serverTs = () => (window.firebase && firebase.database && firebase.database.ServerValue && firebase.database.ServerValue.TIMESTAMP) || Date.now();

  function syncConnStatus(connected){
    window._firebaseConnected = connected;
    if (typeof window._syncProfileStatus === 'function') window._syncProfileStatus();
    const b = g('onlineBadge');
    if (!b) return;
    const dot = b.querySelector('.on-dot');
    if (!dot) return;
    if (!navigator.onLine){
      if (dot.className !== 'on-dot off') dot.className = 'on-dot off';
      b.title = 'Офлайн (нет интернета)';
    } else if (!connected){
      if (dot.className !== 'on-dot connecting') dot.className = 'on-dot connecting';
      b.title = 'Подключение к серверу...';
    } else {
      if (dot.className !== 'on-dot') dot.className = 'on-dot';
      b.title = 'Сейчас в приложении: ' + (b.dataset.n || '1');
    }
  }

  function armDisconnect(aid){
    if (!ref || !aid) return;
    if (armedUid && armedUid !== aid) {
      try { ref.child(armedUid).onDisconnect().cancel().catch(()=>{}); } catch(e){}
    }
    armedUid = aid;
    try { ref.child(aid).onDisconnect().set({ t: 0 }).catch(()=>{}); } catch(e){}
  }

  function scheduleStuckReconnect(){
    clearTimeout(reconnTimer);
    if (!db || document.hidden || isBgOffline || !navigator.onLine || window._firebaseConnected === true) return;
    reconnTimer = setTimeout(() => {
      reconnTimer = null;
      if (!db || document.hidden || isBgOffline || !navigator.onLine || window._firebaseConnected === true) return;
      clearTimeout(reconnResumeTimer);
      isSoftOffline = true;
      try { db.goOffline(); } catch(e){}
      reconnResumeTimer = setTimeout(() => {
        reconnResumeTimer = null;
        if (!db || document.hidden || isBgOffline) return;
        isSoftOffline = false;
        try { db.goOnline(); } catch(e){}
      }, 250);
    }, 3500);
  }

  function start(){
    if (!window.firebase) return;
    try { firebase.initializeApp(FIREBASE_CONFIG); } catch(e){ }
    db = firebase.database();
    ref = db.ref('online');
    db.ref('.info/serverTimeOffset').on('value', snap => {
      serverOffset = Number(snap.val()) || 0;
      render();
    });
    ref.on('value', snap => { last = snap.val() || {}; render(); });

    const beat = () => {
      if (document.hidden || isBgOffline || !ref || !navigator.onLine) return;
      let u = '', aid = '', ukey = '';
      try { u = localStorage.getItem('USER_NAME') || ''; aid = localStorage.getItem('ADM_UID') || ''; ukey = localStorage.getItem('USER_KEY') || ''; } catch(e){}
      if (!u || !aid) return;
      armDisconnect(aid);
      ref.child(aid).set({ t: serverTs() }).catch(err => {
        const msg = String((err && (err.code || err.message)) || '');
        if (/permission/i.test(msg) && Date.now() - lastSessFix > 15000) {
          lastSessFix = Date.now();
          verifyFbSession(aid).then(ok => {
            if (ok === false && !window._sessReauthShown && !document.getElementById('authMdl') && window.openAuth) {
              window._sessReauthShown = true;
              window.openAuth();
            }
          });
        }
      });
    };
    window._onlineBeatNow = beat;
    window._onlineGoOfflineNow = uid => {
      const target = String(uid || '').trim();
      if (!ref || !target) return Promise.resolve(false);
      try { ref.child(target).onDisconnect().cancel().catch(()=>{}); } catch(e){}
      if (armedUid === target) armedUid = '';
      return ref.child(target).set({ t: 0 }).then(() => true).catch(() => false);
    };

    db.ref('.info/connected').on('value', snap => {
      const ok = !!snap.val();
      syncConnStatus(ok);
      if (ok) {
        clearTimeout(reconnTimer); reconnTimer = null;
        if (!document.hidden && !isBgOffline) beat();
      } else if (!document.hidden && !isBgOffline && navigator.onLine) {
        scheduleStuckReconnect();
      }
      render();
    });

    const wakeUp = () => {
      if (document.hidden) return;
      clearTimeout(bgOffTimer); bgOffTimer = null;
      clearTimeout(bgGoOffTimer); bgGoOffTimer = null;
      clearTimeout(reconnResumeTimer); reconnResumeTimer = null;
      if ((isBgOffline || isSoftOffline) && db) {
        isBgOffline = false;
        isSoftOffline = false;
        try { db.goOnline(); } catch(e){}
      }
      if (navigator.onLine && window._firebaseConnected !== true) {
        syncConnStatus(false);
        scheduleStuckReconnect();
      }
      beat();
      render();
    };

    window.addEventListener('online', () => {
      syncConnStatus(window._firebaseConnected === true);
      clearTimeout(reconnResumeTimer); reconnResumeTimer = null;
      if ((isBgOffline || isSoftOffline) && !document.hidden && db) {
        isBgOffline = false;
        isSoftOffline = false;
        try { db.goOnline(); } catch(e){}
      }
      if (!document.hidden && db && window._firebaseConnected !== true) {
        isSoftOffline = true;
        try { db.goOffline(); } catch(e){}
        reconnResumeTimer = setTimeout(() => {
          reconnResumeTimer = null;
          if (!document.hidden && !isBgOffline) { isSoftOffline = false; try { db.goOnline(); } catch(e){} }
        }, 180);
      }
      beat();
      render();
    });
    window.addEventListener('offline', () => {
      clearTimeout(reconnTimer); reconnTimer = null;
      syncConnStatus(false);
      render();
    });

    beat();
    hbTimer = setInterval(beat, HB);
    renderTimer = setInterval(() => { if (!document.hidden) render(); }, 5000);

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        clearTimeout(reconnTimer); reconnTimer = null;
        clearTimeout(reconnResumeTimer); reconnResumeTimer = null;
        try { if (window._flushBonusPending) window._flushBonusPending(); } catch(e){}
        clearTimeout(bgOffTimer);
        clearTimeout(bgGoOffTimer);
        bgOffTimer = setTimeout(() => {
          if (!document.hidden || !db) return;
          const finishOff = () => {
            clearTimeout(bgGoOffTimer); bgGoOffTimer = null;
            if (!document.hidden || !db || isBgOffline) return;
            isSoftOffline = false;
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
        wakeUp();
      }
    });
    window.addEventListener('pageshow', wakeUp);
    window.addEventListener('focus', wakeUp);
  }

  function render(){
    if (document.hidden) return;
    const now = srvNow();
    let n = 0;
    for (const k in last){
      const t = last[k] && last[k].t;
      if (typeof t === 'number' && t > 0 && now - t < TTL) n++;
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
    const srvTs = (window.firebase && firebase.database && firebase.database.ServerValue && firebase.database.ServerValue.TIMESTAMP) || Date.now();
    const out = {
      t: srvTs,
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
    if (!dbRef || !navigator.onLine || !curUid || !ls("USER_NAME") || !ls("USER_KEY")) return;
    const ref = dbRef.ref("users/" + curUid);
    if (curUid !== lastUid){ lastUid = curUid; lastSig = ""; }
    const p = payload();
    const sig = [p.devId, p.uname, p.ukey, p.cur, p.bonRaw, p.hist, p.specPts, p.v, p.lang, p.addr].join('|');
    if (sig === lastSig){ ref.child('t').set(p.t).catch(() => {}); return; }
    lastSig = sig;
    ref.update(p).catch(() => { lastSig = ''; });
  }

  // Принудительное обновление: красивое уведомление с обратным отсчётом (5 сек, если не занят)
  let pendingFU = 0, _fuDismissed = 0, _fuTimer = null, _fuLeft = 0;
  function busy(){
    if (window._ocrScanning) return true;
    const g = id => document.getElementById(id);
    const open = id => g(id) && g(id).classList.contains('open');
    return !!((g('a') && g('a').value.trim()) || (g('pn') && g('pn').value.trim()) ||
      ['ptMdl','ptAddMdl','cm','mapM','bnMdl','chatMdl','dmMdl','setMdl','authMdl','profMdl','lgM','tvMdl','ocrBonMdl','ocrCatMdl','ocrSrcMdl','kzMdl'].some(open) || !!g('ocrLiveCam'));
  }
  function stopFuTimer(){
    if (_fuTimer){ clearInterval(_fuTimer); _fuTimer = null; }
  }
  function hideFuToast(){
    stopFuTimer();
    const el = document.getElementById('fuToast');
    if (el) el.classList.remove('on');
  }
  async function applyFU(){
    if (pendingFU) lsSet('FU_SEEN', String(pendingFU));
    pendingFU = 0;
    hideFuToast();
    if (typeof window.runAppUpdate === 'function'){
      window.runAppUpdate();
      return;
    }
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations){
        const rs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(rs.map(r => r.update().catch(() => {})));
      }
    } catch(e){}
    location.reload();
  }
  function showFuToast(){
    if (!pendingFU || _fuDismissed === pendingFU) return;
    let el = document.getElementById('fuToast');
    if (!el){
      el = document.createElement('div');
      el.id = 'fuToast';
      el.className = 'fu-toast';
      el.innerHTML = '<div class="fu-ic"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg></div>'
        + '<div class="fu-tx"><b>Доступно обновление EuroBaza</b><small id="fuSub">Новая версия от администратора</small></div>'
        + '<button type="button" class="fu-btn" id="fuNow">Обновить</button>'
        + '<button type="button" class="fu-x" id="fuCls" aria-label="Закрыть">✕</button>';
      document.body.appendChild(el);
      const nowBtn = document.getElementById('fuNow');
      const clsBtn = document.getElementById('fuCls');
      if (nowBtn) nowBtn.onclick = () => applyFU();
      if (clsBtn) clsBtn.onclick = () => { _fuDismissed = pendingFU; hideFuToast(); };
    }
    const sub = document.getElementById('fuSub');
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => el.classList.add('on'));
    else el.classList.add('on');
    stopFuTimer();
    if (busy()){
      if (sub) sub.textContent = 'Новая версия от администратора';
      return;
    }
    _fuLeft = 5;
    if (sub) sub.textContent = 'Обновление через ' + _fuLeft + ' сек…';
    _fuTimer = setInterval(() => {
      if (document.hidden || busy()){
        stopFuTimer();
        if (sub) sub.textContent = 'Новая версия от администратора';
        return;
      }
      _fuLeft--;
      if (_fuLeft <= 0){ applyFU(); return; }
      if (sub) sub.textContent = 'Обновление через ' + _fuLeft + ' сек…';
    }, 1000);
  }
  function tryFU(){
    if (pendingFU && !document.hidden && _fuDismissed !== pendingFU) showFuToast();
  }

  function init(){
    const db = firebase.database();
    dbRef = db;

    let _watchedCarUid = "", _carRefW = null, _carFnW = null;
    const unwatchCar = () => {
      if (_carRefW && _carFnW) { try { _carRefW.off("value", _carFnW); } catch(e){} }
      _carRefW = null; _carFnW = null; _watchedCarUid = "";
    };
    const watchCar = () => {
      const uid = ls("ADM_UID") || "";
      if (!uid) { unwatchCar(); return; }
      if (uid === _watchedCarUid) return;
      unwatchCar();
      _watchedCarUid = uid;
      _carRefW = db.ref("users/" + uid + "/car");
      _carFnW = _carRefW.on("value", snap => {
        if (ls("ADM_UID") !== uid) return;
        const c = String(snap.val() || "").trim().toUpperCase();
        lsSet("USER_CAR", c);
        if (window._setDriverCar) window._setDriverCar(c);
      }, () => { unwatchCar(); });
    };

    const normKey = s => String(s || "").trim().toLowerCase().replace(/[.#$\[\]\/]+/g, "_").replace(/\s+/g, " ");
    const applySrvName = val => {
      const srv = String(val || "").trim();
      if (!srv || srv === ls("USER_NAME")) return;
      lsSet("USER_NAME", srv);
      const nk = normKey(srv);
      lsSet("USER_KEY", nk);
      lastSig = "";
      if (window._renderUserBtn) window._renderUserBtn();
      if (window._bindBlockWatch) window._bindBlockWatch(true);
      const pm = document.getElementById("profMdl");
      if (pm) {
        const sn = pm.querySelector(".sh-name");
        if (sn) sn.textContent = srv;
        const av = document.getElementById("pmAvBox");
        if (av && !av.querySelector("img")) av.textContent = srv.slice(0, 2).toUpperCase();
      }
    };
    let _watchedNameUid = "", _nameRefW = null, _nameFnW = null;
    const unwatchName = () => {
      if (_nameRefW && _nameFnW) { try { _nameRefW.off("value", _nameFnW); } catch(e){} }
      _nameRefW = null; _nameFnW = null; _watchedNameUid = "";
    };
    const watchName = () => {
      const uid = ls("ADM_UID") || "";
      if (!uid || window._fbSessionMissing) { unwatchName(); return; }
      if (uid === _watchedNameUid) return;
      unwatchName();
      _watchedNameUid = uid;
      _nameRefW = db.ref("users/" + uid + "/uname");
      _nameFnW = _nameRefW.on("value", snap => {
        if (ls("ADM_UID") !== uid) return;
        applySrvName(snap.val());
      }, () => { unwatchName(); });
    };

    let _pushedUid = "";
    const syncPushCtx = () => {
      const uCur = ls("ADM_UID") || "";
      if (!uCur) { _pushedUid = ""; return; }
      if (window.EuroPush && uCur !== _pushedUid) {
        _pushedUid = uCur;
        window.EuroPush.init({ role: 'driver', uid: uCur, db: db, auth: firebase.auth() });
      }
    };
    window._syncOnlineWatchers = () => { watchCar(); watchName(); syncPushCtx(); };
    watchCar();
    watchName();
    syncPushCtx();
    setInterval(() => {
      if (document.hidden) return;
      watchCar(); watchName(); syncPushCtx();
    }, 3000);

    window._admPushNow = push;
    const initUid = ls("ADM_UID") || "";
    if (initUid && !window._fbSessionMissing) {
      db.ref("users/" + initUid + "/uname").once("value").then(snap => {
        if (ls("ADM_UID") === initUid) applySrvName(snap.val());
        push();
      }).catch(() => push());
    } else {
      push();
    }
    setInterval(() => { if (!document.hidden && navigator.onLine) push(); }, 30000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden){ push(); tryFU(); } });
    db.ref('config/forceUpdate').on('value', snap => {
      const v = +snap.val() || 0;
      const seen = ls('FU_SEEN');
      if (seen === null){ lsSet('FU_SEEN', String(v)); return; }  // новое устройство: не перезагружаем
      if (v > (+seen || 0)){ pendingFU = v; _fuDismissed = 0; tryFU(); }
    }, () => {});
    db.ref('config/tariffs').on('value', snap => {
      const v = snap.val() || {};
      if (window.EB_CATALOG && typeof window.EB_CATALOG.applyTariffs === 'function') {
        window.EB_CATALOG.applyTariffs(v);
      }
    }, () => {});
    setInterval(() => { if (!document.hidden) tryFU(); }, 10000);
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
  let lastGeo = 0, geoInFlight = false, _forceGeo = false;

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

  function triggerGeo(force){
    if (force) _forceGeo = true;
    sendGeo();
  }
  window._triggerGeo = triggerGeo;

  window._pushGeoFromNav = function(rawLat, rawLon, rawSpdKmh){
    if (document.hidden || !navigator.onLine || !ls("USER_NAME")) return;
    const now = Date.now();
    if (now - lastGeo < 15000) return;
    const aid = ls("ADM_UID");
    if (!aid || !window.firebase || !firebase.apps || !firebase.apps.length || !window._fbAuthDone || window._fbSessionMissing) return;
    const lat = +(Number(rawLat).toFixed(6));
    const lon = +(Number(rawLon).toFixed(6));
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
    const spd = typeof rawSpdKmh === "number" && Number.isFinite(rawSpdKmh) && rawSpdKmh >= 0 ? Math.min(400, Math.round(rawSpdKmh)) : null;
    lastGeo = now;
    const payload = { lat, lon, gt: lastGeo };
    if (spd !== null) payload.spd = spd;
    firebase.database().ref("geo/" + aid).set(payload).catch(() => {});
  };

  async function sendGeo(){
    if (geoInFlight || document.hidden || !navigator.onLine || !ls("USER_NAME")) return;
    const now = Date.now();
    const isForced = _forceGeo;
    if (!isForced && now - lastGeo < 25000) return;
    geoInFlight = true;
    try {
      if (!(await canLocate())) { geoInFlight = false; return; }
      const aid = ls("ADM_UID");
      if (!aid || !window.firebase || !firebase.apps || !firebase.apps.length || !window._fbAuthDone || window._fbSessionMissing) { geoInFlight = false; return; }
      _forceGeo = false;

      if (window.GeoService) {
        window.GeoService.getPosition({ timeout: 10000, maximumAge: 0 }).then(g => {
          if (ls("ADM_UID") !== aid) return;
          const lat = +(Number(g && g.lat).toFixed(6));
          const lon = +(Number(g && g.lon).toFixed(6));
          if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
          const rawSpd = g && g.speed;
          const spd = typeof rawSpd === "number" && Number.isFinite(rawSpd) && rawSpd >= 0 ? Math.min(400, Math.round(rawSpd)) : null;
          lastGeo = Date.now();
          const payload = { lat, lon, gt: lastGeo };
          if (spd !== null) payload.spd = spd;
          return firebase.database().ref("geo/" + aid).set(payload).catch(() => {});
        }).catch(() => {}).finally(() => { geoInFlight = false; });
        return;
      }

      navigator.geolocation.getCurrentPosition(pos => {
        if (ls("ADM_UID") !== aid) { geoInFlight = false; return; }
        const lat = +(Number(pos.coords.latitude).toFixed(6));
        const lon = +(Number(pos.coords.longitude).toFixed(6));
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) { geoInFlight = false; return; }
        const rawSpd = pos.coords.speed;
        const spd = rawSpd != null && Number.isFinite(rawSpd) && rawSpd >= 0 ? Math.min(400, Math.round(rawSpd * 3.6)) : null;
        lastGeo = Date.now();
        const payload = { lat, lon, gt: lastGeo };
        if (spd !== null) payload.spd = spd;
        firebase.database().ref("geo/" + aid).set(payload).catch(() => {}).finally(() => { geoInFlight = false; });
      }, () => { geoInFlight = false; }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
    } catch(e) {
      geoInFlight = false;
    }
  }

  setInterval(sendGeo, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) setTimeout(() => triggerGeo(true), 800); });
  window.addEventListener("online", () => { if (!document.hidden) setTimeout(() => triggerGeo(true), 1000); });
  setTimeout(() => triggerGeo(true), 4000);
})();
