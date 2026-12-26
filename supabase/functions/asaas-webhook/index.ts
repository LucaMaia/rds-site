// Avisos do Asaas (webhook). Configure no Asaas: Integrações → Webhooks → URL desta função e o mesmo token de
// ASAAS_WEBHOOK_TOKEN. Eventos usados: PAYMENT_CONFIRMED, PAYMENT_RECEIVED, PAYMENT_OVERDUE, PAYMENT_REFUNDED,
// PAYMENT_DELETED, SUBSCRIPTION_DELETED (os outros são aceitos e ignorados).
//
// 1ª mensalidade paga: cria a conta (login e senha escolhidos no cadastro, senha já em hash), a organização, o membro
// proprietário e a assinatura ativa (ativar_cadastro). Mensalidades seguintes: registrar_pagamento_asaas.
// Tudo é idempotente: o Asaas reenvia o aviso até receber 200.
import { createClient } from 'npm:@supabase/supabase-js@2'

type Payment = { id: string; subscription?: string; value?: number; status?: string; billingType?: string; dueDate?: string; paymentDate?: string; clientPaymentDate?: string; confirmedDate?: string }
type Subscription = { id: string }

const PAID = new Set(['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED'])

function sameToken(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false
  let diff = 0
  for (let index = 0; index < a.length; index++) diff |= a.charCodeAt(index) ^ b.charCodeAt(index)
  return diff === 0
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Método não permitido.', { status: 405 })
  const expected = Deno.env.get('ASAAS_WEBHOOK_TOKEN')?.trim() ?? ''
  const baseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (!expected || !baseUrl || !serviceKey) return new Response('Não configurado.', { status: 503 })
  if (!sameToken(request.headers.get('asaas-access-token') ?? '', expected)) return new Response('Não autorizado.', { status: 401 })

  let event: { event?: string; payment?: Payment; subscription?: Subscription }
  try { event = await request.json() } catch { return new Response('Conteúdo inválido.', { status: 400 }) }
  const db = createClient(baseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const name = event.event ?? ''

  try {
    if (name === 'SUBSCRIPTION_DELETED' && event.subscription?.id) {
      const { error } = await db.rpc('cancelar_assinatura_asaas', { p_assinatura: event.subscription.id })
      if (error) throw error
      await db.from('cadastros_pendentes').update({ status: 'cancelado' }).eq('gateway_pedido_id', event.subscription.id).eq('status', 'aguardando_pagamento')
      return Response.json({ ok: true })
    }
    const payment = event.payment
    if (!payment?.id || !payment.subscription) return Response.json({ ok: true, ignorado: name })

    if (PAID.has(name)) {
      // 1ª mensalidade: ativa o pedido (se ainda não foi ativado).
      const { data: pedido, error } = await db.from('cadastros_pendentes')
        .select('id, login, nome_responsavel, senha_hash, status, organizacao_id')
        .eq('gateway_pedido_id', payment.subscription).maybeSingle()
      if (error) throw error
      if (pedido?.status === 'cancelado') {
        // Solicitação apagada/cancelada pelo administrador: não cria conta. O valor, se cobrado, é estornado no Asaas.
        console.warn('asaas-webhook: pagamento de pedido cancelado', pedido.id, payment.id)
      } else if (pedido && !(pedido.status === 'pago' && pedido.organizacao_id)) {
        let userId: string | null = null
        const created = await db.auth.admin.createUser({
          email: pedido.login, password_hash: pedido.senha_hash, email_confirm: true, user_metadata: { full_name: pedido.nome_responsavel },
        } as Parameters<typeof db.auth.admin.createUser>[0])
        if (created.data.user) userId = created.data.user.id
        else {
          // Aviso repetido: a conta já foi criada antes.
          const existing = await db.rpc('usuario_por_login', { p_login: pedido.login })
          if (existing.error) throw existing.error
          userId = existing.data as string | null
          if (!userId) throw new Error(`Conta não criada: ${created.error?.message ?? 'erro desconhecido'}`)
        }
        const activated = await db.rpc('ativar_cadastro', { p_pedido: pedido.id, p_user: userId })
        if (activated.error) {
          await db.from('cadastros_pendentes').update({ erro: activated.error.message.slice(0, 500) }).eq('id', pedido.id)
          throw activated.error
        }
      }
    }

    const status = PAID.has(name) ? 'pago' : name === 'PAYMENT_OVERDUE' ? 'atrasado' : name === 'PAYMENT_REFUNDED' ? 'estornado' : name === 'PAYMENT_DELETED' ? 'cancelado' : null
    if (status) {
      const paidAt = payment.confirmedDate ?? payment.clientPaymentDate ?? payment.paymentDate ?? null
      const { error } = await db.rpc('registrar_pagamento_asaas', {
        p_assinatura: payment.subscription, p_pagamento: payment.id, p_valor_centavos: Math.round((payment.value ?? 0) * 100), p_status: status,
        p_vencimento: payment.dueDate ?? new Date().toISOString().slice(0, 10), p_pago_em: status === 'pago' ? (paidAt ?? new Date().toISOString()) : null,
        p_metodo: payment.billingType ?? null,
      })
      if (error) throw error
    }
    return Response.json({ ok: true })
  } catch (reason) {
    console.error('asaas-webhook', name, reason instanceof Error ? reason.message : reason)
    return new Response('Erro ao processar; o Asaas vai reenviar.', { status: 500 })
  }
})
