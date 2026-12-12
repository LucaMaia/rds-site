/**
 * Distribuição dos imóveis em canais externos (primeiro: Instagram Reels pela API oficial da Meta).
 * - Canais: tabela publishing_channels (genérica; o YouTube é espelhado de youtube_channels).
 * - Conexão do Instagram: Edge Function instagram-auth. As credenciais nunca chegam ao navegador.
 * - Vídeo do Instagram: escolhido manualmente pelo usuário, enviado ao bucket privado instagram-videos
 *   (até 50 MB, limite do plano grátis) e apagado depois de publicado.
 * - Publicação e histórico: Edge Function property-publications, chamada só DEPOIS que o imóvel foi salvo.
 * Para voltar à versão anterior: git checkout versao-antes-instagram.
 *
 * INTEGRAÇÃO INSTAGRAM — DESATIVADA TEMPORARIAMENTE (12/12/2026): as funções só do Instagram estão comentadas
 * (blocos marcados abaixo). Continuam ativas as partes compartilhadas com o YouTube: canais, histórico,
 * página "Publicações" e registro dos vídeos do YouTube.
 */
import { supabase } from './supabase'
import type { PropertyPublication, PublishingChannel } from '../types'

// ===== INTEGRAÇÃO INSTAGRAM — DESATIVADA TEMPORARIAMENTE =====
// export const instagramMaxBytes = 50 * 1024 * 1024
// export const instagramMinSeconds = 3
// export const instagramMaxSeconds = 15 * 60
// export const instagramMaxWidth = 1920
// export const instagramCaptionMax = 2200
// const videoBucket = 'instagram-videos'
// const extensionTypes: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime' }
// ===== FIM: INTEGRAÇÃO INSTAGRAM — DESATIVADA TEMPORARIAMENTE =====

export class PublishingError extends Error {
  code: string
  constructor(message: string, code = 'error') {
    super(message)
    this.code = code
  }
}

function client() {
  if (!supabase) throw new PublishingError('Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para acessar o banco de dados.')
  return supabase
}

async function invoke<T>(name: 'instagram-auth' | 'property-publications', body: Record<string, unknown>, fallback: string): Promise<T> {
  const { data, error } = await client().functions.invoke(name, { body })
  if (!error) return data as T
  let message = ''
  let code = 'error'
  if ('context' in error && error.context instanceof Response) {
    if (error.context.status === 404 && !message) code = 'not_found'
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
  if (!message && code === 'not_found') message = `A função ${name} ainda não foi publicada no Supabase.`
  throw new PublishingError(message || fallback, code)
}

const missingTable = (message: string) => /(publishing_channels|property_publications)/.test(message) && /(not find|does not exist|schema cache)/i.test(message)

export async function getPublishingChannels(): Promise<PublishingChannel[]> {
  const { data, error } = await client().from('publishing_channels').select('*').order('platform').order('created_at')
  if (error) {
    if (missingTable(error.message)) return []
    throw new PublishingError(`Não foi possível ler os canais de publicação: ${error.message}`)
  }
  return (data ?? []) as PublishingChannel[]
}

export async function getPropertyPublications(propertyId: string): Promise<PropertyPublication[]> {
  const { data, error } = await client().from('property_publications').select('*').or(`property_id.eq.${propertyId},reserved_property_id.eq.${propertyId}`).order('requested_at', { ascending: false })
  if (error) {
    if (missingTable(error.message)) return []
    throw new PublishingError(`Não foi possível ler o histórico de publicações: ${error.message}`)
  }
  return (data ?? []) as PropertyPublication[]
}

// ===== INTEGRAÇÃO INSTAGRAM — DESATIVADA TEMPORARIAMENTE =====
// // ---------- Conexão do Instagram ----------
//
// export async function startInstagramConnection(): Promise<void> {
//   const { url } = await invoke<{ url: string }>('instagram-auth', { action: 'start' }, 'Não foi possível iniciar a conexão com o Instagram.')
//   window.location.assign(url)
// }
//
// export async function disconnectInstagram(): Promise<void> {
//   await invoke<{ ok: boolean }>('instagram-auth', { action: 'disconnect' }, 'Não foi possível desconectar o Instagram.')
// }
//
// export const instagramConnectionErrors: Record<string, string> = {
//   nao_configurado: 'A integração com o Instagram ainda não foi configurada no servidor (faltam as chaves do app da Meta).',
//   expirado: 'A tela de autorização ficou aberta por muito tempo. Clique em "Conectar" de novo.',
//   negado: 'A autorização foi cancelada na tela do Instagram.',
//   sem_permissao: 'A autorização não incluiu a permissão de publicar. Conecte de novo e aceite todas as permissões.',
//   nao_profissional: 'A conta autorizada não é profissional. No app do Instagram, mude para conta profissional (Empresa) e conecte de novo.',
//   meta: 'O Instagram não concluiu a conexão. Tente de novo em alguns minutos.',
// }
//
// // ---------- Vídeo do Instagram ----------
//
// export interface VideoCheck {
//   name: string
//   size: number
//   type: string
//   duration: number | null
//   width: number | null
//   height: number | null
//   errors: string[]
//   warnings: string[]
// }
//
// export function formatDuration(seconds: number): string {
//   const total = Math.round(seconds)
//   return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
// }
//
// function videoType(file: File): string {
//   const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
//   if (file.type === 'video/mp4' || file.type === 'video/quicktime') return file.type
//   return extensionTypes[extension] ?? file.type
// }
//
// function readMetadata(file: File): Promise<{ duration: number; width: number; height: number } | null> {
//   return new Promise((resolve) => {
//     const video = document.createElement('video')
//     const url = URL.createObjectURL(file)
//     const done = (value: { duration: number; width: number; height: number } | null) => {
//       window.clearTimeout(timer)
//       URL.revokeObjectURL(url)
//       video.removeAttribute('src')
//       resolve(value)
//     }
//     const timer = window.setTimeout(() => done(null), 15_000)
//     video.preload = 'metadata'
//     video.muted = true
//     video.onloadedmetadata = () => done(Number.isFinite(video.duration) ? { duration: video.duration, width: video.videoWidth, height: video.videoHeight } : null)
//     video.onerror = () => done(null)
//     video.src = url
//   })
// }
//
// /** Confere o arquivo contra as exigências da Meta para Reels (o que dá para conferir no navegador). */
// export async function inspectInstagramVideo(file: File): Promise<VideoCheck> {
//   const type = videoType(file)
//   const check: VideoCheck = { name: file.name, size: file.size, type, duration: null, width: null, height: null, errors: [], warnings: [] }
//   if (type !== 'video/mp4' && type !== 'video/quicktime') {
//     check.errors.push('Formato não aceito pelo Instagram. Use um vídeo MP4 ou MOV.')
//     return check
//   }
//   if (file.size > instagramMaxBytes) check.errors.push(`O vídeo tem ${formatSize(file.size)}; o limite é 50 MB (plano grátis do armazenamento). Exporte o vídeo em 1080p (no celular, no CapCut ou no editor que usar) para ficar menor.`)
//   if (file.size === 0) check.errors.push('O arquivo está vazio.')
//   const metadata = await readMetadata(file)
//   if (!metadata) {
//     check.warnings.push('O navegador não conseguiu ler a duração e a resolução deste vídeo (comum em vídeos HEVC/iPhone). Ele pode ser enviado, e a Meta confere ao processar.')
//     return check
//   }
//   check.duration = metadata.duration
//   check.width = metadata.width || null
//   check.height = metadata.height || null
//   if (metadata.duration < instagramMinSeconds) check.errors.push('O vídeo precisa ter pelo menos 3 segundos.')
//   if (metadata.duration > instagramMaxSeconds) check.errors.push('O vídeo pode ter no máximo 15 minutos.')
//   if (check.width && check.width > instagramMaxWidth) check.errors.push(`A largura do vídeo é ${check.width} px; o Instagram aceita até 1920 px. Exporte em 1080p.`)
//   if (check.width && check.height) {
//     const ratio = check.width / check.height
//     if (ratio < 0.01 || ratio > 10) check.errors.push('A proporção do vídeo não é aceita pelo Instagram.')
//     else if (Math.abs(ratio - 9 / 16) > 0.02) check.warnings.push(`O vídeo não é vertical 9:16 (${check.width}×${check.height}). Ele pode ser publicado, mas o Instagram pode mostrar com faixas ou cortado.`)
//   }
//   check.warnings.push('Codec (H.264/HEVC + áudio AAC) e quadros por segundo (23 a 60) não dá para conferir no navegador; se a Meta recusar, o motivo aparece no histórico.')
//   return check
// }
//
// export function formatSize(bytes: number): string {
//   return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
// }
//
// /** Envia o vídeo ao bucket privado (com progresso) e devolve o caminho dele. */
// export async function uploadInstagramVideo(file: File, propertyId: string, onProgress: (sent: number, total: number) => void, signal: AbortSignal): Promise<string> {
//   const { data } = await client().auth.getSession()
//   const token = data.session?.access_token
//   const baseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/, '')
//   const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
//   if (!token || !baseUrl || !anonKey) throw new PublishingError('Sua sessão expirou. Entre de novo para enviar o vídeo.')
//   const type = videoType(file)
//   const path = `${propertyId}/${crypto.randomUUID()}.${type === 'video/quicktime' ? 'mov' : 'mp4'}`
//   await new Promise<void>((resolve, reject) => {
//     const request = new XMLHttpRequest()
//     request.open('POST', `${baseUrl}/storage/v1/object/${videoBucket}/${path}`)
//     request.setRequestHeader('Authorization', `Bearer ${token}`)
//     request.setRequestHeader('apikey', anonKey)
//     request.setRequestHeader('Content-Type', type)
//     request.setRequestHeader('x-upsert', 'false')
//     request.upload.onprogress = (event) => onProgress(event.loaded, event.lengthComputable ? event.total : file.size)
//     request.onload = () => {
//       if (request.status >= 200 && request.status < 300) return resolve()
//       let message = ''
//       try { message = (JSON.parse(request.responseText) as { message?: string }).message ?? '' } catch { message = '' }
//       if (request.status === 413 || /exceeded the maximum/i.test(message)) reject(new PublishingError('O vídeo passa do limite de 50 MB. Exporte em 1080p para ficar menor.'))
//       else reject(new PublishingError(`Não foi possível enviar o vídeo (${message || `código ${request.status}`}).`))
//     }
//     request.onerror = () => reject(new PublishingError('A conexão caiu durante o envio do vídeo. Tente de novo.'))
//     request.onabort = () => reject(new DOMException('Envio cancelado.', 'AbortError'))
//     signal.addEventListener('abort', () => request.abort(), { once: true })
//     request.send(file)
//   })
//   return path
// }
//
// /** Apaga um vídeo enviado que não será mais usado (ex.: trocou de arquivo). */
// export async function removeInstagramVideo(path: string): Promise<void> {
//   await client().storage.from(videoBucket).remove([path])
// }
// ===== FIM: INTEGRAÇÃO INSTAGRAM — DESATIVADA TEMPORARIAMENTE =====

// ---------- Publicações ----------

// ===== INTEGRAÇÃO INSTAGRAM — DESATIVADA TEMPORARIAMENTE =====
// export interface InstagramRequest {
//   channelId: string
//   mediaPath: string
//   mediaName: string
//   mediaSize: number
//   mediaDuration: number | null
//   caption: string
// }
//
// export async function requestInstagramPublication(propertyId: string, request: InstagramRequest): Promise<PropertyPublication> {
//   const { publication } = await invoke<{ publication: PropertyPublication }>('property-publications', { action: 'solicitar', propertyId, ...request }, 'Não foi possível pedir a publicação no Instagram.')
//   return publication
// }
//
// export async function checkPublication(publicationId: string): Promise<PropertyPublication | null> {
//   const { publication } = await invoke<{ publication: PropertyPublication | null }>('property-publications', { action: 'verificar', publicationId }, 'Não foi possível consultar a publicação.')
//   return publication
// }
//
// export async function retryPublication(publicationId: string): Promise<PropertyPublication | null> {
//   const { publication } = await invoke<{ publication: PropertyPublication | null }>('property-publications', { action: 'tentar_novamente', publicationId }, 'Não foi possível tentar de novo.')
//   return publication
// }
// ===== FIM: INTEGRAÇÃO INSTAGRAM — DESATIVADA TEMPORARIAMENTE =====

/** Todas as publicações (página "Publicações"), da mais recente para a mais antiga. */
export async function getAllPublications(): Promise<PropertyPublication[]> {
  const { data, error } = await client().from('property_publications').select('*').order('requested_at', { ascending: false }).limit(500)
  if (error) {
    if (missingTable(error.message)) return []
    throw new PublishingError(`Não foi possível ler as publicações: ${error.message}`)
  }
  return (data ?? []) as PropertyPublication[]
}

/** Depois de salvar um imóvel novo: liga a ele as publicações feitas antes de salvar. */
export async function linkPublications(propertyId: string): Promise<void> {
  await invoke<{ ok: boolean }>('property-publications', { action: 'vincular', propertyId }, 'Não foi possível ligar as publicações ao imóvel.')
}

/** Registra no histórico os vídeos enviados ao YouTube no cadastro (não muda o fluxo do YouTube). */
export async function recordYouTubePublications(propertyId: string, videos: Array<{ channelId: string; url: string }>): Promise<void> {
  if (!videos.length) return
  await invoke<{ ok: boolean }>('property-publications', { action: 'registrar_youtube', propertyId, videos }, 'Não foi possível registrar o histórico do YouTube.')
}

export const publicationStatusNames: Record<PropertyPublication['status'], string> = {
  aguardando: 'Aguardando envio',
  processando: 'Aguardando processamento',
  publicada: 'Publicado',
  falha: 'Falhou',
}

// ===== INTEGRAÇÃO INSTAGRAM — DESATIVADA TEMPORARIAMENTE =====
// /** Regras de legenda da Meta: até 2.200 caracteres, 30 hashtags e 20 menções. */
// export function captionProblems(caption: string): string[] {
//   const problems: string[] = []
//   if (caption.length > instagramCaptionMax) problems.push(`A legenda tem ${caption.length} caracteres; o limite é 2.200.`)
//   const hashtags = caption.match(/(^|\s)#[^\s#]+/g)?.length ?? 0
//   if (hashtags > 30) problems.push(`A legenda tem ${hashtags} hashtags; o limite é 30.`)
//   const mentions = caption.match(/(^|\s)@[\w.]+/g)?.length ?? 0
//   if (mentions > 20) problems.push(`A legenda tem ${mentions} menções; o limite é 20.`)
//   return problems
// }
// ===== FIM: INTEGRAÇÃO INSTAGRAM — DESATIVADA TEMPORARIAMENTE =====

