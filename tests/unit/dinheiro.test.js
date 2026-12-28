import assert from 'node:assert/strict';
import test from 'node:test';
import { aplicarPercentual, formatarBRL, interpretarPreco, numeroBR } from '../../js/dinheiro.js';

test('formata centavos em pt-BR com espaço comum', () => {
  const casos = [[0, 'R$ 0,00'], [5, 'R$ 0,05'], [100, 'R$ 1,00'], [145000, 'R$ 1.450,00'], [123456789, 'R$ 1.234.567,89']];
  for (const [centavos, texto] of casos) assert.equal(formatarBRL(centavos), texto);
});

test('interpreta preços digitados', () => {
  const casos = {
    1450: 145000, '1.450': 145000, '1450,5': 145050, '1.450,00': 145000, 'R$ 12,90': 1290, '12.90': 1290, '12.9': 1290,
    '0,01': 1, '0,29': 29, '1,15': 115, ' 8 ': 800, '999.999,99': 99999999, 0: 0,
  };
  for (const [texto, centavos] of Object.entries(casos)) assert.equal(interpretarPreco(texto), centavos, texto);
});

test('recusa o que não é preço', () => {
  for (const t of ['', 'abc', '-5', '1,234', '1.45,00', '1.2345', '12,', ',50', '1e3', '1.000.000,00', null, undefined]) assert.equal(interpretarPreco(t), null, String(t));
});

test('ida e volta pelo campo de preço', () => {
  for (const c of [1, 99, 100, 1290, 145000, 99999999]) assert.equal(interpretarPreco(numeroBR(c)), c);
});

test('percentual arredonda para centavo inteiro', () => {
  assert.equal(aplicarPercentual(145000, 85), 123250);
  assert.equal(aplicarPercentual(333, 85), 283);
  assert.equal(aplicarPercentual(1, 30), 0);
});
