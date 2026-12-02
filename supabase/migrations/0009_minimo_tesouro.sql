-- Aporte mínimo do Tesouro atualizado sozinho a partir de tesouro_titulos
-- (1% do preço unitário, respeitando o mínimo de R$ 30).
alter table public.ofertas add column if not exists minimo_data date;
create or replace function public.atualizar_minimo_tesouro() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update ofertas o set
    minimo = case when t.pu_compra * 0.01 >= 30 then round(t.pu_compra * 0.01, 2)
                  else round(ceil(30 / (t.pu_compra * 0.01)) * t.pu_compra * 0.01, 2) end,
    minimo_data = t.data_base
  from tesouro_titulos t
  where o.tipo = 'tesouro' and o.vencimento = t.vencimento
    and t.titulo = regexp_replace(o.nome, '\s+\d{4}$', '') and t.pu_compra > 0;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.atualizar_minimo_tesouro() from public, anon, authenticated;
select cron.schedule('atualizar-minimo-tesouro', '50 9,18 * * *', 'select public.atualizar_minimo_tesouro()');
