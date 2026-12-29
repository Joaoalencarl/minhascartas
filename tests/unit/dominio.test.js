import assert from 'node:assert/strict';
import test from 'node:test';
import { avisoDaImagem, imagemSegura, linguaTrocada, outraVersao, resumoVersao, urlImagem, validarCarta, validarCartas, validarLoja } from '../../js/dominio.js';
import { CARTA } from './apoio.js';

test('aceita a carta do contrato sem mudar nada', () => assert.deepEqual(validarCarta(CARTA), CARTA));

test('recusa campos essenciais inválidos', () => {
  const ruins = [
    { id: '' }, { nome: 3 }, { idioma: 'FR' }, { idioma: 'toString' }, { acabamento: '__proto__' }, { estado: 'M' },
    { precoCentavos: 10.5 }, { precoCentavos: 0 }, { precoCentavos: '100' }, { quantidade: -1 }, { quantidade: 1.5 }, { quantidade: null },
  ];
  for (const r of ruins) assert.equal(validarCarta({ ...CARTA, ...r }), null, JSON.stringify(r));
  for (const r of [null, [], 'x', 1]) assert.equal(validarCarta(r), null);
});

test('imagem só do TCGdex', () => {
  assert.equal(urlImagem(CARTA.imagem, 'high'), `${CARTA.imagem}/high.webp`);
  for (const u of ['http://assets.tcgdex.net/a', 'https://assets.tcgdex.net.mal.com/a', 'https://assets.tcgdex.net/../x', 'https://assets.tcgdex.net/a?b=1', 'javascript:alert(1)', undefined]) {
    assert.equal(imagemSegura(u), '', String(u));
  }
  assert.equal(urlImagem(''), '');
});

test('lista: descarta inválidas e repetidas, mas arquivo malformado é erro', () => {
  assert.deepEqual(validarCartas({ versao: 1, cartas: [CARTA, { ...CARTA, nome: 'Repetida' }, { id: 'x' }, null] }), [CARTA]);
  assert.throws(() => validarCartas({}));
  assert.throws(() => validarCartas(null));
});

test('loja: completa o que faltar com o padrão', () => {
  assert.deepEqual(validarLoja(null).percentuais, { NM: 100, SP: 85, MP: 70, HP: 50, D: 30 });
  const loja = validarLoja({ nome: ' Minha ', whatsapp: '119', percentuais: { SP: 80, MP: 0, HP: '50', D: 201 } });
  assert.equal(loja.nome, 'Minha');
  assert.equal(loja.whatsapp, '');
  assert.deepEqual(loja.percentuais, { NM: 100, SP: 80, MP: 70, HP: 50, D: 30 });
});

test('resumo da versão', () => assert.equal(resumoVersao(CARTA), 'PT · NM · Holo'));

test('avisa quando a imagem é de outra língua', () => {
  const com = (lingua, idioma) => ({ idioma, imagem: `https://assets.tcgdex.net/${lingua}/me/mep/050` });
  for (const [lingua, idioma] of [['pt', 'PT'], ['en', 'EN'], ['ja', 'JP']]) assert.equal(avisoDaImagem(com(lingua, idioma)), '');
  assert.equal(avisoDaImagem(com('de', 'PT')), 'Imagem em alemão');
  assert.equal(avisoDaImagem(com('pt', 'EN')), 'Imagem em português');
  assert.equal(linguaTrocada(com('xx', 'PT')), 'outra língua');
  assert.equal(linguaTrocada({ idioma: 'PT', imagem: '' }), '');
});

test('imagem de outra versão da carta é reconhecida pelo endereço', () => {
  const com = (carta, caminho) => ({ carta, idioma: 'PT', imagem: caminho && `https://assets.tcgdex.net/${caminho}` });
  assert.equal(outraVersao(com('mep-084', 'pt/me/mep/084')), false);
  assert.equal(outraVersao(com('swsh9tg-TG17', 'pt/swsh/swsh9/TG17')), false);
  assert.equal(outraVersao(com('mep-084', '')), false);
  assert.equal(avisoDaImagem(com('mep-084', 'pt/me/me05/039')), 'Imagem de outra versão');
  assert.equal(avisoDaImagem(com('30th-c-002', 'en/ex/ex1/5')), 'Imagem de outra versão');
});
