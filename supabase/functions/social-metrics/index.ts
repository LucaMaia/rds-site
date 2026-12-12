// Métricas por perfil conectado (Instagram e YouTube), sempre com o acesso daquele perfil, sem misturar contas.
// O perfil é a linha de public.publishing_channels; o resultado vai para social_media_items (um por vídeo),
// social_media_metric_history (uma foto por dia) e social_channel_sync (última atualização e números da conta).
// A tela lê só do banco: trocar de perfil não chama as APIs.
//
// YouTube (YouTube Data API, permissão youtube.readonly já concedida): todos os vídeos enviados do canal,
//   visualizações, curtidas e comentários. Números da conta: inscritos, visualizações e nº de vídeos.
// Instagram (API do Instagram com login do Instagram): vídeos/Reels da conta; insights (permissão
//   instagram_business_manage_insights): visualizações, alcance, curtidas, comentários, compartilhamentos,
//   salvamentos e interações totais — só o que a Meta devolver. Números da conta: seguidores e publicações.
//
// POST { action: 'sincronizar', channelId? } → administrador (botão "Atualizar agora", só do perfil escolhido)
//   ou agendador (x-worker-secret, a cada 6 h, todos os perfis conectados).

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { accessToken, adminUserId, corsFor, jsonResponder, readChannel, readEnv, ReconnectError, YOUTUBE_API } from '../_shared/youtube.ts'
import { freshToken, GRAPH, MetaError, metaFetch, type StoredCredential } from '../_shared/instagram.ts'

const MAX_PAGES = 10 // até 500 vídeos por perfil e por atualização (limita o uso das APIs)
const MANUAL_COOLDOWN_MS = 60_000 // "Atualizar agora" no mesmo perfil, no máximo 1 vez por minuto
const INSTAGRAM_METRICS = ['views', 'reach', 'likes', 'comments', 'shares', 'saved', 'total_interactions']

type Channel = { id: string; platform: 'youtube' | 'instagram'; external_account_id: string | null; account_name: string | null; status: string }
type Item = { external_id: string; media_type: string | null; title: string | null; thumbnail_url: string | null; permalink: string | null; published_at: string | null; metrics: Record<string, number>; error_message: string | null }
type SyncResult = { items: Item[]; complete: boolean; account: Record<string, number>; status: 'ok' | 'parcial'; note: string | null }

class FriendlyError extends Error {}

const num = (value: unknown): number | null => {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN
  return Number.isFinite(parsed) ? parsed : null
}

// ---------- YouTube ----------
type YtError = { error?: { message?: string; errors?: Array<{ reason?: string }> } }
async function youtubeGet<T>(path: string, token: string): Promise<T> {
  const response = await fetch(`${YOUTUBE_API}/${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) })
  const body = await response.json().catch(() => ({})) as T & YtError
  if (!response.ok) {
    const reason = body.error?.errors?.[0]?.reason ?? ''
    if (reason === 'quotaExceeded') throw new FriendlyError('O limite diário da API do YouTube foi atingido. As métricas serão atualizadas amanhã.')
    if (response.status === 401 || reason === 'authError' || reason === 'insufficientPermissions') throw new ReconnectError('A autorização do canal do YouTube expirou ou não permite leitura. Conecte o canal novamente em Configurações.')
    throw new FriendlyError(`O YouTube recusou a consulta (${body.error?.message ?? response.status}).`)
  }
  return body
}

async function syncYouTube(channel: Channel): Promise<SyncResult> {
  const { env, google } = readEnv()
  if (!env || !google) throw new FriendlyError('A integração com o YouTube não está configurada no servidor.')
  const db = createClient(env.baseUrl, env.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  // Sempre o canal exato deste perfil (sem identificador, nunca cair no canal padrão: misturaria contas).
  if (!channel.external_account_id) throw new FriendlyError('Perfil do YouTube sem identificação do canal. Conecte o canal novamente em Configurações.')
  const connection = await readChannel(db, channel.external_account_id)
  if (!connection) throw new ReconnectError('Este canal não está mais conectado. Conecte-o em Configurações → Canais do YouTube.')
  const token = await accessToken(env, connection.refresh_token)

  type ChannelInfo = { items?: Array<{ contentDetails?: { relatedPlaylists?: { uploads?: string } }; statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean; viewCount?: string; videoCount?: string } }> }
  const info = await youtubeGet<ChannelInfo>(`channels?part=contentDetails,statistics&id=${encodeURIComponent(connection.channel_id)}`, token)
  const meta = info.items?.[0]
  const uploads = meta?.contentDetails?.relatedPlaylists?.uploads
  if (!uploads) throw new FriendlyError('O YouTube não devolveu a lista de vídeos deste canal.')
  const account: Record<string, number> = {}
  const views = num(meta?.statistics?.viewCount), videos = num(meta?.statistics?.videoCount), subscribers = meta?.statistics?.hiddenSubscriberCount ? null : num(meta?.statistics?.subscriberCount)
  if (subscribers !== null) account.subscribers = subscribers
  if (views !== null) account.views = views
  if (videos !== null) account.videos = videos

  // Todos os vídeos enviados (playlist "uploads"), em páginas de 50.
  const ids: string[] = []
  let pageToken = '', complete = true
  for (let page = 0; ; page++) {
    if (page >= MAX_PAGES) { complete = false; break }
    const list = await youtubeGet<{ items?: Array<{ contentDetails?: { videoId?: string } }>; nextPageToken?: string }>(`playlistItems?part=contentDetails&maxResults=50&playlistId=${encodeURIComponent(uploads)}${pageToken ? `&pageToken=${pageToken}` : ''}`, token)
    for (const entry of list.items ?? []) if (entry.contentDetails?.videoId) ids.push(entry.contentDetails.videoId)
    if (!list.nextPageToken) break
    pageToken = list.nextPageToken
  }

  type Video = { id: string; snippet?: { title?: string; publishedAt?: string; thumbnails?: Record<string, { url?: string }> }; statistics?: { viewCount?: string; likeCount?: string; commentCount?: string }; status?: { privacyStatus?: string } }
  const items: Item[] = []
  for (let index = 0; index < ids.length; index += 50) {
    const batch = await youtubeGet<{ items?: Video[] }>(`videos?part=snippet,statistics,status&maxResults=50&id=${ids.slice(index, index + 50).join(',')}`, token)
    for (const video of batch.items ?? []) {
      const metrics: Record<string, number> = {}
      const missing: string[] = []
      for (const [key, value] of [['views', video.statistics?.viewCount], ['likes', video.statistics?.likeCount], ['comments', video.statistics?.commentCount]] as const) {
        const parsed = num(value)
        if (parsed === null) missing.push(key === 'views' ? 'visualizações' : key === 'likes' ? 'curtidas (ocultas pelo canal)' : 'comentários (desativados)')
        else metrics[key] = parsed
      }
      const thumbs = video.snippet?.thumbnails ?? {}
      items.push({
        external_id: video.id,
        media_type: video.status?.privacyStatus ?? null, // YouTube: situação do vídeo (public, unlisted, private)
        title: video.snippet?.title ?? null,
        thumbnail_url: thumbs.medium?.url ?? thumbs.high?.url ?? thumbs.default?.url ?? null,
        permalink: `https://www.youtube.com/watch?v=${video.id}`,
        published_at: video.snippet?.publishedAt ?? null,
        metrics,
        error_message: missing.length ? `Indisponível pela API: ${missing.join(', ')}.` : null,
      })
    }
  }
  return { items, complete, account, status: 'ok', note: complete ? null : `Mostrando os ${ids.length} vídeos mais recentes do canal.` }
}

// ---------- Instagram ----------
function insightValue(entry: { values?: Array<{ value?: unknown }>; total_value?: { value?: unknown } }): number | null {
  return num(entry.total_value?.value ?? entry.values?.[0]?.value)
}

async function syncInstagram(db: SupabaseClient, channel: Channel): Promise<SyncResult> {
  const credential = await db.from('publishing_channel_credentials').select('*').eq('channel_id', channel.id).maybeSingle()
  if (!credential.data) throw new ReconnectError('A conta do Instagram não está conectada. Conecte em Configurações → Instagram.')
  const token = await freshToken(db, credential.data as StoredCredential)
  const auth = `access_token=${encodeURIComponent(token)}`

  const me = await metaFetch(`${GRAPH}/me?fields=user_id,username,followers_count,media_count&${auth}`)
  const account: Record<string, number> = {}
  const followers = num(me.followers_count), mediaCount = num(me.media_count)
  if (followers !== null) account.followers = followers
  if (mediaCount !== null) account.posts = mediaCount

  type Media = { id: string; caption?: string; media_type?: string; media_product_type?: string; thumbnail_url?: string; permalink?: string; timestamp?: string; like_count?: number; comments_count?: number }
  const media: Media[] = []
  let next: string | null = `${GRAPH}/me/media?fields=id,caption,media_type,media_product_type,thumbnail_url,permalink,timestamp,like_count,comments_count&limit=50&${auth}`
  let complete = true
  for (let page = 0; next; page++) {
    if (page >= MAX_PAGES) { complete = false; break }
    const body = await metaFetch(next) as { data?: Media[]; paging?: { next?: string } }
    media.push(...(body.data ?? []))
    next = body.paging?.next ?? null
  }

  // Só vídeos (Reels e vídeos do feed). Métricas que a Meta não fornece para um formato são lembradas e não pedidas de novo.
  const unsupported = new Map<string, Set<string>>()
  let insightsBlocked = ''
  const items: Item[] = []
  for (const video of media.filter((entry) => entry.media_type === 'VIDEO')) {
    const product = video.media_product_type ?? 'FEED'
    const skip = unsupported.get(product) ?? new Set<string>()
    unsupported.set(product, skip)
    const metrics: Record<string, number> = {}
    // Contagens básicas que vêm junto com a lista (servem de reserva se os insights não vierem).
    if (typeof video.like_count === 'number') metrics.likes = video.like_count
    if (typeof video.comments_count === 'number') metrics.comments = video.comments_count
    let note: string | null = null
    if (!insightsBlocked) {
      const wanted = INSTAGRAM_METRICS.filter((metric) => !skip.has(metric))
      const read = async (names: string[]) => (await metaFetch(`${GRAPH}/${video.id}/insights?metric=${names.join(',')}&${auth}`) as { data?: Array<{ name: string; values?: Array<{ value?: unknown }>; total_value?: { value?: unknown } }> }).data ?? []
      try {
        for (const entry of await read(wanted)) { const value = insightValue(entry); if (value !== null) metrics[entry.name] = value }
      } catch (reason) {
        if (reason instanceof MetaError && reason.code === 10) {
          insightsBlocked = 'A conexão não inclui a permissão de estatísticas do Instagram. Clique em "Reconectar" em Configurações → Instagram para liberar alcance, compartilhamentos e salvamentos.'
        } else if (reason instanceof MetaError && reason.code === 190) {
          throw reason
        } else {
          // Algum indicador não existe para este formato: pede um por um e guarda os que funcionam.
          for (const metric of wanted) {
            try {
              for (const entry of await read([metric])) { const value = insightValue(entry); if (value !== null) metrics[entry.name] = value }
            } catch (single) {
              if (single instanceof MetaError && single.code === 190) throw single
              skip.add(metric)
            }
          }
        }
      }
      const absent = INSTAGRAM_METRICS.filter((metric) => metrics[metric] === undefined)
      if (absent.length && !insightsBlocked) note = `Indicadores não fornecidos pela Meta para este vídeo: ${absent.length}.`
    }
    items.push({
      external_id: video.id,
      media_type: product,
      title: video.caption ?? null,
      thumbnail_url: video.thumbnail_url ?? null,
      permalink: video.permalink ?? null,
      published_at: video.timestamp ?? null,
      metrics,
      error_message: note,
    })
  }
  const notes = [insightsBlocked, complete ? '' : `Mostrando os ${media.length} conteúdos mais recentes da conta.`].filter(Boolean)
  return { items, complete, account, status: insightsBlocked ? 'parcial' : 'ok', note: notes.join(' ') || null }
}

// ---------- Gravação ----------
async function store(db: SupabaseClient, channel: Channel, result: SyncResult): Promise<number> {
  const now = new Date().toISOString()
  const rows = result.items.map((item) => ({ ...item, platform: channel.platform, channel_id: channel.id, synced_at: now }))
  const saved: Array<{ id: string; external_id: string }> = []
  for (let index = 0; index < rows.length; index += 200) {
    const { data, error } = await db.from('social_media_items').upsert(rows.slice(index, index + 200), { onConflict: 'platform,external_id' }).select('id, external_id')
    if (error) throw new Error(`Não foi possível gravar os vídeos: ${error.message}`)
    saved.push(...(data ?? []))
  }
  // Histórico do dia (uma foto por vídeo por dia; atualizar de novo no mesmo dia só substitui).
  const byExternal = new Map(result.items.map((item) => [item.external_id, item.metrics]))
  const history = saved.map((row) => ({ item_id: row.id, captured_on: now.slice(0, 10), metrics: byExternal.get(row.external_id) ?? {} }))
  for (let index = 0; index < history.length; index += 500) {
    const { error } = await db.from('social_media_metric_history').upsert(history.slice(index, index + 500), { onConflict: 'item_id,captured_on' })
    if (error) throw new Error(`Não foi possível gravar o histórico: ${error.message}`)
  }
  // Vídeos apagados na plataforma saem da lista (só quando a lista veio completa).
  if (result.complete) {
    const keep = new Set(result.items.map((item) => item.external_id))
    const current = await db.from('social_media_items').select('id, external_id').eq('channel_id', channel.id)
    const stale = (current.data ?? []).filter((row) => !keep.has(row.external_id as string)).map((row) => row.id as string)
    for (let index = 0; index < stale.length; index += 100) await db.from('social_media_items').delete().in('id', stale.slice(index, index + 100))
  }
  await db.from('social_channel_sync').upsert({ channel_id: channel.id, synced_at: now, status: result.status, error_message: result.note, account_metrics: result.account }, { onConflict: 'channel_id' })
  return saved.length
}

async function syncChannel(db: SupabaseClient, channel: Channel): Promise<{ channelId: string; status: string; items?: number; error?: string }> {
  try {
    const result = channel.platform === 'youtube' ? await syncYouTube(channel) : await syncInstagram(db, channel)
    return { channelId: channel.id, status: result.status, items: await store(db, channel, result) }
  } catch (reason) {
    const message = reason instanceof ReconnectError || reason instanceof FriendlyError ? reason.message
      : reason instanceof MetaError ? (reason.code === 190 ? 'O acesso ao Instagram expirou ou foi removido. Conecte a conta novamente em Configurações.' : `A Meta recusou a consulta: ${reason.message}`)
        : reason instanceof Error ? reason.message : 'Falha desconhecida.'
    console.error('social-metrics', channel.platform, channel.id, message)
    // Guarda o erro sem apagar os números anteriores (a tela continua mostrando a última atualização boa).
    await db.from('social_channel_sync').upsert({ channel_id: channel.id, status: 'erro', error_message: message }, { onConflict: 'channel_id' })
    return { channelId: channel.id, status: 'erro', error: message }
  }
}

Deno.serve(async (request) => {
  const origin = request.headers.get('origin') ?? ''
  const corsHeaders = corsFor(origin)
  const json = jsonResponder(corsHeaders)
  if (request.method === 'OPTIONS') return new Response(null, { status: origin && !corsHeaders['Access-Control-Allow-Origin'] ? 403 : 204, headers: corsHeaders })
  if (request.method !== 'POST') return json({ error: 'Método não permitido.' }, 405)

  const baseUrl = Deno.env.get('SUPABASE_URL')?.replace(/\/+$/, '') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  if (!baseUrl || !serviceKey || !anonKey) return json({ error: 'Função sem as variáveis internas do Supabase.' }, 503)
  const db = createClient(baseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

  const workerSecret = request.headers.get('x-worker-secret') ?? ''
  const worker = Boolean(workerSecret)
  if (worker) {
    const check = await db.rpc('publishing_worker_secret_matches', { candidate: workerSecret })
    if (check.error || check.data !== true) return json({ error: 'Não autorizado.' }, 401)
  } else if (!(await adminUserId(baseUrl, anonKey, request.headers.get('authorization') ?? ''))) {
    return json({ error: 'Apenas administradores podem atualizar as métricas.' }, 401)
  }

  let body: Record<string, unknown> = {}
  try { body = await request.json() as Record<string, unknown> } catch { body = {} }
  if (body.action !== 'sincronizar') return json({ error: 'Ação inválida.' }, 400)
  const channelId = typeof body.channelId === 'string' ? body.channelId : ''

  let query = db.from('publishing_channels').select('id, platform, external_account_id, account_name, status').eq('status', 'conectado')
  if (channelId) query = query.eq('id', channelId)
  const channels = await query
  if (channels.error) return json({ error: `Não foi possível ler os perfis: ${channels.error.message}` }, 500)
  const list = (channels.data ?? []) as Channel[]
  if (channelId && !list.length) return json({ error: 'Este perfil não está conectado. Conecte-o em Configurações.', code: 'not_connected' }, 409)
  if (!channelId && !worker) return json({ error: 'Escolha o perfil a atualizar.' }, 400)

  if (!worker) {
    const last = await db.from('social_channel_sync').select('synced_at').eq('channel_id', channelId).maybeSingle()
    if (last.data?.synced_at && Date.now() - new Date(last.data.synced_at as string).getTime() < MANUAL_COOLDOWN_MS) return json({ ok: true, skipped: true, results: [] })
  }

  const results = []
  for (const channel of list) results.push(await syncChannel(db, channel))
  const failed = results.find((result) => result.status === 'erro')
  if (!worker && failed) return json({ error: failed.error, results }, 502)
  return json({ ok: true, results })
})
