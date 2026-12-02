// Minha carteira: estimativa de quanto cada aplicação anotada à mão já rendeu.
// Conta por dia útil (252 no ano), sem feriados: por isso pode dar alguns centavos de diferença do banco.

const DIA = 864e5;
const dataLocal = s => new Date(s + 'T12:00:00Z');
const ehUtil = d => { const w = d.getUTCDay(); return w !== 0 && w !== 6; };
export const aliqIR = dias => dias <= 180 ? 0.225 : dias <= 360 ? 0.20 : dias <= 720 ? 0.175 : 0.15;

/** Taxa anual (%) de uma aplicação no mês m desde que foi feita. pctUsado: % do indexador. */
function taxaAnual(p, pctUsado, ref) {
  if (p.base === 'Pre') return p.taxaFixa || 0;
  if (p.base === 'IPCA') return ((1 + (ref.ipca || 0) / 100) * (1 + (p.taxaFixa || 0) / 100) - 1) * 100;
  if (p.base === 'Selic') return (ref.selic || ref.cdi) * pctUsado / 100 + (p.taxaFixa || 0);
  return ref.cdi * pctUsado / 100;
}
function pctNoMes(p, m) { return (p.promoMeses && m >= p.promoMeses && p.pctDepois != null) ? p.pctDepois : (p.pct ?? 100); }
const fatorDia = a => Math.pow(1 + a / 100, 1 / 252) - 1;

/**
 * p: { base, pct, taxaFixa, promoMeses, pctDepois, limite, pctAcima, isentoIR, vencimento, valor, aplicadoEm }
 * ref: { cdi, selic, ipca } em % ao ano. hoje: 'AAAA-MM-DD'.
 * Começa a render no dia útil seguinte ao depósito; para no vencimento.
 */
export function estimar(p, ref, hoje) {
  const ini = dataLocal(p.aplicadoEm), fimHoje = dataLocal(hoje);
  const venc = p.vencimento ? dataLocal(p.vencimento) : null;
  const fim = venc && venc < fimHoje ? venc : fimHoje;
  const valor = Number(p.valor) || 0;
  // limite: até quanto vale o % (null = sem teto; 0 = todo o valor já passou do teto)
  const lim = p.limite != null && p.limite >= 0 && valor > p.limite ? p.limite : null;
  const partes = lim != null ? [[lim, false], [valor - lim, true]] : [[valor, false]];
  const pctParte = (acima, m) => acima ? (p.pctAcima ?? 100) : pctNoMes(p, m);
  let saldos = partes.map(([v]) => v), diasUteis = 0;
  for (let d = new Date(ini.getTime() + DIA); d <= fim; d = new Date(d.getTime() + DIA)) {
    if (!ehUtil(d)) continue;
    const m = Math.floor((d - ini) / DIA / 30.44);
    saldos = saldos.map((s, i) => s * (1 + fatorDia(taxaAnual(p, pctParte(partes[i][1], m), ref))));
    diasUteis++;
  }
  const saldo = saldos.reduce((a, b) => a + b, 0);
  const rendeu = saldo - valor;
  const diasCorridos = Math.max(0, Math.round((fim - ini) / DIA));
  const venceu = !!(venc && venc <= fimHoje);
  const mHoje = Math.floor((fimHoje - ini) / DIA / 30.44);
  const porDia = venceu ? 0 : saldos.reduce((a, s, i) => a + s * fatorDia(taxaAnual(p, pctParte(partes[i][1], mHoje), ref)), 0);
  const ir = p.isentoIR ? 0 : Math.max(0, rendeu) * aliqIR(diasCorridos);
  return { saldo, rendeu, porDia, ir, liquido: saldo - ir, diasUteis, venceu, acimaDoLimite: lim != null ? valor - lim : 0 };
}
