import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertTriangle, Check, ChevronDown, Pause, Play, Upload, X, Youtube } from 'lucide-react'
import { confirmAction } from './ConfirmDialog'
import {
  disconnectYouTube, formatBytes, forgetUploadSession, getYouTubeConnection, getYouTubeVideoStatus, openUploadSession, savedUploadSession,
  startYouTubeConnection, uploadVideoFile, validateVideoFile, YouTubeError, youtubeConnectionErrors, youtubeWatchUrl, type YouTubeConnection,
} from '../lib/youtube'

type ConnectionState = { loading: true } | { loading: false; connection: YouTubeConnection | null; error?: string }

function useYouTubeConnection(): [ConnectionState, () => void] {
  const [state, setState] = useState<ConnectionState>({ loading: true })
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let active = true
    getYouTubeConnection()
      .then((connection) => { if (active) setState({ loading: false, connection }) })
      .catch((reason: unknown) => { if (active) setState({ loading: false, connection: null, error: reason instanceof Error ? reason.message : 'Não foi possível ler a conexão do YouTube.' }) })
    return () => { active = false }
  }, [version])
  return [state, () => setVersion((current) => current + 1)]
}

/** Cartão em Configurações: conectar (uma vez) ou desconectar o canal oficial. */
export function YouTubeChannelCard() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [state, reload] = useYouTubeConnection()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const result = searchParams.get('youtube')
  const [open, setOpen] = useState(Boolean(result))

  useEffect(() => {
    if (!result) return
    const reason = searchParams.get('motivo') ?? ''
    setMessage(result === 'conectado'
      ? { tone: 'success', text: 'Canal do YouTube conectado! Já é possível enviar vídeos pelo cadastro de imóveis.' }
      : { tone: 'error', text: youtubeConnectionErrors[reason] ?? youtubeConnectionErrors.google })
    setOpen(true)
    const next = new URLSearchParams(searchParams)
    next.delete('youtube')
    next.delete('motivo')
    setSearchParams(next, { replace: true })
  }, [result, searchParams, setSearchParams])

  async function connect() {
    setBusy(true); setMessage(null)
    try {
      await startYouTubeConnection()
    } catch (reason) {
      setMessage({ tone: 'error', text: reason instanceof Error ? reason.message : 'Não foi possível iniciar a conexão.' })
      setBusy(false)
    }
  }

  async function disconnect() {
    const confirmed = await confirmAction({
      title: 'Desconectar o canal do YouTube?',
      message: <><p>Você tem certeza que quer desconectar o canal <strong>{!state.loading && state.connection?.channelTitle}</strong>?</p><p>Os vídeos já enviados e os links salvos nos imóveis <strong>continuam funcionando</strong>. Só não será possível enviar vídeos novos pelo sistema até conectar de novo.</p></>,
      confirmLabel: 'Desconectar',
    })
    if (!confirmed) return
    setBusy(true); setMessage(null)
    try {
      await disconnectYouTube()
      setMessage({ tone: 'success', text: 'Canal desconectado.' })
      reload()
    } catch (reason) {
      setMessage({ tone: 'error', text: reason instanceof Error ? reason.message : 'Não foi possível desconectar.' })
    } finally { setBusy(false) }
  }

  const connection = state.loading ? null : state.connection
  return <details className="admin-panel settings-form settings-accordion" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="panel-heading"><div><h2>Canal do YouTube</h2><p>Conecte uma única vez o canal oficial para enviar vídeos direto pelo cadastro de imóveis.</p></div><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary>
    <div className="settings-accordion-body youtube-settings">
      <div className="youtube-channel">
        <span className={connection ? 'youtube-channel-icon is-on' : 'youtube-channel-icon'} aria-hidden="true"><Youtube size={20} /></span>
        <div className="youtube-channel-info">
          {state.loading ? <strong>Verificando conexão…</strong> : connection
            ? <><strong>Conectado: {connection.channelTitle}</strong><span>Desde {new Date(connection.connectedAt).toLocaleString('pt-BR')}. Vídeos são enviados como “públicos”.</span></>
            : <><strong>Nenhum canal conectado</strong><span>Um administrador do canal oficial clica em “Conectar canal”, escolhe a conta da imobiliária e permite o acesso.</span></>}
        </div>
        <div className="youtube-channel-actions">
          {connection
            ? <><button type="button" className="button button-outline" disabled={busy} onClick={() => void connect()}>Reconectar</button><button type="button" className="button button-outline youtube-disconnect" disabled={busy} onClick={() => void disconnect()}>Desconectar</button></>
            : <button type="button" className="button button-dark" disabled={busy || state.loading} onClick={() => void connect()}>{busy ? 'Abrindo o Google…' : 'Conectar canal'}</button>}
        </div>
      </div>
      {!state.loading && state.error && <div className="admin-alert error-alert">{state.error}</div>}
      {message && <div className={`admin-alert ${message.tone === 'success' ? 'success-alert' : 'error-alert'}`} role="status">{message.text}</div>}
      <p className="integration-notice">Os vídeos vão direto do computador para o YouTube; o site guarda apenas o link. Enquanto a auditoria do YouTube não for aprovada, os vídeos enviados pelo sistema ficam privados.</p>
      {/* Exigência das políticas da API do YouTube (III.A): mostrar os Termos do YouTube, a Política do Google e como revogar o acesso. */}
      <p className="integration-notice youtube-terms">Este recurso usa os Serviços de API do YouTube. Ao conectar o canal, você concorda com os <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">Termos de Serviço do YouTube</a> e com a <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Política de Privacidade do Google</a>. Veja também a nossa <a href="/privacidade" target="_blank" rel="noreferrer">Política de Privacidade</a>. Para revogar o acesso a qualquer momento, use “Desconectar” acima ou as <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">permissões da sua Conta Google</a>.</p>
    </div>
  </details>
}

type Phase = 'idle' | 'ready' | 'uploading' | 'paused' | 'done' | 'error'

/** Seção 16 do cadastro: envia um arquivo de vídeo ao canal e devolve o link para o campo de vídeos. */
export function YouTubeUpload({ defaultTitle, description, onUploaded }: { defaultTitle: string; description: string; onUploaded: (url: string) => void }) {
  const [state] = useYouTubeConnection()
  const [phase, setPhase] = useState<Phase>('idle')
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [progress, setProgress] = useState({ sent: 0, total: 0 })
  const [error, setError] = useState('')
  const [videoId, setVideoId] = useState('')
  const [processing, setProcessing] = useState('')
  const controller = useRef<AbortController | null>(null)
  const resumable = Boolean(file && savedUploadSession(file))

  // Evita fechar a página no meio do envio.
  useEffect(() => {
    if (phase !== 'uploading') return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [phase])

  useEffect(() => () => controller.current?.abort(), [])

  // Depois do envio, acompanha o processamento do YouTube por até ~15 minutos.
  useEffect(() => {
    if (!videoId) return
    let active = true
    let attempts = 0
    const check = async () => {
      attempts += 1
      try {
        const status = await getYouTubeVideoStatus(videoId)
        if (!active) return
        if (!status.found) setProcessing('O YouTube ainda está registrando o vídeo…')
        else if (status.uploadStatus === 'rejected' || status.uploadStatus === 'failed') { setProcessing(`O YouTube recusou o vídeo (${status.rejectionReason ?? status.failureReason ?? 'motivo não informado'}). Remova o link e tente outro arquivo.`); return }
        else if (status.processingStatus === 'succeeded' || status.uploadStatus === 'processed') {
          setProcessing(status.privacyStatus === 'private' ? 'Vídeo pronto, mas PRIVADO: o YouTube mantém privados os vídeos enviados pelo sistema até a aprovação da auditoria.' : 'Vídeo processado e pronto para assistir.')
          return
        } else setProcessing('O YouTube está processando o vídeo. O link já está no campo; pode salvar o imóvel normalmente.')
      } catch {
        if (active) setProcessing('Não foi possível consultar o processamento agora. O link já está no campo; pode salvar o imóvel normalmente.')
      }
      if (active && attempts < 45) timer = window.setTimeout(() => void check(), 20_000)
    }
    let timer = window.setTimeout(() => void check(), 5_000)
    return () => { active = false; window.clearTimeout(timer) }
  }, [videoId])

  function choose(next: File | undefined) {
    if (!next) return
    const problem = validateVideoFile(next)
    setError(problem ?? '')
    if (problem) { setPhase('idle'); setFile(null); return }
    setFile(next)
    setTitle(savedUploadSession(next)?.title ?? defaultTitle)
    setProgress({ sent: 0, total: next.size })
    setPhase('ready')
  }

  /** Antes do primeiro envio: explica o que vai acontecer e as limitações, e pede confirmação. */
  async function confirmAndSend() {
    const connection = state.loading ? null : state.connection
    if (!file || !connection) return
    const confirmed = await confirmAction({
      title: 'Enviar este vídeo para o YouTube?',
      tone: 'default',
      confirmLabel: 'Sim, enviar para o YouTube',
      cancelLabel: 'Voltar',
      message: <div className="youtube-confirm">
        <p>O vídeo <strong>{file.name}</strong> ({formatBytes(file.size)}) será publicado no canal <strong>{connection.channelTitle}</strong> com o título <strong>“{title.trim() || defaultTitle}”</strong>.</p>
        <p className="youtube-confirm-label">Antes de confirmar, saiba que:</p>
        <ul>
          <li><strong>Não pode ser desfeito pelo site.</strong> Depois de enviado, o vídeo fica no YouTube. O site só envia: não edita nem apaga vídeos.</li>
          <li><strong>Para apagar ou editar</strong> o vídeo, entre no <strong>YouTube Studio</strong> do canal e faça por lá.</li>
          <li><strong>Tirar o link do campo “Links de vídeo”</strong> só desvincula o vídeo do imóvel; ele continua no YouTube.</li>
          <li>O vídeo é enviado como <strong>público</strong>. Enquanto a auditoria do YouTube não for aprovada, o próprio YouTube o deixa <strong>privado</strong>.</li>
          <li>Mantenha esta página aberta até o envio terminar e, depois, <strong>salve o imóvel</strong> para guardar o link.</li>
        </ul>
      </div>,
    })
    if (confirmed) void send()
  }

  async function send(retried = false) {
    if (!file) return
    const abort = new AbortController()
    controller.current = abort
    setError(''); setPhase('uploading')
    try {
      const resume = Boolean(savedUploadSession(file))
      const uploadUrl = await openUploadSession(file, title.trim() || defaultTitle, description)
      const id = await uploadVideoFile(file, uploadUrl, { signal: abort.signal, resume, onProgress: (sent, total) => setProgress({ sent, total }) })
      setVideoId(id)
      onUploaded(youtubeWatchUrl(id))
      setPhase('done')
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === 'AbortError') { setPhase('paused'); return }
      // Não deu para retomar a sessão: recomeça numa sessão nova (não duplica: o vídeo só é criado ao terminar).
      if (reason instanceof YouTubeError && reason.code === 'restart' && !retried) {
        forgetUploadSession(file)
        if (controller.current === abort) controller.current = null
        void send(true)
        return
      }
      if (reason instanceof YouTubeError && (reason.code === 'expired' || reason.code === 'restart')) forgetUploadSession(file)
      setError(reason instanceof Error ? reason.message : 'Não foi possível enviar o vídeo.')
      setPhase('error')
    } finally {
      if (controller.current === abort) controller.current = null
    }
  }

  async function cancel() {
    const confirmed = await confirmAction({ title: 'Cancelar o envio do vídeo?', message: 'Você tem certeza que quer cancelar? O que já foi enviado será descartado e nenhum vídeo será criado no canal.', confirmLabel: 'Cancelar envio', cancelLabel: 'Continuar enviando' })
    if (!confirmed) return
    controller.current?.abort()
    if (file) forgetUploadSession(file)
    reset()
  }

  function reset() {
    setPhase('idle'); setFile(null); setError(''); setProgress({ sent: 0, total: 0 }); setVideoId(''); setProcessing('')
  }

  if (state.loading) return null
  if (!state.connection) return <div className="youtube-upload is-disabled"><Youtube size={16} aria-hidden="true" /><span>Para enviar vídeos do computador direto ao YouTube, um administrador precisa conectar o canal oficial em <strong>Configurações → Canal do YouTube</strong>. Enquanto isso, cole o link acima normalmente.</span></div>

  const percent = progress.total ? Math.floor(progress.sent / progress.total * 100) : 0
  return <div className="youtube-upload">
    <div className="youtube-upload-head"><Youtube size={16} aria-hidden="true" /><div><strong>Enviar vídeo do computador para o YouTube</strong><span>Canal: {state.connection.channelTitle} · o link entra sozinho no campo acima</span></div></div>

    {(phase === 'idle' || phase === 'error') && !file && <label className="button button-outline youtube-pick"><Upload size={14} /> Escolher vídeo<input type="file" accept="video/*,.mp4,.m4v,.mov,.avi,.wmv,.mkv,.webm,.mpeg,.mpg,.3gp,.flv" onChange={(event) => { choose(event.target.files?.[0]); event.target.value = '' }} /></label>}

    {file && phase !== 'done' && <div className="youtube-file">
      <span className="youtube-file-name">{file.name}</span><span className="youtube-file-size">{formatBytes(file.size)}</span>
    </div>}

    {phase === 'ready' && file && <>
      <label className="admin-field">Título no YouTube<input maxLength={100} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <p className="youtube-note youtube-terms">Ao enviar, você concorda com os <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">Termos de Serviço do YouTube</a>.</p>
      <details className="youtube-preview"><summary>Ver a descrição que vai junto no YouTube</summary><pre>{description}</pre></details>
      <p className="youtube-note">A descrição leva os dados do imóvel, o <strong>link da página dele no site</strong> e o contato da imobiliária (sem endereço exato nem dados do proprietário). O vídeo é enviado como <strong>público</strong> (aparece no canal e nas buscas do YouTube). Enquanto a auditoria do YouTube não for aprovada, o próprio YouTube deixa o vídeo <strong>privado</strong>.</p>
      <div className="youtube-actions">
        <button type="button" className="button button-dark" onClick={() => void (resumable ? send() : confirmAndSend())}><Upload size={14} /> {resumable ? 'Continuar envio' : 'Enviar para o YouTube'}</button>
        <button type="button" className="button button-outline" onClick={reset}>Trocar arquivo</button>
      </div>
    </>}

    {(phase === 'uploading' || phase === 'paused' || (phase === 'error' && file)) && <>
      <div className="youtube-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{ width: `${percent}%` }} /></div>
      <p className="youtube-note">{phase === 'uploading' ? `Enviando… ${percent}% (${formatBytes(progress.sent)} de ${formatBytes(progress.total)}). Não feche esta página.` : phase === 'paused' ? `Pausado em ${percent}%. O envio continua de onde parou.` : `Parou em ${percent}%.`}</p>
      <div className="youtube-actions">
        {phase === 'uploading'
          ? <button type="button" className="button button-outline" onClick={() => controller.current?.abort()}><Pause size={14} /> Pausar</button>
          : <button type="button" className="button button-dark" onClick={() => void send()}><Play size={14} /> {phase === 'error' ? 'Tentar novamente' : 'Continuar envio'}</button>}
        <button type="button" className="button button-outline youtube-cancel" onClick={() => void cancel()}><X size={14} /> Cancelar</button>
      </div>
    </>}

    {phase === 'done' && <div className="youtube-done">
      <div className="admin-alert success-alert"><Check size={14} /> Vídeo enviado! O link foi adicionado em “Links de vídeo”. <strong>Clique em Salvar</strong> para vincular ao imóvel.</div>
      {processing && <p className="youtube-note"><AlertTriangle size={13} /> {processing}</p>}
      <div className="youtube-actions"><a className="button button-outline" href={youtubeWatchUrl(videoId)} target="_blank" rel="noreferrer">Abrir no YouTube</a><button type="button" className="button button-outline" onClick={reset}>Enviar outro vídeo</button></div>
    </div>}

    {error && <div className="admin-alert error-alert" role="alert">{error}</div>}
  </div>
}
