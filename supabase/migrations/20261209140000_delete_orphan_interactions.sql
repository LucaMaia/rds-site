-- Permite ao admin apagar registros de e-mails/cliques somente de imóveis já excluídos do site.
grant delete on public.property_interactions to authenticated;

drop policy if exists "Admins can delete interactions of deleted properties" on public.property_interactions;
create policy "Admins can delete interactions of deleted properties"
  on public.property_interactions for delete to authenticated
  using (
    public.is_admin()
    and (property_id is null or not exists (select 1 from public.properties p where p.id = property_id))
  );
