// Publicações dos imóveis em canais externos (Instagram Reels pela API oficial da Meta) e histórico.
// O cadastro do imóvel NUNCA depende desta função.
//
// Administrador (com login):
//   { action: 'solicitar', propertyId, channelId, mediaPath, mediaName, mediaSize, mediaDuration, caption }
//   { action: 'verificar', publicationId }          → avança a publicação (se estiver na hora) e devolve o estado
//   { action: 'tentar_novamente', publicationId }   → só para publicações com falha
//   { action: 'registrar_youtube', propertyId, videos: [{ channelId, url }] } → histórico do YouTube
//   { action: 'vincular', propertyId }              → liga ao imóvel salvo as publicações feitas antes de salvar
// O Instagram pode ser publicado ANTES de o imóvel ser salvo: a publicação guarda o id reservado do imóvel novo
// (reserved_property_id) e é ligada ao imóvel quando ele é salvo.
// Agendador (pg_cron, cabeçalho x-worker-secret):
//   { action: 'processar_pendentes' } | { action: 'manutencao' }
//
// Etapas na Meta: cria o contêiner REELS com o link temporário do vídeo → acompanha status_code até FINISHED →
// media_publish → busca o permalink → apaga o vídeo do Storage. Cada etapa só roda se a publicação estiver
// no estado anterior, e nunca se publica de novo quando já existe o id do post (evita duplicatas).

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { adminUserId, corsFor, jsonResponder } from '../_shared/youtube.ts'
import { captionProblem, form, freshToken, GRAPH, MetaError, metaFetch, VIDEO_BUCKET, type StoredCredential } from '../_shared/instagram.ts'

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined

const MAX_PROCESSING_MS = 60 * 60 * 1000
const MAX_TRANSIENT_ATTEMPTS = 8
const SIGNED_URL_SECONDS = 3 * 3600
const ACTIVE = ['aguardando', 'processando']

interface Publication {
  id: string
  property_id: string
  channel_id: string
  status: 'aguardando' | 'processando' | 'publicada' | 'falha'
  media_path: string | null
  media_name: string | null
  caption: string | null
  container_id: string | null
  external_media_id: string | null
  permalink: string | null
  error_message: string | null
  attempts: number
  next_check_at: string | null
  requested_at: string
}

interface Channel { id: string; platform: string; external_account_id: string | null; status: string }

const later = (ms: number) => new Date(Date.now() + ms).toISOString()
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function background(task: Promise<unknown>) {
  const guarded = task.catch((reason) => console.error('property-publications: tarefa em segundo plano', reason instanceof Error ? reason.message : reason))
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(guarded)
}

async function update(db: SupabaseClient, id: string, fields: Record<string, unknown>) {
  const { error } = await db.from('property_publications').update({ ...fields, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw new Error(`Não foi possível gravar a publicação: ${error.message}`)
}

async function fail(db: SupabaseClient, id: string, message: string) {
  await update(db, id, { status: 'falha', error_message: message.slice(0, 1000), next_check_at: null })
}

async function removeFile(db: SupabaseClient, path: string | null) {
  if (path) await db.storage.from(VIDEO_BUCKET).remove([path]).catch(() => undefined)
}

/** Mensagem clara para os erros mais comuns do processamento do vídeo na Meta. */
function processingMessage(status: string): string {
  const text = status.toLowerCase()
  if (text.includes('2207026') || text.includes('format')) return 'A Meta recusou o formato do vídeo. Exporte em MP4 (H.264 + áudio AAC), de 23 a 60 quadros por segundo, e tente com o novo arquivo.'
  if (text.includes('duration') || text.includes('2207004')) return 'A duração do vídeo não é aceita pelo Instagram (de 3 segundos a 15 minutos).'
  if (text.includes('aspect') || text.includes('2207009')) return 'A proporção do vídeo não é aceita pelo Instagram. Use vídeo vertical 9:16.'
  if (text.includes('download') || text.includes('2207003') || text.includes('2207052')) return 'A Meta não conseguiu baixar o vídeo. Clique em "Tentar novamente".'
  return `A Meta não conseguiu processar o vídeo (${status || 'sem detalhes'}).`
}

function isTransient(reason: unknown): boolean {
  if (!(reason instanceof MetaError)) return true // rede, tempo esgotado etc.
  return [1, 2, 4, 17, 32, 341, 613, 9004].includes(reason.code) || reason.subcode === 2207051
}

/** Avança uma publicação uma etapa (ou até o fim, se a Meta já tiver terminado). */
async function advance(db: SupabaseClient, publicationId: string): Promise<void> {
  // "Trava" de 2 minutos: duas chamadas ao mesmo tempo nunca trabalham na mesma publicação.
  const now = new Date().toISOString()
  const claimed = await db.from('property_publications')
    .update({ next_check_at: later(120_000), updated_at: now })
    .eq('id', publicationId).in('status', ACTIVE)
    .or(`next_check_at.is.null,next_check_at.lte."${now}"`)
    .select('*').maybeSingle()
  if (claimed.error) throw new Error(claimed.error.message)
  const publication = claimed.data as Publication | null
  if (!publication) return

  try {
    const channelResult = await db.from('publishing_channels').select('id, platform, external_account_id, status').eq('id', publication.channel_id).single()
    const channel = channelResult.data as Channel | null
    if (!channel || channel.platform !== 'instagram' || !channel.external_account_id) return await fail(db, publication.id, 'Canal de publicação não encontrado.')
    const credentialResult = await db.from('publishing_channel_credentials').select('*').eq('channel_id', channel.id).maybeSingle()
    const credential = credentialResult.data as StoredCredential | null
    if (channel.status !== 'conectado' || !credential) return await fail(db, publication.id, 'A conta do Instagram está desconectada. Conecte em Configurações e clique em "Tentar novamente".')
    const token = await freshToken(db, credential)
    const account = channel.external_account_id

    // Etapa 1: criar o contêiner do Reel
    if (publication.status === 'aguardando' || !publication.container_id) {
      if (!publication.media_path) return await fail(db, publication.id, 'O arquivo do vídeo não está mais disponível. Selecione o vídeo de novo para publicar.')
      const signed = await db.storage.from(VIDEO_BUCKET).createSignedUrl(publication.media_path, SIGNED_URL_SECONDS)
      if (signed.error || !signed.data?.signedUrl) return await fail(db, publication.id, 'O arquivo do vídeo não foi encontrado no armazenamento. Selecione o vídeo de novo para publicar.')
      const container = await metaFetch(`${GRAPH}/${account}/media`, form({
        media_type: 'REELS',
        video_url: signed.data.signedUrl,
        caption: publication.caption ?? '',
        share_to_feed: 'true',
        access_token: token,
      }))
      if (typeof container.id !== 'string') throw new MetaError('A Meta não devolveu o contêiner do vídeo.')
      return await update(db, publication.id, { status: 'processando', container_id: container.id, attempts: publication.attempts + 1, error_message: null, next_check_at: later(30_000) })
    }

    // Etapa 2: acompanhar o processamento
    if (!publication.external_media_id) {
      const state = await metaFetch(`${GRAPH}/${publication.container_id}?fields=status_code,status&access_token=${encodeURIComponent(token)}`)
      const code = String(state.status_code ?? '')
      if (code === 'IN_PROGRESS' || code === '') {
        if (Date.now() - new Date(publication.requested_at).getTime() > MAX_PROCESSING_MS) return await fail(db, publication.id, 'A Meta demorou mais de 1 hora para processar o vídeo. Clique em "Tentar novamente".')
        return await update(db, publication.id, { next_check_at: later(60_000) })
      }
      if (code === 'ERROR') return await fail(db, publication.id, processingMessage(String(state.status ?? '')))
      if (code === 'EXPIRED') return await fail(db, publication.id, 'O vídeo ficou mais de 24 horas sem ser publicado e expirou na Meta. Clique em "Tentar novamente".')
      if (code === 'PUBLISHED') {
        // Já publicado numa tentativa anterior que não chegou a gravar o id: recupera o post mais recente.
        const recent = await metaFetch(`${GRAPH}/${account}/media?fields=id,permalink,timestamp&limit=5&access_token=${encodeURIComponent(token)}`)
        const items = Array.isArray(recent.data) ? recent.data as Array<{ id?: string; permalink?: string; timestamp?: string }> : []
        const match = items.find((item) => item.timestamp && new Date(item.timestamp).getTime() >= new Date(publication.requested_at).getTime() - 60_000)
        await update(db, publication.id, { status: 'publicada', external_media_id: match?.id ?? null, permalink: match?.permalink ?? null, published_at: new Date().toISOString(), next_check_at: null, error_message: null, media_path: null })
        return await removeFile(db, publication.media_path)
      }
      // FINISHED: publica (uma única vez)
      const published = await metaFetch(`${GRAPH}/${account}/media_publish`, form({ creation_id: publication.container_id, access_token: token }))
      if (typeof published.id !== 'string') throw new MetaError('A Meta não devolveu o id do post publicado.')
      publication.external_media_id = published.id
      await update(db, publication.id, { external_media_id: published.id })
    }

    // Etapa 3: link do post e limpeza do arquivo
    let permalink: string | null = null
    try {
      const media = await metaFetch(`${GRAPH}/${publication.external_media_id}?fields=permalink&access_token=${encodeURIComponent(token)}`)
      permalink = typeof media.permalink === 'string' ? media.permalink : null
    } catch {
      permalink = null
    }
    await update(db, publication.id, { status: 'publicada', permalink, published_at: new Date().toISOString(), next_check_at: null, error_message: null, media_path: null })
    await removeFile(db, publication.media_path)
  } catch (reason) {
    const message = reason instanceof Error ? reason.message : 'Erro inesperado.'
    if (reason instanceof MetaError && reason.reconnect) {
      await db.from('publishing_channels').update({ status: 'expirado', updated_at: new Date().toISOString() }).eq('id', publication.channel_id)
      return await fail(db, publication.id, 'O acesso ao Instagram expirou ou foi removido. Conecte a conta de novo em Configurações e clique em "Tentar novamente".')
    }
    if (isTransient(reason) && publication.attempts < MAX_TRANSIENT_ATTEMPTS) {
      console.warn('property-publications: falha temporária, nova tentativa em 5 min', message)
      return await update(db, publication.id, { attempts: publication.attempts + 1, next_check_at: later(5 * 60_000), error_message: `Tentando de novo: ${message}` })
    }
    // Já publicado e só faltou gravar o link: não volta para falha (evita publicar duas vezes).
    if (publication.external_media_id) return await update(db, publication.id, { status: 'publicada', published_at: new Date().toISOString(), next_check_at: null, media_path: null })
    await fail(db, publication.id, `A Meta recusou a publicação: ${message}`)
  }
}

/** Manutenção diária: renova o acesso e apaga vídeos esquecidos (para ocupar o menor espaço possível). */
async function maintenance(db: SupabaseClient): Promise<Record<string, unknown>> {
  const result: Record<string, unknown> = {}
  const credentials = await db.from('publishing_channel_credentials').select('*')
  for (const credential of (credentials.data ?? []) as StoredCredential[]) {
    try {
      await freshToken(db, credential)
    } catch (reason) {
      if (reason instanceof MetaError && reason.reconnect) await db.from('publishing_channels').update({ status: 'expirado', updated_at: new Date().toISOString() }).eq('id', credential.channel_id)
    }
  }
  // Vídeos de publicações com falha há mais de 7 dias: apaga o arquivo (para publicar, escolhe-se o vídeo de novo).
  const stale = await db.from('property_publications').select('id, media_path').eq('status', 'falha').not('media_path', 'is', null).lt('updated_at', new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString())
  for (const row of (stale.data ?? []) as Array<{ id: string; media_path: string }>) {
    await removeFile(db, row.media_path)
    await update(db, row.id, { media_path: null })
  }
  // Arquivos sem publicação (ex.: imóvel não chegou a ser salvo) há mais de 24 horas.
  const used = await db.from('property_publications').select('media_path').not('media_path', 'is', null)
  const referenced = new Set(((used.data ?? []) as Array<{ media_path: string }>).map((row) => row.media_path))
  const folders = await db.storage.from(VIDEO_BUCKET).list('', { limit: 1000 })
  const orphans: string[] = []
  for (const folder of folders.data ?? []) {
    const files = await db.storage.from(VIDEO_BUCKET).list(folder.name, { limit: 1000 })
    for (const file of files.data ?? []) {
      const path = `${folder.name}/${file.name}`
      const created = new Date(file.created_at ?? 0).getTime()
      if (!referenced.has(path) && Date.now() - created > 24 * 3600 * 1000) orphans.push(path)
    }
  }
  if (orphans.length) await db.storage.from(VIDEO_BUCKET).remove(orphans)
  result.removed = orphans.length
  return result
}

async function readPublication(db: SupabaseClient, id: string) {
  const { data } = await db.from('property_publications').select('*').eq('id', id).maybeSingle()
  return data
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

  let body: Record<string, unknown> = {}
  try {
    const parsed: unknown = await request.json()
    if (parsed && typeof parsed === 'object') body = parsed as Record<string, unknown>
  } catch {
    body = {}
  }
  const action = typeof body.action === 'string' ? body.action : ''
  const text = (key: string) => typeof body[key] === 'string' ? (body[key] as string).trim() : ''

  // ===== INTEGRAÇÃO INSTAGRAM — DESATIVADA TEMPORARIAMENTE =====
  // As ações do Instagram (publicar, verificar, tentar de novo e o agendador) respondem "desativada"
  // sem chamar a API da Meta. O registro do YouTube e a ligação ao imóvel continuam funcionando.
  // Para reativar: apague este bloco.
  const INSTAGRAM_DESATIVADO = ['solicitar', 'verificar', 'tentar_novamente', 'processar_pendentes', 'manutencao']
  if (INSTAGRAM_DESATIVADO.includes(action)) {
    return json({ error: 'A integração com o Instagram está desativada temporariamente.', code: 'disabled' }, 503)
  }
  // ===== FIM: INTEGRAÇÃO INSTAGRAM — DESATIVADA TEMPORARIAMENTE =====

  // Chamadas do agendador
  const workerSecret = request.headers.get('x-worker-secret') ?? ''
  if (workerSecret) {
    const check = await db.rpc('publishing_worker_secret_matches', { candidate: workerSecret })
    if (check.error || check.data !== true) return json({ error: 'Não autorizado.' }, 401)
    if (action === 'processar_pendentes') {
      const pending = await db.from('property_publications').select('id').in('status', ACTIVE)
        .or(`next_check_at.is.null,next_check_at.lte."${new Date().toISOString()}"`).order('next_check_at', { nullsFirst: true }).limit(10)
      for (const row of (pending.data ?? []) as Array<{ id: string }>) await advance(db, row.id)
      return json({ ok: true, processed: pending.data?.length ?? 0 })
    }
    if (action === 'manutencao') return json({ ok: true, ...(await maintenance(db)) })
    return json({ error: 'Ação inválida.' }, 400)
  }

  const userId = await adminUserId(baseUrl, anonKey, request.headers.get('authorization') ?? '')
  if (!userId) return json({ error: 'Apenas administradores podem publicar.' }, 401)

  if (action === 'solicitar') {
    const propertyId = text('propertyId')
    const channelId = text('channelId')
    const mediaPath = text('mediaPath')
    const caption = typeof body.caption === 'string' ? body.caption.trim() : ''
    if (!uuid.test(propertyId) || !uuid.test(channelId)) return json({ error: 'Imóvel ou canal inválido.' }, 400)
    if (!mediaPath.startsWith(`${propertyId}/`)) return json({ error: 'Selecione o vídeo para publicar no Instagram.' }, 400)
    const problem = captionProblem(caption)
    if (problem) return json({ error: problem }, 400)
    const channel = await db.from('publishing_channels').select('id, platform, status').eq('id', channelId).maybeSingle()
    if (!channel.data || channel.data.platform !== 'instagram') return json({ error: 'Canal do Instagram não encontrado.' }, 404)
    if (channel.data.status !== 'conectado') return json({ error: 'A conta do Instagram não está conectada. Conecte em Configurações.' }, 409)
    // Imóvel ainda não salvo: guarda o id reservado e liga depois, ao salvar.
    const property = await db.from('properties').select('id').eq('id', propertyId).maybeSingle()
    const saved = Boolean(property.data)
    if (!saved) {
      const duplicate = await db.from('property_publications').select('id').eq('reserved_property_id', propertyId).eq('channel_id', channelId).is('property_id', null).in('status', ['aguardando', 'processando', 'publicada']).limit(1)
      if (duplicate.data?.length) return json({ error: 'Este imóvel já tem uma publicação em andamento ou publicada neste canal. Para evitar duplicidade, não foi criada outra.', code: 'duplicate' }, 409)
    }
    const inserted = await db.from('property_publications').insert({
      property_id: saved ? propertyId : null,
      reserved_property_id: saved ? null : propertyId,
      channel_id: channelId,
      status: 'aguardando',
      media_path: mediaPath,
      media_name: text('mediaName').slice(0, 255) || null,
      media_size: typeof body.mediaSize === 'number' ? Math.round(body.mediaSize) : null,
      media_duration: typeof body.mediaDuration === 'number' ? body.mediaDuration : null,
      caption,
    }).select('*').single()
    if (inserted.error) {
      if (inserted.error.code === '23505') return json({ error: 'Este imóvel já tem uma publicação em andamento ou publicada neste canal. Para evitar duplicidade, não foi criada outra.', code: 'duplicate' }, 409)
      return json({ error: `Não foi possível registrar a publicação: ${inserted.error.message}` }, 500)
    }
    background(advance(db, inserted.data.id as string))
    return json({ publication: inserted.data })
  }

  if (action === 'verificar') {
    const id = text('publicationId')
    if (!uuid.test(id)) return json({ error: 'Publicação inválida.' }, 400)
    await advance(db, id)
    return json({ publication: await readPublication(db, id) })
  }

  if (action === 'tentar_novamente') {
    const id = text('publicationId')
    if (!uuid.test(id)) return json({ error: 'Publicação inválida.' }, 400)
    const current = await readPublication(db, id) as Publication | null
    if (!current || current.status !== 'falha') return json({ error: 'Só é possível tentar de novo uma publicação com falha.' }, 409)
    if (!current.media_path) return json({ error: 'O arquivo deste vídeo já foi apagado. Abra o imóvel, marque "Publicar no Instagram" e selecione o vídeo de novo.', code: 'no_file' }, 409)
    const reset = await db.from('property_publications').update({
      status: 'aguardando', container_id: null, error_message: null, next_check_at: null, attempts: 0,
      requested_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }).eq('id', id).eq('status', 'falha').select('id').maybeSingle()
    if (reset.error) {
      if (reset.error.code === '23505') return json({ error: 'Já existe outra publicação ativa deste imóvel neste canal.', code: 'duplicate' }, 409)
      return json({ error: reset.error.message }, 500)
    }
    if (reset.data) background(advance(db, id))
    return json({ publication: await readPublication(db, id) })
  }

  if (action === 'vincular') {
    const propertyId = text('propertyId')
    if (!uuid.test(propertyId)) return json({ error: 'Imóvel inválido.' }, 400)
    const property = await db.from('properties').select('id').eq('id', propertyId).maybeSingle()
    if (!property.data) return json({ error: 'Imóvel não encontrado.' }, 404)
    const linked = await db.from('property_publications').update({ property_id: propertyId, updated_at: new Date().toISOString() })
      .eq('reserved_property_id', propertyId).is('property_id', null).select('id')
    if (linked.error) return json({ error: `Não foi possível ligar as publicações ao imóvel: ${linked.error.message}` }, 500)
    return json({ ok: true, linked: linked.data?.length ?? 0 })
  }

  if (action === 'registrar_youtube') {
    const propertyId = text('propertyId')
    const videos = Array.isArray(body.videos) ? body.videos as Array<{ channelId?: unknown; url?: unknown }> : []
    if (!uuid.test(propertyId)) return json({ error: 'Imóvel inválido.' }, 400)
    let saved = 0
    for (const video of videos.slice(0, 4)) {
      if (typeof video.channelId !== 'string' || typeof video.url !== 'string' || !/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{6,}$/.test(video.url)) continue
      const channel = await db.from('publishing_channels').select('id').eq('platform', 'youtube').eq('external_account_id', video.channelId).maybeSingle()
      if (!channel.data) continue
      const now = new Date().toISOString()
      const property = await db.from('properties').select('id').eq('id', propertyId).maybeSingle()
      const { error } = await db.from('property_publications').insert({
        property_id: property.data ? propertyId : null, reserved_property_id: property.data ? null : propertyId, channel_id: channel.data.id, status: 'publicada',
        external_media_id: new URL(video.url).searchParams.get('v'), permalink: video.url, requested_at: now, published_at: now,
      })
      if (!error) saved += 1 // 23505 = já registrado (não duplica)
    }
    return json({ ok: true, saved })
  }

  return json({ error: 'Ação inválida.' }, 400)
})
