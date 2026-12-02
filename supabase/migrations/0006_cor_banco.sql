-- Cor do banco no card (opcional; sem cor, o app usa a cor conhecida do banco)
alter table public.ofertas add column if not exists cor text check (cor is null or cor ~ '^#[0-9A-Fa-f]{6}$');
