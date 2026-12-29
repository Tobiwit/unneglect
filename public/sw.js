const SHELL = 'unneglect-shell-v1'
const FILES = 'unneglect-files-v1'
const TAP = 'unneglect-tap'
const ANY = { ignoreVary: true } // hosts send Vary: Origin, which module scripts would never match
const DEV = location.search === '?dev' // no caching while developing

self.addEventListener('install', e => {
  self.skipWaiting()
  if (!DEV) e.waitUntil(updateShell())
})

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const name of await caches.keys()) if (![SHELL, FILES, TAP].includes(name)) await caches.delete(name)
    await self.clients.claim()
  })())
})

/** Stores index.html only after everything it needs is stored, so it always works offline. */
async function updateShell() {
  const res = await fetch('/', { cache: 'no-cache' })
  if (!res.ok) return res
  const html = await res.clone().text()
  const needed = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(m => m[1])
  const files = await caches.open(FILES)
  const stale = (await files.keys()).filter(r => !needed.includes(new URL(r.url).pathname) && /\.(js|css)$/.test(r.url))
  await Promise.all(needed.map(async url => (await files.match(url, ANY)) || files.add(url)))
  const shell = await caches.open(SHELL)
  const old = await shell.match('/', ANY)
  await shell.put('/', res.clone())
  // Keep files of the version that is open right now; drop them on the next update.
  if (old && (await old.text()) === html) await Promise.all(stale.map(r => files.delete(r)))
  return res
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (DEV || e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return
  if (e.request.mode === 'navigate') {
    const fresh = updateShell()
    e.waitUntil(fresh.catch(() => {}))
    e.respondWith(caches.match('/', { cacheName: SHELL, ...ANY }).then(hit => hit || fresh))
  } else if (url.pathname.startsWith('/assets/')) {
    e.respondWith((async () => {
      const files = await caches.open(FILES)
      const hit = await files.match(e.request, ANY)
      if (hit) return hit
      const res = await fetch(e.request)
      if (res.ok) await files.put(e.request, res.clone())
      else await caches.delete(SHELL) // outdated shell, load a fresh one next time
      return res
    })())
  }
})

self.addEventListener('push', e => {
  let data = {}
  try { data = e.data.json() } catch {}
  const { title = 'Your people miss you. Well, probably.', body = '', url = '/', badge, tag = 'nudge', friendId, snoozeUntil } = data
  e.waitUntil(Promise.all([
    self.registration.showNotification(title, {
      body,
      icon: '/icon-192.png',
      badge: '/badge.png',
      tag, // a newer nudge replaces an unread one
      data: { url, friendId, snoozeUntil },
      actions: [
        ...(friendId ? [{ action: 'contact', title: "I've texted them" }] : []),
        ...(snoozeUntil ? [{ action: 'snooze', title: 'Snooze 3 days' }] : []),
      ],
    }),
    badge !== undefined && navigator.setAppBadge?.(badge).catch(() => {}),
  ]))
})

self.addEventListener('notificationclick', e => {
  e.notification.close()
  const { url, friendId, snoozeUntil } = e.notification.data
  e.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    if (e.action && friendId) {
      const res = await fetch(`/api/friends/${friendId}/${e.action}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(e.action === 'snooze' ? { until: snoozeUntil } : {}),
      }).catch(() => null)
      if (res?.ok) {
        for (const w of windows) w.postMessage({ refresh: true })
        return
      }
    }
    await (await caches.open(TAP)).put('/tap', new Response(JSON.stringify({ url, at: Date.now() })))
    if (!windows[0]) return self.clients.openWindow(url)
    await windows[0].focus().catch(() => {})
    windows[0].postMessage({ go: url })
  })())
})

self.addEventListener('pushsubscriptionchange', e => {
  const key = e.oldSubscription?.options.applicationServerKey
  if (!key) return // the app re-registers on its next launch
  e.waitUntil(self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }).then(sub =>
    fetch('/api/push', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(sub) })))
})
