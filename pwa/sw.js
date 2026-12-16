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
  let target = new URL('/admin', self.location.origin)
  if (typeof message.url === 'string') {
    try {
      const requested = new URL(message.url, self.location.origin)
      if (requested.origin === self.location.origin && requested.pathname.startsWith('/admin')) target = requested
    } catch {
      target = new URL('/admin', self.location.origin)
    }
  }
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag,
    data: { url: target.href },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const requested = event.notification.data?.url
  let target = new URL('/admin', self.location.origin)
  if (typeof requested === 'string') {
    try {
      const parsed = new URL(requested, self.location.origin)
      if (parsed.origin === self.location.origin && parsed.pathname.startsWith('/admin')) target = parsed
    } catch {
      target = new URL('/admin', self.location.origin)
    }
  }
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
