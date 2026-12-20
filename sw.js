const cachePrefix = `biochemistry-pwa:${self.registration.scope}:`;
const cacheName = `${cachePrefix}v1`;
const shell = new URL('./', self.registration.scope).href;
const index = new URL('./index.html', self.registration.scope).href;
const assets = [
  './',
  './trainer.css',
  './pwa.css',
  './trainer.js',
  './pwa.js',
  './manifest.webmanifest',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png'
].map(path => new URL(path, self.registration.scope).href);

async function prepareCache() {
  const cache = await caches.open(cacheName);
  const requests = assets.map(url => new Request(url, {
    cache: 'reload',
    credentials: 'same-origin',
    redirect: 'error'
  }));
  await cache.addAll(requests);
}

async function cacheIsComplete() {
  const cache = await caches.open(cacheName);
  const responses = await Promise.all(assets.map(url => cache.match(url)));
  return responses.every(response => Boolean(response && response.ok));
}

self.addEventListener('install', event => {
  event.waitUntil(prepareCache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(cachePrefix) && name !== cacheName)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const pathname = url.origin + url.pathname;
  const isAppPage = request.mode === 'navigate' && (pathname === shell || pathname === index);
  const cacheKey = isAppPage ? shell : url.href;
  if (!assets.includes(cacheKey)) return;

  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(cacheKey)) || fetch(request);
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type !== 'CHECK_OFFLINE' || !event.ports[0]) return;
  event.waitUntil((async () => {
    let ready = false;
    try {
      ready = await cacheIsComplete();
      if (!ready) {
        await prepareCache();
        ready = await cacheIsComplete();
      }
    } catch (error) {
      console.warn('Offline cache preparation failed', error);
    }
    event.ports[0].postMessage({ ready });
  })());
});
