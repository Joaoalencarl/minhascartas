import { test, expect, reais, numero, centavosDe, preencherDinheiro } from '../apoio/teste.js';
import { CARTAS, CHARIZARD, JORNADA_PARCIAL, LOJA, LOJA_PRODUCAO, MEWTWO, PIKACHU } from '../apoio/dados.js';

const outras = (cartas, id) => cartas.filter((c) => c.id !== id);

test.beforeEach(async ({ painel }) => {
  await painel.controlarRelogio();
  await painel.configurar();
});

test.describe('estoque', () => {
  test.beforeEach(({ painel }) => painel.aba('estoque'));

  test('lista e busca as cartas', async ({ painel }) => {
    const item = painel.itemEstoque('Pikachu');
    await expect(item).toHaveCount(1);
    await expect(item.getByTestId('est-preco')).toContainText(reais(PIKACHU.precoCentavos));
    expect(await numero(item.getByTestId('est-quantidade'))).toBe(3);
    await expect(painel.t('est-resumo')).toHaveText(/\d/);

    await painel.t('est-busca').fill('adamo');
    await expect(painel.t('est-item')).toHaveCount(1);
    await expect(painel.t('est-nome')).toHaveText('Ádamo');
  });

  test('editar muda só aquela carta e o preço salvo não é trocado pela Jornada', async ({ painel, mundo, page }) => {
    mundo.responderPreco(CHARIZARD.carta, JORNADA_PARCIAL);
    await painel.tocar(painel.itemEstoque('Charizard ex').getByTestId('est-editar'));
    await expect(painel.t('cad-form')).toBeVisible();
    await expect.poll(() => centavosDe(painel.t('cad-preco'))).toBe(145000);
    expect(await painel.estadoMarcado('NM')).toBe(true);
    for (let i = 0; i < 4; i += 1) {
      await page.clock.fastForward(3_000);
      await page.waitForTimeout(100);
    }
    expect(await centavosDe(painel.t('cad-preco'))).toBe(145000);

    await preencherDinheiro(painel.t('cad-preco'), 130050);
    await painel.t('cad-observacao').fill('Com capa');
    await painel.salvarCarta();

    const editada = mundo.cartas.find((c) => c.id === CHARIZARD.id);
    expect(editada).toEqual({ ...CHARIZARD, precoCentavos: 130050, observacao: 'Com capa', atualizadoEm: editada.atualizadoEm });
    expect(editada.atualizadoEm).not.toBe(CHARIZARD.atualizadoEm);
    expect(outras(mundo.cartas, CHARIZARD.id)).toEqual(outras(CARTAS, CHARIZARD.id));
  });

  test('vender a última unidade tira da vitrine; Repor 1 traz de volta', async ({ painel, mundo, vitrine }) => {
    await painel.tocar(painel.itemEstoque('Mewtwo').getByTestId('est-vender'));
    await expect.poll(() => mundo.cartas.find((c) => c.id === MEWTWO.id).quantidade).toBe(0);
    await expect(painel.t('confirmar')).toBeHidden();
    expect(outras(mundo.cartas, MEWTWO.id)).toEqual(outras(CARTAS, MEWTWO.id));

    await expect(painel.itemEstoque('Mewtwo')).toHaveCount(0);
    await painel.tocar(painel.t('est-ver-vendidas'));
    await painel.tocar(painel.itemEstoque('Mewtwo').getByTestId('est-vender'));
    await expect.poll(() => mundo.cartas.find((c) => c.id === MEWTWO.id).quantidade).toBe(1);
    await painel.tocar(painel.t('aviso-acao'));
    await expect.poll(() => mundo.cartas.find((c) => c.id === MEWTWO.id).quantidade).toBe(0);

    await vitrine.abrir(4);
    expect(await vitrine.nomes()).not.toContain('Mewtwo');
  });

  test('excluir só depois de confirmar', async ({ painel, mundo, vigia }) => {
    await painel.pedirExclusao('Mewtwo');
    await painel.tocar(painel.t('confirmar-nao'));
    await expect(painel.t('confirmar')).toBeHidden();
    expect(mundo.github.puts).toEqual([]);

    await painel.pedirExclusao('Mewtwo');
    await painel.tocar(painel.t('confirmar-sim'));
    await expect.poll(() => mundo.cartas.length).toBe(CARTAS.length - 1);
    expect(mundo.cartas).toEqual(outras(CARTAS, MEWTWO.id));
    await expect(painel.itemEstoque('Mewtwo')).toHaveCount(0);
    expect(vigia.dialogosNativos, 'a confirmação é a do contrato, não a do navegador').toEqual([]);
  });

  test('excluir em conflito não ressuscita nem apaga carta alheia', async ({ painel, mundo }) => {
    mundo.github.antesDoProximoPut = () => mundo.mudarCarta(PIKACHU.id, { quantidade: 1 });
    await painel.pedirExclusao('Mewtwo');
    await painel.tocar(painel.t('confirmar-sim'));
    await expect.poll(() => mundo.cartas.length).toBe(CARTAS.length - 1);
    expect(mundo.cartas.some((c) => c.id === MEWTWO.id)).toBe(false);
    expect(mundo.cartas.find((c) => c.id === PIKACHU.id).quantidade).toBe(1);
  });
});

test.describe('estoque em tabela', () => {
  test.beforeEach(async ({ painel }, info) => {
    test.skip(info.project.name !== 'computador', 'os campos na linha só existem no computador');
    await painel.aba('estoque');
  });

  test('preço e quantidade mudam na linha; Esc e valor inválido não gravam', async ({ painel, mundo, page }) => {
    const preco = painel.itemEstoque('Pikachu').getByTestId('est-campo-preco');
    await preco.fill('99');
    await page.keyboard.press('Escape');
    await expect(preco).toHaveValue('12,50');
    await preco.fill('caro');
    await page.keyboard.press('Enter');
    await expect(painel.t('aviso')).toContainText('Nada foi mudado');
    await expect(preco).toHaveValue('12,50');
    expect(mundo.github.puts).toEqual([]);

    await preco.fill('15');
    await page.keyboard.press('Enter');
    await expect.poll(() => mundo.cartas.find((c) => c.id === PIKACHU.id).precoCentavos).toBe(1500);
    await expect(preco).toHaveValue('15,00');
    const quantidade = painel.itemEstoque('Pikachu').getByTestId('est-campo-quantidade');
    await quantidade.fill('0');
    await page.keyboard.press('Tab');
    await expect.poll(() => mundo.cartas.find((c) => c.id === PIKACHU.id).quantidade).toBe(0);
    await expect(painel.itemEstoque('Pikachu')).toHaveCount(0);
    expect(outras(mundo.cartas, PIKACHU.id)).toEqual(outras(CARTAS, PIKACHU.id));
  });
});

test('"Outra igual" cadastra uma carta nova com os mesmos dados', async ({ painel, mundo }) => {
  await painel.tocar(painel.t('ultima').filter({ hasText: 'Mewtwo' }).getByTestId('ultima-outra'));
  await expect(painel.t('cad-form')).toBeVisible();
  await expect(painel.t('cad-excluir')).toBeHidden();
  expect(await centavosDe(painel.t('cad-preco'))).toBe(MEWTWO.precoCentavos);
  await painel.tocar(painel.t('cad-mais'));
  await painel.salvarCarta();
  expect(mundo.cartas).toHaveLength(CARTAS.length + 1);
  const nova = mundo.cartas.find((c) => !CARTAS.some((x) => x.id === c.id));
  expect(nova).toEqual({ ...MEWTWO, id: nova.id, quantidade: 2, observacao: '', criadoEm: nova.criadoEm, atualizadoEm: nova.atualizadoEm });
  expect(nova.criadoEm).not.toBe(MEWTWO.criadoEm);
});

test.describe('sem WhatsApp', () => {
  test.use({ inicial: { cartas: CARTAS, loja: LOJA_PRODUCAO } });
  test('o lembrete grava o número sem apagar o que está digitado na aba Loja', async ({ painel, mundo }) => {
    await painel.aba('loja');
    await painel.t('loja-campo-descricao').fill('Rascunho');
    await painel.aba('cadastrar');
    await painel.t('falta-numero').fill('123');
    await painel.tocar(painel.t('falta-salvar'));
    await expect(painel.t('falta-erro')).toBeVisible();
    expect(mundo.github.puts).toEqual([]);
    await painel.t('falta-numero').fill('(11) 98765-4321');
    await painel.tocar(painel.t('falta-salvar'));
    await expect(painel.t('falta-whatsapp')).toBeHidden();
    expect(mundo.loja).toEqual({ ...LOJA_PRODUCAO, whatsapp: '5511987654321' });
    await painel.aba('loja');
    await expect(painel.t('loja-campo-descricao')).toHaveValue('Rascunho');
    await expect(painel.t('loja-campo-whatsapp')).toHaveValue('(11) 98765-4321');
  });
});

test.describe('estoque vazio', () => {
  test.use({ inicial: { cartas: [], loja: LOJA } });
  test('mostra o aviso', async ({ painel }) => {
    await painel.aba('estoque');
    await expect(painel.t('est-vazio')).toBeVisible();
    await expect(painel.t('est-item')).toHaveCount(0);
  });
});

test.describe('loja', () => {
  test.beforeEach(async ({ painel }) => {
    await painel.aba('loja');
    await expect(painel.t('loja-campo-nome')).toHaveValue(LOJA.nome);
  });

  const salvar = async (painel, mundo) => {
    await painel.tocar(painel.t('loja-salvar'));
    await expect.poll(() => mundo.putsDe('data/loja.json').map((p) => p.status)).toEqual([200]);
  };

  test('grava nome, WhatsApp formatado, descrição e percentuais', async ({ painel, mundo }) => {
    await painel.t('loja-campo-nome').fill('Cartas & Cia');
    await painel.t('loja-campo-whatsapp').fill('(21) 99876-5432');
    await painel.t('loja-campo-descricao').fill('Coleção à venda');
    await painel.t('loja-pct-SP').fill('80');
    await painel.t('loja-pct-D').fill('25');
    await salvar(painel, mundo);
    expect(mundo.loja).toEqual({
      nome: 'Cartas & Cia', whatsapp: '5521998765432', descricao: 'Coleção à venda',
      percentuais: { NM: 100, SP: 80, MP: 70, HP: 50, D: 25 },
    });
    expect(mundo.cartas).toEqual(CARTAS);
  });

  test('número que já tem +55 não ganha outro 55', async ({ painel, mundo }) => {
    await painel.t('loja-campo-whatsapp').fill('+55 (21) 99876-5432');
    await salvar(painel, mundo);
    expect(mundo.loja.whatsapp).toBe('5521998765432');
  });

  test('número incompleto é recusado', async ({ painel, mundo }) => {
    await painel.t('loja-campo-whatsapp').fill('1234');
    await painel.tocar(painel.t('loja-salvar'));
    await expect(painel.t('loja-erro')).toBeVisible();
    await expect(painel.t('loja-erro')).toHaveText(/\S/);
    expect(mundo.github.puts).toEqual([]);
  });

  test('percentuais novos valem na próxima tabela', async ({ painel, mundo }) => {
    mundo.responderPreco('sv03.5-199', JORNADA_PARCIAL);
    await painel.t('loja-pct-MP').fill('60');
    await salvar(painel, mundo);
    await painel.escolherCarta();
    await painel.receberPreco();
    await painel.esperarTabela({ NM: [140000], MP: [84000], D: [42000] });
  });
});
