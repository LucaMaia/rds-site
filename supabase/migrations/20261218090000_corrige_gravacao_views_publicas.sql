-- CORREÇÃO DE SEGURANÇA (independente da etapa 3).
-- As views públicas rodam com as permissões do dono (security_invoker = false), para o site ler só as colunas públicas.
-- Elas também tinham INSERT/UPDATE/DELETE liberados para anon e authenticated (padrão do Supabase). Como são views simples,
-- gravar nelas gravava nas tabelas SEM passar pelas regras de acesso (RLS): um visitante poderia alterar ou apagar dados.
-- O site e o painel só leem estas views; as gravações do painel vão direto às tabelas e não mudam.
revoke insert, update, delete, truncate, references, trigger on
  public.public_properties, public.public_captors, public.public_brokers, public.public_site_settings
from public, anon, authenticated;
grant select on public.public_properties, public.public_captors, public.public_brokers, public.public_site_settings to anon, authenticated;
notify pgrst, 'reload schema';
