import test from 'node:test';
import assert from 'node:assert/strict';
import { estimar, taxaEfetiva, centavos, aliqIOF, temCondicao } from '../src/carteira.js';

const ref = { cdi: 14.65, selic: 14.65, ipca: 4.6 };

test('carteira: 100% do CDI por 252 dias úteis rende o CDI do ano', () => {
  const r = estimar({ base: 'CDI', pct: 100, valor: 1000, aplicadoEm: '2026-01-05' }, ref, '2026-01-05');
  assert.equal(r.rendeu, 0);
  const r2 = estimar({ base: 'CDI', pct: 100, valor: 1000, aplicadoEm: '2026-01-02' }, ref, '2026-01-09');
  assert.equal(r2.diasUteis, 5);
  assert.ok(Math.abs(r2.rendeu - 1000 * (Math.pow(1.1465, 5 / 252) - 1)) < 1e-9);
});

test('carteira: acima do limite rende o % de cima', () => {
  const p = { base: 'CDI', pct: 115, limite: 5000, pctAcima: 100, valor: 8000, aplicadoEm: '2026-01-02' };
  const r = estimar(p, ref, '2026-01-09');
  const esp = 5000 * (Math.pow(1 + 14.65 * 1.15 / 100, 5 / 252) - 1) + 3000 * (Math.pow(1.1465, 5 / 252) - 1);
  assert.ok(Math.abs(r.rendeu - esp) < 1e-9);
  assert.equal(r.acimaDoLimite, 3000);
});

test('carteira: para de render no vencimento e calcula IR', () => {
  const r = estimar({ base: 'Pre', taxaFixa: 14, valor: 1000, aplicadoEm: '2026-01-02', vencimento: '2026-01-09' }, ref, '2026-03-01');
  assert.equal(r.diasUteis, 5); assert.equal(r.venceu, true); assert.equal(r.porDia, 0);
  assert.ok(Math.abs(r.iof - r.rendeu * aliqIOF(7)) < 1e-9);
  assert.ok(Math.abs(r.ir - (r.rendeu - r.iof) * 0.225) < 1e-9);
  const isento = estimar({ base: 'CDI', pct: 95, isentoIR: true, valor: 1000, aplicadoEm: '2026-01-02' }, ref, '2026-01-09');
  assert.equal(isento.ir, 0);
});

test('carteira: R$ 100 por 1 dia útil — o caso do Cofrinho Mercado Pago', () => {
  const ref2 = { cdi: 13.65 };
  const oferta = { base: 'CDI', pct: 115, pctDepois: 100, limite: 5000, pctAcima: 100 };
  // sem confirmar a condição (R$ 1.000 por mês na conta), conta 100% do CDI
  const p = Object.assign(taxaEfetiva(oferta, null), { valor: 100, aplicadoEm: '2026-12-03' });
  assert.equal(p.pct, 100); assert.equal(p.limite, null);
  const r = estimar(p, ref2, '2026-12-04');
  assert.equal(r.diasUteis, 1);
  assert.equal(centavos(r.rendeu), 0.05);           // bruto, 100% do CDI
  assert.ok(Math.abs(r.iof - r.rendeu * 0.96) < 1e-12); // 1º dia: IOF leva 96%
  assert.equal(centavos(r.rendeuLiquido), 0);       // se tirar hoje, quase nada
  // quem cumpre a condição fica com 115%
  const p2 = Object.assign(taxaEfetiva(oferta, true), { valor: 100, aplicadoEm: '2026-12-03' });
  assert.equal(centavos(estimar(p2, ref2, '2026-12-04').rendeu), 0.05);
});

test('carteira: IOF regressivo zera no 30º dia e fim de semana não rende', () => {
  assert.equal(aliqIOF(1), 0.96); assert.equal(aliqIOF(29), 0.03); assert.equal(aliqIOF(30), 0);
  const sexta = estimar({ base: 'CDI', pct: 100, valor: 1000, aplicadoEm: '2026-12-04' }, ref, '2026-12-06');
  assert.equal(sexta.diasUteis, 0);
  assert.equal(temCondicao({ pct: 130, pctDepois: 100, promoMeses: 2 }), false); // promoção por prazo não é condição
});
