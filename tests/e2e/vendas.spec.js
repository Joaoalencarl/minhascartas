import { CARTAS, PIKACHU } from '../apoio/dados.js';
import { expect, reais, test } from '../apoio/teste.js';

const ANTIGA = { cartaId: 'excluida', nome: 'Mew ex', numero: '151/165', versao: 'PT · NM · Holo', imagem: '', precoCentavos: 5000, vendidaEm: '2026-11-03T15:00:00.000Z' };
const vendasDe = (mundo) => JSON.parse(mundo.arquivos.get('data/cartas.json')).vendas;

test('"Vendi 1" entra nas vendas com o preço do momento, e dá para desfazer', async ({ painel, mundo, page }) => {
  const t = (id) => painel.t(id);
  await painel.configurar();
  await painel.aba('vendas');
  await expect(t('ven-vazio')).toBeVisible();
  await expect(t('ven-total')).toHaveText(reais(0));

  await painel.aba('estoque');
  for (let i = 0; i < 2; i++) {
    await painel.tocar(painel.itemEstoque('Pikachu').getByTestId('est-vender'));
    await expect.poll(() => vendasDe(mundo)?.length).toBe(i + 1);
    await expect(painel.itemEstoque('Pikachu').getByTestId('est-vender')).toBeEnabled();
  }
  mundo.mudarCarta(PIKACHU.id, { precoCentavos: 9900 }); // preço novo não muda o que já foi vendido
  await painel.aba('vendas');
  await expect(t('ven-total')).toHaveText(reais(2500));
  await expect(t('ven-quantidade')).toHaveText('2 cartas');
  await expect(t('ven-dia')).toHaveCount(1);
  await expect(t('ven-dia-nome')).toHaveText('Hoje');
  await expect(t('venda')).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const caixa = await t('ven-desfazer').first().boundingBox();
  expect(Math.min(caixa.width, caixa.height)).toBeGreaterThanOrEqual(44);

  await painel.tocar(t('ven-desfazer').first());
  await painel.tocar(t('confirmar-nao'));
  await expect(t('venda')).toHaveCount(2);
  await painel.tocar(t('ven-desfazer').first());
  await painel.tocar(t('confirmar-sim'));
  await expect(t('venda')).toHaveCount(1);
  await expect(t('ven-total')).toHaveText(reais(1250));
  expect(mundo.cartas.find((c) => c.id === PIKACHU.id).quantidade).toBe(2);
});

test('Desfazer do aviso apaga a venda; Repor 1 mantém', async ({ painel, mundo }) => {
  await painel.configurar();
  await painel.aba('estoque');
  await painel.tocar(painel.itemEstoque('Mewtwo').getByTestId('est-vender'));
  await painel.tocar(painel.t('aviso').getByRole('button', { name: 'Desfazer' }));
  await expect.poll(() => vendasDe(mundo)).toEqual([]);
  expect(mundo.cartas.find((c) => c.nome === 'Mewtwo').quantidade).toBe(1);

  await expect(painel.itemEstoque('Mewtwo').getByTestId('est-vender')).toBeEnabled();
  await painel.tocar(painel.itemEstoque('Mewtwo').getByTestId('est-vender'));
  await expect.poll(() => vendasDe(mundo).length).toBe(1);
  await painel.tocar(painel.t('est-ver-vendidas'));
  await painel.tocar(painel.itemEstoque('Mewtwo').getByTestId('est-vender'));
  await expect.poll(() => mundo.cartas.find((c) => c.nome === 'Mewtwo').quantidade).toBe(1);
  expect(vendasDe(mundo)).toHaveLength(1);
});

test('venda antiga de carta já excluída continua no total', async ({ painel, mundo }) => {
  mundo.gravar('data/cartas.json', { versao: 1, cartas: CARTAS, vendas: [ANTIGA] });
  await painel.configurar();
  await painel.aba('vendas');
  await expect(painel.t('ven-dia-nome')).toHaveText('3 de novembro de 2026');
  await expect(painel.t('ven-total')).toHaveText(reais(5000));
  await painel.tocar(painel.t('ven-desfazer'));
  await expect(painel.t('confirmar')).toContainText('nada volta para o estoque');
  await painel.tocar(painel.t('confirmar-sim'));
  await expect(painel.t('ven-vazio')).toBeVisible();
  expect(mundo.cartas).toHaveLength(CARTAS.length);
});
