/**
 * Métricas por perfil conectado (Instagram e YouTube). Tudo é lido do banco, que a Edge Function social-metrics
 * atualiza a cada 6 horas e pelo botão "Atualizar agora" (só do perfil escolhido). Cada consulta filtra por um
 * único perfil: a tela nunca mistura contas. Tokens e credenciais ficam só no servidor.
 */
import { supabase } from './supabase'
import type { PublishingChannel, PublishingPlatform, SocialChannelSync, SocialMediaItem } from '../types'

export interface SocialProfile { channel: PublishingChannel; slot: 'principal' | 'segundo'; sync: SocialChannelSync | null }

function client() {
  if (!supabase) throw new Error('Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para acessar o banco de dados.')
  return supabase
}

const missingTable = (message: string) => /social_|schema cache|does not exist/i.test(message)

/** Perfis conectados da plataforma (principal primeiro), com a situação da última atualização. */
export async function getSocialProfiles(platform: PublishingPlatform): Promise<SocialProfile[]> {
  const channels = await client().from('publishing_channels').select('*').eq('platform', platform).neq('status', 'desconectado').order('created_at')
  if (channels.error) throw new Error(`Não foi possível ler os perfis: ${channels.error.message}`)
  const list = (channels.data ?? []) as PublishingChannel[]
  if (!list.length) return []
  const sync = await client().from('social_channel_sync').select('*').in('channel_id', list.map((channel) => channel.id))
  if (sync.error && !missingTable(sync.error.message)) throw new Error(`Não foi possível ler a última atualização: ${sync.error.message}`)
  const bySync = new Map(((sync.data ?? []) as SocialChannelSync[]).map((row) => [row.channel_id, row]))
  return list
    .map((channel) => ({ channel, slot: ((channel.settings as { slot?: string } | null)?.slot === 'segundo' ? 'segundo' : 'principal') as SocialProfile['slot'], sync: bySync.get(channel.id) ?? null }))
    .sort((left, right) => Number(left.slot === 'segundo') - Number(right.slot === 'segundo'))
}

/** Vídeos de UM perfil. */
export async function getSocialItems(channelId: string): Promise<SocialMediaItem[]> {
  const { data, error } = await client().from('social_media_items').select('*').eq('channel_id', channelId).order('published_at', { ascending: false })
  if (error) {
    if (missingTable(error.message)) return []
    throw new Error(`Não foi possível ler os vídeos do perfil: ${error.message}`)
  }
  return (data ?? []) as SocialMediaItem[]
}

/** Só os ids dos vídeos dos canais do YouTube conectados (para separar os "vídeos de outros canais"; sem métricas). */
export async function getConnectedYouTubeVideoIds(): Promise<Set<string>> {
  const { data, error } = await client().from('social_media_items').select('external_id').eq('platform', 'youtube')
  if (error) return new Set()
  return new Set(((data ?? []) as Array<{ external_id: string }>).map((row) => row.external_id))
}

/** "Atualizar agora": busca nas APIs só o perfil escolhido (no máximo 1 vez por minuto por perfil). */
export async function syncSocialProfile(channelId: string): Promise<void> {
  const { error } = await client().functions.invoke('social-metrics', { body: { action: 'sincronizar', channelId } })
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
