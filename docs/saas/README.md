# RDS → SaaS imobiliário multiempresa

Auditoria do projeto e plano de evolução em etapas. Última revisão: 27/12/2026.

## 1. Arquitetura atual

| Camada | O que existe |
| --- | --- |
| Front-end | React 19 + Vite + TypeScript, SPA com PWA. `src/App.tsx` (site público, 745 linhas) e `src/AdminPage.tsx` (painel inteiro, ~1.900 linhas). 30 componentes em `src/components`, serviços em `src/lib`. |
| Banco | Supabase Postgres: 38 tabelas, ~45 funções SQL, views públicas (`public_properties`, `public_captors`, `public_brokers`, `public_site_settings`). RLS ligado em todas as tabelas. |
| Funções | 14 Edge Functions (feeds OLX/VRSync e Wimóveis, contato por e-mail, Kenlo, YouTube OAuth/upload/métricas, Instagram, push). Vercel: `api/feed.ts` (XML DF Imóveis), `api/foto.ts` (marca d'água e redimensionamento com sharp, em cache), `api/imovel.ts` (pré-visualização ao compartilhar). |
| Autenticação | Supabase Auth, sem cadastro público. Papéis em `profiles.role`: `admin` (tudo) e `consultor` (somente leitura). Funções `is_admin()` e `is_staff()` usadas em todas as políticas. |

Volume atual (aprox.): 58 imóveis, 1.047 fotos, 2 usuários.

## 2. Funcionalidades existentes (não recriar)

- Site público: busca, filtros, ficha do imóvel, contato por e-mail (Resend) e WhatsApp, PWA.
- Painel: visão geral, imóveis (cadastro por voz e por texto colado, status com histórico, fotos, vídeos, links), equipe (captadores e corretores), e-mails recebidos, cliques no WhatsApp, portais, relatórios, inteligência imobiliária (histórico de preços, avaliação com PDF), métricas do site e do YouTube, notificações push.
- Portais: feeds XML para OLX (VRSync), DF Imóveis e Wimóveis, com fotos com marca d'água; importação da Kenlo.
- Acompanhamento do imóvel: propostas, visitas, link do proprietário, histórico.
- Rastreamento próprio: visualização única por sessão (`eventos_visualizacao`), visitantes e visitas do site (`eventos_site`), cliques no WhatsApp, formulários e e-mails (`property_interactions`), origem `?origem=` (usada nos vídeos do YouTube).

## 3. Problemas encontrados

### Segurança
1. **Crítico: nome e telefone do proprietário são públicos.** A view `public_properties` inclui `owner_name` e `owner_phone` e a ficha pública mostra os dois. O README diz que isso foi decisão de produto, mas expõe dados pessoais (LGPD) e permite que o cliente negocie direto com o proprietário. **Recomendação:** tirar da view pública. Não foi alterado sem a sua confirmação.
2. Tudo é de uma empresa só: `is_admin()` vale para o banco inteiro; `site_settings` tem uma linha só; feeds, funções e o bucket de fotos não separam empresas. A etapa 1 começa a resolver.
3. O bucket `property-images` é público para leitura (correto para fotos de anúncio), e qualquer administrador pode apagar qualquer arquivo; não há pasta por empresa.
4. As views públicas rodam com os direitos do dono (`security_invoker = false`): é de propósito, para o site ler sem login, mas elas precisarão filtrar por empresa.
5. Nenhum segredo no repositório (bom): chaves só nos segredos das funções e da Vercel. A URL do projeto Supabase está fixa em `api/foto.ts` e `vercel.json` (não é segredo, mas acopla).
6. Tabelas internas (eventos, credenciais, canais do YouTube) têm RLS sem política: só funções e serviço acessam (bom).

### Desempenho e escala (meta: 50 mil imóveis)
7. **O painel carrega todos os imóveis e todas as fotos, vídeos, links, históricos e integrações de uma vez**, com `.in('property_id', [todos os ids])`. A URL estoura com algumas centenas de imóveis, bem antes de 50 mil.
8. **O site público baixa todos os imóveis publicados e filtra no navegador.** Funciona com dezenas; com milhares fica lento e caro em tráfego.
9. **Fotos e o plano gratuito:** são ~18 fotos por imóvel. O Supabase Free inclui cerca de 1 GB de arquivos; 50 mil imóveis passariam de 100 GB. Vai precisar de armazenamento externo barato (ex.: Cloudflare R2, com 10 GB grátis e sem custo de saída) ou manter só miniaturas no Supabase.
10. `AdminPage.tsx` concentra o painel inteiro (~1.900 linhas): difícil de manter e baixa tudo junto.

### Rastreamento
11. Já medido pela RDS: visualizações únicas por sessão, visitantes do site, cliques no WhatsApp, formulários, e-mails, propostas e visitas (manuais). Pelo YouTube: métricas oficiais da API.
12. Falta: clique no telefone (os links `tel:` não são registrados) e a origem por canal (só o YouTube marca `?origem=`).
13. **Portais (OLX, DF Imóveis, Wimóveis):** os feeds só enviam anúncios; nenhum desses portais devolve visualizações pela integração atual. Esses números devem aparecer como "indisponível", nunca estimados. Os contatos feitos dentro dos portais chegam no e-mail das contas dos portais, não na RDS.

### Organização do código
14. Captadores e corretores são duas tabelas iguais (`captors`, `brokers`) com função de troca (`move_team_member`). Funciona; unificar só se trouxer ganho.
15. Código do Instagram está oculto mas presente; dados de demonstração (`src/lib/demo.ts`) entram no pacote do site.

## 4. Arquitetura multiempresa (etapa 1, feita)

Migration `supabase/migrations/20261227120000_saas_organizacoes.sql`:

- `organizacoes` (imobiliária ou corretor autônomo; uma marcada como padrão: a RDS).
- `organizacao_membros` com papéis: **proprietário, administrador, gerente, corretor, somente leitura**.
  - Ler: todos os membros. Cadastrar e editar imóveis: proprietário, administrador, gerente, corretor. Excluir imóveis e cuidar da equipe: proprietário, administrador, gerente.
- `organizacao_id` em `properties`, `captors` e `brokers`. O valor padrão é a organização do usuário (ou a RDS para funções internas), então o painel e as funções atuais gravam sem mudança.
- Políticas antigas (`is_admin` / `is_staff`) continuam, mas **só para as linhas da RDS**: a equipe da RDS não enxerga dados de outras empresas. Usuários de outras empresas entram pelas novas políticas por papel e só veem a própria empresa.
- Os dados atuais vão para a RDS sem UPDATE (valor padrão constante): nenhum gatilho dispara e a data de atualização dos imóveis, usada pelos feeds, não muda.
- Usuários atuais: `admin` → proprietário, `consultor` → somente leitura.

### Estrutura comercial (preparada, sem cobrança)
- `planos`: Start, Pro e Business com limite de imóveis publicados e de usuários. **Limites iniciais propostos** (Start 30/2, Pro 200/8, Business sem limite) e **preços em aberto**: são linhas da tabela, editáveis sem mudar código.
- `assinaturas` (uma por organização): status `teste`, `ativa`, `inadimplente`, `suspensa`, `cancelada`, `cortesia`; campos para o gateway (ids externos, nunca segredos).
- `pagamentos`: vencimento, valor, status (`pendente`, `pago`, `atrasado`, `estornado`, `cancelado`).
- O banco garante os limites: publicar além do limite do plano ou com assinatura suspensa/cancelada é recusado; adicionar membro além do limite também. A RDS fica como `cortesia` (sem limites).
- `minha_organizacao()` devolve organização, papel, plano e uso real; o painel mostra isso em **Configurações → Organização e plano**.

Testes da migration: 31 verificações num Postgres local (PGlite) com a reprodução das tabelas, políticas e gatilhos atuais. Comportamento atual da RDS preservado; isolamento entre duas empresas; limites; assinatura suspensa; migração rodando 2 vezes.

## 5. Isolamento completo (etapa 2, feita)

Migration `supabase/migrations/20261228120000_saas_isolamento.sql` + função `organizacao-membros` + painel por papel.

- [x] Fotos, vídeos, links, histórico de status, portais marcados, propostas, visitas, links e histórico do acompanhamento: separados pela organização do imóvel. Interações (contatos, cliques) ganharam `organizacao_id` (guardam o imóvel mesmo depois de excluído).
- [x] `is_admin()` / `is_staff()` passam a exigir ser membro da RDS: "admin" e "consultor" são sempre equipe da RDS. Perfil antigo criado direto no banco vira membro da RDS automaticamente.
- [x] Site público, captadores/corretores públicos, inteligência de mercado, histórico de preços e visualizações: só a RDS. **Nome e telefone do proprietário saíram do site** (continuam no painel).
- [x] Feeds OLX, DF Imóveis e Wimóveis: só imóveis da RDS (são as contas da RDS nos portais).
- [x] Arquivos: a pasta diz de quem é (`<imóvel>/`, `kenlo/<imóvel>/`, `org/<organização>/`); nenhum arquivo mudou de lugar. Cada empresa só grava e apaga nas próprias pastas.
- [x] Acompanhamento e link do proprietário: pela organização do imóvel.
- [x] Código do imóvel único por organização.
- [x] Configurações → **Usuários e acessos**: listar, criar acesso (usuário + senha), trocar papel e remover. Regras no banco: só proprietário, administrador e gerente; gerente não dá acesso de administrador; ninguém muda o próprio papel nem se remove; administrador não mexe no proprietário; limite de usuários do plano.
- [x] Painel por papel: somente leitura = antigo consultor; corretor cadastra e edita, sem excluir, sem equipe e sem configurações; gerente também exclui e cuida da equipe; site, portais, YouTube e notificações ficam com proprietário/administrador da RDS.

Testes: `npm run test:db` (31 da etapa 1 + 81 da etapa 2) sobre uma reprodução do esquema e das políticas de produção.

### Continua só da RDS (módulos por organização, etapa futura)
Outras empresas usam imóveis, fotos, equipe, acompanhamento, propostas, visitas, relatórios e usuários. Ainda não têm: site público próprio, contas de portais (feeds), YouTube/Instagram, inteligência de mercado, configurações do site, notificações e Kenlo. O painel esconde esses módulos para elas; o banco recusa. Também falta: criar organização pelo painel (hoje só pelo banco) e marca própria no painel (logo e nome).

## 6. Próximas etapas

| Etapa | Conteúdo | Banco |
| --- | --- | --- |
| 2 | ~~Isolamento completo + gestão de membros~~ (feita) | Sim |
| 3 | Escala: paginação e filtros no servidor para o painel e a vitrine; fotos sob demanda; dividir `AdminPage.tsx` | Funções de busca |
| 4 | Painel de desempenho: clique no telefone, origem por canal, comparação de períodos, ranking de imóveis, fonte de cada número (RDS / integração oficial / indisponível) | Sim |
| 5 | Gestão de imóveis: ações em lote, reordenar fotos arrastando, filtros salvos | Pouco |
| 6 | Cobrança real: gateway (Asaas ou Mercado Pago), webhooks atualizando `assinaturas` e `pagamentos`, inadimplência automática | Sim |

## 7. Custos (priorizando gratuitos)

- Supabase Free: banco de 500 MB comporta dezenas de milhares de imóveis sem fotos; o gargalo são as **fotos** (item 9) e o tráfego.
- Vercel Hobby: as fotos dos portais já passam por cache na borda (`api/foto.ts`).
- Nenhuma dependência paga foi adicionada.
