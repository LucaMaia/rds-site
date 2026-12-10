-- Status "Stand by" e "Cancelado" deixam de existir.
update public.properties set status = 'PAUSADO' where status in ('STAND_BY', 'CANCELADO');
alter table public.properties drop constraint if exists properties_status_allowed;
alter table public.properties add constraint properties_status_allowed
  check (status not in ('STAND_BY', 'CANCELADO'));
