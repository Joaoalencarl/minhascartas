import assert from 'node:assert/strict';
import test from 'node:test';
import { base64ParaTexto, textoParaBase64 } from '../../js/base64.js';
import { editarLoja } from '../../js/dados-loja.js';
import { validarLoja, validarVendas } from '../../js/dominio.js';
import { desfazerVenda, editarCarta, excluirCarta, incluirCarta, resumir, somarUnidades, venderUnidade } from '../../js/estoque.js';
import { criarGithub } from '../../js/github.js';
import { ErroMescla } from '../../js/mescla.js';
import { validarToken } from '../../js/token.js';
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
  const novo = await criar(f).atualizarJson('data/cartas.json', (j) => incluirCarta(j, ADAMO), 'm');
  assert.equal(puts, 2);
  assert.deepEqual(novo.cartas.map((c) => [c.id, c.precoCentavos]), [['a1', 1], ['b2', 1250], ['c3', 2990]]);
  assert.deepEqual(remoto.json, novo);
});

test('conflito sem fim desiste em 5; arquivo novo vai sem sha', async () => {
  const f = fetchFalso((u, o) => (o.method === 'PUT' ? resposta(409, {}) : arquivo({ cartas: [] }, 's')));
  await assert.rejects(criar(f).atualizarJson('a.json', (j) => ({ ...j }), 'm'), { codigo: 'conflito' });
  assert.equal(f.chamadas.filter((c) => c.metodo === 'PUT').length, 5);
  const g = fetchFalso((u, o) => (o.method === 'PUT' ? resposta(201, {}) : resposta(404, {})));
  await criar(g).atualizarJson('a.json', (j) => incluirCarta(j, CARTA), 'm');
  assert.ok(!('sha' in g.chamadas.at(-1).corpo));
});

test('erros claros: 401, 403, limite, 404 e rede', async () => {
  const erro = (status, corpo = {}, h) => criar(fetchFalso(() => resposta(status, corpo, h))).verificar();
  await assert.rejects(erro(401), { codigo: 'token_invalido', message: /token/ });
  await assert.rejects(erro(403), { codigo: 'sem_permissao', message: /gravar na loja.*minhascartas.*Contents em Read and write/ });
  await assert.rejects(criar(fetchFalso(() => resposta(403, {}))).dispararPreco('p', 'c-1'), { codigo: 'sem_permissao', message: /consultar preços.*Actions em Read and write/ });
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

const editar = (json, mudancas, base = CARTA) => editarCarta(json, base, { ...base, ...mudancas, atualizadoEm: 'NOVO' });

test('mudanças no estoque preservam o que não conhecem', () => {
  const estranha = { id: 'futuro', campoNovo: true };
  const json = { versao: 1, extra: 'x', cartas: [estranha, { ...CARTA, campoNovo: 1 }] };
  assert.deepEqual(editar(json, { precoCentavos: 5 }), { versao: 1, extra: 'x', cartas: [estranha, { ...CARTA, campoNovo: 1, precoCentavos: 5, atualizadoEm: 'NOVO' }] });
  const vendida = somarUnidades(json, CARTA, -1, 'AGORA');
  assert.deepEqual(vendida.cartas[1], { ...CARTA, campoNovo: 1, quantidade: 0, atualizadoEm: 'AGORA' });
  assert.equal(somarUnidades(vendida, CARTA, -1, 'AGORA'), vendida, 'repetir a mesma operação não muda nada');
  assert.throws(() => somarUnidades(vendida, CARTA, -1, 'DEPOIS'), /já está vendida/);
  assert.equal(somarUnidades(vendida, CARTA, 1, 'DEPOIS').cartas[1].quantidade, 1);
  assert.throws(() => somarUnidades({ versao: 1, cartas: [{ ...CARTA, quantidade: 999 }] }, CARTA, 1, 'AGORA'), /999/);
  assert.throws(() => somarUnidades(json, PIKACHU, -1, 'AGORA'), /Pikachu não está mais/);
  assert.deepEqual(excluirCarta(json, 'a1').cartas, [estranha]);
  assert.deepEqual(excluirCarta(json, 'nada'), json);
  assert.throws(() => incluirCarta({ cartas: 'x' }, CARTA), /Nada foi alterado/);
  assert.deepEqual(resumir([CARTA, PIKACHU, { ...ADAMO, quantidade: 0 }]), { anuncios: 2, unidades: 4, vendidas: 1, centavos: 148750 });
});

test('venda: registra o preço gravado, resiste a repetição e se desfaz uma vez só', () => {
  const json = { versao: 1, cartas: [{ ...CARTA, precoCentavos: 99900 }] };
  const vendido = venderUnidade(json, CARTA, '2026-12-30T10:00:00.000Z');
  assert.equal(vendido.cartas[0].quantidade, 0);
  assert.deepEqual(vendido.vendas, [{ cartaId: 'a1', nome: 'Charizard ex', numero: '199/165', versao: 'PT · NM · Holo', imagem: CARTA.imagem, precoCentavos: 99900, vendidaEm: '2026-12-30T10:00:00.000Z' }]);
  assert.deepEqual(validarVendas(vendido), vendido.vendas);
  assert.equal(venderUnidade(vendido, CARTA, '2026-12-30T10:00:00.000Z'), vendido);
  assert.throws(() => venderUnidade(vendido, CARTA, 'DEPOIS'), /já está vendida/);
  const [venda] = vendido.vendas;
  const desfeito = desfazerVenda(vendido, venda, 'DEPOIS');
  assert.deepEqual([desfeito.cartas[0].quantidade, desfeito.vendas], [1, []]);
  assert.equal(desfazerVenda(desfeito, venda, 'OUTRA'), desfeito);
  // excluir ou editar a carta não apaga a venda
  const semCarta = excluirCarta(vendido, 'a1');
  assert.equal(semCarta.vendas.length, 1);
  assert.deepEqual(desfazerVenda(semCarta, venda, 'DEPOIS'), { versao: 1, cartas: [], vendas: [] });
  assert.deepEqual(validarVendas({ vendas: [null, { nome: 'x' }, { ...venda, precoCentavos: -1 }, { ...venda, vendidaEm: 'ontem' }] }), []);
  assert.deepEqual(validarVendas(null), []);
});

test('editar: carta vendida no celular continua vendida quando o notebook muda só o preço', () => {
  const remoto = { versao: 1, cartas: [{ ...CARTA, quantidade: 0, observacao: 'do celular', atualizadoEm: 'CELULAR' }] };
  assert.deepEqual(editar(remoto, { precoCentavos: 130000 }).cartas, [{ ...CARTA, quantidade: 0, observacao: 'do celular', precoCentavos: 130000, atualizadoEm: 'NOVO' }]);
});

test('editar: carta excluída em outro aparelho não é recriada', () => {
  assert.throws(() => editar({ versao: 1, cartas: [PIKACHU] }, { precoCentavos: 5 }), (e) => e instanceof ErroMescla && /Charizard ex não está mais no estoque/.test(e.message));
  assert.throws(() => editar(null, { precoCentavos: 5 }), ErroMescla);
});

test('editar: mesmo campo mudado dos dois lados é recusado; valor igual passa', () => {
  const remoto = { versao: 1, cartas: [{ ...CARTA, precoCentavos: 100, quantidade: 0 }] };
  assert.throws(() => editar(remoto, { precoCentavos: 200, quantidade: 2 }), /também mudou o preço e a quantidade.*reabra a carta/);
  assert.equal(editar(remoto, { precoCentavos: 100, estado: 'SP' }).cartas[0].estado, 'SP');
  assert.equal(editar(remoto, { precoCentavos: 100 }), remoto);
  assert.equal(editar(remoto, {}), remoto);
});

test('incluir repetido depois de resposta perdida não duplica nem ressuscita venda', () => {
  const remoto = { versao: 1, cartas: [{ ...CARTA, quantidade: 0 }] };
  assert.equal(incluirCarta(remoto, CARTA), remoto);
  assert.deepEqual(incluirCarta(remoto, { ...CARTA, precoCentavos: 7 }, CARTA).cartas.map((c) => [c.precoCentavos, c.quantidade]), [[7, 0]]);
});

test('sem mudança não grava', async () => {
  const f = fetchFalso(() => arquivo({ cartas: [CARTA] }, 's'));
  await criar(f).atualizarJson('a.json', (j) => editar(j, {}), 'm');
  assert.deepEqual(f.chamadas.map((c) => c.metodo), ['GET']);
});

test('a mescla é refeita sobre a versão nova depois de um conflito de sha', async () => {
  let remoto = { cartas: [CARTA] };
  let puts = 0;
  const f = fetchFalso((u, o) => {
    if (o.method !== 'PUT') return arquivo(remoto, `s${puts}`);
    if (++puts > 1) return resposta(200, {});
    remoto = { cartas: [{ ...CARTA, quantidade: 0 }] };
    return resposta(409, {});
  });
  const novo = await criar(f).atualizarJson('a.json', (j) => editar(j, { precoCentavos: 9 }), 'm');
  assert.deepEqual([novo.cartas[0].precoCentavos, novo.cartas[0].quantidade], [9, 0]);
});

test('loja: aba antiga não apaga o WhatsApp nem percentuais mudados em outro aparelho', () => {
  const base = validarLoja({ nome: 'Loja' });
  const remoto = { nome: 'Loja', whatsapp: '5511912345678', descricao: '', futuro: 1, percentuais: { ...base.percentuais, D: 25 } };
  const novo = editarLoja(remoto, base, { ...base, nome: 'Loja Nova', percentuais: { ...base.percentuais, SP: 80 } });
  assert.deepEqual(novo, { ...remoto, nome: 'Loja Nova', percentuais: { NM: 100, SP: 80, MP: 70, HP: 50, D: 25 } });
  assert.throws(() => editarLoja(remoto, base, { ...base, whatsapp: '5521987654321', percentuais: { ...base.percentuais, D: 20 } }), /também mudou o WhatsApp e o percentual de D/);
  assert.equal(editarLoja(remoto, base, base), remoto);
  assert.equal(editarLoja(remoto, validarLoja(remoto), { ...validarLoja(remoto), whatsapp: '' }).whatsapp, '');
  assert.equal(editarLoja(null, base, { ...base, nome: 'Primeira' }).nome, 'Primeira');
});

test('token: só fine-grained; o clássico recebe explicação', () => {
  const bom = `github_pat_${'a1B_'.repeat(20)}`;
  assert.equal(validarToken(bom), bom);
  for (const t of [`ghp_${'a'.repeat(36)}`, `gho_${'a'.repeat(36)}`, 'a1'.repeat(20)]) assert.throws(() => validarToken(t), /todos os seus repositórios.*Fine-grained/);
  for (const t of ['', 'github_pat_curto', `${bom} x`, `${bom}\n`, 'qualquer coisa']) assert.throws(() => validarToken(t), /começa com github_pat_/);
});
