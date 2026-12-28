import assert from 'node:assert/strict';
import test from 'node:test';
import { criarArmazenamento } from '../../js/armazenamento.js';
import { PERCENTUAIS_PADRAO } from '../../js/dominio.js';
import { ErroGithub } from '../../js/github.js';
import { consultarPreco } from '../../js/preco.js';
import { descreverFonte, montarTabela } from '../../js/referencia.js';
import { memoria } from './apoio.js';

const sku = (condicao, menorCentavos, idioma = 'PT', acabamento = 'holo') => ({ condicao, idioma, acabamento, menorCentavos, anuncios: 1 });
const tabela = (extra) => montarTabela({ resultado: null, idioma: 'PT', acabamento: 'holo', percentuais: PERCENTUAIS_PADRAO, estimativaCentavos: null, nmManualCentavos: null, ...extra });
const valores = (t) => t.linhas.map((l) => l.centavos);
const fontes = (t) => t.linhas.map((l) => l.fonte);

const textos = (t) => t.linhas.map((l) => descreverFonte(l, t.nm, PERCENTUAIS_PADRAO));
const jornada = (skus, mercado = null) => ({ resultado: { skus, mercado } });
const ask = (centavos) => ({ centavos, tipo: 'ask' });

test('anúncio do estado vence; o resto sai do NM', () => {
  const t = tabela({ ...jornada([sku('near_mint', 10000), sku('near_mint', 12000), sku('moderately_played', 8000), sku('damaged', 100, 'EN')]), estimativaCentavos: 5 });
  assert.deepEqual(valores(t), [10000, 8500, 8000, 5000, 3000]);
  assert.deepEqual(fontes(t), ['jornada', 'calculado', 'jornada', 'calculado', 'calculado']);
});

test('caso real base1-4: sem NM, sai do anúncio SP e nunca do "ask" do danificado', () => {
  const t = tabela(jornada([sku('lightly_played', 649000), sku('moderately_played', 500000), sku('damaged', 150000)], ask(150000)));
  assert.deepEqual(valores(t), [763529, 649000, 500000, 381765, 150000]);
  assert.deepEqual(fontes(t), ['calculado', 'jornada', 'jornada', 'calculado', 'jornada']);
  assert.deepEqual(textos(t), ['Calculado a partir do anúncio SP', 'Menor anúncio na Jornada Games', 'Menor anúncio na Jornada Games', 'Calculado, 50% do NM', 'Menor anúncio na Jornada Games']);
});

test('caso real sv03.5-199: SP anunciado acima do NM é descartado e informado', () => {
  const t = tabela(jornada([sku('near_mint', 210000), sku('lightly_played', 299000)], ask(210000)));
  assert.deepEqual(valores(t), [210000, 178500, 147000, 105000, 63000]);
  assert.equal(textos(t)[1], 'Calculado, 85% do NM (anúncio a R$ 2.990,00)');
  assert.equal(textos(t)[2], 'Calculado, 70% do NM');
});

test('caso real swsh7-215: cada idioma usa o próprio anúncio', () => {
  const dados = jornada([sku('lightly_played', 1350000, 'EN'), sku('near_mint', 1450000, 'PT')], ask(1350000));
  assert.deepEqual(valores(tabela(dados)), [1450000, 1232500, 1015000, 725000, 435000]);
  const en = tabela({ ...dados, idioma: 'EN' });
  assert.deepEqual(valores(en), [1588235, 1350000, 1111765, 794118, 476471]);
  assert.equal(textos(en)[0], 'Calculado a partir do anúncio SP');
  const jp = tabela({ ...dados, idioma: 'JP' });
  assert.deepEqual([valores(jp)[0], textos(jp)[0]], [1450000, 'Anúncio NM em português']);
});

test('caso real me01-001: centavos, outro acabamento e outro idioma', () => {
  const dados = jornada([sku('near_mint', 50, 'EN', 'normal'), sku('near_mint', 35, 'PT', 'normal'), sku('near_mint', 67, 'PT', 'reverse_holo')], ask(35));
  const de = (idioma, acabamento) => tabela({ ...dados, idioma, acabamento });
  assert.deepEqual(valores(de('EN', 'normal')), [50, 43, 35, 25, 15]);
  assert.deepEqual(valores(de('PT', 'normal')), [35, 30, 25, 18, 11]);
  assert.deepEqual(valores(de('PT', 'reverse_holo')), [67, 57, 47, 34, 20]);
  assert.deepEqual([valores(de('EN', 'reverse_holo'))[0], textos(de('EN', 'reverse_holo'))[0]], [50, 'Anúncio NM de outro acabamento']);
  assert.deepEqual([valores(de('JP', 'reverse_holo'))[0], textos(de('JP', 'reverse_holo'))[0]], [67, 'Anúncio NM em português']);
  assert.deepEqual([valores(de('JP', 'holo'))[0], textos(de('JP', 'holo'))[0]], [35, 'Anúncio NM em português, outro acabamento']);
});

test('nenhum valor cai abaixo de 1 centavo', () => {
  assert.deepEqual(valores(tabela(jornada([sku('near_mint', 1)]))), [1, 1, 1, 1, 1]);
  assert.deepEqual(valores(tabela(jornada([sku('damaged', 1)]))), [3, 3, 2, 2, 1]);
});

test('sem anúncio útil: última venda, depois estimativa, depois nada; "ask" sozinho não serve', () => {
  const venda = tabela({ ...jornada([], { centavos: 7000, tipo: 'reference' }), estimativaCentavos: 9 });
  assert.deepEqual([valores(venda), textos(venda)[0]], [[7000, 5950, 4900, 3500, 2100], 'Última venda, estado não informado']);
  const estimada = tabela({ ...jornada([], ask(7000)), estimativaCentavos: 1000 });
  assert.deepEqual([valores(estimada), new Set(fontes(estimada))], [[1000, 850, 700, 500, 300], new Set(['estimativa'])]);
  assert.deepEqual(textos(estimada).slice(0, 2), ['Estimativa internacional', 'Estimativa, 85% do NM']);
  const nada = tabela(jornada([], ask(7000)));
  assert.deepEqual([nada.nm, valores(nada), textos(nada)], [null, Array(5).fill(null), Array(5).fill('')]);
});

test('a tabela nunca sobe: o cálculo é limitado ao estado melhor e o anúncio igual vale', () => {
  const t = tabela(jornada([sku('near_mint', 1000), sku('lightly_played', 1000), sku('moderately_played', 400), sku('damaged', 401)]));
  assert.deepEqual(valores(t), [1000, 1000, 400, 400, 300]);
  assert.deepEqual(textos(t).slice(3), ['Calculado, igual ao estado acima', 'Calculado, 30% do NM (anúncio a R$ 4,01)']);
});

test('NM digitado recalcula a tabela inteira', () => {
  const t = tabela({ resultado: { skus: [sku('lightly_played', 1)], mercado: null }, estimativaCentavos: 9, nmManualCentavos: 20000 });
  assert.deepEqual(valores(t), [20000, 17000, 14000, 10000, 6000]);
  assert.deepEqual(valores(tabela({ nmManualCentavos: 1 })), [1, 1, 1, 1, 1]);
});

const CARTA = 'sv03.5-199';
function cenario(entregas) {
  let tempo = 1_000_000;
  const pedidos = [];
  let leituras = 0;
  const deps = {
    armazenamento: criarArmazenamento(memoria()),
    agora: () => tempo,
    esperar: async (ms, signal) => { signal?.throwIfAborted(); tempo += ms; },
    novoId: () => `p${pedidos.length + 1}`,
    github: {
      dispararPreco: async (pedido, carta) => void pedidos.push({ pedido, carta }),
      lerPreco: async (pedido) => {
        const e = entregas(++leituras, pedido);
        if (e instanceof Error) throw e;
        return e;
      },
    },
  };
  return { deps, pedidos, passar: (ms) => (tempo += ms), leituras: () => leituras };
}
const ok = (pedido, extra) => ({ pedido, carta: CARTA, status: 'ok', mensagem: '', atualizadoEm: 'x', mercado: ask(1000), skus: [sku('near_mint', 1000), { condicao: 1, menorCentavos: 'x' }, null], ...extra });

test('espera o resultado, valida, tolera falha de rede e reaproveita por 6 h', async () => {
  const c = cenario((n, p) => (n === 1 ? null : n === 2 ? new ErroGithub('rede', 'x') : ok(p)));
  const r = await consultarPreco(c.deps, CARTA);
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.skus.map((s) => s.menorCentavos), [1000, null]);
  assert.equal(c.leituras(), 3);
  await consultarPreco(c.deps, CARTA);
  assert.equal(c.pedidos.length, 1);
  await consultarPreco(c.deps, CARTA, { forcar: true });
  assert.equal(c.pedidos.length, 2);
  c.passar(6 * 3600_000 + 1);
  await consultarPreco(c.deps, CARTA);
  assert.equal(c.pedidos.length, 3);
});

test('para em 120 s, com 40 leituras', async () => {
  const c = cenario(() => null);
  const r = await consultarPreco(c.deps, CARTA);
  assert.equal(r.status, 'erro');
  assert.match(r.mensagem, /demorou/);
  assert.equal(c.leituras(), 40);
});

test('falha não fica guardada; resultado de outra carta é recusado', async () => {
  const c = cenario((n, p) => ok(p, { status: 'limite', mensagem: 'Limite' }));
  assert.equal((await consultarPreco(c.deps, CARTA)).mensagem, 'Limite');
  await consultarPreco(c.deps, CARTA);
  assert.equal(c.pedidos.length, 2);
  const trocada = cenario((n, p) => ok(p, { carta: 'base1-4' }));
  assert.match((await consultarPreco(trocada.deps, CARTA)).mensagem, /inesperados/);
});

test('cancelar interrompe, token inválido sobe na hora e id estranho nem é pedido', async () => {
  const c = cenario(() => null);
  await assert.rejects(consultarPreco(c.deps, CARTA, { signal: AbortSignal.abort() }), { name: 'AbortError' });
  const t = cenario(() => new ErroGithub('token_invalido', 'x'));
  await assert.rejects(consultarPreco(t.deps, CARTA), { codigo: 'token_invalido' });
  assert.equal(t.leituras(), 1);
  const e = cenario(() => null);
  assert.equal((await consultarPreco(e.deps, 'exu-!')).status, 'erro');
  assert.equal(e.pedidos.length, 0);
});
