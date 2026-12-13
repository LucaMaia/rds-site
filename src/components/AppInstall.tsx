import { useEffect, useRef, useState, useSyncExternalStore, type JSX } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { ArrowDown, Menu, RefreshCw, Smartphone, SquarePlus, WifiOff, X } from 'lucide-react'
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
    {visible && eligible && !helpOpen && <div className="install-banner" role="region" aria-label="Instalar aplicativo">
      <img src="/icons/icon-192.png" alt="" width={40} height={40} />
      <div><strong>App RDS Imóveis</strong><span>Tenha os imóveis na tela inicial do celular.</span></div>
      <button type="button" className="install-banner-action" onClick={() => void startInstall(() => setHelpOpen(true))}>Instalar</button>
      <button type="button" className="install-banner-close" onClick={dismiss} aria-label="Agora não"><X size={16} /></button>
    </div>}
    {helpOpen && <InstallHelp onClose={() => { setHelpOpen(false); dismiss() }} />}
  </>
}

/** Desenho do ícone "Compartilhar" do iPhone (quadrado com seta para cima). */
function IosShareIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12" /><path d="m7.5 7.5 4.5-4.5 4.5 4.5" /><path d="M8 10.5H6.5A1.5 1.5 0 0 0 5 12v7.5A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V12a1.5 1.5 0 0 0-1.5-1.5H16" /></svg>
}
function IosAddIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4" /><path d="M12 8.5v7M8.5 12h7" /></svg>
}
function DotsIcon({ vertical = false }: { vertical?: boolean }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{vertical
    ? <><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></>
    : <><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></>}</svg>
}

type Step = { text: JSX.Element; chip?: JSX.Element }
/** "Botão" desenhado igual ao que a pessoa vai procurar na tela. */
const chip = (icon: JSX.Element | null, label?: string) => <span className="ih-chip">{icon}{label && <span>{label}</span>}</span>

function InstallHelp({ onClose }: { onClose: () => void }) {
  const { platform, browser, safariVersion } = usePwa()
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = overflow }
  }, [onClose])
  const copyLink = () => {
    const url = window.location.origin + '/'
    navigator.clipboard?.writeText(url).then(() => setCopied(true)).catch(() => window.prompt('Copie o endereço:', url))
  }
  const appBrowser = platform === 'ios' ? 'Safari' : 'Chrome'
  // Safari 26+ (iOS 26): "Compartilhar" fica dentro do botão ••• da barra de endereço.
  const newSafari = platform === 'ios' && browser === 'safari' && safariVersion >= 26
  let title = 'Instalar o app'
  let intro = ''
  let steps: Step[]
  let note: JSX.Element | null = null
  let pointer: 'bottom-right' | 'bottom-center' | 'top-right' | 'top-left' | null = null

  if (browser === 'in-app') {
    title = `Abra no ${appBrowser}`
    intro = 'Você abriu o site por dentro de outro aplicativo (Instagram, Facebook ou WhatsApp), que não permite instalar.'
    steps = [
      { text: <>Toque no menu do canto da tela</>, chip: chip(<DotsIcon vertical={platform !== 'ios'} />) },
      { text: <>Escolha <b>Abrir no {platform === 'ios' ? 'navegador' : 'Chrome'}</b></> },
      { text: <>No {appBrowser}, toque de novo em <b>Instalar</b></> },
    ]
  } else if (platform === 'ios' && browser === 'safari') {
    intro = 'No iPhone, a Apple só permite instalar pelo menu do Safari. São 3 toques:'
    steps = newSafari ? [
      { text: <>Toque no botão <b>•••</b> na barra do Safari</>, chip: chip(<DotsIcon />) },
      { text: <>Toque em <b>Compartilhar</b></>, chip: chip(<IosShareIcon />, 'Compartilhar') },
      { text: <>Role e toque em <b>Adicionar à Tela de Início</b>, depois em <b>Adicionar</b></>, chip: chip(<IosAddIcon />, 'Adicionar à Tela de Início') },
    ] : [
      { text: <>Toque no botão <b>Compartilhar</b> na barra do Safari</>, chip: chip(<IosShareIcon />) },
      { text: <>Role e toque em <b>Adicionar à Tela de Início</b></>, chip: chip(<IosAddIcon />, 'Adicionar à Tela de Início') },
      { text: <>Toque em <b>Adicionar</b>, no canto de cima</> },
    ]
    note = <>Não achou o botão? Toque uma vez na barra de endereço do Safari para ela aparecer.</>
    pointer = newSafari ? 'bottom-right' : 'bottom-center'
  } else if (platform === 'ios') {
    // Chrome, Edge, Firefox e outros no iPhone também instalam (iOS 16.4+), pelo Compartilhar do próprio navegador.
    const ua = navigator.userAgent
    const iosChrome = /crios/i.test(ua)
    const iosFirefox = /fxios/i.test(ua)
    intro = 'São 3 toques, aqui mesmo no navegador:'
    steps = [
      iosChrome
        ? { text: <>Toque em <b>Compartilhar</b>, no alto da tela, ao lado do endereço</>, chip: chip(<IosShareIcon />) }
        : iosFirefox
          ? { text: <>Toque no menu <b>☰</b> e depois em <b>Compartilhar</b></>, chip: chip(<IosShareIcon />, 'Compartilhar') }
          : { text: <>Toque no menu <b>•••</b> e depois em <b>Compartilhar</b></>, chip: chip(<IosShareIcon />, 'Compartilhar') },
      { text: <>Role e toque em <b>Adicionar à Tela de Início</b></>, chip: chip(<IosAddIcon />, 'Adicionar à Tela de Início') },
      { text: <>Toque em <b>Adicionar</b></> },
    ]
    note = <>Não aparece “Adicionar à Tela de Início”? Role a lista até o fim ou toque em <b>Mais</b>.</>
    pointer = iosChrome ? 'top-left' : iosFirefox ? null : 'bottom-right'
  } else if (browser === 'samsung') {
    intro = 'No Samsung Internet são 3 toques:'
    steps = [
      { text: <>Toque no menu da barra de baixo</>, chip: chip(<Menu size={20} />) },
      { text: <>Toque em <b>Adicionar página a</b></>, chip: chip(<SquarePlus size={20} />, 'Adicionar página a') },
      { text: <>Escolha <b>Tela inicial</b> e confirme</> },
    ]
    pointer = 'bottom-right'
  } else {
    intro = browser === 'chrome' ? 'No Chrome são 3 toques:' : 'No navegador do Android:'
    steps = [
      { text: <>Toque no menu do canto de cima</>, chip: chip(<DotsIcon vertical />) },
      { text: <>Toque em <b>Instalar app</b> ou <b>Adicionar à tela inicial</b></>, chip: chip(<Smartphone size={20} />, 'Instalar app') },
      { text: <>Confirme em <b>Instalar</b></> },
    ]
    if (browser !== 'chrome') note = <>Se a opção não aparecer, abra o site no <b>Chrome</b>.</>
    pointer = 'top-right'
  }

  return createPortal(<div className={`ih-backdrop${pointer?.startsWith('bottom') ? ' ih-at-top' : ''}`} role="presentation" onClick={onClose}>
    <div className="ih-sheet" role="dialog" aria-modal="true" aria-labelledby="ih-title" onClick={(event) => event.stopPropagation()}>
      <div className="ih-head">
        <img src="/icons/icon-192.png" alt="" width={52} height={52} />
        <div><h2 id="ih-title">{title}</h2><span>RDS Imóveis</span></div>
        <button type="button" className="ih-close" onClick={onClose} aria-label="Fechar"><X size={20} /></button>
      </div>
      {intro && <p className="ih-intro">{intro}</p>}
      <ol className="ih-steps">{steps.map((step, index) => <li key={index}>
        <span className="ih-num">{index + 1}</span>
        <div><p>{step.text}</p>{step.chip}</div>
      </li>)}</ol>
      {note && <p className="ih-note">{note}</p>}
      {browser === 'in-app' && <button type="button" className="ih-copy" onClick={copyLink}>{copied ? 'Endereço copiado ✓' : 'Copiar endereço do site'}</button>}
    </div>
    {pointer && <span className={`ih-pointer ih-pointer-${pointer}`} aria-hidden="true"><ArrowDown size={30} strokeWidth={2.4} /></span>}
  </div>, document.body)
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
