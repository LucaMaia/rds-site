// Utilitários do Instagram (API do Instagram com login do Instagram — API oficial da Meta).
// Segredos (Supabase → Edge Functions → Secrets): INSTAGRAM_APP_ID, INSTAGRAM_APP_SECRET e
// INSTAGRAM_STATE_SECRET (se não existir, usa YOUTUBE_STATE_SECRET). Nada disso vai ao navegador.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

export const GRAPH_VERSION = Deno.env.get('INSTAGRAM_GRAPH_VERSION')?.trim() || 'v27.0'
export const GRAPH = `https://graph.instagram.com/${GRAPH_VERSION}`
export const INSTAGRAM_CHANNEL_NAME = 'RD&S Imóveis — Instagram Business'
export const VIDEO_BUCKET = 'instagram-videos'

export interface InstagramEnv {
  baseUrl: string
  serviceKey: string
  anonKey: string
  appId: string
  appSecret: string
  stateSecret: string
}

export function readInstagramEnv(): { env: InstagramEnv | null; meta: boolean; internal: boolean } {
  const baseUrl = Deno.env.get('SUPABASE_URL')?.replace(/\/+$/, '') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  const appId = Deno.env.get('INSTAGRAM_APP_ID')?.trim() ?? ''
  const appSecret = Deno.env.get('INSTAGRAM_APP_SECRET')?.trim() ?? ''
  const stateSecret = (Deno.env.get('INSTAGRAM_STATE_SECRET') ?? Deno.env.get('YOUTUBE_STATE_SECRET') ?? '').trim()
  const internal = Boolean(baseUrl && serviceKey && anonKey)
  const meta = Boolean(appId && appSecret && stateSecret.length >= 16)
  return { env: internal && meta ? { baseUrl, serviceKey, anonKey, appId, appSecret, stateSecret } : null, meta, internal }
}

/** Erro da Meta com o código original (190 = acesso expirado/revogado). */
export class MetaError extends Error {
  code: number
  subcode: number
  constructor(message: string, code = 0, subcode = 0) {
    super(message)
    this.code = code
    this.subcode = subcode
  }
  get reconnect(): boolean {
    return this.code === 190 || this.code === 102 || this.code === 10
  }
}

type MetaBody = { error?: { message?: string; code?: number; error_subcode?: number; error_user_msg?: string }; error_message?: string; code?: number } & Record<string, unknown>

export async function metaFetch(url: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) })
  const body = await response.json().catch(() => ({})) as MetaBody
  if (!response.ok || body.error) {
    // Graph API: { error: {...} }; login do Instagram (api.instagram.com): { error_type, code, error_message }
    const error = body.error ?? {}
    throw new MetaError(error.error_user_msg || error.message || body.error_message || `A Meta respondeu com o código ${response.status}.`, error.code ?? (typeof body.code === 'number' ? body.code : 0), error.error_subcode ?? 0)
  }
  return body
}

export function form(params: Record<string, string>): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params) }
}

export interface StoredCredential { channel_id: string; access_token: string; token_expires_at: string; refreshed_at: string }

/** Renova o acesso de 60 dias quando faltam menos de 15 dias (a Meta exige que ele tenha ao menos 24 h). */
export async function freshToken(db: SupabaseClient, credential: StoredCredential, force = false): Promise<string> {
  const expires = new Date(credential.token_expires_at).getTime()
  const age = Date.now() - new Date(credential.refreshed_at).getTime()
  if (expires <= Date.now()) throw new MetaError('O acesso ao Instagram expirou. Conecte a conta novamente em Configurações.', 190)
  const due = force || expires - Date.now() < 15 * 24 * 3600 * 1000
  if (!due || age < 24 * 3600 * 1000) return credential.access_token
  const body = await metaFetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(credential.access_token)}`)
  const token = typeof body.access_token === 'string' ? body.access_token : ''
  const seconds = typeof body.expires_in === 'number' ? body.expires_in : 60 * 24 * 3600
  if (!token) return credential.access_token
  const now = new Date()
  await db.from('publishing_channel_credentials').update({
    access_token: token,
    token_expires_at: new Date(now.getTime() + seconds * 1000).toISOString(),
    refreshed_at: now.toISOString(),
  }).eq('channel_id', credential.channel_id)
  return token
}

/** Regras de legenda da Meta: até 2.200 caracteres, 30 hashtags e 20 menções. */
export function captionProblem(caption: string): string {
  if (caption.length > 2200) return `A legenda tem ${caption.length} caracteres; o Instagram aceita até 2.200.`
  const hashtags = caption.match(/(^|\s)#[^\s#]+/g)?.length ?? 0
  if (hashtags > 30) return `A legenda tem ${hashtags} hashtags; o Instagram aceita até 30.`
  const mentions = caption.match(/(^|\s)@[\w.]+/g)?.length ?? 0
  if (mentions > 20) return `A legenda tem ${mentions} menções; o Instagram aceita até 20.`
  return ''
}
