import { test, expect, SENHA } from '../apoio/teste.js';
import { ADAMO, CHARIZARD, LOJA, PIKACHU } from '../apoio/dados.js';
import { ORIGEM } from '../apoio/servicos.js';

test.describe('cofre do token', () => {
  test('token e senha nunca ficam em claro no aparelho nem no endereço', async ({ painel, mundo, page }) => {
    await painel.configurar();
    await painel.aba('estoque');
    await expect(painel.t('est-item').first()).toBeVisible();

    const guardado = await painel.armazenamento();
    const formas = (t) => [t, encodeURIComponent(t), Buffer.from(t).toString('base64').replace(/=+$/, ''), Buffer.from(t).toString('hex'), [...t].reverse().join('')];
    for (const forma of [...formas(mundo.token), ...formas(SENHA)]) expect(guardado).not.toContain(forma);
    expect(guardado.length, 'algo cifrado foi guardado').toBeGreaterThan(100);
    expect(page.url()).not.toContain(mundo.token);
    expect(await page.content()).not.toContain(mundo.token);
  });

  test('PBKDF2-SHA-256 com 600 mil iterações ou mais e AES-GCM com sal e IV novos', async ({ painel, page }) => {
    await page.addInitScript(() => {
      window.__cripto = [];
      const hex = (b) => [...new Uint8Array(b.buffer ?? b)].map((x) => x.toString(16).padStart(2, '0')).join('');
      for (const nome of ['deriveKey', 'deriveBits', 'encrypt']) {
        const original = SubtleCrypto.prototype[nome];
        SubtleCrypto.prototype[nome] = function espiao(alg, ...resto) {
          window.__cripto.push({
            nome, alg: alg.name, iteracoes: alg.iterations, hash: alg.hash?.name ?? alg.hash,
            sal: alg.salt && hex(alg.salt), iv: alg.iv && hex(alg.iv),
          });
          return original.call(this, alg, ...resto);
        };
      }
    });
    const cofres = [];
    for (let i = 0; i < 2; i += 1) {
      await painel.configurar();
      const chamadas = await page.evaluate(() => window.__cripto);
      const derivar = chamadas.find((c) => c.alg === 'PBKDF2');
      const cifrar = chamadas.find((c) => c.nome === 'encrypt');
      expect(derivar.iteracoes).toBeGreaterThanOrEqual(600_000);
      expect(derivar.hash).toBe('SHA-256');
      expect(derivar.sal.length / 2).toBeGreaterThanOrEqual(16);
      expect(cifrar.alg).toBe('AES-GCM');
      expect(cifrar.iv.length / 2).toBeGreaterThanOrEqual(12);
      cofres.push({ sal: derivar.sal, iv: cifrar.iv });
      await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    }
    expect(cofres[0].sal).not.toBe(cofres[1].sal);
    expect(cofres[0].iv).not.toBe(cofres[1].iv);
  });
});

test.describe('texto hostil', () => {
  const NOME = '<img src=x onerror="window.__xss=1">Pika';
  const OBS = '</p><script>window.__xss=2</script><b id="injetado">oi</b>';
  const NOME_LOJA = 'Loja <svg onload="window.__xss=3">';
  test.use({
    inicial: {
      cartas: [{ ...PIKACHU, nome: NOME, observacao: OBS, colecao: '"><i id="injetado">151', raridade: '<u id="injetado">' }],
      loja: { ...LOJA, nome: NOME_LOJA, descricao: OBS },
    },
  });

  const inerte = async (page) => {
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await expect(page.locator('#injetado')).toHaveCount(0);
    await expect(page.locator('img[src="x"], svg[onload], [onerror]')).toHaveCount(0);
  };

  test('na vitrine, no detalhe e no carrinho vira texto', async ({ vitrine, page }) => {
    await vitrine.abrir(1);
    await expect(vitrine.t('carta-nome')).toHaveText(NOME);
    await expect(vitrine.t('loja-nome').first()).toHaveText(NOME_LOJA);
    await vitrine.tocar(vitrine.t('carta-abrir'));
    await expect(vitrine.t('detalhe-nome')).toHaveText(NOME);
    await expect(vitrine.t('detalhe-observacao')).toContainText(OBS);
    await inerte(page);

    await vitrine.tocar(vitrine.t('detalhe-adicionar'));
    await vitrine.esperarContador(1);
    if (await vitrine.t('detalhe').isVisible()) await vitrine.tocar(vitrine.t('detalhe-fechar'));
    await vitrine.abrirCarrinho();
    await expect(vitrine.t('item-nome')).toContainText(NOME);
    await inerte(page);
  });

  test('no estoque e na confirmação de exclusão também', async ({ painel, page }) => {
    await painel.configurar();
    await painel.aba('estoque');
    await expect(painel.t('est-nome')).toHaveText(NOME);
    await inerte(page);
    await painel.pedirExclusao(NOME);
    await inerte(page);
  });

  test('nome vindo do catálogo externo também', async ({ painel, mundo, page }) => {
    for (const lingua of ['pt', 'en']) mundo.catalogo.cartas[lingua].find((c) => c.id === 'base1-10').name = `${NOME} mewtwo`;
    await painel.configurar();
    await painel.buscar('mewtwo');
    await expect(painel.t('resultado-nome')).toHaveText(`${NOME} mewtwo`);
    await inerte(page);
    await painel.tocar(painel.t('resultado'));
    await expect(painel.t('cad-form')).toBeVisible();
    await inerte(page);
  });
});

test.describe('imagem de fora da TCGdex', () => {
  test.use({
    inicial: {
      loja: LOJA,
      cartas: [
        { ...CHARIZARD, imagem: 'https://rastreador.example/carta' },
        { ...PIKACHU, imagem: 'https://assets.tcgdex.net.rastreador.example/pt/a' },
        { ...ADAMO, imagem: 'javascript:window.__xss=1//' },
        { ...CHARIZARD, id: '77777777-7777-4777-8777-777777777777', nome: 'Sem TLS', imagem: 'http://assets.tcgdex.net/pt/sv/sv03.5/199' },
      ],
    },
  });

  test('é recusada antes de virar pedido', async ({ vitrine, mundo, page }) => {
    await vitrine.abrir(4);
    await vitrine.abrirDetalhe('Charizard ex');
    const fontes = await page.evaluate(() => [...document.images].map((i) => i.getAttribute('src')).filter(Boolean));
    expect(fontes.filter((f) => /example|javascript:|^http:/i.test(f))).toEqual([]);
    expect(mundo.requisicoes.filter((r) => /example|http:\/\/assets/.test(r))).toEqual([]);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });
});

for (const pagina of ['index.html', 'admin.html']) {
  test(`${pagina}: CSP presente, restritiva e sem código embutido`, async ({ page, vigia }) => {
    await page.goto(pagina);
    const politica = await page.locator('meta[http-equiv="Content-Security-Policy" i]').getAttribute('content');
    const regras = Object.fromEntries(politica.split(';').map((r) => r.trim().split(/\s+/)).filter((r) => r[0]).map(([n, ...v]) => [n.toLowerCase(), v]));
    expect(politica).not.toMatch(/unsafe-inline|unsafe-eval/);
    const scripts = regras['script-src'] ?? regras['default-src'];
    expect(scripts).toBeTruthy();
    expect(scripts).not.toContain('*');
    expect(scripts.filter((v) => /^https?:$|^data:$|^blob:$/.test(v))).toEqual([]);
    const imagens = regras['img-src'] ?? regras['default-src'];
    expect(imagens.filter((v) => /^https?:/.test(v)).map((v) => v.replace(/\/$/, ''))).toEqual([
      'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com', 'https://assets.pokemon.com', 'https://assets.tcgdex.net',
    ]);

    expect(await page.locator('script:not([src])').count()).toBe(0);
    expect(await page.evaluate(() => [...document.querySelectorAll('*')].flatMap((e) => e.getAttributeNames().filter((n) => /^on/i.test(n))))).toEqual([]);
    const externos = await page.locator('script[src], link[rel="stylesheet"]').evaluateAll((es) => es.map((e) => new URL(e.src || e.href).origin));
    expect([...new Set(externos)]).toEqual([ORIGEM]);
    expect(vigia.erros).toEqual([]);
  });
}
