// Instagram Reels: cartão de conexão (Configurações), escolha do vídeo no cadastro e histórico de publicações.
// Para voltar à versão anterior: git checkout versao-antes-instagram.
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertTriangle, Check, ChevronDown, ExternalLink, Instagram, RefreshCw, Upload, X, Youtube } from 'lucide-react'
import { confirmAction } from './ConfirmDialog'
import {
  captionProblems, checkPublication, disconnectInstagram, formatDuration, formatSize, getPropertyPublications, getPublishingChannels,
  inspectInstagramVideo, instagramConnectionErrors, publicationStatusNames, removeInstagramVideo, retryPublication, startInstagramConnection,
  uploadInstagramVideo, type InstagramRequest, type VideoCheck,
} from '../lib/publishing'
import type { PropertyPublication, PublishingChannel } from '../types'

type Load<T> = { loading: true } | { loading: false; data: T; error?: string }

function useChannels(): [Load<PublishingChannel[]>, () => void] {
  const [state, setState] = useState<Load<PublishingChannel[]>>({ loading: true })
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let active = true
    getPublishingChannels()
      .then((data) => { if (active) setState({ loading: false, data }) })
      .catch((reason: unknown) => { if (active) setState({ loading: false, data: [], error: reason instanceof Error ? reason.message : 'Não foi possível ler os canais.' }) })
    return () => { active = false }
  }, [version])
  return [state, () => setVersion((current) => current + 1)]
}

const channelStatusNames: Record<PublishingChannel['status'], string> = { conectado: 'Conectado', desconectado: 'Desconectado', expirado: 'Acesso expirado', erro: 'Com erro' }

/** Cartão em Configurações: conexão da conta do Instagram (um único canal nesta versão). */
export function InstagramChannelCard() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [state, reload] = useChannels()
  const [busy, setBusy] = useState<'connect' | 'disconnect' | null>(null)
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const result = searchParams.get('instagram')
  const [open, setOpen] = useState(Boolean(result))

  useEffect(() => {
    if (!result) return
    const reason = searchParams.get('motivo') ?? ''
    const account = searchParams.get('conta') ?? ''
    setMessage(result === 'conectado'
      ? { tone: 'success', text: `Instagram ${account ? `${account} ` : ''}conectado. No cadastro do imóvel, marque “Publicar no Instagram” para publicar um Reel.` }
      : { tone: 'error', text: instagramConnectionErrors[reason] ?? instagramConnectionErrors.meta })
    setOpen(true)
    const next = new URLSearchParams(searchParams)
    next.delete('instagram'); next.delete('motivo'); next.delete('conta')
    setSearchParams(next, { replace: true })
  }, [result, searchParams, setSearchParams])

  const channel = state.loading ? undefined : state.data.find((item) => item.platform === 'instagram')
  const connected = channel?.status === 'conectado'

  async function connect() {
    setBusy('connect'); setMessage(null)
    try {
      await startInstagramConnection()
    } catch (reason) {
      setMessage({ tone: 'error', text: reason instanceof Error ? reason.message : 'Não foi possível iniciar a conexão.' })
      setBusy(null)
    }
  }

  async function disconnect() {
    if (!channel) return
    const confirmed = await confirmAction({
      title: 'Desconectar o Instagram?',
      message: <><p>Você tem certeza que quer desconectar <strong>{channel.account_name ?? channel.name}</strong>?</p><p>Os Reels já publicados <strong>continuam no Instagram</strong>. Publicações que ainda estão em andamento vão falhar até a conta ser conectada de novo.</p></>,
      confirmLabel: 'Desconectar',
    })
    if (!confirmed) return
    setBusy('disconnect'); setMessage(null)
    try {
      await disconnectInstagram()
      setMessage({ tone: 'success', text: 'Instagram desconectado.' })
      reload()
    } catch (reason) {
      setMessage({ tone: 'error', text: reason instanceof Error ? reason.message : 'Não foi possível desconectar.' })
    } finally { setBusy(null) }
  }

  return <details className="admin-panel settings-form settings-accordion" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="panel-heading"><div><h2>Instagram</h2><p>Conta usada para publicar Reels dos imóveis. A publicação é sempre opcional, escolhida no cadastro.</p></div><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary>
    <div className="settings-accordion-body youtube-settings">
      <div className="youtube-slots instagram-slots">
        <div className={`youtube-slot${connected ? ' is-connected' : ''}`}>
          <span className="youtube-slot-label">{channel?.name ?? 'RD&S Imóveis — Instagram Business'}</span>
          <div className="youtube-slot-body">
            <span className={connected ? 'youtube-channel-icon instagram-icon is-on' : 'youtube-channel-icon'} aria-hidden="true"><Instagram size={20} /></span>
            <div className="youtube-channel-info">
              {state.loading ? <strong>Verificando…</strong> : channel
                ? <><strong className={connected ? '' : 'is-empty'}>{channel.account_name ?? 'Conta do Instagram'}</strong><span>{channelStatusNames[channel.status]}{connected ? ` · desde ${new Date(channel.updated_at).toLocaleDateString('pt-BR')}` : ' · conecte de novo para voltar a publicar'}</span></>
                : <><strong className="is-empty">Nenhuma conta</strong><span>Conecte a conta profissional do Instagram da imobiliária.</span></>}
            </div>
          </div>
          {!state.loading && <div className="youtube-slot-actions">
            {connected
              ? <><button type="button" className="button button-outline" disabled={Boolean(busy)} onClick={() => void connect()}>{busy === 'connect' ? 'Abrindo o Instagram…' : 'Reconectar'}</button><button type="button" className="button button-outline youtube-disconnect" disabled={Boolean(busy)} onClick={() => void disconnect()}>Desconectar</button></>
              : <button type="button" className="button button-dark" disabled={Boolean(busy)} onClick={() => void connect()}>{busy === 'connect' ? 'Abrindo o Instagram…' : 'Conectar Instagram'}</button>}
          </div>}
        </div>
      </div>
      {!state.loading && state.error && <div className="admin-alert error-alert">{state.error}</div>}
      {message && <div className={`admin-alert ${message.tone === 'success' ? 'success-alert' : 'error-alert'}`} role="status">{message.text}</div>}
      <p className="integration-notice">A publicação usa a API oficial da Meta. O acesso fica guardado só no servidor e é renovado sozinho (vale 60 dias e é renovado antes de vencer). Os vídeos ficam no armazenamento só até serem publicados e depois são apagados.</p>
    </div>
  </details>
}

type Phase = 'pick' | 'checking' | 'review' | 'uploading' | 'ready'

/** Seção de vídeos do cadastro: escolha do canal, do vídeo e da legenda para o Reel. */
export function InstagramPublisher({ propertyId, defaultCaption, value, onChange, onBusyChange }: {
  propertyId: string
  defaultCaption: string
  value: InstagramRequest | null
  onChange: (request: InstagramRequest | null) => void
  onBusyChange: (busy: boolean) => void
}) {
  const [channels] = useChannels()
  const [publications, setPublications] = useState<PropertyPublication[] | null>(null)
  const [channelId, setChannelId] = useState(value?.channelId ?? '')
  const [phase, setPhase] = useState<Phase>(value ? 'ready' : 'pick')
  const [file, setFile] = useState<File | null>(null)
  const [check, setCheck] = useState<VideoCheck | null>(null)
  const [caption, setCaption] = useState(value?.caption ?? defaultCaption)
  const [progress, setProgress] = useState({ sent: 0, total: 0 })
  const [error, setError] = useState('')
  const controller = useRef<AbortController | null>(null)

  useEffect(() => {
    let active = true
    getPropertyPublications(propertyId).then((data) => { if (active) setPublications(data) }).catch(() => { if (active) setPublications([]) })
    return () => { active = false }
  }, [propertyId])
  useEffect(() => () => controller.current?.abort(), [])
  useEffect(() => { onBusyChange(phase === 'uploading') }, [phase, onBusyChange])

  const instagram = channels.loading ? [] : channels.data.filter((channel) => channel.platform === 'instagram')
  const usable = instagram.filter((channel) => channel.status === 'conectado')
  const selected = usable.find((channel) => channel.id === channelId)
  const existing = selected && publications?.find((item) => item.channel_id === selected.id && item.status !== 'falha')
  const problems = captionProblems(caption)

  async function choose(next: File | undefined) {
    if (!next) return
    setError(''); setFile(next); setCheck(null); setPhase('checking')
    const result = await inspectInstagramVideo(next)
    setCheck(result)
    setPhase('review')
  }

  async function confirmAndUpload() {
    if (!file || !check || !selected || check.errors.length || problems.length) return
    const confirmed = await confirmAction({
      title: 'Usar este vídeo no Instagram?',
      tone: 'default',
      confirmLabel: 'Sim, usar este vídeo',
      cancelLabel: 'Voltar',
      message: <div className="youtube-confirm">
        <p>O vídeo <strong>{check.name}</strong> ({formatSize(check.size)}{check.duration ? ` · ${formatDuration(check.duration)}` : ''}) será publicado como Reel em <strong>{selected.account_name ?? selected.name}</strong>.</p>
        <ul>
          <li>O arquivo é enviado agora, mas <strong>a publicação só começa depois que você salvar o imóvel</strong>.</li>
          <li>Depois de publicado, o Reel fica no Instagram. Para apagar ou editar, use o app do Instagram.</li>
          <li>O vídeo é apagado do armazenamento do site assim que o Reel for publicado.</li>
        </ul>
      </div>,
    })
    if (!confirmed) return
    const abort = new AbortController()
    controller.current = abort
    setError(''); setProgress({ sent: 0, total: file.size }); setPhase('uploading')
    try {
      const mediaPath = await uploadInstagramVideo(file, propertyId, (sent, total) => setProgress({ sent, total }), abort.signal)
      onChange({ channelId: selected.id, mediaPath, mediaName: check.name, mediaSize: check.size, mediaDuration: check.duration, caption: caption.trim() })
      setPhase('ready')
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === 'AbortError') { setPhase('review'); return }
      setError(reason instanceof Error ? reason.message : 'Não foi possível enviar o vídeo.')
      setPhase('review')
    } finally {
      if (controller.current === abort) controller.current = null
    }
  }

  function changeCaption(next: string) {
    setCaption(next)
    if (value) onChange({ ...value, caption: next.trim() })
  }

  async function removeVideo() {
    controller.current?.abort()
    if (value) {
      await removeInstagramVideo(value.mediaPath).catch(() => undefined)
      onChange(null)
    }
    setFile(null); setCheck(null); setError(''); setPhase('pick')
  }

  if (channels.loading || publications === null) return <div className="youtube-upload instagram-upload is-disabled"><Instagram size={15} aria-hidden="true" /><span>Carregando o Instagram…</span></div>
  if (!usable.length) return <div className="youtube-upload instagram-upload is-disabled"><AlertTriangle size={15} aria-hidden="true" /><span>{instagram.length ? 'O acesso ao Instagram expirou ou foi desconectado.' : 'Nenhuma conta do Instagram conectada.'} Conecte em <strong>Configurações → Instagram</strong>. O imóvel pode ser salvo normalmente sem publicar.</span></div>

  const percent = progress.total ? Math.round((progress.sent / progress.total) * 100) : 0
  return <div className="youtube-upload instagram-upload">
    <div className="youtube-upload-head"><Instagram size={16} aria-hidden="true" /><div><strong>Publicar Reel no Instagram</strong><span>Vídeo escolhido do computador · MP4 ou MOV, até 50 MB, de 3 s a 15 min, vertical 9:16</span></div></div>

    <fieldset className="instagram-channels" disabled={phase === 'uploading' || phase === 'ready'}>
      <legend>1. Canal</legend>
      {usable.map((channel) => <label key={channel.id} className={channel.id === channelId ? 'property-option selected' : 'property-option'}><input type="radio" name="instagram-channel" checked={channel.id === channelId} onChange={() => setChannelId(channel.id)} />{channel.name}{channel.account_name ? ` (${channel.account_name})` : ''}</label>)}
    </fieldset>

    {selected && existing && <div className="admin-alert info-alert">Este imóvel já {existing.status === 'publicada' ? 'foi publicado' : 'tem uma publicação em andamento'} neste canal{existing.permalink ? <> (<a href={existing.permalink} target="_blank" rel="noreferrer">ver post</a>)</> : ''}. Para evitar duplicidade, não é possível publicar de novo.</div>}

    {selected && !existing && <>
      <div className="instagram-step"><span className="form-label">2. Vídeo</span>
        {phase === 'ready' && value
          ? <div className="youtube-file"><span className="youtube-file-name"><Check size={13} /> {value.mediaName}</span><span className="youtube-file-size">{formatSize(value.mediaSize)}{value.mediaDuration ? ` · ${formatDuration(value.mediaDuration)}` : ''}</span></div>
          : <label className="button button-outline youtube-pick"><Upload size={15} /> {file ? 'Escolher outro vídeo' : 'Escolher vídeo do computador'}<input type="file" accept="video/mp4,video/quicktime,.mp4,.mov,.m4v" disabled={phase === 'uploading' || phase === 'checking'} onChange={(event) => { void choose(event.target.files?.[0]); event.target.value = '' }} /></label>}
        {phase === 'checking' && <p className="youtube-note">Conferindo o vídeo…</p>}
        {check && phase !== 'ready' && <div className="instagram-file-info">
          <div className="youtube-file"><span className="youtube-file-name">{check.name}</span><span className="youtube-file-size">{formatSize(check.size)}</span></div>
          <p className="instagram-specs">{check.type === 'video/quicktime' ? 'MOV' : 'MP4'}{check.duration ? ` · ${formatDuration(check.duration)}` : ''}{check.width && check.height ? ` · ${check.width}×${check.height}` : ''}</p>
          {check.errors.map((item) => <p key={item} className="instagram-error"><X size={13} /> {item}</p>)}
          {check.warnings.map((item) => <p key={item} className="youtube-note"><AlertTriangle size={13} /> {item}</p>)}
        </div>}
      </div>

      <label className="admin-field instagram-caption">3. Legenda<textarea rows={7} value={caption} onChange={(event) => changeCaption(event.target.value)} disabled={phase === 'uploading'} />
        <span className="instagram-caption-meta">{caption.length}/2.200 caracteres · {caption.match(/(^|\s)#[^\s#]+/g)?.length ?? 0}/30 hashtags{caption !== defaultCaption && <> · <button type="button" className="link-button" onClick={() => changeCaption(defaultCaption)}>usar a legenda sugerida</button></>}</span>
      </label>
      {problems.map((item) => <p key={item} className="instagram-error"><X size={13} /> {item}</p>)}

      {phase === 'uploading' && <><div className="youtube-progress" aria-label="Progresso do envio"><span style={{ width: `${percent}%` }} /></div><p className="youtube-note">Enviando o vídeo… {percent}% ({formatSize(progress.sent)} de {formatSize(progress.total)}). Mantenha a página aberta.</p></>}
      {error && <div className="admin-alert error-alert">{error}</div>}
      {phase === 'ready' && <div className="admin-alert success-alert"><Check size={14} /> Vídeo pronto. O Reel será publicado quando você salvar o imóvel.</div>}

      <div className="youtube-actions">
        {phase === 'review' && check && <button type="button" className="button button-dark" disabled={Boolean(check.errors.length || problems.length)} onClick={() => void confirmAndUpload()}><Check size={15} /> 4. Confirmar vídeo</button>}
        {(phase === 'uploading' || phase === 'ready' || phase === 'review') && <button type="button" className="button button-outline youtube-cancel" onClick={() => void removeVideo()}><X size={15} /> {phase === 'uploading' ? 'Cancelar envio' : 'Remover vídeo'}</button>}
      </div>
    </>}
  </div>
}

/** Histórico de publicações do imóvel em todos os canais, com "Tentar novamente". */
export function PublicationHistory({ propertyId }: { propertyId: string }) {
  const [channels] = useChannels()
  const [items, setItems] = useState<PropertyPublication[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let active = true
    getPropertyPublications(propertyId)
      .then((data) => { if (active) { setItems(data); setError('') } })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Não foi possível ler o histórico.') })
    return () => { active = false }
  }, [propertyId, version])

  // Enquanto houver publicação em andamento, consulta a Meta a cada 20 s (o agendador também faz isso com a página fechada).
  const activeIds = (items ?? []).filter((item) => item.status === 'aguardando' || item.status === 'processando').map((item) => item.id).join(',')
  useEffect(() => {
    if (!activeIds) return
    const timer = window.setInterval(() => {
      void Promise.all(activeIds.split(',').map((id) => checkPublication(id).catch(() => null))).then(() => setVersion((current) => current + 1))
    }, 20_000)
    return () => window.clearInterval(timer)
  }, [activeIds])

  async function retry(item: PropertyPublication) {
    setBusy(item.id); setError('')
    try {
      await retryPublication(item.id)
      setVersion((current) => current + 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível tentar de novo.')
    } finally { setBusy('') }
  }

  if (items === null && !error) return null
  const list = items ?? []
  const byId = new Map((channels.loading ? [] : channels.data).map((channel) => [channel.id, channel]))
  return <div className="publication-history">
    <div className="publication-history-head"><h3>Histórico de publicações</h3><button type="button" className="link-button" onClick={() => setVersion((current) => current + 1)}><RefreshCw size={12} /> Atualizar</button></div>
    {error && <div className="admin-alert error-alert">{error}</div>}
    {!list.length ? <p className="youtube-note">Nenhuma publicação em canais externos ainda.</p> : <ul>
      {list.map((item) => {
        const channel = byId.get(item.channel_id)
        const Icon = channel?.platform === 'youtube' ? Youtube : Instagram
        return <li key={item.id} className={`publication-item is-${item.status}`}>
          <Icon size={16} aria-hidden="true" />
          <div className="publication-main">
            <strong>{channel?.name ?? 'Canal'}{channel?.account_name && channel.account_name !== channel.name ? <small> {channel.account_name}</small> : null}</strong>
            <span>{new Date(item.published_at ?? item.requested_at).toLocaleString('pt-BR')}{item.media_name ? ` · ${item.media_name}` : ''}</span>
            {item.error_message && item.status !== 'publicada' && <span className="publication-error">{item.error_message}</span>}
          </div>
          <span className={`publication-status is-${item.status}`}>{publicationStatusNames[item.status]}</span>
          <div className="publication-actions">
            {item.permalink && <a href={item.permalink} target="_blank" rel="noreferrer" className="link-button"><ExternalLink size={12} /> Ver</a>}
            {item.status === 'falha' && item.media_path && <button type="button" className="button button-outline" disabled={busy === item.id} onClick={() => void retry(item)}>{busy === item.id ? 'Tentando…' : 'Tentar novamente'}</button>}
          </div>
        </li>
      })}
    </ul>}
  </div>
}
