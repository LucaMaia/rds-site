// Envio dos vídeos DEPOIS que o imóvel foi salvo: YouTube (um ou dois canais) e Instagram (Reel).
// O imóvel já está salvo quando esta janela abre; uma falha aqui nunca desfaz o cadastro.
import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Check, Instagram, RefreshCw, Youtube } from 'lucide-react'
import { sendVideoToChannel, VideoProcessing, type YouTubeJob } from './YouTube'
import type { InstagramJob } from './Instagram'
import { addPropertyVideo, formatSize, recordYouTubePublications, requestInstagramPublication, uploadInstagramVideo } from '../lib/publishing'
import { youtubeWatchUrl } from '../lib/youtube'

type Status = 'pendente' | 'enviando' | 'concluido' | 'falha'
interface Item {
  key: string
  kind: 'youtube' | 'instagram'
  label: string
  channelId: string
  status: Status
  sent: number
  total: number
  message: string
  videoId?: string
  mediaPath?: string
}

export interface PublishJobs {
  propertyId: string
  youtube: { job: YouTubeJob; description: string } | null
  instagram: InstagramJob | null
  /** Quantos links de vídeo o imóvel já tem (o novo link entra depois deles). */
  videoCount: number
}

export function PublishAfterSave({ jobs, onDone }: { jobs: PublishJobs; onDone: () => void }) {
  const [items, setItems] = useState<Item[]>(() => [
    ...(jobs.youtube?.job.channels ?? []).map((channel): Item => ({ key: `yt-${channel.channelId}`, kind: 'youtube', label: `YouTube · ${channel.channelTitle}`, channelId: channel.channelId, status: 'pendente', sent: 0, total: jobs.youtube!.job.file.size, message: '' })),
    ...(jobs.instagram ? [{ key: 'ig', kind: 'instagram' as const, label: `Instagram · ${jobs.instagram.channelName}`, channelId: jobs.instagram.channelId, status: 'pendente' as Status, sent: 0, total: jobs.instagram.file.size, message: '' }] : []),
  ])
  const started = useRef(false)
  const order = useRef(jobs.videoCount)
  const controller = useRef<AbortController | null>(null)
  const running = items.some((item) => item.status === 'enviando' || item.status === 'pendente')

  const patch = (key: string, change: Partial<Item>) => setItems((current) => current.map((item) => item.key === key ? { ...item, ...change } : item))

  async function run(item: Item) {
    const abort = new AbortController()
    controller.current = abort
    patch(item.key, { status: 'enviando', message: '', sent: 0 })
    const progress = (sent: number, total: number) => patch(item.key, { sent, total })
    try {
      if (item.kind === 'youtube' && jobs.youtube) {
        const { job, description } = jobs.youtube
        const videoId = item.videoId ?? await sendVideoToChannel(job.file, job.title, description, item.channelId, abort.signal, progress)
        patch(item.key, { videoId })
        const url = youtubeWatchUrl(videoId)
        await addPropertyVideo(jobs.propertyId, url, order.current++)
        await recordYouTubePublications(jobs.propertyId, [{ channelId: item.channelId, url }]).catch(() => undefined)
        patch(item.key, { status: 'concluido', message: 'Vídeo enviado e link guardado no imóvel.' })
      } else if (item.kind === 'instagram' && jobs.instagram) {
        const job = jobs.instagram
        const mediaPath = item.mediaPath ?? await uploadInstagramVideo(job.file, jobs.propertyId, progress, abort.signal)
        patch(item.key, { mediaPath })
        await requestInstagramPublication(jobs.propertyId, { channelId: job.channelId, mediaPath, mediaName: job.file.name, mediaSize: job.file.size, mediaDuration: job.mediaDuration, caption: job.caption })
        patch(item.key, { status: 'concluido', message: 'Vídeo enviado. A Meta está processando o Reel; acompanhe em “Histórico de publicações” no imóvel.' })
      }
    } catch (reason) {
      const aborted = reason instanceof DOMException && reason.name === 'AbortError'
      patch(item.key, { status: 'falha', message: aborted ? 'Envio cancelado.' : reason instanceof Error ? reason.message : 'Não foi possível enviar.' })
    } finally {
      if (controller.current === abort) controller.current = null
    }
  }

  // Um envio de cada vez, na ordem (o ref evita enviar duas vezes no modo de desenvolvimento).
  useEffect(() => {
    if (started.current) return
    started.current = true
    void (async () => { for (const item of items) await run(item) })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Não deixa fechar a página no meio do envio.
  useEffect(() => {
    if (!running) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [running])

  const failed = items.some((item) => item.status === 'falha')
  return <div className="saving-overlay" role="dialog" aria-modal="true" aria-label="Publicando vídeos">
    <div className="saving-dialog publish-dialog">
      <span className={running ? 'saving-spinner' : 'publish-done-icon'} aria-hidden="true">{!running && (failed ? <AlertTriangle size={22} /> : <Check size={22} />)}</span>
      <strong>{running ? 'Imóvel salvo. Publicando o vídeo…' : failed ? 'Imóvel salvo, mas algum envio falhou' : 'Imóvel salvo e vídeo enviado!'}</strong>
      <p>{running ? 'Mantenha esta página aberta até terminar.' : failed ? 'O imóvel está salvo. Tente o envio de novo ou conclua para publicar depois.' : 'Tudo certo.'}</p>
      <ul className="publish-list">
        {items.map((item) => {
          const percent = item.total ? Math.floor((item.sent / item.total) * 100) : 0
          const Icon = item.kind === 'youtube' ? Youtube : Instagram
          return <li key={item.key} className={`publish-row is-${item.status}`}>
            <div className="publish-row-head"><Icon size={15} aria-hidden="true" /><strong>{item.label}</strong><span>{item.status === 'pendente' ? 'Na fila' : item.status === 'enviando' ? `${percent}%` : item.status === 'concluido' ? 'Concluído' : 'Falhou'}</span></div>
            {item.status === 'enviando' && <><div className="youtube-progress"><span style={{ width: `${percent}%` }} /></div><small>{formatSize(item.sent)} de {formatSize(item.total)}</small></>}
            {item.message && <small className={item.status === 'falha' ? 'publish-error' : ''}>{item.message}</small>}
            {item.status === 'concluido' && item.kind === 'youtube' && item.videoId && <VideoProcessing video={{ channelId: item.channelId, channelTitle: item.label, videoId: item.videoId }} showChannel={false} />}
            {item.status === 'falha' && !running && <button type="button" className="button button-outline publish-retry" onClick={() => void run(item)}><RefreshCw size={13} /> Tentar novamente</button>}
          </li>
        })}
      </ul>
      <div className="publish-actions">
        {running
          ? <button type="button" className="button button-outline youtube-cancel" onClick={() => controller.current?.abort()}>Cancelar envio atual</button>
          : <button type="button" className="button button-dark" onClick={onDone}>Concluir</button>}
      </div>
    </div>
  </div>
}
