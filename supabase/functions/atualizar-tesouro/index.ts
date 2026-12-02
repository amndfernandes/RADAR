// Lê o arquivo oficial de preços e taxas do Tesouro Direto (Tesouro Transparente, atualizado todo dia útil)
// e guarda a cotação mais recente de cada título em public.tesouro_titulos.
// A pesquisa de ofertas usa essa tabela: taxa e vencimento do Tesouro chegam confirmados.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

const URL_CSV = 'https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/resource/796d2059-14e9-44e3-80c9-2d9e30b405c1/download/PrecoTaxaTesouroDireto.csv';
const iso = (d: string) => { const [dia, mes, ano] = d.trim().split('/'); return `${ano}-${mes}-${dia}`; };
const num = (v: string) => { const s = (v || '').trim(); return s === '' ? null : Number(s.replace(/\./g, '').replace(',', '.')); };

Deno.serve(async () => {
  try {
    const r = await fetch(URL_CSV);
    if (!r.ok) throw new Error('CSV: HTTP ' + r.status);
    const linhas = (await r.text()).split(/\r?\n/);
    const cab = linhas[0].split(';').map(c => c.trim().toLowerCase());
    const col = (nome: string) => cab.findIndex(c => c.startsWith(nome));
    const iT = col('tipo titulo'), iV = col('data vencimento'), iB = col('data base'), iTC = col('taxa compra'), iTV = col('taxa venda'), iPC = col('pu compra'), iPV = col('pu venda');
    if ([iT, iV, iB, iTC, iPC].some(i => i < 0)) throw new Error('Cabeçalho inesperado: ' + linhas[0]);
    let ultima = '';
    const rows = [];
    for (const l of linhas.slice(1)) {
      const c = l.split(';'); if (c.length < cab.length) continue;
      const b = iso(c[iB]); rows.push({ c, b }); if (b > ultima) ultima = b;
    }
    const atuais = rows.filter(x => x.b === ultima).map(({ c }) => ({
      titulo: c[iT].trim(), vencimento: iso(c[iV]), data_base: ultima,
      taxa_compra: num(c[iTC]), taxa_venda: iTV >= 0 ? num(c[iTV]) : null,
      pu_compra: num(c[iPC]), pu_venda: iPV >= 0 ? num(c[iPV]) : null,
      atualizado_em: new Date().toISOString(),
    }));
    if (!atuais.length) throw new Error('Nenhuma linha na data mais recente');
    const supa = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    await supa.from('tesouro_titulos').delete().lt('data_base', ultima);
    const { error } = await supa.from('tesouro_titulos').upsert(atuais);
    if (error) throw error;
    return new Response(JSON.stringify({ data_base: ultima, titulos: atuais.length }), { headers: { 'content-type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ erro: String(e) }), { status: 500, headers: { 'content-type': 'application/json' } });
  }
});
