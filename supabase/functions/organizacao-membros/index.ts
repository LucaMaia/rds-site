// Cadastra um membro na organização de quem pediu: cria a conta de acesso (login + senha) e dá o papel escolhido.
// A permissão é conferida no banco, com a sessão de quem pediu (pode_adicionar_membro): só proprietário,
// administrador e gerente; gerente não cria administrador. O limite de usuários do plano também é do banco.
// Trocar papel e remover são funções do banco (alterar_papel_membro, remover_membro), sem passar por aqui.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsFor, jsonResponder } from '../_shared/youtube.ts'

const PAPEIS = ['proprietario', 'administrador', 'gerente', 'corretor', 'leitura']
const LOGIN = /^[a-z0-9][a-z0-9._-]{2,40}$/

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
  const authorization = request.headers.get('authorization') ?? ''
  if (!baseUrl || !serviceKey || !anonKey) return respond({ error: 'Função não configurada.' }, 503)
  if (!/^Bearer\s+\S+/i.test(authorization)) return respond({ error: 'Faça login novamente.' }, 401)

  let body: Record<string, unknown>
  try {
    const raw = await request.text()
    if (raw.length > 2000) return respond({ error: 'Solicitação grande demais.' }, 413)
    body = JSON.parse(raw)
  } catch {
    return respond({ error: 'Conteúdo inválido.' }, 400)
  }
  const nome = typeof body.nome === 'string' ? body.nome.trim().slice(0, 80) : ''
  const loginBruto = typeof body.login === 'string' ? body.login.trim().toLowerCase() : ''
  const senha = typeof body.senha === 'string' ? body.senha : ''
  const papel = typeof body.papel === 'string' ? body.papel : ''
  if (!nome) return respond({ error: 'Informe o nome.' }, 400)
  if (!PAPEIS.includes(papel)) return respond({ error: 'Papel inválido.' }, 400)
  // Mesmo formato do login do painel: usuário simples vira usuario@rds.local; e-mail fica como está.
  const email = loginBruto.includes('@') ? loginBruto : `${loginBruto}@rds.local`
  if (loginBruto.includes('@') ? !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 120 : !LOGIN.test(loginBruto)) {
    return respond({ error: 'Login inválido: use letras minúsculas, números, ponto, hífen ou um e-mail.' }, 400)
  }
  if (senha.length < 8 || senha.length > 72) return respond({ error: 'A senha precisa ter de 8 a 72 caracteres.' }, 400)

  // Permissão, com a sessão de quem pediu: devolve a organização.
  const comoUsuario = createClient(baseUrl, anonKey, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } })
  const permissao = await comoUsuario.rpc('pode_adicionar_membro', { p_papel: papel })
  if (permissao.error || typeof permissao.data !== 'string') return respond({ error: permissao.error?.message ?? 'Sem permissão.' }, 403)
  const organizacao = permissao.data

  const db = createClient(baseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const criado = await db.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { full_name: nome } })
  if (criado.error || !criado.data.user) {
    const existe = /already|registered|exists/i.test(criado.error?.message ?? '')
    return respond({ error: existe ? 'Já existe uma conta com esse login. Escolha outro.' : 'Não foi possível criar a conta.' }, existe ? 409 : 500)
  }
  const userId = criado.data.user.id

  const membro = await db.from('organizacao_membros').insert({ organizacao_id: organizacao, user_id: userId, papel })
  if (membro.error) {
    await db.auth.admin.deleteUser(userId) // não deixa conta solta (ex.: limite do plano)
    return respond({ error: /Limite do plano/.test(membro.error.message) ? membro.error.message : 'Não foi possível adicionar à equipe.' }, 400)
  }
  // Na RDS o perfil antigo (admin/consultor) acompanha o papel.
  const sync = await db.rpc('sincroniza_perfil_rds', { p_user: userId })
  if (sync.error) console.error('sincroniza_perfil_rds', sync.error.message)
  const padrao = await db.from('organizacoes').select('padrao').eq('id', organizacao).maybeSingle()
  if (padrao.data?.padrao) await db.from('profiles').update({ full_name: nome }).eq('id', userId)

  return respond({ ok: true, user_id: userId, login: loginBruto })
})
