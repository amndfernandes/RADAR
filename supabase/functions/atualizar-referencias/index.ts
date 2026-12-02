// Atualiza CDI, Selic e IPCA (12 meses) a partir da API pública do Banco Central (SGS).
// Roda todo dia por agendamento (pg_cron). Pode ser chamada à mão também.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

const SERIES = [
  { chave: 'cdi', serie: 4389, nome: 'CDI anualizado (BCB/SGS 4389)' },
  { chave: 'selic', serie: 1178, nome: 'Selic anualizada (BCB/SGS 1178)' },
  { chave: 'ipca', serie: 13522, nome: 'IPCA acumulado em 12 meses (BCB/SGS 13522)' },
];

async function ultimo(serie: number) {
  const r = await fetch(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${serie}/dados/ultimos/1?formato=json`, {
    headers: { accept: 'application/json' },
  });
  if (!r.ok) throw new Error(`SGS ${serie}: HTTP ${r.status}`);
  const [d] = await r.json();
  const [dia, mes, ano] = d.data.split('/');
  return { valor: Number(String(d.valor).replace(',', '.')), data_ref: `${ano}-${mes}-${dia}` };
}

Deno.serve(async () => {
  const supa = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const resultado: Record<string, unknown> = {};
  for (const s of SERIES) {
    try {
      const u = await ultimo(s.serie);
      if (!(u.valor > 0 && u.valor < 100)) throw new Error('valor fora do esperado: ' + u.valor);
      const { error } = await supa.from('referencias').upsert({ chave: s.chave, valor: u.valor, data_ref: u.data_ref, fonte: s.nome, atualizado_em: new Date().toISOString() });
      if (error) throw error;
      resultado[s.chave] = u;
    } catch (e) {
      resultado[s.chave] = { erro: String(e) }; // mantém o último valor bom no banco
    }
  }
  return new Response(JSON.stringify(resultado), { headers: { 'content-type': 'application/json' } });
});
