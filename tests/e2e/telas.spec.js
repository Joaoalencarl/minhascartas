import { test, expect, centavosDe } from '../apoio/teste.js';
import { A_VENDA, CARTAS, CHARIZARD, JORNADA_PARCIAL, LOJA } from '../apoio/dados.js';

const COMPRIDA = {
  ...CHARIZARD,
  id: '88888888-8888-4888-8888-888888888888',
  nome: 'Professora Magnólia e o Supercalifragilisticexpialidoso Charizard Gigamax VMAX',
  colecao: 'Coleção de nome comprido demais para caber em uma linha só do telefone',
  observacao: 'https://exemplo.invalid/um-endereco-sem-espacos-que-nao-quebra-sozinho-e-empurra-a-tela-para-o-lado',
  precoCentavos: 12345678,
};
test.use({ inicial: { cartas: [...CARTAS, COMPRIDA], loja: LOJA } });
const TOTAL = A_VENDA.length + 1;

/** Largura comparada com a do aparelho: no celular o navegador pode alargar a janela para esconder o estouro. */
async function semRolagemLateral(page, info, tela) {
  const { width } = info.project.use.viewport;
  const medida = await page.evaluate((largura) => {
    const alem = [...document.querySelectorAll('body *')]
      .filter((e) => e.checkVisibility() && e.getBoundingClientRect().right > largura + 1)
      .slice(0, 5).map((e) => `${e.tagName.toLowerCase()}[${e.dataset.testid ?? e.className}]`);
    const dialogos = [...document.querySelectorAll('dialog[open]')]
      .filter((d) => d.scrollWidth > d.clientWidth + 1).map((d) => d.dataset.testid);
    return { pagina: document.documentElement.scrollWidth, alem, dialogos };
  }, width);
  expect.soft(medida.pagina, `${tela}: rolagem lateral; além da borda: ${medida.alem}`).toBeLessThanOrEqual(width);
  expect.soft(medida.dialogos, `${tela}: diálogo com rolagem lateral`).toEqual([]);
}

/** Alvos menores que 44×44 px. Link dentro de texto corrido fica de fora, como na WCAG 2.5.8. */
const alvosPequenos = (page) => page.evaluate(() => {
  const MIN = 43.5;
  const raiz = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document;
  const pequenos = [];
  for (const el of raiz.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=radio], [role=tab]')) {
    // Link no meio de uma frase: o pai tem texto próprio em volta dele.
    if (el.matches('a') && getComputedStyle(el).display === 'inline'
      && [...el.parentElement.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && /\p{L}{2}/u.test(n.data))) continue;
    const alvo = el.matches('input[type=radio], input[type=checkbox]') ? (el.closest('label') ?? el.labels?.[0] ?? el) : el;
    if (!alvo.checkVisibility({ visibilityProperty: true }) || alvo.closest('[inert]')) continue;
    alvo.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const r = alvo.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1 || r.right <= 0 || r.bottom <= 0) continue; // só para leitor de tela
    if (r.width >= MIN && r.height >= MIN) continue;
    // Área ampliada por pseudo-elemento também conta: testa os pontos a 21 px do centro.
    const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
    const cobre = [[-21, 0], [21, 0], [0, -21], [0, 21]].every(([dx, dy]) => alvo.contains(document.elementFromPoint(x + dx, y + dy)));
    if (!cobre) pequenos.push(`${el.dataset.testid ?? el.textContent.trim().slice(0, 30) ?? el.tagName} ${Math.round(r.width)}×${Math.round(r.height)}`);
  }
  return [...new Set(pequenos)];
});

async function conferir(page, info, tela) {
  await semRolagemLateral(page, info, tela);
  if (info.project.use.hasTouch) expect.soft(await alvosPequenos(page), `${tela}: alvos menores que 44 px`).toEqual([]);
}

test.describe('responsividade', () => {
  test('vitrine, detalhe e carrinho', async ({ vitrine, page }, info) => {
    await vitrine.abrir(TOTAL);
    await conferir(page, info, 'vitrine');

    await vitrine.abrirDetalhe(COMPRIDA.nome);
    await conferir(page, info, 'detalhe');
    await vitrine.tocar(vitrine.t('detalhe-adicionar'));
    await vitrine.esperarContador(1);
    if (await vitrine.t('detalhe').isVisible()) await vitrine.tocar(vitrine.t('detalhe-fechar'));

    await vitrine.adicionar('Pikachu', 2);
    await vitrine.abrirCarrinho();
    await expect(vitrine.t('item')).toHaveCount(2);
    await conferir(page, info, 'carrinho');
    await expect(vitrine.t('carrinho-finalizar')).toBeInViewport();
  });

  test('imagem da carta mantém a proporção 63:88', async ({ vitrine }) => {
    await vitrine.abrir(TOTAL);
    const caixa = await vitrine.carta('Charizard ex').getByTestId('carta-imagem').boundingBox();
    expect(caixa.width / caixa.height).toBeGreaterThan(63 / 88 - 0.03);
    expect(caixa.width / caixa.height).toBeLessThan(63 / 88 + 0.03);
  });

  test('acesso ao painel', async ({ painel, page }, info) => {
    await painel.abrir();
    await expect(painel.t('tela-configurar')).toBeVisible();
    await conferir(page, info, 'configurar');
    await painel.configurar();
    await painel.tocar(painel.t('sair'));
    await expect(painel.t('tela-entrar')).toBeVisible();
    await conferir(page, info, 'entrar');
  });

  test('cadastrar, estoque e loja', async ({ painel, mundo, page }, info) => {
    mundo.responderPreco('sv03.5-199', JORNADA_PARCIAL);
    await painel.controlarRelogio();
    await painel.configurar();
    await painel.buscar('charizard');
    await expect(painel.t('resultado')).toHaveCount(3);
    await conferir(page, info, 'resultados');

    await painel.tocar(painel.resultado('Charizard ex', '199'));
    await expect(painel.t('cad-form')).toBeVisible();
    await painel.receberPreco();
    await painel.esperarTabela({ D: [42000] });
    await conferir(page, info, 'formulário');
    await painel.tocar(painel.t('cad-cancelar'));

    await painel.aba('estoque');
    await expect(painel.itemEstoque(COMPRIDA.nome)).toHaveCount(1);
    await conferir(page, info, 'estoque');

    await painel.aba('loja');
    await expect(painel.t('loja-form')).toBeVisible();
    await conferir(page, info, 'loja');
  });
});

test.describe('teclado', () => {
  test('detalhe abre com Enter, prende o foco, fecha com Esc e devolve o foco', async ({ vitrine, page }) => {
    await vitrine.abrir(TOTAL);
    const abrir = vitrine.carta('Pikachu').getByTestId('carta-abrir');
    await abrir.focus();
    await page.keyboard.press('Enter');
    await expect(vitrine.t('detalhe')).toBeVisible();
    for (let i = 0; i < 10; i += 1) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => {
        const a = document.activeElement;
        return a === document.body || !!a.closest('dialog[open]');
      }), 'o foco não vai para trás do diálogo').toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(vitrine.t('detalhe')).toBeHidden();
    await expect(abrir).toBeFocused();
  });

  test('carrinho fecha com Esc e devolve o foco', async ({ vitrine, page }, info) => {
    test.skip(info.project.name === 'computador', 'no computador o carrinho não é uma janela');
    await vitrine.abrir(TOTAL);
    await vitrine.adicionar('Pikachu');
    await vitrine.t('abrir-carrinho').focus();
    await page.keyboard.press('Enter');
    await expect(vitrine.t('carrinho')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(vitrine.t('carrinho')).toBeHidden();
    await expect(vitrine.t('abrir-carrinho')).toBeFocused();
  });

  test('Esc na confirmação não exclui', async ({ painel, mundo, page }) => {
    await painel.configurar();
    await painel.aba('estoque');
    await painel.tocar(painel.itemEstoque('Pikachu').getByTestId('est-editar'));
    const excluir = painel.t('cad-excluir');
    await excluir.focus();
    await page.keyboard.press('Enter');
    await expect(painel.t('confirmar')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(painel.t('confirmar')).toBeHidden();
    await expect(excluir).toBeFocused();
    expect(mundo.github.puts).toEqual([]);
  });

  test('setas percorrem os estados e atualizam o preço', async ({ painel, mundo, page }) => {
    mundo.responderPreco('sv03.5-199', JORNADA_PARCIAL);
    await painel.controlarRelogio();
    await painel.configurar();
    await painel.escolherCarta();
    await painel.receberPreco();
    await painel.esperarTabela({ SP: [118000] });
    await painel.tocar(painel.linha('NM'));
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => painel.estadoMarcado('SP')).toBe(true);
    await expect.poll(() => centavosDe(painel.t('cad-preco'))).toBe(118000);
  });
});
