// 学習手帳 service worker
// - ナビゲーション(index.html): network-first。デプロイ後も常に最新のシェルを取りに行き、
//   オフライン時のみキャッシュにフォールバックする（旧ビルドに固定される事故を防ぐ）。
// - 静的アセット(ハッシュ付きファイル名): stale-while-revalidate。
// - クロスオリジン(api.anthropic.com など)には一切触れない。
const CACHE = 'study-planner-v1'

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== location.origin) return

  if (event.request.mode === 'navigate') {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        try {
          const res = await fetch(event.request)
          if (res.ok) cache.put(event.request, res.clone())
          return res
        } catch {
          const cached = await cache.match(event.request)
          if (cached) return cached
          throw new Error('offline and not cached')
        }
      }),
    )
    return
  }

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(event.request)
      const network = fetch(event.request)
        .then((res) => {
          if (res.ok) cache.put(event.request, res.clone())
          return res
        })
        .catch(() => cached)
      return cached || network
    }),
  )
})
