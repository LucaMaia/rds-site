// Estatísticas anônimas do site público: pesquisas e imóveis vistos. Regras completas no banco
// (supabase/migrations/20261218100000_historico_mercado.sql). Nada aqui atrasa a página nem mostra erro ao visitante.
import { supabase } from './supabase'
import { currentVisitOrigin } from './visitOrigin'

export interface SiteSearch { texto?: string; bairro?: string; tipo?: string; finalidade?: string }

const SESSION_KEY = 'rds:sessao-anonima'
const SESSION_MINUTES = 30
let memorySession: { id: string; at: number } | null = null

/** Código aleatório da visita: troca após 30 minutos sem atividade. Não identifica a pessoa. */
function sessionId(): string {
  let current = memorySession
  try { current = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') ?? current } catch { /* sem armazenamento: vale só nesta página */ }
  const fresh = current && Date.now() - current.at < SESSION_MINUTES * 60_000
  memorySession = { id: fresh ? current!.id : crypto.randomUUID(), at: Date.now() }
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(memorySession)) } catch { /* idem */ }
  return memorySession.id
}

function allowed(): boolean {
  const browser = navigator as Navigator & { globalPrivacyControl?: boolean }
  return Boolean(supabase) && !browser.webdriver && !browser.globalPrivacyControl && browser.doNotTrack !== '1'
}

const PORTAL_HOSTS: Array<[string, string]> = [['zapimoveis', 'zap'], ['vivareal', 'vivareal'], ['olx', 'olx'], ['wimoveis', 'wimoveis'], ['dfimoveis', 'dfimoveis']]

/** De onde veio a visita: ?origem= do link ou só o nome do site anterior, nunca o endereço completo. */
function visitSource(): string {
  const marked = currentVisitOrigin()
  if (marked) return marked
  try {
    const host = document.referrer ? new URL(document.referrer).hostname : ''
    if (!host || host === window.location.hostname) return 'direto'
    // Portais imobiliários primeiro (alimentam Métricas / Portais); depois buscadores e redes sociais.
    const portal = PORTAL_HOSTS.find(([part]) => host.includes(part))
    if (portal) return portal[1]
    return ['google', 'bing', 'instagram', 'facebook', 'whatsapp', 'youtube'].find((name) => host.includes(name)) ?? 'outro-site'
  } catch { return 'direto' }
}

const device = () => /iPad|Tablet|Android(?!.*Mobile)/i.test(navigator.userAgent) ? 'tablet' : /Mobi|iPhone|Android/i.test(navigator.userAgent) ? 'celular' : 'computador'

export function recordSearch(search: SiteSearch): void {
  try {
    if (!allowed()) return
    void supabase!.rpc('registrar_pesquisa', { p_dados: { ...search, texto: search.texto?.slice(0, 80), bairro: search.bairro?.slice(0, 80), origem: visitSource(), sessao: sessionId() } }).then(() => undefined, () => undefined)
  } catch { /* estatística nunca interrompe a navegação */ }
}

/** Registra a visualização após 3 segundos com a página visível. Devolve a função que cancela. */
export function recordPropertyView(propertyId: string): () => void {
  let timer = 0
  const stop = () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', start) }
  const send = () => {
    stop()
    try {
      if (!allowed()) return
      void supabase!.rpc('registrar_visualizacao', { p_imovel: propertyId, p_sessao: sessionId(), p_origem: visitSource(), p_dispositivo: device() }).then(() => undefined, () => undefined)
    } catch { /* idem */ }
  }
  function start() { window.clearTimeout(timer); if (document.visibilityState === 'visible') timer = window.setTimeout(send, 3000) }
  document.addEventListener('visibilitychange', start)
  start()
  return stop
}

const VISITOR_KEY = 'rds:visitante'
let memoryVisitor: string | null = null

/** Código aleatório deste navegador, para contar pessoas diferentes e quem volta. Não identifica a pessoa. */
function visitorId(): string {
  try { memoryVisitor = localStorage.getItem(VISITOR_KEY) ?? memoryVisitor } catch { /* sem armazenamento */ }
  if (!memoryVisitor) memoryVisitor = crypto.randomUUID()
  try { localStorage.setItem(VISITOR_KEY, memoryVisitor) } catch { /* vale só nesta página */ }
  return memoryVisitor
}

/** Registra cada página aberta no site público (Métricas / Site). O painel /admin não conta. */
export function recordPageView(path: string): void {
  try {
    if (!allowed() || path.startsWith('/admin')) return
    void supabase!.rpc('registrar_acesso', { p_dados: { visitante: visitorId(), sessao: sessionId(), caminho: path.slice(0, 200), origem: visitSource(), dispositivo: device() } }).then(() => undefined, () => undefined)
  } catch { /* estatística nunca interrompe a navegação */ }
}
