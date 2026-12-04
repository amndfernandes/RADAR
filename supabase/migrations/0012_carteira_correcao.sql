-- Minha carteira: a pessoa corrige o saldo quando o app do banco mostra outro valor.
-- A estimativa recomeça de saldo_corrigido no dia corrigido_em.
alter table public.carteira add column if not exists saldo_corrigido numeric(12,2);
alter table public.carteira add column if not exists corrigido_em date;
