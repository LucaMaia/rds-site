// Métricas dos vídeos do YouTube ligados aos imóveis (links em property_videos).
// Usa a YouTube Data API com o acesso do canal principal já conectado (permissão youtube.readonly):
// visualizações, curtidas, nº de comentários, data, duração e situação.
// Comentários: o Google não libera a leitura com a permissão youtube.readonly; usamos uma chave de API simples
// (secret YOUTUBE_API_KEY, gratuita, só lê dados públicos). Sem a chave, a tela avisa o que falta.
// Descurtidas, tempo assistido e origem do tráfego exigem a YouTube Analytics API (não usada nesta versão).
// Resultado guardado em public.youtube_video_metrics: a tela lê do banco, sem consultar a API a cada abertura.
//
// POST { action: 'sincronizar' } → administrador (botão "Atualizar agora") ou agendador (x-worker-secret, a cada 6 h).

import { accessToken, adminUserId, corsFor, jsonResponder, readChannel, readEnv, ReconnectError, serviceClient, YOUTUBE_API } from '../_shared/youtube.ts'

const MAX_COMMENTS = 50

/** Id do vídeo a partir dos formatos comuns de link do YouTube. */
function videoIdOf(url: string): string | null {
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

/** Duração ISO 8601 (PT1H2M3S) em segundos. */
function durationSeconds(value: string | undefined): number | null {
  const match = value?.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/)
  if (!match) return null
  const [, d, h, m, s] = match.map((part) => Number(part ?? 0))
  return d * 86400 + h * 3600 + m * 60 + s
}

type VideoItem = {
  id: string
  snippet?: { title?: string; publishedAt?: string; channelTitle?: string; thumbnails?: Record<string, { url?: string }> }
  statistics?: { viewCount?: string; likeCount?: string; commentCount?: string }
  contentDetails?: { duration?: string }
  status?: { privacyStatus?: string }
}

type CommentThread = { snippet?: { topLevelComment?: { snippet?: { authorDisplayName?: string; authorProfileImageUrl?: string; textOriginal?: string; publishedAt?: string; likeCount?: number } } } }

async function youtubeGet<T>(path: string, token: string): Promise<{ ok: boolean; status: number; body: T & { error?: { errors?: Array<{ reason?: string }>; message?: string } } }> {
  const response = await fetch(`${YOUTUBE_API}/${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(20_000) })
  const body = await response.json().catch(() => ({})) as T & { error?: { errors?: Array<{ reason?: string }>; message?: string } }
  return { ok: response.ok, status: response.status, body }
}

const toNumber = (value: string | undefined) => value === undefined ? null : Number(value)

Deno.serve(async (request) => {
  const origin = request.headers.get('origin') ?? ''
  const corsHeaders = corsFor(origin)
  const json = jsonResponder(corsHeaders)
  if (request.method === 'OPTIONS') return new Response(null, { status: origin && !corsHeaders['Access-Control-Allow-Origin'] ? 403 : 204, headers: corsHeaders })
  if (request.method !== 'POST') return json({ error: 'Método não permitido.' }, 405)

  const { env, google, internal } = readEnv()
  if (!internal) return json({ error: 'Função sem as variáveis internas do Supabase.' }, 503)
  if (!env || !google) return json({ error: 'A integração com o YouTube ainda não foi configurada.', code: 'not_configured' }, 503)
  const db = serviceClient(env)

  // Agendador (segredo interno) ou administrador logado.
  const workerSecret = request.headers.get('x-worker-secret') ?? ''
  if (workerSecret) {
    const check = await db.rpc('publishing_worker_secret_matches', { candidate: workerSecret })
    if (check.error || check.data !== true) return json({ error: 'Não autorizado.' }, 401)
  } else if (!(await adminUserId(env.baseUrl, env.anonKey, request.headers.get('authorization') ?? ''))) {
    return json({ error: 'Apenas administradores podem atualizar as métricas.' }, 401)
  }

  let action = ''
  try { action = String((await request.json() as { action?: unknown })?.action ?? '') } catch { action = '' }
  if (action !== 'sincronizar') return json({ error: 'Ação inválida.' }, 400)

  const channel = await readChannel(db)
  if (!channel) return json({ error: 'Nenhum canal do YouTube conectado. Conecte em Configurações → Canais do YouTube.', code: 'no_channel' }, 409)
  let token: string
  try {
    token = await accessToken(env, channel.refresh_token)
  } catch (reason) {
    return json({ error: reason instanceof Error ? reason.message : 'Não foi possível acessar o YouTube.', code: reason instanceof ReconnectError ? 'reconnect' : 'youtube' }, 502)
  }

  const videos = await db.from('property_videos').select('url')
  if (videos.error) return json({ error: `Não foi possível ler os vídeos dos imóveis: ${videos.error.message}` }, 500)
  const ids = [...new Set(((videos.data ?? []) as Array<{ url: string }>).map((row) => videoIdOf(row.url)).filter((id): id is string => Boolean(id)))]
  const now = new Date().toISOString()
  const found = new Map<string, VideoItem>()
  for (let index = 0; index < ids.length; index += 50) {
    const batch = ids.slice(index, index + 50)
    const result = await youtubeGet<{ items?: VideoItem[] }>(`videos?part=snippet,statistics,contentDetails,status&id=${batch.join(',')}&maxResults=50`, token)
    if (!result.ok) {
      const reason = result.body.error?.errors?.[0]?.reason ?? ''
      return json({ error: reason === 'quotaExceeded' ? 'O limite diário da API do YouTube foi atingido. As métricas serão atualizadas amanhã.' : `O YouTube recusou a consulta (${result.body.error?.message ?? result.status}).` }, 502)
    }
    for (const item of result.body.items ?? []) found.set(item.id, item)
  }

  const rows = []
  for (const id of ids) {
    const item = found.get(id)
    if (!item) {
      rows.push({ video_id: id, available: false, error_message: 'Vídeo não encontrado: foi removido, é privado de outro canal ou o link está errado.', comments: [], comments_note: null, synced_at: now })
      continue
    }
    const commentCount = toNumber(item.statistics?.commentCount)
    let comments: unknown[] = []
    let commentsNote: string | null = null
    if (item.status?.privacyStatus === 'private') commentsNote = 'Vídeo privado: o YouTube não permite comentários.'
    else if (item.statistics?.commentCount === undefined) commentsNote = 'Comentários desativados neste vídeo.'
    else if (commentCount && commentCount > 0) {
      const apiKey = Deno.env.get('YOUTUBE_API_KEY')?.trim() ?? ''
      const result = apiKey
        ? await youtubeGet<{ items?: CommentThread[] }>(`commentThreads?part=snippet&videoId=${id}&maxResults=${MAX_COMMENTS}&order=time&textFormat=plainText&key=${encodeURIComponent(apiKey)}`, '')
        : null
      if (!result) commentsNote = 'Para mostrar os comentários, falta configurar a chave da API do YouTube (YOUTUBE_API_KEY) no Supabase.'
      else if (result.ok) {
        comments = (result.body.items ?? []).map((thread) => {
          const comment = thread.snippet?.topLevelComment?.snippet ?? {}
          return { author: comment.authorDisplayName ?? 'Usuário do YouTube', avatar: comment.authorProfileImageUrl ?? null, text: comment.textOriginal ?? '', published_at: comment.publishedAt ?? null, likes: comment.likeCount ?? 0 }
        })
      } else {
        const reason = result.body.error?.errors?.[0]?.reason ?? ''
        commentsNote = reason === 'commentsDisabled' ? 'Comentários desativados neste vídeo.' : reason === 'quotaExceeded' ? 'Limite diário da API atingido; os comentários voltam na próxima atualização.' : `Não foi possível ler os comentários agora (${reason || result.status}).`
      }
    }
    const thumbs = item.snippet?.thumbnails ?? {}
    rows.push({
      video_id: id,
      channel_title: item.snippet?.channelTitle ?? null,
      title: item.snippet?.title ?? null,
      thumbnail_url: thumbs.medium?.url ?? thumbs.high?.url ?? thumbs.default?.url ?? null,
      published_at: item.snippet?.publishedAt ?? null,
      duration_seconds: durationSeconds(item.contentDetails?.duration),
      privacy_status: item.status?.privacyStatus ?? null,
      view_count: toNumber(item.statistics?.viewCount),
      like_count: toNumber(item.statistics?.likeCount),
      comment_count: commentCount,
      comments,
      comments_note: commentsNote,
      available: true,
      error_message: null,
      synced_at: now,
    })
  }
  if (rows.length) {
    const { error } = await db.from('youtube_video_metrics').upsert(rows, { onConflict: 'video_id' })
    if (error) return json({ error: `Não foi possível guardar as métricas: ${error.message}` }, 500)
  }
  // Vídeos que não estão mais em nenhum imóvel saem da tabela.
  if (ids.length) await db.from('youtube_video_metrics').delete().not('video_id', 'in', `(${ids.map((id) => `"${id}"`).join(',')})`)
  return json({ ok: true, videos: ids.length, available: found.size, synced_at: now })
})
