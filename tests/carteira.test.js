import test from 'node:test';
import assert from 'node:assert/strict';
import { estimar } from '../src/carteira.js';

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
  assert.ok(Math.abs(r.ir - r.rendeu * 0.225) < 1e-9);
  const isento = estimar({ base: 'CDI', pct: 95, isentoIR: true, valor: 1000, aplicadoEm: '2026-01-02' }, ref, '2026-01-09');
  assert.equal(isento.ir, 0);
});
