// Cálculos do Radar: projeção de rendimento líquido, IR regressivo e regras de resgate.
// Sem dependências: roda no navegador, no Node (testes) e nas funções do Supabase.

/** Taxa anual efetiva (%) de uma oferta num mês m, a partir das referências do dia. */
export function taxaAnual(o, m, ref) {
  const promo = o.promo_meses && m < o.promo_meses;
  const pct = (promo ? o.pct : (o.pct_depois ?? o.pct)) / 100;
  switch (o.indexador) {
    case 'CDI': return ref.cdi * pct;
    case 'Selic': return ref.selic * pct + (o.taxa_fixa || 0);
    case 'Pre': return o.taxa_fixa || 0;
    case 'IPCA': return ((1 + (ref.ipca || 0) / 100) * (1 + (o.taxa_fixa || 0) / 100) - 1) * 100;
    default: throw new Error('Indexador desconhecido: ' + o.indexador);
  }
}

export const taxaMes = (o, m, ref) => Math.pow(1 + taxaAnual(o, m, ref) / 100, 1 / 12) - 1;

/** Alíquota de IR regressivo pelo número de dias corridos aplicados. */
export const aliqIR = dias => dias <= 180 ? 0.225 : dias <= 360 ? 0.20 : dias <= 720 ? 0.175 : 0.15;

/**
 * Projeção com aporte mensal no começo de cada mês (inclusive o primeiro).
 * O dinheiro só é aplicado quando o acumulado alcança o mínimo — vale para cada aplicação.
 */
export function projetar(o, ini, men, meses, ref) {
  let invest = 0, bruto = 0, ir = 0, pend = 0, inicio = null;
  const minimo = Number(o.minimo) || 0;
  for (let k = 0; k < meses; k++) {
    pend += (k === 0 ? (ini || 0) : 0) + (men || 0);
    if (!(pend > 0 && pend >= minimo)) continue;
    if (inicio === null) inicio = k;
    let v = pend;
    for (let m = k; m < meses; m++) v *= 1 + taxaMes(o, m, ref);
    if (!o.isento_ir) ir += (v - pend) * aliqIR((meses - k) * 30);
    bruto += v; invest += pend; pend = 0;
  }
  return { invest, ir, final: bruto - ir + pend, rend: bruto - ir - invest, inicio, parado: pend };
}

/** Dias até poder pedir o resgate (carência ou vencimento). */
export function diasAteResgate(o, hoje = new Date()) {
  if (o.vencimento && (o.carencia_dias || 0) === 0 && o.so_no_vencimento) {
    return Math.max(0, Math.ceil((new Date(o.vencimento) - hoje) / 864e5));
  }
  return o.carencia_dias || 0;
}

/** Situação da oferta num prazo de comparação (meses). */
export function situacao(o, meses, sim, ref, hoje = new Date()) {
  const prim = diasAteResgate(o, hoje);
  if (meses * 30 < prim) return { ok: false, motivo: 'prazo', diasAteResgate: prim };
  const pj = projetar(o, sim.ini, sim.men, meses, ref);
  if (pj.inicio === null) {
    let k = 0, acc = (sim.ini || 0) + (sim.men || 0);
    while (acc < o.minimo && k < 600 && sim.men > 0) { k++; acc += sim.men; }
    return { ok: false, motivo: 'minimo', mesMinimo: sim.men > 0 ? k : null };
  }
  return { ok: true, pj, inicio: pj.inicio };
}

/** Prazo total até o dinheiro estar na conta, usado nos alertas. */
export function bateprazo(o, opcao, hoje = new Date()) {
  const c = diasAteResgate(o, hoje), d = o.credito_dias;
  const total = d == null ? Infinity : c + d;
  switch (opcao) {
    case 'd1': return c === 0 && d != null && d <= 1;
    case 'd5': return c === 0 && d != null && d <= 5;
    case 'm3': return total <= 90;
    case 'y1': return total <= 365;
    default: return true;
  }
}

export function bateAlerta(a, o, tipoEvento, hoje = new Date()) {
  if (!a.ativo) return false;
  if (tipoEvento === 'novo' && !a.novidades) return false;
  if (tipoEvento === 'mudou' && !a.mudancas) return false;
  if (a.tipos?.length && !a.tipos.includes(o.tipo)) return false;
  if (Number(o.minimo) > Number(a.aporte_max)) return false;
  return bateprazo(o, a.prazo_max || 'any', hoje);
}
