-- Prazo do CDB em meses (vence na mesma data do mês, contado da aplicação)
alter table public.ofertas add column if not exists prazo_meses int;
