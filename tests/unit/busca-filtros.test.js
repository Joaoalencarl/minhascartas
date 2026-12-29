import assert from 'node:assert/strict';
import test from 'node:test';
import { interpretarBusca, normalizarNumero } from '../../js/busca.js';
import { colecoesDe, filtrar, ordenar, numerosDePagina, paginar } from '../../js/filtros.js';
import { ADAMO, CARTA, PIKACHU } from './apoio.js';

const semVazios = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== null));

test('interpreta a busca do catálogo', () => {
  const casos = {
    charizard: { tipo: 'nome', nome: 'charizard' },
    ' charizard   ex ': { tipo: 'nome', nome: 'charizard ex' },
    'charizard 199': { tipo: 'nome', nome: 'charizard', numero: '199' },
    'pikachu TG05': { tipo: 'nome', nome: 'pikachu', numero: 'TG05' },
    '199/165': { tipo: 'impresso', numero: '199', total: 165 },
    '006 / 165': { tipo: 'impresso', numero: '006', total: 165 },
    'tg12/tg30': { tipo: 'impresso', numero: 'tg12', total: 30 },
    'charizard ex 199/165': { tipo: 'impresso', nome: 'charizard ex', numero: '199', total: 165 },
    'sv03.5-199': { tipo: 'id', id: 'sv03.5-199' },
    199: { tipo: 'so_numero', numero: '199' },
    porygon2: { tipo: 'nome', nome: 'porygon2' },
    'Ho-Oh': { tipo: 'nome', nome: 'Ho-Oh' },
    'mewtwo-gx': { tipo: 'nome', nome: 'mewtwo-gx' },
    '  ': { tipo: 'vazia' },
  };
  for (const [texto, esperado] of Object.entries(casos)) assert.deepEqual(semVazios(interpretarBusca(texto)), esperado, texto);
});

test('compara números ignorando zeros à esquerda', () => {
  for (const [a, b] of [['006', '6'], ['tg05', 'TG5'], ['000', '0'], ['100', '100'], ['25a', '25A']]) assert.equal(normalizarNumero(a), normalizarNumero(b));
  assert.notEqual(normalizarNumero('60'), normalizarNumero('6'));
});

const TODAS = [CARTA, PIKACHU, ADAMO];
const nomes = (cs) => cs.map((c) => c.nome);

test('filtra sem ligar para acento e combina filtros', () => {
  assert.deepEqual(nomes(filtrar(TODAS, { busca: 'ADAMO' })), ['Ádamo']);
  assert.deepEqual(nomes(filtrar(TODAS, { busca: '151 pika' })), ['Pikachu']);
  assert.deepEqual(nomes(filtrar(TODAS, { busca: '199/1' })), ['Charizard ex', 'Ádamo']);
  assert.deepEqual(nomes(filtrar(TODAS, { colecao: 'sv03.5', idioma: 'EN' })), ['Pikachu']);
  assert.deepEqual(filtrar(TODAS, { colecao: 'sv03.5', estado: 'MP' }), []);
});

test('ordena sem alterar a lista original', () => {
  assert.deepEqual(nomes(ordenar(TODAS, 'menor-preco')), ['Pikachu', 'Ádamo', 'Charizard ex']);
  assert.deepEqual(nomes(ordenar(TODAS, 'maior-preco')), ['Charizard ex', 'Ádamo', 'Pikachu']);
  assert.deepEqual(nomes(ordenar(TODAS, 'nome')), ['Ádamo', 'Charizard ex', 'Pikachu']);
  assert.deepEqual(nomes(ordenar(TODAS, 'estado')), ['Charizard ex', 'Pikachu', 'Ádamo']);
  for (const c of ['recentes', 'constructor', undefined]) assert.deepEqual(nomes(ordenar(TODAS, c)), ['Ádamo', 'Pikachu', 'Charizard ex']);
  assert.deepEqual(nomes(TODAS), ['Charizard ex', 'Pikachu', 'Ádamo']);
});

test('coleções únicas em ordem alfabética', () => {
  assert.deepEqual(colecoesDe(TODAS), [{ valor: 'sv03.5', nome: '151' }, { valor: 'swsh10', nome: 'Estrelas Radiantes' }]);
});

test('páginas de 40, sem sair das pontas', () => {
  const lista = Array.from({ length: 81 }, (_, i) => i);
  assert.deepEqual([paginar(lista, 1).itens.length, paginar(lista, 1).total], [40, 3]);
  assert.deepEqual(paginar(lista, 99), { itens: [80], pagina: 3, total: 3 });
  assert.deepEqual(paginar([], 5), { itens: [], pagina: 1, total: 1 });
  assert.equal(paginar(lista.slice(0, 40), 1).total, 1);
  assert.deepEqual(numerosDePagina(1, 7), [1, 2, null, 7]);
  assert.deepEqual(numerosDePagina(4, 7), [1, null, 3, 4, 5, null, 7]);
  assert.deepEqual(numerosDePagina(2, 3), [1, 2, 3]);
});
