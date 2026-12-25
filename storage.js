// storage.js — Надёжный унифицированный сервис локального хранения EuroBaza
(function(){
  'use strict';

  const StorageService = {
    // Безопасное чтение строки
    get(key, defaultValue = null) {
      try {
        const val = localStorage.getItem(key);
        return val !== null ? val : defaultValue;
      } catch (e) {
        console.warn('StorageService.get error for key:', key, e);
        return defaultValue;
      }
    },

    // Освобождение некритичных кэшей при переполнении квоты localStorage
    _freeSpace() {
      let freed = false;
      try {
        if (localStorage.getItem('ROUTE_GEO_CACHE') !== null) {
          localStorage.removeItem('ROUTE_GEO_CACHE');
          freed = true;
        }
        const rawAdr = localStorage.getItem('ADR_CACHE');
        if (rawAdr) {
          const arr = JSON.parse(rawAdr);
          if (Array.isArray(arr) && arr.length > 20) {
            const trimmed = arr.slice(0, Math.floor(arr.length / 2));
            localStorage.setItem('ADR_CACHE', JSON.stringify(trimmed));
            if (typeof window !== 'undefined' && typeof window._syncAdrCache === 'function') {
              try { window._syncAdrCache(trimmed); } catch (e2) {}
            }
            freed = true;
          }
        }
      } catch (e) {}
      return freed;
    },

    // Безопасное сохранение строки
    set(key, value) {
      const str = String(value);
      try {
        localStorage.setItem(key, str);
        return true;
      } catch (e) {
        if (this._freeSpace()) {
          try { localStorage.setItem(key, str); return true; } catch (e2) {}
        }
        console.error('StorageService.set error for key:', key, e);
        return false;
      }
    },

    // Безопасное чтение JSON (массив, объект и т.д.)
    getJSON(key, defaultValue = null) {
      try {
        const raw = localStorage.getItem(key);
        if (raw === null || raw === undefined) return defaultValue;
        return JSON.parse(raw);
      } catch (e) {
        console.warn('StorageService.getJSON parse error for key:', key, e);
        return defaultValue;
      }
    },

    // Безопасная запись JSON
    setJSON(key, value) {
      try {
        const raw = JSON.stringify(value);
        if (raw === undefined) {
          return this.remove(key);
        }
        return this.set(key, raw);
      } catch (e) {
        console.error('StorageService.setJSON error for key:', key, e);
        return false;
      }
    },

    // Удаление ключа
    remove(key) {
      try {
        localStorage.removeItem(key);
        return true;
      } catch (e) {
        console.error('StorageService.remove error for key:', key, e);
        return false;
      }
    },

    // Проверка наличия ключа
    has(key) {
      try {
        return localStorage.getItem(key) !== null;
      } catch (e) {
        return false;
      }
    }
  };

  // Экспорт в глобальную область
  if (typeof window !== 'undefined') window.StorageService = StorageService;
})();

// Единый стек навигации по системной кнопке «Назад» (LIFO)
(function(){
  function createNavBack(win) {
    let _stack = [];
    let _seq = 0;
    let _pushedCount = 0;
    let _ignorePop = 0;
    let _ignoreTimer = null;
    let _inPop = false;
    let _syncTimer = null;
    let _guard = null;
    let _emptyHandler = null;
    let _suspended = false;

    const suspend = () => {
      _suspended = true;
      if (_syncTimer) {
        clearTimeout(_syncTimer);
        _syncTimer = null;
      }
    };

    const clearIgnoreTimer = () => {
      if (_ignoreTimer) {
        clearTimeout(_ignoreTimer);
        _ignoreTimer = null;
      }
    };

    const scheduleHistorySync = () => {
      if (_suspended || _syncTimer || _inPop) return;
      _syncTimer = setTimeout(() => {
        _syncTimer = null;
        if (_suspended || _inPop) return;
        const diff = _pushedCount - _stack.length;
        if (diff <= 0) return;
        try {
          if (win && win.history && win.history.state && win.history.state.navBack) {
            _ignorePop += 1;
            _pushedCount = Math.max(0, _pushedCount - diff);
            clearIgnoreTimer();
            _ignoreTimer = setTimeout(() => {
              _ignoreTimer = null;
              _ignorePop = 0;
            }, 450);
            if (typeof win.history.go === 'function') win.history.go(-diff);
            else if (typeof win.history.back === 'function') win.history.back();
          }
        } catch (e) {}
      }, 0);
    };

    const push = (id, onPop, opts) => {
      if (!id) return;
      const isOpen = (opts && typeof opts.isOpen === 'function') ? opts.isOpen : null;
      const idx = _stack.findIndex(x => x.id === id);
      if (idx >= 0) {
        const item = _stack.splice(idx, 1)[0];
        item.onPop = onPop;
        item.isOpen = isOpen;
        _stack.push(item);
        return;
      }
      _stack.push({ id, onPop, isOpen });
      try {
        if (win && win.history && typeof win.history.pushState === 'function') {
          const href = (win.location && win.location.href) ? win.location.href : '';
          win.history.pushState({ navBack: ++_seq, id }, '', href);
          _pushedCount++;
        }
      } catch (e) {}
    };

    const remove = (id) => {
      const idx = _stack.findIndex(x => x.id === id);
      if (idx < 0) return false;
      _stack.splice(idx, 1);
      if (!_inPop) scheduleHistorySync();
      return true;
    };

    const onPopState = (e) => {
      if (_ignorePop > 0) {
        _ignorePop--;
        if (_ignorePop === 0) clearIgnoreTimer();
        if (e && typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
        return;
      }
      if (_guard && _guard(e) === true) {
        if (e && typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
        return;
      }
      while (_stack.length > 0) {
        const peek = _stack[_stack.length - 1];
        if (typeof peek.isOpen === 'function' && !peek.isOpen()) {
          _stack.pop();
          continue;
        }
        break;
      }
      if (_stack.length > 0) {
        _pushedCount = Math.max(0, _pushedCount - 1);
        const top = _stack.pop();
        _inPop = true;
        try {
          if (typeof top.onPop === 'function') top.onPop(e);
        } finally {
          _inPop = false;
        }
        if (_pushedCount > _stack.length) scheduleHistorySync();
        if (e && typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
        return;
      }
      if (typeof _emptyHandler === 'function') _emptyHandler(e);
    };

    if (win && typeof win.addEventListener === 'function') {
      win.addEventListener('popstate', onPopState, true);
      win.addEventListener('pagehide', suspend);
      win.addEventListener('beforeunload', suspend);
      win.addEventListener('pageshow', () => { _suspended = false; });
    }

    return {
      push,
      remove,
      suspend,
      setGuard(fn) { _guard = typeof fn === 'function' ? fn : null; },
      setEmptyHandler(fn) { _emptyHandler = typeof fn === 'function' ? fn : null; },
      has(id) { return _stack.some(x => x.id === id); },
      size() { return _stack.length; },
      clear() {
        _stack = [];
        _pushedCount = 0;
        _ignorePop = 0;
        clearIgnoreTimer();
        if (_syncTimer) { clearTimeout(_syncTimer); _syncTimer = null; }
      },
      _create: createNavBack
    };
  }

  if (typeof window !== 'undefined') {
    window.NavBack = createNavBack(window);
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createNavBack };
  }
})();
