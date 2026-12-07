-- Retirada parcial: linha com valor negativo no mesmo lugar da carteira
alter table public.carteira drop constraint if exists carteira_valor_check;
alter table public.carteira add constraint carteira_valor_check check (valor <> 0);
