-- Gera avisos automaticamente quando a curadoria publica uma oferta nova ou uma mudança.

create or replace function public.dias_ate_resgate(o public.ofertas) returns int
language sql stable as $$
  select case when o.so_no_vencimento and o.vencimento is not null
              then greatest(0, (o.vencimento - (now() at time zone 'America/Sao_Paulo')::date))
              else coalesce(o.carencia_dias, 0) end
$$;

create or replace function public.bate_prazo(o public.ofertas, opcao text) returns boolean
language sql stable as $$
  select case opcao
    when 'd1' then public.dias_ate_resgate(o) = 0 and o.credito_dias is not null and o.credito_dias <= 1
    when 'd5' then public.dias_ate_resgate(o) = 0 and o.credito_dias is not null and o.credito_dias <= 5
    when 'm3' then o.credito_dias is not null and public.dias_ate_resgate(o) + o.credito_dias <= 90
    when 'y1' then o.credito_dias is not null and public.dias_ate_resgate(o) + o.credito_dias <= 365
    else true end
$$;

create or replace function public.gerar_avisos() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  evento text;
  titulo text;
begin
  if not new.ativa then return new; end if;
  if tg_op = 'INSERT' then evento := 'novo';
  elsif new.publicado_em is distinct from old.publicado_em and new.status = 'mudou' then evento := 'mudou';
  else return new; end if;

  titulo := case evento when 'novo' then 'Novo no Radar: ' || new.nome else 'Mudou: ' || new.nome end;

  -- Quem tem alerta que combina
  insert into avisos (usuario_id, oferta_id, titulo, corpo, porque)
  select distinct on (a.usuario_id) a.usuario_id, new.id, titulo,
         new.instituicao || ' · começa com R$ ' || to_char(new.minimo, 'FM999G999G990D00'),
         'Bateu com seu alerta “' || a.nome || '”.'
  from alertas a
  where a.ativo
    and (evento <> 'novo' or a.novidades)
    and (evento <> 'mudou' or a.mudancas)
    and (cardinality(a.tipos) = 0 or new.tipo = any(a.tipos))
    and new.minimo <= a.aporte_max
    and public.bate_prazo(new, a.prazo_max)
  order by a.usuario_id, a.criado_em;

  -- Quem segue a oferta (só mudanças) e ainda não recebeu aviso acima
  if evento = 'mudou' then
    insert into avisos (usuario_id, oferta_id, titulo, corpo, porque)
    select s.usuario_id, new.id, titulo, new.instituicao, 'Você segue esta oferta.'
    from seguindo s
    where s.oferta_id = new.id
      and not exists (select 1 from avisos v where v.usuario_id = s.usuario_id and v.oferta_id = new.id and v.criado_em > now() - interval '1 minute');
  end if;
  return new;
end $$;

create trigger ao_publicar_oferta after insert or update on public.ofertas
for each row execute function public.gerar_avisos();

create index on public.avisos (usuario_id, criado_em desc);
create index on public.alertas (usuario_id);
create index on public.metas (usuario_id);
create index on public.ofertas_mudancas (oferta_id);
