-- Aplicação máxima por pessoa (o banco não aceita mais que isso). Diferente de limite_valor, que é teto do rendimento.
alter table public.ofertas add column if not exists aplicacao_max numeric;
