import { test, expect, SENHA, conteudo, centavosDe, preencherDinheiro, escolher, imagemDe, esperarRecusa, reais } from '../apoio/teste.js';
import { CARTAS, JORNADA_COMPLETA, JORNADA_INVERTIDA, JORNADA_PARCIAL, JORNADA_SEM_NM, semPreco, sku } from '../apoio/dados.js';

const JORNADA = /jornada/i;
const CALCULADO = /calcul|%/i;
const ESTIMATIVA = /estimativa/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

test.beforeEach(async ({ painel }) => {
  await painel.controlarRelogio();
  await painel.configurar();
});

test.describe('busca no catálogo', () => {
  test('por nome: une português e inglês sem repetir', async ({ painel }) => {
    await painel.buscar('charizard');
    // 199 e 006 existem nas duas línguas; o da Base Set só em inglês.
    await expect(painel.t('resultado')).toHaveCount(3);
    await expect(painel.resultado('Charizard ex', '199')).toHaveCount(1);
    await expect(painel.resultado('Charizard ex', '006')).toHaveCount(1);
    await expect(painel.resultado('Charizard', '4')).toHaveCount(1);
    await painel.resultado('Charizard ex', '199').scrollIntoViewIfNeeded();
    expect(await imagemDe(painel.resultado('Charizard ex', '199').getByTestId('resultado-imagem')))
      .toBe('https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpci/MEW/MEW_199_R_PT_SM.png');
  });

  test('por "199/165": só a carta da coleção com 165', async ({ painel }) => {
    await painel.buscar('199/165');
    await expect(painel.t('resultado')).toHaveCount(1);
    await expect(painel.t('resultado-nome')).toHaveText('Charizard ex');
    await expect(painel.t('resultado-colecao')).toContainText('151');
    await expect(painel.t('resultado-numero')).toContainText('199');
  });

  test('por "25/165": tolera a falta do zero à esquerda, e Enter também busca', async ({ painel }) => {
    await painel.aba('cadastrar');
    await painel.t('cad-busca').fill('25/165');
    await painel.t('cad-busca').press('Enter');
    await expect(painel.t('resultado')).toHaveCount(1);
    await expect(painel.t('resultado-nome')).toHaveText('Pikachu');
  });

  test('sem resultado e catálogo fora do ar deixam mensagem', async ({ painel, mundo, vigia }) => {
    vigia.tolerar(/./);
    await painel.buscar('zzzz');
    await expect(painel.t('cad-status')).toHaveText(/\S/);
    await expect(painel.t('resultado')).toHaveCount(0);

    mundo.tcgdex.fora = true;
    await painel.buscar('mewtwo');
    await expect(painel.t('cad-status')).toBeVisible();
    await expect(painel.t('cad-status')).toHaveText(/\S/);
    await expect(painel.t('resultado')).toHaveCount(0);

    mundo.tcgdex.fora = false;
    await painel.buscar('mewtwo');
    await expect(painel.resultado('Mewtwo', '10')).toHaveCount(1);
  });

  test('escolher a carta mostra imagem, nome e coleção, e pede o preço', async ({ painel, mundo }) => {
    await painel.escolherCarta();
    expect(await conteudo(painel.t('cad-nome'))).toBe('Charizard ex');
    expect(await conteudo(painel.t('cad-colecao'))).toContain('151');
    expect(await imagemDe(painel.t('cad-imagem'))).toBe('https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpci/MEW/MEW_199_R_PT_SM.png');

    await expect.poll(() => mundo.github.disparos.length).toBe(1);
    const { ref, carta, pedido } = mundo.github.disparos[0];
    expect({ ref, carta }).toEqual({ ref: 'main', carta: 'sv03.5-199' });
    expect(pedido).toMatch(UUID);
  });

  test('a imagem acompanha o idioma; sem ela, usa outra língua e avisa', async ({ painel, mundo }) => {
    for (const l of ['pt', 'en']) mundo.catalogo.cartas[l].find((c) => c.id === 'sv03.5-199').image = undefined;
    mundo.imagensQuebradas.push('_PT_SM', '_EN_SM', '/SV3PT5/', '/pt/sv/', '/en/sv/', '/es/', '/fr/', '/it/');
    await painel.escolherCarta();
    await expect(painel.t('cad-imagem')).toHaveAttribute('src', /\/de\/sv\/sv03\.5\/199\//);
    await expect(painel.t('cad-imagem-aviso')).toContainText('Imagem em alemão');

    mundo.imagensQuebradas.splice(1, 1); // agora a em inglês abre
    await painel.t('cad-idioma').selectOption('EN');
    await expect(painel.t('cad-imagem')).toHaveAttribute('src', /\/MEW_199_R_EN_SM\.png$/);
    await expect(painel.t('cad-imagem-aviso')).toBeHidden();
  });

  test('link da Liga leva o nome da carta e nada é consultado lá', async ({ painel }) => {
    await painel.escolherCarta();
    const destino = new URL(await painel.t('ref-liga').getAttribute('href'));
    expect(destino.origin + destino.pathname).toBe('https://www.ligapokemon.com.br/');
    expect(destino.searchParams.get('view')).toBe('cards/search');
    expect(destino.searchParams.get('card')).toContain('Charizard ex');
  });
});

test.describe('tabela de referência', () => {
  test('NM→D inteira vinda da Jornada, no idioma e acabamento escolhidos', async ({ painel, mundo }) => {
    mundo.responderPreco('sv03.5-199', JORNADA_COMPLETA);
    await painel.escolherCarta();
    await escolher(painel.t('cad-idioma'), 'PT', /\bPT\b|portugu/i);
    await escolher(painel.t('cad-acabamento'), 'holo', /^holo/i);
    await painel.receberPreco();

    expect(await painel.t('ref-linha').evaluateAll((ls) => ls.map((l) => l.dataset.estado))).toEqual(['NM', 'SP', 'MP', 'HP', 'D']);
    await painel.esperarTabela({
      NM: [140000, JORNADA], SP: [118000, JORNADA], MP: [95000, JORNADA], HP: [65000, JORNADA], D: [40000, JORNADA],
    });
    await expect(painel.t('ref-status')).not.toHaveAttribute('aria-busy', 'true');

    // Em inglês só há anúncio NM: o resto vem dos percentuais.
    await escolher(painel.t('cad-idioma'), 'EN', /\bEN\b|ingl/i);
    await painel.esperarTabela({
      NM: [90000, JORNADA], SP: [76500, CALCULADO], MP: [63000, CALCULADO], HP: [45000, CALCULADO], D: [27000, CALCULADO],
    });
  });

  test('estados sem anúncio são calculados a partir do NM', async ({ painel, mundo }) => {
    mundo.responderPreco('sv03.5-199', JORNADA_PARCIAL);
    await painel.escolherCarta();
    await painel.receberPreco();
    await painel.esperarTabela({
      NM: [140000, JORNADA], SP: [118000, JORNADA], MP: [98000, CALCULADO], HP: [65000, JORNADA], D: [42000, CALCULADO],
    });
  });

  test('SP anunciado mais caro que NM: a linha SP é calculada e cita o anúncio', async ({ painel, mundo }) => {
    mundo.responderPreco('sv03.5-199', JORNADA_INVERTIDA);
    await painel.escolherCarta();
    await painel.receberPreco();
    await painel.esperarTabela({
      NM: [210000, JORNADA], SP: [178500, CALCULADO], MP: [147000, CALCULADO], HP: [105000, CALCULADO], D: [63000, CALCULADO],
    });
    await expect(painel.linha('SP').getByTestId('ref-fonte')).toHaveText(/2\.990,00/);
    await painel.tocar(painel.linha('SP'));
    await expect.poll(() => centavosDe(painel.t('cad-preco'))).toBe(178500);
  });

  test('sem anúncio NM: o NM sai do melhor estado anunciado, nunca do mercado "ask"', async ({ painel, mundo }) => {
    mundo.responderPreco('base1-4', JORNADA_SEM_NM);
    await painel.escolherCarta('4/102', 'Charizard', '4');
    await escolher(painel.t('cad-idioma'), 'PT', /\bPT\b|portugu/i);
    await escolher(painel.t('cad-acabamento'), 'holo', /^holo/i);
    await painel.receberPreco();
    // NM = 649000 ÷ 0,85 = 763529,41; HP = metade disso = 381764,7.
    await painel.esperarTabela({
      NM: [763529, CALCULADO], SP: [649000, JORNADA], MP: [500000, JORNADA], HP: [381765, CALCULADO], D: [150000, JORNADA],
    });
    await expect(painel.linha('NM').getByTestId('ref-fonte')).toHaveText(/\bSP\b/);
  });

  test('só o mercado "ask", sem anúncio: ignora e cai na estimativa', async ({ painel, mundo }) => {
    mundo.responderPreco('sv03.5-199', { ...JORNADA_COMPLETA, mercado: { centavos: 150000, tipo: 'ask' }, skus: [] });
    await painel.escolherCarta();
    await painel.receberPreco();
    await painel.esperarTabela({ NM: [118800, ESTIMATIVA], SP: [100980], MP: [83160], HP: [59400], D: [35640] });
  });

  for (const [caso, skus] of [
    ['MP barato no meio', [sku('near_mint', 140000), sku('moderately_played', 40000)]],
    ['D mais caro que tudo', [sku('near_mint', 140000), sku('damaged', 200000)]],
    ['tudo invertido', [sku('near_mint', 10000), sku('lightly_played', 20000), sku('moderately_played', 30000), sku('heavily_played', 40000), sku('damaged', 50000)]],
    ['sem NM e invertido', [sku('lightly_played', 30000), sku('heavily_played', 90000)]],
  ]) {
    test(`a tabela nunca sobe de NM para D: ${caso}`, async ({ painel, mundo }) => {
      mundo.responderPreco('sv03.5-199', { ...JORNADA_COMPLETA, skus });
      await painel.escolherCarta();
      await painel.receberPreco();
      await expect(painel.linha('NM').getByTestId('ref-preco')).not.toHaveText(reais(118800)); // já saiu da estimativa
      for (const estado of ['NM', 'SP', 'MP', 'HP', 'D']) {
        await expect(painel.linha(estado).getByTestId('ref-preco')).toHaveText(/^R\$\s[\d.]+,\d\d$/);
      }
      await painel.conferirDescida();
    });
  }

  test('sem anúncio nenhum, usa a última venda (mercado "reference")', async ({ painel, mundo }) => {
    mundo.responderPreco('sv03.5-199', { ...JORNADA_COMPLETA, mercado: { centavos: 139000, tipo: 'reference' }, skus: [] });
    await painel.escolherCarta();
    await painel.receberPreco();
    await painel.esperarTabela({ NM: [139000], SP: [118150], MP: [97300], HP: [69500], D: [41700] });
    await expect(painel.linha('NM').getByTestId('ref-fonte')).not.toHaveText(ESTIMATIVA);
  });

  for (const [status, mensagem] of [
    ['sem_chave', 'A chave da Jornada ainda não foi cadastrada.'],
    ['limite', 'Limite diário da Jornada atingido.'],
    ['nao_encontrada', 'Carta não encontrada na Jornada.'],
    ['erro', 'A Jornada não respondeu.'],
  ]) {
    test(`Jornada responde "${status}": cai na estimativa, rotulada, e explica`, async ({ painel, mundo }) => {
      mundo.responderPreco('sv03.5-199', semPreco(status, mensagem));
      await painel.escolherCarta();
      await painel.receberPreco();
      // Mínimo Cardmarket € 198 × câmbio 6,00.
      await painel.esperarTabela({ NM: [118800, ESTIMATIVA], SP: [100980], MP: [83160], HP: [59400], D: [35640] });
      await expect(painel.t('ref-status')).toBeVisible();
      await expect(painel.t('ref-status')).toHaveText(/\S/);
      await expect(painel.t('ref-status')).not.toHaveAttribute('aria-busy', 'true');
    });
  }

  test('Jornada não responde em 120 s: para de esperar e ainda deixa salvar', async ({ painel, mundo, page }) => {
    mundo.precos.nuncaEntregar = true;
    await painel.escolherCarta();
    await expect.poll(() => mundo.github.disparos.length).toBe(1);

    let parado = 0;
    let anterior = -1;
    for (let passo = 0; passo < 60 && parado < 5; passo += 1) {
      await page.clock.fastForward(3_000);
      await page.waitForTimeout(60);
      parado = mundo.precos.consultas === anterior ? parado + 1 : 0;
      anterior = mundo.precos.consultas;
    }
    expect(mundo.precos.consultas).toBeGreaterThanOrEqual(20);
    expect(mundo.precos.consultas, 'não consulta além de 120 s (a cada 3 s)').toBeLessThanOrEqual(42);
    await expect(painel.t('ref-status')).toHaveText(/\S/);
    await expect(painel.t('ref-status')).not.toHaveAttribute('aria-busy', 'true');

    await painel.tocar(painel.linha('NM'));
    await painel.salvarCarta();
    const nova = mundo.cartas.find((c) => !CARTAS.some((o) => o.id === c.id));
    expect(nova.precoCentavos, 'preço da estimativa').toBe(118800);
  });

  test('sem referência nenhuma, o NM digitado calcula a tabela', async ({ painel, mundo }) => {
    mundo.responderPreco('swsh10-199', semPreco('nao_encontrada', 'Carta não encontrada na Jornada.'));
    await painel.escolherCarta('199/189', 'Ádamo', '199');
    await painel.receberPreco();
    await expect(painel.t('cad-nm-manual')).toBeVisible();
    await preencherDinheiro(painel.t('cad-nm-manual'), 20000);
    await painel.t('cad-nm-manual').press('Tab');
    await painel.esperarTabela({ SP: [17000], MP: [14000], HP: [10000], D: [6000] });
    await painel.tocar(painel.linha('HP'));
    expect(await centavosDe(painel.t('cad-preco'))).toBe(10000);
  });

  test('reaproveita o preço da mesma carta por 6 horas', async ({ painel, mundo, page }) => {
    mundo.responderPreco('sv03.5-199', JORNADA_COMPLETA);
    await painel.escolherCarta();
    await painel.receberPreco();
    await painel.esperarTabela({ NM: [140000, JORNADA] });

    await page.reload();
    await painel.entrarCom(SENHA);
    await expect(painel.t('tela-painel')).toBeVisible({ timeout: 20_000 });
    await painel.escolherCarta();
    await painel.esperarTabela({ NM: [140000, JORNADA] });
    expect(mundo.github.disparos).toHaveLength(1);

    await painel.tocar(painel.t('cad-cancelar'));
    await page.clock.fastForward((6 * 60 + 1) * 60_000);
    if (await painel.t('tela-entrar').isVisible()) await painel.entrarCom(SENHA);
    await painel.escolherCarta();
    await expect.poll(() => mundo.github.disparos.length).toBe(2);
  });
});

test.describe('escolha do preço', () => {
  test('tocar na linha marca o estado e preenche o preço', async ({ painel, mundo }) => {
    mundo.responderPreco('sv03.5-199', JORNADA_COMPLETA);
    await painel.escolherCarta();
    await painel.receberPreco();
    await painel.esperarTabela({ SP: [118000, JORNADA] });
    for (const [estado, centavos] of [['SP', 118000], ['D', 40000], ['NM', 140000]]) {
      await painel.tocar(painel.linha(estado));
      await expect.poll(() => centavosDe(painel.t('cad-preco'))).toBe(centavos);
      expect(await painel.estadoMarcado(estado), `rádio ${estado}`).toBe(true);
    }
  });

  test('preço digitado resiste à chegada da Jornada; trocar o estado o substitui', async ({ painel, mundo }) => {
    mundo.precos.consultasAteEntregar = 4; // dá tempo de digitar antes
    mundo.responderPreco('sv03.5-199', JORNADA_COMPLETA);
    await painel.escolherCarta();
    await expect.poll(() => mundo.github.disparos.length).toBe(1);
    expect(mundo.precos.entregues, 'o preço ainda não pode ter chegado').toBe(0);
    await preencherDinheiro(painel.t('cad-preco'), 99999);

    await painel.receberPreco();
    await painel.esperarTabela({ NM: [140000, JORNADA], SP: [118000, JORNADA] });
    expect(await centavosDe(painel.t('cad-preco'))).toBe(99999);

    await painel.tocar(painel.linha('SP'));
    await expect.poll(() => centavosDe(painel.t('cad-preco'))).toBe(118000);
  });
});

test.describe('salvar', () => {
  test('grava a carta completa sem mexer nas outras', async ({ painel, mundo }) => {
    mundo.responderPreco('sv03.5-199', JORNADA_COMPLETA);
    await painel.escolherCarta();
    await escolher(painel.t('cad-idioma'), 'PT', /\bPT\b|portugu/i);
    await escolher(painel.t('cad-acabamento'), 'holo', /^holo/i);
    await painel.receberPreco();
    await painel.esperarTabela({ SP: [118000, JORNADA] });
    await painel.tocar(painel.linha('SP'));
    await painel.t('cad-quantidade').fill('2');
    await painel.t('cad-observacao').fill('Ótimo estado — nº 1 ✨');
    await painel.salvarCarta();

    expect(mundo.cartas).toHaveLength(CARTAS.length + 1);
    const novas = mundo.cartas.filter((c) => !CARTAS.some((o) => o.id === c.id));
    expect(novas).toHaveLength(1);
    expect(mundo.cartas.filter((c) => c.id !== novas[0].id)).toEqual(CARTAS);
    expect(novas[0]).toEqual({
      id: expect.stringMatching(UUID),
      carta: 'sv03.5-199', nome: 'Charizard ex', numero: '199/165', colecao: '151', colecaoId: 'sv03.5',
      raridade: 'Ilustração Rara Especial', imagem: 'https://assets.tcgdex.net/pt/sv/sv03.5/199',
      idioma: 'PT', acabamento: 'holo', estado: 'SP', precoCentavos: 118000, quantidade: 2,
      observacao: 'Ótimo estado — nº 1 ✨',
      criadoEm: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
      atualizadoEm: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
    });
    expect(mundo.putsDe('data/cartas.json').at(-1).dados.versao).toBe(1);
  });

  test('toque duplo em salvar não duplica a carta', async ({ painel, mundo }) => {
    await painel.escolherCarta();
    await painel.tocar(painel.linha('NM'));
    await preencherDinheiro(painel.t('cad-preco'), 5000);
    await painel.t('cad-salvar').dblclick();
    await expect.poll(() => mundo.cartas.length).toBe(CARTAS.length + 1);
    await painel.page.waitForTimeout(500);
    expect(mundo.cartas).toHaveLength(CARTAS.length + 1);
  });

  test('sem preço não grava', async ({ painel, mundo }) => {
    await painel.escolherCarta('199/189', 'Ádamo', '199');
    await painel.t('cad-preco').fill('');
    await painel.tocar(painel.t('cad-salvar'));
    await esperarRecusa(painel.page, 'cad-erro');
    expect(mundo.github.puts).toEqual([]);
  });

  test('conflito de sha: repete com a versão nova e ninguém perde dados', async ({ painel, mundo }) => {
    await painel.escolherCarta();
    await painel.tocar(painel.linha('NM'));
    await preencherDinheiro(painel.t('cad-preco'), 123456);

    const externa = { ...CARTAS[1], id: '99999999-9999-4999-8999-999999999999', nome: 'Gravada em outro aparelho' };
    mundo.github.antesDoProximoPut = () => {
      mundo.mudarCartas((cs) => [...cs, externa]);
      mundo.mudarCarta(CARTAS[3].id, { precoCentavos: 31000 });
    };
    await painel.salvarCarta();

    expect(mundo.putsDe('data/cartas.json').map((p) => p.status)).toEqual([409, 200]);
    expect(mundo.cartas).toHaveLength(CARTAS.length + 2);
    expect(mundo.cartas.find((c) => c.id === externa.id)).toEqual(externa);
    expect(mundo.cartas.find((c) => c.id === CARTAS[3].id).precoCentavos).toBe(31000);
    expect(mundo.cartas.filter((c) => c.precoCentavos === 123456)).toHaveLength(1);
  });

  for (const [caso, preparar] of [
    ['conflito sem fim', (m) => { m.github.sempreConflito = true; }],
    ['token sem permissão (403)', (m) => { m.github.falhaDeEscrita = 403; }],
  ]) {
    test(`${caso}: desiste, avisa e mantém o que foi digitado`, async ({ painel, mundo, vigia, page }) => {
      vigia.tolerar(/./);
      await painel.escolherCarta();
      await painel.tocar(painel.linha('NM'));
      await preencherDinheiro(painel.t('cad-preco'), 77700);
      preparar(mundo);
      await painel.tocar(painel.t('cad-salvar'));
      await expect.poll(async () => {
        await page.clock.fastForward(5_000); // vence esperas entre tentativas
        return painel.t('cad-erro').isVisible();
      }, { timeout: 20_000 }).toBe(true);
      await expect(painel.t('cad-erro')).toHaveText(/\S/);
      expect(await centavosDe(painel.t('cad-preco'))).toBe(77700);
      expect(mundo.cartas).toEqual(CARTAS);
      expect(mundo.github.puts.length).toBeLessThanOrEqual(10);
    });
  }
});
