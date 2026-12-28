import { test, expect } from '../apoio/teste.js';
import { CARTAS } from '../apoio/dados.js';

// O juiz também é julgado: se o simulador mentir, a suíte inteira mente.
const REPO = 'https://api.github.com/repos/Joaoalencarl/minhascartas';

test.beforeEach(async ({ page, mundo }, info) => {
  test.skip(info.project.name !== 'computador', 'não depende do aparelho');
  await page.route('**/minhascartas/__simulador__', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>s</title>' }));
  await page.goto('__simulador__');
  await page.evaluate(([repo, token]) => {
    window.pedir = async (caminho, metodo = 'GET', corpo, credencial = token) => {
      const r = await fetch(caminho.startsWith('http') ? caminho : repo + caminho, {
        method: metodo,
        headers: caminho.startsWith('http') ? {} : { Authorization: `Bearer ${credencial}`, Accept: 'application/vnd.github+json' },
        body: corpo && JSON.stringify(corpo),
      });
      const texto = await r.text();
      let dados = null;
      try { dados = JSON.parse(texto); } catch { /* corpo vazio */ }
      return { status: r.status, dados };
    };
  }, [REPO, mundo.token]);
});

test('contents: lê, grava com sha certo e recusa sha velho, sem sha e token errado', async ({ page, mundo }) => {
  const r = await page.evaluate(async () => {
    const lido = await window.pedir('/contents/data/cartas.json?ref=main');
    const { sha, content } = lido.dados;
    const novo = { message: 'x', branch: 'main', content: btoa('{"versao":1,"cartas":[]}') };
    return {
      texto: new TextDecoder().decode(Uint8Array.from(atob(content.replace(/\n/g, '')), (c) => c.charCodeAt(0))),
      quebrado: content.includes('\n'),
      semSha: (await window.pedir('/contents/data/cartas.json', 'PUT', novo)).status,
      certo: (await window.pedir('/contents/data/cartas.json', 'PUT', { ...novo, sha })).status,
      velho: (await window.pedir('/contents/data/cartas.json', 'PUT', { ...novo, sha })).status,
      token: (await window.pedir('/contents/data/cartas.json', 'GET', undefined, 'errado')).status,
      falta: (await window.pedir('/contents/data/nada.json')).status,
    };
  });
  expect(JSON.parse(r.texto).cartas).toEqual(CARTAS);
  expect(r).toMatchObject({ quebrado: true, semSha: 422, certo: 200, velho: 409, token: 401, falta: 404 });
  expect(mundo.cartas).toEqual([]);
  expect(mundo.github.puts.map((p) => p.status)).toEqual([422, 200, 409]);
});

test('preço só aparece depois de N consultas', async ({ page, mundo }) => {
  mundo.precos.consultasAteEntregar = 3;
  const estados = await page.evaluate(async () => {
    const pedido = crypto.randomUUID();
    const saida = [(await window.pedir('/actions/workflows/preco.yml/dispatches', 'POST', { ref: 'main', inputs: { pedido, carta: 'sv03.5-199' } })).status];
    for (let i = 0; i < 3; i += 1) saida.push((await window.pedir(`/contents/${pedido}.json?ref=precos`)).status);
    return saida;
  });
  expect(estados).toEqual([204, 404, 404, 200]);
});

test('TCGdex e câmbio respondem no formato real', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const t = 'https://api.tcgdex.net/v2';
    const ids = async (u) => (await window.pedir(t + u)).dados.map((c) => c.id);
    return {
      nome: await ids('/pt/cards?name=charizard'),
      soEn: await ids('/en/cards?name=eq:Charizard'),
      acento: await ids('/pt/cards?name=adamo'),
      zero: await ids('/pt/cards?localId=25&set.id=sv03.5'),
      porColecao: (await window.pedir(`${t}/pt/sets/sv03.5/25`)).dados.id,
      cambio: (await window.pedir('https://economia.awesomeapi.com.br/json/last/EUR-BRL')).dados.EURBRL.bid,
    };
  });
  expect(r).toEqual({ nome: ['sv03.5-199', 'sv03.5-006'], soEn: ['base1-4'], acento: [], zero: ['sv03.5-025'], porColecao: 'sv03.5-025', cambio: '6.0000' });
});

test('host desconhecido e token fora do GitHub são flagrados', async ({ page, mundo, vigia }) => {
  vigia.tolerar(/./);
  await page.evaluate(async (token) => {
    await fetch('https://desconhecido.example/x').catch(() => {});
    await fetch('https://api.tcgdex.net/v2/pt/sets', { headers: { 'X-Teste': token } }).catch(() => {});
  }, mundo.token);
  expect(mundo.escapes).toEqual(['GET https://desconhecido.example/x']);
  expect(mundo.vazamentos).toEqual(['GET https://api.tcgdex.net/v2/pt/sets']);
  mundo.escapes.length = 0;
  mundo.vazamentos.length = 0;
});
