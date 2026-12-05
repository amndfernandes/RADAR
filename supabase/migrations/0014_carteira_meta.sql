-- Liga uma aplicação da carteira a uma meta (opcional)
alter table public.carteira add column if not exists meta_id uuid references public.metas(id) on delete set null;
