import { useEffect, useRef, useState, useSyncExternalStore, type JSX } from 'react'
import { useLocation } from 'react-router-dom'
import { Globe, Menu, RefreshCw, Share, Smartphone, SquarePlus, WifiOff, X } from 'lucide-react'
import { applyUpdate, getPwaState, promptInstall, subscribePwa } from '../lib/pwa'

export function usePwa() {
  return useSyncExternalStore(subscribePwa, getPwaState, getPwaState)
}

/** Opção "Instalar aplicativo" (menu do celular e rodapé). Só em Android e iPhone/iPad; some quando já está instalado. */
export function InstallAppButton({ className = '' }: { className?: string }) {
  const { platform, isStandalone } = usePwa()
  const [helpOpen, setHelpOpen] = useState(false)
  if (isStandalone || platform === 'desktop') return null
  return <>
    <button type="button" className={`install-app-button ${className}`.trim()} onClick={() => void startInstall(() => setHelpOpen(true))}>
      <Smartphone size={15} /> Instalar aplicativo
    </button>
    {helpOpen && <InstallHelp onClose={() => setHelpOpen(false)} />}
  </>
}

/** Android com o convite do navegador disponível: abre a janela de instalação. Nos outros casos: mostra o passo a passo. */
async function startInstall(showHelp: () => void) {
  if (getPwaState().canPrompt) {
    const shown = await promptInstall().then(() => true).catch(() => false)
    if (shown) return
  }
  showHelp()
}

const BANNER_KEY = 'rds:install-banner-dismissed'
const BANNER_DAYS = 14

/** Convite discreto no celular (início e lista de imóveis), uma vez a cada 14 dias se a pessoa fechar. */
export function InstallBanner() {
  const { platform, isStandalone } = usePwa()
  const { pathname } = useLocation()
  const [visible, setVisible] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const eligible = platform !== 'desktop' && !isStandalone && (pathname === '/' || pathname === '/imoveis')
  useEffect(() => {
    if (!eligible) { setVisible(false); return }
    let dismissedAt = 0
    try { dismissedAt = Number(localStorage.getItem(BANNER_KEY) ?? 0) } catch { /* sem armazenamento */ }
    if (Date.now() - dismissedAt < BANNER_DAYS * 24 * 60 * 60 * 1000) return
    const timer = window.setTimeout(() => setVisible(true), 3000)
    return () => window.clearTimeout(timer)
  }, [eligible])
  const dismiss = () => {
    setVisible(false)
    try { localStorage.setItem(BANNER_KEY, String(Date.now())) } catch { /* sem armazenamento */ }
  }
  return <>
    {visible && eligible && <div className="install-banner" role="region" aria-label="Instalar aplicativo">
      <img src="/icons/icon-192.png" alt="" width={40} height={40} />
      <div><strong>App RDS Imóveis</strong><span>Tenha os imóveis na tela inicial do celular.</span></div>
      <button type="button" className="install-banner-action" onClick={() => void startInstall(() => setHelpOpen(true))}>Instalar</button>
      <button type="button" className="install-banner-close" onClick={dismiss} aria-label="Agora não"><X size={16} /></button>
    </div>}
    {helpOpen && <InstallHelp onClose={() => { setHelpOpen(false); dismiss() }} />}
  </>
}

function MenuDots() {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></svg>
}

function InstallHelp({ onClose }: { onClose: () => void }) {
  const { platform, browser } = usePwa()
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const copyLink = () => {
    const url = window.location.origin + '/'
    navigator.clipboard?.writeText(url).then(() => setCopied(true)).catch(() => window.prompt('Copie o endereço:', url))
  }
  const appBrowser = platform === 'ios' ? 'Safari' : 'Chrome'
  let title = 'Instale o aplicativo da RDS Imóveis'
  let steps: Array<[JSX.Element, JSX.Element]>
  let note: JSX.Element | null = null
  if (browser === 'in-app') {
    title = `Abra no ${appBrowser} para instalar`
    steps = [
      [<MenuDots />, <>Toque no menu <strong>{platform === 'ios' ? '•••' : '⋮'}</strong> no canto da tela.</>],
      [<Globe size={17} />, <>Escolha <strong>Abrir no {platform === 'ios' ? 'navegador' : 'Chrome'}</strong> (ou “Abrir no {appBrowser}”).</>],
      [<Smartphone size={17} />, <>No {appBrowser}, toque de novo em <strong>Instalar aplicativo</strong>.</>],
    ]
    note = <>Aplicativos como Instagram, Facebook e WhatsApp abrem o site num navegador interno, que não permite instalar.</>
  } else if (platform === 'ios') {
    steps = [
      [<Share size={17} />, browser === 'safari'
        ? <>Toque em <strong>Compartilhar</strong> na barra do Safari (embaixo, ou em cima no iPad).</>
        : <>Toque em <strong>Compartilhar</strong> na barra de endereço do navegador.</>],
      [<SquarePlus size={17} />, <>Role a lista e escolha <strong>Adicionar à Tela de Início</strong>.</>],
      [<Smartphone size={17} />, <>Toque em <strong>Adicionar</strong>. O ícone aparece na tela inicial.</>],
    ]
    if (browser !== 'safari') note = <>Se a opção não aparecer, abra o site no <strong>Safari</strong> e repita os passos.</>
  } else if (browser === 'samsung') {
    steps = [
      [<Menu size={17} />, <>Toque no menu <strong>☰</strong> na barra de baixo do navegador.</>],
      [<SquarePlus size={17} />, <>Escolha <strong>Adicionar página a</strong> e depois <strong>Tela inicial</strong>.</>],
      [<Smartphone size={17} />, <>Confirme em <strong>Adicionar</strong>. O ícone aparece na tela inicial.</>],
    ]
  } else {
    steps = [
      [<MenuDots />, <>Toque no menu <strong>⋮</strong> no canto superior direito do {browser === 'chrome' ? 'Chrome' : 'navegador'}.</>],
      [<SquarePlus size={17} />, <>Escolha <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.</>],
      [<Smartphone size={17} />, <>Confirme em <strong>Instalar</strong>. O ícone aparece na tela inicial.</>],
    ]
    note = browser === 'chrome'
      ? <>Se aparecer só “Abrir no Chrome”, toque nela primeiro e repita os passos.</>
      : <>Se a opção não aparecer, abra o site no <strong>Chrome</strong>.</>
  }
  return <div className="install-help-backdrop" role="presentation" onClick={onClose}>
    <div className="install-help" role="dialog" aria-modal="true" aria-labelledby="install-help-title" onClick={(event) => event.stopPropagation()}>
      <button type="button" className="install-help-close" onClick={onClose} aria-label="Fechar"><X size={18} /></button>
      <img src="/icons/icon-192.png" alt="" width={64} height={64} />
      <h2 id="install-help-title">{title}</h2>
      <ol>{steps.map(([icon, text], index) => <li key={index}><span>{icon}</span><p>{text}</p></li>)}</ol>
      {note && <p className="install-help-note">{note}</p>}
      {browser === 'in-app' && <button type="button" className="button button-outline full-button install-help-copy" onClick={copyLink}>{copied ? 'Endereço copiado' : 'Copiar endereço do site'}</button>}
      <button type="button" className="button button-dark full-button" onClick={onClose}>Entendi</button>
    </div>
  </div>
}

/** Minutos fora do aplicativo depois dos quais a página pública é recarregada para mostrar os imóveis atualizados. */
const RESUME_REFRESH_MINUTES = 15

/** Avisos globais do aplicativo: nova versão, sem internet e atualização dos dados ao voltar. */
export function AppStatus() {
  const { updateReady, online } = usePwa()
  const { pathname } = useLocation()
  const [dismissedUpdate, setDismissedUpdate] = useState(false)
  const hiddenAt = useRef<number | null>(null)
  const isAdmin = pathname.startsWith('/admin')

  // Ao voltar para o aplicativo depois de muito tempo, recarrega as páginas públicas para não mostrar imóvel desatualizado.
  // Não recarrega o painel nem páginas com algo digitado (formulário de contato em andamento).
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') { hiddenAt.current = Date.now(); return }
      const since = hiddenAt.current
      hiddenAt.current = null
      if (!since || isAdmin || !navigator.onLine) return
      if (Date.now() - since < RESUME_REFRESH_MINUTES * 60 * 1000) return
      const typing = Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')).some((field) => field.type !== 'hidden' && field.type !== 'checkbox' && field.value.trim() && field.closest('form'))
      if (!typing) window.location.reload()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [isAdmin])

  return <>
    {!online && <div className="app-offline-bar" role="status"><WifiOff size={15} /> Sem conexão. As informações podem estar desatualizadas até a internet voltar.</div>}
    {updateReady && !dismissedUpdate && <div className="app-update-toast" role="status">
      <RefreshCw size={16} />
      <span>Nova versão do aplicativo disponível.</span>
      <button type="button" className="app-update-apply" onClick={applyUpdate}>Atualizar</button>
      <button type="button" className="app-update-later" onClick={() => setDismissedUpdate(true)} aria-label="Depois"><X size={16} /></button>
    </div>}
  </>
}
