import { CARTAS, LOJA } from '../apoio/dados.js';
import { expect, test } from '../apoio/teste.js';

const LISTA = 'Pokémon: 3\n3 Charizard ex MEW 199\n4 Pikachu MEW 25\n1 Mewtwo\n\nEnergy: 1\n52 Basic {R} Energy SVE 2';
const IMG = 'https://assets.tcgdex.net';
const DECK = {
  id: '77777777-7777-4777-8777-777777777777', tipo: 'deck', nome: 'Deck Charizard', precoCentavos: 25000, quantidade: 1,
  imagem: `${IMG}/pt/sv/sv03.5/199`, observacao: 'Pronto para jogar',
  lista: [
    { quantidade: 3, nome: 'Charizard ex', codigo: 'MEW 199', imagem: `${IMG}/pt/sv/sv03.5/199` },
    { quantidade: 57, nome: 'Carta sem foto', codigo: '', imagem: '' },
  ],
  criadoEm: '2026-12-20T12:00:00.000Z', atualizadoEm: '2026-12-20T12:00:00.000Z',
};
const semRolagem = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('cadastra um deck colando a lista e digitando o preço', async ({ painel, mundo, page }) => {
  const t = (id) => painel.t(id);
  await painel.configurar();
  await painel.tocar(t('cad-modo-deck'));
  await expect(t('cad-busca')).toBeHidden();

  await painel.tocar(t('deck-salvar'));
  await expect(t('deck-erro')).toContainText('nome');
  await t('deck-nome').fill('Charizard ex');
  await t('deck-lista').fill(LISTA);
  await expect(t('deck-carta')).toHaveCount(4);
  await expect(t('deck-total')).toHaveText('60 cartas');
  await expect(t('deck-carta').nth(3)).toHaveAccessibleName('52 Energia de Fogo');
  await expect(t('deck-carta').nth(0)).toHaveAttribute('aria-pressed', 'true');
  await painel.tocar(t('deck-carta').nth(1)); // muda a capa
  await expect(t('deck-carta').nth(1)).toHaveAttribute('aria-pressed', 'true');
  expect(await semRolagem(page)).toBe(true);

  await t('deck-descricao').fill('Pronto para jogar');
  await painel.tocar(t('deck-salvar'));
  await expect(t('deck-erro')).toContainText('preço');
  await t('deck-preco').fill('250,00');
  await painel.tocar(t('deck-salvar'));
  await expect(t('aviso')).toContainText('Charizard ex está cadastrado');
  await expect(t('deck-form')).toBeHidden();

  const salvo = mundo.cartas.at(-1);
  expect(salvo).toMatchObject({ tipo: 'deck', nome: 'Charizard ex', precoCentavos: 25000, quantidade: 1, observacao: 'Pronto para jogar', imagem: `${IMG}/pt/sv/sv03.5/025` });
  expect(salvo.lista.map((l) => [l.quantidade, l.nome])).toEqual([[3, 'Charizard ex'], [4, 'Pikachu'], [1, 'Mewtwo'], [52, 'Energia de Fogo']]);
  expect(mundo.github.disparos, 'deck não consulta preço').toEqual([]);
});

test('linha que não dá para entender e carta desconhecida são avisadas', async ({ painel }) => {
  await painel.configurar();
  await painel.tocar(painel.t('cad-modo-deck'));
  await painel.t('deck-lista').fill('Arven\n1 Inventada ZZZ 9\n1 Adaman\n2 Pikachu MEW 25');
  await expect(painel.t('deck-status')).toContainText('Não entendi: Arven');
  await expect(painel.t('deck-status')).toContainText('Sem imagem: Inventada');
  await expect(painel.t('deck-carta')).toHaveCount(3);
  await expect(painel.t('deck-carta').nth(1), 'nome em inglês volta em português').toHaveAccessibleName('1 Ádamo');
  await expect(painel.t('deck-status')).not.toContainText('Adaman');
  await expect(painel.t('deck-carta').nth(1), 'capa sugerida mesmo com carta sem imagem').toHaveAttribute('aria-pressed', 'true');
});

test.describe('deck já cadastrado', () => {
  test.use({ inicial: { cartas: [...CARTAS, DECK], loja: LOJA } });

  test('o vendedor edita, copia e exclui', async ({ painel, mundo }) => {
    const t = (id) => painel.t(id);
    await painel.configurar();
    await painel.aba('estoque');
    await expect(painel.itemEstoque(DECK.nome)).toBeVisible();
    await painel.tocar(painel.itemEstoque(DECK.nome).getByTestId('est-editar'));
    await expect(t('deck-lista')).toHaveValue('3 Charizard ex MEW 199\n57 Carta sem foto');
    await t('deck-preco').fill('199,90');
    await painel.tocar(t('deck-salvar'));
    await expect(t('aviso')).toContainText('foi atualizado');
    expect(mundo.cartas.at(-1)).toMatchObject({ id: DECK.id, precoCentavos: 19990, criadoEm: DECK.criadoEm });

    await painel.tocar(painel.itemEstoque(DECK.nome).getByTestId('est-editar'));
    await painel.tocar(t('deck-excluir'));
    await painel.tocar(t('confirmar-sim'));
    await expect(painel.itemEstoque(DECK.nome)).toHaveCount(0);
    expect(mundo.cartas).toHaveLength(CARTAS.length);
  });

  test('o comprador vê a lista, amplia uma carta e pede pelo WhatsApp', async ({ vitrine, page }) => {
    const t = (id) => vitrine.t(id);
    await vitrine.abrir(6);
    await expect(t('resultado-contagem')).toHaveText('5 cartas e 1 deck');
    await vitrine.filtrar('filtro-colecao', 'decks', /decks/i);
    await expect(t('carta')).toHaveCount(1);
    await expect(vitrine.carta(DECK.nome).getByTestId('carta-numero')).toHaveText('60 cartas');

    await vitrine.abrirDetalhe(DECK.nome);
    await expect(t('deck-carta')).toHaveCount(2);
    await expect(t('detalhe-deck-descricao')).toHaveText('Pronto para jogar');
    await expect(t('detalhe-ampliar')).toBeHidden();
    await expect(t('detalhe-escala')).toBeHidden();
    expect(await semRolagem(page)).toBe(true);
    await vitrine.tocar(t('deck-carta').first());
    await expect(t('ampliada')).toBeVisible();
    await vitrine.tocar(t('ampliada-fechar'));
    await vitrine.tocar(t('detalhe-adicionar'));
    await vitrine.tocar(t('detalhe-fechar'));
    await vitrine.abrirCarrinho();
    await expect(t('carrinho-quantidade')).toHaveText('1 deck');
    const { texto } = await vitrine.finalizar();
    expect(texto).toContain('1x Deck Charizard\n   Deck com 60 cartas · R$ 250,00');

    // a carta comum volta a mostrar imagem e estado depois de um deck
    if (await t('carrinho-fechar').isVisible()) await vitrine.tocar(t('carrinho-fechar'));
    await vitrine.tocar(t('limpar-filtros'));
    await vitrine.abrirDetalhe('Pikachu');
    await expect(t('detalhe-ampliar')).toBeVisible();
    await expect(t('detalhe-deck')).toBeHidden();
  });
});
