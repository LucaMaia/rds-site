-- SaaS: painel de assinaturas para o administrador geral da RDS (não o consultor).
--
-- Lista cada pedido de assinatura (Start, Pro, Business) com a situação do cliente:
--   solicitacao            pedido aberto, aguardando o primeiro pagamento (pode ser apagado)
--   solicitacao_expirada   passou de 7 dias sem pagar (pode ser apagado)
--   solicitacao_cancelada  cancelada antes de pagar (pode ser apagada)
--   ativa                  pagou e está no período pago (não se mexe)
--   pendente               mensalidade vencida e ainda não paga
--   bloqueada              suspensa (pagamento estornado)
--   expirada               assinatura encerrada (não se mexe)
-- Só leitura: apagar uma solicitação passa pela função assinatura-admin, que também cancela a fatura no Asaas.
-- Pré-requisito: 20261231120000 (pagamento Asaas). Não mexe em dados. Pode rodar mais de uma vez.

begin;

create or replace function public.painel_assinaturas() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Acesso restrito ao administrador da RDS.' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(linha order by (linha->>'criado_em') desc)
    from (
      select jsonb_build_object(
        'id', c.id, 'numero', c.numero, 'criado_em', c.criado_em, 'expira_em', c.expira_em, 'pago_em', c.pago_em,
        'plano', p.nome, 'valor_centavos', c.valor_centavos, 'tipo', c.tipo,
        'nome_organizacao', c.nome_organizacao, 'nome_responsavel', c.nome_responsavel, 'email', c.email,
        'login', case when c.login like '%@rds.local' then split_part(c.login, '@', 1) else c.login end,
        'erro', c.erro,
        'periodo_fim', a.periodo_fim, 'inadimplente_desde', a.inadimplente_desde, 'cancelada_em', a.cancelada_em,
        'situacao', case
          when c.status <> 'pago' or c.organizacao_id is null then case
            when c.status = 'cancelado' then 'solicitacao_cancelada'
            when c.status = 'expirado' or c.expira_em < now() then 'solicitacao_expirada'
            else 'solicitacao' end
          when a.id is null or a.status = 'cancelada' then 'expirada'
          when a.status = 'suspensa' then 'bloqueada'
          when a.status = 'inadimplente' or (a.status = 'ativa' and a.periodo_fim < current_date) then 'pendente'
          else 'ativa' end,
        'ultimo_pagamento', (
          select jsonb_build_object('status', g.status, 'vencimento', g.vencimento, 'pago_em', g.pago_em, 'metodo', g.metodo)
          from public.pagamentos g where g.assinatura_id = a.id order by g.vencimento desc, g.criado_em desc limit 1)
      ) linha
      from public.cadastros_pendentes c
      join public.planos p on p.id = c.plano_id
      left join public.assinaturas a on a.organizacao_id = c.organizacao_id
    ) t
  ), '[]'::jsonb);
end $$;
revoke all on function public.painel_assinaturas() from public, anon;
grant execute on function public.painel_assinaturas() to authenticated, service_role;

commit;

-- Para desfazer: drop function public.painel_assinaturas();
