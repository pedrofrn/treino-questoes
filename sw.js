/* =========================================================
   sw.js — Service Worker (PWA offline-first + JSON network-first)
   Usa caminhos relativos (./...) para funcionar tanto em localhost
   quanto em subdiretórios do GitHub Pages (usuario.github.io/repo/).
   ========================================================= */

const CACHE_SHELL = 'cq-shell-v5';
const CACHE_DATA = 'cq-data-v5';

const SHELL_FILES = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './js/app.js',
  './js/storage.js',
  './js/engine.js',
  './js/prompts.js',
  './js/ui.js',
  './icons/icon.svg',
  './icons/icon-maskable.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

const SEED_DATA_FILES = [
  './editais/index.json',
  './editais/pge-ba-b02.json',
  './banco/core/portugues-fcc.json',
  './banco/core/rlm.json',
  './banco/core/direito-constitucional.json',
  './banco/core/direito-administrativo.json',
  './banco/core/administracao.json',
  './banco/core/dados-ia.json',
  './banco/especificos/igualdade-racial-ba.json',
  './banco/especificos/legislacao-ba.json',
  './banco/especificos/afo-casp.json',
];

/** Descobre todos os editais e arquivos de banco declarados em editais/index.json. */
async function descobrirJSONs() {
  const urls = new Set(SEED_DATA_FILES);
  try {
    const rIdx = await fetch('./editais/index.json', { cache: 'no-cache' });
    if (!rIdx.ok) return [...urls];
    const idx = await rIdx.json();
    const lista = Array.isArray(idx) ? idx : idx.editais || [];
    for (const item of lista) {
      const arq = './' + String(item.arquivo || `editais/${item.id}.json`).replace(/^\.?\//, '');
      urls.add(arq);
      try {
        const rEd = await fetch(arq, { cache: 'no-cache' });
        if (!rEd.ok) continue;
        const ed = await rEd.json();
        for (const m of ed.modulos || []) {
          if (m.arquivo) urls.add('./' + String(m.arquivo).replace(/^\.?\//, ''));
          if (Array.isArray(m.arquivos)) {
            for (const a of m.arquivos) urls.add('./' + String(a).replace(/^\.?\//, ''));
          }
        }
        if (ed.discursivas) urls.add('./' + String(ed.discursivas).replace(/^\.?\//, ''));
      } catch (_) {}
    }
  } catch (_) {}
  return [...urls];
}

async function cacheAll(cacheName, urls) {
  const cache = await caches.open(cacheName);
  await Promise.allSettled(
    urls.map(async (u) => {
      const res = await fetch(u, { cache: 'no-cache' });
      if (res && res.ok) await cache.put(u, res);
    })
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const dataFiles = await descobrirJSONs();
      await Promise.all([
        cacheAll(CACHE_SHELL, SHELL_FILES),
        cacheAll(CACHE_DATA, dataFiles),
      ]);
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  const validos = new Set([CACHE_SHELL, CACHE_DATA]);
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => !validos.has(k)).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

/** Network-first com fallback para cache (ideal para JSONs de editais e questões). */
async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const fresh = await fetch(request, { cache: 'no-cache' });
    if (fresh && fresh.ok) {
      cache.put(request, fresh.clone());
    }
    return fresh;
  } catch (_) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    return new Response(JSON.stringify({ erro: 'offline' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
}

/** Stale-while-revalidate para interface (carrega instantâneo offline e atualiza em segundo plano). */
async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request, { ignoreSearch: true });
  const netPromise = fetch(request)
    .then((res) => {
      if (res && res.ok) cache.put(request, res.clone());
      return res;
    })
    .catch(() => null);

  if (cached) return cached;
  const fresh = await netPromise;
  if (fresh) return fresh;
  if (request.mode === 'navigate') {
    const fallback = await cache.match('./index.html');
    if (fallback) return fallback;
  }
  return new Response('Offline', { status: 503 });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isJSON = url.pathname.endsWith('.json') && !url.pathname.endsWith('/manifest.json');
  if (isJSON) {
    event.respondWith(networkFirst(req, CACHE_DATA));
    return;
  }

  event.respondWith(staleWhileRevalidate(req, CACHE_SHELL));
});
