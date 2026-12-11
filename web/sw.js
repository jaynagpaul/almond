// Almond's service worker: every file the app needs is cached on install,
// so after the first visit the app opens with no network at all.
// The build fills in VERSION and FILES (see vite.config.ts).

const VERSION = '__VERSION__'
const FILES = __FILES__
const CACHE = `almond-${VERSION}`

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // Bypass the HTTP cache so a new version never stores an old file.
      .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      // Take over at once. Pages already open keep the code they loaded;
      // the next launch runs the new version.
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('almond-') && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return
  // Cache first: the app is the same files until the next version installs.
  const key = request.mode === 'navigate' ? './' : request
  event.respondWith(
    caches.open(CACHE).then((cache) =>
      cache.match(key, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit ?? fetch(request)),
    ),
  )
})
