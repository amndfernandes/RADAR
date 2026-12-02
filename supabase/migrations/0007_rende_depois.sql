-- Quanto rende o saldo da conta depois que um CDB/título vence (% do CDI). Vazio = 100.
alter table public.ofertas add column if not exists rende_depois numeric(6,2);
