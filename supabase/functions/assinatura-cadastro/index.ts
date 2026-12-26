// Início da assinatura pelo site: recebe o plano e os dados (nome, login, senha, e-mail, CPF/CNPJ), registra o pedido e
// cria no Asaas o cliente e a assinatura mensal; devolve o link da fatura (Pix, boleto ou cartão, na página do Asaas).
// Nada é liberado aqui: a conta, a organização e a assinatura só são criadas quando o Asaas confirmar o pagamento
// (função asaas-webhook). A senha é guardada só como hash bcrypt; o pedido expira em 7 dias. CPF/CNPJ vai só para o Asaas.
// Pública (sem login), com limite de tentativas por IP. Sem ASAAS_API_KEY, só registra o pedido.
import { createClient } from 'npm:@supabase/supabase-js@2'
import bcrypt from 'npm:bcryptjs@2.4.3'
import { corsFor, jsonResponder } from '../_shared/youtube.ts'
import { asaas, asaasConfig, todayInBrazil, validDocument } from '../_shared/asaas.ts'

const LOGIN = /^[a-z0-9][a-z0-9._-]{2,40}$/
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

async function rateLimited(baseUrl: string, serviceKey: string, ip: string): Promise<boolean> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(serviceKey), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`assinatura-cadastro:${ip}`)))
  const ipHash = Array.from(signature, (byte) => byte.toString(16).padStart(2, '0')).join('')
  const response = await fetch(`${baseUrl}/rest/v1/rpc/consume_property_inquiry_rate_limit`, {
    method: 'POST',
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_ip_hash: ipHash, p_limit: 5, p_window_seconds: 3600 }),
  })
  if (!response.ok) throw new Error(`rate limit ${response.status}`)
  return (await response.json()) !== true
}

Deno.serve(async (request) => {
  const origin = request.headers.get('origin') ?? ''
  const cors = corsFor(origin)
  const respond = jsonResponder(cors)
  if (!cors['Access-Control-Allow-Origin']) return new Response('Origem não autorizada.', { status: 403 })
  if (request.method === 'OPTIONS') return respond({ ok: true })
  if (request.method !== 'POST') return respond({ error: 'Método não permitido.' }, 405)

  const baseUrl = Deno.env.get('SUPABASE_URL')?.replace(/\/+$/, '') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (!baseUrl || !serviceKey) return respond({ error: 'Cadastro indisponível no momento.' }, 503)

  let body: Record<string, unknown>
  try {
    const raw = await request.text()
    if (raw.length > 3000) return respond({ error: 'Solicitação grande demais.' }, 413)
    body = JSON.parse(raw)
  } catch {
    return respond({ error: 'Conteúdo inválido.' }, 400)
  }
  const text = (value: unknown, max: number) => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : ''
  const plano = text(body.plano, 20)
  const tipo = body.tipo === 'autonomo' ? 'autonomo' : 'imobiliaria'
  const organizacao = text(body.organizacao, 80)
  const nome = text(body.nome, 80)
  const loginBruto = text(body.login, 120).toLowerCase()
  const senha = typeof body.senha === 'string' ? body.senha : ''
  if (organizacao.length < 2) return respond({ error: tipo === 'autonomo' ? 'Informe o nome que vai aparecer nos anúncios.' : 'Informe o nome da imobiliária.' }, 400)
  if (nome.length < 2) return respond({ error: 'Informe o seu nome.' }, 400)
  const isEmail = loginBruto.includes('@')
  if (isEmail ? !EMAIL.test(loginBruto) : !LOGIN.test(loginBruto)) {
    return respond({ error: 'Login inválido: use de 3 a 40 letras minúsculas, números, ponto ou hífen, ou um e-mail.' }, 400)
  }
  const login = isEmail ? loginBruto : `${loginBruto}@rds.local`
  if (senha.length < 8 || senha.length > 72) return respond({ error: 'A senha precisa ter de 8 a 72 caracteres.' }, 400)
  const email = text(body.email, 120).toLowerCase()
  if (!EMAIL.test(email)) return respond({ error: 'Informe um e-mail válido: é para ele que vão as faturas.' }, 400)
  const documento = text(body.documento, 20).replace(/\D/g, '')
  if (!validDocument(documento)) return respond({ error: 'CPF ou CNPJ inválido.' }, 400)
  const telefone = text(body.telefone, 20).replace(/\D/g, '')
  if (telefone && !/^\d{10,11}$/.test(telefone)) return respond({ error: 'Celular inválido: use DDD + número.' }, 400)
  if (body.aceite !== true) return respond({ error: 'Aceite os termos para continuar.' }, 400)

  const ip = request.headers.get('cf-connecting-ip')?.trim() ?? request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() ?? request.headers.get('x-real-ip')
  if (!ip) return respond({ error: 'Não foi possível validar a origem da solicitação.' }, 400)
  try {
    if (await rateLimited(baseUrl, serviceKey, ip)) return respond({ error: 'Muitas tentativas. Aguarde um pouco e tente novamente.' }, 429)
  } catch (reason) {
    console.error('assinatura-cadastro rate limit', reason)
    return respond({ error: 'Cadastro indisponível no momento.' }, 503)
  }

  const db = createClient(baseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: planoRow, error: planoError } = await db.from('planos').select('id, nome, preco_mensal_centavos, ativo').eq('id', plano).maybeSingle()
  if (planoError) return respond({ error: 'Cadastro indisponível no momento.' }, 503)
  if (!planoRow?.ativo || planoRow.preco_mensal_centavos == null) return respond({ error: 'Plano indisponível.' }, 400)

  const livre = await db.rpc('login_disponivel', { p_login: login })
  if (livre.error) return respond({ error: 'Cadastro indisponível no momento.' }, 503)
  if (livre.data !== true) return respond({ error: 'Esse login já está em uso. Escolha outro.' }, 409)

  const senhaHash = await bcrypt.hash(senha, 10)
  const { data: pedido, error } = await db.from('cadastros_pendentes').insert({
    plano_id: planoRow.id, tipo, nome_organizacao: organizacao, nome_responsavel: nome, login, email, senha_hash: senhaHash,
    valor_centavos: planoRow.preco_mensal_centavos,
  }).select('id, numero, expira_em').single()
  if (error) {
    if (error.code === '23505') return respond({ error: 'Esse login já está em uso. Escolha outro.' }, 409)
    console.error('assinatura-cadastro insert', error.message)
    return respond({ error: 'Não foi possível registrar o pedido.' }, 500)
  }

  const resumo = { id: pedido.id, numero: pedido.numero, expira_em: pedido.expira_em, plano: planoRow.nome, valor_centavos: planoRow.preco_mensal_centavos, login: loginBruto }
  const config = asaasConfig()
  if (!config) return respond({ ok: true, pedido: resumo, pagamento: { disponivel: false } })

  // Asaas: cliente → assinatura mensal (o cliente escolhe Pix, boleto ou cartão na fatura) → link da 1ª fatura.
  try {
    const cliente = await asaas<{ id: string }>(config, 'POST', '/customers', {
      name: tipo === 'imobiliaria' ? organizacao : nome, cpfCnpj: documento, email, mobilePhone: telefone || undefined,
      externalReference: pedido.id, notificationDisabled: false,
    })
    const assinatura = await asaas<{ id: string }>(config, 'POST', '/subscriptions', {
      customer: cliente.id, billingType: 'UNDEFINED', cycle: 'MONTHLY', nextDueDate: todayInBrazil(),
      value: planoRow.preco_mensal_centavos / 100, description: `RDS Imóveis · plano ${planoRow.nome} (pedido ${pedido.numero})`,
      externalReference: pedido.id,
    })
    const cobrancas = await asaas<{ data: Array<{ invoiceUrl?: string }> }>(config, 'GET', `/subscriptions/${assinatura.id}/payments`)
    const fatura = cobrancas.data?.[0]?.invoiceUrl ?? null
    await db.from('cadastros_pendentes').update({ gateway: 'asaas', gateway_cliente_id: cliente.id, gateway_pedido_id: assinatura.id, fatura_url: fatura }).eq('id', pedido.id)
    return respond({ ok: true, pedido: resumo, pagamento: { disponivel: Boolean(fatura), url: fatura } })
  } catch (reason) {
    const message = reason instanceof Error ? reason.message : String(reason)
    console.error('assinatura-cadastro asaas', message)
    // Libera o login para tentar de novo.
    await db.from('cadastros_pendentes').update({ status: 'cancelado', erro: message.slice(0, 500) }).eq('id', pedido.id)
    return respond({ error: /cpf|cnpj/i.test(message) ? 'O Asaas recusou o CPF/CNPJ informado. Confira e tente de novo.' : 'Não foi possível iniciar o pagamento agora. Tente de novo em alguns minutos.' }, 502)
  }
})
