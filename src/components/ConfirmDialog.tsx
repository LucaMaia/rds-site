import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, X } from 'lucide-react'

export interface ConfirmOptions {
  title: string
  message: React.ReactNode
  confirmLabel?: string
  cancelLabel?: string
  /** danger = ação destrutiva (botão vermelho). */
  tone?: 'danger' | 'default'
}

type Request = { options: ConfirmOptions; resolve: (confirmed: boolean) => void }

let openDialog: ((request: Request) => void) | null = null

/** Abre a modal de confirmação e resolve com true (confirmou) ou false (cancelou). */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    if (!openDialog) {
      resolve(window.confirm(typeof options.message === 'string' ? options.message : options.title))
      return
    }
    openDialog({ options, resolve })
  })
}

/** Deve ser montado uma única vez na raiz do app. */
export function ConfirmDialogHost() {
  const [request, setRequest] = useState<Request | null>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    openDialog = (next) => setRequest((current) => {
      current?.resolve(false)
      return next
    })
    return () => { openDialog = null }
  }, [])

  useEffect(() => {
    if (!request) return
    cancelRef.current?.focus()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') close(false) }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown); document.body.style.overflow = previousOverflow }
  })

  function close(confirmed: boolean) {
    if (!request) return
    request.resolve(confirmed)
    setRequest(null)
  }

  if (!request) return null
  const { title, message, confirmLabel = 'Confirmar', cancelLabel = 'Cancelar', tone = 'danger' } = request.options
  return <div className="confirm-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) close(false) }}>
    <div className={`confirm-dialog confirm-${tone}`} role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-message">
      <button type="button" className="confirm-close" onClick={() => close(false)} aria-label="Fechar"><X size={16} /></button>
      <span className="confirm-icon" aria-hidden="true"><AlertTriangle size={20} /></span>
      <h2 id="confirm-title">{title}</h2>
      <div id="confirm-message" className="confirm-message">{message}</div>
      <div className="confirm-actions">
        <button type="button" ref={cancelRef} className="button button-outline" onClick={() => close(false)}>{cancelLabel}</button>
        <button type="button" className={tone === 'danger' ? 'button confirm-danger-button' : 'button button-dark'} onClick={() => close(true)}>{confirmLabel}</button>
      </div>
    </div>
  </div>
}
