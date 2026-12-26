// Testa a etapa 3a (planos no site + pedidos de cadastro antes do pagamento) num Postgres local (PGlite). Rodar: npm run test:db
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
const db = new PGlite()
const file = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const A = '00000000-0000-0000-0000-000000000001'
let fails = 0
const ok = (cond, msg) => { console.log(`${cond ? 'ok  ' : 'FALHA'} ${msg}`); if (!cond) fails++ }
const as = async (user, sql) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${user ?? ''}', false); set role ${user ? 'authenticated' : 'anon'};`)
  try { return await db.query(sql) } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false)`) }
}
const fails_with = async (user, sql) => { try { await as(user, sql); return false } catch { return true } }

await db.exec(file('./saas_base_etapa2.sql'))
await db.exec(`insert into auth.users (id, email) values ('${A}', 'admin@rds.local'); insert into public.profiles (id, role) values ('${A}', 'admin');
  insert into public.properties (code, title, type, status, state, city, neighborhood, updated_at) values ('IMV-1', 'Casa', 'Casa', 'PUBLICADO', 'DF', 'Brasília', 'Asa Sul', '2026-01-02');`)
await db.exec(file('../migrations/20261227120000_saas_organizacoes.sql'))
await db.exec(file('../migrations/20261228120000_saas_isolamento.sql'))
// Alguém já ajustou o preço do Pro na tabela: a migração não sobrescreve.
await db.exec(`update public.planos set preco_mensal_centavos = 19900 where id = 'pro'`)
const etapa = file('../migrations/20261229120000_saas_planos_cadastro.sql')
await db.exec(etapa)
await db.exec(etapa) // idempotente
console.log('etapa 3a aplicada (2x)')

const planos = (await as(null, 'select id, preco_mensal_centavos p, destaque, recursos from public.planos order by ordem')).rows
ok(planos.map((p) => p.id).join() === 'start,pro,business', 'visitante sem login vê os 3 planos')
ok(planos[0].p === 9900 && planos[1].p === 19900 && planos[2].p === 49900, 'preços iniciais preenchidos; preço já ajustado não é sobrescrito')
ok(planos[1].destaque && planos.every((p) => p.recursos.itens.length >= 5), 'Pro em destaque e recursos para exibir')
ok((await db.query(`select updated_at::text u from public.properties`)).rows[0].u.startsWith('2026-01-02'), 'imóveis intocados')
ok(await fails_with(null, `update public.planos set preco_mensal_centavos = 1`), 'visitante não altera plano')
ok(await fails_with(null, 'select * from public.cadastros_pendentes'), 'visitante não lê pedidos (têm hash de senha)')
ok(await fails_with(A, 'select * from public.cadastros_pendentes'), 'nem o admin lê pedidos pela API (só o servidor)')
ok(await fails_with(null, `select public.login_disponivel('x@rds.local')`), 'visitante não consulta login (evita varredura)')

ok((await db.query(`select public.login_disponivel('admin@rds.local') d`)).rows[0].d === false, 'login de conta existente não está livre')
ok((await db.query(`select public.login_disponivel('nova@rds.local') d`)).rows[0].d === true, 'login novo está livre')
await db.exec(`insert into public.cadastros_pendentes (plano_id, tipo, nome_organizacao, nome_responsavel, login, senha_hash, valor_centavos)
  values ('pro', 'imobiliaria', 'Imob Nova', 'Maria', 'nova@rds.local', '$2a$10$abcdefghijklmnopqrstuuabcdefghijklmnopqrstuvwxyz12345', 19900)`)
ok((await db.query(`select public.login_disponivel('nova@rds.local') d`)).rows[0].d === false, 'login com pedido aberto fica reservado')
try { await db.exec(`insert into public.cadastros_pendentes (plano_id, tipo, nome_organizacao, nome_responsavel, login, senha_hash, valor_centavos) values ('pro', 'imobiliaria', 'Outra', 'João', 'nova@rds.local', '$2a$10$x', 1)`); ok(false, 'pedido duplicado') } catch { ok(true, 'segundo pedido aberto com o mesmo login é recusado') }
try { await db.exec(`insert into public.cadastros_pendentes (plano_id, tipo, nome_organizacao, nome_responsavel, login, senha_hash, valor_centavos) values ('pro', 'imobiliaria', 'X', 'Y', 'senha@rds.local', 'minhasenha123', 1)`); ok(false, 'senha em texto') } catch { ok(true, 'senha em texto puro é recusada (só hash bcrypt)') }
await db.exec(`update public.cadastros_pendentes set expira_em = now() - interval '1 minute'`)
ok((await db.query(`select public.login_disponivel('nova@rds.local') d`)).rows[0].d === true, 'pedido vencido libera o login')
ok((await db.query(`select status from public.cadastros_pendentes`)).rows[0].status === 'expirado', 'pedido vencido fica como expirado')
ok((await db.query('select count(*)::int n from public.organizacoes')).rows[0].n === 1 && (await db.query('select count(*)::int n from auth.users')).rows[0].n === 1, 'nenhuma conta nem organização criada antes do pagamento')


// Preços e limites definidos (20261230120000)
const limites = file('../migrations/20261230120000_saas_planos_limites.sql')
await db.exec(limites); await db.exec(limites)
const p2 = (await as(null, 'select id, preco_mensal_centavos p, limite_imoveis_ativos i, limite_usuarios u, limite_captadores c from public.planos order by ordem')).rows
ok(JSON.stringify(p2.map((p) => [p.p, p.i, p.u, p.c])) === JSON.stringify([[9900, 15, 1, 1], [25000, 30, 1, 8], [50000, 50, 1, null]]), 'Start 99/15/1/1, Pro 250/30/1/8, Business 500/50/1/sem limite')
await db.exec(`insert into public.organizacoes (id, nome, slug, tipo) values ('00000000-0000-0000-0000-0000000000bb', 'Corretor', 'corretor', 'autonomo');
  insert into public.assinaturas (organizacao_id, plano_id, status) values ('00000000-0000-0000-0000-0000000000bb', 'start', 'ativa');
  insert into public.captors (name, organizacao_id) values ('Primeiro', '00000000-0000-0000-0000-0000000000bb')`)
try { await db.exec(`insert into public.captors (name, organizacao_id) values ('Segundo', '00000000-0000-0000-0000-0000000000bb')`); ok(false, 'limite de captadores') } catch (e) { ok(/Limite do plano atingido: 1 captador/.test(e.message), 'Start barra o 2º captador') }
await db.exec(`insert into public.captors (name) values ('RDS 1'), ('RDS 2'), ('RDS 3')`)
ok((await db.query(`select count(*)::int n from public.captors where organizacao_id = public.organizacao_padrao()`)).rows[0].n === 3, 'RDS (cortesia) cadastra captadores sem limite')
await db.exec(`update public.assinaturas set plano_id = 'business' where organizacao_id = '00000000-0000-0000-0000-0000000000bb'; insert into public.captors (name, organizacao_id) values ('Segundo', '00000000-0000-0000-0000-0000000000bb')`)
ok(true, 'Business cadastra captadores sem limite')

// Ajuste de limites (20261231130000): Start 10 imóveis, Business 30 captadores
const ajuste = file('../migrations/20261231130000_saas_planos_limites_ajuste.sql')
await db.exec(ajuste); await db.exec(ajuste)
const p3 = (await as(null, 'select id, preco_mensal_centavos p, limite_imoveis_ativos i, limite_usuarios u, limite_captadores c, recursos from public.planos order by ordem')).rows
ok(JSON.stringify(p3.map((p) => [p.p, p.i, p.u, p.c])) === JSON.stringify([[9900, 10, 1, 1], [25000, 30, 1, 8], [50000, 50, 1, 30]]), 'Start 99/10/1/1, Pro 250/30/1/8, Business 500/50/1/30')
ok(p3[0].recursos.itens[0] === 'Até 10 imóveis publicados' && p3[2].recursos.itens[2] === 'Até 30 captadores' && p3[0].recursos.itens.length === 7, 'textos dos planos atualizados sem perder itens')
for (let i = 3; i <= 30; i++) await db.exec(`insert into public.captors (name, organizacao_id) values ('C${i}', '00000000-0000-0000-0000-0000000000bb')`)
try { await db.exec(`insert into public.captors (name, organizacao_id) values ('C31', '00000000-0000-0000-0000-0000000000bb')`); ok(false, 'Business barra o 31º') } catch (e) { ok(/Limite do plano atingido: 30 captadores/.test(e.message), 'Business barra o 31º captador') }

// Pagamento pelo Asaas (20261231120000): pedido pago → conta, organização e assinatura
const asaas = file('../migrations/20261231120000_saas_pagamento_asaas.sql')
await db.exec(asaas); await db.exec(asaas)
const PED = '00000000-0000-0000-0000-00000000aaaa', U = '00000000-0000-0000-0000-00000000cccc'
await db.exec(`insert into public.cadastros_pendentes (id, plano_id, tipo, nome_organizacao, nome_responsavel, login, email, senha_hash, valor_centavos, gateway, gateway_cliente_id, gateway_pedido_id, fatura_url)
  values ('${PED}', 'start', 'autonomo', 'Ana Souza Corretora', 'Ana', 'ana@rds.local', 'ana@exemplo.com', '$2a$10$abcdefghijklmnopqrstuuabcdefghijklmnopqrstuvwxyz12345', 9900, 'asaas', 'cus_1', 'sub_1', 'https://sandbox.asaas.com/i/abc')`)
const st = (await as(null, `select public.status_do_pedido('${PED}') s`)).rows[0].s
ok(st.status === 'aguardando_pagamento' && st.login === 'ana' && st.fatura_url, 'visitante consulta a situação do pedido pelo id (com link da fatura)')
ok(await fails_with(null, `select public.ativar_cadastro('${PED}', '${U}')`) && await fails_with(A, `select public.ativar_cadastro('${PED}', '${U}')`), 'ninguém ativa pedido pela API (só o aviso do Asaas, no servidor)')
await db.exec(`insert into auth.users (id, email) values ('${U}', 'ana@rds.local')`)
const org = (await db.query(`select public.ativar_cadastro('${PED}', '${U}')::text o`)).rows[0].o
ok(org && (await db.query(`select public.ativar_cadastro('${PED}', '${U}')::text o`)).rows[0].o === org, 'pagamento confirmado cria a organização (aviso repetido não duplica)')
const resumo = (await as(U, 'select public.minha_organizacao() r')).rows[0].r
ok(resumo.nome === 'Ana Souza Corretora' && resumo.tipo === 'autonomo' && resumo.papel === 'proprietario' && resumo.padrao === false && resumo.plano.id === 'start' && resumo.assinatura.status === 'ativa', 'cliente entra como proprietário da própria organização, plano Start ativo')
ok((await as(U, 'select count(*)::int n from public.properties')).rows[0].n === 0, 'cliente não vê os imóveis da RDS')
ok((await as(U, `insert into public.properties (code, title, type, status, state, city, neighborhood) values ('A-1', 'Apto', 'Apartamento', 'PUBLICADO', 'DF', 'Brasília', 'Asa Sul') returning id`)).rows.length === 1, 'cliente cadastra e publica o próprio imóvel')
ok((await as(null, `select public.status_do_pedido('${PED}') s`)).rows[0].s.status === 'pago' && !(await as(null, `select public.status_do_pedido('${PED}') s`)).rows[0].s.fatura_url, 'pedido aparece como pago (sem link de fatura)')
await db.exec(`select public.registrar_pagamento_asaas('sub_1', 'pay_1', 9900, 'pago', current_date, now(), 'PIX')`)
await db.exec(`select public.registrar_pagamento_asaas('sub_1', 'pay_1', 9900, 'pago', current_date, now(), 'PIX')`)
ok((await db.query(`select count(*)::int n from public.pagamentos`)).rows[0].n === 1, 'pagamento registrado uma vez (aviso repetido não duplica)')
await db.exec(`select public.registrar_pagamento_asaas('sub_1', 'pay_2', 9900, 'atrasado', current_date + 30, null, null)`)
ok((await db.query(`select status from public.assinaturas where organizacao_id = '${org}'`)).rows[0].status === 'inadimplente', 'mensalidade vencida → inadimplente')
await db.exec(`select public.registrar_pagamento_asaas('sub_1', 'pay_2', 9900, 'pago', current_date + 30, now(), 'BOLETO')`)
ok((await db.query(`select status from public.assinaturas where organizacao_id = '${org}'`)).rows[0].status === 'ativa', 'pagou a vencida → volta a ativa')
await db.exec(`select public.cancelar_assinatura_asaas('sub_1')`)
ok((await db.query(`select status from public.assinaturas where organizacao_id = '${org}'`)).rows[0].status === 'cancelada', 'assinatura cancelada no Asaas → cancelada')
await db.exec(`select public.registrar_pagamento_asaas('qualquer', 'pay_x', 1, 'pago', current_date, now(), 'PIX')`)
ok((await db.query(`select status from public.assinaturas where organizacao_id = public.organizacao_padrao()`)).rows[0].status === 'cortesia', 'aviso de outra assinatura não mexe na RDS')
// Painel de assinaturas (20261231140000): só o administrador geral da RDS
const painel = file('../migrations/20261231140000_saas_painel_assinaturas.sql')
await db.exec(painel); await db.exec(painel)
const CONS = '00000000-0000-0000-0000-00000000dddd'
await db.exec(`insert into auth.users (id, email) values ('${CONS}', 'consulta@rds.local'); insert into public.profiles (id, role) values ('${CONS}', 'consultor')`)
const hash = '$2a$10$abcdefghijklmnopqrstuuabcdefghijklmnopqrstuvwxyz12345'
await db.exec(`insert into public.cadastros_pendentes (plano_id, tipo, nome_organizacao, nome_responsavel, login, senha_hash, valor_centavos) values
  ('pro', 'imobiliaria', 'Aberta', 'Bruno', 'b@rds.local', '${hash}', 25000),
  ('business', 'imobiliaria', 'Vencida', 'Carla', 'c@rds.local', '${hash}', 50000)`)
await db.exec(`update public.cadastros_pendentes set expira_em = now() - interval '1 day', criado_em = now() - interval '8 days' where login = 'c@rds.local'`)
const lista = (await as(A, 'select public.painel_assinaturas() l')).rows[0].l
const sit = Object.fromEntries(lista.map((item) => [item.nome_organizacao, item.situacao]))
ok(lista.length === 4 && sit['Aberta'] === 'solicitacao' && sit['Vencida'] === 'solicitacao_expirada' && sit['Ana Souza Corretora'] === 'expirada', 'admin vê solicitação aberta, vencida e assinatura encerrada')
ok(lista.find((item) => item.nome_organizacao === 'Ana Souza Corretora').login === 'ana' && !('senha_hash' in lista[0]), 'login sem @rds.local e sem hash de senha')
ok(lista.find((item) => item.nome_organizacao === 'Ana Souza Corretora').ultimo_pagamento.status === 'pago', 'mostra o último pagamento')
await db.exec(`update public.assinaturas set status = 'ativa', periodo_fim = current_date + 20 where organizacao_id = '${org}'`)
ok((await as(A, 'select public.painel_assinaturas() l')).rows[0].l.find((item) => item.nome_organizacao === 'Ana Souza Corretora').situacao === 'ativa', 'paga e no período → ativa')
await db.exec(`update public.assinaturas set periodo_fim = current_date - 1 where organizacao_id = '${org}'`)
ok((await as(A, 'select public.painel_assinaturas() l')).rows[0].l.find((item) => item.nome_organizacao === 'Ana Souza Corretora').situacao === 'pendente', 'período acabou sem renovar → pendente')
await db.exec(`update public.assinaturas set status = 'suspensa' where organizacao_id = '${org}'`)
ok((await as(A, 'select public.painel_assinaturas() l')).rows[0].l.find((item) => item.nome_organizacao === 'Ana Souza Corretora').situacao === 'bloqueada', 'suspensa → bloqueada')
ok(await fails_with(CONS, 'select public.painel_assinaturas()'), 'consultor (consulta) não vê o painel')
ok(await fails_with(U, 'select public.painel_assinaturas()'), 'cliente não vê o painel')
ok(await fails_with(null, 'select public.painel_assinaturas()'), 'visitante não vê o painel')
console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK')
process.exit(fails ? 1 : 0)
