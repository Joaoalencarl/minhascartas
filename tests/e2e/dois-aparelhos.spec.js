import { test, expect, centavosDe, conteudo, preencherDinheiro } from '../apoio/teste.js';
import { CARTAS, CHARIZARD, LOJA, LOJA_PRODUCAO, PIKACHU } from '../apoio/dados.js';

// O mesmo vendedor com o painel aberto em dois aparelhos: `mundo.mudar*` faz o papel do outro.

const outras = (cartas, id) => cartas.filter((c) => c.id !== id);
const doMundo = (mundo, id) => mundo.cartas.find((c) => c.id === id);

test.beforeEach(async ({ painel }) => {
  await painel.controlarRelogio();
  await painel.configurar();
});

const abrirEdicao = async (painel, nome) => {
  await painel.aba('estoque');
  await painel.tocar(painel.itemEstoque(nome).getByTestId('est-editar'));
  await expect(painel.t('cad-form')).toBeVisible();
  await expect.poll(() => centavosDe(painel.t('cad-preco'))).toBe(CHARIZARD.precoCentavos);
};

/** A outra mudança chega antes de salvar, ou no meio da gravação (o GitHub responde 409). */
const MOMENTOS = [
  ['antes de salvar', (mundo, fn) => fn()],
  ['no meio da gravação', (mundo, fn) => { mundo.github.antesDoProximoPut = fn; }],
];

const esperarRecusaComDigitado = async (painel, mundo, { preco, observacao }) => {
  await expect(painel.t('cad-erro')).toBeVisible();
  await expect(painel.t('cad-erro')).toHaveText(/\S/);
  await expect(painel.t('cad-form')).toBeVisible();
  expect(await centavosDe(painel.t('cad-preco'))).toBe(preco);
  expect(await conteudo(painel.t('cad-observacao'))).toBe(observacao);
  expect(mundo.github.puts.filter((p) => p.status < 300), 'nada foi gravado').toEqual([]);
};

for (const [momento, noOutroAparelho] of MOMENTOS) {
  test.describe(`mudança em outro aparelho ${momento}`, () => {
    test('carta vendida lá e preço mudado aqui: continua vendida, com o preço novo', async ({ painel, mundo, vitrine }) => {
      await abrirEdicao(painel, 'Charizard ex');
      noOutroAparelho(mundo, () => mundo.mudarCarta(CHARIZARD.id, { quantidade: 0 }));
      await preencherDinheiro(painel.t('cad-preco'), 130000);
      await painel.salvarCarta();

      const salva = doMundo(mundo, CHARIZARD.id);
      expect(salva).toEqual({ ...CHARIZARD, quantidade: 0, precoCentavos: 130000, atualizadoEm: salva.atualizadoEm });
      expect(outras(mundo.cartas, CHARIZARD.id)).toEqual(outras(CARTAS, CHARIZARD.id));
      await vitrine.abrir(4);
      expect(await vitrine.nomes()).not.toContain('Charizard ex');
    });

    test('carta excluída lá: salvar aqui recusa, avisa e não a recria', async ({ painel, mundo }) => {
      await abrirEdicao(painel, 'Charizard ex');
      noOutroAparelho(mundo, () => mundo.mudarCartas((cs) => outras(cs, CHARIZARD.id)));
      await preencherDinheiro(painel.t('cad-preco'), 130000);
      await painel.t('cad-observacao').fill('Com capa');
      await painel.tocar(painel.t('cad-salvar'));

      await esperarRecusaComDigitado(painel, mundo, { preco: 130000, observacao: 'Com capa' });
      expect(mundo.cartas).toEqual(outras(CARTAS, CHARIZARD.id));
    });

    test('mesmo campo com valores diferentes: recusa, avisa e mantém os dois lados', async ({ painel, mundo }) => {
      await abrirEdicao(painel, 'Charizard ex');
      noOutroAparelho(mundo, () => mundo.mudarCarta(CHARIZARD.id, { precoCentavos: 160000 }));
      await preencherDinheiro(painel.t('cad-preco'), 130000);
      await painel.t('cad-observacao').fill('Com capa');
      await painel.tocar(painel.t('cad-salvar'));

      await esperarRecusaComDigitado(painel, mundo, { preco: 130000, observacao: 'Com capa' });
      expect(doMundo(mundo, CHARIZARD.id)).toEqual({ ...CHARIZARD, precoCentavos: 160000 });
    });
  });

  test.describe(`dados da loja mudados em outro aparelho ${momento}`, () => {
    test.use({ inicial: { cartas: CARTAS, loja: LOJA_PRODUCAO } });

    test('salvar só percentuais não apaga o WhatsApp gravado lá', async ({ painel, mundo }) => {
      await painel.aba('loja');
      await expect(painel.t('loja-campo-nome')).toHaveValue(LOJA_PRODUCAO.nome);
      await expect(painel.t('loja-campo-whatsapp')).toHaveValue('');
      noOutroAparelho(mundo, () => mundo.gravar('data/loja.json', { ...mundo.loja, whatsapp: LOJA.whatsapp }));
      await painel.t('loja-pct-SP').fill('80');
      await painel.tocar(painel.t('loja-salvar'));

      await expect.poll(() => mundo.loja.percentuais.SP).toBe(80);
      expect(mundo.loja).toEqual({
        ...LOJA_PRODUCAO, whatsapp: LOJA.whatsapp, percentuais: { ...LOJA_PRODUCAO.percentuais, SP: 80 },
      });
    });
  });
}

test('"Vendi 1" desconta do que está gravado agora, e Desfazer devolve só essa unidade', async ({ painel, mundo }) => {
  await painel.aba('estoque');
  mundo.mudarCarta(PIKACHU.id, { quantidade: 2 }); // o outro aparelho já vendeu uma
  await painel.tocar(painel.itemEstoque('Pikachu').getByTestId('est-vender'));
  await expect.poll(() => doMundo(mundo, PIKACHU.id).quantidade).toBe(1);
  await expect(painel.t('aviso')).toContainText('resta 1');
  await painel.tocar(painel.t('aviso-acao'));
  await expect.poll(() => doMundo(mundo, PIKACHU.id).quantidade).toBe(2);
  expect(outras(mundo.cartas, PIKACHU.id)).toEqual(outras(CARTAS, PIKACHU.id));
});

test('"Vendi 1" numa carta que o outro aparelho já esgotou é recusado', async ({ painel, mundo }) => {
  await painel.aba('estoque');
  mundo.mudarCarta(CHARIZARD.id, { quantidade: 0 });
  await painel.tocar(painel.itemEstoque('Charizard ex').getByTestId('est-vender'));
  await expect(painel.t('aviso')).toContainText('já está vendida');
  expect(doMundo(mundo, CHARIZARD.id).quantidade).toBe(0);
});

test('"Vendi 1" repetido depois de uma resposta perdida desconta uma vez só', async ({ painel, mundo }) => {
  await painel.aba('estoque');
  const vender = painel.itemEstoque('Pikachu').getByTestId('est-vender');
  mundo.github.perderProximaResposta = true;
  await painel.tocar(vender);
  await expect(painel.t('aviso')).toHaveAttribute('data-tom', 'erro');
  expect(doMundo(mundo, PIKACHU.id).quantidade).toBe(2);
  await painel.tocar(vender);
  await expect(painel.t('aviso')).toContainText('restam 2');
  expect(doMundo(mundo, PIKACHU.id).quantidade).toBe(2);
  await painel.tocar(vender); // agora é outra venda
  await expect(painel.t('aviso')).toContainText('resta 1');
  expect(doMundo(mundo, PIKACHU.id).quantidade).toBe(1);
});

test('venda na fila continua travada quando outra carta termina de gravar', async ({ painel, mundo }) => {
  await painel.aba('estoque');
  let soltar;
  const botao = (nome) => painel.itemEstoque(nome).getByTestId('est-vender');
  mundo.github.segurarPut = new Promise((ok) => { soltar = ok; });
  await painel.tocar(botao('Pikachu'));
  await painel.tocar(botao('Ádamo'));
  // Solta só a primeira: a segunda fica presa na promessa nova.
  let soltarSegunda;
  const primeira = soltar;
  mundo.github.segurarPut = new Promise((ok) => { soltarSegunda = ok; });
  primeira();
  await expect.poll(() => doMundo(mundo, PIKACHU.id).quantidade).toBe(2);
  await expect(botao('Pikachu')).toBeEnabled();
  await expect(botao('Ádamo')).toBeDisabled();
  soltarSegunda();
  await expect(botao('Ádamo')).toBeEnabled();
  expect(mundo.cartas.find((c) => c.nome === 'Ádamo').quantidade).toBe(1);
});

test('número digitado na tabela não passa por cima da venda feita no outro aparelho', async ({ painel, mundo }, info) => {
  test.skip(info.project.name !== 'computador', 'os campos na linha só existem no computador');
  await painel.aba('estoque');
  let soltar;
  mundo.github.segurarPut = new Promise((ok) => { soltar = ok; });
  await painel.tocar(painel.itemEstoque('Ádamo').getByTestId('est-vender'));
  const quantidade = painel.itemEstoque('Pikachu').getByTestId('est-campo-quantidade');
  await quantidade.fill('2');
  mundo.mudarCarta(PIKACHU.id, { quantidade: 1 });
  soltar();
  await expect(painel.t('aviso')).toContainText('Ádamo');
  await expect(quantidade).toHaveValue('2');
  await expect(quantidade).toBeFocused();
  await quantidade.press('Enter');
  await expect(painel.t('aviso')).toHaveAttribute('data-tom', 'erro');
  expect(doMundo(mundo, PIKACHU.id).quantidade).toBe(1);
  await expect(quantidade).toHaveValue('1');
});

test('sair esconde o Desfazer', async ({ painel }) => {
  await painel.aba('estoque');
  await painel.tocar(painel.itemEstoque('Pikachu').getByTestId('est-vender'));
  await expect(painel.t('aviso-acao')).toBeVisible();
  await painel.tocar(painel.t('sair'));
  await expect(painel.t('aviso')).toBeHidden();
});
