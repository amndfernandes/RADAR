-- Atualiza CDI, Selic e IPCA duas vezes por dia (09h15 e 19h15 em Brasília).
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('atualizar-referencias', '15 12,22 * * *', $$
  select net.http_post(
    url := 'https://ibnocjjrsguyycweoxhn.supabase.co/functions/v1/atualizar-referencias',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer <CHAVE_ANON_PUBLICA>'),
    body := '{}'::jsonb)
$$);
