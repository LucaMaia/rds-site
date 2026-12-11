import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertTriangle, Check, ChevronDown, Pause, Play, Plus, Upload, X, Youtube } from 'lucide-react'
import { confirmAction } from './ConfirmDialog'
import {
  disconnectYouTube, formatBytes, forgetUploadSession, getYouTubeChannels, getYouTubeVideoStatus, openUploadSession, savedUploadSession, setDefaultYouTubeChannel,
  startYouTubeConnection, uploadVideoFile, validateVideoFile, YouTubeError, youtubeConnectionErrors, youtubeWatchUrl, type YouTubeChannel,
} from '../lib/youtube'

const maxChannels = 5

type ChannelsState = { loading: true } | { loading: false; channels: YouTubeChannel[]; error?: string }

function useYouTubeChannels(): [ChannelsState, () => void] {
  const [state, setState] = useState<ChannelsState>({ loading: true })
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let active = true
    getYouTubeChannels()
      .then((channels) => { if (active) setState({ loading: false, channels }) })
      .catch((reason: unknown) => { if (active) setState({ loading: false, channels: [], error: reason instanceof Error ? reason.message : 'Não foi possível ler os canais do YouTube.' }) })
    return () => { active = false }
  }, [version])
  return [state, () => setVersion((current) => current + 1)]
}

/** Cartão em Configurações: conectar, desconectar e escolher o canal padrão (vários canais). */
export function YouTubeChannelCard() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [state, reload] = useYouTubeChannels()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const result = searchParams.get('youtube')
  const [open, setOpen] = useState(Boolean(result))

  useEffect(() => {
    if (!result) return
    const reason = searchParams.get('motivo') ?? ''
    const channel = searchParams.get('canal') ?? ''
    setMessage(result === 'conectado'
      ? { tone: 'success', text: `Canal ${channel ? `“${channel}” ` : ''}conectado! Ele já aparece para escolha no envio de vídeos do cadastro de imóveis.` }
      : { tone: 'error', text: youtubeConnectionErrors[reason] ?? youtubeConnectionErrors.google })
    setOpen(true)
    const next = new URLSearchParams(searchParams)
    next.delete('youtube')
    next.delete('motivo')
    next.delete('canal')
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

  async function disconnect(channel: YouTubeChannel) {
    const confirmed = await confirmAction({
      title: 'Desconectar o canal do YouTube?',
      message: <><p>Você tem certeza que quer desconectar o canal <strong>{channel.channelTitle}</strong>?</p><p>Os vídeos já enviados e os links salvos nos imóveis <strong>continuam funcionando</strong>. Só não será possível enviar vídeos novos para esse canal até conectá-lo de novo.</p></>,
      confirmLabel: 'Desconectar',
    })
    if (!confirmed) return
    setBusy(true); setMessage(null)
    try {
      await disconnectYouTube(channel.channelId)
      setMessage({ tone: 'success', text: `Canal “${channel.channelTitle}” desconectado.` })
      reload()
    } catch (reason) {
      setMessage({ tone: 'error', text: reason instanceof Error ? reason.message : 'Não foi possível desconectar.' })
    } finally { setBusy(false) }
  }

  async function makeDefault(channel: YouTubeChannel) {
    setBusy(true); setMessage(null)
    try {
      await setDefaultYouTubeChannel(channel.channelId)
      setMessage({ tone: 'success', text: `“${channel.channelTitle}” agora é o canal padrão: ele vem marcado no envio de vídeos.` })
      reload()
    } catch (reason) {
      setMessage({ tone: 'error', text: reason instanceof Error ? reason.message : 'Não foi possível trocar o canal padrão.' })
    } finally { setBusy(false) }
  }

  const channels = state.loading ? [] : state.channels
  const full = channels.length >= maxChannels
  return <details className="admin-panel settings-form settings-accordion" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="panel-heading"><div><h2>Canais do YouTube</h2><p>Conecte os canais da imobiliária e escolha, a cada envio, em qual deles o vídeo será publicado.</p></div><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary>
    <div className="settings-accordion-body youtube-settings">
      {state.loading && <div className="youtube-channel"><span className="youtube-channel-icon" aria-hidden="true"><Youtube size={20} /></span><div className="youtube-channel-info"><strong>Verificando canais…</strong></div></div>}
      {!state.loading && !channels.length && <div className="youtube-channel">
        <span className="youtube-channel-icon" aria-hidden="true"><Youtube size={20} /></span>
        <div className="youtube-channel-info"><strong>Nenhum canal conectado</strong><span>Um administrador do canal clica em “Conectar canal”, escolhe a conta da imobiliária e permite o acesso.</span></div>
      </div>}
      {channels.map((channel) => <div key={channel.channelId} className="youtube-channel">
        <span className="youtube-channel-icon is-on" aria-hidden="true"><Youtube size={20} /></span>
        <div className="youtube-channel-info">
          <strong>{channel.channelTitle}{channel.isDefault && channels.length > 1 && <em className="youtube-default-badge">Padrão</em>}</strong>
          <span>Conectado em {new Date(channel.connectedAt).toLocaleString('pt-BR')}. Vídeos são enviados como “públicos”.</span>
        </div>
        <div className="youtube-channel-actions">
          {!channel.isDefault && <button type="button" className="button button-outline" disabled={busy} onClick={() => void makeDefault(channel)}>Tornar padrão</button>}
          <button type="button" className="button button-outline youtube-disconnect" disabled={busy} onClick={() => void disconnect(channel)}>Desconectar</button>
        </div>
      </div>)}
      {!state.loading && <div className="youtube-add-channel">
        <button type="button" className={channels.length ? 'button button-outline' : 'button button-dark'} disabled={busy || full} onClick={() => void connect()}>{busy ? 'Abrindo o Google…' : channels.length ? <><Plus size={14} /> Conectar outro canal</> : 'Conectar canal'}</button>
        <span>{full ? `Limite de ${maxChannels} canais atingido. Desconecte um para conectar outro.` : channels.length ? 'Na tela do Google, escolha a conta (ou o canal) que ainda não está na lista. Para renovar a autorização de um canal já conectado, é só conectá-lo de novo.' : ''}</span>
      </div>}
      {!state.loading && state.error && <div className="admin-alert error-alert">{state.error}</div>}
      {message && <div className={`admin-alert ${message.tone === 'success' ? 'success-alert' : 'error-alert'}`} role="status">{message.text}</div>}
      <p className="integration-notice">Os vídeos vão direto do computador para o YouTube; o site guarda apenas o link. Enquanto a auditoria do YouTube não for aprovada, os vídeos enviados pelo sistema ficam privados. O limite diário de envios do YouTube é dividido entre todos os canais conectados.</p>
      {/* Exigência das políticas da API do YouTube (III.A): mostrar os Termos do YouTube, a Política do Google e como revogar o acesso. */}
      <p className="integration-notice youtube-terms">Este recurso usa os Serviços de API do YouTube. Ao conectar um canal, você concorda com os <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">Termos de Serviço do YouTube</a> e com a <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Política de Privacidade do Google</a>. Veja também a nossa <a href="/privacidade" target="_blank" rel="noreferrer">Política de Privacidade</a>. Para revogar o acesso a qualquer momento, use “Desconectar” acima ou as <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">permissões da sua Conta Google</a>.</p>
    </div>
  </details>
}

type Phase = 'idle' | 'ready' | 'uploading' | 'paused' | 'done' | 'error'

/** Seção 16 do cadastro: envia um arquivo de vídeo ao canal e devolve o link para o campo de vídeos. */
export function YouTubeUpload({ defaultTitle, description, onUploaded }: { defaultTitle: string; description: string; onUploaded: (url: string) => void }) {
  const [state] = useYouTubeChannels()
  const [phase, setPhase] = useState<Phase>('idle')
  const [chosenChannelId, setChosenChannelId] = useState('')
  const [uploadChannelId, setUploadChannelId] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [progress, setProgress] = useState({ sent: 0, total: 0 })
  const [error, setError] = useState('')
  const [videoId, setVideoId] = useState('')
  const [processing, setProcessing] = useState('')
  const controller = useRef<AbortController | null>(null)
  const resumable = Boolean(file && savedUploadSession(file))
  const channels = state.loading ? [] : state.channels
  // Envio retomado continua no mesmo canal em que começou.
  const lockedChannelId = (file && savedUploadSession(file)?.channelId) || ''
  const channel = channels.find((item) => item.channelId === (lockedChannelId || chosenChannelId)) ?? channels.find((item) => item.isDefault) ?? channels[0] ?? null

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
        const status = await getYouTubeVideoStatus(videoId, uploadChannelId)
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
  }, [videoId, uploadChannelId])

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
    if (!file || !channel) return
    const confirmed = await confirmAction({
      title: 'Enviar este vídeo para o YouTube?',
      tone: 'default',
      confirmLabel: 'Sim, enviar para o YouTube',
      cancelLabel: 'Voltar',
      message: <div className="youtube-confirm">
        <p>O vídeo <strong>{file.name}</strong> ({formatBytes(file.size)}) será publicado no canal <strong>{channel.channelTitle}</strong> com o título <strong>“{title.trim() || defaultTitle}”</strong>.</p>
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
    if (!file || !channel) return
    const targetChannelId = channel.channelId
    const abort = new AbortController()
    controller.current = abort
    setError(''); setPhase('uploading')
    try {
      const resume = Boolean(savedUploadSession(file))
      const uploadUrl = await openUploadSession(file, title.trim() || defaultTitle, description, targetChannelId)
      const id = await uploadVideoFile(file, uploadUrl, { signal: abort.signal, resume, onProgress: (sent, total) => setProgress({ sent, total }) })
      setUploadChannelId(targetChannelId)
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
    setPhase('idle'); setFile(null); setError(''); setProgress({ sent: 0, total: 0 }); setVideoId(''); setUploadChannelId(''); setProcessing('')
  }

  if (state.loading) return null
  if (!channel) return <div className="youtube-upload is-disabled"><Youtube size={16} aria-hidden="true" /><span>Para enviar vídeos do computador direto ao YouTube, um administrador precisa conectar um canal em <strong>Configurações → Canais do YouTube</strong>. Enquanto isso, cole o link acima normalmente.</span></div>

  const percent = progress.total ? Math.floor(progress.sent / progress.total * 100) : 0
  return <div className="youtube-upload">
    <div className="youtube-upload-head"><Youtube size={16} aria-hidden="true" /><div><strong>Enviar vídeo do computador para o YouTube</strong><span>Canal: {channel.channelTitle} · o link entra sozinho no campo acima</span></div></div>

    {(phase === 'idle' || phase === 'error') && !file && <label className="button button-outline youtube-pick"><Upload size={14} /> Escolher vídeo<input type="file" accept="video/*,.mp4,.m4v,.mov,.avi,.wmv,.mkv,.webm,.mpeg,.mpg,.3gp,.flv" onChange={(event) => { choose(event.target.files?.[0]); event.target.value = '' }} /></label>}

    {file && phase !== 'done' && <div className="youtube-file">
      <span className="youtube-file-name">{file.name}</span><span className="youtube-file-size">{formatBytes(file.size)}</span>
    </div>}

    {phase === 'ready' && file && <>
      {channels.length > 1 && <label className="admin-field youtube-channel-select">Publicar no canal<select value={channel.channelId} disabled={Boolean(lockedChannelId)} onChange={(event) => setChosenChannelId(event.target.value)}>{channels.map((item) => <option key={item.channelId} value={item.channelId}>{item.channelTitle}{item.isDefault ? ' (padrão)' : ''}</option>)}</select>{lockedChannelId && <small>Este envio já começou neste canal e continua nele.</small>}</label>}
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
