// tools/pwa.mjs prefixes BUILD with an integrity map of this release's public files.
// The default waiting phase keeps an existing table on its original rules and UI.
const base = self.registration.scope
const prefix = 'cryptopoly-play:' + encodeURIComponent(base) + ':'
const name = prefix + BUILD.version
const files = new Map(
  Object.entries(BUILD.files).map(([path, integrity]) => [new URL(path, base).href, integrity]),
)
const index = new URL('index.html', base).href

async function download(url) {
  const response = await fetch(url, {
    integrity: files.get(url),
    cache: 'no-store',
    // Private Home sites require the current same-origin session to fetch
    // even static files. Only the exact build-pinned files enter the cache.
    credentials: new URL(base).pathname === '/__offline__/' ? 'same-origin' : 'omit',
    redirect: 'error',
    mode: 'same-origin',
  })
  if (!response.ok || response.status !== 200 || response.url !== url)
    throw Error('Could not save ' + url)
  return response
}

async function prepare() {
  // Verify the complete set before committing any response. Failed updates
  // leave the active worker and its previous cache intact.
  const entries = await Promise.all(
    [...files.keys()].map(async (url) => [url, await download(url)]),
  )
  const cache = await caches.open(name)
  try {
    for (const [url, response] of entries) await cache.put(url, response)
  } catch (error) {
    await caches.delete(name)
    throw error
  }
}

self.addEventListener('install', (event) => event.waitUntil(prepare()))
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      await Promise.all(
        (await caches.keys())
          .filter((k) => k.startsWith(prefix) && k !== name)
          .map((k) => caches.delete(k)),
      )
      await self.clients.claim()
    })(),
  ),
)

async function read(url) {
  const cache = await caches.open(name)
  const saved = await cache.match(url)
  if (saved) return saved
  const response = await download(url)
  await cache.put(url, response.clone())
  return response
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (
    request.method !== 'GET' ||
    request.headers.has('range') ||
    request.headers.has('authorization')
  )
    return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (request.mode === 'navigate') {
    url.search = ''
    if (url.href === base || url.href === index) event.respondWith(read(index))
  } else if (files.has(url.href)) event.respondWith(read(url.href))
})

// The page only advertises offline readiness after its controlling worker
// confirms that every file is present. Repair a missing file while online.
self.addEventListener('message', (event) => {
  if (event.data !== 'cryptopoly:check' || !event.ports[0]) return
  event.waitUntil(
    (async () => {
      let ok = false
      try {
        await Promise.all([...files.keys()].map(read))
        ok = true
      } finally {
        event.ports[0].postMessage({ ok, version: BUILD.version })
      }
    })(),
  )
})
