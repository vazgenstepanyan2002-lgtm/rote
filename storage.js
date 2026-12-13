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
  window.StorageService = StorageService;
})();
