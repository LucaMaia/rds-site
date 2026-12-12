// Conexão da conta profissional do Instagram (API do Instagram com login do Instagram).
// Até duas contas (como no YouTube): "principal" (RD&S Imóveis — Instagram Business) e "segundo".
//
// POST { action: 'start', slot? }          → (admin) devolve a URL da tela de autorização do Instagram.
// GET  ?code=…&state=…                     → retorno do Instagram: troca o código pelo acesso de 60 dias e guarda.
// POST { action: 'disconnect', channelId? } → (admin) apaga o acesso guardado e marca o canal como desconectado.
//
// URL de redirecionamento a cadastrar no app da Meta:
//   https://<projeto>.supabase.co/functions/v1/instagram-auth

import { createClient } from 'npm:@supabase/supabase-js@2'
import { adminUserId, allowedOrigins, corsFor, jsonResponder, signState, verifyState } from '../_shared/youtube.ts'
import { form, GRAPH, INSTAGRAM_CHANNEL_NAME, metaFetch, readInstagramEnv, type InstagramEnv } from '../_shared/instagram.ts'

const AUTHORIZE_URL = 'https://www.instagram.com/oauth/authorize'
const TOKEN_URL = 'https://api.instagram.com/oauth/access_token'
// manage_insights: estatísticas dos vídeos (painel de Métricas). Contas conectadas antes precisam clicar em "Reconectar".
const SCOPES = ['instagram_business_basic', 'instagram_business_content_publish', 'instagram_business_manage_insights']
const SECOND_CHANNEL_NAME = 'Instagram — segunda conta'
type Slot = 'principal' | 'segundo'
const STATE_TTL_MS = 15 * 60 * 1000

type StatePayload = { u: string; r: string; e: number; s?: Slot }

function siteUrl(): string {
  return (Deno.env.get('SITE_URL') ?? 'https://rds-site.vercel.app').replace(/\/+$/, '')
}

function redirectUri(baseUrl: string): string {
  return Deno.env.get('INSTAGRAM_REDIRECT_URI')?.trim() || `${baseUrl}/functions/v1/instagram-auth`
}

function db(env: InstagramEnv) {
  return createClient(env.baseUrl, env.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
}

function backToPanel(returnTo: string, result: 'conectado' | 'erro', reason = '', account = ''): Response {
  const url = new URL('/admin', returnTo)
  url.searchParams.set('view', 'settings')
  url.searchParams.set('instagram', result)
  if (reason) url.searchParams.set('motivo', reason)
  if (account) url.searchParams.set('conta', account)
  return new Response(null, { status: 302, headers: { Location: url.toString(), 'Cache-Control': 'no-store' } })
}

async function handleCallback(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams
  const { env } = readInstagramEnv()
  if (!env) return backToPanel(siteUrl(), 'erro', 'nao_configurado')
  const state = await verifyState<StatePayload>(env.stateSecret, params.get('state') ?? '')
  const returnTo = state && allowedOrigins().includes(state.r) ? state.r : siteUrl()
  if (!state || state.e < Date.now()) return backToPanel(returnTo, 'erro', 'expirado')
  if (params.get('error')) return backToPanel(returnTo, 'erro', params.get('error_reason') === 'user_denied' ? 'negado' : 'meta')
  const code = (params.get('code') ?? '').replace(/#_$/, '')
  if (!code) return backToPanel(returnTo, 'erro', 'meta')

  // 1. Código → acesso curto
  const short = await metaFetch(TOKEN_URL, form({ client_id: env.appId, client_secret: env.appSecret, grant_type: 'authorization_code', redirect_uri: redirectUri(env.baseUrl), code }))
  const shortData = Array.isArray(short.data) ? short.data[0] as Record<string, unknown> : short
  const shortToken = typeof shortData?.access_token === 'string' ? shortData.access_token : ''
  const permissions = Array.isArray(shortData?.permissions) ? shortData.permissions.join(',') : String(shortData?.permissions ?? '')
  if (!shortToken) return backToPanel(returnTo, 'erro', 'meta')
  if (permissions && !permissions.includes('instagram_business_content_publish')) return backToPanel(returnTo, 'erro', 'sem_permissao')

  // 2. Acesso curto → acesso de 60 dias (sempre no servidor, exige o segredo do app)
  const long = await metaFetch(`https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=${encodeURIComponent(env.appSecret)}&access_token=${encodeURIComponent(shortToken)}`)
  const token = typeof long.access_token === 'string' ? long.access_token : ''
  const seconds = typeof long.expires_in === 'number' ? long.expires_in : 60 * 24 * 3600
  if (!token) return backToPanel(returnTo, 'erro', 'meta')

  // 3. Qual conta foi autorizada
  const me = await metaFetch(`${GRAPH}/me?fields=user_id,username,account_type&access_token=${encodeURIComponent(token)}`)
  const accountId = String(me.user_id ?? me.id ?? '')
  const username = typeof me.username === 'string' ? me.username : ''
  if (!accountId) return backToPanel(returnTo, 'erro', 'meta')
  if (typeof me.account_type === 'string' && !['BUSINESS', 'MEDIA_CREATOR', 'CREATOR'].includes(me.account_type)) return backToPanel(returnTo, 'erro', 'nao_profissional')

  // 4. Linha do canal: a mesma conta reaproveita a sua linha; senão, a linha da posição escolhida
  //    (principal/segundo), mantendo o histórico mesmo se a conta daquela posição mudar.
  //    Linhas antigas, sem posição gravada, contam como "principal".
  const client = db(env)
  const slot: Slot = state.s === 'segundo' ? 'segundo' : 'principal'
  const rows = await client.from('publishing_channels').select('id, external_account_id, settings').eq('platform', 'instagram').order('created_at')
  if (rows.error) throw new Error(rows.error.message)
  const all = (rows.data ?? []) as Array<{ id: string; external_account_id: string | null; settings: { slot?: string } | null }>
  const sameAccount = all.find((row) => row.external_account_id === accountId)
  const sameSlot = all.find((row) => (row.settings?.slot ?? 'principal') === slot)
  const target = sameAccount ?? sameSlot
  const now = new Date()
  const keptSlot = sameAccount ? (sameAccount.settings?.slot ?? 'principal') : slot
  const channelFields = { external_account_id: accountId, account_name: username ? `@${username}` : accountId, status: 'conectado', settings: { connected_by: state.u, slot: keptSlot }, updated_at: now.toISOString() }
  let channelId = target?.id
  if (channelId) {
    const { error } = await client.from('publishing_channels').update(channelFields).eq('id', channelId)
    if (error) throw new Error(error.message)
  } else {
    const { data, error } = await client.from('publishing_channels').insert({ name: slot === 'segundo' ? SECOND_CHANNEL_NAME : INSTAGRAM_CHANNEL_NAME, platform: 'instagram', ...channelFields }).select('id').single()
    if (error) throw new Error(error.message)
    channelId = data.id as string
  }
  const { error } = await client.from('publishing_channel_credentials').upsert({
    channel_id: channelId,
    access_token: token,
    token_expires_at: new Date(now.getTime() + seconds * 1000).toISOString(),
    refreshed_at: now.toISOString(),
  }, { onConflict: 'channel_id' })
  if (error) throw new Error(error.message)
  return backToPanel(returnTo, 'conectado', '', username ? `@${username}` : '')
}

Deno.serve(async (request) => {
  if (request.method === 'GET') {
    try {
      return await handleCallback(request)
    } catch (reason) {
      console.error('instagram-auth: erro no retorno', reason instanceof Error ? reason.message : reason)
      return backToPanel(siteUrl(), 'erro', 'meta')
    }
  }

  const origin = request.headers.get('origin') ?? ''
  const corsHeaders = corsFor(origin)
  const json = jsonResponder(corsHeaders)
  if (request.method === 'OPTIONS') return new Response(null, { status: origin && !corsHeaders['Access-Control-Allow-Origin'] ? 403 : 204, headers: corsHeaders })
  if (request.method !== 'POST') return json({ error: 'Método não permitido.' }, 405)

  const { env, meta, internal } = readInstagramEnv()
  if (!internal) return json({ error: 'Função sem as variáveis internas do Supabase.' }, 503)
  if (!env || !meta) return json({ error: 'A integração com o Instagram ainda não foi configurada: faltam as chaves do app da Meta (INSTAGRAM_APP_ID e INSTAGRAM_APP_SECRET).', code: 'not_configured' }, 503)

  const userId = await adminUserId(env.baseUrl, env.anonKey, request.headers.get('authorization') ?? '')
  if (!userId) return json({ error: 'Apenas administradores podem conectar o Instagram.' }, 401)

  let action = ''
  let body: { action?: unknown; slot?: unknown; channelId?: unknown } = {}
  try {
    body = await request.json() as typeof body
    if (typeof body?.action === 'string') action = body.action
  } catch {
    action = ''
  }

  if (action === 'start') {
    const returnTo = allowedOrigins().includes(origin) ? origin : siteUrl()
    const state = await signState(env.stateSecret, { u: userId, r: returnTo, e: Date.now() + STATE_TTL_MS, n: crypto.randomUUID(), s: body.slot === 'segundo' ? 'segundo' : 'principal' })
    const url = new URL(AUTHORIZE_URL)
    url.searchParams.set('enable_fb_login', '0')
    url.searchParams.set('force_authentication', '1')
    url.searchParams.set('client_id', env.appId)
    url.searchParams.set('redirect_uri', redirectUri(env.baseUrl))
    url.searchParams.set('response_type', 'code')
    url.searchParams.set('scope', SCOPES.join(','))
    url.searchParams.set('state', state)
    return json({ url: url.toString() })
  }

  if (action === 'disconnect') {
    const client = db(env)
    const channelId = typeof body.channelId === 'string' ? body.channelId : ''
    let lookup = client.from('publishing_channels').select('id').eq('platform', 'instagram')
    if (channelId) lookup = lookup.eq('id', channelId)
    const channel = await lookup.order('created_at').limit(1).maybeSingle()
    if (!channel.data) return json({ error: 'Nenhuma conta do Instagram conectada.' }, 404)
    await client.from('publishing_channel_credentials').delete().eq('channel_id', channel.data.id)
    const { error } = await client.from('publishing_channels').update({ status: 'desconectado', updated_at: new Date().toISOString() }).eq('id', channel.data.id)
    if (error) return json({ error: `Não foi possível desconectar: ${error.message}` }, 500)
    return json({ ok: true })
  }

  return json({ error: 'Ação inválida.' }, 400)
})
