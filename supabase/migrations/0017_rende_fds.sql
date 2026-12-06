-- Cofrinho que rende todo dia corrido (fim de semana e feriado), ex.: 99Pay
alter table public.ofertas add column if not exists rende_fds boolean not null default false;
