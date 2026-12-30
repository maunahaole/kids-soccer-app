// Keeps the app itself on the phone, so it opens right away and without a signal.
// Team data is never stored here: src/api.js keeps the last copy and clears it when the account changes.
const CACHE = 'app-v2';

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

  if (request.mode === 'navigate') event.respondWith(openApp(event));
  else if (/^\/(assets|icons)\//.test(url.pathname)) event.respondWith(fromCache(request));
});

// The newest page if it comes quickly, or the saved one while a sleeping server wakes up.
async function openApp(event) {
  const fetched = fetch('/');
  // Called before the first await, so the worker stays awake to save a page that comes after the saved one was shown.
  event.waitUntil(fetched.then((response) => response.ok && update(response.clone())).catch(() => {}));
  const cache = await caches.open(CACHE);
  const saved = await cache.match('/');
  const fresh = fetched.then((response) => (response.ok || !saved ? response : saved));
  if (!saved) return fresh;
  const wait = new Promise((resolve) => setTimeout(resolve, 2500, saved));
  return Promise.race([fresh.catch(() => saved), wait]);
}

// Saves the new page. After a deploy, throws away the built files that neither it nor the page it replaces uses.
// The replaced one's files stay, because a tab may still be running it, perhaps with no signal.
async function update(response) {
  const cache = await caches.open(CACHE);
  const old = await cache.match('/');
  const [before, after] = await Promise.all([old ? old.text() : '', response.clone().text()]);
  await cache.put('/', response);
  if (before !== after) await prune(cache, [before, after]);
}

// Keeps every saved built file these pages name, and the files those name in turn: chunks, fonts, wasm.
// Built files name each other by their fingerprinted file name, so looking for the name is enough.
async function prune(cache, pages) {
  const files = (await cache.keys()).filter((request) => new URL(request.url).pathname.startsWith('/assets/'));
  const name = (request) => new URL(request.url).pathname.slice('/assets/'.length);
  const kept = new Set();
  const texts = [...pages];
  while (texts.length) {
    const text = texts.pop();
    for (const file of files) {
      if (kept.has(file) || !text.includes(name(file))) continue;
      kept.add(file);
      const saved = /\.(js|css)$/.test(name(file)) && (await cache.match(file));
      if (saved) texts.push(await saved.text());
    }
  }
  await Promise.all(files.filter((file) => !kept.has(file)).map((file) => cache.delete(file)));
}

// Built files have a fingerprint in their name, so a saved one never goes out of date.
// A host that answers every unknown address with the app's page sends HTML for a built file that no longer exists.
// Never keep that, and say "not found" so the app knows to reload.
async function fromCache(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if ((response.headers.get('Content-Type') ?? '').includes('text/html')) return new Response('', { status: 404 });
  if (response.ok) cache.put(request, response.clone());
  return response;
}
