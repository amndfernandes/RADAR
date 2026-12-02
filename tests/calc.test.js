import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projetar, aliqIR, bateprazo, situacao } from '../src/calc.js';

const ref = { cdi: 14.65, selic: 14.75, ipca: 4.5 };
const cofrinho = { minimo: 1, pct: 100, indexador: 'CDI', isento_ir: false, carencia_dias: 0, credito_dias: 0 };

test('mesmo resultado do protótipo: R$ 2.000 + R$ 800/mês em 6 meses', () => {
  const pj = projetar({ ...cofrinho, pct: 102 }, 2000, 800, 6, ref);
  assert.equal(pj.invest, 6800);
  assert.equal(pj.rend.toFixed(2), '266.75');
  assert.equal(pj.final.toFixed(2), '7066.75');
});

test('aporte mensal entra já no primeiro mês', () => {
  const pj = projetar(cofrinho, 0, 50, 3, ref);
  assert.equal(pj.invest, 150);
  assert.equal(pj.inicio, 0);
});

test('mínimo vale para cada aplicação', () => {
  const pj = projetar({ ...cofrinho, minimo: 150 }, 0, 100, 3, ref);
  assert.equal(pj.inicio, 1); // junta 200 no 2º mês
  assert.equal(pj.parado, 100);
});

test('IR regressivo', () => {
  assert.equal(aliqIR(180), 0.225); assert.equal(aliqIR(181), 0.20);
  assert.equal(aliqIR(720), 0.175); assert.equal(aliqIR(721), 0.15);
});

test('LCA isenta não desconta IR', () => {
  assert.equal(projetar({ ...cofrinho, isento_ir: true }, 1000, 0, 12, ref).ir, 0);
});

test('prazo total = carência + crédito', () => {
  const lca90 = { ...cofrinho, carencia_dias: 90, credito_dias: 1 };
  assert.equal(bateprazo(lca90, 'm3'), false);
  assert.equal(bateprazo(lca90, 'y1'), true);
  assert.equal(bateprazo({ ...cofrinho, credito_dias: null }, 'any'), true);
  assert.equal(bateprazo({ ...cofrinho, credito_dias: null }, 'y1'), false);
});

test('sem estimativa antes do primeiro resgate possível', () => {
  const st = situacao({ ...cofrinho, carencia_dias: 365 }, 6, { ini: 100, men: 50 }, ref);
  assert.equal(st.ok, false); assert.equal(st.motivo, 'prazo');
});
