// Envio de vídeos a um dos canais conectados no YouTube, sem passar o arquivo pelo Supabase.
// Todo pedido pode trazer channelId; sem ele, vai para o canal padrão.
//
// POST { action: 'start', title, description, fileSize, mimeType, channelId? }
//   → (admin) abre uma sessão de upload retomável (YouTube Data API v3, videos.insert)
//     e devolve só o endereço dessa sessão. O navegador envia o arquivo direto ao Google.
// POST { action: 'status', videoId, channelId? }
//   → (admin) situação do envio/processamento do vídeo no YouTube.

import { accessToken, adminUserId, corsFor, jsonResponder, readChannel, readEnv, ReconnectError, serviceClient, YOUTUBE_API, youtubeError } from '../_shared/youtube.ts'

const UPLOAD_URL = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status'
const MAX_BYTES = 5 * 1024 ** 3
const CATEGORY_TRAVEL_EVENTS = '19'

const clean = (value: unknown) => typeof value === 'string' ? value.replace(/[<>]/g, '').replace(/\r\n?/g, '\n').trim() : ''

function limitBytes(text: string, maxBytes: number): string {
  const encoder = new TextEncoder()
  if (encoder.encode(text).length <= maxBytes) return text
  let result = text
  while (encoder.encode(`${result}…`).length > maxBytes) result = result.slice(0, -50)
  return `${result.trimEnd()}…`
}

Deno.serve(async (request) => {
  const origin = request.headers.get('origin') ?? ''
  const corsHeaders = corsFor(origin)
  const json = jsonResponder(corsHeaders)
  if (request.method === 'OPTIONS') return new Response(null, { status: origin && !corsHeaders['Access-Control-Allow-Origin'] ? 403 : 204, headers: corsHeaders })
  if (request.method !== 'POST') return json({ error: 'Método não permitido.' }, 405)

  const { env, google, internal } = readEnv()
  if (!internal) return json({ error: 'Função sem as variáveis internas do Supabase.' }, 503)
  if (!env || !google) return json({ error: 'A integração com o YouTube ainda não foi configurada.', code: 'not_configured' }, 503)

  const userId = await adminUserId(env.baseUrl, env.anonKey, request.headers.get('authorization') ?? '')
  if (!userId) return json({ error: 'Apenas administradores podem enviar vídeos.' }, 401)

  let body: Record<string, unknown> = {}
  try {
    body = await request.json() as Record<string, unknown>
  } catch {
    return json({ error: 'Pedido inválido.' }, 400)
  }

  try {
    const channelId = clean(body.channelId)
    const connection = await readChannel(serviceClient(env), channelId || undefined)
    if (!connection) return channelId
      ? json({ error: 'Esse canal não está mais conectado. Escolha outro canal ou conecte-o de novo em Configurações → Canais do YouTube.', code: 'not_connected' }, 409)
      : json({ error: 'Nenhum canal do YouTube está conectado. Conecte em Configurações → Canais do YouTube.', code: 'not_connected' }, 409)
    const token = await accessToken(env, connection.refresh_token)

    if (body.action === 'start') {
      const fileSize = Number(body.fileSize)
      const mimeType = clean(body.mimeType) || 'video/*'
      if (!Number.isFinite(fileSize) || fileSize <= 0) return json({ error: 'Arquivo de vídeo inválido.' }, 400)
      if (fileSize > MAX_BYTES) return json({ error: 'O vídeo passa de 5 GB. Reduza o arquivo antes de enviar.' }, 400)
      if (!/^video\//.test(mimeType)) return json({ error: 'O arquivo escolhido não é um vídeo.' }, 400)

      const title = (clean(body.title).replace(/\s+/g, ' ') || 'Imóvel · RDS Imóveis').slice(0, 100)
      const description = limitBytes(clean(body.description), 4800)
      // Origin: libera o navegador (esse domínio) a enviar o arquivo direto para a sessão do Google.
      const init = await fetch(UPLOAD_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Length': String(fileSize),
          'X-Upload-Content-Type': mimeType,
          ...(origin ? { Origin: origin } : {}),
        },
        body: JSON.stringify({
          snippet: { title, description, categoryId: CATEGORY_TRAVEL_EVENTS, defaultLanguage: 'pt-BR', defaultAudioLanguage: 'pt-BR' },
          status: { privacyStatus: 'public', embeddable: true, selfDeclaredMadeForKids: false },
        }),
        signal: AbortSignal.timeout(30_000),
      })
      if (!init.ok) {
        const { message, code } = await youtubeError(init, 'O YouTube não aceitou iniciar o envio.')
        return json({ error: message, code }, code === 'reconnect' ? 409 : 502)
      }
      const uploadUrl = init.headers.get('location')
      if (!uploadUrl) return json({ error: 'O YouTube não devolveu o endereço de envio. Tente novamente.' }, 502)
      return json({ uploadUrl, channelId: connection.channel_id, channelTitle: connection.channel_title, title })
    }

    if (body.action === 'status') {
      const videoId = clean(body.videoId)
      if (!/^[\w-]{6,20}$/.test(videoId)) return json({ error: 'ID de vídeo inválido.' }, 400)
      const response = await fetch(`${YOUTUBE_API}/videos?part=status,processingDetails&id=${encodeURIComponent(videoId)}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(20_000),
      })
      if (!response.ok) {
        const { message, code } = await youtubeError(response, 'Não foi possível consultar o vídeo no YouTube.')
        return json({ error: message, code }, code === 'reconnect' ? 409 : 502)
      }
      const data = await response.json() as { items?: Array<{ status?: Record<string, string>; processingDetails?: Record<string, string> }> }
      const item = data.items?.[0]
      if (!item) return json({ found: false })
      return json({
        found: true,
        uploadStatus: item.status?.uploadStatus ?? null,
        privacyStatus: item.status?.privacyStatus ?? null,
        failureReason: item.status?.failureReason ?? null,
        rejectionReason: item.status?.rejectionReason ?? null,
        processingStatus: item.processingDetails?.processingStatus ?? null,
      })
    }

    return json({ error: 'Ação inválida.' }, 400)
  } catch (reason) {
    if (reason instanceof ReconnectError) return json({ error: reason.message, code: 'reconnect' }, 409)
    console.error('youtube-upload:', reason)
    return json({ error: reason instanceof Error ? reason.message : 'Erro inesperado ao falar com o YouTube.' }, 500)
  }
})
