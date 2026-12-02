-- Cotação oficial mais recente de cada título do Tesouro Direto (fonte: Tesouro Transparente).
create table if not exists public.tesouro_titulos (
  titulo text not null, vencimento date not null, data_base date not null,
  taxa_compra numeric, taxa_venda numeric, pu_compra numeric, pu_venda numeric,
  atualizado_em timestamptz not null default now(),
  primary key (titulo, vencimento)
);
alter table public.tesouro_titulos enable row level security;
create policy "tesouro: leitura pública" on public.tesouro_titulos for select using (true);
-- Atualiza todo dia às 06h40 e 15h40 de Brasília (antes das pesquisas das 7h e 16h).
select cron.schedule('atualizar-tesouro', '40 9,18 * * *', $$
  select net.http_post(
    url := 'https://ibnocjjrsguyycweoxhn.supabase.co/functions/v1/atualizar-tesouro',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer <CHAVE_ANON_PUBLICA>'),
    body := '{}'::jsonb, timeout_milliseconds := 60000)
$$);
