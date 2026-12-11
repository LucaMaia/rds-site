// Utilitários comuns das funções youtube-auth e youtube-upload.
// Segredos (Supabase → Edge Functions → Secrets): YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, YOUTUBE_STATE_SECRET.
// Nenhum desses valores (nem o refresh token) é devolvido ao navegador.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
export const YOUTUBE_API = 'https://www.googleapis.com/youtube/v3'

export function allowedOrigins(): string[] {
  return (Deno.env.get('ALLOWED_ORIGINS') ?? 'https://rds-site.vercel.app,http://localhost:5173,http://127.0.0.1:5173')
    .split(',').map((item) => item.trim()).filter(Boolean)
}

export function corsFor(origin: string): Record<string, string> {
  return allowedOrigins().includes(origin)
    ? {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        Vary: 'Origin',
      }
    : {}
}

export function jsonResponder(corsHeaders: Record<string, string>) {
  return (body: Record<string, unknown>, status = 200) => new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...corsHeaders },
  })
}

export interface Env {
  baseUrl: string
  serviceKey: string
  anonKey: string
  clientId: string
  clientSecret: string
  stateSecret: string
}

/** Lê as variáveis; `google` = false quando as chaves do Google ainda não foram configuradas. */
export function readEnv(): { env: Env | null; google: boolean; internal: boolean } {
  const baseUrl = Deno.env.get('SUPABASE_URL')?.replace(/\/+$/, '') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  const clientId = Deno.env.get('YOUTUBE_CLIENT_ID')?.trim() ?? ''
  const clientSecret = Deno.env.get('YOUTUBE_CLIENT_SECRET')?.trim() ?? ''
  const stateSecret = Deno.env.get('YOUTUBE_STATE_SECRET')?.trim() ?? ''
  const internal = Boolean(baseUrl && serviceKey && anonKey)
  const google = Boolean(clientId && clientSecret && stateSecret.length >= 16)
  return { env: internal && google ? { baseUrl, serviceKey, anonKey, clientId, clientSecret, stateSecret } : null, google, internal }
}

/** Confere se quem chamou é administrador logado e devolve o id do usuário. */
export async function adminUserId(baseUrl: string, anonKey: string, authorization: string): Promise<string | null> {
  if (!/^Bearer\s+\S+/i.test(authorization)) return null
  const headers = { apikey: anonKey, Authorization: authorization, 'Content-Type': 'application/json' }
  const [admin, user] = await Promise.all([
    fetch(`${baseUrl}/rest/v1/rpc/is_admin`, { method: 'POST', headers, body: '{}' }),
    fetch(`${baseUrl}/auth/v1/user`, { headers }),
  ])
  if (!admin.ok || (await admin.json()) !== true || !user.ok) return null
  const body = await user.json() as { id?: unknown }
  return typeof body.id === 'string' ? body.id : null
}

export function serviceClient(env: Env): SupabaseClient {
  return createClient(env.baseUrl, env.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
}

export interface Connection { channel_id: string; channel_title: string; refresh_token: string; is_default: boolean }

/** Máximo de canais conectados ao mesmo tempo. */
export const MAX_CHANNELS = 5

export async function readChannels(db: SupabaseClient): Promise<Connection[]> {
  const { data, error } = await db.from('youtube_channels').select('channel_id, channel_title, refresh_token, is_default').order('is_default', { ascending: false }).order('connected_at')
  if (error) throw new Error(`Não foi possível ler os canais do YouTube: ${error.message}`)
  return (data ?? []) as Connection[]
}

/** Canal pedido; sem pedido, o canal padrão (ou o primeiro conectado). */
export async function readChannel(db: SupabaseClient, channelId?: string): Promise<Connection | null> {
  const channels = await readChannels(db)
  if (channelId) return channels.find((channel) => channel.channel_id === channelId) ?? null
  return channels.find((channel) => channel.is_default) ?? channels[0] ?? null
}

export class ReconnectError extends Error {}

/** Gera um token de acesso (válido ~1 h) a partir do refresh token guardado. */
export async function accessToken(env: Env, refreshToken: string): Promise<string> {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.clientId, client_secret: env.clientSecret, refresh_token: refreshToken, grant_type: 'refresh_token' }),
    signal: AbortSignal.timeout(20_000),
  })
  const body = await response.json().catch(() => ({})) as { access_token?: string; error?: string }
  if (body.error === 'invalid_grant') throw new ReconnectError('A autorização do canal do YouTube expirou ou foi removida. Conecte o canal novamente em Configurações.')
  if (!response.ok || !body.access_token) throw new Error(`O Google recusou a renovação do acesso (${body.error ?? response.status}).`)
  return body.access_token
}

/** Mensagem amigável a partir do erro da API do YouTube. */
export async function youtubeError(response: Response, fallback: string): Promise<{ message: string; code: string }> {
  const body = await response.json().catch(() => null) as { error?: { message?: string; errors?: Array<{ reason?: string }> } } | null
  const reason = body?.error?.errors?.[0]?.reason ?? ''
  const messages: Record<string, string> = {
    quotaExceeded: 'O limite diário de envios do YouTube foi atingido. Tente novamente amanhã ou cole o link de um vídeo já publicado.',
    uploadLimitExceeded: 'O canal atingiu o limite de envios do YouTube por hoje. Tente novamente amanhã.',
    youtubeSignupRequired: 'A conta conectada ainda não tem um canal do YouTube criado.',
    forbidden: 'O canal conectado não permite esse envio. Confira se a conta autorizada é administradora do canal.',
    insufficientPermissions: 'A autorização do canal não inclui permissão de envio. Conecte o canal novamente.',
    authError: 'A autorização do canal do YouTube expirou. Conecte o canal novamente em Configurações.',
  }
  const code = reason === 'authError' || reason === 'insufficientPermissions' || response.status === 401 ? 'reconnect' : reason === 'quotaExceeded' || reason === 'uploadLimitExceeded' ? 'quota' : 'youtube'
  return { message: messages[reason] ?? `${fallback}${body?.error?.message ? ` (${body.error.message})` : ` (código ${response.status})`}`, code }
}

const encoder = new TextEncoder()
const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromBase64url = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0))

async function hmac(secret: string, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(data)))
}

/** "state" assinado do OAuth: impede que alguém de fora conecte outro canal ao sistema. */
export async function signState(secret: string, payload: Record<string, unknown>): Promise<string> {
  const data = base64url(encoder.encode(JSON.stringify(payload)))
  return `${data}.${base64url(await hmac(secret, data))}`
}

export async function verifyState<T>(secret: string, state: string): Promise<T | null> {
  const [data, signature] = state.split('.')
  if (!data || !signature) return null
  const expected = base64url(await hmac(secret, data))
  if (expected.length !== signature.length) return null
  let diff = 0
  for (let index = 0; index < expected.length; index++) diff |= expected.charCodeAt(index) ^ signature.charCodeAt(index)
  if (diff) return null
  try {
    return JSON.parse(new TextDecoder().decode(fromBase64url(data))) as T
  } catch {
    return null
  }
}
