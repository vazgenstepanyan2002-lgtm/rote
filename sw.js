const CACHE_NAME = 'eurobaza-v20270102175757';
const SW_VER = CACHE_NAME.replace(/^eurobaza-v/, '');
const MAP_CORE_CACHE = 'eurobaza-map-core-v1';
const MAP_TILES_CACHE = 'eurobaza-map-tiles-v1';
const MAX_MAP_TILES = 1800;
let _mapTileWrites = 0;
const ASSETS = [
  './',
  'index.html',
  'admin.html',
  'style.css',
  'admin.css',
  'storage.js',
  'geo.js',
  'zones.js',
  'cameras.json',
  'bonus-engine.js',
  'catalog.js',
  'table-viewer.js',
  'app.js',
  'yandex.js',
  'ocr.js',
  'ui.js',
  'map.js',
  'bonus.js',
  'i18n.js',
  'online.js',
  'push.js',
  'auth.js',
  'admin-core.js',
  'admin-map.js',
  'admin-bonuses.js',
  'admin-ocr.js',
  'admin-att.js',
  'admin-comms.js',
  'admin-ai.js',
  'admin-main.js',
  'manifest.json',
  'auto-translations.json',
  'changelog.json',
  'bg.webp',
  'admin-bg.webp',
  'icon-192.png',
  'badge-72.png',
  'icon-512.png'
];
const OPTIONAL_ASSETS = new Set(['bg.webp', 'admin-bg.webp', 'icon-192.png', 'icon-512.png', 'badge-72.png', 'cameras.json', 'changelog.json', 'auto-translations.json']);

function fetchTimed(req, ms, opts) {
  if (typeof AbortController === 'undefined') return fetch(req, opts);
  const ac = new AbortController();
  const tm = setTimeout(() => ac.abort(), ms);
  const cfg = opts ? Object.assign({}, opts, { signal: ac.signal }) : { signal: ac.signal };
  return fetch(req, cfg).finally(() => clearTimeout(tm));
}

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(async cache => {
      for (let i = 0; i < ASSETS.length; i += 6) {
        const chunk = ASSETS.slice(i, i + 6);
        await Promise.all(chunk.map(u => {
          const opt = OPTIONAL_ASSETS.has(u);
          return fetchTimed(new Request(u, { cache: 'no-cache' }), 8000)
            .then(res => {
              if (res && res.status === 200) return cache.put(u, res);
              if (!opt) throw new Error('Failed to cache ' + u + ' (' + (res ? res.status : 'no response') + ')');
              return null;
            })
            .catch(err => {
              if (!opt) throw err;
            });
        }));
      }
    })
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== CACHE_NAME && k !== MAP_CORE_CACHE && k !== MAP_TILES_CACHE)
          .map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

async function trimMapTilesCache(cache) {
  try {
    const keys = await cache.keys();
    if (keys.length <= MAX_MAP_TILES) return;
    const extra = keys.length - MAX_MAP_TILES;
    for (let i = 0; i < extra; i++) {
      await cache.delete(keys[i]);
    }
  } catch (_) {}
}

function handleMapCacheFirst(req, cacheName, trimTiles) {
  return caches.open(cacheName).then(cache =>
    cache.match(req).then(cached => {
      if (cached) return cached;
      return fetch(req).then(res => {
        if (res && (res.status === 200 || res.type === 'opaque')) {
          cache.put(req, res.clone()).then(() => {
            if (trimTiles && (++_mapTileWrites % 40 === 0)) {
              trimMapTilesCache(cache);
            }
          }).catch(() => {});
        }
        return res;
      }).catch(() => Response.error());
    })
  );
}

function handleMapStyleSWR(e, req) {
  return caches.open(MAP_CORE_CACHE).then(cache =>
    cache.match(req).then(cached => {
      const net = fetch(req).then(res => {
        if (res && res.status === 200) {
          cache.put(req, res.clone()).catch(() => {});
        }
        return res;
      }).catch(() => null);
      if (cached) {
        e.waitUntil(net);
        return cached;
      }
      return net.then(res => res || Response.error());
    })
  );
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin !== self.location.origin) {
    const host = url.hostname;
    const isMapLibreCdn = (host === 'unpkg.com' || host === 'cdn.jsdelivr.net') && url.pathname.includes('maplibre-gl');
    if (isMapLibreCdn) {
      e.respondWith(handleMapCacheFirst(req, MAP_CORE_CACHE, false));
      return;
    }
    if (host === 'tiles.openfreemap.org') {
      const p = url.pathname;
      if (p.includes('/fonts/') || p.includes('/sprites/')) {
        e.respondWith(handleMapCacheFirst(req, MAP_CORE_CACHE, false));
      } else if (p.includes('/styles/') || p.endsWith('.json')) {
        e.respondWith(handleMapStyleSWR(e, req));
      } else {
        e.respondWith(handleMapCacheFirst(req, MAP_TILES_CACHE, true));
      }
      return;
    }
    if (host === 'server.arcgisonline.com' && url.pathname.includes('/tile/')) {
      e.respondWith(handleMapCacheFirst(req, MAP_TILES_CACHE, true));
      return;
    }
    return;
  }

  if (url.pathname.endsWith('version.json')) return;

  const isImg = /\.(webp|png|jpe?g|svg|ico)$/i.test(url.pathname);
  const reqVer = url.searchParams.get('v');
  const isVersionedAsset = reqVer === SW_VER && /\.(js|css)$/i.test(url.pathname);

  if (isImg || isVersionedAsset) {
    e.respondWith(
      caches.open(CACHE_NAME).then(cache =>
        cache.match(req, { ignoreSearch: true }).then(cached => {
          if (cached) return cached;
          return fetchTimed(req, 8000).then(res => {
            if (res && res.status === 200) {
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          });
        })
      ).catch(() => caches.match(req, { ignoreSearch: true }).then(c => c || new Response('', { status: 503 })))
    );
    return;
  }

  const isHtml = req.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html');
  const isChangelog = url.pathname.endsWith('changelog.json');
  const isFastNet = isHtml || url.pathname.endsWith('cameras.json');
  const cacheKey = (isChangelog || (isHtml && url.search)) ? new Request(url.origin + url.pathname) : req;
  const fetchWithTimeout = () => {
    if (!isFastNet) return fetchTimed(req, 8000);
    return fetchTimed(req.url, 4500, { cache: 'no-cache' });
  };
  e.respondWith(
    fetchWithTimeout().then(res => {
      if (res && res.status === 200 && !res.redirected) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then(c => c.put(cacheKey, copy)).catch(() => {});
      }
      if (res && res.redirected && req.mode === 'navigate') {
        return new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers });
      }
      return res;
    }).catch(() => caches.match(cacheKey, { ignoreSearch: true }).then(cached => {
      if (cached) return cached;
      if (isHtml) {
        const fallback = /admin\.html/i.test(url.pathname) ? 'admin.html' : 'index.html';
        return caches.match(fallback, { ignoreSearch: true }).then(fb => fb || new Response('', { status: 503 }));
      }
      return new Response('', { status: 503 });
    }))
  );
});

function showEuroNotification(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const ntf = src.notification && typeof src.notification === 'object' ? src.notification : {};
  const d = src.data && typeof src.data === 'object' ? src.data : {};
  const title = src.title || ntf.title || d.title || 'EuroBaza';
  const body = src.body || ntf.body || d.body || '';
  const tag = src.tag || ntf.tag || d.tag || 'eurobaza-chat';
  const act = src.action || d.action || 'OPEN_CHAT';
  const uid = src.uid || d.uid || '';
  const url = src.url || d.url || './';
  return self.registration.showNotification(title, {
    body: body,
    icon: src.icon || ntf.icon || 'icon-192.png',
    badge: 'badge-72.png',
    tag: tag,
    renotify: true,
    vibrate: [180, 90, 180],
    data: { url: url, action: act, uid: uid }
  });
}

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (e.data && e.data.type === 'NOTIFY') {
    e.waitUntil(showEuroNotification(e.data));
  }
});

self.addEventListener('push', e => {
  let payload = {};
  if (e.data) {
    try {
      payload = e.data.json();
    } catch (_) {
      try { payload = { body: e.data.text() }; } catch (__) {}
    }
  }
  const d = payload && payload.data && typeof payload.data === 'object' ? payload.data : {};
  const wantAdmin = /admin\.html/i.test((payload && payload.url) || d.url || './');
  e.waitUntil(
    (self.clients && self.clients.matchAll
      ? self.clients.matchAll({ type: 'window', includeUncontrolled: true }).catch(() => [])
      : Promise.resolve([])
    ).then(list => {
      const hasVisible = Array.isArray(list) && list.some(c =>
        (c.visibilityState === 'visible' || c.focused === true) &&
        wantAdmin === /admin\.html/i.test(c.url || '')
      );
      if (hasVisible) return;
      return showEuroNotification(payload);
    })
  );
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const d = e.notification.data || {};
  const targetUrl = d.url || './';
  const wantAdmin = /admin\.html/i.test(targetUrl);
  const act = d.action || 'OPEN_CHAT';
  const uid = d.uid || '';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      const client = list.find(c => 'focus' in c && wantAdmin === /admin\.html/i.test(c.url || ''));
      if (client) {
        client.postMessage({ type: act, uid: uid });
        return client.focus();
      }
      if (self.clients.openWindow) {
        let openHref = targetUrl;
        try {
          const base = self.location.href || (self.location.origin + '/');
          const u = new URL(targetUrl, base);
          if (act) u.searchParams.set('push_action', act);
          if (uid) u.searchParams.set('push_uid', uid);
          openHref = u.href;
        } catch (_) {}
        return self.clients.openWindow(openHref);
      }
    })
  );
});
