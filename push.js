// PUSH: фоновые Web Push уведомления EuroBaza (стандартный W3C Push API + VAPID + Cloudflare Worker)
(function(){
  'use strict';

  // Публичный VAPID-ключ (P-256 uncompressed, 65 байт в base64url). Приватный ключ хранится только в Cloudflare Worker.
  const VAPID_PUBLIC_KEY = 'BAMR18_N3u4d6CAT2meHqLrXIUvtZMmW2r6bzdyRD7B_80SP38L90NCVYrYhAjzC9IVmi0U7Tpj98IHcb8ixgTw';
  const LS_URL = 'PUSH_WORKER_URL';
  const LS_OPT_OUT = 'PUSH_OPT_OUT';

  let _ctx = { role: '', uid: '', db: null, auth: null };
  let _workerUrl = (() => { try { return localStorage.getItem(LS_URL) || ''; } catch (e) { return ''; } })();
  let _urlBound = false;
  let _syncInFlight = null;
  let _syncGen = 0;
  const _localDisabled = {};

  function optOutKey(role) {
    const r = role || _ctx.role;
    if (r === 'driver') return 'PUSH_OPT_OUT_drv';
    if (r === 'subadmin') return 'PUSH_OPT_OUT_sub';
    if (r === 'admin') return 'PUSH_OPT_OUT_adm';
    return LS_OPT_OUT;
  }

  function isOptedOut(role) {
    const r = role || _ctx.role;
    if (r === 'driver') return false;
    try {
      return localStorage.getItem(optOutKey(r)) === '1' || localStorage.getItem(LS_OPT_OUT) === '1';
    } catch (e) { return false; }
  }

  function ctxKey(role, uid) {
    const r = role !== undefined ? role : _ctx.role;
    const u = uid !== undefined ? uid : _ctx.uid;
    return String(r || '') + ':' + String(u || '');
  }

  function urlBase64ToUint8Array(base64String) {
    const clean = String(base64String || '').replace(/-/g, '+').replace(/_/g, '/');
    const pad = clean.length % 4 ? '='.repeat(4 - (clean.length % 4)) : '';
    const raw = atob(clean + pad);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function hashEndpoint(endpoint) {
    const s = String(endpoint || '');
    let h1 = 0x811c9dc5, h2 = 0x9e3779b1;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193);
      h2 = Math.imul(h2 ^ c, 0x85ebca6b);
    }
    return 'sub_' + (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
  }

  function makeSubId(endpoint, role) {
    const pref = role === 'driver' ? 'drv_' : (role === 'subadmin' ? 'sub_' : 'adm_');
    return pref + hashEndpoint(endpoint);
  }

  function isIosSafariBrowser() {
    try {
      const ua = navigator.userAgent || '';
      const isIos = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
      const standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
      return isIos && !standalone;
    } catch (e) { return false; }
  }

  function isSupported() {
    try {
      return typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    } catch (e) { return false; }
  }

  function getPermission() {
    if (!isSupported()) return 'unsupported';
    try { return Notification.permission || 'default'; } catch (e) { return 'default'; }
  }

  function normWorkerUrl(raw) {
    const s = String(raw || '').trim().replace(/\/+$/, '');
    if (!s) return '';
    if (!/^https:\/\/[a-z0-9.-]+(?::\d+)?(?:\/[^\s?#]*)?$/i.test(s)) return '';
    return s;
  }

  function getWorkerUrl() {
    return _workerUrl;
  }

  function cacheWorkerUrl(u) {
    _workerUrl = normWorkerUrl(u);
    try {
      if (_workerUrl) localStorage.setItem(LS_URL, _workerUrl);
      else localStorage.removeItem(LS_URL);
    } catch (e) {}
  }

  async function setWorkerUrl(raw) {
    const trimmed = String(raw || '').trim();
    const clean = normWorkerUrl(trimmed);
    if (trimmed && !clean) throw new Error('URL должен начинаться с https://');
    const db = _ctx.db || (window.firebase && firebase.apps && firebase.apps.length && firebase.database());
    if (!db) throw new Error('Нет подключения к базе');
    await db.ref('config/pushUrl').set(clean || null);
    cacheWorkerUrl(clean);
    return clean;
  }

  function getFbRefs() {
    const hasFb = typeof window !== 'undefined' && window.firebase && firebase.apps && firebase.apps.length;
    const auth = _ctx.auth || (hasFb && firebase.auth ? firebase.auth() : null);
    const db = _ctx.db || (hasFb && firebase.database ? firebase.database() : null);
    return { auth, db };
  }

  function bindConfigUrl() {
    if (_urlBound) return;
    const { db } = getFbRefs();
    if (!db) return;
    _urlBound = true;
    try {
      db.ref('config/pushUrl').on('value', snap => {
        cacheWorkerUrl(snap.val() || '');
      }, () => { _urlBound = false; });
    } catch (e) { _urlBound = false; }
  }

  async function getRegistration() {
    if (!('serviceWorker' in navigator)) return null;
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && reg.active) return reg;
      let tm = null;
      return await Promise.race([
        navigator.serviceWorker.ready,
        new Promise(res => { tm = setTimeout(() => res(null), 5000); })
      ]).finally(() => { if (tm) clearTimeout(tm); });
    } catch (e) { return null; }
  }

  function keysMatch(sub) {
    try {
      const cur = sub && sub.options && sub.options.applicationServerKey;
      if (!cur) return true;
      const curArr = new Uint8Array(cur);
      const want = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
      if (curArr.length !== want.length) return false;
      for (let i = 0; i < want.length; i++) if (curArr[i] !== want[i]) return false;
      return true;
    } catch (e) { return true; }
  }

  async function syncSubscription(force) {
    if (!isSupported()) return { ok: false, reason: isIosSafariBrowser() ? 'ios_pwa' : 'unsupported' };
    if (!force && isOptedOut(_ctx.role)) {
      return { ok: false, reason: 'opt_out' };
    }
    if (getPermission() !== 'granted') return { ok: false, reason: getPermission() };

    const { auth, db } = getFbRefs();
    const user = auth && auth.currentUser;
    if (!user || !user.uid || !db || !_ctx.role) return { ok: false, reason: 'no_auth' };
    if (_ctx.role === 'driver' && !_ctx.uid) return { ok: false, reason: 'no_uid' };

    if (_syncInFlight && !force) return _syncInFlight;
    if (force) _syncGen++;
    const gen = _syncGen;
    const snapRole = _ctx.role;
    const snapUid = _ctx.uid;
    const snapKey = ctxKey(snapRole, snapUid);

    const p = (async () => {
      try {
        const reg = await getRegistration();
        if (gen !== _syncGen) return { ok: false, reason: 'stale' };
        if (!reg || !reg.pushManager) return { ok: false, reason: 'no_sw' };
        let sub = await reg.pushManager.getSubscription();
        if (gen !== _syncGen) return { ok: false, reason: 'stale' };
        if (sub && !keysMatch(sub)) {
          try { await sub.unsubscribe(); } catch (e) {}
          sub = null;
        }
        if (!sub) {
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
          });
        }
        if (gen !== _syncGen) return { ok: false, reason: 'stale' };
        const json = sub.toJSON ? sub.toJSON() : null;
        if (!json || !json.endpoint || !json.keys || !json.keys.p256dh || !json.keys.auth) {
          return { ok: false, reason: 'bad_sub' };
        }
        const legacyId = hashEndpoint(json.endpoint);
        const subId = makeSubId(json.endpoint, snapRole);
        if (!force && isOptedOut(snapRole)) {
          return { ok: false, reason: 'opt_out' };
        }
        const rec = {
          endpoint: json.endpoint,
          keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
          role: snapRole,
          uid: snapRole === 'driver' ? String(snapUid) : snapRole,
          lang: (() => { try { return localStorage.getItem('LANG') || 'ru'; } catch (e) { return 'ru'; } })(),
          ua: String(navigator.userAgent || '').slice(0, 120),
          t: Date.now()
        };
        if (gen !== _syncGen) return { ok: false, reason: 'stale' };
        await db.ref('pushSubs/' + user.uid + '/' + subId).set(rec);
        if (gen !== _syncGen) {
          if (_localDisabled[snapKey] || isOptedOut(snapRole)) {
            db.ref('pushSubs/' + user.uid + '/' + subId).remove().catch(() => {});
          }
          return { ok: false, reason: 'stale' };
        }
        if (legacyId !== subId) {
          db.ref('pushSubs/' + user.uid + '/' + legacyId).remove().catch(() => {});
        }
        delete _localDisabled[snapKey];
        if (force || snapRole === 'driver') {
          try {
            localStorage.removeItem(optOutKey(snapRole));
            if (force && snapRole !== 'driver') localStorage.removeItem(LS_OPT_OUT);
          } catch (e) {}
        }
        return { ok: true, subId };
      } catch (e) {
        return { ok: false, reason: (e && e.code) || (e && e.message) || 'error' };
      } finally {
        if (_syncInFlight === p) _syncInFlight = null;
      }
    })();
    _syncInFlight = p;
    return p;
  }

  async function enable() {
    if (!isSupported()) return { ok: false, reason: isIosSafariBrowser() ? 'ios_pwa' : 'unsupported' };
    try {
      localStorage.removeItem(optOutKey(_ctx.role));
      if (_ctx.role !== 'driver') localStorage.removeItem(LS_OPT_OUT);
    } catch (e) {}
    delete _localDisabled[ctxKey()];
    let perm = getPermission();
    if (perm === 'default') {
      try { perm = await Notification.requestPermission(); } catch (e) { perm = 'denied'; }
    }
    if (perm !== 'granted') return { ok: false, reason: perm };
    return syncSubscription(true);
  }

  async function disable(keepOptOut = true) {
    _syncGen++;
    _syncInFlight = null;
    _localDisabled[ctxKey()] = true;
    if (keepOptOut) {
      try { localStorage.setItem(optOutKey(_ctx.role), '1'); } catch (e) {}
    }
    try {
      const { auth, db } = getFbRefs();
      const user = auth && auth.currentUser;
      const reg = await getRegistration();
      const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
      const endpoint = sub && sub.endpoint;
      if (user && user.uid && db && endpoint) {
        const legacyId = hashEndpoint(endpoint);
        const subId = _ctx.role ? makeSubId(endpoint, _ctx.role) : legacyId;
        await db.ref('pushSubs/' + user.uid + '/' + subId).remove().catch(() => {});
        if (legacyId !== subId) {
          await db.ref('pushSubs/' + user.uid + '/' + legacyId).remove().catch(() => {});
        }
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, reason: (e && e.message) || 'error' };
    }
  }

  async function isSubscribed() {
    if (!isSupported() || getPermission() !== 'granted') return false;
    if (isOptedOut(_ctx.role)) return false;
    if (_localDisabled[ctxKey()]) return false;
    try {
      const reg = await getRegistration();
      const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
      return Boolean(sub && sub.endpoint);
    } catch (e) { return false; }
  }

  function init(opts) {
    opts = opts || {};
    _syncGen++;
    _syncInFlight = null;
    if (opts.role) _ctx.role = opts.role;
    if (opts.uid !== undefined) _ctx.uid = String(opts.uid || '');
    if (opts.db) _ctx.db = opts.db;
    if (opts.auth) _ctx.auth = opts.auth;
    if (_ctx.role === 'driver') {
      try { localStorage.removeItem(optOutKey('driver')); } catch (e) {}
    }
    bindConfigUrl();
    if (getPermission() === 'granted') {
      syncSubscription(false).catch(() => {});
    }
  }

  async function send(payload) {
    const url = _workerUrl;
    if (!url || !payload || !payload.type) return { ok: false, skipped: true };
    const { auth } = getFbRefs();
    const user = auth && auth.currentUser;
    if (!user || typeof user.getIdToken !== 'function') return { ok: false, skipped: true };
    try {
      const token = await user.getIdToken();
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const tid = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
      try {
        const res = await fetch(url + '/push', {
          method: 'POST',
          headers: {
            'Authorization': 'Bearer ' + token,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(payload),
          signal: ctrl ? ctrl.signal : undefined
        });
        const data = await res.json().catch(() => ({ ok: res.ok }));
        return data;
      } finally {
        if (tid) clearTimeout(tid);
      }
    } catch (e) {
      return { ok: false, error: (e && e.message) || 'network' };
    }
  }

  window.EuroPush = {
    VAPID_PUBLIC_KEY,
    isSupported,
    isIosSafariBrowser,
    getPermission,
    getWorkerUrl,
    setWorkerUrl,
    init,
    syncSubscription,
    enable,
    disable,
    isSubscribed,
    send,
    urlBase64ToUint8Array,
    hashEndpoint,
    makeSubId
  };
})();
