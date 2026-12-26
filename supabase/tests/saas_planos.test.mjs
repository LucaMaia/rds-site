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

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK')
process.exit(fails ? 1 : 0)
