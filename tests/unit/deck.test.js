import assert from 'node:assert/strict';
import test from 'node:test';
import { contarItens } from '../../js/carrinho.js';
import { capaSugerida, energiaBasica, escreverDecklist, lerDecklist } from '../../js/deck.js';
import { resumoVersao, validarCarta } from '../../js/dominio.js';
import { editarCarta } from '../../js/estoque.js';
import { ordenar } from '../../js/filtros.js';
import { criarTcgdex } from '../../js/tcgdex.js';
import { montarMensagem } from '../../js/whatsapp.js';
import { CARTA, fetchFalso, resposta } from './apoio.js';

const IMG = 'https://assets.tcgdex.net';
const DECK = {
  id: 'd1', tipo: 'deck', nome: 'Charizard ex', precoCentavos: 25000, quantidade: 1, imagem: `${IMG}/pt/sv/sv03/125`, observacao: 'Pronto para jogar',
  lista: [{ quantidade: 3, nome: 'Charizard ex', codigo: 'OBF 125', imagem: `${IMG}/pt/sv/sv03/125` }, { quantidade: 57, nome: 'Energia de Fogo', codigo: 'SVE 2', imagem: '' }],
  criadoEm: '2026-12-29T00:00:00.000Z', atualizadoEm: '2026-12-29T00:00:00.000Z',
};

test('lê a decklist do TCG Live e do Limitless e pula os títulos', () => {
  const { linhas, ignoradas } = lerDecklist(`Pokémon: 8\r\n4 Charmander MEW 4\n* 3x Charizard ex (OBF 125)\n1 Lumineon V BRS-TG TG12 PH\n
Treinador (30)\n4 Rare Candy\n2 Boss's Orders PAL 172\nEnergy: 7\n7 Basic {R} Energy SVE 2\nTotal Cards: 60\nTotal de cartas: 60\nCharmander`);
  assert.deepEqual(linhas.map((l) => [l.quantidade, l.nome, l.codigo]), [
    [4, 'Charmander', 'MEW 4'], [3, 'Charizard ex', 'OBF 125'], [1, 'Lumineon V', 'BRS-TG TG12'],
    [4, 'Rare Candy', ''], [2, "Boss's Orders", 'PAL 172'], [7, 'Basic {R} Energy', 'SVE 2'],
  ]);
  assert.deepEqual(ignoradas, ['Charmander']);
  assert.deepEqual(lerDecklist(escreverDecklist(linhas)).linhas, linhas);
});

test('energia básica em português e inglês; especial não é básica', () => {
  for (const nome of ['Basic {R} Energy', 'Fire Energy', 'Basic Fire Energy', 'Energia de Fogo', 'Energia Básica de Fogo']) {
    assert.deepEqual(energiaBasica(nome), { nome: 'Energia de Fogo', imagem: `${IMG}/pt/swsh/swsh12.5/153` }, nome);
  }
  assert.equal(energiaBasica('Basic Metal Energy').imagem, `${IMG}/pt/swsh/swsh12.5/159`);
  for (const nome of ['Mist Energy', 'Energia Nebulosa', 'Double Turbo Energy', 'Energy Search']) assert.equal(energiaBasica(nome), null, nome);
});

test('a capa é a primeira carta forte com imagem', () => {
  assert.equal(capaSugerida([{ nome: 'Charmander', imagem: 'a' }, { nome: 'Pidgeot ex', imagem: '' }, { nome: 'Charizard ex', imagem: 'c' }]), 'c');
  assert.equal(capaSugerida([{ nome: 'Exeggcute', imagem: '' }, { nome: 'Pidgey', imagem: 'b' }]), 'b');
  assert.equal(capaSugerida([]), '');
});

test('deck é validado e descarta linhas e imagens estranhas', () => {
  const deck = validarCarta({ ...DECK, estranho: 1, lista: [...DECK.lista, { quantidade: 0, nome: 'x' }, { quantidade: 1, nome: 'Y', imagem: 'https://mau.example/x' }] });
  assert.deepEqual(deck.lista[2], { quantidade: 1, nome: 'Y', codigo: '', imagem: '' });
  assert.equal(deck.lista.length, 3);
  assert.equal('estranho' in deck, false);
  assert.equal(resumoVersao(validarCarta(DECK)), 'Deck com 60 cartas');
  for (const ruim of [{ nome: '' }, { lista: [] }, { lista: null }, { precoCentavos: 0 }, { quantidade: -1 }]) assert.equal(validarCarta({ ...DECK, ...ruim }), null);
});

test('editar deck grava só o que mudou, inclusive a lista', () => {
  const base = validarCarta(DECK);
  const json = { versao: 1, cartas: [DECK] };
  assert.equal(editarCarta(json, base, { ...base, lista: structuredClone(base.lista) }), json);
  const lista = [{ ...base.lista[0], quantidade: 4 }];
  const [salvo] = editarCarta(json, base, { ...base, nome: 'Novo', lista }).cartas;
  assert.deepEqual([salvo.nome, salvo.lista, salvo.precoCentavos], ['Novo', lista, 25000]);
});

test('carrinho e mensagem separam decks de cartas', () => {
  const deck = { carta: validarCarta(DECK), quantidade: 1 };
  assert.equal(contarItens([deck]), '1 deck');
  assert.equal(contarItens([deck, { carta: CARTA, quantidade: 2 }]), '2 cartas e 1 deck');
  const texto = montarMensagem('Loja', [deck]).replace(/\u00a0/g, ' ');
  assert.match(texto, /interesse nestes itens:\n\n1x Charizard ex\n {3}Deck com 60 cartas · R\$ 250,00\n\nTotal: R\$ 250,00 \(1 deck\)/);
  assert.deepEqual(ordenar([deck.carta, CARTA], 'estado').map((c) => c.id), ['a1', 'd1']);
});

test('monta o deck: código, nome, energia e carta desconhecida', async () => {
  const conjunto = (nome) => ({ id: 'sv03', name: 'x', cards: [{ id: 'sv03-125', localId: '125', name: nome, image: `${IMG}/pt/sv/sv03/125` }] });
  const f = fetchFalso((url) => {
    const c = url.pathname.replace('/v2', '');
    if (c === '/en/sets' && url.search) return resposta(200, url.searchParams.get('abbreviation.official') === 'eq:OBF' ? [{ id: 'sv03' }] : []);
    if (/\/sets$/.test(c)) return resposta(200, [{ id: 'sv01', name: 'a' }, { id: 'sv03', name: 'b' }]);
    if (/\/sets\/sv03$/.test(c)) return resposta(200, conjunto('Charizard ex'));
    if (/\/cards$/.test(c)) return resposta(200, url.searchParams.get('name') === 'Rare Candy' ? [{ id: 'sv01-9', localId: '9', name: 'Rare Candy', image: `${IMG}/en/sv/sv01/9` }] : []);
    if (c.endsWith('/cards/sv01-9')) return resposta(200, { id: 'sv01-9', localId: '9', name: c.startsWith('/pt') ? 'Doce Raro' : 'Rare Candy', image: `${IMG}/${c.slice(1, 3)}/sv/sv01/9`, set: { id: 'sv01', name: 'a', cardCount: {} } });
    return resposta(404, {});
  });
  const lista = await criarTcgdex({ fetch: f, imagemExiste: async () => false }).montarDeck(lerDecklist('3 Charizard ex OBF 125\n4 Rare Candy\n2 Fire Energy SVE 2\n1 Inventada ZZZ 9').linhas);
  assert.deepEqual(lista.map((l) => [l.quantidade, l.nome, l.codigo, l.imagem.slice(IMG.length)]), [
    [3, 'Charizard ex', 'OBF 125', '/pt/sv/sv03/125'], [4, 'Doce Raro', '', '/pt/sv/sv01/9'],
    [2, 'Energia de Fogo', 'SVE 2', '/pt/swsh/swsh12.5/153'], [1, 'Inventada', 'ZZZ 9', ''],
  ]);
  await assert.rejects(criarTcgdex({ fetch: async () => { throw new Error('rede'); } }).montarDeck([{ quantidade: 1, nome: 'A', codigo: 'OBF 1' }]), /catálogo/);
});
