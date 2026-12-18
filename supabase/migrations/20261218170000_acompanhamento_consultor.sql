-- Acompanhamento também para o usuário de consulta (consultor, is_staff).
-- É o único fluxo em que o consultor grava algo: ele vê a central, cadastra e edita propostas e visitas e copia o link.
-- Continuam só para administradores (is_admin): excluir propostas e visitas, gerar, renovar e revogar o link.
-- Pode rodar mais de uma vez.

-- Propostas e visitas: ler, cadastrar e editar = equipe; excluir = administrador.
drop policy if exists "admin gerencia propostas" on public.imovel_propostas;
drop policy if exists "equipe lê propostas" on public.imovel_propostas;
drop policy if exists "equipe cadastra propostas" on public.imovel_propostas;
drop policy if exists "equipe edita propostas" on public.imovel_propostas;
drop policy if exists "admin exclui propostas" on public.imovel_propostas;
create policy "equipe lê propostas" on public.imovel_propostas for select to authenticated using (public.is_staff());
create policy "equipe cadastra propostas" on public.imovel_propostas for insert to authenticated with check (public.is_staff());
create policy "equipe edita propostas" on public.imovel_propostas for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "admin exclui propostas" on public.imovel_propostas for delete to authenticated using (public.is_admin());

drop policy if exists "admin gerencia visitas" on public.imovel_visitas;
drop policy if exists "equipe lê visitas" on public.imovel_visitas;
drop policy if exists "equipe cadastra visitas" on public.imovel_visitas;
drop policy if exists "equipe edita visitas" on public.imovel_visitas;
drop policy if exists "admin exclui visitas" on public.imovel_visitas;
create policy "equipe lê visitas" on public.imovel_visitas for select to authenticated using (public.is_staff());
create policy "equipe cadastra visitas" on public.imovel_visitas for insert to authenticated with check (public.is_staff());
create policy "equipe edita visitas" on public.imovel_visitas for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "admin exclui visitas" on public.imovel_visitas for delete to authenticated using (public.is_admin());

-- Link (para copiar) e histórico: leitura pela equipe. Gerar/renovar/revogar seguem nas funções que exigem is_admin.
drop policy if exists "admin lê links do proprietário" on public.imovel_links_proprietario;
drop policy if exists "equipe lê links do proprietário" on public.imovel_links_proprietario;
create policy "equipe lê links do proprietário" on public.imovel_links_proprietario for select to authenticated using (public.is_staff());
drop policy if exists "admin lê histórico do acompanhamento" on public.imovel_acompanhamento_historico;
drop policy if exists "equipe lê histórico do acompanhamento" on public.imovel_acompanhamento_historico;
create policy "equipe lê histórico do acompanhamento" on public.imovel_acompanhamento_historico for select to authenticated using (public.is_staff());

-- Visão da central: equipe (o consultor já vê os contatos nas telas de e-mails e WhatsApp).
create or replace function public.acompanhamento_admin(p_imovel uuid, p_de date default null, p_ate date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  imovel jsonb := public.acompanhamento_imovel(p_imovel);
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  de date; ate date := least(coalesce(p_ate, hoje), hoje);
begin
  if not public.is_staff() then raise exception 'Apenas a equipe acessa o acompanhamento.' using errcode = '42501'; end if;
  if imovel is null then raise exception 'Imóvel não encontrado.'; end if;
  de := coalesce(p_de, (coalesce((imovel->>'anunciado_desde')::timestamptz, (imovel->>'created_at')::timestamptz) at time zone 'America/Sao_Paulo')::date);
  if de > ate then de := ate; end if;
  if ate - de > 730 then de := ate - 730; end if;
  return jsonb_build_object('imovel', imovel, 'numeros', public.acompanhamento_numeros(p_imovel, de, ate),
    'interacoes', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.interaction_type, 'quando', x.occurred_at, 'nome', x.interested_name,
        'email', x.interested_email, 'telefone', x.interested_phone, 'origem', x.visit_origin) order by x.occurred_at desc), '[]'::jsonb)
      from public.property_interactions x where x.property_id = p_imovel and x.interaction_type in ('whatsapp_click', 'contact_received', 'email_sent')
        and (x.occurred_at at time zone 'America/Sao_Paulo')::date between de and ate));
end $$;
revoke all on function public.acompanhamento_admin(uuid, date, date) from public, anon;
grant execute on function public.acompanhamento_admin(uuid, date, date) to authenticated;

-- Para desfazer: rodar de novo o bloco de políticas e a função acompanhamento_admin da migration 20261218150000.
