// Converte linhas do banco para o formato das telas.
export const ms = t => (t ? new Date(t).getTime() : null);
export const n = v => (v == null ? null : Number(v));
const dataBR = d => { const [a, m, dia] = d.split('-'); return dia + '/' + m + '/' + a; };

// Entende o prazo escrito à mão (ex.: "em até 1 dia útil", "D+2", "na hora") quando o número não foi preenchido
export function diasDoTexto(t) {
  t = String(t || '').toLowerCase();
  if (!t) return null;
  if (/na hora|imediat|mesmo dia|d\+0|no dia do|caem? sozinh|automaticamente|no vencimento/.test(t)) return 0;
  let m = /d\+(\d+)/.exec(t) || /(\d+)\s*dias?\s*(?:úteis|útil|uteis|util)/.exec(t);
  if (m) return Number(m[1]);
  const ext = { um: 1, uma: 1, dois: 2, duas: 2, 'três': 3, tres: 3, quatro: 4, cinco: 5 };
  m = /(um|uma|dois|duas|três|tres|quatro|cinco)\s*dias?\s*(?:úteis|útil|uteis|util)/.exec(t);
  if (m) return ext[m[1]];
  return null;
}

// Soma meses no calendário; se o dia não existe no mês final, cai no último dia (31/08 + 6 meses = 28/02)
export function somaMeses(iso, m) {
  const [a, mes, dia] = iso.split('-').map(Number);
  const alvo = mes - 1 + m, ano = a + Math.floor(alvo / 12), mm = ((alvo % 12) + 12) % 12;
  const ult = new Date(Date.UTC(ano, mm + 1, 0)).getUTCDate();
  return ano + '-' + String(mm + 1).padStart(2, '0') + '-' + String(Math.min(dia, ult)).padStart(2, '0');
}
const mesesTxt = m => m % 12 === 0 ? (m === 12 ? '1 ano' : m / 12 + ' anos') : m + (m === 1 ? ' mês' : ' meses');
const prazoTxt = d => d % 365 === 0 ? (d / 365 === 1 ? '1 ano' : d / 365 + ' anos') : Math.round(d / 30.44) >= 1 && Math.abs(d - Math.round(d / 30.44) * 30.44) < 4 ? Math.round(d / 30.44) + (Math.round(d / 30.44) === 1 ? ' mês' : ' meses') : d + ' dias';

export function ofertaParaTela(r, mudancas = []) {
  const hoje = Date.now();
  const venc = r.vencimento ? new Date(r.vencimento + 'T12:00:00-03:00').getTime() : null;
  // Vencimento pode ser data fixa ou prazo contado da aplicação (carência em dias, ex.: 365)
  const prazoDias = r.so_no_vencimento && !venc && r.carencia_dias > 0 ? r.carencia_dias : null;
  const diasVenc = venc ? Math.max(0, Math.ceil((venc - hoje) / 864e5)) : (prazoDias || 0);
  const lock = r.so_no_vencimento && (venc || prazoDias);
  return {
    id: r.id, inst: r.instituicao, cor: r.cor || null, nome: r.nome, tipo: r.tipo, tipoLabel: r.tipo_label || undefined,
    min: n(r.minimo), minimoData: r.minimo_data || null, pct: n(r.pct), pctDepois: n(r.pct_depois), promoMeses: r.promo_meses,
    base: r.indexador, taxaFixa: n(r.taxa_fixa), isentoIR: r.isento_ir, indexador: r.indexador_texto || r.indexador,
    lockMeses: lock ? Math.max(1, Math.round(diasVenc / 30.44)) : 0,
    carenciaDias: lock ? diasVenc : r.carencia_dias,
    rendeDepois: n(r.rende_depois), inicioDias: r.inicio_rendimento ?? null, rendeFds: !!r.rende_fds,
    maximo: n(r.aplicacao_max), limite: n(r.limite_valor), pctAcima: n(r.pct_acima), vencimento: r.vencimento || null, prazoDias, prazoMeses: prazoDias && r.prazo_meses ? r.prazo_meses : null,
    creditoDias: r.credito_dias ?? diasDoTexto(r.credito_texto),
    pedir: lock ? (venc ? 'Só no vencimento (' + dataBR(r.vencimento) + ')' : 'Só no vencimento, ' + (r.prazo_meses ? mesesTxt(r.prazo_meses) : prazoTxt(prazoDias)) + ' depois de aplicar') : (r.pedir_texto || ''),
    creditoTexto: r.credito_texto || '',
    ondeComprar: (r.onde_comprar || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [banco, ...obs] = l.split(/\s+[—–-]\s+/); return { banco: banco.trim(), obs: obs.join(' — ').trim() }; }),
    protecao: r.protecao || '', condicoes: r.condicoes || '', validade: r.validade || '',
    fonte: r.fonte_url, fonteNome: r.fonte_nome,
    conferido: ms(r.conferido_em), publicado: ms(r.publicado_em), status: r.status,
    mudouEm: mudancas.reduce((mx, c) => Math.max(mx, ms(c.em) || 0), 0) || null,
    changes: mudancas.map(c => ({ campo: c.campo, antes: c.antes, depois: c.depois })),
  };
}


// Linha da tabela carteira <-> formato do app
export const aplicacaoParaTela = r => ({
  id: r.id, ofertaId: r.oferta_id, inst: r.instituicao, nome: r.nome, tipo: r.tipo, cor: r.cor,
  base: r.indexador, pct: n(r.pct), taxaFixa: n(r.taxa_fixa), promoMeses: r.promo_meses, pctDepois: n(r.pct_depois),
  limite: n(r.limite_valor), pctAcima: n(r.pct_acima), isentoIR: !!r.isento_ir, vencimento: r.vencimento,
  valor: n(r.valor), aplicadoEm: r.aplicado_em, cumpreCondicao: r.cumpre_condicao ?? null,
  saldoCorrigido: n(r.saldo_corrigido), corrigidoEm: r.corrigido_em || null, metaId: r.meta_id || null,
});
export const aplicacaoParaBanco = (a, usuarioId) => ({
  id: a.id, usuario_id: usuarioId, oferta_id: a.ofertaId || null, instituicao: a.inst, nome: a.nome, tipo: a.tipo || null, cor: a.cor || null,
  indexador: a.base, pct: a.pct ?? null, taxa_fixa: a.taxaFixa ?? null, promo_meses: a.promoMeses || null, pct_depois: a.pctDepois ?? null,
  limite_valor: a.limite || null, pct_acima: a.pctAcima ?? null, isento_ir: !!a.isentoIR, vencimento: a.vencimento || null,
  valor: a.valor, aplicado_em: a.aplicadoEm, cumpre_condicao: a.cumpreCondicao ?? null,
  saldo_corrigido: a.saldoCorrigido ?? null, corrigido_em: a.corrigidoEm || null, meta_id: a.metaId || null, atualizado_em: new Date().toISOString(),
});
