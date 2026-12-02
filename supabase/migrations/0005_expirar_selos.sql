-- Selos "Novo" e "Mudou" saem do app 7 dias depois da publicação.
select cron.schedule('expirar-selos', '0 9 * * *', $$
  update public.ofertas set status = null where status is not null and publicado_em < now() - interval '7 days'
$$);
