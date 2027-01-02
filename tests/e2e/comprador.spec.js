import { test, expect, reais, imagemDe, imagensRotas, lerConversa } from '../apoio/teste.js';
import { enderecosDaImagem } from '../../js/imagens.js';
import { A_VENDA, ADAMO, CHARIZARD, LOJA, MEWTWO, PIKACHU, SEM_IMAGEM } from '../apoio/dados.js';

const TODAS = A_VENDA.map((c) => c.nome).sort();

test.describe('vitrine', () => {
  test('mostra só o que está à venda, com os dados de cada carta', async ({ vitrine }) => {
    await vitrine.abrir(A_VENDA.length);

    await expect(vitrine.t('loja-nome').first()).toHaveText(LOJA.nome);
    expect((await vitrine.nomes()).sort()).toEqual(TODAS);
    await expect(vitrine.t('resultado-contagem')).toHaveText(/(^|\D)5(\D|$)/);

    const carta = vitrine.carta('Charizard ex');
    await expect(carta.getByTestId('carta-numero')).toContainText('199/165');
    await expect(carta.getByTestId('carta-estado')).toHaveText(/\bNM\b|near mint/i);
    await expect(carta.getByTestId('carta-idioma')).toHaveText(/\bPT\b|portugu/i);
    await expect(carta.getByTestId('carta-preco')).toHaveText('R$ 1.450,00');
    await carta.scrollIntoViewIfNeeded();
    expect(await imagemDe(carta.getByTestId('carta-imagem'))).toBe('https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpci/MEW/MEW_199_R_PT_SM.png');
  });

  test('busca ignora acentos e maiúsculas e limpar restaura tudo', async ({ vitrine }) => {
    await vitrine.abrir(5);
    for (const termo of ['adamo', 'ÁDAMO']) {
      await vitrine.t('busca').fill(termo);
      await expect(vitrine.t('carta')).toHaveCount(1);
      expect(await vitrine.nomes()).toEqual(['Ádamo']);
      await expect(vitrine.t('resultado-contagem')).toHaveText(/(^|\D)1(\D|$)/);
    }
    await vitrine.t('busca').fill('');
    await expect(vitrine.t('carta')).toHaveCount(5);
  });

  test('busca sem resultado mostra aviso próprio e "limpar" traz as cartas de volta', async ({ vitrine }) => {
    await vitrine.abrir(5);
    await vitrine.t('busca').fill('zzzz');
    await expect(vitrine.t('vazio-busca')).toBeVisible();
    await expect(vitrine.t('vazio-loja')).toBeHidden();
    await expect(vitrine.t('carta')).toHaveCount(0);

    await vitrine.tocar(vitrine.t('limpar-filtros'));
    await expect(vitrine.t('carta')).toHaveCount(5);
    await expect(vitrine.t('vazio-busca')).toBeHidden();
    await expect(vitrine.t('busca')).toHaveValue('');
  });

  test('filtros de coleção, idioma e estado se combinam', async ({ vitrine }) => {
    await vitrine.abrir(5);
    await vitrine.filtrar('filtro-colecao', 'sv03.5', /^151\b/);
    await expect(vitrine.t('carta')).toHaveCount(2);
    expect((await vitrine.nomes()).sort()).toEqual(['Charizard ex', 'Pikachu']);

    await vitrine.filtrar('filtro-idioma', 'EN', /\bEN\b|ingl/i);
    await expect(vitrine.t('carta')).toHaveCount(1);
    expect(await vitrine.nomes()).toEqual(['Pikachu']);

    await vitrine.filtrar('filtro-estado', 'NM', /\bNM\b|near mint/i);
    await expect(vitrine.t('carta')).toHaveCount(0);
    await expect(vitrine.t('vazio-busca')).toBeVisible();
  });

  test('ordena por menor e por maior preço', async ({ vitrine }) => {
    await vitrine.abrir(5);
    const crescente = [...A_VENDA].sort((a, b) => a.precoCentavos - b.precoCentavos).map((c) => c.nome);

    await vitrine.filtrar('ordenar', 'menor-preco', /menor|(?<!de)crescente|barat/i);
    await expect.poll(() => vitrine.nomes()).toEqual(crescente);
    await vitrine.filtrar('ordenar', 'maior-preco', /maior|decrescente|\bcar[ao]s?\b/i);
    await expect.poll(() => vitrine.nomes()).toEqual([...crescente].reverse());
  });

  test('detalhe mostra tudo sobre a carta e adiciona ao carrinho', async ({ vitrine }) => {
    await vitrine.abrir(5);
    await vitrine.abrirDetalhe('Ádamo');
    const t = (id) => vitrine.t(id);
    await expect(t('detalhe-nome')).toHaveText('Ádamo');
    await expect(t('detalhe-numero')).toContainText('199/189');
    await expect(t('detalhe-colecao')).toContainText('Estrelas Radiantes');
    await expect(t('detalhe-raridade')).toContainText('Ultra Rara');
    await expect(t('detalhe-estado')).toHaveText('Estado: jogada');
    await expect(t('detalhe-idioma')).toHaveText(/\bPT\b|portugu/i);
    await expect(t('detalhe-acabamento')).toHaveText(/holo/i);
    await expect(t('detalhe-preco')).toHaveText(reais(ADAMO.precoCentavos));
    await expect(t('detalhe-disponivel')).toHaveText(/(^|\D)2(\D|$)/);
    await expect(t('detalhe-observacao')).toContainText('Canto direito com desgaste leve');
    expect(await imagemDe(t('detalhe-imagem'))).toBe(enderecosDaImagem(ADAMO.imagem, 'high')[0]);

    await vitrine.tocar(t('detalhe-adicionar'));
    await expect(t('detalhe-quantidade')).toHaveText('1');
    await vitrine.tocar(t('detalhe-mais'));
    await expect(t('detalhe-quantidade')).toHaveText('2');
    await expect(t('detalhe-mais'), 'só há 2').toBeDisabled();
    await vitrine.tocar(t('detalhe-menos'));
    await vitrine.tocar(t('detalhe-menos'));
    await expect(t('detalhe-adicionar')).toBeFocused();
    await vitrine.tocar(t('detalhe-adicionar'));
    await vitrine.esperarContador(1);
    await vitrine.tocar(t('detalhe-fechar'));
    await expect(t('detalhe')).toBeHidden();
  });

  test('imagem ausente ou quebrada vira o verso ilustrado, sem ícone de erro', async ({ vitrine, mundo, page }) => {
    mundo.imagensQuebradas.push('/base1/10/', '/BASE1/');
    await vitrine.abrir(5);
    for (const { nome } of [MEWTWO, SEM_IMAGEM]) {
      await vitrine.carta(nome).scrollIntoViewIfNeeded();
      await expect(vitrine.carta(nome).getByTestId('carta-nome')).toBeVisible();
    }
    await expect.poll(() => mundo.imagensPedidas).toContain(`${MEWTWO.imagem}/low.webp`);
    await expect.poll(() => imagensRotas(page)).toEqual([]);

    await vitrine.abrirDetalhe(MEWTWO.nome);
    await expect.poll(() => imagensRotas(page)).toEqual([]);
  });
});

test('se uma fonte de imagens cair, a foto vem da seguinte', async ({ vitrine, mundo, page, vigia }) => {
  vigia.tolerar(/./);
  const [limitless, oficial, catalogo] = enderecosDaImagem(CHARIZARD.imagem);
  mundo.imagensQuebradas.push('/tpci/');
  await vitrine.abrir(A_VENDA.length);
  const foto = vitrine.carta(CHARIZARD.nome).getByTestId('carta-imagem');
  await foto.scrollIntoViewIfNeeded();
  await expect(foto).toHaveAttribute('src', oficial);
  expect(mundo.imagensPedidas).toContain(limitless);

  mundo.imagensQuebradas.push('/content-assets/');
  await page.reload();
  await foto.scrollIntoViewIfNeeded();
  await expect(foto).toHaveAttribute('src', catalogo);
  await expect.poll(() => imagensRotas(page)).toEqual([]);
});

test.describe('imagem de outra língua', () => {
  const EMPRESTADA = { ...CHARIZARD, imagem: CHARIZARD.imagem.replace('/pt/', '/de/') };
  test.use({ inicial: { cartas: [EMPRESTADA, PIKACHU], loja: LOJA } });

  test('avisa na vitrine, no detalhe e na ampliada, e só nessa carta', async ({ vitrine, page }) => {
    const t = (id) => vitrine.t(id);
    await vitrine.abrir(2);
    const figura = (no) => no.locator('.figura');
    await expect(figura(vitrine.carta(EMPRESTADA.nome))).toHaveAttribute('data-aviso', 'Imagem em alemão');
    await expect(figura(vitrine.carta(PIKACHU.nome))).not.toHaveAttribute('data-aviso');

    await vitrine.abrirDetalhe(EMPRESTADA.nome);
    await expect(t('detalhe-imagem-aviso')).toHaveText('A imagem é da versão em alemão. A carta à venda é em português.');
    await t('detalhe-ampliar').click();
    await expect(figura(t('ampliada'))).toHaveAttribute('data-aviso', 'Imagem em alemão');
    await page.keyboard.press('Escape');
    await t('detalhe-fechar').click();

    await vitrine.abrirDetalhe(PIKACHU.nome);
    await expect(t('detalhe-imagem-aviso')).toBeHidden();
  });

  test('se a imagem não abrir, o aviso some junto', async ({ vitrine, mundo }) => {
    mundo.imagensQuebradas.push('/de/');
    await vitrine.abrir(2);
    await vitrine.abrirDetalhe(EMPRESTADA.nome);
    await expect(vitrine.t('detalhe').locator('.figura')).toHaveAttribute('data-sem-imagem', EMPRESTADA.nome);
    await expect(vitrine.t('detalhe-imagem-aviso')).toBeHidden();
  });
});

test.describe('muitas cartas', () => {
  const MUITAS = Array.from({ length: 95 }, (_, i) => ({
    ...PIKACHU, id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, nome: `Carta ${i + 1}`, precoCentavos: (i + 1) * 100, idioma: i < 45 ? 'EN' : 'PT',
  }));
  test.use({ inicial: { cartas: MUITAS, loja: LOJA } });

  test('mostra 40 por página, do maior para o menor preço', async ({ vitrine }) => {
    const t = (id) => vitrine.t(id);
    await vitrine.abrir(40);
    expect((await vitrine.nomes())[0]).toBe('Carta 95');
    await expect(t('resultado-contagem')).toHaveText('95 cartas');
    await expect(t('pagina-atual')).toHaveText('Página 1 de 3');
    await expect(t('pagina-anterior')).toBeDisabled();

    await vitrine.tocar(t('pagina-proxima'));
    expect((await vitrine.nomes())[0]).toBe('Carta 55');
    await expect(t('carta').first()).toBeInViewport();
    await vitrine.tocar(t('pagina-proxima'));
    await expect(t('carta')).toHaveCount(15);
    await expect(t('pagina-proxima')).toBeDisabled();
  });

  test('filtrar volta à primeira página e o carrinho vale entre páginas', async ({ vitrine }) => {
    const t = (id) => vitrine.t(id);
    await vitrine.abrir(40);
    await vitrine.adicionar('Carta 95');
    await vitrine.tocar(t('pagina-proxima'));
    await vitrine.adicionar('Carta 55', 2);
    await vitrine.esperarContador(3);

    await vitrine.filtrar('filtro-idioma', 'EN', /ingl/i);
    await expect(t('pagina-atual')).toHaveText('Página 1 de 2');
    await expect(t('resultado-contagem')).toHaveText('45 de 95 cartas');
    await expect(t('filtros-ativos')).toHaveText('Inglês');
    await vitrine.t('busca').fill('carta 45');
    await expect(t('carta')).toHaveCount(1);
    await expect(t('paginas')).toBeHidden();
    await vitrine.tocar(t('limpar-filtros'));
    await expect(vitrine.carta('Carta 95').getByTestId('carta-no-carrinho')).toHaveText('1');
  });
});

test('botão da carta: +, depois − +, e no limite − com a quantidade', async ({ vitrine }) => {
  await vitrine.abrir(5);
  const peca = (nome, id) => vitrine.carta(nome).getByTestId(id);
  const estado = async (nome) => Promise.all(['carta-menos', 'carta-no-carrinho', 'carta-adicionar'].map((id) => peca(nome, id).isVisible()));
  const [N, S] = [false, true];

  expect(await estado('Pikachu')).toEqual([N, N, S]);
  await vitrine.adicionar('Pikachu');
  expect(await estado('Pikachu')).toEqual([S, N, S]);
  await vitrine.tocar(peca('Pikachu', 'carta-adicionar'));
  expect(await estado('Pikachu')).toEqual([S, S, S]);
  await vitrine.tocar(peca('Pikachu', 'carta-adicionar'));
  expect(await estado('Pikachu')).toEqual([S, S, N]); // só há 3
  await expect(peca('Pikachu', 'carta-no-carrinho')).toHaveText('3');
  await expect(peca('Pikachu', 'carta-menos')).toBeFocused();

  await vitrine.adicionar('Mewtwo'); // só há 1
  expect(await estado('Mewtwo')).toEqual([S, S, N]);
  await vitrine.tocar(peca('Mewtwo', 'carta-menos'));
  expect(await estado('Mewtwo')).toEqual([N, N, S]);
  await vitrine.esperarContador(3);
});

test.describe('loja vazia', () => {
  test.use({ inicial: { cartas: [], loja: LOJA } });

  test('avisa que ainda não há cartas', async ({ vitrine }) => {
    await vitrine.abrir();
    await expect(vitrine.t('vazio-loja')).toBeVisible();
    await expect(vitrine.t('vazio-busca')).toBeHidden();
    await expect(vitrine.t('erro-carga')).toBeHidden();
    await expect(vitrine.t('carta')).toHaveCount(0);
  });
});

for (const [caso, falha] of [['servidor fora do ar', { status: 500 }], ['arquivo corrompido', { corpo: '{"versao": 1, "cartas": [' }]]) {
  test(`erro de carga (${caso}) oferece nova tentativa que funciona`, async ({ vitrine, mundo, vigia }) => {
    vigia.tolerar(/./); // registrar a falha no console é aceitável aqui
    mundo.dados.falha = falha;
    await vitrine.abrir();
    await expect(vitrine.t('erro-carga')).toBeVisible();
    await expect(vitrine.t('vazio-loja')).toBeHidden();

    mundo.dados.falha = null;
    await vitrine.tocar(vitrine.t('tentar-novamente'));
    await expect(vitrine.t('carta')).toHaveCount(5);
    await expect(vitrine.t('erro-carga')).toBeHidden();
  });
}

test.describe('carrinho', () => {
  test('soma, muda quantidade, remove e esvazia', async ({ vitrine }) => {
    await vitrine.abrir(5);
    await vitrine.adicionar('Charizard ex');
    await vitrine.adicionar('Pikachu', 2);
    await vitrine.esperarContador(3);

    await vitrine.abrirCarrinho();
    await expect(vitrine.t('item')).toHaveCount(2);
    await expect(vitrine.item('Charizard ex').getByTestId('item-detalhes')).toHaveText(/NM/);
    await expect(vitrine.t('carrinho-total')).toContainText(reais(147500));

    await vitrine.tocar(vitrine.item('Pikachu').getByTestId('item-menos'));
    await vitrine.esperarQuantidade('Pikachu', 1);
    await expect(vitrine.t('carrinho-total')).toContainText(reais(146250));

    await vitrine.tocar(vitrine.item('Charizard ex').getByTestId('item-remover'));
    await expect(vitrine.t('item')).toHaveCount(1);
    await expect(vitrine.t('carrinho-total')).toContainText(reais(1250));
    await expect(vitrine.t('carrinho-desfazer')).toBeFocused();
    await vitrine.tocar(vitrine.t('carrinho-desfazer'));
    await expect(vitrine.t('item')).toHaveCount(2);
    await expect(vitrine.t('carrinho-total')).toContainText(reais(146250));
    await expect(vitrine.t('carrinho-desfeito')).toBeHidden();

    // Diminuir a última unidade também remove, com volta.
    await vitrine.tocar(vitrine.item('Pikachu').getByTestId('item-menos'));
    await expect(vitrine.item('Pikachu')).toHaveCount(0);
    await vitrine.tocar(vitrine.t('carrinho-desfazer'));
    await vitrine.esperarQuantidade('Pikachu', 1);

    await vitrine.tocar(vitrine.t('carrinho-limpar'));
    await expect(vitrine.t('item')).toHaveCount(0);
    await expect(vitrine.t('carrinho-vazio')).toBeVisible();
    await vitrine.tocar(vitrine.t('carrinho-desfazer'));
    await expect(vitrine.t('item')).toHaveCount(2);
    await vitrine.tocar(vitrine.t('carrinho-limpar'));
    if (await vitrine.t('carrinho-fechar').isVisible()) {
      await vitrine.tocar(vitrine.t('carrinho-fechar'));
      await expect(vitrine.t('carrinho')).toBeHidden();
      await expect(vitrine.t('barra-carrinho')).toBeHidden();
    }
    await vitrine.esperarContador(0);
  });

  test('nunca passa da quantidade disponível', async ({ vitrine }) => {
    await vitrine.abrir(5);
    // Com o limite atingido o botão pode ficar desativado ou só avisar: os dois servem.
    const insistir = async (loc, vezes) => {
      for (let i = 0; i < vezes; i += 1) if (await loc.isEnabled()) await vitrine.tocar(loc);
    };
    await vitrine.adicionar('Charizard ex');
    await vitrine.abrirDetalhe('Charizard ex');
    await insistir(vitrine.t('detalhe-mais'), 2);
    await vitrine.tocar(vitrine.t('detalhe-fechar'));
    await vitrine.esperarContador(1);

    await vitrine.adicionar('Pikachu');
    await vitrine.abrirCarrinho();
    await insistir(vitrine.item('Pikachu').getByTestId('item-mais'), 5);
    await vitrine.esperarQuantidade('Pikachu', PIKACHU.quantidade);
    await insistir(vitrine.item('Charizard ex').getByTestId('item-mais'), 2);
    await vitrine.esperarQuantidade('Charizard ex', 1);
    await expect(vitrine.t('carrinho-total')).toContainText(reais(145000 + 3 * 1250));
  });

  test('continua igual depois de recarregar a página', async ({ vitrine, page }) => {
    await vitrine.abrir(5);
    await vitrine.adicionar('Pikachu', 2);
    await vitrine.adicionar('Mewtwo');
    await vitrine.esperarContador(3);
    await page.reload();
    await vitrine.esperarContador(3);
    await vitrine.abrirCarrinho();
    await vitrine.esperarQuantidade('Pikachu', 2);
    await vitrine.esperarQuantidade('Mewtwo', 1);
    await expect(vitrine.t('carrinho-aviso')).toBeHidden();
  });

  test('avisa e corrige carta vendida, preço alterado e estoque reduzido', async ({ vitrine, mundo, page }) => {
    await vitrine.abrir(5);
    await vitrine.adicionar('Charizard ex');
    await vitrine.adicionar('Pikachu', 3);
    await vitrine.adicionar('Mewtwo');
    await vitrine.esperarContador(5);

    mundo.mudarCarta(CHARIZARD.id, { quantidade: 0 });
    mundo.mudarCarta(PIKACHU.id, { quantidade: 2 });
    mundo.mudarCarta(MEWTWO.id, { precoCentavos: 30000 });
    await page.reload();
    await expect(vitrine.t('carta')).toHaveCount(4);
    await vitrine.abrirCarrinho();

    await expect(vitrine.t('carrinho-aviso')).toBeVisible();
    await expect(vitrine.t('carrinho-aviso')).toHaveText(/\S/);
    await expect(vitrine.item('Charizard ex')).toHaveCount(0);
    await vitrine.esperarQuantidade('Pikachu', 2);
    await expect(vitrine.item('Mewtwo').getByTestId('item-preco')).toContainText(reais(30000));
    await expect(vitrine.t('carrinho-total')).toContainText(reais(32500));
  });

  test('carta excluída do estoque sai do carrinho', async ({ vitrine, mundo, page }) => {
    await vitrine.abrir(5);
    await vitrine.adicionar('Mewtwo');
    await vitrine.esperarContador(1);
    mundo.mudarCartas((cs) => cs.filter((c) => c.id !== MEWTWO.id));
    await page.reload();
    await expect(vitrine.t('carta')).toHaveCount(4);
    await vitrine.abrirCarrinho();
    await expect(vitrine.t('item')).toHaveCount(0);
    await expect(vitrine.t('carrinho-aviso')).toBeVisible();
  });
});

test.describe('WhatsApp', () => {
  test('uma carta: mensagem idêntica à do contrato, linha a linha', async ({ vitrine, page }) => {
    await vitrine.abrir(5);
    await vitrine.adicionar('Charizard ex');
    await vitrine.abrirCarrinho();
    const { numero, linhas } = await vitrine.finalizar();

    expect(numero).toBe('5511987654321');
    expect(linhas).toEqual([
      'Olá! Vi sua loja Loja de Teste e tenho interesse nestas cartas:',
      '',
      '1x Charizard ex (199/165) · 151',
      '   PT · NM · Holo · R$ 1.450,00',
      '',
      'Total: R$ 1.450,00 (1 carta)',
      'Podemos negociar?',
    ]);

    // O carrinho sobrevive à abertura da conversa.
    if (!page.url().startsWith('http://127.0.0.1')) await page.goBack();
    await vitrine.esperarContador(1);
  });

  test('várias cartas: quantidades, detalhes e total corretos', async ({ vitrine }) => {
    await vitrine.abrir(5);
    await vitrine.adicionar('Pikachu', 3);
    await vitrine.adicionar('Ádamo');
    await vitrine.abrirCarrinho();
    const { linhas } = await vitrine.finalizar();
    const cheias = linhas.filter((l) => l.trim());

    const pikachu = cheias.indexOf('3x Pikachu (025/165) · 151');
    const adamo = cheias.indexOf('1x Ádamo (199/189) · Estrelas Radiantes');
    expect(pikachu, linhas.join('\n')).toBeGreaterThan(0);
    expect(adamo, linhas.join('\n')).toBeGreaterThan(0);
    expect(cheias[pikachu + 1]).toBe('   EN · SP · Normal · R$ 12,50 cada');
    expect(cheias[adamo + 1]).toBe('   PT · MP · Holo · R$ 29,90');
    expect(cheias.at(-2)).toBe('Total: R$ 67,40 (4 cartas)');
    expect(cheias.at(-1)).toBe('Podemos negociar?');
    expect(cheias).toHaveLength(7);
  });

  test('carrinho vazio não abre conversa', async ({ vitrine, mundo }) => {
    await vitrine.abrir(5);
    await expect(vitrine.t('barra-carrinho')).toBeHidden();
    await expect(vitrine.t('carrinho-finalizar')).toBeHidden();
    await expect(vitrine.t('carrinho-finalizar')).toBeDisabled();
    expect(mundo.conversas).toEqual([]);
  });

  test('proposta e recado vão na mensagem e sobrevivem à recarga', async ({ vitrine, page }) => {
    await vitrine.abrir(5);
    await vitrine.adicionar('Charizard ex');
    await vitrine.abrirCarrinho();
    await vitrine.t('carrinho-proposta').fill('1300');
    await vitrine.t('carrinho-recado').fill('Retiro em mãos & pago no Pix');
    await page.reload();
    await vitrine.esperarContador(1);
    await vitrine.abrirCarrinho();
    await vitrine.tocar(vitrine.t('carrinho-ver-mensagem'));
    await expect(vitrine.t('carrinho-mensagem')).toContainText('Minha proposta: R$ 1.300,00');
    const { linhas } = await vitrine.finalizar();
    expect(linhas.slice(-4)).toEqual(['Total: R$ 1.450,00 (1 carta)', 'Minha proposta: R$ 1.300,00', 'Recado: Retiro em mãos & pago no Pix', 'Podemos negociar?']);
  });

  test('proposta que não é um valor não é enviada', async ({ vitrine, mundo }) => {
    await vitrine.abrir(5);
    await vitrine.adicionar('Charizard ex');
    await vitrine.abrirCarrinho();
    await vitrine.t('carrinho-proposta').fill('uns mil');
    await vitrine.tocar(vitrine.t('carrinho-finalizar'));
    await expect(vitrine.t('carrinho-proposta-erro')).toBeVisible();
    await expect(vitrine.t('carrinho-proposta')).toBeFocused();
    expect(mundo.conversas).toEqual([]);
    await vitrine.t('carrinho-proposta').fill('');
    await expect(vitrine.t('carrinho-proposta-erro')).toBeHidden();
    await vitrine.finalizar();
  });

  test('perguntar sobre a carta leva o link dela', async ({ vitrine }) => {
    await vitrine.abrir(5);
    await vitrine.abrirDetalhe('Pikachu');
    const { numero, linhas } = lerConversa(await vitrine.t('detalhe-perguntar').getAttribute('href'));
    expect(numero).toBe('5511987654321');
    expect(linhas[2]).toBe('1x Pikachu (025/165) · 151');
    expect(linhas.at(-1)).toMatch(new RegExp(`#carta=${PIKACHU.id}$`));
  });
});

test.describe('WhatsApp não configurado', () => {
  test.use({ inicial: { cartas: [CHARIZARD], loja: { ...LOJA, whatsapp: '' } } });

  test('botão desativado e motivo explicado', async ({ vitrine, mundo }) => {
    await vitrine.abrir(1);
    await vitrine.adicionar('Charizard ex');
    await vitrine.abrirCarrinho();
    await expect(vitrine.t('carrinho-finalizar')).toBeDisabled();
    await expect(vitrine.t('carrinho-motivo')).toBeVisible();
    await expect(vitrine.t('carrinho-motivo')).toHaveText(/whatsapp/i);
    await vitrine.t('carrinho-finalizar').click({ force: true });
    expect(mundo.conversas).toEqual([]);
    if (await vitrine.t('carrinho-fechar').isVisible()) await vitrine.tocar(vitrine.t('carrinho-fechar'));
    await vitrine.abrirDetalhe('Charizard ex');
    await expect(vitrine.t('detalhe-perguntar')).toBeHidden();
  });
});

test.describe('link da carta', () => {
  test('abre direto na carta e sai do endereço ao fechar', async ({ vitrine, page }) => {
    await page.goto(`index.html#carta=${PIKACHU.id}`);
    await expect(vitrine.t('detalhe-nome')).toHaveText('Pikachu');
    await vitrine.tocar(vitrine.t('detalhe-fechar'));
    await expect.poll(() => new URL(page.url()).hash).toBe('');
  });

  test('carta que já saiu da loja: avisa e mostra as outras', async ({ vitrine, page }) => {
    await page.goto('index.html#carta=nao-existe');
    await expect(vitrine.t('aviso')).toContainText('não está mais à venda');
    await expect(vitrine.t('carta')).toHaveCount(5);
    await expect(vitrine.t('detalhe')).toBeHidden();
  });

  test('compartilhar: menu do aparelho no toque, link copiado no computador', async ({ vitrine, page }, info) => {
    await page.addInitScript(() => {
      window.__enviados = [];
      Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => { window.__enviados.push(d.url); } });
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__enviados.push(t); } } });
    });
    await vitrine.abrir(5);
    await vitrine.abrirDetalhe('Pikachu');
    await vitrine.tocar(vitrine.t('detalhe-compartilhar'));
    await expect.poll(() => page.evaluate(() => window.__enviados)).toEqual([page.url()]);
    await expect(vitrine.t('detalhe-compartilhar-texto')).toHaveText(info.project.use.hasTouch ? 'Compartilhar' : 'Link copiado');
  });

  test('amplia a imagem e volta ao detalhe', async ({ vitrine, page }) => {
    await vitrine.abrir(5);
    await vitrine.abrirDetalhe('Pikachu');
    await vitrine.tocar(vitrine.t('detalhe-ampliar'));
    await expect(vitrine.t('ampliada')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(vitrine.t('ampliada')).toBeHidden();
    await expect(vitrine.t('detalhe-ampliar')).toBeFocused();
  });
});

test('carrinho novo não herda a proposta do anterior; desfazer a mantém', async ({ vitrine }) => {
  await vitrine.abrir(5);
  await vitrine.adicionar('Pikachu');
  await vitrine.abrirCarrinho();
  await vitrine.t('carrinho-proposta').fill('10');
  await vitrine.tocar(vitrine.t('carrinho-limpar'));
  await vitrine.tocar(vitrine.t('carrinho-desfazer'));
  await expect(vitrine.t('carrinho-proposta')).toHaveValue('10');
  await vitrine.tocar(vitrine.t('carrinho-limpar'));
  if (await vitrine.t('carrinho-fechar').isVisible()) await vitrine.tocar(vitrine.t('carrinho-fechar'));
  await vitrine.adicionar('Mewtwo');
  await vitrine.abrirCarrinho();
  await expect(vitrine.t('carrinho-proposta')).toHaveValue('');
});

test('alargar a tela com o carrinho aberto mantém o Desfazer', async ({ vitrine, page }, info) => {
  test.skip(info.project.name !== 'tablet', 'é o caso de girar o tablet');
  await vitrine.abrir(5);
  await vitrine.adicionar('Pikachu');
  await vitrine.abrirCarrinho();
  await vitrine.tocar(vitrine.t('carrinho-limpar'));
  await page.setViewportSize({ width: 1180, height: 820 });
  await expect.poll(() => vitrine.t('carrinho').evaluate((d) => d.open && !d.matches(':modal'))).toBe(true);
  await vitrine.tocar(vitrine.t('carrinho-desfazer'));
  await expect(vitrine.t('item')).toHaveCount(1);
});

test('link da carta abre depois de tentar de novo', async ({ vitrine, page, mundo, vigia }) => {
  vigia.tolerar(/./);
  mundo.dados.falha = { status: 500 };
  await page.goto(`index.html#carta=${PIKACHU.id}`);
  await expect(vitrine.t('erro-carga')).toBeVisible();
  mundo.dados.falha = null;
  await vitrine.tocar(vitrine.t('tentar-novamente'));
  await expect(vitrine.t('detalhe-nome')).toHaveText('Pikachu');
});
