import assert from 'node:assert/strict';
import test from 'node:test';
import { base64ParaTexto, textoParaBase64 } from '../../js/base64.js';
import { excluirCarta, marcarVendida, resumir, salvarCarta } from '../../js/estoque.js';
import { criarGithub } from '../../js/github.js';
import { ADAMO, CARTA, fetchFalso, PIKACHU, resposta } from './apoio.js';

const criar = (fetch) => criarGithub({ token: 'T', fetch, esperar: async () => {} });
const arquivo = (json, sha) => resposta(200, { encoding: 'base64', sha, content: textoParaBase64(JSON.stringify(json)).replace(/(.{60})/g, '$1\n') });

test('base64 preserva acentos, emoji e arquivos grandes', () => {
  const texto = 'Ilustração ✨ é "ótima" '.repeat(5000);
  assert.equal(base64ParaTexto(textoParaBase64(texto)), texto);
  assert.equal(Buffer.from(textoParaBase64('ção'), 'base64').toString('utf8'), 'ção');
});

test('lê sem cache, no ramo certo e com o token só no cabeçalho', async () => {
  const f = fetchFalso(() => arquivo({ nome: 'Coleção' }, 's1'));
  assert.deepEqual(await criar(f).lerJson('data/loja.json'), { json: { nome: 'Coleção' }, sha: 's1' });
  const [c] = f.chamadas;
  assert.equal(c.url, 'https://api.github.com/repos/Joaoalencarl/minhascartas/contents/data/loja.json?ref=main');
  assert.equal(c.opcoes.cache, 'no-store');
  assert.equal(c.opcoes.headers.Authorization, 'Bearer T');
});

test('a espera do preço também lê sem cache, no ramo de preços', async () => {
  const f = fetchFalso((u, o, n) => (n === 1 ? resposta(404, {}) : arquivo({ status: 'ok' }, 's')));
  const github = criar(f);
  assert.equal(await github.lerPreco('p1'), null);
  assert.deepEqual(await github.lerPreco('p1'), { status: 'ok' });
  for (const c of f.chamadas) {
    assert.match(c.url, /contents\/p1\.json\?ref=precos$/);
    assert.equal(c.opcoes.cache, 'no-store');
  }
});

test('arquivo ausente vira null, danificado é erro e acima de 1 MB vem pelo blob', async () => {
  assert.deepEqual(await criar(fetchFalso(() => resposta(404, {}))).lerJson('x.json'), { json: null, sha: null });
  await assert.rejects(criar(fetchFalso(() => resposta(200, { encoding: 'base64', sha: 's', content: textoParaBase64('{"a":') }))).lerJson('x.json'), { codigo: 'arquivo_invalido' });
  const f = fetchFalso((u) => (u.pathname.includes('/git/blobs/s9') ? resposta(200, { encoding: 'base64', content: textoParaBase64('[1]') }) : resposta(200, { encoding: 'none', content: '', sha: 's9' })));
  assert.deepEqual((await criar(f).lerJson('x.json')).json, [1]);
});

test('conflito de sha: relê e reaplica por id sobre a versão nova', async () => {
  let remoto = { json: { versao: 1, cartas: [CARTA] }, sha: 's1' };
  let puts = 0;
  const f = fetchFalso((u, o) => {
    if (o.method !== 'PUT') return arquivo(remoto.json, remoto.sha);
    const corpo = JSON.parse(o.body);
    if (++puts === 1) remoto = { json: { versao: 1, cartas: [{ ...CARTA, precoCentavos: 1 }, PIKACHU] }, sha: 's2' };
    if (corpo.sha !== remoto.sha) return resposta(409, { message: 'does not match' });
    remoto = { json: JSON.parse(base64ParaTexto(corpo.content)), sha: 's3' };
    return resposta(200, {});
  });
  const novo = await criar(f).atualizarJson('data/cartas.json', (j) => salvarCarta(j, ADAMO), 'm');
  assert.equal(puts, 2);
  assert.deepEqual(novo.cartas.map((c) => [c.id, c.precoCentavos]), [['a1', 1], ['b2', 1250], ['c3', 2990]]);
  assert.deepEqual(remoto.json, novo);
});

test('conflito sem fim desiste em 5; arquivo novo vai sem sha', async () => {
  const f = fetchFalso((u, o) => (o.method === 'PUT' ? resposta(409, {}) : arquivo({ cartas: [] }, 's')));
  await assert.rejects(criar(f).atualizarJson('a.json', (j) => j, 'm'), { codigo: 'conflito' });
  assert.equal(f.chamadas.filter((c) => c.metodo === 'PUT').length, 5);
  const g = fetchFalso((u, o) => (o.method === 'PUT' ? resposta(201, {}) : resposta(404, {})));
  await criar(g).atualizarJson('a.json', (j) => salvarCarta(j, CARTA), 'm');
  assert.ok(!('sha' in g.chamadas.at(-1).corpo));
});

test('erros claros: 401, 403, limite, 404 e rede', async () => {
  const erro = (status, corpo = {}, h) => criar(fetchFalso(() => resposta(status, corpo, h))).verificar();
  await assert.rejects(erro(401), { codigo: 'token_invalido', message: /token/ });
  await assert.rejects(erro(403), { codigo: 'sem_permissao', message: /Contents/ });
  await assert.rejects(erro(403, {}, { 'x-ratelimit-remaining': '0' }), { codigo: 'limite' });
  await assert.rejects(erro(403, { message: 'You have exceeded a secondary rate limit' }), { codigo: 'limite' });
  await assert.rejects(erro(404), { codigo: 'nao_encontrado' });
  await assert.rejects(erro(500), { codigo: 'outro' });
  await assert.rejects(criar(async () => { throw new TypeError('Failed to fetch'); }).verificar(), { codigo: 'rede', message: /conexão/ });
});

test('verificar recusa token só de leitura quando a API informa', async () => {
  const com = (permissions) => criar(fetchFalso(() => resposta(200, { permissions }))).verificar();
  await assert.rejects(com({ pull: true, push: false }), { codigo: 'sem_permissao' });
  await com({ push: true });
  await com(undefined);
});

test('dispara o workflow na main com as entradas', async () => {
  const f = fetchFalso(() => resposta(204));
  await criar(f).dispararPreco('p1', 'sv03.5-199');
  assert.match(f.chamadas[0].url, /actions\/workflows\/preco\.yml\/dispatches$/);
  assert.deepEqual(f.chamadas[0].corpo, { ref: 'main', inputs: { pedido: 'p1', carta: 'sv03.5-199' } });
});

test('mudanças no estoque preservam o que não conhecem', () => {
  const estranha = { id: 'futuro', campoNovo: true };
  const json = { versao: 1, extra: 'x', cartas: [estranha, CARTA] };
  const editada = salvarCarta(json, { ...CARTA, precoCentavos: 5, criadoEm: 'outro' });
  assert.deepEqual(editada, { versao: 1, extra: 'x', cartas: [estranha, { ...CARTA, precoCentavos: 5 }] });
  assert.equal(marcarVendida(json, 'a1', 'AGORA').cartas[1].quantidade, 0);
  assert.deepEqual(excluirCarta(json, 'a1').cartas, [estranha]);
  assert.deepEqual(excluirCarta(json, 'nada'), json);
  assert.throws(() => salvarCarta({ cartas: 'x' }, CARTA), /Nada foi alterado/);
  assert.deepEqual(resumir([CARTA, PIKACHU, { ...ADAMO, quantidade: 0 }]), { anuncios: 2, unidades: 4, vendidas: 1, centavos: 148750 });
});
