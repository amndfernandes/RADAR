-- Radar: esquema inicial (versão de teste)
create extension if not exists pgcrypto;

-- Perfil de cada pessoa (ligado ao login do Supabase)
create table public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null default '',
  renda_faixa text,                      -- ate1500 | 1500a2000 | 2000a3000 | 3000a5000 | mais5000 | null
  sim_inicial numeric(12,2),             -- simulação em Explorar (null = ainda não informou)
  sim_mensal  numeric(12,2),
  curador boolean not null default false, -- acesso ao painel de curadoria
  criado_em timestamptz not null default now()
);

-- Ofertas publicadas (só a curadoria escreve)
create table public.ofertas (
  id uuid primary key default gen_random_uuid(),
  instituicao text not null,
  nome text not null,
  tipo text not null check (tipo in ('caixinha','cdb','tesouro','lci')),
  tipo_label text,
  minimo numeric(12,2) not null,
  pct numeric(7,2) not null,             -- % do indexador
  indexador text not null default 'CDI' check (indexador in ('CDI','Selic','Pre','IPCA')),
  indexador_texto text,                  -- ex.: 'CDI (pós-fixado)'
  taxa_fixa numeric(7,3),                -- parte fixa (IPCA+ ou prefixado), % a.a.
  promo_meses int, pct_depois numeric(7,2),
  isento_ir boolean not null default false,
  carencia_dias int not null default 0,
  vencimento date,
  so_no_vencimento boolean not null default false, -- resgate só no vencimento
  credito_dias int,                      -- null = não confirmado
  pedir_texto text, credito_texto text,
  protecao text, condicoes text, validade text,
  fonte_url text not null, fonte_nome text,
  status text check (status in ('novo','mudou')),
  ativa boolean not null default true,
  conferido_em timestamptz not null default now(),
  publicado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.ofertas_mudancas (
  id bigserial primary key,
  oferta_id uuid not null references public.ofertas(id) on delete cascade,
  campo text not null, antes text, depois text,
  em timestamptz not null default now()
);

-- Achados da pesquisa periódica, aguardando revisão
create table public.achados (
  id uuid primary key default gen_random_uuid(),
  oferta_id uuid references public.ofertas(id), -- se for atualização
  dados jsonb not null,
  situacao text not null default 'novo' check (situacao in ('novo','pendente','publicado','rejeitado')),
  motivo text, decidido_por uuid references auth.users(id), decidido_em timestamptz,
  encontrado_em timestamptz not null default now()
);

create table public.metas (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  objetivo text, nome text not null,
  valor numeric(12,2), meses int,
  guarda_mes numeric(12,2) not null default 0,
  guardado numeric(12,2) not null default 0,
  precisa text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.alertas (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  nome text not null,
  aporte_max numeric(12,2) not null,
  prazo_max text not null default 'any' check (prazo_max in ('d1','d5','m3','y1','any')),
  tipos text[] not null default '{}',
  novidades boolean not null default true,
  mudancas boolean not null default true,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table public.seguindo (
  usuario_id uuid not null references auth.users(id) on delete cascade,
  oferta_id uuid not null references public.ofertas(id) on delete cascade,
  primary key (usuario_id, oferta_id)
);

create table public.avisos (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  oferta_id uuid references public.ofertas(id) on delete cascade,
  titulo text not null, corpo text, porque text,
  lido boolean not null default false,
  email_enviado boolean not null default false,
  criado_em timestamptz not null default now()
);

-- Taxas de referência atualizadas automaticamente (CDI, Selic, Tesouro)
create table public.referencias (
  chave text primary key,   -- 'cdi', 'selic'
  valor numeric(8,4) not null, -- % ao ano
  data_ref date not null,
  fonte text not null,
  atualizado_em timestamptz not null default now()
);

-- Segurança: cada pessoa só vê o que é dela; ofertas são públicas pra leitura
alter table public.perfis enable row level security;
alter table public.ofertas enable row level security;
alter table public.ofertas_mudancas enable row level security;
alter table public.achados enable row level security;
alter table public.metas enable row level security;
alter table public.alertas enable row level security;
alter table public.seguindo enable row level security;
alter table public.avisos enable row level security;
alter table public.referencias enable row level security;

create or replace function public.eh_curador() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce((select curador from public.perfis where id = auth.uid()), false) $$;

create policy "ofertas: leitura pública" on public.ofertas for select using (ativa or public.eh_curador());
create policy "ofertas: curadoria escreve" on public.ofertas for all using (public.eh_curador()) with check (public.eh_curador());
create policy "mudanças: leitura pública" on public.ofertas_mudancas for select using (true);
create policy "mudanças: curadoria escreve" on public.ofertas_mudancas for all using (public.eh_curador()) with check (public.eh_curador());
create policy "referências: leitura pública" on public.referencias for select using (true);
create policy "achados: só curadoria" on public.achados for all using (public.eh_curador()) with check (public.eh_curador());

create policy "perfil: dono lê" on public.perfis for select using (id = auth.uid());
create policy "perfil: dono altera" on public.perfis for update using (id = auth.uid())
  with check (id = auth.uid() and curador = public.eh_curador()); -- ninguém se promove a curador
create policy "metas: dono" on public.metas for all using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
create policy "alertas: dono" on public.alertas for all using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
create policy "seguindo: dono" on public.seguindo for all using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
create policy "avisos: dono lê" on public.avisos for select using (usuario_id = auth.uid());
create policy "avisos: dono marca lido" on public.avisos for update using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());

-- Cria o perfil automaticamente no cadastro
create or replace function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = public as
$$ begin
  insert into public.perfis (id, nome) values (new.id, coalesce(new.raw_user_meta_data->>'nome',''));
  return new;
end $$;
create trigger ao_criar_usuario after insert on auth.users for each row execute function public.novo_usuario();
