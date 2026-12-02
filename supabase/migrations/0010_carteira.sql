-- Minha carteira: cada linha é uma aplicação que a pessoa anotou à mão.
-- Guarda uma cópia da taxa no momento em que anotou (CDB/Tesouro ficam com a taxa contratada).
alter table public.ofertas add column if not exists limite_valor numeric(12,2);
alter table public.ofertas add column if not exists pct_acima numeric(6,2);

create table if not exists public.carteira (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  oferta_id uuid references public.ofertas(id) on delete set null,
  instituicao text not null,
  nome text not null,
  tipo text,
  cor text,
  indexador text not null default 'CDI' check (indexador in ('CDI','Selic','Pre','IPCA')),
  pct numeric(6,2),
  taxa_fixa numeric(7,3),
  promo_meses int,
  pct_depois numeric(6,2),
  limite_valor numeric(12,2),
  pct_acima numeric(6,2),
  isento_ir boolean not null default false,
  vencimento date,
  valor numeric(12,2) not null check (valor > 0),
  aplicado_em date not null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists carteira_usuario on public.carteira(usuario_id);
alter table public.carteira enable row level security;
drop policy if exists "carteira: dono" on public.carteira;
create policy "carteira: dono" on public.carteira for all
  using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));
grant select, insert, update, delete on public.carteira to authenticated;
