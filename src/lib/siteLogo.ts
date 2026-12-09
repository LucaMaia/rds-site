import { useEffect, useSyncExternalStore } from 'react'
import { getSiteSettings } from './data'

export const defaultLogoUrl = '/rds-logo-wordmark.png'

const cacheKey = 'rds-site-logo'
const listeners = new Set<() => void>()
let current: string = readCache()
let loaded = false

function readCache(): string {
  try {
    return localStorage.getItem(cacheKey) || defaultLogoUrl
  } catch {
    return defaultLogoUrl
  }
}

/** Atualiza a logo em todas as telas abertas (e guarda para a próxima visita, evitando piscar a logo antiga). */
export function setSiteLogo(url: string | null | undefined) {
  const next = url || defaultLogoUrl
  try {
    if (url) localStorage.setItem(cacheKey, url)
    else localStorage.removeItem(cacheKey)
  } catch {
    // armazenamento indisponível: segue só em memória
  }
  if (next === current) return
  current = next
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useSiteLogo(): string {
  useEffect(() => {
    if (loaded) return
    loaded = true
    getSiteSettings().then((settings) => setSiteLogo(settings.logo_url)).catch(() => { loaded = false })
  }, [])
  return useSyncExternalStore(subscribe, () => current, () => defaultLogoUrl)
}
