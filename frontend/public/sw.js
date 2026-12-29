// Keeps the app itself on the phone, so it opens right away and without a signal.
// Team data is never stored here: src/api.js keeps the last copy and clears it on sign-out.
const CACHE = 'app-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add('/')).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (/^\/(api|_allauth|accounts|admin|static)\//.test(url.pathname)) return;

  if (request.mode === 'navigate') event.respondWith(openApp());
  else if (/^\/(assets|icons)\//.test(url.pathname)) event.respondWith(fromCache(request));
});

// The newest page if it comes quickly, or the saved one while a sleeping server wakes up.
async function openApp() {
  const cache = await caches.open(CACHE);
  const saved = await cache.match('/');
  const fresh = fetch('/').then((response) => {
    if (response.ok) cache.put('/', response.clone());
    return response.ok || !saved ? response : saved;
  });
  if (!saved) return fresh;
  const wait = new Promise((resolve) => setTimeout(resolve, 2500, saved));
  return Promise.race([fresh.catch(() => saved), wait]);
}

// Built files have a fingerprint in their name, so a saved one never goes out of date.
async function fromCache(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}
