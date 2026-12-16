import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertTriangle, Check, ChevronDown, Pause, Play, Upload, X, Youtube } from 'lucide-react'
import { confirmAction } from './ConfirmDialog'
import {
  disconnectYouTube, formatBytes, forgetUploadSession, getYouTubeChannels, getYouTubeVideoStatus, openUploadSession, savedUploadSession,
  startYouTubeConnection, uploadVideoFile, validateVideoFile, YouTubeError, youtubeConnectionErrors, youtubeWatchUrl, type YouTubeChannel, type YouTubeSlot,
} from '../lib/youtube'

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

const slotNames: Record<YouTubeSlot, string> = { principal: 'Canal principal', segundo: 'Segundo canal' }

/** Cartão em Configurações: as 2 posições de canal (principal e segundo). */
export function YouTubeChannelCard() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [state, reload] = useYouTubeChannels()
  const [busy, setBusy] = useState<YouTubeSlot | 'disconnect' | null>(null)
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const result = searchParams.get('youtube')
  const [open, setOpen] = useState(Boolean(result))

  useEffect(() => {
    if (!result) return
    const reason = searchParams.get('motivo') ?? ''
    const channel = searchParams.get('canal') ?? ''
    setMessage(result === 'conectado'
      ? { tone: 'success', text: `${channel ? `“${channel}”` : 'Canal'} conectado como ${reason === 'segundo' ? 'segundo canal' : 'canal principal'}. Ele já aparece para escolha no envio de vídeos do cadastro.` }
      : { tone: 'error', text: youtubeConnectionErrors[reason] ?? youtubeConnectionErrors.google })
    setOpen(true)
    const next = new URLSearchParams(searchParams)
    next.delete('youtube')
    next.delete('motivo')
    next.delete('canal')
    setSearchParams(next, { replace: true })
  }, [result, searchParams, setSearchParams])

  async function connect(slot: YouTubeSlot) {
    setBusy(slot); setMessage(null)
    try {
      await startYouTubeConnection(slot)
    } catch (reason) {
      setMessage({ tone: 'error', text: reason instanceof Error ? reason.message : 'Não foi possível iniciar a conexão.' })
      setBusy(null)
    }
  }

  async function disconnect(channel: YouTubeChannel, slot: YouTubeSlot) {
    const confirmed = await confirmAction({
      title: `Desconectar o ${slotNames[slot].toLowerCase()}?`,
      message: <><p>Você tem certeza que quer desconectar <strong>{channel.channelTitle}</strong>?</p><p>Os vídeos já enviados e os links salvos nos imóveis <strong>continuam funcionando</strong>. Só não será possível enviar vídeos novos para esse canal até conectá-lo de novo.</p></>,
      confirmLabel: 'Desconectar',
    })
    if (!confirmed) return
    setBusy('disconnect'); setMessage(null)
    try {
      await disconnectYouTube(channel.channelId)
      setMessage({ tone: 'success', text: `“${channel.channelTitle}” desconectado.` })
      reload()
    } catch (reason) {
      setMessage({ tone: 'error', text: reason instanceof Error ? reason.message : 'Não foi possível desconectar.' })
    } finally { setBusy(null) }
  }

  const channels = state.loading ? [] : state.channels
  const bySlot: Record<YouTubeSlot, YouTubeChannel | undefined> = {
    principal: channels.find((channel) => channel.isDefault),
    segundo: channels.find((channel) => !channel.isDefault),
  }
  return <details className="admin-panel settings-form settings-accordion" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="panel-heading"><div><h2>Canais do YouTube</h2><p>Conecte até 2 canais. No cadastro do imóvel, você escolhe enviar o vídeo para um deles ou para os dois.</p></div><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary>
    <div className="settings-accordion-body youtube-settings">
      <div className="youtube-slots">
        {(['principal', 'segundo'] as const).map((slot) => {
          const channel = bySlot[slot]
          return <div key={slot} className={`youtube-slot${channel ? ' is-connected' : ''}`}>
            <span className="youtube-slot-label">{slotNames[slot]}{slot === 'principal' && <em>vem marcado no cadastro</em>}</span>
            <div className="youtube-slot-body">
              <span className={channel ? 'youtube-channel-icon is-on' : 'youtube-channel-icon'} aria-hidden="true"><Youtube size={20} /></span>
              <div className="youtube-channel-info">
                {state.loading ? <strong>Verificando…</strong> : channel
                  ? <><strong>{channel.channelTitle}</strong><span>Conectado em {new Date(channel.connectedAt).toLocaleDateString('pt-BR')}</span></>
                  : <><strong className="is-empty">Nenhum canal</strong><span>{slot === 'principal' ? 'Conecte o canal oficial da imobiliária.' : 'Opcional: um segundo canal para publicar também.'}</span></>}
              </div>
            </div>
            {!state.loading && <div className="youtube-slot-actions">
              {channel
                ? <><button type="button" className="button button-outline" disabled={Boolean(busy)} onClick={() => void connect(slot)}>{busy === slot ? 'Abrindo o Google…' : 'Trocar canal'}</button><button type="button" className="button button-outline youtube-disconnect" disabled={Boolean(busy)} onClick={() => void disconnect(channel, slot)}>Desconectar</button></>
                : <button type="button" className="button button-dark" disabled={Boolean(busy)} onClick={() => void connect(slot)}>{busy === slot ? 'Abrindo o Google…' : 'Conectar canal'}</button>}
            </div>}
          </div>
        })}
      </div>
      {!state.loading && state.error && <div className="admin-alert error-alert">{state.error}</div>}
      {message && <div className={`admin-alert ${message.tone === 'success' ? 'success-alert' : 'error-alert'}`} role="status">{message.text}</div>}
      <p className="integration-notice">Na tela do Google, escolha a conta (ou o canal) que vai ocupar a posição. Os vídeos vão direto do computador para o YouTube; o site guarda apenas o link. Enquanto a auditoria do YouTube não for aprovada, os vídeos enviados pelo sistema ficam privados. O limite diário de envios do YouTube vale para os dois canais juntos.</p>
      {/* Exigência das políticas da API do YouTube (III.A): mostrar os Termos do YouTube, a Política do Google e como revogar o acesso. */}
      <p className="integration-notice youtube-terms">Este recurso usa os Serviços de API do YouTube. Ao conectar um canal, você concorda com os <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">Termos de Serviço do YouTube</a> e com a <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Política de Privacidade do Google</a>. Veja também a nossa <a href="/privacidade" target="_blank" rel="noreferrer">Política de Privacidade</a>. Para revogar o acesso a qualquer momento, use “Desconectar” acima ou as <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">permissões da sua Conta Google</a>.</p>
    </div>
  </details>
}

type Phase = 'idle' | 'ready' | 'uploading' | 'paused' | 'done' | 'error'
type Target = 'principal' | 'segundo' | 'ambos'
type Sent = { channelId: string; channelTitle: string; videoId: string }

/** Acompanha o processamento de um vídeo enviado (por até ~15 minutos). */
function VideoProcessing({ video, showChannel }: { video: Sent; showChannel: boolean }) {
  const [processing, setProcessing] = useState('')
  useEffect(() => {
    let active = true
    let attempts = 0
    const check = async () => {
      attempts += 1
      try {
        const status = await getYouTubeVideoStatus(video.videoId, video.channelId)
        if (!active) return
        if (!status.found) setProcessing('O YouTube ainda está registrando o vídeo…')
        else if (status.uploadStatus === 'rejected' || status.uploadStatus === 'failed') { setProcessing(`O YouTube recusou o vídeo (${status.rejectionReason ?? status.failureReason ?? 'motivo não informado'}). Remova o link e tente outro arquivo.`); return }
        else if (status.processingStatus === 'succeeded' || status.uploadStatus === 'processed') {
          setProcessing(status.privacyStatus === 'private' ? 'Vídeo pronto, mas PRIVADO: o YouTube mantém privados os vídeos enviados pelo sistema até a aprovação da auditoria.' : 'Vídeo processado e pronto para assistir.')
          return
        }         else setProcessing('O YouTube está processando o vídeo. O link já foi salvo no imóvel.')
      } catch {
        if (active) setProcessing('Não foi possível consultar o processamento agora. O link já foi salvo no imóvel.')
      }
      if (active && attempts < 45) timer = window.setTimeout(() => void check(), 20_000)
    }
    let timer = window.setTimeout(() => void check(), 5_000)
    return () => { active = false; window.clearTimeout(timer) }
  }, [video.videoId, video.channelId])
  return <div className="youtube-sent">
    {showChannel && <strong>{video.channelTitle}</strong>}
    {processing && <p className="youtube-note"><AlertTriangle size={13} /> {processing}</p>}
    <a className="button button-outline" href={youtubeWatchUrl(video.videoId)} target="_blank" rel="noreferrer">Abrir no YouTube</a>
  </div>
}

/** Seção 16 do cadastro: após salvar o imóvel, envia o vídeo e grava os links retornados. */
export function YouTubeUpload({ defaultTitle, description, propertySaved, onUploaded, onComplete, onFileSelected }: {
  defaultTitle: string
  description: string
  propertySaved: boolean
  onUploaded: (url: string, channelId: string) => Promise<void>
  onComplete: () => void
  onFileSelected: (selected: boolean) => void
}) {
  const [state] = useYouTubeChannels()
  const [phase, setPhase] = useState<Phase>('idle')
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [target, setTarget] = useState<Target>('principal')
  const [progress, setProgress] = useState({ sent: 0, total: 0 })
  const [current, setCurrent] = useState<YouTubeChannel | null>(null)
  const [sent, setSent] = useState<Sent[]>([])
  const [created, setCreated] = useState<Sent[]>([])
  const [error, setError] = useState('')
  const [savingLink, setSavingLink] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const autoPrompted = useRef(false)

  const channels = state.loading ? [] : state.channels
  const principal = channels.find((channel) => channel.isDefault) ?? null
  const segundo = channels.find((channel) => !channel.isDefault) ?? null
  const both = Boolean(principal && segundo)
  // Canais deste envio, na ordem em que serão enviados.
  const targets = (both
    ? target === 'ambos' ? [principal, segundo] : target === 'segundo' ? [segundo] : [principal]
    : [principal ?? segundo]).filter((channel): channel is YouTubeChannel => Boolean(channel))
  const pending = targets.filter((channel) => !sent.some((video) => video.channelId === channel.channelId) && !created.some((video) => video.channelId === channel.channelId))
  const resumable = Boolean(file && pending.some((channel) => savedUploadSession(file, channel.channelId)))
  // Depois que o envio começou, não dá para trocar os canais escolhidos.
  const started = resumable || sent.length > 0 || created.length > 0

  // Evita fechar a página no meio do envio.
  useEffect(() => {
    if (phase !== 'uploading') return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [phase])

  useEffect(() => () => controller.current?.abort(), [])

  function choose(next: File | undefined) {
    if (!next) return
    const problem = validateVideoFile(next)
    onFileSelected(!problem)
    setError(problem ?? '')
    if (problem) { setPhase('idle'); setFile(null); return }
    autoPrompted.current = false
    // Envio interrompido deste arquivo: volta com os mesmos canais e o mesmo título.
    const savedPrincipal = principal ? savedUploadSession(next, principal.channelId) : null
    const savedSegundo = segundo ? savedUploadSession(next, segundo.channelId) : null
    if (both && savedPrincipal && savedSegundo) setTarget('ambos')
    else if (both && savedSegundo) setTarget('segundo')
    else if (savedPrincipal) setTarget('principal')
    setFile(next)
    setTitle(savedPrincipal?.title ?? savedSegundo?.title ?? defaultTitle)
    setProgress({ sent: 0, total: next.size })
    setSent([])
    setPhase('ready')
  }

  /** Antes do primeiro envio: explica o que vai acontecer e as limitações, e pede confirmação. */
  async function confirmAndSend() {
    if (!file || !targets.length) return
    const many = targets.length > 1
    const confirmed = await confirmAction({
      title: many ? 'Enviar este vídeo para os dois canais?' : 'Enviar este vídeo para o YouTube?',
      tone: 'default',
      confirmLabel: many ? 'Sim, enviar para os dois' : 'Sim, enviar para o YouTube',
      cancelLabel: 'Voltar',
      message: <div className="youtube-confirm">
        <p>O vídeo <strong>{file.name}</strong> ({formatBytes(file.size)}) será publicado {many ? <>nos canais <strong>{targets[0].channelTitle}</strong> e <strong>{targets[1].channelTitle}</strong></> : <>no canal <strong>{targets[0].channelTitle}</strong></>} com o título <strong>“{title.trim() || defaultTitle}”</strong>. O imóvel já está salvo, e o link será adicionado automaticamente ao cadastro.</p>
        <p className="youtube-confirm-label">Antes de confirmar, saiba que:</p>
        <ul>
          <li><strong>Não pode ser desfeito pelo site.</strong> Depois de enviado, o vídeo fica no YouTube. O site só envia: não edita nem apaga vídeos.</li>
          <li><strong>Para apagar ou editar</strong> o vídeo, entre no <strong>YouTube Studio</strong> do canal e faça por lá.</li>
          {many && <li>O arquivo é enviado <strong>duas vezes</strong>, um canal depois do outro, e conta <strong>2 envios</strong> no limite diário do YouTube.</li>}
          <li><strong>Tirar o link do campo “Links de vídeo”</strong> só desvincula o vídeo do imóvel; ele continua no YouTube.</li>
          <li>O vídeo é enviado como <strong>público</strong>. Enquanto a auditoria do YouTube não for aprovada, o próprio YouTube o deixa <strong>privado</strong>.</li>
          <li>Mantenha esta página aberta até o envio terminar para que {many ? 'os links sejam salvos' : 'o link seja salvo'} no imóvel.</li>
        </ul>
      </div>,
    })
    if (confirmed) void send()
  }

  useEffect(() => {
    if (!propertySaved || phase !== 'ready' || autoPrompted.current) return
    autoPrompted.current = true
    void confirmAndSend()
  }, [propertySaved, phase])

  /** Envia aos canais que ainda faltam, um de cada vez. */
  async function send() {
    if (!file) return
    const abort = new AbortController()
    controller.current = abort
    setError(''); setPhase('uploading')
    const uploaded = [...created]
    try {
      for (const channel of pending) {
        setCurrent(channel)
        setProgress({ sent: 0, total: file.size })
        const id = await sendTo(channel, abort.signal)
        const video = { channelId: channel.channelId, channelTitle: channel.channelTitle, videoId: id }
        uploaded.push(video)
        setCreated([...uploaded])
      }
      for (const video of uploaded) {
        if (sent.some((saved) => saved.channelId === video.channelId)) continue
        setSavingLink(true)
        try {
          await onUploaded(youtubeWatchUrl(video.videoId), video.channelId)
        } finally {
          setSavingLink(false)
        }
        setSent((currentSent) => currentSent.some((saved) => saved.channelId === video.channelId) ? currentSent : [...currentSent, video])
      }
      setCurrent(null)
      setPhase('done')
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === 'AbortError') { setPhase('paused'); return }
      setError(reason instanceof Error ? reason.message : 'Não foi possível enviar o vídeo.')
      setPhase('error')
    } finally {
      if (controller.current === abort) controller.current = null
    }
  }

  async function sendTo(channel: YouTubeChannel, signal: AbortSignal, retried = false): Promise<string> {
    if (!file) throw new YouTubeError('Escolha o arquivo de vídeo de novo.')
    try {
      const resume = Boolean(savedUploadSession(file, channel.channelId))
      const uploadUrl = await openUploadSession(file, title.trim() || defaultTitle, description, channel.channelId)
      return await uploadVideoFile(file, uploadUrl, { channelId: channel.channelId, signal, resume, onProgress: (sentBytes, total) => setProgress({ sent: sentBytes, total }) })
    } catch (reason) {
      // Não deu para retomar a sessão: recomeça numa sessão nova (não duplica: o vídeo só é criado ao terminar).
      if (reason instanceof YouTubeError && reason.code === 'restart' && !retried) {
        forgetUploadSession(file, channel.channelId)
        return sendTo(channel, signal, true)
      }
      if (reason instanceof YouTubeError && (reason.code === 'expired' || reason.code === 'restart')) forgetUploadSession(file, channel.channelId)
      throw reason
    }
  }

  async function cancel() {
    const partial = created.length > 0
    const confirmed = await confirmAction({
      title: 'Cancelar o envio do vídeo?',
      message: partial ? `O vídeo já foi publicado em ${created.map((video) => video.channelTitle).join(' e ')}. Os links publicados serão salvos no imóvel; o envio para os outros canais será descartado.` : 'Você tem certeza que quer cancelar? O que já foi enviado será descartado e nenhum vídeo será criado no canal.',
      confirmLabel: 'Cancelar envio',
      cancelLabel: 'Continuar enviando',
    })
    if (!confirmed) return
    setSavingLink(true)
    try {
      for (const video of created) {
        if (sent.some((saved) => saved.channelId === video.channelId)) continue
        await onUploaded(youtubeWatchUrl(video.videoId), video.channelId)
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'O vídeo foi publicado, mas não foi possível salvar o link no imóvel.')
      setPhase('error')
      return
    } finally {
      setSavingLink(false)
    }
    controller.current?.abort()
    if (file) pending.forEach((channel) => forgetUploadSession(file, channel.channelId))
    reset()
  }

  function reset() {
    onFileSelected(false)
    setPhase('idle'); setFile(null); setError(''); setProgress({ sent: 0, total: 0 }); setSent([]); setCreated([]); setCurrent(null)
  }

  if (state.loading) return null
  if (!targets.length) return <div className="youtube-upload is-disabled"><Youtube size={16} aria-hidden="true" /><span>Para enviar vídeos do computador direto ao YouTube, um administrador precisa conectar um canal em <strong>Configurações → Canais do YouTube</strong>. Enquanto isso, cole o link acima normalmente.</span></div>

  const percent = progress.total ? Math.floor(progress.sent / progress.total * 100) : 0
  const step = targets.length > 1 && current ? ` para ${current.channelTitle} (${targets.indexOf(current) + 1} de ${targets.length})` : ''
  const options: Array<[Target, string]> = both ? [['principal', principal!.channelTitle], ['segundo', segundo!.channelTitle], ['ambos', 'Os dois canais']] : []
  return <div className="youtube-upload">
    <div className="youtube-upload-head"><Youtube size={16} aria-hidden="true" /><div><strong>Enviar vídeo do computador para o YouTube</strong><span>{both ? 'Escolha o canal (ou os dois) depois de selecionar o vídeo' : `Canal: ${targets[0].channelTitle}`} · o vídeo só será enviado depois de salvar o imóvel</span></div></div>

    {(phase === 'idle' || phase === 'error') && !file && <label className="button button-outline youtube-pick"><Upload size={14} /> Escolher vídeo<input type="file" accept="video/*,.mp4,.m4v,.mov,.avi,.wmv,.mkv,.webm,.mpeg,.mpg,.3gp,.flv" onChange={(event) => { choose(event.target.files?.[0]); event.target.value = '' }} /></label>}

    {file && phase !== 'done' && <div className="youtube-file">
      <span className="youtube-file-name">{file.name}</span><span className="youtube-file-size">{formatBytes(file.size)}</span>
    </div>}

    {phase === 'ready' && file && <>
      {both && <div className="youtube-target" role="radiogroup" aria-label="Publicar em">
        <span className="youtube-target-label">Publicar em</span>
        <div className="youtube-target-options">
          {options.map(([value, label]) => <button key={value} type="button" role="radio" aria-checked={target === value} className={target === value ? 'is-active' : ''} disabled={started} onClick={() => setTarget(value)}>{value === 'ambos' ? <><Youtube size={13} /><Youtube size={13} /></> : <Youtube size={13} />}<span>{label}</span>{value === 'principal' && <small>principal</small>}</button>)}
        </div>
        {started && <small className="youtube-target-hint">Este envio já começou e continua nos mesmos canais.</small>}
      </div>}
      <label className="admin-field">Título no YouTube<input maxLength={100} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <p className="youtube-note youtube-terms">Ao enviar, você concorda com os <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">Termos de Serviço do YouTube</a>.</p>
      <details className="youtube-preview"><summary>Ver a descrição que vai junto no YouTube</summary><pre>{description}</pre></details>
      <p className="youtube-note">A descrição leva os dados do imóvel, o <strong>link da página dele no site</strong> e o contato da imobiliária (sem endereço exato nem dados do proprietário). O vídeo é enviado como <strong>público</strong> (aparece no canal e nas buscas do YouTube). Enquanto a auditoria do YouTube não for aprovada, o próprio YouTube deixa o vídeo <strong>privado</strong>.</p>
      <div className="youtube-actions">
        {propertySaved
          ? <button type="button" className="button button-dark" onClick={() => void (started ? send() : confirmAndSend())}><Upload size={14} /> {started ? 'Continuar envio' : targets.length > 1 ? 'Enviar para os dois canais' : 'Enviar para o YouTube'}</button>
          : <p className="youtube-note">O imóvel ainda não foi salvo. Clique em <strong>Salvar imóvel</strong> para iniciar o envio e vincular o vídeo automaticamente.</p>}
        {!started && <button type="button" className="button button-outline" onClick={reset}>Trocar arquivo</button>}
      </div>
    </>}

    {(phase === 'uploading' || phase === 'paused' || (phase === 'error' && file)) && <>
      <div className="youtube-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{ width: `${percent}%` }} /></div>
      <p className="youtube-note">{phase === 'uploading' ? `Enviando${step}… ${percent}% (${formatBytes(progress.sent)} de ${formatBytes(progress.total)}). Não feche esta página.` : phase === 'paused' ? `Pausado em ${percent}%${step}. O envio continua de onde parou.` : `Parou em ${percent}%${step}.`}</p>
      {sent.length > 0 && <p className="youtube-note"><Check size={13} /> Já publicado em {sent.map((video) => video.channelTitle).join(' e ')} (link adicionado ao campo).</p>}
      <div className="youtube-actions">
        {phase === 'uploading'
          ? <button type="button" className="button button-outline" onClick={() => controller.current?.abort()}><Pause size={14} /> Pausar</button>
          : <button type="button" className="button button-dark" onClick={() => void send()}><Play size={14} /> {phase === 'error' ? 'Tentar novamente' : 'Continuar envio'}</button>}
        <button type="button" className="button button-outline youtube-cancel" disabled={savingLink} onClick={() => void cancel()}><X size={14} /> Cancelar</button>
      </div>
    </>}

    {phase === 'done' && <div className="youtube-done">
      <div className="admin-alert success-alert"><Check size={14} /> {sent.length > 1 ? 'Vídeo enviado aos dois canais e os 2 links foram salvos no imóvel.' : 'Vídeo enviado e o link foi salvo no imóvel.'}</div>
      {sent.map((video) => <VideoProcessing key={video.videoId} video={video} showChannel={sent.length > 1} />)}
      <div className="youtube-actions"><button type="button" className="button button-dark" onClick={onComplete}>Concluir cadastro</button><button type="button" className="button button-outline" onClick={reset}>Enviar outro vídeo</button></div>
    </div>}

    {error && <div className="admin-alert error-alert" role="alert">{error}</div>}
  </div>
}
