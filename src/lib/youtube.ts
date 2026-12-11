/**
 * Integração com os 2 canais da imobiliária no YouTube: o principal e o segundo.
 * No cadastro, cada vídeo vai para o principal, para o segundo ou para os dois.
 * - Conexão (uma vez por canal, por um administrador): Edge Function youtube-auth (OAuth 2.0).
 * - Envio: a Edge Function youtube-upload abre uma sessão retomável (videos.insert) e o navegador
 *   envia o arquivo em partes DIRETO para o Google. O vídeo nunca passa pelo Supabase.
 * Só o link (https://www.youtube.com/watch?v=ID) vai para o cadastro, no campo "Links de vídeo".
 */
import { supabase } from './supabase'

export const youtubeMaxBytes = 5 * 1024 ** 3
const chunkBytes = 16 * 1024 * 1024 // múltiplo de 256 KB, como o YouTube exige
const sessionMaxAgeMs = 6 * 24 * 60 * 60 * 1000 // a sessão do Google vale ~1 semana
const videoExtensions = ['mp4', 'm4v', 'mov', 'avi', 'wmv', 'mkv', 'webm', 'mpeg', 'mpg', '3gp', 'flv']
const extensionTypes: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', avi: 'video/x-msvideo', wmv: 'video/x-ms-wmv', mkv: 'video/x-matroska', webm: 'video/webm', mpeg: 'video/mpeg', mpg: 'video/mpeg', '3gp': 'video/3gpp', flv: 'video/x-flv' }

export class YouTubeError extends Error {
  code: string
  constructor(message: string, code = 'error') {
    super(message)
    this.code = code
  }
}

function client() {
  if (!supabase) throw new YouTubeError('Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para acessar o banco de dados.')
  return supabase
}

async function invoke<T>(name: 'youtube-auth' | 'youtube-upload', body: Record<string, unknown>, fallback: string): Promise<T> {
  const { data, error } = await client().functions.invoke(name, { body })
  if (!error) return data as T
  let message = ''
  let code = 'error'
  if ('context' in error && error.context instanceof Response) {
    if (error.context.status === 404) throw new YouTubeError(`A função ${name} ainda não foi publicada no Supabase.`)
    try {
      const parsed: unknown = await error.context.clone().json()
      if (parsed && typeof parsed === 'object') {
        if ('error' in parsed && typeof parsed.error === 'string') message = parsed.error
        if ('code' in parsed && typeof parsed.code === 'string') code = parsed.code
      }
    } catch {
      message = ''
    }
  }
  throw new YouTubeError(message || fallback, code)
}

/** isDefault = true: canal principal; false: segundo canal. */
export interface YouTubeChannel { channelId: string; channelTitle: string; isDefault: boolean; connectedAt: string }
export type YouTubeSlot = 'principal' | 'segundo'

/** Canais conectados, o principal primeiro. Lista vazia = nenhum canal. */
export async function getYouTubeChannels(): Promise<YouTubeChannel[]> {
  const { data, error } = await client().rpc('youtube_channels_status')
  if (error) {
    if (/youtube_channels_status/.test(error.message) && /(not find|does not exist)/i.test(error.message)) return []
    throw new YouTubeError(`Não foi possível ler os canais do YouTube: ${error.message}`)
  }
  return (data ?? []).map((row) => ({ channelId: row.channel_id, channelTitle: row.channel_title, isDefault: row.is_default, connectedAt: row.connected_at }))
}

/** Leva o administrador para a tela "Permitir?" do Google para conectar (ou trocar) o canal daquela posição. */
export async function startYouTubeConnection(slot: YouTubeSlot): Promise<void> {
  const { url } = await invoke<{ url: string }>('youtube-auth', { action: 'start', slot }, 'Não foi possível iniciar a conexão com o YouTube.')
  window.location.assign(url)
}

export async function disconnectYouTube(channelId: string): Promise<void> {
  await invoke('youtube-auth', { action: 'disconnect', channelId }, 'Não foi possível desconectar o canal do YouTube.')
}

export const youtubeConnectionErrors: Record<string, string> = {
  nao_configurado: 'As chaves do Google ainda não foram configuradas no Supabase (YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET e YOUTUBE_STATE_SECRET).',
  expirado: 'A tela de autorização ficou aberta tempo demais. Clique em “Conectar canal” de novo.',
  negado: 'A autorização foi cancelada na tela do Google. Para conectar, clique em “Permitir”.',
  sem_permissao: 'A permissão de envio de vídeos não foi concedida. Conecte de novo e marque todas as permissões pedidas.',
  sem_refresh: 'O Google não devolveu a autorização permanente. Remova o acesso “RDS Imóveis” em myaccount.google.com/permissions e conecte de novo.',
  sem_canal: 'A conta escolhida não tem canal do YouTube. Conecte de novo escolhendo a conta (ou o canal) oficial da imobiliária.',
  ja_principal: 'Esse canal já está conectado como canal principal. Para o segundo canal, escolha outra conta ou outro canal na tela do Google.',
  ja_segundo: 'Esse canal já está conectado como segundo canal. Para o canal principal, escolha outra conta ou outro canal na tela do Google.',
  banco: 'O Google autorizou, mas não foi possível salvar a conexão no banco. Tente novamente.',
  google: 'O Google não concluiu a autorização. Tente novamente.',
}

export function validateVideoFile(file: File): string | null {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (!file.type.startsWith('video/') && !videoExtensions.includes(extension)) return 'Esse arquivo não é um vídeo. Use MP4, MOV, AVI, WMV, MKV, WEBM ou MPEG.'
  if (!videoExtensions.includes(extension) && !/^video\/(mp4|quicktime|x-msvideo|x-ms-wmv|x-matroska|webm|mpeg|3gpp|x-flv)$/.test(file.type)) return 'Formato de vídeo não suportado. Use MP4, MOV, AVI, WMV, MKV, WEBM ou MPEG.'
  if (file.size === 0) return 'O arquivo está vazio.'
  if (file.size > youtubeMaxBytes) return `O vídeo tem ${formatBytes(file.size)}. O limite é 5 GB: comprima ou corte o vídeo antes de enviar.`
  return null
}

export function videoMimeType(file: File): string {
  if (file.type.startsWith('video/')) return file.type
  return extensionTypes[file.name.split('.').pop()?.toLowerCase() ?? ''] ?? 'video/mp4'
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} GB`
  return `${Math.max(1, Math.round(bytes / 1024 ** 2)).toLocaleString('pt-BR')} MB`
}

// Sessões em andamento ficam guardadas por arquivo: se a página fechar ou a internet cair,
// o mesmo arquivo continua de onde parou, na MESMA sessão (sem criar outro vídeo no canal).
// Uma sessão por canal: no envio para os dois canais, cada um retoma a sua.
type SavedSession = { uploadUrl: string; createdAt: number; title: string }
const sessionKey = (file: File, channelId: string) => `rds-youtube-upload:${channelId}:${file.name}:${file.size}:${file.lastModified}`

export function savedUploadSession(file: File, channelId: string): SavedSession | null {
  try {
    const saved = JSON.parse(localStorage.getItem(sessionKey(file, channelId)) ?? 'null') as SavedSession | null
    if (saved?.uploadUrl && Date.now() - saved.createdAt < sessionMaxAgeMs) return saved
    localStorage.removeItem(sessionKey(file, channelId))
  } catch {
    // localStorage indisponível: segue sem retomada
  }
  return null
}

function saveSession(file: File, channelId: string, session: SavedSession) {
  try { localStorage.setItem(sessionKey(file, channelId), JSON.stringify(session)) } catch { /* sem retomada */ }
}

export function forgetUploadSession(file: File, channelId: string) {
  try { localStorage.removeItem(sessionKey(file, channelId)) } catch { /* nada */ }
}

/** Abre (ou reaproveita) a sessão de envio do arquivo para o canal escolhido. */
export async function openUploadSession(file: File, title: string, description: string, channelId: string): Promise<string> {
  const saved = savedUploadSession(file, channelId)
  if (saved) return saved.uploadUrl
  const { uploadUrl } = await invoke<{ uploadUrl: string }>('youtube-upload', { action: 'start', title, description, fileSize: file.size, mimeType: videoMimeType(file), channelId }, 'Não foi possível iniciar o envio ao YouTube.')
  saveSession(file, channelId, { uploadUrl, createdAt: Date.now(), title })
  return uploadUrl
}

export interface VideoStatus { found: boolean; uploadStatus?: string | null; privacyStatus?: string | null; processingStatus?: string | null; failureReason?: string | null; rejectionReason?: string | null }

export function getYouTubeVideoStatus(videoId: string, channelId: string): Promise<VideoStatus> {
  return invoke<VideoStatus>('youtube-upload', { action: 'status', videoId, channelId }, 'Não foi possível consultar o vídeo no YouTube.')
}

export const youtubeWatchUrl = (videoId: string) => `https://www.youtube.com/watch?v=${videoId}`

type PutResult = { status: number; range: string | null; body: string }

function put(uploadUrl: string, headers: Record<string, string>, body: Blob | null, signal: AbortSignal, onProgress?: (loaded: number) => void): Promise<PutResult> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new DOMException('Envio pausado.', 'AbortError')); return }
    const request = new XMLHttpRequest()
    request.open('PUT', uploadUrl)
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value)
    if (onProgress) request.upload.onprogress = (event) => onProgress(event.loaded)
    request.onload = () => resolve({ status: request.status, range: request.getResponseHeader('Range'), body: request.responseText })
    request.onerror = () => resolve({ status: 0, range: null, body: '' })
    request.ontimeout = () => resolve({ status: 0, range: null, body: '' })
    const abort = () => request.abort()
    request.onabort = () => reject(new DOMException('Envio pausado.', 'AbortError'))
    signal.addEventListener('abort', abort, { once: true })
    request.onloadend = () => signal.removeEventListener('abort', abort)
    request.send(body)
  })
}

const nextOffset = (range: string | null) => {
  const match = range ? /bytes=\d+-(\d+)/.exec(range) : null
  return match ? Number(match[1]) + 1 : 0
}

function finished(result: PutResult): string | null {
  if (result.status !== 200 && result.status !== 201) return null
  try {
    const video = JSON.parse(result.body) as { id?: string }
    return video.id ?? null
  } catch {
    return null
  }
}

function failure(result: PutResult): YouTubeError {
  if (result.status === 404 || result.status === 410) return new YouTubeError('A sessão de envio expirou. Escolha o arquivo e envie de novo.', 'expired')
  if (result.status === 401 || result.status === 403) return new YouTubeError('O YouTube recusou o envio (permissão ou limite diário). Tente mais tarde ou reconecte o canal em Configurações.', 'forbidden')
  let detail = ''
  try { detail = (JSON.parse(result.body) as { error?: { message?: string } }).error?.message ?? '' } catch { detail = '' }
  return new YouTubeError(`O YouTube não aceitou o envio${detail ? `: ${detail}` : ` (código ${result.status})`}.`)
}

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  const timer = window.setTimeout(resolve, ms)
  signal.addEventListener('abort', () => { window.clearTimeout(timer); reject(new DOMException('Envio pausado.', 'AbortError')) }, { once: true })
})

/**
 * Envia o arquivo à sessão do Google em partes de 16 MB. Retoma sozinho após quedas de conexão
 * (pergunta ao Google quanto já chegou). Devolve o ID do vídeo criado no canal.
 */
export async function uploadVideoFile(file: File, uploadUrl: string, options: { channelId: string; signal: AbortSignal; onProgress: (sent: number, total: number) => void; resume?: boolean }): Promise<string> {
  const total = file.size
  const forget = () => forgetUploadSession(file, options.channelId)
  const { signal, onProgress } = options
  let offset = 0
  let failures = 0
  let confirmed = 0 // maior posição que o Google confirmou ter recebido
  let mismatches = 0

  const askOffset = async (): Promise<number | string> => {
    const result = await put(uploadUrl, { 'Content-Range': `bytes */${total}` }, null, signal)
    const videoId = finished(result)
    if (videoId) return videoId
    if (result.status === 308) {
      if (result.range) return nextOffset(result.range)
      // Sem o cabeçalho Range: ou nada chegou, ou o navegador não consegue ler a posição.
      if (confirmed > 0) throw new YouTubeError('Não foi possível saber onde o envio parou.', 'restart')
      return 0
    }
    if (result.status === 0 || result.status >= 500) throw new YouTubeError('Sem conexão com o YouTube.', 'network')
    throw failure(result)
  }

  if (options.resume) {
    const position = await askOffset()
    if (typeof position === 'string') return position
    offset = position
  }

  while (offset < total) {
    const end = Math.min(offset + chunkBytes, total) - 1
    onProgress(offset, total)
    const result = await put(uploadUrl, { 'Content-Range': `bytes ${offset}-${end}/${total}` }, file.slice(offset, end + 1), signal, (loaded) => onProgress(offset + loaded, total))
    const videoId = finished(result)
    if (videoId) {
      onProgress(total, total)
      forget()
      return videoId
    }
    if (result.status === 308) {
      offset = result.range ? nextOffset(result.range) : end + 1
      confirmed = offset
      failures = 0
      continue
    }
    if (result.status === 0 || result.status >= 500) {
      // Conexão caiu: antes de reenviar, pergunta ao Google quanto já chegou (insiste até responder).
      let position: number | string | null = null
      while (position === null) {
        failures += 1
        if (failures > 8) throw new YouTubeError('A conexão com o YouTube caiu várias vezes. Confira a internet e clique em “Continuar envio”.', 'network')
        await wait(Math.min(30_000, 1000 * 2 ** failures), signal)
        try {
          position = await askOffset()
        } catch (reason) {
          if (!(reason instanceof YouTubeError && reason.code === 'network')) throw reason
        }
      }
      if (typeof position === 'string') { forget(); onProgress(total, total); return position }
      offset = position
      continue
    }
    // Posição divergente (ex.: o navegador reenviou um pedaço sozinho): pergunta a posição certa e segue dela.
    if (result.status === 400 || result.status === 416) {
      mismatches += 1
      const position = await askOffset()
      if (typeof position === 'string') { forget(); onProgress(total, total); return position }
      if (position === offset || mismatches > 3) throw new YouTubeError('Não foi possível continuar o envio de onde parou.', 'restart')
      offset = position
      confirmed = Math.max(confirmed, position)
      continue
    }
    throw failure(result)
  }
  // Todos os bytes foram aceitos, mas a resposta final não veio: pergunta o resultado.
  const position = await askOffset()
  if (typeof position === 'string') { forget(); return position }
  throw new YouTubeError('O YouTube recebeu o arquivo, mas não confirmou a criação do vídeo. Clique em “Continuar envio”.', 'network')
}
