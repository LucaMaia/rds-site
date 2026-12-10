import { useEffect, useRef, useState } from 'react'
import { Check, HelpCircle, Mic, MicOff, Undo2, X } from 'lucide-react'
import { applyDictationPunctuation, interpretSpeech, voiceFields, type VoiceContext } from '../lib/voiceCommands'

/**
 * Preenchimento do cadastro de imóvel por comando de voz (teste).
 * Usa o reconhecimento de voz do próprio navegador (gratuito). Nada é salvo sozinho:
 * os campos são preenchidos e destacados para a pessoa conferir e clicar em Salvar.
 * Para remover a funcionalidade, basta tirar <VoiceFill /> do PropertyEditor (App.tsx).
 */

type SpeechAlternative = { transcript: string }
type SpeechResult = { isFinal: boolean; 0: SpeechAlternative }
type SpeechResultEvent = { resultIndex: number; results: ArrayLike<SpeechResult> }
type SpeechErrorEvent = { error: string }
interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: SpeechResultEvent) => void) | null
  onerror: ((event: SpeechErrorEvent) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike

function speechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null
  const scope = window as unknown as { SpeechRecognition?: SpeechRecognitionConstructor; webkitSpeechRecognition?: SpeechRecognitionConstructor }
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null
}

type LogEntry = { id: number; ok: boolean; label: string; text: string }
type UndoEntry = { previous: Record<string, unknown>; label: string }

const examples = [
  'Fale a seção e o campo para ser exato:',
  '“Valores, no campo preço de venda, 1.500.000”',
  '“Características básicas, campo andar, número 1”',
  '“Dados do proprietário, campo nome do proprietário, João da Silva”',
  '“Dados do proprietário, campo telefone, 61 99944 9411”',
  '“Salas e área social, campo quantidade de salas, 2”',
  '“Área íntima, campo quantidade de dormitórios, 3”',
  '“Descrição completa: apartamento amplo vírgula sol da manhã ponto final”: continue falando que o texto vai sendo acrescentado; diga “fim da descrição” para encerrar',
  'Atalhos: “preço de venda 1 milhão e 200 mil”, “condomínio 1.100 IPTU 3.500 por ano”, “status publicado”, “CEP 70673000”',
  '“Desfazer” apaga o último · “Parar” desliga',
]

/** Acha no formulário o campo pelo rótulo visível, para rolar até ele e destacar. */
function findFieldElement(label: string): HTMLElement | null {
  const form = document.querySelector('form.admin-editor')
  if (!form) return null
  const candidates = form.querySelectorAll<HTMLElement>('label, .feature-picker')
  for (const element of candidates) {
    const ownText = Array.from(element.childNodes)
      .map((node) => node.nodeType === Node.TEXT_NODE ? node.textContent ?? '' : (node as HTMLElement).matches?.('strong, span.form-label, span') ? (node as HTMLElement).firstChild?.textContent ?? '' : '')
      .map((text) => text.trim())
      .filter(Boolean)
    if (ownText.some((text) => text === label)) return element
  }
  return null
}

function flashField(label: string) {
  const element = findFieldElement(label)
  if (!element) return
  element.scrollIntoView({ behavior: 'smooth', block: 'center' })
  element.classList.remove('voice-flash')
  void element.offsetWidth
  element.classList.add('voice-flash')
  window.setTimeout(() => element.classList.remove('voice-flash'), 2600)
}

export function VoiceFill({ values, context, onApply }: {
  values: Record<string, unknown>
  context: VoiceContext
  onApply: (patch: Record<string, unknown>) => void
}) {
  const Recognition = speechRecognitionConstructor()
  const [open, setOpen] = useState(false)
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [log, setLog] = useState<LogEntry[]>([])
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([])
  const [showHelp, setShowHelp] = useState(false)
  const [error, setError] = useState('')
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const wantListening = useRef(false)
  const valuesRef = useRef(values)
  const contextRef = useRef(context)
  const undoRef = useRef(undoStack)
  const logId = useRef(0)
  // Ditado da descrição: depois de "descrição completa ...", o que for falado é acrescentado ao texto.
  const dictatingDescription = useRef(false)
  const [dictating, setDictating] = useState(false)
  const setDictation = (on: boolean) => { dictatingDescription.current = on; setDictating(on) }
  valuesRef.current = values
  contextRef.current = context
  undoRef.current = undoStack

  useEffect(() => () => { wantListening.current = false; recognitionRef.current?.abort() }, [])

  if (!Recognition) return <div className="text-import-bar voice-bar is-unsupported"><span className="text-import-bar-icon" aria-hidden="true"><MicOff size={17} /></span><div><strong>Cadastro por voz</strong><span>Este navegador não tem reconhecimento de voz. Use o Google Chrome ou o Microsoft Edge para cadastrar falando.</span></div></div>

  function addLog(entries: Array<Omit<LogEntry, 'id'>>) {
    setLog((current) => [...entries.map((entry) => ({ ...entry, id: ++logId.current })).reverse(), ...current].slice(0, 8))
  }

  function undo() {
    const last = undoRef.current[undoRef.current.length - 1]
    if (!last) { addLog([{ ok: false, label: 'Desfazer', text: 'Nada para desfazer.' }]); return }
    onApply(last.previous)
    setUndoStack((current) => current.slice(0, -1))
    addLog([{ ok: true, label: 'Desfeito', text: last.label }])
  }

  function handleFinal(transcript: string) {
    const result = interpretSpeech(transcript, contextRef.current, { strictStart: dictatingDescription.current })
    if (result.action === 'undo') { undo(); return }
    if (result.action === 'stop') { setDictation(false); stop(); return }
    if (result.action === 'end-dictation') {
      setDictation(false)
      addLog([{ ok: true, label: 'Descrição', text: 'Ditado encerrado.' }])
      return
    }
    if (result.action === 'none') {
      if (dictatingDescription.current) {
        const previous = String(valuesRef.current.description ?? '')
        const addition = applyDictationPunctuation(transcript.trim())
        if (!addition) return
        const startsSentence = !previous || /[.!?]\s*$/.test(previous) || previous.endsWith('\n')
        const piece = startsSentence ? addition.charAt(0).toUpperCase() + addition.slice(1) : addition
        const separator = !previous || previous.endsWith('\n') || addition.startsWith('\n') ? '' : ' '
        const joined = `${previous.replace(/ +$/, '')}${separator}${piece}`
        onApply({ description: joined })
        valuesRef.current = { ...valuesRef.current, description: joined }
        setUndoStack((current) => [...current, { previous: { description: previous }, label: 'Trecho da descrição' }])
        addLog([{ ok: true, label: 'Descrição (continuação)', text: addition }])
        window.setTimeout(() => flashField('Descrição completa'), 60)
        return
      }
      addLog([{ ok: false, label: 'Não reconheci o campo', text: `“${result.heard}”. Diga a seção e o campo, ex.: “valores, campo preço de venda, 500 mil”.` }])
      return
    }
    const entries: Array<Omit<LogEntry, 'id'>> = []
    let lastLabel = ''
    for (const item of result.results) {
      if (!item.ok) { entries.push({ ok: false, label: item.field?.label ?? 'Comando', text: item.message }); continue }
      const previous = Object.fromEntries(Object.keys(item.patch).map((key) => [key, valuesRef.current[key] ?? null]))
      onApply(item.patch)
      valuesRef.current = { ...valuesRef.current, ...item.patch }
      setUndoStack((current) => [...current, { previous, label: `${item.field.label.replace(/ \(.*\)$/, '')} → ${item.display}` }])
      entries.push({ ok: true, label: item.field.label.replace(/ \(.*\)$/, ''), text: item.display })
      lastLabel = item.field.label
    }
    // Começar a descrição liga o ditado contínuo; qualquer outro campo desliga.
    const okFields = result.results.filter((item) => item.ok).map((item) => item.ok ? item.field.key : '')
    if (okFields.length) setDictation(okFields[okFields.length - 1] === 'description')
    addLog(entries)
    if (lastLabel) window.setTimeout(() => flashField(lastLabel), 60)
  }

  function start() {
    if (!Recognition) return
    setError('')
    const recognition = new Recognition()
    recognition.lang = 'pt-BR'
    recognition.continuous = true
    recognition.interimResults = true
    recognition.onresult = (event) => {
      let pending = ''
      for (let index = event.resultIndex; index < event.results.length; index++) {
        const result = event.results[index]
        if (result.isFinal) handleFinal(result[0].transcript)
        else pending += result[0].transcript
      }
      setInterim(pending)
    }
    recognition.onerror = (event) => {
      if (event.error === 'no-speech' || event.error === 'aborted') return
      wantListening.current = false
      setError(event.error === 'not-allowed' || event.error === 'service-not-allowed'
        ? 'O navegador bloqueou o microfone. Libere o acesso ao microfone para este site e tente de novo.'
        : event.error === 'network' ? 'Sem conexão com o serviço de voz do navegador. Verifique a internet.' : `O reconhecimento de voz parou (${event.error}).`)
    }
    // O navegador encerra sozinho depois de um tempo em silêncio: religa enquanto o microfone estiver ativo.
    recognition.onend = () => {
      setInterim('')
      if (wantListening.current) {
        try { recognition.start(); return } catch { /* cai para desligado */ }
      }
      setListening(false)
    }
    recognitionRef.current = recognition
    wantListening.current = true
    try {
      recognition.start()
      setListening(true)
      setOpen(true)
    } catch {
      wantListening.current = false
      setError('Não foi possível ligar o microfone.')
    }
  }

  function stop() {
    setDictation(false)
    wantListening.current = false
    recognitionRef.current?.stop()
    setListening(false)
    setInterim('')
  }

  return <>
    <div className={`text-import-bar voice-bar${listening ? ' is-listening' : ''}`}>
      <span className="text-import-bar-icon" aria-hidden="true"><Mic size={17} /></span>
      <div><strong>Cadastro por voz</strong><span>{listening ? (dictating ? 'Ditando a descrição… diga “fim da descrição” para encerrar.' : 'Ouvindo… fale a seção, o campo e o valor.') : 'Fale a seção, o campo e o valor, e o formulário vai sendo preenchido.'}</span></div>
      {listening
        ? <button type="button" className="button voice-stop text-import-open" onClick={stop}><MicOff size={14} /> Parar microfone</button>
        : <button type="button" className="button button-dark text-import-open" onClick={start}><Mic size={14} /> Cadastrar por voz</button>}
    </div>
    {open && <div className="voice-fill is-open"><div className="voice-panel" role="region" aria-label="Preenchimento por voz">
      <div className="voice-panel-head">
        <div><strong>Preencher por voz</strong><span className={listening ? 'voice-status is-on' : 'voice-status'}>{listening ? (dictating ? 'Ditando a descrição… diga “fim da descrição” para encerrar' : 'Ouvindo… fale a seção, o campo e o valor') : 'Microfone desligado'}</span></div>
        <button type="button" className="voice-icon-button" onClick={() => setShowHelp((current) => !current)} aria-label="Ver exemplos" title="Exemplos"><HelpCircle size={16} /></button>
        <button type="button" className="voice-icon-button" onClick={() => { stop(); setOpen(false) }} aria-label="Fechar"><X size={16} /></button>
      </div>
      {showHelp && <ul className="voice-help">{examples.map((example) => <li key={example}>{example}</li>)}<li className="voice-help-note">Campos: {voiceFields.map((field) => field.label.replace(/ \(.*\)$/, '')).join(', ')}.</li></ul>}
      {error && <div className="voice-error">{error}</div>}
      {interim && <p className="voice-interim">“{interim}”</p>}
      <ul className="voice-log" aria-live="polite">
        {log.map((entry) => <li key={entry.id} className={entry.ok ? 'is-ok' : 'is-error'}>{entry.ok ? <Check size={13} /> : <X size={13} />}<span><strong>{entry.label}</strong>{entry.text}</span></li>)}
        {!log.length && !interim && <li className="voice-empty">Ex.: “valores, no campo preço de venda, 1.500.000”. Os campos preenchidos piscam em dourado; confira tudo antes de salvar.</li>}
      </ul>
      <div className="voice-actions">
        <button type="button" className="button button-outline" onClick={undo} disabled={!undoStack.length}><Undo2 size={14} /> Desfazer</button>
        {listening
          ? <button type="button" className="button voice-stop" onClick={stop}><MicOff size={14} /> Parar</button>
          : <button type="button" className="button button-dark" onClick={start}><Mic size={14} /> Ligar microfone</button>}
      </div>
    </div></div>}
  </>
}
