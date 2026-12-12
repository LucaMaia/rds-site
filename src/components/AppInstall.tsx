import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { RefreshCw, Share, Smartphone, SquarePlus, WifiOff, X } from 'lucide-react'
import { applyUpdate, getPwaState, promptInstall, subscribePwa } from '../lib/pwa'

export function usePwa() {
  return useSyncExternalStore(subscribePwa, getPwaState, getPwaState)
}

/** Opção "Instalar aplicativo" (menu do celular e rodapé). Some quando já está instalado ou o navegador não permite. */
export function InstallAppButton({ className = '' }: { className?: string }) {
  const { canPrompt, isIOS, isStandalone } = usePwa()
  const [helpOpen, setHelpOpen] = useState(false)
  if (isStandalone || (!canPrompt && !isIOS)) return null
  return <>
    <button type="button" className={`install-app-button ${className}`.trim()} onClick={() => { if (canPrompt) void promptInstall(); else setHelpOpen(true) }}>
      <Smartphone size={15} /> Instalar aplicativo
    </button>
    {helpOpen && <IosInstallHelp onClose={() => setHelpOpen(false)} />}
  </>
}

function IosInstallHelp({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return <div className="install-help-backdrop" role="presentation" onClick={onClose}>
    <div className="install-help" role="dialog" aria-modal="true" aria-labelledby="install-help-title" onClick={(event) => event.stopPropagation()}>
      <button type="button" className="install-help-close" onClick={onClose} aria-label="Fechar"><X size={18} /></button>
      <img src="/icons/icon-192.png" alt="" width={64} height={64} />
      <h2 id="install-help-title">Instale o aplicativo da RDS Imóveis</h2>
      <ol>
        <li><span><Share size={17} /></span> Toque em <strong>Compartilhar</strong> na barra do Safari.</li>
        <li><span><SquarePlus size={17} /></span> Escolha <strong>Adicionar à Tela de Início</strong>.</li>
        <li><span><Smartphone size={17} /></span> Toque em <strong>Adicionar</strong>. O ícone aparece na tela inicial.</li>
      </ol>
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
