// ─── Music Radio PWA — Service Worker ────────────────────────────────────────
// Strategia:
//  • HTML        → stale-while-revalidate (instant z urządzenia, aktualizacja w tle)
//  • JS/CSS/img  → cache-first    (po 1. wizycie ładowane wyłącznie z urządzenia)
//  • wszystko cross-origin        → przeźroczysty bypass (streamy, Firebase, API)

const CACHE = 'music-radio-v25'

// Rozszerzenia do cache'owania (tylko same-origin)
const CACHEABLE = /\.(js|css|png|svg|ico|webp|jpg|jpeg|woff2?|ttf|webmanifest)$/i

// ─── Install: pre-cache app shell ────────────────────────────────────────────
self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.allSettled(
        ['/radio.html', '/manifest.webmanifest', '/favicon.svg', '/branding/appicon-header.png']
          .map((u) => cache.add(u))
      )
    )
  )
})

// ─── Activate: wyczyść stare cache'e ─────────────────────────────────────────
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

// ─── Fetch ────────────────────────────────────────────────────────────────────
self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)

  // Tylko GET
  if (request.method !== 'GET') return
  // Tylko http/https
  if (!url.protocol.startsWith('http')) return
  // Tylko same-origin — wszystko cross-origin (streamy, Firebase, radio-browser API) idzie przez sieć bez ingerencji
  if (url.origin !== self.location.origin) return

  const isHTML = request.destination === 'document' || url.pathname.endsWith('.html')

  if (isHTML) {
    // Stale-while-revalidate dla HTML — natychmiastowe otwarcie z urządzenia, cicha aktualizacja w tle
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((res) => {
            if (res.ok) {
              const responseForCache = res.clone()
              caches.open(CACHE).then((c) => c.put(request, responseForCache))
            }
            return res
          })
          .catch(() => cached)
        return cached || networkFetch
      })
    )
  } else {
    // Cache-first dla JS / CSS / obrazków — raz pobrane = zero requestów do Netlify
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached
        return fetch(request).then((res) => {
          if (res.ok && CACHEABLE.test(url.pathname)) {
            const responseForCache = res.clone()
            caches.open(CACHE).then((c) => c.put(request, responseForCache))
          }
          return res
        })
      })
    )
  }
})
