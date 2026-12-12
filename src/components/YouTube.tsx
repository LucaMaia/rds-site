import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertTriangle, Check, ChevronDown, Upload, X, Youtube } from 'lucide-react'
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

type Target = 'principal' | 'segundo' | 'ambos'
export type Sent = { channelId: string; channelTitle: string; videoId: string }

/** Vídeo escolhido no cadastro: só é enviado ao YouTube DEPOIS que o imóvel for salvo. */
export interface YouTubeJob { file: File; title: string; channels: YouTubeChannel[] }

/** Acompanha o processamento de um vídeo enviado (por até ~15 minutos). */
export function VideoProcessing({ video, showChannel }: { video: Sent; showChannel: boolean }) {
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
        } else setProcessing('O YouTube está processando o vídeo. O link já está no campo; pode salvar o imóvel normalmente.')
      } catch {
        if (active) setProcessing('Não foi possível consultar o processamento agora. O link já está no campo; pode salvar o imóvel normalmente.')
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

/** Seção 16 do cadastro: escolhe o vídeo, o(s) canal(is) e o título. O envio acontece ao salvar o imóvel. */
export function YouTubeUpload({ defaultTitle, description, value, onChange }: { defaultTitle: string; description: string; value: YouTubeJob | null; onChange: (job: YouTubeJob | null) => void }) {
  const [state] = useYouTubeChannels()
  const [file, setFile] = useState<File | null>(value?.file ?? null)
  const [title, setTitle] = useState(value?.title ?? '')
  const [target, setTarget] = useState<Target>('principal')
  const [error, setError] = useState('')

  const channels = state.loading ? [] : state.channels
  const principal = channels.find((channel) => channel.isDefault) ?? null
  const segundo = channels.find((channel) => !channel.isDefault) ?? null
  const both = Boolean(principal && segundo)
  const targets = (both
    ? target === 'ambos' ? [principal, segundo] : target === 'segundo' ? [segundo] : [principal]
    : [principal ?? segundo]).filter((channel): channel is YouTubeChannel => Boolean(channel))

  function choose(next: File | undefined) {
    if (!next) return
    const problem = validateVideoFile(next)
    setError(problem ?? '')
    if (problem) { setFile(null); return }
    setFile(next)
    setTitle(defaultTitle)
  }

  /** Explica o que vai acontecer e guarda a escolha; o envio só começa ao salvar o imóvel. */
  async function confirmChoice() {
    if (!file || !targets.length) return
    const many = targets.length > 1
    const finalTitle = title.trim() || defaultTitle
    const confirmed = await confirmAction({
      title: many ? 'Publicar este vídeo nos dois canais?' : 'Publicar este vídeo no YouTube?',
      tone: 'default',
      confirmLabel: 'Sim, publicar ao salvar',
      cancelLabel: 'Voltar',
      message: <div className="youtube-confirm">
        <p>O vídeo <strong>{file.name}</strong> ({formatBytes(file.size)}) será publicado {many ? <>nos canais <strong>{targets[0].channelTitle}</strong> e <strong>{targets[1].channelTitle}</strong></> : <>no canal <strong>{targets[0].channelTitle}</strong></>} com o título <strong>“{finalTitle}”</strong>.</p>
        <p className="youtube-confirm-label">Antes de confirmar, saiba que:</p>
        <ul>
          <li><strong>O envio só começa quando você salvar o imóvel.</strong> Depois de salvar, mantenha a página aberta até o envio terminar.</li>
          <li><strong>Não pode ser desfeito pelo site.</strong> Para apagar ou editar o vídeo, use o <strong>YouTube Studio</strong> do canal.</li>
          {many && <li>O arquivo é enviado <strong>duas vezes</strong>, um canal depois do outro, e conta <strong>2 envios</strong> no limite diário do YouTube.</li>}
          <li>O link do vídeo é guardado no imóvel automaticamente.</li>
          <li>O vídeo é enviado como <strong>público</strong>. Enquanto a auditoria do YouTube não for aprovada, o próprio YouTube o deixa <strong>privado</strong>.</li>
        </ul>
      </div>,
    })
    if (confirmed) onChange({ file, title: finalTitle, channels: targets })
  }

  function reset() {
    setFile(null); setError(''); onChange(null)
  }

  if (state.loading) return null
  if (!channels.length) return <div className="youtube-upload is-disabled"><Youtube size={16} aria-hidden="true" /><span>Para publicar vídeos no YouTube, um administrador precisa conectar um canal em <strong>Configurações → Canais do YouTube</strong>. Enquanto isso, cole o link acima normalmente.</span></div>

  const options: Array<[Target, string]> = both ? [['principal', principal!.channelTitle], ['segundo', segundo!.channelTitle], ['ambos', 'Os dois canais']] : []
  return <div className="youtube-upload">
    <div className="youtube-upload-head"><Youtube size={16} aria-hidden="true" /><div><strong>Publicar vídeo do computador no YouTube</strong><span>{both ? 'Escolha o canal (ou os dois) depois de selecionar o vídeo' : `Canal: ${targets[0]?.channelTitle ?? ''}`} · o envio acontece ao salvar o imóvel</span></div></div>

    {value ? <>
      <div className="youtube-file"><span className="youtube-file-name"><Check size={13} /> {value.file.name}</span><span className="youtube-file-size">{formatBytes(value.file.size)}</span></div>
      <div className="admin-alert success-alert"><Check size={14} /> Pronto. Será publicado em {value.channels.map((channel) => channel.channelTitle).join(' e ')} com o título “{value.title}” <strong>quando você salvar o imóvel</strong>.</div>
      <div className="youtube-actions"><button type="button" className="button button-outline youtube-cancel" onClick={reset}><X size={14} /> Remover vídeo</button></div>
    </> : <>
      {!file && <label className="button button-outline youtube-pick"><Upload size={14} /> Escolher vídeo<input type="file" accept="video/*,.mp4,.m4v,.mov,.avi,.wmv,.mkv,.webm,.mpeg,.mpg,.3gp,.flv" onChange={(event) => { choose(event.target.files?.[0]); event.target.value = '' }} /></label>}
      {file && <>
        <div className="youtube-file"><span className="youtube-file-name">{file.name}</span><span className="youtube-file-size">{formatBytes(file.size)}</span></div>
        {both && <div className="youtube-target" role="radiogroup" aria-label="Publicar em">
          <span className="youtube-target-label">Publicar em</span>
          <div className="youtube-target-options">
            {options.map(([option, label]) => <button key={option} type="button" role="radio" aria-checked={target === option} className={target === option ? 'is-active' : ''} onClick={() => setTarget(option)}>{option === 'ambos' ? <><Youtube size={13} /><Youtube size={13} /></> : <Youtube size={13} />}<span>{label}</span>{option === 'principal' && <small>principal</small>}</button>)}
          </div>
        </div>}
        <label className="admin-field">Título no YouTube<input maxLength={100} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <p className="youtube-note youtube-terms">Ao publicar, você concorda com os <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">Termos de Serviço do YouTube</a>.</p>
        <details className="youtube-preview"><summary>Ver a descrição que vai junto no YouTube</summary><pre>{description}</pre></details>
        <p className="youtube-note">A descrição leva os dados do imóvel, o <strong>link da página dele no site</strong> e o contato da imobiliária (sem endereço exato nem dados do proprietário).</p>
        <div className="youtube-actions">
          <button type="button" className="button button-dark" onClick={() => void confirmChoice()}><Check size={14} /> Confirmar vídeo</button>
          <button type="button" className="button button-outline" onClick={() => { setFile(null); setError('') }}>Trocar arquivo</button>
        </div>
      </>}
    </>}
    {error && <div className="admin-alert error-alert" role="alert">{error}</div>}
  </div>
}

/** Envia um vídeo a um canal (retoma sessão interrompida do mesmo arquivo) e devolve o id do vídeo. */
export async function sendVideoToChannel(file: File, title: string, description: string, channelId: string, signal: AbortSignal, onProgress: (sent: number, total: number) => void, retried = false): Promise<string> {
  try {
    const resume = Boolean(savedUploadSession(file, channelId))
    const uploadUrl = await openUploadSession(file, title, description, channelId)
    return await uploadVideoFile(file, uploadUrl, { channelId, signal, resume, onProgress })
  } catch (reason) {
    // Não deu para retomar a sessão: recomeça numa sessão nova (não duplica: o vídeo só é criado ao terminar).
    if (reason instanceof YouTubeError && reason.code === 'restart' && !retried) {
      forgetUploadSession(file, channelId)
      return sendVideoToChannel(file, title, description, channelId, signal, onProgress, true)
    }
    if (reason instanceof YouTubeError && (reason.code === 'expired' || reason.code === 'restart')) forgetUploadSession(file, channelId)
    throw reason
  }
}
