import assert from 'node:assert/strict';
import test from 'node:test';
import { adicionar, definirQuantidade, linhas, reconciliar, totais, validarCarrinho } from '../../js/carrinho.js';
import { formatarWhatsapp, montarMensagem, normalizarWhatsapp, urlWhatsapp } from '../../js/whatsapp.js';
import { ADAMO, CARTA, PIKACHU } from './apoio.js';

const LOJA = { nome: 'Minhas Cartas', whatsapp: '5511987654321' };

test('adiciona até o limite do estoque; zero remove', () => {
  let itens = adicionar(adicionar([], CARTA), CARTA);
  assert.deepEqual(itens, [{ id: 'a1', quantidade: 1, precoCentavos: 145000, nome: 'Charizard ex' }]);
  itens = definirQuantidade(itens, PIKACHU, 99);
  assert.equal(itens[1].quantidade, 3);
  assert.deepEqual(totais(linhas(itens, [CARTA, PIKACHU])), { quantidade: 4, centavos: 148750 });
  assert.equal(definirQuantidade(itens, PIKACHU, 0).length, 1);
});

test('nunca passa do estoque, por nenhum caminho', () => {
  let itens = [];
  for (let i = 0; i < 10; i++) itens = adicionar(itens, PIKACHU);
  assert.equal(itens[0].quantidade, PIKACHU.quantidade);
  assert.equal(definirQuantidade(itens, PIKACHU, 4)[0].quantidade, 3);
  assert.equal(definirQuantidade([], CARTA, 2)[0].quantidade, 1);
  assert.deepEqual(adicionar([], { ...CARTA, quantidade: 0 }), []);
  assert.equal(reconciliar(itens, [{ ...PIKACHU, quantidade: 1 }]).itens[0].quantidade, 1);
});

test('descarta carrinho guardado malformado', () => {
  const bom = { id: 'a', quantidade: 1, precoCentavos: 5, nome: 'A' };
  assert.deepEqual(validarCarrinho([bom, bom, { ...bom, id: 'b', quantidade: 0 }, { ...bom, id: 'c', quantidade: '2' }, null, 3]), [bom]);
  for (const r of [null, {}, 'x']) assert.deepEqual(validarCarrinho(r), []);
});

test('reconcilia vendida, excluída, preço alterado e estoque menor', () => {
  const itens = [CARTA, { ...PIKACHU, quantidade: 3 }, ADAMO, { ...CARTA, id: 'zz', nome: 'Sumiu' }].map(({ id, quantidade, precoCentavos, nome }) => ({ id, quantidade, precoCentavos, nome }));
  const { itens: novos, avisos } = reconciliar(itens, [{ ...CARTA, quantidade: 0 }, { ...PIKACHU, quantidade: 2 }, { ...ADAMO, precoCentavos: 3500 }]);
  assert.deepEqual(novos.map((i) => [i.id, i.quantidade, i.precoCentavos]), [['b2', 2, 1250], ['c3', 1, 3500]]);
  assert.equal(avisos.length, 4);
  assert.match(avisos.join('\n'), /Charizard ex não está mais disponível[\s\S]*só há 2 unidades[\s\S]*de R\$\u00a029,90 para R\$\u00a035,00[\s\S]*Sumiu não está/);
  assert.deepEqual(reconciliar(novos, [{ ...PIKACHU, quantidade: 2 }, { ...ADAMO, precoCentavos: 3500 }]).avisos, []);
});

test('mensagem idêntica à do contrato', () => {
  assert.equal(montarMensagem('Minhas Cartas', [{ carta: CARTA, quantidade: 1 }]), `Olá! Vi sua loja Minhas Cartas e tenho interesse nestas cartas:

1x Charizard ex (199/165) · 151
   PT · NM · Holo · R$ 1.450,00

Total: R$ 1.450,00 (1 carta)
Podemos negociar?`);
});

test('proposta e recado entram depois do total', () => {
  const lista = [{ carta: CARTA, quantidade: 1 }];
  const fim = (pedido) => montarMensagem('L', lista, pedido).split('\n').slice(5);
  assert.deepEqual(fim({ propostaCentavos: 130000, recado: 'Retiro em mãos' }).map((l) => l.replace(/\u00a0/g, ' ')), ['Total: R$ 1.450,00 (1 carta)', 'Minha proposta: R$ 1.300,00', 'Recado: Retiro em mãos', 'Podemos negociar?']);
  assert.equal(montarMensagem('L', lista, { propostaCentavos: null, recado: '' }), montarMensagem('L', lista));
});

test('emoji, & e # sobrevivem na URL; emoji cortado não derruba', () => {
  const carta = { ...CARTA, nome: 'Pikachu & Zekrom #1 ⚡🔥 100%' };
  const url = urlWhatsapp({ ...LOJA, nome: 'A & B \ud83d' }, [{ carta, quantidade: 2 }]);
  assert.match(url, /^https:\/\/wa\.me\/5511987654321\?text=[^&#\s+]+$/);
  const texto = decodeURIComponent(url.split('?text=')[1]);
  assert.match(texto, /2x Pikachu & Zekrom #1 ⚡🔥 100% \(199\/165\)/);
  assert.match(texto, /R\$ 1\.450,00 cada\n\nTotal: R\$ 2\.900,00 \(2 cartas\)/);
});

test('sem WhatsApp válido ou sem itens não há link', () => {
  const lista = [{ carta: CARTA, quantidade: 1 }];
  for (const whatsapp of ['', '123', undefined]) assert.equal(urlWhatsapp({ ...LOJA, whatsapp }, lista), null);
  assert.equal(urlWhatsapp(LOJA, []), null);
});

test('carrinho enorme cabe na URL e mantém o total certo', () => {
  const lista = Array.from({ length: 300 }, (_, i) => ({ carta: { ...ADAMO, id: `x${i}` }, quantidade: 1 }));
  const url = urlWhatsapp(LOJA, lista);
  assert.ok(url.length <= 6000, String(url.length));
  const texto = decodeURIComponent(url);
  assert.match(texto, /Total: R\$ 8\.970,00 \(300 cartas\)/);
  const [, resto] = /e mais (\d+) cartas/.exec(texto);
  assert.equal(texto.match(/1x Ádamo/g).length + Number(resto), 300);
});

test('normaliza o número de WhatsApp', () => {
  const casos = {
    '(11) 91234-5678': '5511912345678', '+55 (11) 91234-5678': '5511912345678', '011 91234-5678': '5511912345678', '0055 11 91234 5678': '5511912345678',
    '(55) 99123-4567': '5555991234567', '(11) 3123-4567': '551131234567', '': '', '  ': '',
  };
  for (const [texto, esperado] of Object.entries(casos)) assert.equal(normalizarWhatsapp(texto), esperado, texto);
  for (const t of ['1234', '91234-5678', '(11) 81234-5678', '+1 415 555 0100 22', 'abc', '11912345678x', '5511912345678901']) assert.equal(normalizarWhatsapp(t), null, t);
  assert.equal(formatarWhatsapp('5511912345678'), '(11) 91234-5678');
  assert.equal(formatarWhatsapp(''), '');
});
