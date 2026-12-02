// Converte linhas do banco para o formato das telas.
export const ms = t => (t ? new Date(t).getTime() : null);
export const n = v => (v == null ? null : Number(v));
const dataBR = d => { const [a, m, dia] = d.split('-'); return dia + '/' + m + '/' + a; };

// Entende o prazo escrito à mão (ex.: "em até 1 dia útil", "D+2", "na hora") quando o número não foi preenchido
export function diasDoTexto(t) {
  t = String(t || '').toLowerCase();
  if (!t) return null;
  if (/na hora|imediat|mesmo dia|d\+0|no dia do/.test(t)) return 0;
  let m = /d\+(\d+)/.exec(t) || /(\d+)\s*dias?\s*(?:úteis|útil|uteis|util)/.exec(t);
  if (m) return Number(m[1]);
  const ext = { um: 1, uma: 1, dois: 2, duas: 2, 'três': 3, tres: 3, quatro: 4, cinco: 5 };
  m = /(um|uma|dois|duas|três|tres|quatro|cinco)\s*dias?\s*(?:úteis|útil|uteis|util)/.exec(t);
  if (m) return ext[m[1]];
  return null;
}

export function ofertaParaTela(r, mudancas = []) {
  const hoje = Date.now();
  const venc = r.vencimento ? new Date(r.vencimento + 'T12:00:00-03:00').getTime() : null;
  const diasVenc = venc ? Math.max(0, Math.ceil((venc - hoje) / 864e5)) : 0;
  const lock = r.so_no_vencimento && venc;
  return {
    id: r.id, inst: r.instituicao, cor: r.cor || null, nome: r.nome, tipo: r.tipo, tipoLabel: r.tipo_label || undefined,
    min: n(r.minimo), minimoData: r.minimo_data || null, pct: n(r.pct), pctDepois: n(r.pct_depois), promoMeses: r.promo_meses,
    base: r.indexador, taxaFixa: n(r.taxa_fixa), isentoIR: r.isento_ir, indexador: r.indexador_texto || r.indexador,
    lockMeses: lock ? Math.max(1, Math.round(diasVenc / 30.44)) : 0,
    carenciaDias: lock ? diasVenc : r.carencia_dias,
    rendeDepois: n(r.rende_depois),
    creditoDias: r.credito_dias ?? diasDoTexto(r.credito_texto),
    pedir: lock ? 'Só no vencimento (' + dataBR(r.vencimento) + ')' : (r.pedir_texto || ''),
    creditoTexto: r.credito_texto || '',
    protecao: r.protecao || '', condicoes: r.condicoes || '', validade: r.validade || '',
    fonte: r.fonte_url, fonteNome: r.fonte_nome,
    conferido: ms(r.conferido_em), publicado: ms(r.publicado_em), status: r.status,
    changes: mudancas.map(c => ({ campo: c.campo, antes: c.antes, depois: c.depois })),
  };
}

