import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

/** Modal de consulta do painel (perfil do integrante, histórico de status). Fecha no X, no fundo e com Esc. */
export function AdminModal({ title, eyebrow, onClose, children, className }: { title: string; eyebrow?: string; onClose: () => void; children: React.ReactNode; className?: string }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onCloseRef.current() }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      previousFocus?.focus?.({ preventScroll: true })
    }
  }, [])

  return createPortal(<div className="admin-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <div className={className ? `admin-modal ${className}` : 'admin-modal'} role="dialog" aria-modal="true" aria-label={title}>
      <header className="admin-modal-head"><div>{eyebrow && <span className="eyebrow gold">{eyebrow}</span>}<h2>{title}</h2></div><button type="button" ref={closeRef} className="confirm-close" onClick={onClose} aria-label="Fechar"><X size={16} /></button></header>
      <div className="admin-modal-body">{children}</div>
    </div>
  </div>, document.body)
}
