-- Tesouro: onde comprar (um banco por linha: "Banco — observação")
alter table public.ofertas add column if not exists onde_comprar text;
