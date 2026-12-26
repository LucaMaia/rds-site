// Testa a migration de organizações num Postgres local (PGlite), sem tocar no banco de produção. Rodar: npm run test:db
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
const db = new PGlite()
const A = '00000000-0000-0000-0000-00000000000a', C = '00000000-0000-0000-0000-00000000000c', X = '00000000-0000-0000-0000-0000000000b1'
let fails = 0
const ok = (cond, msg) => { console.log(`${cond ? 'ok  ' : 'FALHA'} ${msg}`); if (!cond) fails++ }
const as = async (user, sql, params) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${user ?? ''}', false); set role ${user ? 'authenticated' : 'anon'};`)
  try { return await db.query(sql, params) } finally { await db.exec('reset role') }
}
const fails_with = async (user, sql, re) => { try { await as(user, sql); return false } catch (e) { return re ? re.test(e.message) : true } }

await db.exec(readFileSync(new URL('./saas_base.sql', import.meta.url), 'utf8'))
const migration = readFileSync(new URL('../migrations/20261227120000_saas_organizacoes.sql', import.meta.url), 'utf8')
await db.exec(migration)
await db.exec(migration) // idempotente
console.log('migração aplicada (2x)')

const rows = (await db.query(`select p.updated_at::text u, p.organizacao_id = public.organizacao_padrao() as rds from public.properties p`)).rows
ok(rows.every((r) => r.rds), 'imóveis atuais ficaram na RDS')
ok(rows.every((r) => r.u.startsWith('2026-01-02')), 'data de atualização dos imóveis NÃO mudou')
ok((await db.query('select count(*)::int n from public.gatilhos_disparados')).rows[0].n === 0, 'nenhum gatilho de imóvel disparou')
ok((await db.query(`select papel from public.organizacao_membros where user_id = '${A}'`)).rows[0]?.papel === 'proprietario', 'admin virou proprietário')
ok((await db.query(`select papel from public.organizacao_membros where user_id = '${C}'`)).rows[0]?.papel === 'leitura', 'consultor virou somente leitura')
ok((await db.query(`select status from public.assinaturas`)).rows[0]?.status === 'cortesia', 'RDS com assinatura cortesia')

// Comportamento atual preservado
ok((await as(A, 'select count(*)::int n from public.properties')).rows[0].n === 3, 'admin vê os 3 imóveis')
const novo = await as(A, `insert into public.properties (code, title, status) values ('IMV-4', 'Nova', 'PUBLICADO') returning organizacao_id = public.organizacao_padrao() as rds`)
ok(novo.rows[0].rds, 'admin cadastra sem informar organização → vai para a RDS')
ok((await as(A, `update public.properties set title = 'Casa 1 editada' where code = 'IMV-1'`)).affectedRows === 1, 'admin edita')
ok((await as(C, 'select count(*)::int n from public.properties')).rows[0].n === 4, 'consultor vê os imóveis')
ok((await as(C, `update public.properties set title = 'x' where code = 'IMV-2'`)).affectedRows === 0, 'consultor não edita')
ok(await fails_with(C, `insert into public.properties (code, title) values ('IMV-9', 'x')`), 'consultor não cadastra')
ok(await fails_with(null, 'select count(*)::int n from public.properties') || (await as(null, 'select count(*)::int n from public.properties')).rows[0].n === 0, 'visitante sem login não lê a tabela')
ok(await fails_with(null, 'select * from public.organizacoes'), 'visitante sem login não lê organizações')

// Segunda organização: isolamento
await db.exec(`insert into public.organizacoes (id, nome, slug, tipo) values ('00000000-0000-0000-0000-0000000000bb', 'Imob B', 'imob-b', 'imobiliaria');
  insert into public.planos (id, nome, limite_imoveis_ativos, limite_usuarios) values ('teste', 'Teste', 1, 1);
  insert into public.assinaturas (organizacao_id, plano_id, status) values ('00000000-0000-0000-0000-0000000000bb', 'teste', 'ativa');
  insert into public.organizacao_membros values ('00000000-0000-0000-0000-0000000000bb', '${X}', 'corretor');`)
ok((await as(X, 'select count(*)::int n from public.properties')).rows[0].n === 0, 'corretor da imobiliária B não vê imóveis da RDS')
const b = await as(X, `insert into public.properties (code, title, status) values ('B-1', 'Apto B', 'PUBLICADO') returning organizacao_id::text o`)
ok(b.rows[0].o === '00000000-0000-0000-0000-0000000000bb', 'cadastro do corretor B vai para a organização B')
ok((await as(X, 'select count(*)::int n from public.properties')).rows[0].n === 1, 'B vê só o próprio imóvel')
ok((await as(A, `select count(*)::int n from public.properties where code = 'B-1'`)).rows[0].n === 0, 'admin da RDS não vê o imóvel da B')
ok((await as(C, `select count(*)::int n from public.properties where code = 'B-1'`)).rows[0].n === 0, 'consultor da RDS não vê o imóvel da B')
ok(await fails_with(X, `insert into public.properties (code, title, organizacao_id) values ('B-x', 'x', public.organizacao_padrao())`), 'B não grava imóvel na RDS')
ok((await as(A, `update public.properties set title = 'invadido' where code = 'B-1'`)).affectedRows === 0, 'RDS não altera imóvel da B')
ok((await as(X, `delete from public.properties where code = 'B-1'`)).affectedRows === 0, 'corretor não exclui imóvel')
ok(await fails_with(X, `insert into public.properties (code, title, status) values ('B-2', 'Apto B2', 'PUBLICADO')`, /Limite do plano atingido/), 'limite de imóveis ativos do plano barra a 2ª publicação')
ok((await as(X, `insert into public.properties (code, title, status) values ('B-3', 'Rascunho', 'CRIADO') returning id`)).rows.length === 1, 'rascunho não conta no limite')
ok(await fails_with(null, `select 1`) === false, 'sanidade')
try { await db.exec(`insert into auth.users values ('00000000-0000-0000-0000-0000000000b2'); insert into public.organizacao_membros values ('00000000-0000-0000-0000-0000000000bb', '00000000-0000-0000-0000-0000000000b2', 'leitura')`); ok(false, 'limite de usuários') } catch (e) { ok(/Limite do plano atingido/.test(e.message), 'limite de usuários do plano barra o 2º usuário') }
ok(await fails_with(X, `insert into public.organizacao_membros values ('00000000-0000-0000-0000-0000000000bb', '${A}', 'proprietario')`), 'membro não se adiciona/promove pela API')
ok(await fails_with(X, `update public.assinaturas set status = 'cortesia'`) || (await as(X, `update public.assinaturas set status = 'cortesia'`)).affectedRows === 0, 'membro não altera a própria assinatura')
ok((await as(X, 'select count(*)::int n from public.assinaturas')).rows[0].n === 0, 'corretor não vê dados da assinatura (só gestão)')
await db.exec(`update public.assinaturas set status = 'suspensa' where organizacao_id = '00000000-0000-0000-0000-0000000000bb'`)
ok(await fails_with(X, `update public.properties set status = 'PUBLICADO' where code = 'B-3'`, /suspensa/), 'assinatura suspensa bloqueia novas publicações')

const resumo = (await as(A, 'select public.minha_organizacao() r')).rows[0].r
ok(resumo?.nome === 'RDS Imóveis' && resumo.papel === 'proprietario' && resumo.uso.imoveis_ativos === 3 && resumo.uso.usuarios === 2, `resumo da RDS: ${JSON.stringify(resumo?.uso)} plano ${resumo?.plano?.nome}`)
console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK')
process.exit(fails ? 1 : 0)
