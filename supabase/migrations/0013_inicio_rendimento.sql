-- Quando o dinheiro começa a render: null/0 = no dia do depósito (conta meio dia), 1 = só no dia útil seguinte.
alter table public.ofertas add column if not exists inicio_rendimento int check (inicio_rendimento in (0, 1));
update public.ofertas set inicio_rendimento = 1 where instituicao = 'PicPay' and condicoes ilike '%dia útil seguinte%';
