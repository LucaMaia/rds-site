/**
 * Métricas do YouTube: lidas do banco (youtube_video_metrics), atualizadas a cada 6 horas pela Edge Function
 * youtube-metrics e pelo botão "Atualizar agora". Leads: dados reais de property_interactions.
 */
import { supabase } from './supabase'

export interface YouTubeComment { author: string; avatar: string | null; text: string; published_at: string | null; likes: number }

export interface YouTubeVideoMetrics {
  video_id: string
  channel_title: string | null
  title: string | null
  thumbnail_url: string | null
  published_at: string | null
  duration_seconds: number | null
  privacy_status: string | null
  view_count: number | null
  like_count: number | null
  comment_count: number | null
  comments: YouTubeComment[]
  comments_note: string | null
  available: boolean
  error_message: string | null
  synced_at: string
}

export interface LeadEvent {
  id: string
  property_id: string | null
  interaction_type: string
  occurred_at: string
  interested_name: string | null
  visit_origin: string | null
}

function client() {
  if (!supabase) throw new Error('Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para acessar o banco de dados.')
  return supabase
}

export async function getYouTubeMetrics(): Promise<YouTubeVideoMetrics[]> {
  const { data, error } = await client().from('youtube_video_metrics').select('*')
  if (error) {
    if (/youtube_video_metrics/.test(error.message)) return []
    throw new Error(`Não foi possível ler as métricas do YouTube: ${error.message}`)
  }
  return (data ?? []) as unknown as YouTubeVideoMetrics[]
}

/** Leads reais: contatos recebidos pelo site e cliques no WhatsApp (o "e-mail enviado" é o aviso do mesmo contato, não conta de novo). */
export async function getLeadEvents(): Promise<LeadEvent[]> {
  const { data, error } = await client().from('property_interactions').select('id, property_id, interaction_type, occurred_at, interested_name, visit_origin').in('interaction_type', ['contact_received', 'whatsapp_click']).order('occurred_at', { ascending: false }).limit(5000)
  if (error) throw new Error(`Não foi possível ler os interessados: ${error.message}`)
  return (data ?? []) as unknown as LeadEvent[]
}

export async function syncYouTubeMetrics(): Promise<void> {
  const { error } = await client().functions.invoke('youtube-metrics', { body: { action: 'sincronizar' } })
  if (!error) return
  let message = ''
  if ('context' in error && error.context instanceof Response) {
    try {
      const parsed: unknown = await error.context.clone().json()
      if (parsed && typeof parsed === 'object' && 'error' in parsed && typeof parsed.error === 'string') message = parsed.error
    } catch { message = '' }
  }
  throw new Error(message || 'Não foi possível atualizar as métricas agora.')
}

/** Id do vídeo a partir dos formatos comuns de link do YouTube (mesma regra da Edge Function). */
export function youtubeVideoId(url: string): string | null {
  try {
    const parsed = new URL(url.trim())
    const host = parsed.hostname.replace(/^www\.|^m\./, '')
    let id = ''
    if (host === 'youtu.be') id = parsed.pathname.slice(1)
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      id = parsed.searchParams.get('v') ?? ''
      const match = parsed.pathname.match(/^\/(embed|shorts|live|v)\/([^/?#]+)/)
      if (!id && match) id = match[2]
    }
    id = id.split(/[/?&#]/)[0]
    return /^[\w-]{6,20}$/.test(id) ? id : null
  } catch {
    return null
  }
}
