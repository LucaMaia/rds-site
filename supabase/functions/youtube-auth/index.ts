// Conexão dos 2 canais da imobiliária no YouTube (OAuth 2.0): "principal" e "segundo".
// Em public.youtube_channels, is_default = true é o principal; false é o segundo.
//
// POST { action: 'start', slot }               → (admin) devolve a URL da tela "Permitir?" do Google
//                                                 para conectar (ou trocar) o canal daquela posição.
// GET  ?code=…&state=…                         → retorno do Google: troca o código pelo refresh token,
//                                                 descobre o canal e guarda na posição escolhida.
// POST { action: 'disconnect', channelId }     → (admin) remove o canal do sistema.
//
// URI de redirecionamento cadastrada no Google Cloud:
//   https://<projeto>.supabase.co/functions/v1/youtube-auth

import { adminUserId, allowedOrigins, corsFor, GOOGLE_TOKEN_URL, jsonResponder, readChannels, readEnv, serviceClient, signState, verifyState, YOUTUBE_API } from '../_shared/youtube.ts'

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke'
const SCOPES = ['https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.readonly']
const STATE_TTL_MS = 15 * 60 * 1000

type Slot = 'principal' | 'segundo'
type StatePayload = { u: string; r: string; e: number; s?: Slot }

function siteUrl(): string {
  return (Deno.env.get('SITE_URL') ?? 'https://rds-site.vercel.app').replace(/\/+$/, '')
}

function backToPanel(returnTo: string, result: 'conectado' | 'erro', reason = '', channel = ''): Response {
  const url = new URL('/admin', returnTo)
  url.searchParams.set('view', 'settings')
  url.searchParams.set('youtube', result)
  if (reason) url.searchParams.set('motivo', reason)
  if (channel) url.searchParams.set('canal', channel)
  return new Response(null, { status: 302, headers: { Location: url.toString(), 'Cache-Control': 'no-store' } })
}

function redirectUri(baseUrl: string): string {
  return Deno.env.get('YOUTUBE_REDIRECT_URI')?.trim() || `${baseUrl}/functions/v1/youtube-auth`
}

async function handleCallback(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams
  const { env } = readEnv()
  if (!env) return backToPanel(siteUrl(), 'erro', 'nao_configurado')

  const state = await verifyState<StatePayload>(env.stateSecret, params.get('state') ?? '')
  const returnTo = state && allowedReturn(state.r) ? state.r : siteUrl()
  if (!state || state.e < Date.now()) return backToPanel(returnTo, 'erro', 'expirado')
  if (params.get('error')) return backToPanel(returnTo, 'erro', params.get('error') === 'access_denied' ? 'negado' : 'google')
  const code = params.get('code')
  if (!code) return backToPanel(returnTo, 'erro', 'google')

  const tokenResponse = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: env.clientId, client_secret: env.clientSecret, redirect_uri: redirectUri(env.baseUrl), grant_type: 'authorization_code' }),
    signal: AbortSignal.timeout(20_000),
  })
  const tokens = await tokenResponse.json().catch(() => ({})) as { access_token?: string; refresh_token?: string; scope?: string }
  if (!tokenResponse.ok || !tokens.access_token) {
    console.error('youtube-auth: troca do código falhou', tokenResponse.status, JSON.stringify(tokens))
    return backToPanel(returnTo, 'erro', 'google')
  }
  if (!tokens.scope?.includes('youtube.upload')) return backToPanel(returnTo, 'erro', 'sem_permissao')
  if (!tokens.refresh_token) return backToPanel(returnTo, 'erro', 'sem_refresh')

  const channels = await fetch(`${YOUTUBE_API}/channels?part=snippet&mine=true`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
    signal: AbortSignal.timeout(20_000),
  })
  const channelBody = await channels.json().catch(() => ({})) as { items?: Array<{ id: string; snippet?: { title?: string } }> }
  const channel = channelBody.items?.[0]
  if (!channels.ok || !channel) return backToPanel(returnTo, 'erro', 'sem_canal')

  const db = serviceClient(env)
  const connected = await readChannels(db)
  const principal = state.s !== 'segundo'
  const title = channel.snippet?.title ?? 'Canal do YouTube'
  // O mesmo canal não pode ocupar as duas posições.
  const other = connected.find((item) => item.is_default !== principal)
  if (other?.channel_id === channel.id) return backToPanel(returnTo, 'erro', principal ? 'ja_segundo' : 'ja_principal')
  // Trocar o canal da posição: sai o anterior. Não revoga no Google, porque a revogação vale
  // para a conta inteira e poderia derrubar a autorização nova ou a do outro canal.
  const replaced = connected.filter((item) => item.is_default === principal && item.channel_id !== channel.id)
  if (replaced.length) {
    const removed = await db.from('youtube_channels').delete().in('channel_id', replaced.map((item) => item.channel_id))
    if (removed.error) {
      console.error('youtube-auth: falha ao trocar o canal', removed.error.message)
      return backToPanel(returnTo, 'erro', 'banco')
    }
  }
  const { error } = await db.from('youtube_channels').upsert({
    channel_id: channel.id,
    channel_title: title,
    refresh_token: tokens.refresh_token,
    is_default: principal,
    connected_by: state.u,
    connected_at: new Date().toISOString(),
  }, { onConflict: 'channel_id' })
  if (error) {
    console.error('youtube-auth: falha ao salvar o canal', error.message)
    return backToPanel(returnTo, 'erro', 'banco')
  }
  return backToPanel(returnTo, 'conectado', principal ? 'principal' : 'segundo', title)
}

function allowedReturn(origin: string): boolean {
  return allowedOrigins().includes(origin)
}

Deno.serve(async (request) => {
  if (request.method === 'GET') {
    try {
      return await handleCallback(request)
    } catch (reason) {
      console.error('youtube-auth: erro inesperado no retorno', reason)
      return backToPanel(siteUrl(), 'erro', 'google')
    }
  }

  const origin = request.headers.get('origin') ?? ''
  const corsHeaders = corsFor(origin)
  const json = jsonResponder(corsHeaders)
  if (request.method === 'OPTIONS') return new Response(null, { status: origin && !corsHeaders['Access-Control-Allow-Origin'] ? 403 : 204, headers: corsHeaders })
  if (request.method !== 'POST') return json({ error: 'Método não permitido.' }, 405)

  const { env, google, internal } = readEnv()
  if (!internal) return json({ error: 'Função sem as variáveis internas do Supabase.' }, 503)
  if (!env || !google) return json({ error: 'A integração com o YouTube ainda não foi configurada: faltam as chaves do Google (YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET e YOUTUBE_STATE_SECRET).', code: 'not_configured' }, 503)

  const userId = await adminUserId(env.baseUrl, env.anonKey, request.headers.get('authorization') ?? '')
  if (!userId) return json({ error: 'Apenas administradores podem conectar o canal do YouTube.' }, 401)

  let action = ''
  let channelId = ''
  let slot: Slot = 'principal'
  try {
    const body = await request.json() as { action?: unknown; channelId?: unknown; slot?: unknown }
    if (typeof body?.action === 'string') action = body.action
    if (typeof body?.channelId === 'string') channelId = body.channelId
    if (body?.slot === 'segundo') slot = 'segundo'
  } catch {
    action = ''
  }

  if (action === 'start') {
    const returnTo = allowedReturn(origin) ? origin : siteUrl()
    const state = await signState(env.stateSecret, { u: userId, r: returnTo, e: Date.now() + STATE_TTL_MS, s: slot, n: crypto.randomUUID() })
    const url = new URL(GOOGLE_AUTH_URL)
    url.searchParams.set('client_id', env.clientId)
    url.searchParams.set('redirect_uri', redirectUri(env.baseUrl))
    url.searchParams.set('response_type', 'code')
    url.searchParams.set('scope', SCOPES.join(' '))
    url.searchParams.set('access_type', 'offline')
    url.searchParams.set('prompt', 'consent select_account')
    url.searchParams.set('include_granted_scopes', 'true')
    url.searchParams.set('state', state)
    return json({ url: url.toString() })
  }

  if (action === 'disconnect') {
    const db = serviceClient(env)
    const channels = await readChannels(db)
    const channel = channels.find((item) => item.channel_id === channelId)
    if (!channel) return json({ error: 'Canal não encontrado. Atualize a página.' }, 404)
    const { error } = await db.from('youtube_channels').delete().eq('channel_id', channel.channel_id)
    if (error) return json({ error: `Não foi possível desconectar: ${error.message}` }, 500)
    // Só revoga no Google quando não sobra nenhum canal: os dois canais podem ser da mesma Conta Google,
    // e a revogação derrubaria o outro também.
    if (channels.length === 1) await fetch(`${GOOGLE_REVOKE_URL}?token=${encodeURIComponent(channel.refresh_token)}`, { method: 'POST', signal: AbortSignal.timeout(15_000) }).catch(() => undefined)
    return json({ ok: true })
  }

  return json({ error: 'Ação inválida.' }, 400)
})
