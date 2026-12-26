// AUTH-LIGHT: лёгкий вход по имени и 4-значному ПИН-коду
(function(){
  const g = id => document.getElementById(id);
  const ls = k => { try { return localStorage.getItem(k); } catch(e){ return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch(e){} };
  const lsDel = k => { try { localStorage.removeItem(k); } catch(e){} };

  const normKey = s => String(s || "").trim().toLowerCase().replace(/[.#$\[\]\/]+/g, "_").replace(/\s+/g, " ");
  function getDevId(){ let d = ls("DEV_ID"); if (!d){ d = "d" + Math.random().toString(36).slice(2, 12) + Date.now().toString(36); lsSet("DEV_ID", d); } return d; }
  let _devBlocked = false;

  function ensureModal(){
    let m = g("authMdl");
    if (m) return m;
    m = document.createElement("div");
    m.id = "authMdl";
    m.className = "cm open";
    m.innerHTML = '<div class="cm-b auth-box">'
      + '<div class="au-langs"><button type="button" data-al="ru">RU</button><button type="button" data-al="hy">ՀԱՅ</button><button type="button" data-al="en">EN</button></div>'
      + '<div class="au-logo"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg></div>'
      + '<div class="au-title">EuroBaza</div>'
      + '<div class="auth-sub">Введите имя и 4-значный код.<br>Новый профиль создастся автоматически.</div>'
      + '<div class="au-fld"><input id="auName" maxlength="32" autocomplete="name" placeholder=" "><label for="auName">Ваше имя</label><svg class="au-ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></div>'
      + '<div class="au-fld"><input id="auPin" class="au-pin" type="tel" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" placeholder=" "><label for="auPin">4-значный ПИН-код</label><svg class="au-ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></div>'
      + '<div id="auErr" class="auth-err"></div>'
      + '<div id="auInst" class="au-inst" hidden><div class="au-inst-l"><span class="au-inst-ic">📲</span><span id="auInstTxt"></span></div><button type="button" id="auInstBtn" class="au-inst-btn" hidden>Установить</button></div>'
      + '<button id="auGo" class="auth-ok"><span>Продолжить</span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 5l7 7-7 7"/></svg></button>'
      + '</div>';
    try {
      if (sessionStorage.getItem("EB_AUTH_ENTER") === "1") {
        sessionStorage.removeItem("EB_AUTH_ENTER");
        const b = document.body;
        if (b && b.classList) { b.classList.add("auth-enter"); setTimeout(() => b.classList.remove("auth-enter"), 560); }
      }
    } catch(e) {}
    const finishAuthTransition = (withReload, afterDone) => {
      if (btn) {
        btn.disabled = true;
        if (btn.classList) btn.classList.add("done");
        btn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
      }
      if (withReload) {
        try { sessionStorage.setItem("EB_AUTH_ENTER", "1"); } catch(e) {}
        setTimeout(() => { if (m && m.classList) m.classList.add("leaving-reload"); }, 240);
        setTimeout(() => location.reload(), 520);
      } else {
        setTimeout(() => {
          if (m && m.classList) m.classList.add("leaving");
          const b = document.body;
          if (b && b.classList) { b.classList.add("auth-enter"); setTimeout(() => b.classList.remove("auth-enter"), 560); }
        }, 240);
        setTimeout(() => { if (m && m.remove) m.remove(); if (afterDone) afterDone(); }, 660);
      }
    };
    document.body.appendChild(m);

    const nm = g("auName"), pn = g("auPin"), btn = g("auGo"), err = g("auErr");
    let submitting = false;
    pn.addEventListener("input", () => { pn.value = pn.value.replace(/\D/g, "").slice(0, 4); });
    nm.addEventListener("keydown", e => { if (e.key === "Enter") pn.focus(); });
    pn.addEventListener("keydown", e => { if (e.key === "Enter" && !submitting && !btn.disabled) submit(); });
    btn.onclick = submit;
    const updLangBtns = () => {
      const cur = (window.getLang && window.getLang()) || ls("LANG") || "ru";
      m.querySelectorAll("[data-al]").forEach(b => b.classList.toggle("on", b.dataset.al === cur));
    };
    const syncAuthInst = () => {
      const box = g("auInst"), txt = g("auInstTxt"), ib = g("auInstBtn");
      if (!box || !txt || !ib) return;
      const isSt = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
      if (isSt){ box.hidden = true; return; }
      const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      if (window._pwaPrompt){
        txt.textContent = "Установите приложение на экран для быстрого входа";
        ib.hidden = false;
        box.hidden = false;
        ib.onclick = async () => {
          const p = window._pwaPrompt;
          if (!p) return;
          p.prompt();
          const r = await p.userChoice.catch(() => ({}));
          if (r && r.outcome === "accepted"){ window._pwaPrompt = null; box.hidden = true; }
        };
      } else if (isIOS){
        txt.innerHTML = 'Для установки: нажмите <b>Поделиться</b> (□↑) → <b>На экран «Домой»</b>';
        ib.hidden = true;
        box.hidden = false;
      } else {
        txt.innerHTML = 'Для установки: откройте в <b>Chrome</b> → меню <b>⋮</b> → <b>На главный экран</b>';
        ib.hidden = true;
        box.hidden = false;
      }
    };
    window._updAuthInst = syncAuthInst;
    m.querySelectorAll("[data-al]").forEach(b => {
      b.onclick = () => {
        if (window.setAppLang) window.setAppLang(b.dataset.al);
        updLangBtns();
        syncAuthInst();
      };
    });
    updLangBtns();
    syncAuthInst();

    async function submit(){
      if (submitting) return;
      err.textContent = "";
      if (_devBlocked){ err.textContent = "Это устройство заблокировано администратором"; return; }
      const rawName = nm.value.trim();
      const key = normKey(rawName);
      const pin = pn.value.trim();
      if (rawName.length < 2){ err.textContent = "Введите имя (минимум 2 буквы)"; nm.focus(); return; }
      if (!/^\d{4}$/.test(pin)){ err.textContent = "Введите ровно 4 цифры кода"; pn.focus(); return; }
      const resetBtn = () => {
        submitting = false;
        btn.disabled = false;
        btn.innerHTML = '<span>Продолжить</span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 5l7 7-7 7"/></svg>';
      };
      submitting = true;
      if (!window._fbAuthDone && window._retryFbBoot) window._retryFbBoot();
      if ((!window.firebase || !firebase.apps || !firebase.apps.length || !window._fbAuthDone) && window._fbAuthReady){
        btn.disabled = true;
        btn.textContent = "Подключение...";
        try {
          await Promise.race([window._fbAuthReady, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 8000))]);
        } catch(e){}
        btn.disabled = false;
        btn.innerHTML = '<span>Продолжить</span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 5l7 7-7 7"/></svg>';
      }
      if (!window.firebase || !firebase.apps || !firebase.apps.length || !window._fbAuthDone){
        err.textContent = "Нет связи с сервером. Проверьте интернет";
        resetBtn();
        return;
      }

      btn.disabled = true;
      btn.textContent = "Проверка...";
      try {
        if (!window._callWorkerAuth) throw new Error("no-worker");
        const curUid = ls("ADM_UID") || "";
        const curKey = ls("USER_KEY") || "";
        const prefUid = (curUid && curKey && curKey === key) ? curUid : "";
        const res = await window._callWorkerAuth("/auth/login", {
          name: rawName,
          pin: pin,
          devId: getDevId(),
          preferredUid: prefUid
        });
        const data = res && res.data ? res.data : {};
        if (!res || !res.ok || !data.ok) {
          if (data.code === "DEV_BLOCKED") {
            _devBlocked = true;
            err.textContent = "Это устройство заблокировано администратором";
            resetBtn();
            btn.disabled = true;
            return;
          }
          if (data.code === "ACC_BLOCKED") {
            err.textContent = "Ваш профиль заблокирован администратором";
            resetBtn();
            return;
          }
          if (data.code === "BAD_PIN") {
            err.textContent = "Неверный 4-значный код для имени «" + (data.name || rawName) + "»";
            resetBtn();
            pn.focus();
            pn.select();
            return;
          }
          if (res && res.status === 429 || data.code === "RATE_LIMIT") {
            err.textContent = "Слишком много неверных попыток. Подождите 5 минут";
            resetBtn();
            return;
          }
          throw new Error(data.error || "auth-failed");
        }

        const uid = String(data.uid || "").trim();
        const finalName = String(data.name || rawName).trim();
        const finalKey = String(data.key || key).trim();
        const prevUid = ls("LAST_UID") || ls("ADM_UID") || "";
        const switched = Boolean(prevUid && prevUid !== uid);
        const clearProfileData = () => {
          lsDel("BON"); lsDel("BON_HIST"); lsDel("SPEC"); lsDel("USER_CAR"); lsDel("USER_AVATAR"); lsDel("USER_PERMS");
          lsDel("DM_NOTIF_ADM_T"); lsDel("DM_NOTIF_DLV_T");
          lsDel("CHAT_SEEN"); lsDel("DM_SEEN_ADM"); lsDel("DM_SEEN_DLV"); lsDel("DM_SEEN"); lsDel("CHAT_NOTIF_T"); lsDel("DM_NOTIF_T");
          window._userPerms = {};
          if (window._setDriverCar) window._setDriverCar("");
        };

        if (!data.isNew) {
          const db = firebase.database();
          const uSnap = await db.ref("users/" + uid).once("value");
          const uData = uSnap.val();
          if (uData && uData.blocked){
            window._fbSessionMissing = true;
            lsDel("DEV_TOKEN");
            if (window.EuroPush) EuroPush.disable(false).catch(() => {});
            if (window._clearFbSession) window._clearFbSession();
            err.textContent = "Ваш профиль заблокирован администратором";
            resetBtn();
            return;
          }
          if (switched) clearProfileData();
          window._fbSessionMissing = false;
          window._sessReauthShown = false;
          lsSet("ADM_UID", uid);
          lsSet("USER_NAME", finalName);
          lsSet("USER_KEY", finalKey);
          lsSet("LAST_UID", uid);
          if (data.devToken) lsSet("DEV_TOKEN", String(data.devToken));
          if (uData){
            if (typeof uData.hist === "string" && uData.hist.length > 2) lsSet("BON_HIST", uData.hist);
            if (typeof uData.bonRaw === "string" && uData.bonRaw.length > 2) lsSet("BON", uData.bonRaw);
            if (typeof uData.specPts === "string" && uData.specPts.length > 1) lsSet("SPEC", uData.specPts);
            if (uData.car) {
              const c = String(uData.car).toUpperCase();
              lsSet("USER_CAR", c);
              if (window._setDriverCar) window._setDriverCar(c);
            } else {
              lsDel("USER_CAR");
              if (window._setDriverCar) window._setDriverCar("");
            }
            try {
              const pObj = typeof uData.perms === "string" ? JSON.parse(uData.perms) : uData.perms;
              if (pObj && typeof pObj === "object") { window._userPerms = pObj; lsSet("USER_PERMS", JSON.stringify(pObj)); }
              else { window._userPerms = {}; lsDel("USER_PERMS"); }
            } catch(e) { window._userPerms = {}; lsDel("USER_PERMS"); }
            if (uData.chatSeen) lsSet("CHAT_SEEN", String(uData.chatSeen));
            if (uData.dmSeenAdm) lsSet("DM_SEEN_ADM", String(uData.dmSeenAdm));
            if (uData.dmSeenDlv) lsSet("DM_SEEN_DLV", String(uData.dmSeenDlv));
            if (!uData.dmSeenAdm && !uData.dmSeenDlv && uData.dmSeen){
              lsSet("DM_SEEN_ADM", String(uData.dmSeen));
              lsSet("DM_SEEN_DLV", String(uData.dmSeen));
            }
          } else {
            lsDel("USER_CAR"); lsDel("USER_PERMS"); window._userPerms = {};
            if (window._setDriverCar) window._setDriverCar("");
          }
          submitting = false;
          if (window._syncOnlineWatchers) window._syncOnlineWatchers();
          if (window._onlineBeatNow) window._onlineBeatNow();
          bindChat(); bindDm(); bindBlockWatch(true); if (window._admPushNow) window._admPushNow();
          window.toast && toast("С возвращением, " + finalName + "!");
          finishAuthTransition(true);
        } else {
          clearProfileData();
          window._fbSessionMissing = false;
          window._sessReauthShown = false;
          lsSet("ADM_UID", uid);
          lsSet("USER_NAME", finalName);
          lsSet("USER_KEY", finalKey);
          lsSet("LAST_UID", uid);
          if (data.devToken) lsSet("DEV_TOKEN", String(data.devToken));
          submitting = false;
          renderUserBtn();
          if (window._syncOnlineWatchers) window._syncOnlineWatchers();
          bindChat();
          bindDm();
          bindBlockWatch(true);
          reqNotifyPerm();
          window.toast && toast("Профиль создан: " + finalName);
          if (window._onlineBeatNow) window._onlineBeatNow();
          if (window._admPushNow) window._admPushNow();
          consumePendingPush();
          finishAuthTransition(false);
        }
      } catch(e) {
        err.textContent = "Ошибка соединения. Попробуйте ещё раз";
        resetBtn();
      }
    }
    setTimeout(() => { if (nm.value.trim()) pn.focus(); else nm.focus(); }, 100);
    return m;
  }
  function openAuth(){
    const savedName = ls("USER_NAME");
    const m = ensureModal();
    const nm = g("auName"), pn = g("auPin");
    if (savedName && nm && !nm.value) nm.value = savedName;
    if (nm && nm.value.trim() && pn) setTimeout(() => pn.focus(), 110);
    return m;
  }
  window.openAuth = openAuth;

  let _chatList = [], _chatOpen = false, _chatBound = false, _chatOff = null, _dmOffs = [], _msgAudioCtx = null;
  function playMsgTone(){
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!_msgAudioCtx || _msgAudioCtx.state === "closed") _msgAudioCtx = new AudioCtx();
      const ctx = _msgAudioCtx;
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.28);
    } catch(e){}
  }
  function alertNewDm(isDlv){
    try {
      if (ls("NO_VIB") !== "1") {
        if (window.vib) window.vib([120, 70, 120]);
        else if ("vibrate" in navigator) navigator.vibrate([120, 70, 120]);
      }
      playMsgTone();
    } catch(e){}
  }
  const esc = t => String(t == null ? "" : t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fmtTime = ms => ms ? String(new Date(ms).getHours()).padStart(2, "0") + ":" + String(new Date(ms).getMinutes()).padStart(2, "0") : "";

  function unreadCount(){
    const seen = +(ls("CHAT_SEEN") || 0), myUid = ls("ADM_UID") || "";
    return _chatList.filter(m => (m.t || 0) > seen && m.uid !== myUid).length;
  }
  function markChatSeen(){
    if (!_chatList.length) return;
    const maxT = Math.max.apply(null, _chatList.map(m => +m.t || 0));
    if (maxT > 0){
      lsSet("CHAT_SEEN", String(maxT));
      const uid = ls("ADM_UID");
      if (uid && window.firebase && firebase.apps && firebase.apps.length){
        try { firebase.database().ref("users/" + uid + "/chatSeen").set(maxT); } catch(e){}
      }
    }
    updBadges();
  }
  function updBadges(){
    const cN = unreadCount(), dN = dmUnreadCount();
    const nAdm = dmUnreadAdm(), nDlv = dmUnreadDlv();
    const setB = (id, v) => { const el = g(id); if (el){ el.textContent = v > 99 ? "99+" : String(v); el.hidden = v === 0; } };
    setB("usrBadge", dN);
    setB("pmDmBadge", dN);
    setB("dockChatBdg", cN);
    setB("dmTabAdmBdg", nAdm);
    setB("dmTabDlvBdg", nDlv);
  }
  const _dayLblCache = {};
  function dayLabel(ms){
    if(!ms)return"";const d=new Date(ms),n=new Date();
    const dy=d.getFullYear(),dm=d.getMonth(),dd=d.getDate();
    if(dy===n.getFullYear()&&dm===n.getMonth()&&dd===n.getDate())return"Сегодня";
    const y=new Date(n.getFullYear(),n.getMonth(),n.getDate()-1);
    if(dy===y.getFullYear()&&dm===y.getMonth()&&dd===y.getDate())return"Вчера";
    const lg=(window.getLang&&window.getLang())||ls("LANG")||"ru";
    const ck=lg+"|"+dy+"-"+dm+"-"+dd;
    if(_dayLblCache[ck])return _dayLblCache[ck];
    const loc=lg==="hy"?"hy-AM":(lg==="en"?"en-US":"ru-RU");
    return (_dayLblCache[ck]=d.toLocaleDateString(loc,{day:"numeric",month:"long"}));
  }
  function scrollChatBottom(box){
    if(!box)return;
    const go=()=>{box.scrollTop=box.scrollHeight;};
    if(typeof requestAnimationFrame==="function"){
      requestAnimationFrame(()=>{go();requestAnimationFrame(go);});
    }else go();
  }
  function avColor(s){
    const c=["#2563eb","#0891b2","#059669","#7c3aed","#db2777","#d97706","#4f46e5"];let h=0;
    for(let i=0;i<String(s).length;i++)h=(h*31+String(s).charCodeAt(i))|0;
    return c[Math.abs(h)%c.length];
  }
  const _crewCache = {}, _crewLoading = {};
  function crewBadgeHtml(car){
    const c = String(car || "").trim().toUpperCase();
    if (!c) return "";
    if (c === "ADMIN") return '<span class="ch-crew adm-c">🛡️ Админ</span>';
    return '<span class="ch-crew">🚚 ' + esc(c) + '</span>';
  }
  function getMsgCar(m){
    const my = ls("ADM_UID") || "";
    if (m.uid && m.uid === my){
      const uc = String(ls("USER_CAR") || "").trim().toUpperCase();
      if (uc) return uc;
      const mc = String(m.car || "").trim().toUpperCase();
      return mc === "ADMIN" ? "" : mc;
    }
    if (m.uid && _crewCache[m.uid] !== undefined) return _crewCache[m.uid];
    if (m.uid && !_crewLoading[m.uid] && window.firebase && firebase.apps && firebase.apps.length){
      _crewLoading[m.uid] = true;
      firebase.database().ref("users/" + m.uid + "/car").once("value").then(s => {
        const c = String(s.val() || "").trim().toUpperCase();
        _crewCache[m.uid] = c;
        if (_chatOpen) scheduleChatRender();
      }).catch(() => { _crewLoading[m.uid] = false; });
    }
    const mc = String(m.car || "").trim().toUpperCase();
    return mc === "ADMIN" ? "" : mc;
  }
  let _chatRenderSig = "", _crewRenderQueued = false;
  function scheduleChatRender(){
    if (_crewRenderQueued) return;
    _crewRenderQueued = true;
    Promise.resolve().then(() => { _crewRenderQueued = false; if (_chatOpen) renderChatRows(true); });
  }
  function renderChatRows(force){
    const box=g("chatMsgs");if(!box)return;const my=ls("ADM_UID")||"";
    const last=_chatList.length?_chatList[_chatList.length-1]:null;
    const sig=_chatList.length+":"+(last?(last.id||last.t||""):"")+":"+my;
    if(!force&&sig===_chatRenderSig&&box.childElementCount>0){scrollChatBottom(box);return;}
    _chatRenderSig=sig;
    if(!_chatList.length){box.innerHTML='<div class="ch-empty">Сообщений пока нет</div>';return}
    let ld="",h="";
    _chatList.forEach(m=>{
      const dl=dayLabel(m.t);if(dl&&dl!==ld){ld=dl;h+='<div class="ch-day">'+esc(dl)+'</div>'}
      const adm=m.adm===true,dlv=adm&&(m.role==="subadmin"||m.role==="delivery"||m.name==="Доставка");
      const isMainAdm=adm&&!dlv;
      const mine=Boolean(m.uid&&m.uid===my);
      const msgCar=!adm?getMsgCar(m):"";
      const rn=adm?(dlv?"Доставка":"Админ"):(m.name||"Водитель");
      const dispRn=mine?(ls("USER_NAME")||rn):rn;
      const cb=(!adm&&msgCar)?crewBadgeHtml(msgCar):"";
      const av=!mine?'<div class="ch-av" data-no-i18n="1" style="background:'+(adm?(dlv?"#0284c7":"#ca8a04"):avColor(rn))+'">'+(isMainAdm?"👑":esc(rn.trim().slice(0,2).toUpperCase()))+'</div>':'';
      const au=adm?('<div class="ch-au">'+(dlv?'👩‍💼 Доставка':'👑 Администратор')+'</div>')
        :(!mine?('<div class="ch-au">'+cb+'<span data-no-i18n="1">'+esc(rn)+'</span></div>'):(cb?'<div class="ch-au">'+cb+'<span data-no-i18n="1">'+esc(dispRn)+'</span></div>':''));
      const msgCls='ch-msg'+(mine?" mine":"")+(dlv?" dlv":(isMainAdm?(mine?" adm-crew":" adm adm-crew"):""));
      h+='<div class="ch-row'+(mine?" mine":"")+'">'+av+'<div class="'+msgCls+'">'+au+'<div class="ch-body"><span class="ch-txt" data-no-i18n="1">'+esc(m.txt||"")+'</span><span class="ch-tm">'+fmtTime(m.t)+'</span></div></div></div>';
    });
    box.innerHTML=h;scrollChatBottom(box);
  }
  function openChat(){
    if (window.checkUserPerm && !window.checkUserPerm("chat")) return;
    reqNotifyPerm();
    _chatOpen = true; markChatSeen();
    let m = g("chatMdl");
    if (!m){
      m = document.createElement("div"); m.id = "chatMdl"; m.className = "mdl";
      m.innerHTML = '<div class="mdl-b ch-box"><div class="ch-hd"><div class="ch-hd-l"><div class="ch-hd-ic">💬</div><div><div class="ch-hd-t">Общий чат</div><div class="ch-hd-s">Канал водителей EuroBaza</div></div></div><button type="button" class="ch-x" id="chClose" aria-label="Закрыть">✕</button></div><div id="chatMsgs" class="ch-list"></div><div class="ch-bar"><input id="chInp" maxlength="300" placeholder="Сообщение..."><button type="button" id="chSend" aria-label="Отправить"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg></button></div></div>';
      document.body.appendChild(m);
      const close = () => { _chatOpen = false; if (window.closeSheet) window.closeSheet(m); else m.classList.remove("open"); };
      g("chClose").onclick = close;
      m.onclick = e => { if (e.target === m) close(); };
      if (window.bindSheetDrag) window.bindSheetDrag(m, m.querySelector('.ch-box'), m.querySelector('.ch-hd'), () => { _chatOpen = false; });
      const inp = g("chInp"), snd = g("chSend");
      try { const saved = sessionStorage.getItem("DRAFT_CHAT"); if (saved) inp.value = saved; } catch(e){}
      inp.oninput = () => { try { sessionStorage.setItem("DRAFT_CHAT", inp.value); } catch(e){} };
      let sending = false;
      const sendMsg = async () => {
        if (sending) return;
        const txt = inp.value.trim(); if (!txt) return;
        sending = true; snd.disabled = true;
        try {
          if (!window._fbAuthDone && window._retryFbBoot) window._retryFbBoot();
          if (!window._fbAuthDone && window._fbAuthReady) { try { await Promise.race([window._fbAuthReady, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 5000))]); } catch(e){} }
          if (!window.firebase || !firebase.apps || !firebase.apps.length || !window._fbAuthDone){ window.toast && toast("Нет соединения с сервером", "err"); return; }
          inp.value = "";
          try { sessionStorage.removeItem("DRAFT_CHAT"); } catch(e){}
          try {
            const ref = firebase.database().ref("chat");
            const uname = ls("USER_NAME") || "Водитель", ucar = (ls("USER_CAR") || "").toUpperCase();
            await ref.push({ uid: ls("ADM_UID") || "", name: uname, car: ucar, txt: txt, t: firebase.database.ServerValue.TIMESTAMP });
            if (window.EuroPush) {
              EuroPush.send({ type: "chat", title: uname, body: txt.slice(0, 140), tag: "eurobaza-chat", action: "OPEN_CHAT" });
            }
          } catch(e){ inp.value = txt; window.toast && toast("Не удалось отправить сообщение", "err"); }
          inp.blur();
        } finally {
          sending = false; snd.disabled = false;
        }
      };
      snd.onclick = sendMsg;
      inp.onkeydown = e => { if (e.key === "Enter"){ e.preventDefault(); if (!sending && !snd.disabled) sendMsg(); } };
    }
    renderChatRows(); if (window.openSheet) window.openSheet(m); else m.classList.add("open");
    
  }
  window.openChat = openChat;
  let _dmList = [], _dmDlvList = [], _dmOpen = false, _dmActiveCh = "adm", _dmBound = false, _dmInit = false, _dmLastNotifT = +(ls("DM_NOTIF_T") || 0);
  function dmUnreadAdm(){
    const raw = ls("DM_SEEN_ADM");
    const seen = +(raw !== null ? raw : (ls("DM_SEEN") || 0));
    return _dmList.filter(m => (+m.t || 0) > seen && !!m.adm).length;
  }
  function dmUnreadDlv(){
    const raw = ls("DM_SEEN_DLV");
    const seen = +(raw !== null ? raw : (ls("DM_SEEN") || 0));
    return _dmDlvList.filter(m => (+m.t || 0) > seen && !!m.adm).length;
  }
  function dmUnreadCount(){
    return dmUnreadAdm() + dmUnreadDlv();
  }
  function markDmSeen(ch){
    const target = ch || _dmActiveCh;
    const curList = target === "dlv" ? _dmDlvList : _dmList;
    const maxT = curList.length ? Math.max.apply(null, curList.map(m => +m.t || 0)) : 0;
    if (maxT > 0){
      if (target === "dlv"){
        lsSet("DM_SEEN_DLV", String(maxT));
      } else {
        lsSet("DM_SEEN_ADM", String(maxT));
      }
      const uid = ls("ADM_UID");
      if (uid && window.firebase && firebase.apps && firebase.apps.length){
        try {
          const field = target === "dlv" ? "dmSeenDlv" : "dmSeenAdm";
          firebase.database().ref("users/" + uid + "/" + field).set(maxT);
        } catch(e){}
      }
    }
    updBadges();
  }
  function renderDmRows(){
    const box=g("dmMsgs");if(!box)return;
    const curList = _dmActiveCh === "dlv" ? _dmDlvList : _dmList;
    if(!curList.length){
      box.innerHTML='<div class="ch-empty">'+(_dmActiveCh === "dlv" ? "Сообщений от доставки пока нет" : "Сообщений от админа пока нет")+'</div>';
      return;
    }
    let ld="",h="";
    curList.forEach(m=>{
      const dl=dayLabel(m.t);if(dl&&dl!==ld){ld=dl;h+='<div class="ch-day">'+esc(dl)+'</div>'}
      const adm=!!m.adm;
      const isDeliv=adm&&(m.role==="subadmin"||m.role==="delivery"||m.name==="Доставка"||_dmActiveCh==="dlv");
      const myCb=!adm?crewBadgeHtml(ls("USER_CAR")||m.car||""):"";
      const au=adm?(isDeliv?'<div class="ch-au" style="color:#7dd3fc">👩‍💼 Доставка</div>':'<div class="ch-au" style="color:#fde047">👑 Администратор</div>'):(myCb?'<div class="ch-au">'+myCb+'<span data-no-i18n="1">'+esc(ls("USER_NAME")||m.name||"Водитель")+'</span></div>':'');
      h+='<div class="ch-row'+(!adm?" mine":"")+'"><div class="ch-msg'+(!adm?" mine":(isDeliv?" dlv":" adm"))+'">'+au+'<div class="ch-body"><span class="ch-txt" data-no-i18n="1">'+esc(m.txt||"")+'</span><span class="ch-tm">'+fmtTime(m.t)+'</span></div></div></div>';
    });
    box.innerHTML=h;scrollChatBottom(box);
  }
  function openDmChat(targetCh){
    if (window.checkUserPerm && !window.checkUserPerm("dm")) return;
    reqNotifyPerm();
    if(targetCh === "dlv" || targetCh === "adm") {
      _dmActiveCh = targetCh;
    } else {
      const uAdm = dmUnreadAdm(), uDlv = dmUnreadDlv();
      if(uAdm > 0) _dmActiveCh = "adm";
      else if(uDlv > 0) _dmActiveCh = "dlv";
      else _dmActiveCh = "adm";
    }
    _dmOpen = true;
    let m = g("dmMdl");
    if (m) m.remove();
    m = document.createElement("div"); m.id = "dmMdl"; m.className = "mdl";
    
    const isDlv = _dmActiveCh === "dlv";
    m.innerHTML = '<div class="mdl-b ch-box">'
      + '<div class="ch-hd">'
      + '  <div class="ch-hd-l"><div class="ch-hd-ic">✉️</div><div><div class="ch-hd-t" id="dmHdTitle">'+(isDlv?'Личный чат с Отделом доставки':'Личный чат с Админом')+'</div><div class="ch-hd-s">Прямой защищённый канал связи</div></div></div>'
      + '  <button type="button" class="ch-x" id="dmClose" aria-label="Закрыть">✕</button>'
      + '</div>'
      + '<div style="display:flex;gap:6px;padding:6px 14px 2px;background:rgba(15,23,36,.9);border-bottom:1px solid rgba(255,255,255,.08)">'
      + '  <button type="button" id="dmTabAdm" style="display:inline-flex;align-items:center;justify-content:center;flex:1;padding:7px;border-radius:10px;font-size:12px;font-weight:700;border:1px solid '+(isDlv?'transparent':'rgba(250,204,21,.5)')+';background:'+(isDlv?'transparent':'rgba(250,204,21,.18)')+';color:'+(isDlv?'#94a3b8':'#fde047')+';cursor:pointer"><span>👑 Чат с Админом</span><span id="dmTabAdmBdg" class="dm-tab-bdg" hidden>0</span></button>'
      + '  <button type="button" id="dmTabDlv" style="display:inline-flex;align-items:center;justify-content:center;flex:1;padding:7px;border-radius:10px;font-size:12px;font-weight:700;border:1px solid '+(isDlv?'rgba(56,189,248,.5)':'transparent')+';background:'+(isDlv?'rgba(56,189,248,.18)':'transparent')+';color:'+(isDlv?'#7dd3fc':'#94a3b8')+';cursor:pointer"><span>🚚 Чат с Доставкой</span><span id="dmTabDlvBdg" class="dm-tab-bdg" hidden>0</span></button>'
      + '</div>'
      + '<div id="dmMsgs" class="ch-list"></div>'
      + '<div class="ch-bar">'
      + '  <input id="dmInp" maxlength="300" placeholder="'+(isDlv?'Сообщение в отдел доставки...':'Сообщение админу...')+'">'
      + '  <button type="button" id="dmSend" aria-label="Отправить"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg></button>'
      + '</div>'
      + '</div>';
    document.body.appendChild(m);

    const close = () => { _dmOpen = false; if (window.closeSheet) window.closeSheet(m, () => { m.remove(); updBadges(); }); else { m.remove(); updBadges(); } };
    g("dmClose").onclick = close;
    m.onclick = e => { if (e.target === m) close(); };
    if (window.bindSheetDrag) window.bindSheetDrag(m, m.querySelector('.ch-box'), m.querySelector('.ch-hd'), () => { _dmOpen = false; m.remove(); updBadges(); });

    const tabAdm = g("dmTabAdm"), tabDlv = g("dmTabDlv"), titleEl = g("dmHdTitle"), inp = g("dmInp"), snd = g("dmSend");
    const loadDraft = () => {
      try {
        const dKey = "DRAFT_DM_" + _dmActiveCh;
        inp.value = sessionStorage.getItem(dKey) || "";
      } catch(e){}
    };
    loadDraft();
    inp.oninput = () => {
      try { sessionStorage.setItem("DRAFT_DM_" + _dmActiveCh, inp.value); } catch(e){}
    };
    tabAdm.onclick = () => {
      _dmActiveCh = "adm";
      tabAdm.style.borderColor = 'rgba(250,204,21,.5)'; tabAdm.style.background = 'rgba(250,204,21,.18)'; tabAdm.style.color = '#fde047';
      tabDlv.style.borderColor = 'transparent'; tabDlv.style.background = 'transparent'; tabDlv.style.color = '#94a3b8';
      titleEl.textContent = 'Личный чат с Админом';
      inp.placeholder = 'Сообщение админу...';
      loadDraft();
      markDmSeen("adm");
      renderDmRows();
    };
    tabDlv.onclick = () => {
      _dmActiveCh = "dlv";
      tabDlv.style.borderColor = 'rgba(56,189,248,.5)'; tabDlv.style.background = 'rgba(56,189,248,.18)'; tabDlv.style.color = '#7dd3fc';
      tabAdm.style.borderColor = 'transparent'; tabAdm.style.background = 'transparent'; tabAdm.style.color = '#94a3b8';
      titleEl.textContent = 'Личный чат с Отделом доставки';
      inp.placeholder = 'Сообщение в отдел доставки...';
      loadDraft();
      markDmSeen("dlv");
      renderDmRows();
    };

    let sending = false;
    const sendMsg = async () => {
      if (sending) return;
      const txt = inp.value.trim(); if (!txt) return;
      const ch = _dmActiveCh;
      sending = true; snd.disabled = true;
      try {
        if (!window._fbAuthDone && window._retryFbBoot) window._retryFbBoot();
        if (!window._fbAuthDone && window._fbAuthReady) {
          try { await Promise.race([window._fbAuthReady, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 5000))]); } catch(e){}
        }
        const myUid = ls("ADM_UID") || "";
        if (!myUid || !window.firebase || !firebase.apps || !firebase.apps.length || !window._fbAuthDone){
          window.toast && toast("Нет соединения с сервером", "err");
          return;
        }
        if (_dmActiveCh === ch) inp.value = "";
        try { sessionStorage.removeItem("DRAFT_DM_" + ch); } catch(e){}
        try {
          const path = "dm/" + myUid + (ch === "dlv" ? "/dlv" : "/adm");
          const ref = firebase.database().ref(path);
          const uname = ls("USER_NAME") || "Водитель", ucar = (ls("USER_CAR") || "").toUpperCase();
          await ref.push({ uid: myUid, name: uname, car: ucar, adm: false, txt: txt, t: firebase.database.ServerValue.TIMESTAMP });
          if (window.EuroPush) {
            EuroPush.send({
              type: ch === "dlv" ? "dm_to_dlv" : "dm_to_adm",
              title: uname,
              body: txt.slice(0, 140),
              tag: "eurobaza-dm-" + myUid,
              action: "OPEN_DM",
              uid: myUid
            });
          }
        } catch(e){
          if (_dmActiveCh === ch) inp.value = txt;
          else { try { sessionStorage.setItem("DRAFT_DM_" + ch, txt); } catch(err){} }
          window.toast && toast("Не удалось отправить сообщение", "err");
        }
        if (_dmActiveCh === ch) inp.blur();
      } finally {
        sending = false; snd.disabled = false;
      }
    };
    snd.onclick = sendMsg;
    inp.onkeydown = e => { if (e.key === "Enter"){ e.preventDefault(); if (!sending && !snd.disabled) sendMsg(); } };

    m.classList.add("open");
    renderDmRows();
    markDmSeen(_dmActiveCh);
  }
  window.openDmChat = openDmChat;
  function bindDm(){
    const myUid = ls("ADM_UID") || "";
    if (_dmBound || window._fbSessionMissing || !myUid || !window.firebase || !firebase.apps || !firebase.apps.length) return;
    _dmBound = true;
    const parseList = data => {
      if (!data || typeof data !== "object") return [];
      return Object.keys(data)
        .filter(k => k !== "adm" && k !== "dlv" && data[k] && typeof data[k] === "object" && ("txt" in data[k] || "t" in data[k]))
        .map(k => Object.assign({ k: k }, data[k]))
        .sort((a, b) => (+a.t || 0) - (+b.t || 0)).slice(-50);
    };
    let _dmAdmInit = false, _dmDlvInit = false, _legacyChecked = false;
    let _lastAdmNotifT = +(ls("DM_NOTIF_ADM_T") || _dmLastNotifT || 0);
    let _lastDlvNotifT = +(ls("DM_NOTIF_DLV_T") || _dmLastNotifT || 0);
    const handleCh = (ch, list) => {
      const isDlv = ch === "dlv";
      const inited = isDlv ? _dmDlvInit : _dmAdmInit;
      const lastT = isDlv ? _lastDlvNotifT : _lastAdmNotifT;
      if (inited) {
        const fresh = list.filter(m => (+m.t || 0) > lastT && !!m.adm);
        if (fresh.length) {
          const lastMsg = fresh[fresh.length - 1];
          const nt = +lastMsg.t || Date.now();
          if (isDlv) { _lastDlvNotifT = nt; lsSet("DM_NOTIF_DLV_T", String(nt)); }
          else { _lastAdmNotifT = nt; lsSet("DM_NOTIF_ADM_T", String(nt)); }
          if (nt > _dmLastNotifT) { _dmLastNotifT = nt; lsSet("DM_NOTIF_T", String(nt)); }
          if (!_dmOpen || document.hidden || ch !== _dmActiveCh) {
            const msgDlv = isDlv || lastMsg.role === "subadmin" || lastMsg.role === "delivery" || lastMsg.name === "Доставка";
            alertNewDm(msgDlv);
            const dmCh = msgDlv ? "dlv" : "adm";
            const rawDmTitle = msgDlv ? "Доставка" : "Админ";
            const dmTitle = window.i18nTranslateText ? window.i18nTranslateText(rawDmTitle) : rawDmTitle;
            pushSysNotify(dmTitle, String(lastMsg.txt || "").slice(0, 140), { tag: "eurobaza-dm-" + dmCh, action: "OPEN_DM", uid: dmCh });
          }
        }
      } else if (list.length) {
        const mx = Math.max.apply(null, list.map(m => +m.t || 0));
        if (isDlv && mx > _lastDlvNotifT) { _lastDlvNotifT = mx; lsSet("DM_NOTIF_DLV_T", String(mx)); }
        if (!isDlv && mx > _lastAdmNotifT) { _lastAdmNotifT = mx; lsSet("DM_NOTIF_ADM_T", String(mx)); }
        if (mx > _dmLastNotifT){ _dmLastNotifT = mx; lsSet("DM_NOTIF_T", String(_dmLastNotifT)); }
      }
      if (isDlv) { _dmDlvInit = true; _dmDlvList = list; }
      else { _dmAdmInit = true; _dmList = list; }
      _dmInit = _dmAdmInit || _dmDlvInit;
      if (_dmOpen && !document.hidden && ch === _dmActiveCh){ markDmSeen(_dmActiveCh); renderDmRows(); } else updBadges();
    };

    const db = firebase.database();
    const rAdm = db.ref("dm/" + myUid + "/adm").limitToLast(50);
    const rDlv = db.ref("dm/" + myUid + "/dlv").limitToLast(50);
    let fAdm = null, fDlv = null;
    const resetDmBind = () => {
      if (fAdm) { try { rAdm.off("value", fAdm); } catch(e){} fAdm = null; }
      if (fDlv) { try { rDlv.off("value", fDlv); } catch(e){} fDlv = null; }
      _dmOffs = [];
      _dmBound = false;
    };
    fAdm = rAdm.on("value", snap => {
      const list = parseList(snap.val() || {});
      if (list.length) _legacyChecked = true;
      if (!list.length && !_legacyChecked) {
        _legacyChecked = true;
        db.ref("dm/" + myUid).limitToLast(50).once("value").then(lsnap => {
          if (!_dmBound) return;
          const leg = parseList(lsnap.val() || {});
          if (!leg.length && _dmList.length) return;
          if (leg.length && _dmList.length) {
            const byK = {};
            leg.concat(_dmList).forEach(m => { byK[m.k] = m; });
            const merged = Object.keys(byK).map(k => byK[k]).sort((a, b) => (+a.t || 0) - (+b.t || 0)).slice(-50);
            handleCh("adm", merged);
            return;
          }
          handleCh("adm", leg);
        }).catch(() => { if (_dmBound && !_dmList.length) handleCh("adm", []); });
        return;
      }
      handleCh("adm", list);
    }, resetDmBind);
    fDlv = rDlv.on("value", snap => {
      handleCh("dlv", parseList(snap.val() || {}));
    }, resetDmBind);
    _dmOffs = [resetDmBind];
  }
  function openUserSettings(){
    let m = g("setMdl");
    if (m) m.remove();
    const curNav = ls("NAV") === "ya" ? "ya" : "sys";
    const curShift = ls("SHIFT_MODE") === "night" ? "night" : "day";
    const curLang = (window.getLang && window.getLang()) || ls("LANG") || "ru";
    const vibOn = ls("NO_VIB") !== "1";

    m = document.createElement("div");
    m.id = "setMdl";
    m.className = "cm open";
    m.innerHTML = '<div class="ios-set">'
      + '<div class="sheet-grab"></div>'
      + '<div class="ios-set-hd"><b>Настройки</b><button type="button" class="ios-set-x" id="stX" aria-label="Закрыть">✕</button></div>'
      + '<div class="ios-set-body">'
      + '<div class="ios-sec-t">Маршрут и навигация</div>'
      + '<div class="ios-grp">'
      + '  <div class="ios-row"><div><div class="ios-row-t">Навигатор</div><div class="ios-row-s">Приложение для ведения</div></div><div class="ios-seg" id="stNav"><button type="button" data-v="sys" class="'+(curNav==="sys"?"on":"")+'">Системный</button><button type="button" data-v="ya" class="'+(curNav==="ya"?"on":"")+'">Яндекс</button></div></div>'
      + '  <div class="ios-row"><div><div class="ios-row-t">Смена</div><div class="ios-row-s">Объезд Покр Кентрона днём</div></div><div class="ios-seg" id="stShift"><button type="button" data-v="day" class="'+(curShift==="day"?"on":"")+'">День</button><button type="button" data-v="night" class="'+(curShift==="night"?"on":"")+'">Ночь</button></div></div>'
      + '</div>'
      + '<div class="ios-sec-t">Интерфейс</div>'
      + '<div class="ios-grp">'
      + '  <div class="ios-lang-seg" id="stLang"><button type="button" data-v="ru" class="'+(curLang==="ru"?"on":"")+'">Русский</button><button type="button" data-v="hy" class="'+(curLang==="hy"?"on":"")+'">Հայերեն</button><button type="button" data-v="en" class="'+(curLang==="en"?"on":"")+'">English</button></div>'
      + '  <div class="ios-row"><div><div class="ios-row-t">Тактильный отклик</div><div class="ios-row-s">Вибрация при нажатиях</div></div><div id="stVib" class="ios-sw '+(vibOn?"on":"")+'" role="switch"></div></div>'
      + '</div>'
      + '<div class="ios-sec-t">Безопасность</div>'
      + '<div class="ios-grp"><div class="ios-pin-box"><input id="stOldPin" type="tel" inputmode="numeric" maxlength="4" placeholder="Старый ПИН"><input id="stNewPin" type="tel" inputmode="numeric" maxlength="4" placeholder="Новый ПИН"><button type="button" id="stSavePin">Изменить</button></div></div>'
      + '<div class="ios-grp" style="margin-bottom:0"><button type="button" class="ios-act-btn" id="stUpdBtn">Обновить версию приложения</button></div>'
      + '</div></div>';
    document.body.appendChild(m);

    const close = (instant) => { if (!instant && window.closeSheet) window.closeSheet(m, () => m.remove()); else m.remove(); };
    m.addEventListener("touchmove", ev => { if (!ev.target.closest(".ios-set-body")) ev.preventDefault(); }, { passive: false });
    g("stX").onclick = () => close();
    m.onclick = ev => { if (ev.target === m) close(); };
    if (window.bindSheetDrag) window.bindSheetDrag(m, m.querySelector('.ios-set'), m.querySelector('.ios-set'), () => close(true));

    m.querySelectorAll("#stNav button").forEach(b => b.onclick = () => {
      lsSet("NAV", b.dataset.v);
      m.querySelectorAll("#stNav button").forEach(x => x.classList.toggle("on", x === b));
      if (window.mountNavSwitch) window.mountNavSwitch();
      window.toast && toast(b.dataset.v === "ya" ? "Откроется Яндекс Навигатор" : "Откроется навигатор по умолчанию");
    });

    m.querySelectorAll("#stShift button").forEach(b => b.onclick = () => {
      if (window.checkUserPerm && !window.checkUserPerm("route_shift")) return;
      if (window.setShift) window.setShift(b.dataset.v);
      else lsSet("SHIFT_MODE", b.dataset.v);
      m.querySelectorAll("#stShift button").forEach(x => x.classList.toggle("on", x === b));
    });

    m.querySelectorAll("#stLang button").forEach(b => b.onclick = () => {
      if (window.checkUserPerm && !window.checkUserPerm("lang")) return;
      if (window.setAppLang) window.setAppLang(b.dataset.v);
      m.querySelectorAll("#stLang button").forEach(x => x.classList.toggle("on", x === b));
    });

    const sw = g("stVib");
    sw.onclick = () => {
      const next = !sw.classList.contains("on");
      sw.classList.toggle("on", next);
      if (next) lsDel("NO_VIB"); else lsSet("NO_VIB", "1");
      if (next && window.vib) window.vib(40);
    };

    const p1 = g("stOldPin"), p2 = g("stNewPin");
    [p1, p2].forEach(el => el.addEventListener("input", () => { el.value = el.value.replace(/\D/g, "").slice(0, 4); }));
    g("stSavePin").onclick = async () => {
      if (window.checkUserPerm && !window.checkUserPerm("pin")) return;
      const key = ls("USER_KEY"), oldV = p1.value.trim(), newV = p2.value.trim();
      if (!key) return;
      if (!/^\d{4}$/.test(oldV) || !/^\d{4}$/.test(newV)) { window.toast && toast("Введите 4 цифры старого и нового ПИН-кода", "err"); return; }
      if (!window._fbAuthDone && window._fbAuthReady) {
        try { await Promise.race([window._fbAuthReady, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 6000))]); } catch(e){}
      }
      if (!window.firebase || !firebase.apps || !firebase.apps.length || !window._fbAuthDone) { window.toast && toast("Нет соединения с сервером", "err"); return; }
      try {
        if (!window._callWorkerAuth) throw new Error("no-worker");
        const res = await window._callWorkerAuth("/auth/change-pin", { oldPin: oldV, newPin: newV, devId: getDevId() });
        const data = res && res.data ? res.data : {};
        if (!res || !res.ok || !data.ok) {
          if (data.code === "BAD_PIN") { window.toast && toast("Неверный старый ПИН-код", "err"); p1.focus(); return; }
          if (data.code === "ACC_BLOCKED") { window.toast && toast("Ваш профиль заблокирован администратором", "err"); return; }
          throw new Error(data.error || "change-pin-failed");
        }
        if (data.key) lsSet("USER_KEY", String(data.key));
        if (data.devToken) lsSet("DEV_TOKEN", String(data.devToken));
        p1.value = ""; p2.value = "";
        window.toast && toast("ПИН-код успешно изменён");
      } catch(err) { window.toast && toast("Ошибка сохранения", "err"); }
    };

    g("stUpdBtn").onclick = () => {
      if (window.runAppUpdate) window.runAppUpdate();
    };
  }
  let _updRunning = false;
  window.runAppUpdate = async function(){
    if (_updRunning) return;
    _updRunning = true;
    try { lsSet("FU_SEEN", String(Date.now())); } catch(err) {}
    const btn = g("stUpdBtn");
    if (btn) btn.disabled = true;
    let sp = g("updSplash");
    if (!sp) {
      sp = document.createElement("div");
      sp.id = "updSplash";
      sp.className = "upd-splash";
      sp.innerHTML = '<div class="upd-ring"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg></div>'
        + '<div class="upd-t">Обновление EuroBaza</div>'
        + '<div class="upd-s" id="updSplashSub">Очистка кэша…</div>';
      document.body.appendChild(sp);
    }
    const setStep = txt => { const sub = g("updSplashSub"); if (sub) sub.textContent = txt; };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => sp.classList.add("on"));
    else sp.classList.add("on");
    try {
      setStep("Очистка кэша…");
      if ("caches" in window) { const ks = await caches.keys(); await Promise.all(ks.map(k => caches.delete(k))); }
      setStep("Проверка новой версии…");
      if ("serviceWorker" in navigator) { const rs = await navigator.serviceWorker.getRegistrations(); await Promise.all(rs.map(r => r.update().catch(()=>{}))); }
    } catch(err) {}
    setStep("Перезапуск…");
    try { sessionStorage.setItem("EB_UPD_SPLASH", "1"); } catch(err) {}
    await new Promise(r => setTimeout(r, 240));
    if (window.NavBack && window.NavBack.suspend) window.NavBack.suspend();
    location.reload();
  };
  try {
    if (sessionStorage.getItem("EB_UPD_DONE") === "1") {
      sessionStorage.removeItem("EB_UPD_DONE");
      const finishFade = () => {
        const de = document.documentElement;
        if (de && de.classList) {
          de.classList.remove("eb-upd-in");
          setTimeout(() => {
            de.classList.remove("eb-upd-fade");
            if (window.toast) toast("Приложение обновлено");
          }, 420);
        }
      };
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => requestAnimationFrame(finishFade));
      else setTimeout(finishFade, 60);
    }
  } catch(err) {}
  function pickLocalAvatar(){
  return new Promise(res=>{
    const i=document.createElement("input");i.type="file";i.accept="image/*";
    i.onchange=()=>{
      const f=i.files&&i.files.item(0);if(!f)return res(null);
      const u=URL.createObjectURL(f),img=new Image();
      img.onload=()=>{
        URL.revokeObjectURL(u);
        const sz=140,c=document.createElement("canvas");c.width=sz;c.height=sz;
        const m=Math.min(img.width,img.height);
        c.getContext("2d").drawImage(img,(img.width-m)/2,(img.height-m)/2,m,m,0,0,sz,sz);
        res(c.toDataURL("image/jpeg",0.72));
      };
      img.onerror=()=>{URL.revokeObjectURL(u);res(null)};img.src=u;
    };i.click();
  });
}
function syncProfStatus(){
  const m=g("profMdl");if(!m)return;
  const dot=g("pmStDot"),txt=g("pmStTxt");if(!dot||!txt)return;
  const net=typeof navigator==="undefined"||navigator.onLine!==false;
  const isOn=net&&window._firebaseConnected===true;
  const nextState=isOn?"on":(net?"conn":"off");
  if(m.dataset.connState===nextState)return;
  m.dataset.connState=nextState;
  if(isOn){
    dot.style.background="";dot.style.boxShadow="";txt.textContent="В сети";
  }else if(net){
    dot.style.background="#facc15";dot.style.boxShadow="0 0 8px #facc15";txt.textContent="Подключение...";
  }else{
    dot.style.background="#ef4444";dot.style.boxShadow="0 0 8px #ef4444";txt.textContent="Офлайн";
  }
}
window._syncProfileStatus=syncProfStatus;
window.addEventListener("online",syncProfStatus);
window.addEventListener("offline",syncProfStatus);
function openProfileMenu(){
  reqNotifyPerm();
  let m=g("profMdl");if(m)m.remove();
  const nm=ls("USER_NAME")||"Водитель",car=(ls("USER_CAR")||"").toUpperCase(),av=ls("USER_AVATAR")||"";
  m=document.createElement("div");m.id="profMdl";m.className="cm sheet-ov open";
    const isOn = navigator.onLine && window._firebaseConnected === true;
    m.dataset.connState = isOn ? "on" : (navigator.onLine ? "conn" : "off");
    m.innerHTML='<div class="sheet-b"><div class="sheet-grab"></div><button type="button" class="sheet-x" id="pmX">✕</button>'
    +'<div class="sh-head"><div class="sh-av-wrap" id="pmAvBtn"><div class="sh-av" id="pmAvBox" data-no-i18n="1">'+(av?'<img src="'+esc(av)+'">':esc(nm.trim().slice(0,2).toUpperCase()))+'</div><span class="sh-cam"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg></span></div>'
    +'<div class="sh-name" data-no-i18n="1">'+esc(nm)+'</div>'
    +'<div class="sh-meta"><span class="sh-dot" id="pmStDot"'+(isOn?'':' style="background:'+(navigator.onLine?'#facc15':'#ef4444')+';box-shadow:0 0 8px '+(navigator.onLine?'#facc15':'#ef4444')+'"')+'></span><span id="pmStTxt">'+(isOn?'В сети':(navigator.onLine?'Подключение...':'Офлайн'))+'</span>'+(car&&car!=="ADMIN"?' · <b style="color:#6ee7b7"><span>Экипаж</span> <span data-no-i18n="1">'+esc(car)+'</span></b>':'')+'</div></div>'
    +'<div class="sh-group">'
    +'<button type="button" class="sh-row" id="pmDm"><span class="sh-ico" style="background:rgba(56,189,248,.16);color:#38bdf8"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg></span><span class="sh-lbl">Личные сообщения</span><span id="pmDmBadge" class="pm-bdg" hidden>0</span><span class="sh-chev">›</span></button>'
    +'<button type="button" class="sh-row" id="pmSet"><span class="sh-ico" style="background:rgba(148,163,184,.16);color:#e2e8f0"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></span><span class="sh-lbl">Настройки</span><span class="sh-chev">›</span></button>'
    +'<button type="button" class="sh-row" id="pmAdm"><span class="sh-ico" style="background:rgba(250,204,21,.15);color:#fde047"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></span><span class="sh-lbl">Админ-панель</span><span class="sh-chev">›</span></button>'
    +'</div><div class="sh-group" style="margin-top:10px">'
    +'<button type="button" class="sh-row sh-danger" id="pmOut"><span class="sh-ico" style="background:rgba(239,68,68,.15);color:#f87171"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg></span><span class="sh-lbl">Выйти из аккаунта</span></button>'
    +'</div><div id="pmVer" class="sh-ver"></div></div>';
  document.body.appendChild(m);
  const close=instant=>{if(!instant&&window.closeSheet)window.closeSheet(m,()=>m.remove());else m.remove()};
  m.onclick=ev=>{if(ev.target===m)close()};g("pmX").onclick=()=>close();
  if(window.bindSheetDrag)window.bindSheetDrag(m,m.querySelector('.sheet-b'),m.querySelector('.sheet-b'),()=>close(true));
  g("pmAvBtn").onclick=async()=>{const d=await pickLocalAvatar();if(!d)return;lsSet("USER_AVATAR",d);const b=g("pmAvBox");if(b)b.innerHTML='<img src="'+esc(d)+'">';window.toast&&toast("Фото сохранено")};
  g("pmDm").onclick=()=>{openDmChat()};
  g("pmSet").onclick=()=>{openUserSettings()};
  g("pmAdm").onclick=()=>{if(window.NavBack&&window.NavBack.suspend)window.NavBack.suspend();location.replace("admin.html")};
  if(window.getVerText)window.getVerText(v=>{const ve=g("pmVer");if(!ve)return;ve.innerHTML='<span>'+esc(v)+'</span> <span style="opacity:.65">›</span>';ve.style.cursor='pointer';ve.onclick=()=>{if(window.openChangelogModal)window.openChangelogModal(ls('APP_V')||'')}});
  g("pmOut").onclick=async()=>{if(typeof askC==="function"&&!(await askC("Выйти из профиля «"+nm+"» на этом телефоне? Данные останутся в облаке.","Выйти","👤")))return;close(true);const curUid=ls("ADM_UID");if(curUid)lsSet("LAST_UID",curUid);if(window._onlineGoOfflineNow&&curUid){try{await Promise.race([window._onlineGoOfflineNow(curUid),new Promise(r=>setTimeout(r,500))])}catch(e){}}if(window.EuroPush){try{await Promise.race([EuroPush.disable(false),new Promise(r=>setTimeout(r,600))])}catch(e){}}if(window._clearFbSession){try{await Promise.race([window._clearFbSession(),new Promise(r=>setTimeout(r,500))])}catch(e){}}lsDel("USER_NAME");lsDel("USER_KEY");lsDel("ADM_UID");lsDel("USER_CAR");lsDel("BON");lsDel("BON_HIST");lsDel("SPEC");lsDel("USER_AVATAR");lsDel("USER_PERMS");lsDel("DEV_TOKEN");window._userPerms={};if(window.NavBack&&window.NavBack.suspend)window.NavBack.suspend();location.replace(location.pathname)};
  updBadges();
}
let _blkBound = false, _usrBlkRefs = [], _devBlkRef = null;
  function unbindUserBlockWatch(){
    _usrBlkRefs.forEach(([r, fn]) => { try { r.off("value", fn); } catch(e){} });
    _usrBlkRefs = [];
  }
  function unbindBlockWatch(){
    unbindUserBlockWatch();
    if (_devBlkRef) { try { _devBlkRef[0].off("value", _devBlkRef[1]); } catch(e){} _devBlkRef = null; }
    _blkBound = false;
  }
  function bindBlockWatch(force){
    if (!window.firebase || !firebase.apps || !firebase.apps.length) return;
    if (_blkBound && !force) return;
    unbindUserBlockWatch();
    _blkBound = true;
    const db = firebase.database();
    const uid = ls("ADM_UID"), key = ls("USER_KEY"), devId = getDevId();
    const kick = (byDev) => {
      if (byDev) _devBlocked = true;
      const curUid = ls("ADM_UID") || uid || "";
      try { if (curUid) db.ref("online/" + curUid).set({ t: 0 }).catch(() => {}); } catch(e){}
      if (window.EuroPush) EuroPush.disable(false).catch(() => {});
      if (window._clearFbSession) window._clearFbSession();
      unbindUserBlockWatch();
      _blkBound = false;
      if (typeof _dmOffs !== "undefined" && _dmOffs.length) { _dmOffs.forEach(fn => { try { fn(); } catch(e){} }); _dmOffs = []; }
      if (typeof _chatOff === "function") { try { _chatOff(); } catch(e){} _chatOff = null; }
      _dmBound = false; _chatBound = false; _chatInit = false; _dmInit = false;
      _chatList = []; _dmList = []; _dmDlvList = []; _chatOpen = false; _dmOpen = false;
      ["chatMdl", "dmMdl"].forEach(id => { const el = g(id); if (el) el.classList.remove("open"); });
      ["profMdl", "setMdl"].forEach(id => { const el = g(id); if (el) el.remove(); });
      lsDel("USER_NAME"); lsDel("USER_KEY"); lsDel("ADM_UID"); lsDel("USER_CAR"); lsDel("BON"); lsDel("BON_HIST"); lsDel("SPEC"); lsDel("USER_AVATAR"); lsDel("USER_PERMS"); lsDel("DEV_TOKEN"); lsDel("DM_NOTIF_ADM_T"); lsDel("DM_NOTIF_DLV_T"); window._userPerms = {};
      if (window._setDriverCar) window._setDriverCar("");
      if (window._syncOnlineWatchers) window._syncOnlineWatchers();
      ensureModal();
      const err = g("auErr"), btn = g("auGo");
      if (err) err.textContent = byDev ? "Это устройство заблокировано администратором" : "Ваш профиль заблокирован администратором";
      if (btn && byDev) btn.disabled = true;
      const ub = g("usrBtn"); if (ub) ub.remove();
      updBadges();
    };
    if (!_devBlkRef) {
      const rDev = db.ref("accounts/__dev_" + devId + "/blocked");
      const fDev = rDev.on("value", s => {
        if (s.val()) kick(true);
        else if (_devBlocked){
          _devBlocked = false;
          const err = g("auErr"), btn = g("auGo");
          if (err) err.textContent = "";
          if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<span>Продолжить</span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 5l7 7-7 7"/></svg>';
          }
        }
      }, () => { _devBlkRef = null; });
      _devBlkRef = [rDev, fDev];
    }
    if (uid) {
      const rU = db.ref("users/" + uid + "/blocked");
      const fU = rU.on("value", s => { if (s.val()) kick(false); }, () => {});
      _usrBlkRefs.push([rU, fU]);
      const rP = db.ref("users/" + uid + "/perms");
      const fP = rP.on("value", s => {
        const raw = s.val();
        try {
          const v = typeof raw === "string" ? JSON.parse(raw) : raw;
          if (v && typeof v === "object") { window._userPerms = v; lsSet("USER_PERMS", JSON.stringify(v)); }
          else { window._userPerms = {}; lsDel("USER_PERMS"); }
        } catch(e) { window._userPerms = {}; lsDel("USER_PERMS"); }
      }, () => {});
      _usrBlkRefs.push([rP, fP]);
    }
    if (key) {
      const rA = db.ref("accounts/" + key + "/blocked");
      const fA = rA.on("value", s => { if (s.val()) kick(false); }, () => {});
      _usrBlkRefs.push([rA, fA]);
    }
  }
  window._bindBlockWatch = bindBlockWatch;
  let _chatInit = false, _lastNotifiedT = +(ls("CHAT_NOTIF_T") || 0);
  function reqNotifyPerm(){
    try {
      if ("Notification" in window) {
        const curUid = ls("ADM_UID") || "";
        if (Notification.permission === "default") {
          Notification.requestPermission().then(p => {
            if (p === "granted" && window.EuroPush && curUid) {
              EuroPush.init({ role: "driver", uid: curUid });
              EuroPush.syncSubscription(false).catch(() => {});
            }
          }).catch(() => {});
        } else if (Notification.permission === "granted" && window.EuroPush && curUid) {
          EuroPush.init({ role: "driver", uid: curUid });
        }
      }
    } catch(e){}
  }
  function pushSysNotify(title, body, opts){
    opts = opts || {};
    try {
      if (!("Notification" in window) || Notification.permission !== "granted") return;
      if (navigator.serviceWorker && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: "NOTIFY",
          title: title,
          body: body,
          tag: opts.tag || "eurobaza-chat",
          action: opts.action || "OPEN_CHAT",
          uid: opts.uid || "",
          url: "./"
        });
        return;
      }
      if (navigator.serviceWorker && navigator.serviceWorker.ready) {
        navigator.serviceWorker.ready.then(reg => {
          if (reg && reg.showNotification) {
            reg.showNotification(title, {
              body: body,
              icon: "icon-192.png",
              badge: "badge-72.png",
              tag: opts.tag || "eurobaza-chat",
              renotify: true,
              vibrate: new Array(180, 90, 180),
              data: { url: "./", action: opts.action || "OPEN_CHAT", uid: opts.uid || "" }
            });
          }
        }).catch(() => {});
        return;
      }
      new Notification(title, { body: body, icon: "icon-192.png", tag: opts.tag || "eurobaza-chat" });
    } catch(e){}
  }
  function bindChat(){
    if (_chatBound || window._fbSessionMissing || !window.firebase || !firebase.apps || !firebase.apps.length) return;
    _chatBound = true;
    const rChat = firebase.database().ref("chat").limitToLast(50);
    let fChat = null;
    const resetChatBind = () => {
      if (fChat) { try { rChat.off("value", fChat); } catch(e){} fChat = null; }
      _chatOff = null;
      _chatBound = false;
    };
    fChat = rChat.on("value", snap => {
      const val = snap.val() || {};
      const nextList = Object.keys(val).map(k => Object.assign({ k: k }, val[k])).sort((a, b) => (+a.t || 0) - (+b.t || 0));
      const myUid = ls("ADM_UID") || "";
      if (_chatInit && myUid) {
        const fresh = nextList.filter(m => (+m.t || 0) > _lastNotifiedT && m.uid !== myUid);
        if (fresh.length) {
          const lastMsg = fresh[fresh.length - 1];
          _lastNotifiedT = +lastMsg.t || Date.now();
          lsSet("CHAT_NOTIF_T", String(_lastNotifiedT));
          if (!_chatOpen || document.hidden) {
            const rawSender = lastMsg.adm === true ? ((lastMsg.role === "subadmin" || lastMsg.role === "delivery" || lastMsg.name === "Доставка") ? "Доставка" : "Админ") : (lastMsg.name || "Водитель");
            const sender = (lastMsg.adm === true || !lastMsg.name) && window.i18nTranslateText ? window.i18nTranslateText(rawSender) : rawSender;
            pushSysNotify(sender, String(lastMsg.txt || "").slice(0, 140));
          }
        }
      } else if (nextList.length) {
        const mx = Math.max.apply(null, nextList.map(m => +m.t || 0));
        if (mx > _lastNotifiedT) {
          _lastNotifiedT = mx;
          lsSet("CHAT_NOTIF_T", String(_lastNotifiedT));
        }
      }
      _chatInit = true;
      _chatList = nextList;
      if (_chatOpen && !document.hidden){ markChatSeen(); renderChatRows(); } else updBadges();
    }, resetChatBind);
    _chatOff = resetChatBind;
  }
  function renderUserBtn(){
    const hdr = document.querySelector("h2"), uname = ls("USER_NAME");
    if (!hdr || !uname) return;
    let left = g("hdrLeft");
    if (!left){
      const titleSpan = hdr.querySelector("span");
      if (!titleSpan) return;
      left = document.createElement("div");
      left.id = "hdrLeft";
      left.className = "hdr-l";
      titleSpan.before(left);
      left.appendChild(titleSpan);
    }
    let b = g("usrBtn");
    if (!b){
      b = document.createElement("button");
      b.id = "usrBtn";
      b.type = "button";
      b.className = "hdr-usr";
      left.appendChild(b);
    }
    b.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg><span data-no-i18n="1">' + esc(uname) + '</span><span id="usrBadge" class="usr-bdg" hidden>0</span>';
    b.onclick = openProfileMenu; updBadges();
  }
  window._renderUserBtn = renderUserBtn;
  let _pendingPushAct = "", _pendingPushUid = "";
  function readPendingPush(){
    try {
      if (typeof location === "undefined" || typeof URLSearchParams === "undefined") return;
      const sp = new URLSearchParams(location.search || "");
      const pa = sp.get("push_action") || "";
      if (pa === "OPEN_CHAT" || pa === "OPEN_DM" || pa === "APP_UPDATE") {
        _pendingPushAct = pa;
        _pendingPushUid = sp.get("push_uid") || "";
      }
    } catch(e){}
  }
  function consumePendingPush(){
    if (!_pendingPushAct || !ls("USER_NAME") || !ls("ADM_UID") || window._fbSessionMissing) return;
    const act = _pendingPushAct, uid = _pendingPushUid;
    _pendingPushAct = ""; _pendingPushUid = "";
    try {
      if (typeof location !== "undefined" && typeof URLSearchParams !== "undefined" && typeof history !== "undefined" && history.replaceState) {
        const sp = new URLSearchParams(location.search || "");
        if (sp.has("push_action") || sp.has("push_uid")) {
          sp.delete("push_action");
          sp.delete("push_uid");
          const qs = sp.toString();
          history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + (location.hash || ""));
        }
      }
    } catch(e){}
    if (act === "OPEN_DM") openDmChat(uid === "dlv" || uid === "adm" ? uid : undefined);
    else if (act === "OPEN_CHAT") openChat();
    else if (act === "APP_UPDATE" && window.runAppUpdate) window.runAppUpdate();
  }
  function boot(){
    readPendingPush();
    if (navigator.serviceWorker) {
      navigator.serviceWorker.addEventListener("message", e => {
        if (e.data && ls("USER_NAME")) {
          if (e.data.type === "OPEN_DM") openDmChat(e.data.uid === "dlv" || e.data.uid === "adm" ? e.data.uid : undefined);
          else if (e.data.type === "OPEN_CHAT") openChat();
          else if (e.data.type === "APP_UPDATE" && window.runAppUpdate) window.runAppUpdate();
        }
      });
    }

    renderUserBtn();
    const lockBack = () => {
      if (ls("USER_NAME")) return;
      ensureModal();
      try {
        history.pushState({ authLock: 1 }, "", location.href);
        history.pushState({ authLock: 2 }, "", location.href);
      } catch(e){}
    };
    if (!ls("USER_NAME")) lockBack();
    if (window.NavBack) {
      window.NavBack.setGuard(() => {
        if (!ls("USER_NAME")) {
          ensureModal();
          try { history.pushState({ authLock: 1 }, "", location.href); } catch(e){}
          return true;
        }
        return false;
      });
    } else {
      window.addEventListener("popstate", () => {
        if (!ls("USER_NAME")){
          ensureModal();
          try { history.pushState({ authLock: 1 }, "", location.href); } catch(e){}
        }
      });
    }
    window.addEventListener("pageshow", () => { if (!ls("USER_NAME")) lockBack(); });
    const startBinds = () => {
      if (ls("USER_NAME") && (!ls("ADM_UID") || window._fbSessionMissing) && !window._sessReauthShown && !g("authMdl")) {
        window._sessReauthShown = true;
        openAuth();
      }
      if (ls("USER_NAME") && ls("ADM_UID") && !window._fbSessionMissing) { bindChat(); bindDm(); consumePendingPush(); }
      bindBlockWatch();
    };
    if (window._fbAuthReady) {
      window._fbAuthReady.then(() => { if (window.firebase && firebase.apps && firebase.apps.length) startBinds(); });
    } else {
      let tries = 0; const w = setInterval(() => { if (++tries > 60) clearInterval(w); else if (window.firebase && firebase.apps && firebase.apps.length && window._fbAuthDone){ clearInterval(w); startBinds(); } }, 500);
    }
  }
  window._authUtils = { normKey, getDevId, dayLabel, avColor, crewBadgeHtml, getMsgCar };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
