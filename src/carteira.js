// Minha carteira: estimativa de quanto cada aplicação anotada à mão já rendeu.
// Conta por dia útil (252 no ano), sem feriados: por isso pode dar alguns centavos de diferença do banco.
// Conferido com o Cofrinho do Mercado Pago em 04/12/2026: R$ 100 a 115% do CDI, depósito na quinta, +R$ 0,03 na sexta.

const DIA = 864e5;
const dataLocal = s => new Date(s + 'T12:00:00Z');
// Feriados nacionais (sem CDI nesses dias). Atualizar todo ano.
const FERIADOS = new Set(['2026-01-01','2026-02-16','2026-02-17','2026-04-03','2026-04-21','2026-05-01','2026-06-04','2026-09-07','2026-10-12','2026-11-02','2026-11-20','2026-12-25',
  '2027-01-01','2027-02-08','2027-02-09','2027-03-26','2027-04-21','2027-05-27','2027-09-07','2027-10-12','2027-11-02','2027-11-15','2028-01-01']);
const ehUtil = d => { const w = d.getUTCDay(); return w !== 0 && w !== 6 && !FERIADOS.has(d.toISOString().slice(0, 10)); };
const proxUtil = d => { let x = new Date(d.getTime() + DIA); while (!ehUtil(x)) x = new Date(x.getTime() + DIA); return x; };
export const aliqIR = dias => dias <= 180 ? 0.225 : dias <= 360 ? 0.20 : dias <= 720 ? 0.175 : 0.15;
// IOF regressivo (tabela oficial): no 1º dia leva 96% do rendimento, cai até 3% no 29º e zera a partir do 30º dia corrido.
const TAB_IOF = [96, 93, 90, 86, 83, 80, 76, 73, 70, 66, 63, 60, 56, 53, 50, 46, 43, 40, 36, 33, 30, 26, 23, 20, 16, 13, 10, 6, 3];
export const aliqIOF = dias => dias <= 0 ? 0 : dias >= 30 ? 0 : TAB_IOF[dias - 1] / 100;

/** A taxa maior da oferta depende de uma condição (ex.: depositar R$ 1.000 por mês)? */
export const temCondicao = o => !!o && o.pctDepois != null && !o.promoMeses && Number(o.pct) > Number(o.pctDepois);

/**
 * Taxa que a aplicação realmente recebe. Se a oferta tem condição e a pessoa não confirmou que cumpre,
 * conta com a taxa sem a condição (pctDepois), sem teto. Melhor errar pra menos.
 */
export function taxaEfetiva(o, cumpre) {
  const base = { inicioDias: o.inicioDias ?? null, rendeFds: !!o.rendeFds, base: o.base, pct: o.pct, taxaFixa: o.taxaFixa, promoMeses: o.promoMeses, pctDepois: o.pctDepois, limite: o.limite, pctAcima: o.pctAcima, isentoIR: !!o.isentoIR };
  if (temCondicao(o) && cumpre !== true) return Object.assign(base, { pct: o.pctDepois, limite: null, pctAcima: null, semCondicao: true });
  return base;
}

/** Taxa anual (%) de uma aplicação no mês m desde que foi feita. pctUsado: % do indexador. */
function taxaAnual(p, pctUsado, ref) {
  if (p.base === 'Pre') return p.taxaFixa || 0;
  if (p.base === 'IPCA') return ((1 + (ref.ipca || 0) / 100) * (1 + (p.taxaFixa || 0) / 100) - 1) * 100;
  if (p.base === 'Selic') return (ref.selic || ref.cdi) * pctUsado / 100 + (p.taxaFixa || 0);
  return ref.cdi * pctUsado / 100;
}
function pctNoMes(p, m) { return (p.promoMeses && m >= p.promoMeses && p.pctDepois != null) ? p.pctDepois : (p.pct ?? 100); }
const fatorDia = (a, corrido) => Math.pow(1 + a / 100, 1 / (corrido ? 365 : 252)) - 1;
// Como os bancos fazem: o % vale sobre o CDI DO DIA (taxa diária do CDI × %), não sobre a taxa anual.
// Conferido com a Caixinha Turbo do Nubank em 06/12/2026: R$ 5.000 a 115%, 14 dias úteis = R$ 41,04 exatos.
function fatorDiaP(p, pctUsado, ref, corrido) {
  const n = corrido ? 365 : 252, dia = a => Math.pow(1 + a / 100, 1 / n) - 1;
  if (p.base === 'Pre' || p.base === 'IPCA') return dia(taxaAnual(p, pctUsado, ref));
  if (p.base === 'Selic') return dia(ref.selic || ref.cdi) * pctUsado / 100 + dia(p.taxaFixa || 0);
  return dia(ref.cdi) * pctUsado / 100;
}

/**
 * p: { base, pct, taxaFixa, promoMeses, pctDepois, limite, pctAcima, isentoIR, vencimento, valor, aplicadoEm }
 * ref: { cdi, selic, ipca } em % ao ano. hoje: 'AAAA-MM-DD'.
 * Rende em dias úteis. O rendimento de cada dia só aparece de madrugada do dia seguinte (é assim no Mercado Pago),
 * então hoje ainda não conta. O dia do depósito conta pela metade: o banco paga só a parte do dia em que o dinheiro
 * já estava lá, e o Radar não sabe a hora. Para no vencimento.
 * rendeFds: o banco paga todo dia corrido, fim de semana e feriado também (ex.: 99Pay). Aí cada dia rende 1/365 do ano
 * e o rendimento de sábado aparece no domingo.
 * inicioDias = 0: rende o dia do depósito inteiro e o rendimento do dia já aparece no mesmo dia (ex.: Nubank).
 * inicioDias = 1: o banco só começa a render no dia útil seguinte ao depósito (ex.: PicPay), sem meio dia.
 * Correção manual: se a pessoa disse que o banco mostrava saldoCorrigido no dia corrigidoEm (de manhã, já com o
 * rendimento até a véspera), a conta recomeça desse valor, contando dia inteiro a partir de corrigidoEm.
 */
export function estimar(p, ref, hoje) {
  const ini = dataLocal(p.aplicadoEm), fimHoje = dataLocal(hoje);
  const corr = p.saldoCorrigido != null && p.corrigidoEm ? dataLocal(p.corrigidoEm) : null;
  // inicioDias 0 (ex.: Nubank): o saldo corrigido já inclui o rendimento do próprio dia, então conta a partir do dia seguinte.
  // Banco que credita no dia útil seguinte (ex.: MP): saldo corrigido no fim de semana ainda não tem o rendimento de sexta.
  let inicioConta = corr ? (p.inicioDias === 0 ? new Date(corr.getTime() + DIA) : corr) : ini;
  if (corr && p.inicioDias !== 0 && !p.rendeFds) while (!ehUtil(inicioConta) && inicioConta > ini) inicioConta = new Date(inicioConta.getTime() - DIA);
  const venc = p.vencimento ? dataLocal(p.vencimento) : null;
  const fim = venc && venc < fimHoje ? venc : fimHoje;
  // inicioDias 0: o banco já mostra o rendimento de hoje, então hoje (dia útil) também entra.
  const fimLoop = p.inicioDias === 0 && !(venc && venc <= fimHoje) ? new Date(fimHoje.getTime() + DIA) : fim;
  const valor = Number(p.valor) || 0;
  const base = corr ? Number(p.saldoCorrigido) : valor;
  // limite: até quanto vale o % (null = sem teto; 0 = todo o valor já passou do teto)
  const lim = p.limite != null && p.limite >= 0 && base > p.limite ? p.limite : null;
  const partes = lim != null ? [[lim, false], [base - lim, true]] : [[base, false]];
  const pctParte = (acima, m) => acima ? (p.pctAcima ?? 100) : pctNoMes(p, m);
  let saldos = partes.map(([v]) => v), diasUteis = 0;
  const extrato = []; // [{data, v}]: quanto rendeu em cada dia, na data em que o banco mostra
  // Vencimento: o dia do vencimento não rende mais. Sem vencimento: conta até ontem (Nubank: até hoje).
  for (let d = inicioConta; d < fimLoop; d = new Date(d.getTime() + DIA)) {
    if (!p.rendeFds) {
      if (!ehUtil(d)) continue;
      // O rendimento de um dia útil só cai no próximo dia útil: o de sexta aparece na segunda, não no sábado.
      // inicioDias 0 (ex.: Nubank): o banco já mostra o rendimento no próprio dia, então sexta conta no fim de semana.
      if (p.inicioDias !== 0 && proxUtil(d) > fimHoje) continue;
    }
    const noDeposito = !corr && d.getTime() === ini.getTime();
    if (noDeposito && p.inicioDias === 1) continue;
    const peso = noDeposito && p.inicioDias !== 0 ? 0.5 : 1;
    const m = Math.floor((d - ini) / DIA / 30.44);
    const antes = saldos.reduce((a, b) => a + b, 0);
    saldos = saldos.map((s, i) => s * Math.pow(1 + fatorDiaP(p, pctParte(partes[i][1], m), ref, p.rendeFds), peso));
    const mostra = p.inicioDias === 0 ? d : p.rendeFds ? new Date(d.getTime() + DIA) : proxUtil(d);
    extrato.push({ data: mostra.toISOString().slice(0, 10), v: saldos.reduce((a, b) => a + b, 0) - antes });
    diasUteis += peso;
  }
  const saldo = saldos.reduce((a, b) => a + b, 0);
  const rendeu = saldo - valor;
  const diasCorridos = Math.max(0, Math.round((fim - ini) / DIA));
  const venceu = !!(venc && venc <= fimHoje);
  const mHoje = Math.floor((fimHoje - ini) / DIA / 30.44);
  const porDia = venceu ? 0 : saldos.reduce((a, s, i) => a + s * fatorDiaP(p, pctParte(partes[i][1], mHoje), ref, p.rendeFds), 0);
  // Se tirar hoje: primeiro sai o IOF (só nos primeiros 29 dias), depois o IR sobre o que sobrou do rendimento
  const iof = Math.max(0, rendeu) * aliqIOF(diasCorridos);
  const ir = p.isentoIR ? 0 : Math.max(0, rendeu - iof) * aliqIR(diasCorridos);
  return { extrato, saldo, rendeu, porDia, iof, ir, liquido: saldo - iof - ir, rendeuLiquido: rendeu - iof - ir, diasUteis, diasCorridos, venceu, acimaDoLimite: lim != null ? base - lim : 0 };
}
