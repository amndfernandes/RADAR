-- Minha carteira: a pessoa diz se cumpre a condição da taxa maior (ex.: Mercado Pago 115% exige R$ 1.000 por mês na conta).
-- null = não sabe / não respondeu: o app conta com a taxa sem condição (pct_depois da oferta).
alter table public.carteira add column if not exists cumpre_condicao boolean;
