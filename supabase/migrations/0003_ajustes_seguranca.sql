alter function public.dias_ate_resgate(public.ofertas) set search_path = public;
alter function public.bate_prazo(public.ofertas, text) set search_path = public;
revoke execute on function public.gerar_avisos() from public, anon, authenticated;
revoke execute on function public.novo_usuario() from public, anon, authenticated;
-- eh_curador() continua executável: as políticas de leitura de ofertas usam essa função.
