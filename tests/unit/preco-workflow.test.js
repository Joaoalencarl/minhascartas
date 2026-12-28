import assert from 'node:assert/strict';
import test from 'node:test';
import { consultarJornada, criarGravador, executar, normalizarCodigo, normalizarSkus, validarEntradas } from '../../scripts/preco.mjs';
import { fetchFalso, resposta } from './apoio.js';

const CHAVE = 'chave-de-teste';
const CARTA = 'sv03.5-199';
const PEDIDO = '11111111-2222-4333-8444-555555555555';
// Formatos de docs.jornadagames.com: envelope paginado, erros NestJS e corpo do 429.
const busca = (...codigos) => resposta(200, { data: codigos.map((code, i) => ({ id: 100 + i, code, name: 'Charizard ex', kind: 'single', lowestPriceCents: 1 })), total: codigos.length, page: 1, totalPages: 1 });
const precos = (extra) => resposta(200, {
  id: 100, code: CARTA, market: { price: { amount: 58000, kind: 'ask' }, liquidity: { level: 'low', score: 0 } },
  skus: [
    { id: 'e7', condition: 'near_mint', language: 'PT', finish: 'holo', lowestPriceCents: 58000, highestPriceCents: 72000, listings: 4 },
    { id: 'e8', condition: 'damaged', language: 'PT', finish: 'holo', lowestPriceCents: null, highestPriceCents: null, listings: 0 },
    { id: 'e9', condition: 'near_mint', language: 'EN', finish: 'normal' },
  ],
  gradedSkus: [{ id: 'g', gradingCompany: 'PSA', grade: 10, language: 'PT', finish: 'holo', lowestPriceCents: 1, listings: 1 }],
  skuDetail: null, ...extra,
});
const limite = (code, retry) => resposta(429, { statusCode: 429, code, message: 'x', family: 'market' }, retry === undefined ? {} : { 'retry-after': String(retry) });

function consultar(rotas, { chave = CHAVE, carta = CARTA } = {}) {
  const f = fetchFalso(rotas);
  const esperas = [];
  return consultarJornada(carta, { chave, buscar: f, esperar: async (ms) => void esperas.push(ms) }).then((r) => ({ ...r, esperas, chamadas: f.chamadas }));
}
const ehBusca = (u) => u.pathname.endsWith('/search');

test('entradas: só UUID e id de carta', () => {
  validarEntradas({ pedido: PEDIDO, carta: CARTA });
  for (const carta of ['', undefined, '../x', 'a b-1', 'sv03.5-199;ls', '$(id)-1', 'sv03.5-199\n', `${'a'.repeat(30)}-1`]) assert.throws(() => validarEntradas({ pedido: PEDIDO, carta }), /CARTA/);
  for (const pedido of ['', undefined, 'x', `${PEDIDO}/..`, `${PEDIDO}\n`]) assert.throws(() => validarEntradas({ pedido, carta: CARTA }), /PEDIDO/);
});

test('código: ignora maiúsculas e zeros, não o resto', () => {
  assert.equal(normalizarCodigo('SV03.5-006'), normalizarCodigo('sv03.5-6'));
  assert.notEqual(normalizarCodigo('sv03.5-60'), normalizarCodigo('sv03.5-6'));
  assert.notEqual(normalizarCodigo('sv3.5-6'), normalizarCodigo('sv03.5-6'));
});

test('caminho feliz: código idêntico, chave só no cabeçalho, SKU sem anúncio e graduada fora', async () => {
  const r = await consultar((u) => (ehBusca(u) ? busca('sv03.5-19', 'SV03.5-199', 'sv03.5-1990') : precos()));
  assert.equal(r.status, 'ok');
  assert.equal(r.jornadaId, 101);
  assert.deepEqual(r.mercado, { centavos: 58000, tipo: 'ask' });
  assert.deepEqual(r.skus, [{ condicao: 'near_mint', idioma: 'PT', acabamento: 'holo', menorCentavos: 58000, anuncios: 4 }]);
  assert.equal(r.chamadas[0].url, 'https://api.jornadagames.com/v1/public/cards/search?q=sv03.5-199&game=pokemon');
  assert.equal(r.chamadas[1].url, 'https://api.jornadagames.com/v1/public/cards/101/prices');
  for (const c of r.chamadas) {
    assert.equal(c.opcoes.headers.Authorization, `Bearer ${CHAVE}`);
    assert.ok(!c.url.includes(CHAVE));
  }
});

const bruto = (condition, language, finish, lowestPriceCents = 100) => ({ condition, language, finish, lowestPriceCents, listings: 1 });

test('idioma e acabamento: variações de grafia caem no vocabulário da loja', () => {
  const casos = [
    ['PT', 'normal', 'PT', 'normal'], ['pt-BR', 'Holo', 'PT', 'holo'], ['pt', 'HOLOFOIL', 'PT', 'holo'], ['en', 'foil', 'EN', 'holo'],
    ['EN', 'reverse', 'EN', 'reverse_holo'], ['JP', 'Reverse Holo', 'JP', 'reverse_holo'], ['ja', 'reverse_holo', 'JP', 'reverse_holo'],
    ['JA', 'Poke Ball', 'JP', 'pokeball'], ['PT', 'masterball', 'PT', 'masterball'], ['PT', 'first_edition', 'PT', 'first_edition'],
  ];
  for (const [idioma, acabamento, i, a] of casos) {
    const { skus, ignorados } = normalizarSkus([bruto('Near_Mint', idioma, acabamento)]);
    assert.deepEqual(skus, [{ condicao: 'near_mint', idioma: i, acabamento: a, menorCentavos: 100, anuncios: 1 }], `${idioma} ${acabamento}`);
    assert.deepEqual(ignorados, {});
  }
});

test('valor desconhecido é descartado e contado, nunca aproximado', () => {
  const { skus, ignorados } = normalizarSkus([
    bruto('near_mint', 'ZH', 'holo'), bruto('near_mint', 'PT', 'etched'), bruto('near_mint', 'EN', 'etched'), bruto('mint', 'PT', 'holo'),
    bruto('near_mint', 'toString', 'constructor'), bruto('near_mint', null, undefined), bruto('near_mint', 'PT', '::error::\n<x>'), bruto('near_mint', 'ZH', 'etched', null), null,
  ]);
  assert.deepEqual(skus, []);
  assert.deepEqual(ignorados, {
    'idioma "ZH"': 1, 'acabamento "etched"': 2, 'condicao "mint"': 1, 'idioma "toString"': 1, 'acabamento "constructor"': 1,
    'idioma "null"': 1, 'acabamento "undefined"': 1, 'acabamento "??error????x?"': 1,
  });
  assert.deepEqual(normalizarSkus(undefined), { skus: [], ignorados: {} });
});

test('zeros: tenta outra grafia do número; sem igual é não encontrada', async () => {
  const r = await consultar((u) => (ehBusca(u) ? (u.searchParams.get('q') === 'swsh4-025' ? busca('swsh4-025') : busca()) : precos()), { carta: 'swsh4-25' });
  assert.equal(r.status, 'ok');
  const n = await consultar(() => busca('sv03.5-198'));
  assert.equal(n.status, 'nao_encontrada');
  assert.equal(n.chamadas.length, 1);
});

test('sem anúncios: usa o mercado; sem mercado, avisa; versões repetidas, avisa', async () => {
  const semSku = await consultar((u) => (ehBusca(u) ? busca(CARTA) : precos({ skus: [], market: { price: { amount: 9000, kind: 'reference' } } })));
  assert.deepEqual([semSku.status, semSku.mercado, semSku.skus], ['ok', { centavos: 9000, tipo: 'reference' }, []]);
  const nada = await consultar((u) => (ehBusca(u) ? busca(CARTA, CARTA) : precos({ skus: [], market: { price: null } })));
  assert.equal(nada.mercado, null);
  assert.match(nada.mensagem, /sem anúncios e sem vendas.*2 versões/);
});

test('429 com Retry-After curto espera uma vez só', async () => {
  let n = 0;
  const r = await consultar((u) => (ehBusca(u) ? (++n === 1 ? limite('RATE_LIMITED', 18) : busca(CARTA)) : precos()));
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.esperas, [19000]);
  const teimoso = await consultar(() => limite('RATE_LIMITED', 5));
  assert.deepEqual([teimoso.status, teimoso.chamadas.length], ['limite', 2]);
});

test('429 longo, sem Retry-After ou com cota esgotada não repete', async () => {
  for (const [codigo, retry] of [['RATE_LIMITED', 61], ['RATE_LIMITED', undefined], ['QUOTA_EXCEEDED', 5]]) {
    const r = await consultar(() => limite(codigo, retry));
    assert.deepEqual([r.status, r.chamadas.length, r.esperas.length], ['limite', 1, 0], `${codigo} ${retry}`);
  }
});

test('sem chave, 401, 403, 500, rede e formato estranho', async () => {
  const semChave = await consultar(() => assert.fail('não deveria consultar'), { chave: '' });
  assert.equal(semChave.status, 'sem_chave');
  const casos = [[resposta(401, { message: 'Chave de API inválida, expirada ou revogada.', statusCode: 401 }), 'sem_chave'], [resposta(403, {}), 'sem_chave'], [resposta(500, {}), 'erro'], [resposta(200, null), 'erro']];
  for (const [resp, status] of casos) assert.equal((await consultar(() => resp.clone())).status, status);
  assert.equal((await consultar(() => { throw new TypeError('fetch failed'); })).status, 'erro');
});

/** GitHub simulado com branch, arquivos e histórico. */
function repositorio({ ramo = true, arquivos = [], conflitos = 0 } = {}) {
  const estado = { ramo, arquivos: new Map(arquivos.map((n) => [n, `sha-${n}`])), commits: [...arquivos].reverse().map((n) => `Preço ${n.replace('.json', '')}`), gravados: {} };
  const f = fetchFalso((u, o) => {
    const p = u.pathname.replace('/repos/dono/repo', '');
    if (p === '/git/ref/heads/precos') return estado.ramo ? resposta(200, {}) : resposta(404, {});
    if (p === '/git/trees' || p === '/git/commits') return resposta(201, { sha: p });
    if (p === '/git/refs') { estado.ramo = true; return resposta(201, {}); }
    if (p === '/commits') return resposta(200, estado.commits.slice(0, 100).map((message) => ({ commit: { message } })));
    if (p === '/contents/') return resposta(200, [...estado.arquivos].map(([name, sha]) => ({ name, sha })).concat({ name: 'README.md', sha: 'r' }));
    const nome = p.replace('/contents/', '');
    const corpo = JSON.parse(o.body);
    assert.equal(corpo.branch, 'precos');
    if (o.method === 'DELETE') { assert.equal(corpo.sha, `sha-${nome}`); estado.arquivos.delete(nome); return resposta(200, {}); }
    if (conflitos-- > 0) return resposta(409, {});
    estado.arquivos.set(nome, `sha-${nome}`);
    estado.commits.unshift(corpo.message);
    estado.gravados[nome] = JSON.parse(Buffer.from(corpo.content, 'base64').toString('utf8'));
    return resposta(201, {});
  });
  return { estado, f };
}
const gravador = (f) => criarGravador({ token: 'T', repositorio: 'dono/repo', buscar: f, esperar: async () => {} });
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

test('cria o branch órfão se faltar e repete em 409', async () => {
  const { estado, f } = repositorio({ ramo: false, conflitos: 2 });
  await gravador(f).gravar({ pedido: PEDIDO, mensagem: 'não há' });
  assert.equal(estado.gravados[`${PEDIDO}.json`].mensagem, 'não há');
  assert.deepEqual(f.chamadas.find((c) => c.url.endsWith('/git/commits')).corpo.parents, []);
  assert.equal(f.chamadas.filter((c) => c.metodo === 'PUT').length, 3);
  await assert.rejects(gravador(repositorio({ conflitos: 99 }).f).gravar({ pedido: PEDIDO }), /409/);
});

test('mantém só os 20 resultados mais recentes', async () => {
  const { estado, f } = repositorio({ arquivos: Array.from({ length: 23 }, (_, i) => `${uuid(i)}.json`) });
  const g = gravador(f);
  await g.gravar({ pedido: PEDIDO });
  await g.limpar(PEDIDO);
  assert.equal(estado.arquivos.size, 20);
  assert.ok(estado.arquivos.has(`${PEDIDO}.json`));
  assert.deepEqual([0, 1, 2, 3, 4].map((n) => estado.arquivos.has(`${uuid(n)}.json`)), [false, false, false, false, true]);
});

test('execução completa grava o formato do contrato e nunca registra a chave', async () => {
  const { estado, f: github } = repositorio();
  const registros = [];
  const env = { PEDIDO, CARTA, JORNADA_API_KEY: ` ${CHAVE}\n`, GITHUB_TOKEN: 'T', GITHUB_REPOSITORY: 'dono/repo' };
  const buscar = (u, o) => (String(u).startsWith('https://api.jornadagames.com') ? (ehBusca(new URL(u)) ? busca(CARTA) : precos({ skus: [bruto('near_mint', 'PT', 'holo'), bruto('near_mint', 'ZH', 'holo')] })) : github(u, o));
  await executar({ env, buscar, registrar: (t) => registros.push(t) });
  const gravado = estado.gravados[`${PEDIDO}.json`];
  assert.deepEqual(Object.keys(gravado), ['pedido', 'carta', 'status', 'mensagem', 'jornadaId', 'atualizadoEm', 'mercado', 'skus']);
  assert.equal(gravado.status, 'ok');
  assert.equal(gravado.skus.length, 1);
  assert.match(registros.join('\n'), /Não reconhecido: idioma "ZH", 1 vez/);
  assert.ok(!(JSON.stringify(gravado) + registros).includes(CHAVE));
  await assert.rejects(executar({ env: { ...env, CARTA: '$(id)' }, buscar: () => assert.fail() }), /CARTA/);
});
