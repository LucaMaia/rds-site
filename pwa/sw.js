/* Service worker da RDS Imóveis (gerado no build; a versão muda a cada publicação na Vercel).
 * - Guarda só os arquivos do próprio aplicativo (JS, CSS, ícones e a página "sem internet").
 * - NUNCA guarda dados: imóveis, painel, login e fotos vêm sempre do Supabase (outro domínio, não passa por aqui).
 * - Push: exibe avisos administrativos mesmo quando a página do aplicativo está fechada.
 * - Páginas: sempre busca na internet; sem conexão mostra /offline.html (nada de conteúdo antigo).
 */
const VERSION = '__VERSION__'
const CACHE = 'rds-app-' + VERSION
const PRECACHE = __PRECACHE__

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('rds-app-') && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

// O aplicativo pede para trocar de versão quando a pessoa toca em "Atualizar".
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting()
})

function notificationTarget(value) {
  const fallback = new URL('/admin', self.location.origin)
  if (typeof value !== 'string') return fallback
  try {
    const requested = new URL(value, self.location.origin)
    const adminPath = requested.pathname === '/admin' || requested.pathname.startsWith('/admin/')
    const propertyPath = /^\/imoveis\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requested.pathname)
    if (requested.origin === self.location.origin && (adminPath || propertyPath)) return requested
  } catch {
    return fallback
  }
  return fallback
}

function notificationImage(value) {
  if (typeof value !== 'string') return undefined
  try {
    const image = new URL(value, self.location.origin)
    return image.protocol === 'https:' ? image.href : undefined
  } catch {
    return undefined
  }
}

self.addEventListener('push', (event) => {
  let payload = {}
  try {
    payload = event.data?.json() ?? {}
  } catch {
    payload = { body: event.data?.text() ?? '' }
  }
  const message = payload && typeof payload === 'object' ? payload : {}
  const title = typeof message.title === 'string' ? message.title : 'RDS Imóveis'
  const body = typeof message.body === 'string' ? message.body : 'Há uma nova atividade no painel.'
  const tag = typeof message.tag === 'string' ? message.tag : 'rds-admin-notification'
  const target = notificationTarget(message.url)
  const image = notificationImage(message.image)
  event.waitUntil((async () => {
    await self.registration.showNotification(title, {
      body,
      icon: image ?? '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      ...(image ? { image } : {}),
      tag,
      renotify: true,
      // Som e vibração do aparelho; no computador e no Android fica na tela até ser tocada.
      silent: false,
      vibrate: [300, 150, 300, 150, 600],
      requireInteraction: true,
      data: { url: target.href },
    })
    // Painel aberto na tela: toca o alarme do próprio app.
    await messageWindows({ type: 'rds-alarme', title })
  })())
})

function messageWindows(message) {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
    for (const windowClient of windows) windowClient.postMessage(message)
  })
}

self.addEventListener('notificationclose', (event) => {
  event.waitUntil(messageWindows({ type: 'rds-silenciar' }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = notificationTarget(event.notification.data?.url)
  // Tocou na notificação (mesmo na tela bloqueada): silencia o alarme do app.
  event.waitUntil(messageWindows({ type: 'rds-silenciar' }))
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
    for (const windowClient of windows) {
      if (new URL(windowClient.url).origin !== self.location.origin) continue
      await windowClient.focus()
      if (windowClient.url !== target.href) await windowClient.navigate(target.href)
      return
    }
    await self.clients.openWindow(target.href)
  }))
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return // Supabase, YouTube, WhatsApp, fotos: direto da internet
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/integracoes/')) return

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/offline.html')))
    return
  }

  // Arquivos com nome versionado (/assets/...-hash.js) e ícones: podem vir do cache.
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(request, copy))
        }
        return response
      })),
    )
  }
})
