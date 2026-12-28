import assert from 'node:assert/strict';
import test from 'node:test';
import { criarArmazenamento } from '../../js/armazenamento.js';
import { PERCENTUAIS_PADRAO } from '../../js/dominio.js';
import { ErroGithub } from '../../js/github.js';
import { consultarPreco } from '../../js/preco.js';
import { montarTabela } from '../../js/referencia.js';
import { memoria } from './apoio.js';

const sku = (condicao, menorCentavos, idioma = 'PT', acabamento = 'holo') => ({ condicao, idioma, acabamento, menorCentavos, anuncios: 1 });
const tabela = (extra) => montarTabela({ resultado: null, idioma: 'PT', acabamento: 'holo', percentuais: PERCENTUAIS_PADRAO, estimativaCentavos: null, nmManualCentavos: null, ...extra });
const valores = (t) => t.linhas.map((l) => l.centavos);
const fontes = (t) => t.linhas.map((l) => l.fonte);

test('anúncio do estado vence; o resto sai do NM', () => {
  const t = tabela({ resultado: { skus: [sku('near_mint', 10000), sku('near_mint', 12000), sku('moderately_played', 9000), sku('damaged', 100, 'EN')], mercado: null }, estimativaCentavos: 5 });
  assert.deepEqual(valores(t), [10000, 8500, 9000, 5000, 3000]);
  assert.deepEqual(fontes(t), ['jornada', 'calculado', 'jornada', 'calculado', 'calculado']);
});

test('NM: outro acabamento, mercado, estimativa e nada, nessa ordem', () => {
  const mercado = { centavos: 7000, tipo: 'reference' };
  const outro = tabela({ resultado: { skus: [sku('near_mint', 6000, 'PT', 'normal'), sku('near_mint', 1, 'EN')], mercado } });
  assert.deepEqual([outro.nm.origem, valores(outro)[0], fontes(outro)[0]], ['outro_acabamento', 6000, 'calculado']);
  assert.deepEqual(tabela({ resultado: { skus: [], mercado }, estimativaCentavos: 9 }).nm, { origem: 'mercado', centavos: 7000 });
  const estimada = tabela({ estimativaCentavos: 1000 });
  assert.deepEqual([valores(estimada), new Set(fontes(estimada))], [[1000, 850, 700, 500, 300], new Set(['estimativa'])]);
  assert.deepEqual([tabela({}).nm, valores(tabela({}))], [null, [null, null, null, null, null]]);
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
const ok = (pedido, extra) => ({ pedido, carta: CARTA, status: 'ok', mensagem: '', atualizadoEm: 'x', mercado: { centavos: 1000, tipo: 'ask' }, skus: [sku('near_mint', 1000), { condicao: 1, menorCentavos: 'x' }, null], ...extra });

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
