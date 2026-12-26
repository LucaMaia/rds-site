// Testa a etapa 2 (isolamento completo + membros) num Postgres local (PGlite), sem tocar no banco de produção.
// A base reproduz o esquema e as políticas atuais (saas_base_etapa2.sql); aplica a etapa 1 e a etapa 2 por cima de dados
// que já existem, como em produção. Rodar: npm run test:db
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
const db = new PGlite()
const file = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const A = id(1), C = id(2), X = id(3), G = id(4), N = id(5)       // admin RDS, consultor RDS, corretor B, gerente B, novo RDS
const P1 = id(101), P2 = id(102), PB = id(201), B = id(900)
let fails = 0
const ok = (cond, msg) => { console.log(`${cond ? 'ok  ' : 'FALHA'} ${msg}`); if (!cond) fails++ }
const as = async (user, sql, params) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${user ?? ''}', false); set role ${user ? 'authenticated' : 'anon'};`)
  try { return await db.query(sql, params) } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false)`) }
}
const n = async (user, sql) => (await as(user, `select count(*)::int n from (${sql}) x`)).rows[0].n
const fails_with = async (user, sql, re) => { try { await as(user, sql); return false } catch (e) { return re ? re.test(e.message) : true } }
const affected = async (user, sql) => (await as(user, sql)).affectedRows

// --- Banco como está hoje, com dados --------------------------------------------------------------------------------
await db.exec(file('./saas_base_etapa2.sql'))
await db.exec(`
  insert into auth.users (id, email, raw_user_meta_data) values ('${A}', 'admin@rds.local', '{"full_name":"Admin"}'), ('${C}', 'consulta@rds.local', '{}'),
    ('${X}', 'corretor@imobb.com', '{"full_name":"Corretor B"}'), ('${G}', 'gerente@imobb.com', '{}'), ('${N}', 'novo@rds.local', '{}');
  insert into public.profiles (id, role, full_name) values ('${A}', 'admin', 'Admin'), ('${C}', 'consultor', 'Consulta');
  insert into public.regioes_bairros values ('asa sul', 'Asa Sul', 'Plano Piloto');
  insert into public.properties (id, code, title, type, status, state, city, neighborhood, sale_price, owner_name, owner_phone, created_at, updated_at) values
    ('${P1}', 'IMV-1', 'Casa 1', 'Casa', 'PUBLICADO', 'DF', 'Brasília', 'Asa Sul', 900000, 'Dono Um', '61999990000', '2026-01-01', '2026-01-02'),
    ('${P2}', 'IMV-2', 'Casa 2', 'Casa', 'CRIADO', 'DF', 'Brasília', 'Asa Sul', 500000, 'Dono Dois', null, '2026-01-01', '2026-01-02');
  insert into public.property_images (property_id, url, display_order) values ('${P1}', 'u1', 0), ('${P1}', 'u2', 1), ('${P2}', 'u3', 0);
  insert into public.property_videos (property_id, url) values ('${P1}', 'v1');
  insert into public.property_links (property_id, name, url) values ('${P1}', 'Tour', 'https://x');
  insert into public.property_status_history (property_id, to_status) values ('${P1}', 'PUBLICADO');
  insert into public.imovel_integracoes (imovel_id, portal) values ('${P1}', 'olx');
  insert into public.imovel_propostas (imovel_id, recebida_em, interessado, valor) values ('${P1}', '2026-02-01', 'Fulano', 850000);
  insert into public.imovel_visitas (imovel_id, visitada_em, interessado) values ('${P1}', '2026-02-01', 'Fulano');
  insert into public.imovel_links_proprietario (imovel_id, token) values ('${P1}', 'tok1');
  insert into public.imovel_acompanhamento_historico (imovel_id, registro, registro_id, acao) values ('${P1}', 'proposta', '${id(55)}', 'criou');
  insert into public.property_interactions (property_id, property_code, property_title, property_neighborhood, property_city, property_state, property_type, property_purpose, property_status, property_created_at, interaction_type, interaction_source)
    values ('${P1}', 'IMV-1', 'Casa 1', 'Asa Sul', 'Brasília', 'DF', 'Casa', 'VENDA', 'PUBLICADO', now(), 'whatsapp_click', 'site'),
           (null, 'IMV-0', 'Excluído', 'Asa Sul', 'Brasília', 'DF', 'Casa', 'VENDA', 'PUBLICADO', now(), 'contact_received', 'site');
  insert into storage.objects (bucket_id, name) values ('property-images', '${P1}/foto.jpg'), ('property-images', 'kenlo/${P1}/k.jpg'),
    ('property-images', 'team/captor/a.jpg'), ('property-images', 'site/logo.png');
  delete from public.gatilhos_disparados;`)
const contar = async () => (await db.query(`select (select count(*) from public.property_images) || ',' || (select count(*) from public.property_videos) || ',' ||
  (select count(*) from public.property_links) || ',' || (select count(*) from public.property_status_history) || ',' || (select count(*) from public.imovel_integracoes) || ',' ||
  (select count(*) from public.imovel_propostas) || ',' || (select count(*) from public.imovel_visitas) || ',' || (select count(*) from public.imovel_links_proprietario) || ',' ||
  (select count(*) from public.imovel_acompanhamento_historico) || ',' || (select count(*) from public.property_interactions) || ',' || (select count(*) from storage.objects) || ',' ||
  (select string_agg(updated_at::text, ',' order by code) from public.properties) c`)).rows[0].c
const antes = await contar()

await db.exec(file('../migrations/20261227120000_saas_organizacoes.sql'))
const etapa2 = file('../migrations/20261228120000_saas_isolamento.sql')
await db.exec(etapa2)
await db.exec(etapa2) // idempotente
console.log('etapas 1 e 2 aplicadas (a 2 duas vezes)')

// --- Dados preservados ----------------------------------------------------------------------------------------------
ok(await contar() === antes, 'nenhum registro sumiu e nenhuma data de atualização mudou')
ok((await db.query('select count(*)::int n from public.gatilhos_disparados')).rows[0].n === 0, 'nenhum gatilho disparou')
ok((await db.query('select bool_and(organizacao_id = public.organizacao_padrao()) b from public.property_interactions')).rows[0].b, 'interações atuais (inclusive de imóvel excluído) ficaram na RDS')
ok((await db.query(`select owner_name from public.properties where id = '${P1}'`)).rows[0].owner_name === 'Dono Um', 'nome do proprietário continua gravado')

// --- RDS funciona como antes ------------------------------------------------------------------------------------------
ok(await n(A, 'select * from public.property_images') === 3, 'admin vê as 3 fotos')
ok(await n(C, 'select * from public.property_images') === 3, 'consultor vê as 3 fotos')
ok(await n(A, 'select * from public.property_interactions') === 2, 'admin vê as 2 interações')
ok(await n(C, 'select * from public.imovel_propostas') === 1 && await n(C, 'select * from public.imovel_links_proprietario') === 1 && await n(C, 'select * from public.imovel_acompanhamento_historico') === 1, 'consultor lê propostas, links e histórico do acompanhamento')
ok(await n(A, 'select * from public.imovel_integracoes') === 1 && await n(A, 'select * from public.property_status_history') === 1, 'admin vê integrações e histórico de status')
ok(await affected(A, `insert into public.property_images (property_id, url) values ('${P1}', 'u4')`) === 1, 'admin adiciona foto')
ok(await fails_with(C, `insert into public.property_images (property_id, url) values ('${P1}', 'u5')`), 'consultor não adiciona foto')
ok(await affected(C, `insert into public.imovel_propostas (imovel_id, recebida_em, interessado, valor) values ('${P1}', '2026-02-02', 'Ciclano', 1)`) === 1, 'consultor registra proposta (como antes)')
ok(await affected(C, `delete from public.imovel_propostas where interessado = 'Ciclano'`) === 0, 'consultor não exclui proposta')
ok(await affected(A, `delete from public.imovel_propostas where interessado = 'Ciclano'`) === 1, 'admin exclui proposta')
ok((await as(A, `select public.acompanhamento_admin('${P1}') r`)).rows[0].r?.imovel?.codigo === 'IMV-1', 'admin abre o acompanhamento')
ok((await as(C, `select public.acompanhamento_admin('${P1}') r`)).rows[0].r?.imovel?.codigo === 'IMV-1', 'consultor abre o acompanhamento')
ok((await as(A, `select public.gerar_link_acompanhamento('${P1}') t`)).rows[0].t === 'tok1', 'admin pega o link do proprietário')
ok(await fails_with(C, `select public.gerar_link_acompanhamento('${P1}')`, /Apenas administradores/), 'consultor não gera link')
for (const path of [`${P1}/nova.jpg`, `kenlo/${P1}/k2.jpg`, 'team/captor/b.jpg', 'site/logo2.png']) {
  ok(await affected(A, `insert into storage.objects (bucket_id, name) values ('property-images', '${path}')`) === 1, `admin envia arquivo ${path.replace(P1, 'imóvel')}`)
}
ok(await fails_with(C, `insert into storage.objects (bucket_id, name) values ('property-images', '${P1}/c.jpg')`), 'consultor não envia arquivo')
ok(await affected(A, `delete from storage.objects where name = 'site/logo2.png'`) === 1, 'admin apaga arquivo da RDS')
ok(await n(A, 'select * from public.imoveis_inteligencia') === 2, 'inteligência de mercado da RDS com os 2 imóveis')

// --- Site público ---------------------------------------------------------------------------------------------------
const pub = (await as(null, 'select owner_name, owner_phone, code from public.public_properties')).rows
ok(pub.length === 1 && pub[0].code === 'IMV-1', 'site público continua mostrando o imóvel publicado')
ok(pub[0].owner_name === null && pub[0].owner_phone === null, 'site público NÃO expõe nome e telefone do proprietário')
ok(await n(null, 'select * from public.property_images') === 3, 'visitante vê as fotos do imóvel publicado')
ok(await fails_with(null, 'select * from public.properties') || await n(null, 'select * from public.properties') === 0, 'visitante não lê a tabela de imóveis')

// --- Segunda empresa ------------------------------------------------------------------------------------------------
await db.exec(`insert into public.organizacoes (id, nome, slug, tipo) values ('${B}', 'Imob B', 'imob-b', 'imobiliaria');
  insert into public.assinaturas (organizacao_id, plano_id, status) values ('${B}', 'pro', 'ativa');
  insert into public.organizacao_membros (organizacao_id, user_id, papel) values ('${B}', '${G}', 'gerente'), ('${B}', '${X}', 'corretor');`)
ok(await affected(X, `insert into public.properties (id, code, title, type, status, state, city, neighborhood, owner_name) values ('${PB}', 'IMV-1', 'Apto B', 'Apartamento', 'PUBLICADO', 'DF', 'Brasília', 'Asa Sul', 'Dono B')`) === 1, 'B usa o mesmo código IMV-1 (código único por empresa)')
ok(await fails_with(X, `insert into public.properties (code, title, type) values ('IMV-1', 'Repetido', 'Casa')`), 'código repetido dentro da mesma empresa é recusado')
ok(await affected(X, `insert into public.property_images (property_id, url) values ('${PB}', 'b1')`) === 1, 'corretor B adiciona foto ao próprio imóvel')
ok(await fails_with(X, `insert into public.property_images (property_id, url) values ('${P1}', 'invasao')`), 'corretor B não adiciona foto em imóvel da RDS')
ok(await affected(X, `insert into public.imovel_integracoes (imovel_id, portal) values ('${PB}', 'olx')`) === 1 && await fails_with(X, `insert into public.imovel_integracoes (imovel_id, portal) values ('${P2}', 'dfimoveis')`), 'corretor B marca portal no próprio imóvel, não no da RDS')
ok(await n(X, `select * from public.property_images where property_id = '${PB}'`) === 1 && await n(X, `select * from public.property_images where property_id = '${P2}'`) === 0, 'B vê a própria foto e não vê fotos de imóvel não publicado da RDS (as do site são públicas)')
ok(await n(A, `select * from public.property_images where property_id = '${PB}'`) === 0 && await n(C, `select * from public.property_images where property_id = '${PB}'`) === 0, 'RDS não vê fotos da B')
ok(await fails_with(A, `insert into public.property_images (property_id, url) values ('${PB}', 'x')`), 'RDS não adiciona foto na B')
ok(await affected(A, `update public.property_images set url = 'x' where property_id = '${PB}'`) === 0, 'RDS não altera foto da B')
ok(await n(X, 'select * from public.imovel_propostas') === 0 && await n(X, 'select * from public.property_interactions') === 0 && await n(X, `select * from public.imovel_integracoes where imovel_id <> '${PB}'`) === 0, 'B não vê propostas, interações nem integrações da RDS')
ok(await n(A, `select * from public.imovel_integracoes where imovel_id = '${PB}'`) === 0, 'RDS não vê portais marcados da B')
ok(await affected(X, `insert into public.imovel_propostas (imovel_id, recebida_em, interessado, valor) values ('${PB}', '2026-03-01', 'Cliente B', 1)`) === 1, 'corretor B registra proposta no próprio imóvel')
ok(await fails_with(C, `insert into public.imovel_propostas (imovel_id, recebida_em, interessado, valor) values ('${PB}', '2026-03-01', 'x', 1)`), 'consultor da RDS não registra proposta na B')
ok(await affected(X, `delete from public.imovel_propostas where interessado = 'Cliente B'`) === 0, 'corretor B não exclui proposta')
ok(await affected(G, `delete from public.imovel_propostas where interessado = 'Cliente B'`) === 1, 'gerente B exclui proposta')
await db.exec(`insert into public.property_interactions (property_id, property_code, property_title, property_neighborhood, property_city, property_state, property_type, property_purpose, property_status, property_created_at, interaction_type, interaction_source)
  values ('${PB}', 'IMV-1', 'Apto B', 'Asa Sul', 'Brasília', 'DF', 'Apartamento', 'VENDA', 'PUBLICADO', now(), 'contact_received', 'site')`)
ok(await n(X, 'select * from public.property_interactions') === 1 && await n(A, 'select * from public.property_interactions') === 2, 'interação do imóvel B vai para a B (RDS continua com 2)')
ok(await n(null, `select * from public.public_properties where id = '${PB}'`) === 0 && await n(null, `select * from public.property_images where property_id = '${PB}'`) === 0, 'imóvel da B não aparece no site da RDS')
ok((await db.query(`select count(*)::int n from public.imoveis_inteligencia where id = '${PB}'`)).rows[0].n === 0, 'imóvel da B fica fora da inteligência de mercado e do histórico de preços da RDS')
ok(await fails_with(A, `select public.acompanhamento_admin('${PB}')`, /não encontrado/), 'admin da RDS não abre o acompanhamento da B')
ok((await as(X, `select public.acompanhamento_admin('${PB}') r`)).rows[0].r?.imovel?.codigo === 'IMV-1', 'corretor B abre o acompanhamento do próprio imóvel')
ok(await fails_with(X, `select public.acompanhamento_admin('${P1}')`, /não encontrado/), 'B não abre o acompanhamento da RDS')
ok(typeof (await as(X, `select public.gerar_link_acompanhamento('${PB}') t`)).rows[0].t === 'string', 'corretor B gera o link do proprietário')
ok(await fails_with(A, `select public.gerar_link_acompanhamento('${PB}')`), 'RDS não gera link da B')

// Arquivos
ok(await affected(X, `insert into storage.objects (bucket_id, name) values ('property-images', '${PB}/b.jpg')`) === 1, 'corretor B envia foto na pasta do próprio imóvel')
for (const path of [`${P1}/x.jpg`, 'team/captor/x.jpg', 'site/x.png', `org/${B}/team/x.jpg`, `kenlo/${PB}/x.jpg`]) {
  ok(await fails_with(X, `insert into storage.objects (bucket_id, name) values ('property-images', '${path}')`), `corretor B não envia em ${path.replace(P1, 'imóvel-RDS').replace(PB, 'imóvel-B').replace(B, 'B')}`)
}
ok(await affected(G, `insert into storage.objects (bucket_id, name) values ('property-images', 'org/${B}/team/g.jpg')`) === 1, 'gerente B envia foto da equipe na pasta da B')
ok(await fails_with(A, `insert into storage.objects (bucket_id, name) values ('property-images', '${PB}/y.jpg')`) && await fails_with(A, `insert into storage.objects (bucket_id, name) values ('property-images', 'org/${B}/y.jpg')`), 'RDS não envia arquivo nas pastas da B')
ok(await affected(A, `delete from storage.objects where name in ('${PB}/b.jpg', 'org/${B}/team/g.jpg')`) === 0, 'RDS não apaga arquivos da B')
ok(await affected(X, `delete from storage.objects where name = '${P1}/foto.jpg'`) === 0, 'B não apaga arquivos da RDS')

// --- Papéis antigos e membros -----------------------------------------------------------------------------------------
await db.exec(`insert into public.profiles (id, role) values ('${N}', 'admin')`)
ok((await db.query(`select papel from public.organizacao_membros where user_id = '${N}'`)).rows[0]?.papel === 'administrador', 'perfil admin criado do jeito antigo vira administrador da RDS')
ok((await as(N, 'select public.is_admin() a')).rows[0].a === true, 'e entra como admin')
await db.exec(`delete from public.organizacao_membros where user_id = '${N}'`)
ok((await as(N, 'select public.is_admin() a')).rows[0].a === false, 'admin sem vínculo com a RDS não tem acesso')
await db.exec(`insert into public.organizacao_membros values (public.organizacao_padrao(), '${N}', 'leitura')`)

const rds = (await as(A, 'select public.membros_da_organizacao() m')).rows[0].m
ok(rds.length === 3 && rds[0].papel === 'proprietario' && rds[0].login === 'admin' && rds[0].eu, `admin lista a equipe da RDS (${rds.map((m) => `${m.login}:${m.papel}`).join(', ')})`)
const eqB = (await as(G, 'select public.membros_da_organizacao() m')).rows[0].m
ok(eqB.length === 2 && eqB.every((m) => m.login.endsWith('@imobb.com')), 'gerente B lista só a equipe da B')
ok((await as(G, `select public.pode_adicionar_membro('corretor')::text o`)).rows[0].o === B, 'gerente B pode cadastrar corretor')
ok(await fails_with(G, `select public.pode_adicionar_membro('administrador')`, /não permite/), 'gerente B não cria administrador')
ok(await fails_with(X, `select public.pode_adicionar_membro('corretor')`, /Apenas a gestão/), 'corretor não cadastra ninguém')
ok(await fails_with(G, `select public.alterar_papel_membro('${X}', 'administrador')`, /não permite/), 'gerente não promove a administrador')
ok(await fails_with(G, `select public.alterar_papel_membro('${G}', 'leitura')`, /próprio papel/), 'ninguém muda o próprio papel')
await as(G, `select public.alterar_papel_membro('${X}', 'leitura')`)
ok(await fails_with(X, `insert into public.properties (code, title, type) values ('B-9', 'x', 'Casa')`), 'corretor rebaixado a somente leitura não cadastra mais')
ok(await fails_with(G, `select public.alterar_papel_membro('${C}', 'gerente')`, /não encontrado/), 'gerente B não mexe em membro da RDS')
await as(A, `select public.alterar_papel_membro('${C}', 'gerente')`)
ok((await db.query(`select role from public.profiles where id = '${C}'`)).rows[0].role === 'consultor', 'RDS: gerente continua com perfil consultor')
ok(await affected(C, `update public.properties set title = 'Casa 2 revisada' where id = '${P2}'`) === 1, 'RDS: consultor promovido a gerente passa a editar imóveis')
await as(A, `select public.alterar_papel_membro('${C}', 'administrador')`)
ok((await db.query(`select role from public.profiles where id = '${C}'`)).rows[0].role === 'admin', 'RDS: administrador recebe perfil admin')
ok(await fails_with(C, `select public.alterar_papel_membro('${A}', 'leitura')`, /não permite/), 'administrador não rebaixa o proprietário')
await as(A, `select public.remover_membro('${C}')`)
ok((await db.query(`select count(*)::int n from public.profiles where id = '${C}'`)).rows[0].n === 0 && await n(C, 'select * from public.properties') === 0, 'RDS: removido perde o acesso')
ok(await fails_with(A, `select public.remover_membro('${A}')`, /si mesmo/), 'ninguém remove a si mesmo')

const resumo = (await as(A, 'select public.minha_organizacao() r')).rows[0].r
const resumoB = (await as(G, 'select public.minha_organizacao() r')).rows[0].r
ok(resumo.padrao === true && resumoB.padrao === false && resumoB.papel === 'gerente', 'resumo diz se é a RDS (módulos do site, portais e YouTube)')

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK')
process.exit(fails ? 1 : 0)
