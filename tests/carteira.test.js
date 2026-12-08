import test from 'node:test';
import assert from 'node:assert/strict';
import { estimar, taxaEfetiva, aliqIOF, temCondicao } from '../src/carteira.js';

const ref = { cdi: 14.65, selic: 14.65, ipca: 4.6 };

test('carteira: 100% do CDI por 252 dias úteis rende o CDI do ano', () => {
  const r = estimar({ base: 'CDI', pct: 100, valor: 1000, aplicadoEm: '2026-01-05' }, ref, '2026-01-05');
  assert.equal(r.rendeu, 0);
  const r2 = estimar({ base: 'CDI', pct: 100, valor: 1000, aplicadoEm: '2026-01-02' }, ref, '2026-01-09');
  assert.equal(r2.diasUteis, 4.5); // sexta do depósito conta meia; dia 9 (hoje) ainda não
  assert.ok(Math.abs(r2.rendeu - 1000 * (Math.pow(1.1465, 4.5 / 252) - 1)) < 1e-9);
});

test('carteira: acima do limite rende o % de cima', () => {
  const p = { base: 'CDI', pct: 115, limite: 5000, pctAcima: 100, valor: 8000, aplicadoEm: '2026-01-02' };
  const r = estimar(p, ref, '2026-01-09');
  const d = Math.pow(1.1465, 1 / 252) - 1; // % sobre o CDI do dia
  // dia a dia: 5 mil a 115%, o resto (inclusive o que já rendeu) a 100%
  let t = 8000; for (const peso of [0.5, 1, 1, 1, 1]) t = 5000 * Math.pow(1 + d * 1.15, peso) + (t - 5000) * Math.pow(1 + d, peso);
  assert.ok(Math.abs(r.rendeu - (t - 8000)) < 1e-9);
  assert.ok(Math.abs(r.acimaDoLimite - (t - 5000)) < 1e-9);
});

test('carteira: para de render no vencimento e calcula IR', () => {
  const r = estimar({ base: 'Pre', taxaFixa: 14, valor: 1000, aplicadoEm: '2026-01-02', vencimento: '2026-01-09' }, ref, '2026-03-01');
  assert.equal(r.diasUteis, 4.5); assert.equal(r.venceu, true); assert.equal(r.porDia, 0);
  assert.ok(Math.abs(r.iof - r.rendeu * aliqIOF(7)) < 1e-9);
  assert.ok(Math.abs(r.ir - (r.rendeu - r.iof) * 0.225) < 1e-9);
  const isento = estimar({ base: 'CDI', pct: 95, isentoIR: true, valor: 1000, aplicadoEm: '2026-01-02' }, ref, '2026-01-09');
  assert.equal(isento.ir, 0);
});

test('carteira: R$ 100 no Cofrinho Mercado Pago, depositado na quinta, visto na sexta de manhã', () => {
  // Real (print de 04/12/2026): +R$ 0,03 creditado às 02h36 de sexta, 115% do CDI
  const ref2 = { cdi: 13.65 };
  const oferta = { base: 'CDI', pct: 115, pctDepois: 100, limite: 5000, pctAcima: 100 };
  const p = Object.assign(taxaEfetiva(oferta, true), { valor: 100, aplicadoEm: '2026-12-03' });
  const r = estimar(p, ref2, '2026-12-04');
  assert.equal(r.diasUteis, 0.5);
  assert.equal(Math.round(r.rendeu * 100) / 100, 0.03);
  assert.ok(Math.abs(r.iof - r.rendeu * 0.96) < 1e-12); // 1º dia: IOF leva 96%
  // segunda de manhã: meia quinta + sexta inteira (fim de semana não rende)
  const seg = estimar(p, ref2, '2026-12-07');
  assert.equal(seg.diasUteis, 1.5);
  // sem confirmar a condição, conta 100% do CDI e sem teto
  const semCond = taxaEfetiva(oferta, null);
  assert.equal(semCond.pct, 100); assert.equal(semCond.limite, null);
});

test('carteira: IOF regressivo zera no 30º dia e fim de semana não rende', () => {
  assert.equal(aliqIOF(1), 0.96); assert.equal(aliqIOF(29), 0.03); assert.equal(aliqIOF(30), 0);
  const sabado = estimar({ base: 'CDI', pct: 100, valor: 1000, aplicadoEm: '2026-12-05' }, ref, '2026-12-07');
  assert.equal(sabado.diasUteis, 0); // depositou no sábado: na segunda de manhã ainda não rendeu
  assert.equal(temCondicao({ pct: 130, pctDepois: 100, promoMeses: 2 }), false); // promoção por prazo não é condição
});

test('carteira: saldo corrigido à mão recomeça a conta do valor do banco', () => {
  const ref2 = { cdi: 13.65 };
  const p = { base: 'CDI', pct: 100, valor: 500, aplicadoEm: '2026-11-02', saldoCorrigido: 498, corrigidoEm: '2026-12-04' };
  const noDia = estimar(p, ref2, '2026-12-04');
  assert.equal(noDia.saldo, 498); assert.equal(noDia.rendeu, -2); assert.equal(noDia.diasUteis, 0);
  const seg = estimar(p, ref2, '2026-12-07'); // sexta inteira conta, fim de semana não
  assert.equal(seg.diasUteis, 1);
  assert.ok(Math.abs(seg.saldo - 498 * Math.pow(1.1365, 1 / 252)) < 1e-9);
});

test('carteira: PicPay só rende a partir do dia útil seguinte ao depósito', () => {
  const ref2 = { cdi: 13.65 };
  const p = Object.assign(taxaEfetiva({ base: 'CDI', pct: 102, inicioDias: 1 }, null), { valor: 50, aplicadoEm: '2026-12-03' });
  assert.equal(estimar(p, ref2, '2026-12-04').rendeu, 0); // real: R$ 0,00 na sexta de manhã
  assert.equal(estimar(p, ref2, '2026-12-07').diasUteis, 1); // segunda: só a sexta inteira
});

test('carteira: rendimento de sexta só aparece na segunda', () => {
  const p = { base: 'CDI', pct: 100, valor: 1000, aplicadoEm: '2026-11-30', inicioDias: 1 }; // depósito segunda
  const sex = estimar(p, ref, '2026-12-04'), sab = estimar(p, ref, '2026-12-05'), dom = estimar(p, ref, '2026-12-06'), seg = estimar(p, ref, '2026-12-07');
  assert.equal(sex.diasUteis, 3); // ter, qua, qui
  assert.equal(sab.diasUteis, 3); assert.equal(dom.diasUteis, 3);
  assert.equal(seg.diasUteis, 4); // + sexta
});

import { somaMeses } from '../src/db-mapa.js';
test('vencimento em meses: mesma data do mês, ou último dia', () => {
  assert.equal(somaMeses('2026-12-06', 6), '2027-06-06');
  assert.equal(somaMeses('2026-08-31', 6), '2027-02-28');
  assert.equal(somaMeses('2027-08-31', 6), '2028-02-29');
  assert.equal(somaMeses('2026-01-31', 1), '2026-02-28');
  assert.equal(somaMeses('2026-12-06', 12), '2027-12-06');
});

test('rende no fim de semana (99Pay): sábado aparece no domingo', () => {
  const ref = { cdi: 14.9 };
  const p = Object.assign(taxaEfetiva({ base: 'CDI', pct: 110, rendeFds: true }, null), { valor: 1000, aplicadoEm: '2026-12-01' });
  const sab = estimar(p, ref, '2026-12-06'); // até sábado (dias 1/2 + 2,3,4,5)
  const dom = estimar(p, ref, '2026-12-07');
  assert.ok(dom.rendeu > sab.rendeu, 'domingo rende');
  const util = estimar(Object.assign({}, p, { rendeFds: false }), ref, '2026-12-07');
  assert.ok(dom.rendeu > util.rendeu);
});

test('Nubank (inicioDias 0): R$ 5.000 a 115% de 16/11 a 06/12 dá R$ 41,04 (feriado 20/11 fora)', () => {
  const r = estimar({ base: 'CDI', pct: 115, valor: 5000, aplicadoEm: '2026-11-16', inicioDias: 0 }, { cdi: 13.65 }, '2026-12-06');
  assert.equal(r.diasUteis, 14);
  assert.equal(Math.round(r.rendeu * 100) / 100, 41.04);
});

test('Nubank (inicioDias 0): o de sexta aparece no sábado, nada novo na segunda', () => {
  const ref2 = { cdi: 13.65 };
  const p = { base: 'CDI', pct: 115, valor: 5000, aplicadoEm: '2026-11-16', inicioDias: 0 };
  const sab = estimar(p, ref2, '2026-12-05'), seg = estimar(p, ref2, '2026-12-07'), ter = estimar(p, ref2, '2026-12-08');
  assert.equal(sab.extrato.at(-1).data, '2026-12-05');
  assert.equal(seg.diasUteis, sab.diasUteis);
  assert.equal(ter.diasUteis, seg.diasUteis + 1);
  assert.equal(ter.extrato.at(-1).data, '2026-12-08');
});

test('MP: saldo corrigido no sábado ainda soma o rendimento de sexta na segunda', () => {
  const ref2 = { cdi: 13.65 };
  const p = { base: 'CDI', pct: 115, valor: 100, aplicadoEm: '2026-12-03', saldoCorrigido: 100.03, corrigidoEm: '2026-12-05' };
  assert.equal(estimar(p, ref2, '2026-12-06').saldo, 100.03);
  const seg = estimar(p, ref2, '2026-12-07');
  assert.equal(seg.diasUteis, 1); assert.equal(seg.extrato.at(-1).data, '2026-12-07');
});

test('carteira: rendimento que passa do teto rende o % de cima', () => {
  const p = { base: 'CDI', pct: 115, limite: 5000, pctAcima: 100, valor: 5000, aplicadoEm: '2026-11-16', inicioDias: 0 };
  const r = estimar(p, { cdi: 13.65 }, '2026-12-08');
  assert.ok(r.acimaDoLimite > 40 && r.acimaDoLimite < 50);
});
