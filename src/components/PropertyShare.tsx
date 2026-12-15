import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Link2, Share2 } from 'lucide-react'

/** Copia o texto mesmo em navegadores sem a API de área de transferência (ex.: app instalado em iPhone antigo). */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true }
  } catch { /* tenta o método antigo abaixo */ }
  const field = document.createElement('textarea')
  field.value = text
  field.setAttribute('readonly', '')
  field.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px'
  document.body.appendChild(field)
  field.select(); field.setSelectionRange(0, text.length)
  let ok = false
  try { ok = document.execCommand('copy') } catch { ok = false }
  field.remove()
  return ok
}

/** Link do imóvel abaixo do título, com botões para copiar e compartilhar (WhatsApp, etc.). */
export function PropertyShare({ id, title }: { id: string; title: string }) {
  const url = `${window.location.origin}/imoveis/${encodeURIComponent(id)}`
  const [copied, setCopied] = useState<'ok' | 'fail' | ''>('')
  const timer = useRef<number | undefined>(undefined)
  const canShare = typeof navigator.share === 'function'
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const linkRef = useRef<HTMLSpanElement>(null)
  function selectLink() {
    if (!linkRef.current) return
    const range = document.createRange(); range.selectNodeContents(linkRef.current)
    const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(range)
  }

  async function copy() {
    const ok = await copyText(url)
    if (!ok) selectLink()
    setCopied(ok ? 'ok' : 'fail')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopied(''), 2500)
  }

  async function share() {
    try { await navigator.share({ title, text: `${title} · RDS Imóveis`, url }) } catch { /* pessoa fechou a janela de compartilhar */ }
  }

  return <div className="property-share">
    <div className="property-share-link" title={url} onClick={selectLink}>
      <Link2 size={15} aria-hidden="true" /><span ref={linkRef}>{url.replace(/^https?:\/\//, '')}</span>
    </div>
    <div className="property-share-actions">
      <button type="button" className={`property-share-button${copied === 'ok' ? ' is-done' : ''}`} onClick={() => void copy()} aria-live="polite">
        {copied === 'ok' ? <><Check size={15} /> Link copiado</> : copied === 'fail' ? <><Copy size={15} /> Link selecionado: copie</> : <><Copy size={15} /> Copiar link</>}
      </button>
      {canShare && <button type="button" className="property-share-button" onClick={() => void share()}><Share2 size={15} /> Compartilhar</button>}
    </div>
  </div>
}
