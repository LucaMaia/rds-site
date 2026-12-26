// Ações do administrador geral da RDS no painel de assinaturas. Hoje: apagar uma solicitação que ainda não foi paga.
// Antes de apagar, cancela a assinatura no Asaas, para que a fatura enviada ao cliente deixe de valer.
// Pedido pago (conta criada) nunca é apagado por aqui.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { adminUserId, corsFor, jsonResponder } from '../_shared/youtube.ts'
import { asaas, asaasConfig } from '../_shared/asaas.ts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

Deno.serve(async (request) => {
  const origin = request.headers.get('origin') ?? ''
  const cors = corsFor(origin)
  const respond = jsonResponder(cors)
  if (!cors['Access-Control-Allow-Origin']) return new Response('Origem não autorizada.', { status: 403 })
  if (request.method === 'OPTIONS') return respond({ ok: true })
  if (request.method !== 'POST') return respond({ error: 'Método não permitido.' }, 405)

  const baseUrl = Deno.env.get('SUPABASE_URL')?.replace(/\/+$/, '') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  if (!baseUrl || !serviceKey || !anonKey) return respond({ error: 'Indisponível no momento.' }, 503)
  if (!(await adminUserId(baseUrl, anonKey, request.headers.get('authorization') ?? ''))) {
    return respond({ error: 'Apenas o administrador da RDS pode fazer isso.' }, 401)
  }

  let body: { acao?: unknown; pedido?: unknown }
  try { body = await request.json() } catch { return respond({ error: 'Conteúdo inválido.' }, 400) }
  if (body.acao !== 'apagar_solicitacao' || typeof body.pedido !== 'string' || !UUID.test(body.pedido)) {
    return respond({ error: 'Ação inválida.' }, 400)
  }

  const db = createClient(baseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  // 1. Trava o pedido como cancelado (só se ainda não foi pago): um pagamento que chegue depois não cria conta.
  const { data: locked, error: lockError } = await db.from('cadastros_pendentes')
    .update({ status: 'cancelado' }).eq('id', body.pedido).neq('status', 'pago').is('organizacao_id', null)
    .select('id, gateway, gateway_pedido_id')
  if (lockError) return respond({ error: 'Não foi possível apagar agora.' }, 500)
  if (!locked?.length) return respond({ error: 'Esta solicitação já foi paga ou não existe mais. Assinaturas pagas não podem ser apagadas.' }, 409)

  // 2. Cancela a assinatura (e a fatura em aberto) no Asaas.
  const pedido = locked[0]
  if (pedido.gateway === 'asaas' && pedido.gateway_pedido_id) {
    const config = asaasConfig()
    if (!config) return respond({ error: 'Configure o Asaas para cancelar a fatura antes de apagar.' }, 503)
    try {
      await asaas(config, 'DELETE', `/subscriptions/${encodeURIComponent(pedido.gateway_pedido_id)}`)
    } catch (reason) {
      const status = (reason as { status?: number }).status
      if (status !== 404) {
        const message = reason instanceof Error ? reason.message : 'erro desconhecido'
        await db.from('cadastros_pendentes').update({ erro: `Falha ao cancelar no Asaas: ${message}`.slice(0, 500) }).eq('id', pedido.id)
        return respond({ error: 'O Asaas não confirmou o cancelamento da fatura. A solicitação ficou cancelada; tente apagar de novo.' }, 502)
      }
    }
  }

  // 3. Apaga o pedido (tem hash de senha: não deve ficar guardado sem necessidade).
  const { error: deleteError } = await db.from('cadastros_pendentes').delete().eq('id', pedido.id).neq('status', 'pago').is('organizacao_id', null)
  if (deleteError) return respond({ error: 'A fatura foi cancelada, mas não foi possível apagar a solicitação. Tente de novo.' }, 500)
  return respond({ ok: true })
})
