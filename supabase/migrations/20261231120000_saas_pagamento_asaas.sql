-- SaaS: pagamento pelo Asaas (assinatura mensal com Pix, boleto ou cartão na fatura do Asaas).
--
-- Fluxo: o site registra o pedido (cadastros_pendentes) e cria a assinatura no Asaas; o cliente paga na fatura do Asaas;
-- o Asaas avisa a função asaas-webhook, que cria a conta (login e senha escolhidos no cadastro) e chama ativar_cadastro:
-- organização + membro proprietário + assinatura ativa. As mensalidades seguintes passam por registrar_pagamento_asaas.
-- Não mexe em nenhum dado existente. CPF/CNPJ não fica aqui: só no Asaas (guardamos o id do cliente lá).
-- Pode rodar mais de uma vez.

begin;

alter table public.cadastros_pendentes add column if not exists email text check (email is null or (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'));
alter table public.cadastros_pendentes add column if not exists gateway_cliente_id text;
alter table public.cadastros_pendentes add column if not exists fatura_url text;
alter table public.cadastros_pendentes add column if not exists erro text;

/** Cria organização, membro proprietário e assinatura ativa a partir do pedido pago. Idempotente (o Asaas pode repetir avisos). */
create or replace function public.ativar_cadastro(p_pedido uuid, p_user uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  pedido public.cadastros_pendentes;
  org uuid;
  base text;
begin
  select * into pedido from public.cadastros_pendentes where id = p_pedido for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if pedido.status = 'pago' and pedido.organizacao_id is not null then return pedido.organizacao_id; end if;
  if pedido.status = 'cancelado' then raise exception 'Pedido cancelado.'; end if;

  base := trim(both '-' from regexp_replace(public.chave_local(pedido.nome_organizacao), '[^a-z0-9]+', '-', 'g'));
  insert into public.organizacoes (nome, slug, tipo)
  values (pedido.nome_organizacao, left(coalesce(nullif(base, ''), 'organizacao'), 50) || '-' || pedido.numero, pedido.tipo)
  returning id into org;
  insert into public.organizacao_membros (organizacao_id, user_id, papel) values (org, p_user, 'proprietario');
  insert into public.assinaturas (organizacao_id, plano_id, status, periodo_inicio, periodo_fim, gateway, gateway_cliente_id, gateway_assinatura_id)
  values (org, pedido.plano_id, 'ativa', current_date, (current_date + interval '1 month')::date, pedido.gateway, pedido.gateway_cliente_id, pedido.gateway_pedido_id);
  update public.cadastros_pendentes set status = 'pago', organizacao_id = org, pago_em = now(), erro = null where id = p_pedido;
  return org;
end $$;

/** Registra uma cobrança do Asaas e atualiza a assinatura: paga → ativa; vencida → inadimplente; estornada → suspensa. */
create or replace function public.registrar_pagamento_asaas(
  p_assinatura text, p_pagamento text, p_valor_centavos integer, p_status text, p_vencimento date, p_pago_em timestamptz, p_metodo text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  assinatura public.assinaturas;
begin
  if p_status not in ('pendente', 'pago', 'atrasado', 'estornado', 'cancelado') then raise exception 'Status inválido.'; end if;
  select * into assinatura from public.assinaturas where gateway = 'asaas' and gateway_assinatura_id = p_assinatura for update;
  if not found then return; end if; -- pedido ainda não ativado ou assinatura de outro sistema
  insert into public.pagamentos (assinatura_id, valor_centavos, vencimento, pago_em, status, metodo, gateway_pagamento_id)
  values (assinatura.id, p_valor_centavos, p_vencimento, p_pago_em, p_status, p_metodo, p_pagamento)
  on conflict (gateway_pagamento_id) do update set status = excluded.status, pago_em = coalesce(excluded.pago_em, public.pagamentos.pago_em),
    valor_centavos = excluded.valor_centavos, metodo = coalesce(excluded.metodo, public.pagamentos.metodo);
  if assinatura.status = 'cortesia' then return; end if;
  if p_status = 'pago' then
    update public.assinaturas set status = 'ativa', inadimplente_desde = null,
      periodo_fim = greatest(coalesce(periodo_fim, current_date), (p_vencimento + interval '1 month')::date), atualizado_em = now()
    where id = assinatura.id;
  elsif p_status = 'atrasado' and assinatura.status in ('ativa', 'teste') then
    update public.assinaturas set status = 'inadimplente', inadimplente_desde = coalesce(inadimplente_desde, current_date), atualizado_em = now() where id = assinatura.id;
  elsif p_status = 'estornado' then
    update public.assinaturas set status = 'suspensa', atualizado_em = now() where id = assinatura.id;
  end if;
end $$;

/** Assinatura encerrada no Asaas (cancelada lá). */
create or replace function public.cancelar_assinatura_asaas(p_assinatura text) returns void
language sql security definer set search_path = '' as $$
  update public.assinaturas set status = 'cancelada', cancelada_em = now(), atualizado_em = now()
  where gateway = 'asaas' and gateway_assinatura_id = p_assinatura and status <> 'cortesia';
$$;

/** Id da conta pelo login (para quando a criação da conta já tinha acontecido num aviso anterior do Asaas). */
create or replace function public.usuario_por_login(p_login text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from auth.users where lower(email) = lower(p_login) limit 1
$$;

revoke all on function public.ativar_cadastro(uuid, uuid), public.registrar_pagamento_asaas(text, text, integer, text, date, timestamptz, text),
  public.cancelar_assinatura_asaas(text), public.usuario_por_login(text) from public, anon, authenticated;
grant execute on function public.ativar_cadastro(uuid, uuid), public.registrar_pagamento_asaas(text, text, integer, text, date, timestamptz, text),
  public.cancelar_assinatura_asaas(text), public.usuario_por_login(text) to service_role;

/** Situação do pedido para a página de pagamento (o id é um uuid impossível de adivinhar; não expõe dados pessoais além do login). */
create or replace function public.status_do_pedido(p_pedido uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('numero', c.numero, 'status', c.status, 'plano', p.nome, 'valor_centavos', c.valor_centavos,
    'login', case when c.login like '%@rds.local' then split_part(c.login, '@', 1) else c.login end,
    'fatura_url', case when c.status = 'aguardando_pagamento' then c.fatura_url end, 'expira_em', c.expira_em)
  from public.cadastros_pendentes c join public.planos p on p.id = c.plano_id where c.id = p_pedido
$$;
revoke all on function public.status_do_pedido(uuid) from public;
grant execute on function public.status_do_pedido(uuid) to anon, authenticated, service_role;

commit;

-- Para desfazer: drop function public.status_do_pedido(uuid), public.usuario_por_login(text), public.cancelar_assinatura_asaas(text),
--   public.registrar_pagamento_asaas(text, text, integer, text, date, timestamptz, text), public.ativar_cadastro(uuid, uuid);
--   alter table public.cadastros_pendentes drop column erro, drop column fatura_url, drop column gateway_cliente_id, drop column email;
