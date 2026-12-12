/* Service worker da RDS Imóveis (gerado no build; a versão muda a cada publicação na Vercel).
 * - Guarda só os arquivos do próprio aplicativo (JS, CSS, ícones e a página "sem internet").
 * - NUNCA guarda dados: imóveis, painel, login e fotos vêm sempre do Supabase (outro domínio, não passa por aqui).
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
