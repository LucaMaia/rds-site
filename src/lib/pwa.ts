/**
 * Aplicativo instalável (PWA): registro do service worker, instalação e aviso de nova versão.
 * Atualização de CÓDIGO = nova publicação na Vercel → aviso "Nova versão disponível".
 * Atualização de CONTEÚDO (imóveis, fotos, preços) = vem sempre do Supabase, sem depender de nova versão.
 */

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

export type Platform = 'android' | 'ios' | 'desktop'
/** Navegador usado no celular: define quais instruções de instalação mostrar. */
export type MobileBrowser = 'safari' | 'chrome' | 'samsung' | 'in-app' | 'other'

export type PwaState = {
  platform: Platform
  browser: MobileBrowser
  /** Versão do Safari no iPhone (26+ = botão Compartilhar fica dentro do menu •••). 0 quando não se aplica. */
  safariVersion: number
  /** Android/Chrome/Edge: o navegador permite abrir a janela de instalação. */
  canPrompt: boolean
  /** iPhone/iPad: instalação é pelo menu Compartilhar → Adicionar à Tela de Início. */
  isIOS: boolean
  /** Já está aberto como aplicativo instalado. */
  isStandalone: boolean
  /** Existe uma versão nova do aplicativo esperando para ser aplicada. */
  updateReady: boolean
  online: boolean
}

let installEvent: InstallPromptEvent | null = null
let waitingWorker: ServiceWorker | null = null
const listeners = new Set<() => void>()

const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''
const isIOS = /iphone|ipad|ipod/i.test(ua) || (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const platform: Platform = isIOS ? 'ios' : /android/i.test(ua) ? 'android' : 'desktop'
// Navegadores internos (Instagram, Facebook, WhatsApp, TikTok, LinkedIn...) não permitem instalar.
const inApp = /instagram|fban|fbav|fb_iab|fbios|whatsapp|tiktok|musical_ly|bytedance|linkedinapp|snapchat|line\/|micromessenger|; wv\)/i.test(ua)
const browser: MobileBrowser = inApp ? 'in-app'
  : isIOS ? (/crios|fxios|edgios|opios|gsa\//i.test(ua) ? 'other' : 'safari')
  : /samsungbrowser/i.test(ua) ? 'samsung'
  : /chrome\//i.test(ua) && !/edga|opr\/|firefox|yabrowser|miuibrowser/i.test(ua) ? 'chrome'
  : 'other'
const standaloneQuery = typeof window !== 'undefined' ? window.matchMedia('(display-mode: standalone)') : null
const checkStandalone = () => Boolean(standaloneQuery?.matches || (navigator as Navigator & { standalone?: boolean }).standalone)

const safariVersion = isIOS ? Number(/version\/(\d+)/i.exec(ua)?.[1] ?? 0) : 0

let state: PwaState = {
  platform,
  browser,
  safariVersion,
  canPrompt: false,
  isIOS,
  isStandalone: typeof window !== 'undefined' ? checkStandalone() : false,
  updateReady: false,
  online: typeof navigator !== 'undefined' ? navigator.onLine : true,
}

function setState(patch: Partial<PwaState>) {
  state = { ...state, ...patch }
  listeners.forEach((listener) => listener())
}

export function subscribePwa(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function getPwaState() {
  return state
}

export async function promptInstall() {
  if (!installEvent) return false
  const event = installEvent
  installEvent = null
  setState({ canPrompt: false })
  await event.prompt()
  const choice = await event.userChoice.catch(() => ({ outcome: 'dismissed' as const }))
  return choice.outcome === 'accepted'
}

let reloading = false
/** Aplica a nova versão (só quando a pessoa toca em "Atualizar", para não interromper nada em andamento). */
export function applyUpdate() {
  if (!waitingWorker) { window.location.reload(); return }
  waitingWorker.postMessage('SKIP_WAITING')
}

function trackWaiting(registration: ServiceWorkerRegistration) {
  const offer = (worker: ServiceWorker | null) => {
    // Só é "atualização" se já havia uma versão controlando a página (na primeira instalação não há aviso).
    if (worker && navigator.serviceWorker.controller) {
      waitingWorker = worker
      setState({ updateReady: true })
    }
  }
  if (registration.waiting) offer(registration.waiting)
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing
    worker?.addEventListener('statechange', () => { if (worker.state === 'installed') offer(worker) })
  })
}

export function setupPwa() {
  if (typeof window === 'undefined') return
  // Instalação focada em celular e tablet: no computador o manifest não é publicado e o navegador não oferece instalar.
  if (platform !== 'desktop' && !document.querySelector('link[rel="manifest"]')) {
    const link = document.createElement('link')
    link.rel = 'manifest'
    link.href = '/manifest.webmanifest'
    document.head.appendChild(link)
  }
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    installEvent = event as InstallPromptEvent
    setState({ canPrompt: true })
  })
  window.addEventListener('appinstalled', () => { installEvent = null; setState({ canPrompt: false, isStandalone: true }) })
  standaloneQuery?.addEventListener?.('change', () => setState({ isStandalone: checkStandalone() }))
  window.addEventListener('online', () => setState({ online: true }))
  window.addEventListener('offline', () => setState({ online: false }))

  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !waitingWorker) return
    reloading = true
    window.location.reload()
  })
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((registration) => {
      trackWaiting(registration)
      const check = () => { registration.update().catch(() => undefined) }
      // Procura versão nova ao voltar para o aplicativo e a cada 30 minutos.
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check() })
      window.setInterval(check, 30 * 60 * 1000)
    }).catch(() => undefined)
  })
}
