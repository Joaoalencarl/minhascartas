import assert from 'node:assert/strict';
import test from 'node:test';
import { converterParaCentavos, euroEmReais } from '../../js/cambio.js';
import { criarArmazenamento } from '../../js/armazenamento.js';
import { criarTcgdex, minimoCardmarket, numeroImpresso } from '../../js/tcgdex.js';
import { fetchFalso, memoria, resposta } from './apoio.js';

const colecao = (id, name, official) => ({ id, name, cardCount: { official, total: official + 9 } });
const SETS = {
  pt: [colecao('base1', 'Coleção Básica', 102), colecao('sv03.5', '151', 165), colecao('A1', 'Dominação Genética', 165)],
  en: [colecao('base1', 'Base Set', 102), colecao('ecard1', 'Expedition', 165), colecao('sv03.5', '151', 165), colecao('A1', 'Genetic Apex', 165)],
};
const IMG = 'https://assets.tcgdex.net';
const r = (id, name, lingua) => ({ id, localId: id.split('-').at(-1), name, ...(lingua && { image: `${IMG}/${lingua}/x/${id}` }) });
const CARTAS = {
  pt: [r('sv03.5-199', 'Charizard ex', 'pt'), r('sv03.5-006', 'Charizard ex'), r('A1-006', 'Charizard', 'pt')],
  en: [r('sv03.5-199', 'Charizard ex', 'en'), r('sv03.5-006', 'Charizard ex', 'en'), r('ecard1-6', 'Charizard', 'en'), r('ecard1-36', 'Alakazam', 'en'), r('base1-4', 'Charizard', 'en')],
};
const detalhe = { ...CARTAS.en[4], rarity: 'Rare', set: SETS.en[0], variants: { holo: true, firstEdition: true }, pricing: { cardmarket: { unit: 'EUR', low: 60 } } };

function api(mudar = () => undefined) {
  return fetchFalso((u) => {
    const especial = mudar(u);
    if (especial) return especial;
    const [, , lingua, tipo, id] = u.pathname.split('/').map(decodeURIComponent);
    if (tipo === 'sets' && !id) return resposta(200, SETS[lingua]);
    if (tipo === 'sets') return resposta(200, { ...SETS[lingua].find((s) => s.id === id), cards: CARTAS[lingua].filter((c) => c.id.startsWith(`${id}-`)) });
    if (id) return id === 'base1-4' && lingua === 'en' ? resposta(200, detalhe) : resposta(404, {});
    return resposta(200, CARTAS[lingua].filter((c) => c.name.toLowerCase().includes(u.searchParams.get('name').toLowerCase())));
  });
}
const ids = (b) => b.cartas.map((c) => c.id).sort();

test('nome: une pt e en, prefere pt, completa a imagem e ignora o Pocket', async () => {
  const b = await criarTcgdex({ fetch: api() }).buscar('charizard');
  assert.deepEqual(ids(b), ['base1-4', 'ecard1-6', 'sv03.5-006', 'sv03.5-199']);
  const por = Object.fromEntries(b.cartas.map((c) => [c.id, c]));
  assert.equal(por['sv03.5-199'].imagem, `${IMG}/pt/x/sv03.5-199`);
  assert.equal(por['sv03.5-006'].imagem, `${IMG}/en/x/sv03.5-006`);
  assert.equal(por['sv03.5-006'].numero, '006/165');
  assert.equal(por['base1-4'].colecao, 'Coleção Básica');
});

test('nome e número: confere o número e tolera zeros', async () => {
  const t = criarTcgdex({ fetch: api() });
  assert.deepEqual(ids(await t.buscar('charizard 6')), ['ecard1-6', 'sv03.5-006']);
  assert.deepEqual(ids(await t.buscar('charizard 006')), ['ecard1-6', 'sv03.5-006']);
  assert.match((await t.buscar('charizard 77')).mensagem, /Nenhuma carta/);
});

test('número impresso: todas as coleções com aquele total', async () => {
  const t = criarTcgdex({ fetch: api() });
  assert.deepEqual(ids(await t.buscar('199/165')), ['sv03.5-199']);
  assert.deepEqual(ids(await t.buscar('6/165')), ['ecard1-6', 'sv03.5-006']);
  assert.deepEqual(ids(await t.buscar('4/102')), ['base1-4']); // pt tem a coleção, mas sem cartas
  assert.match((await t.buscar('4/999')).mensagem, /Nenhuma coleção.*999/);
  assert.match((await t.buscar('150/165')).mensagem, /Não achei a carta 150\/165/);
  const outroNome = await t.buscar('pikachu 199/165');
  assert.deepEqual(ids(outroNome), ['sv03.5-199']);
  assert.match(outroNome.mensagem, /não é de "pikachu"/);
});

test('texto curto, só número e vazio orientam sem consultar', async () => {
  const f = api();
  const t = criarTcgdex({ fetch: f });
  for (const texto of ['', 'a', '199']) assert.match((await t.buscar(texto)).mensagem, /\/165/);
  assert.equal(f.chamadas.length, 0);
});

test('uma língua fora do ar não atrapalha; as duas, sim', async () => {
  const semPt = criarTcgdex({ fetch: api((u) => u.pathname.includes('/pt/') && resposta(503, {})) });
  assert.equal((await semPt.buscar('charizard')).cartas.length, 4);
  await assert.rejects(criarTcgdex({ fetch: api(() => resposta(503, {})) }).buscar('charizard'), /fora do ar/);
  await assert.rejects(criarTcgdex({ fetch: async () => { throw new TypeError('x'); } }).buscar('charizard'), /internet/);
});

test('busca cancelada rejeita e não entra no cache', async () => {
  const t = criarTcgdex({ fetch: api() });
  await assert.rejects(t.buscar('charizard', AbortSignal.abort()), { name: 'AbortError' });
  assert.equal((await t.buscar('charizard')).cartas.length, 4);
});

test('detalhe cai para o inglês', async () => {
  const d = await criarTcgdex({ fetch: api() }).detalhar('base1-4');
  assert.deepEqual([d.nome, d.numero, d.raridade, d.acabamentos], ['Charizard', '4/102', 'Rare', ['holo', 'first_edition']]);
  assert.equal(d.minimoEur('holo'), 60);
  await assert.rejects(criarTcgdex({ fetch: api() }).detalhar('xx-1'), /não está mais/);
});

test('não pede em português o que só existe em inglês', async () => {
  const f = api();
  const t = criarTcgdex({ fetch: f });
  const { cartas } = await t.buscar('6/165');
  assert.deepEqual(cartas.find((c) => c.id === 'ecard1-6').linguas, ['en']);
  const base = (await t.buscar('charizard 4')).cartas[0];
  await t.detalhar(base.id, undefined, base.linguas);
  const caminhos = f.chamadas.map((c) => new URL(c.url).pathname);
  assert.ok(caminhos.includes('/v2/en/sets/ecard1') && caminhos.includes('/v2/en/cards/base1-4'));
  assert.ok(!caminhos.includes('/v2/pt/sets/ecard1') && !caminhos.includes('/v2/pt/cards/base1-4'));
});

test('número impresso por tipo de coleção', () => {
  assert.equal(numeroImpresso('025', colecao('sv06.5', '', 64)), '025/064');
  assert.equal(numeroImpresso('TG12', colecao('swsh9tg', '', 30)), 'TG12/TG30');
  assert.equal(numeroImpresso('056', colecao('svp', '', 225)), '056');
  assert.equal(numeroImpresso('H01', colecao('ecard2', '', 147)), 'H01');
  assert.equal(numeroImpresso('1', undefined), '1');
});

test('mínimo da Cardmarket por acabamento', () => {
  const v = (type, low, extra = {}, holo = null) => ({ type, ...extra, pricing: { cardmarket: { unit: 'EUR', low, 'low-holo': holo } } });
  const carta = {
    pricing: { cardmarket: { unit: 'EUR', low: 0.02 } },
    variants_detailed: [v('Normal', 0.02), v('Reverse', 0.02, {}, 0.3), v('Reverse', 0.5, { foil: 'Master Bola' }), v('Reverse', 0.1, { foil: 'Poké Bola' }), v('holo', 900, { stamp: ['1st-edition'] })],
  };
  const minimos = ['normal', 'reverse_holo', 'masterball', 'pokeball', 'first_edition', 'holo'].map((a) => minimoCardmarket(carta, a));
  assert.deepEqual(minimos, [0.02, 0.3, 0.5, 0.1, 900, 0.02]);
  assert.equal(minimoCardmarket({ pricing: { cardmarket: null } }, 'holo'), null);
  assert.equal(minimoCardmarket({}, 'holo'), null);
});

test('câmbio: guarda 12 h, recusa valor absurdo e aceita ficar sem', async () => {
  const armazenamento = criarArmazenamento(memoria());
  let bid = '6.0595';
  const f = fetchFalso(() => resposta(200, { EURBRL: { bid } }));
  let t = 1_000_000;
  const pedir = (a = armazenamento) => euroEmReais({ armazenamento: a, fetch: f, agora: () => t });
  assert.equal(await pedir(), 6.0595);
  assert.equal(await pedir(), 6.0595);
  assert.equal(f.chamadas.length, 1);
  t += 13 * 3600_000;
  bid = '0';
  assert.equal(await pedir(), null);
  assert.equal(converterParaCentavos(198, 6.0595), 119978);
  assert.equal(converterParaCentavos(null, 6), null);
  assert.equal(converterParaCentavos(0.001, 6), 1);
});

/** `linguas`: em quais o catálogo lista a carta; `existem`: imagens que abrem mesmo sem estar listadas. */
async function acharImagem(idioma, { carta, linguas = ['pt', 'en'], existem = [] }) {
  const pedidas = [];
  const t = criarTcgdex({
    fetch: fetchFalso((u) => {
      const [, , lingua, tipo] = u.pathname.split('/');
      if (tipo === 'sets') return resposta(200, { ...carta.set, serie: { id: carta.serie } });
      return linguas.includes(lingua) ? resposta(200, { ...carta, image: carta.imagens?.[lingua] }) : resposta(404, {});
    }),
    imagemExiste: async (url) => {
      pedidas.push(url);
      return existem.some((e) => url === `${IMG}/${e}/low.webp`);
    },
  });
  return { imagem: await (await t.detalhar(carta.id)).acharImagem(idioma), pedidas };
}
const PROMO = { id: 'mep-050', localId: '050', name: 'Tepig', serie: 'me', set: colecao('mep', 'MEP', 0) };

test('imagem: usa a do idioma da carta sem conferir nada', async () => {
  const carta = { ...PROMO, imagens: { pt: `${IMG}/pt/me/mep/050`, en: `${IMG}/en/me/mep/050` } };
  assert.deepEqual(await acharImagem('EN', { carta }), { imagem: carta.imagens.en, pedidas: [] });
  assert.deepEqual(await acharImagem('PT', { carta }), { imagem: carta.imagens.pt, pedidas: [] });
  assert.deepEqual(await acharImagem('JP', { carta }), { imagem: carta.imagens.pt, pedidas: [] });
});

test('imagem: sem a do idioma, acha a de outra língua mesmo que o catálogo não a liste', async () => {
  assert.equal((await acharImagem('PT', { carta: PROMO, existem: ['de/me/mep/050'] })).imagem, `${IMG}/de/me/mep/050`);
  assert.equal((await acharImagem('PT', { carta: PROMO, existem: ['de/me/mep/050', 'en/me/mep/050'] })).imagem, `${IMG}/en/me/mep/050`);
  const nada = await acharImagem('JP', { carta: PROMO });
  assert.equal(nada.imagem, '');
  assert.ok(nada.pedidas.every((u) => !u.includes('/ja/'))); // a numeração japonesa é outra
});

test('imagem: galerias ficam na pasta da coleção principal', async () => {
  const carta = { id: 'swsh9tg-TG17', localId: 'TG17', name: 'Mimikyu VMAX', serie: 'swsh', set: colecao('swsh9tg', 'Galeria', 30) };
  assert.equal((await acharImagem('PT', { carta, existem: ['pt/swsh/swsh9/TG17'] })).imagem, `${IMG}/pt/swsh/swsh9/TG17`);
});

test('imagem: carta que não saiu em português não recebe imagem em português', async () => {
  const carta = { ...PROMO, imagens: { en: `${IMG}/en/me/mep/050` } };
  assert.deepEqual(await acharImagem('PT', { carta, linguas: ['en'], existem: ['pt/me/mep/050'] }), { imagem: carta.imagens.en, pedidas: [] });
});
