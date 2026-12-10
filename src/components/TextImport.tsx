import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Check, ClipboardCopy, FileText, Upload, X } from 'lucide-react'
import { buildImportPrompt, parseImportText, type ImportReport } from '../lib/textImport'
import type { VoiceContext } from '../lib/voiceCommands'

/**
 * Cadastro por texto: o usuário copia o prompt padrão, usa a IA que preferir e cola (ou envia em .txt)
 * a resposta. O site confere o que veio, mostra o que faltou e só então preenche os campos.
 */
export function TextImport({ context, onApply }: { context: VoiceContext; onApply: (patch: Record<string, unknown>) => void }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [report, setReport] = useState<ImportReport | null>(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const [applied, setApplied] = useState('')
  const promptRef = useRef<HTMLTextAreaElement>(null)
  const prompt = useMemo(() => buildImportPrompt(context), [context])

  useEffect(() => {
    if (!open) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown); document.body.style.overflow = previousOverflow }
  }, [open])

  function start() {
    setOpen(true)
    setReport(null)
    setError('')
    setCopied(false)
  }

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt)
    } catch {
      const area = promptRef.current
      if (!area) return
      area.hidden = false
      area.select()
      document.execCommand('copy')
      area.hidden = true
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2500)
  }

  async function loadFile(file: File | undefined) {
    if (!file) return
    if (file.size > 300_000) { setError('Arquivo muito grande. Envie só o texto devolvido pela IA (.txt).'); return }
    try {
      setText(await file.text())
      setError('')
    } catch {
      setError('Não foi possível ler o arquivo. Envie um arquivo de texto (.txt).')
    }
  }

  function check() {
    if (!text.trim()) { setError('Cole a resposta da IA ou envie o arquivo .txt antes de conferir.'); return }
    const result = parseImportText(text, context)
    if (!result.filled.length && !result.invalid.length) {
      setError(result.foundBlock ? 'O bloco foi encontrado, mas nenhum item veio preenchido.' : 'Não encontrei o cadastro nesse texto. Confira se colou a resposta completa da IA, com as linhas "=== CADASTRO RDS ===" e "=== FIM ===".')
      return
    }
    setError('')
    setReport(result)
  }

  function apply() {
    if (!report) return
    onApply(report.patch)
    setApplied(`${report.filled.length} campos preenchidos pelo texto.${report.missing.length ? ` Ficaram faltando ${report.missing.length}.` : ''} Confira tudo e marque as caixinhas antes de salvar.`)
    setOpen(false)
    setText('')
    setReport(null)
  }

  return <>
    <div className="text-import-bar">
      <span className="text-import-bar-icon" aria-hidden="true"><FileText size={17} /></span>
      <div><strong>Cadastro por texto</strong><span>{applied || 'Use a IA que preferir com o nosso prompt e importe tudo de uma vez.'}</span></div>
      <button type="button" className="button button-dark text-import-open" onClick={start}><FileText size={14} /> Importar por texto</button>
    </div>
    {open && <div className="confirm-backdrop text-import-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false) }}>
      <div className="confirm-dialog text-import-dialog" role="dialog" aria-modal="true" aria-labelledby="text-import-title">
        <button type="button" className="confirm-close" onClick={() => setOpen(false)} aria-label="Fechar"><X size={16} /></button>
        <h2 id="text-import-title">{report ? 'Confira antes de preencher' : 'Importar cadastro por texto'}</h2>
        {!report && <>
          <section className="text-import-step">
            <span className="text-import-step-number">1</span>
            <div>
              <strong>Copie o prompt padrão</strong>
              <p>Cole numa IA de sua preferência (ChatGPT, Gemini, Claude…) e, em seguida, mande tudo sobre o imóvel: tipo, endereço, valores, metragem, quartos, proprietário, captador e como quer a descrição. Se faltar algo importante, a própria IA vai te avisar.</p>
              <div className="text-import-actions">
                <button type="button" className={`button ${copied ? 'button-dark' : 'button-outline'}`} onClick={() => void copyPrompt()}>{copied ? <><Check size={14} /> Prompt copiado</> : <><ClipboardCopy size={14} /> Copiar prompt</>}</button>
              </div>
              <details className="text-import-preview"><summary>Ver o prompt</summary><pre>{prompt}</pre></details>
              <textarea ref={promptRef} hidden readOnly value={prompt} aria-hidden="true" />
            </div>
          </section>
          <section className="text-import-step">
            <span className="text-import-step-number">2</span>
            <div>
              <strong>Traga a resposta da IA</strong>
              <p>Cole aqui o bloco que começa com <code>=== CADASTRO RDS ===</code> ou envie um arquivo <code>.txt</code>.</p>
              <textarea className="text-import-input" value={text} onChange={(event) => setText(event.target.value)} placeholder={'=== CADASTRO RDS ===\nTítulo: ...\nTipo de imóvel: ...\n...\n=== FIM ==='} />
              <div className="text-import-actions">
                <label className="button button-outline text-import-file"><Upload size={14} /> Enviar arquivo .txt<input type="file" accept=".txt,text/plain" onChange={(event) => { void loadFile(event.target.files?.[0]); event.target.value = '' }} /></label>
                <button type="button" className="button button-dark" onClick={check}>Conferir texto</button>
              </div>
            </div>
          </section>
          {error && <div className="admin-alert error-alert">{error}</div>}
        </>}
        {report && <div className="text-import-report">
          {(report.missing.length > 0 || report.invalid.length > 0) && <div className="text-import-warning"><AlertTriangle size={16} /><p>{report.missing.length > 0 && <>Ficaram faltando informações importantes. Você pode voltar na IA, completar e colar de novo, ou preencher esses campos à mão depois.</>}{report.missing.length === 0 && <>Alguns itens não foram reconhecidos e não serão preenchidos.</>}</p></div>}
          {report.missing.length > 0 && <div className="text-import-group missing"><h3>Faltando ({report.missing.length})</h3><ul>{report.missing.map((label) => <li key={label}>{label}</li>)}</ul></div>}
          {report.invalid.length > 0 && <div className="text-import-group invalid"><h3>Não reconhecidos ({report.invalid.length})</h3><ul>{report.invalid.map((item) => <li key={item.label}><strong>{item.label}:</strong> “{item.value}” · {item.message}</li>)}</ul></div>}
          <div className="text-import-group filled"><h3>Vai preencher ({report.filled.length})</h3><ul>{report.filled.map((item) => <li key={item.key}><span>{item.label}</span><strong>{item.display}</strong></li>)}</ul></div>
          <p className="text-import-note">Os campos acima substituem o que já estiver digitado. Caixinhas, fotos, vídeos e links continuam do jeito que estão.</p>
        </div>}
        {report && <div className="confirm-actions">
          <button type="button" className="button button-outline" onClick={() => setReport(null)}>Voltar e corrigir</button>
          <button type="button" className="button button-dark" disabled={!report.filled.length} onClick={apply}>Preencher {report.filled.length} campos</button>
        </div>}
      </div>
    </div>}
  </>
}
