-- Contas que rendem (dinheiro parado na conta rende sozinho)
alter table public.ofertas drop constraint ofertas_tipo_check;
alter table public.ofertas add constraint ofertas_tipo_check check (tipo = any (array['caixinha','conta','cdb','tesouro','lci']));
