import { test, expect, preencherDinheiro, centavosDe, escolher } from '../apoio/teste.js';
import { JORNADA_COMPLETA, LOJA_PRODUCAO } from '../apoio/dados.js';

// Começa como a produção começa: sem cartas e sem WhatsApp.
test.use({ inicial: { cartas: [], loja: LOJA_PRODUCAO } });

test('cadastrar no painel → vitrine → carrinho → WhatsApp', async ({ painel, vitrine, mundo }) => {
  test.setTimeout(90_000);
  mundo.responderPreco('sv03.5-199', JORNADA_COMPLETA);

  await test.step('a loja nasce vazia', async () => {
    await vitrine.abrir();
    await expect(vitrine.t('vazio-loja')).toBeVisible();
  });

  await test.step('vendedor configura o acesso e o WhatsApp', async () => {
    await painel.controlarRelogio();
    await painel.configurar();
    await painel.aba('loja');
    await expect(painel.t('loja-campo-nome')).toHaveValue('Minhas Cartas');
    await painel.t('loja-campo-whatsapp').fill('(11) 98765-4321');
    await painel.tocar(painel.t('loja-salvar'));
    await expect.poll(() => mundo.loja.whatsapp).toBe('5511987654321');
  });

  await test.step('vendedor cadastra pelo número impresso, com a referência da Jornada', async () => {
    await painel.escolherCarta('199/165');
    await escolher(painel.t('cad-idioma'), 'PT', /\bPT\b|portugu/i);
    await escolher(painel.t('cad-acabamento'), 'holo', /^holo/i);
    await painel.receberPreco();
    await painel.esperarTabela({ NM: [140000, /jornada/i], D: [40000, /jornada/i] });
    await painel.tocar(painel.linha('NM'));
    await expect.poll(() => centavosDe(painel.t('cad-preco'))).toBe(140000);
    await preencherDinheiro(painel.t('cad-preco'), 145000);
    await painel.salvarCarta();
    await painel.aba('estoque');
    await expect(painel.itemEstoque('Charizard ex')).toHaveCount(1);
  });

  await test.step('comprador encontra, adiciona e finaliza', async () => {
    await vitrine.abrir(1);
    await expect(vitrine.carta('Charizard ex').getByTestId('carta-preco')).toHaveText('R$ 1.450,00');
    await vitrine.adicionar('Charizard ex');
    await vitrine.esperarContador(1);
    await vitrine.abrirCarrinho();
    const { numero, texto } = await vitrine.finalizar();
    expect(numero).toBe('5511987654321');
    expect(texto).toBe(`Olá! Vi sua loja Minhas Cartas e tenho interesse nestas cartas:

1x Charizard ex (199/165) · 151
   PT · NM · Holo · R$ 1.450,00

Total: R$ 1.450,00 (1 carta)
Podemos negociar?`);
  });
});
