import { test as base, expect } from '@playwright/test';
import { Mundo } from './servicos.js';
import { CARTAS, LOJA } from './dados.js';

export { expect };

export const SENHA = 'uma senha bem longa 42';

// ------------------------------------------------------------ utilitários

const escapar = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const exato = (t) => new RegExp(`^\\s*${escapar(t)}\\s*$`);

/** "R$ 1.450,00", com espaço comum (o Playwright já iguala o espaço rígido do Intl). */
export const reais = (centavos) => {
  const [inteiro, resto] = (centavos / 100).toFixed(2).split('.');
  return `R$ ${inteiro.replace(/\B(?=(\d{3})+$)/g, '.')},${resto}`;
};

/** Valor de campo ou texto, seja qual for o elemento. */
export const conteudo = (loc) => loc.evaluate((el) => ('value' in el && el.tagName !== 'LI' && el.tagName !== 'BUTTON' ? el.value : el.textContent).trim());

export const numero = async (loc) => {
  const digitos = (await conteudo(loc)).replace(/\D/g, '');
  return digitos === '' ? 0 : Number(digitos);
};

/** Lê dinheiro de um campo: aceita "1.450,00", "R$ 1.450,00", "1450,00", "1450.00" e "1450". */
export async function centavosDe(loc) {
  let t = (await conteudo(loc)).replace(/[^\d.,]/g, '');
  if (t === '') return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (!/\.\d{1,2}$/.test(t)) t = t.replace(/\./g, '');
  return Math.round(Number(t) * 100);
}

export async function preencherDinheiro(loc, centavos) {
  const valor = (centavos / 100).toFixed(2);
  const tipo = await loc.getAttribute('type');
  await loc.fill(tipo === 'number' ? valor : valor.replace('.', ','));
}

/** Escolhe por valor ou por texto visível, em <select> ou em grupo de rádios/botões. */
export async function escolher(loc, valor, texto = exato(valor)) {
  const etiqueta = await loc.evaluate((el) => el.tagName);
  if (etiqueta === 'SELECT') {
    const opcoes = await loc.locator('option').evaluateAll((os) => os.map((o) => ({ value: o.value, texto: o.textContent.trim() })));
    const alvo = opcoes.find((o) => o.value === valor) ?? opcoes.find((o) => texto.test(o.texto));
    expect(alvo, `opção ${valor} em ${JSON.stringify(opcoes)}`).toBeTruthy();
    await loc.selectOption(alvo.value);
    return;
  }
  const porValor = loc.locator(`input[value="${valor}"]`);
  if (await porValor.count()) await porValor.check({ force: true });
  else await loc.getByRole('radio', { name: texto }).or(loc.getByRole('button', { name: texto })).first().click();
}

export const imagemDe = (loc) => loc.evaluate((el) => {
  const img = el.tagName === 'IMG' ? el : el.querySelector('img');
  return img ? (img.currentSrc || img.src) : null;
});

/** Imagens visíveis que terminaram de carregar e falharam (ícone quebrado do navegador). */
export const imagensRotas = (page) => page.evaluate(() => [...document.images]
  .filter((i) => i.getAttribute('src') && i.complete && i.naturalWidth === 0 && i.checkVisibility())
  .map((i) => i.src));

/** O formulário recusou o envio: mensagem própria visível ou validação nativa do campo. */
export async function esperarRecusa(page, idErro) {
  await expect.poll(async () => {
    const erro = page.getByTestId(idErro);
    if (await erro.isVisible() && (await erro.innerText()).trim()) return true;
    return page.evaluate(() => [...document.querySelectorAll('input:invalid, select:invalid, textarea:invalid')].some((e) => e.checkVisibility()));
  }, { message: `${idErro} ou validação nativa` }).toBe(true);
}

// ------------------------------------------------------------- vitrine

class Vitrine {
  constructor(page, mundo, toque) {
    this.page = page;
    this.mundo = mundo;
    this.toque = toque;
  }

  t(id) { return this.page.getByTestId(id); }
  tocar(loc) { return this.toque ? loc.tap() : loc.click(); }

  async abrir(esperado = null) {
    await this.page.goto('index.html');
    if (esperado !== null) await expect(this.t('carta')).toHaveCount(esperado);
  }

  carta(nome) {
    return this.t('carta').filter({ has: this.t('carta-nome').filter({ hasText: exato(nome) }) });
  }

  async nomes() {
    return (await this.t('carta-nome').allTextContents()).map((n) => n.trim());
  }

  /** Se os filtros ficarem recolhidos no celular, abre pelo botão "Filtros". */
  async filtrar(id, valor, texto) {
    const filtro = this.t(id);
    if (!await filtro.isVisible()) {
      await this.tocar(this.page.getByRole('button', { name: /filtr/i }).or(this.page.locator('summary', { hasText: /filtr/i })).first());
      await expect(filtro).toBeVisible();
    }
    await escolher(filtro, valor, texto);
  }

  async adicionar(nome, vezes = 1) {
    // O primeiro toque soma; com a carta no carrinho, o botão abre o detalhe.
    await this.tocar(this.carta(nome).getByTestId('carta-adicionar'));
    if (vezes < 2) return;
    await this.tocar(this.carta(nome).getByTestId('carta-adicionar'));
    await expect(this.t('detalhe')).toBeVisible();
    for (let i = 1; i < vezes; i += 1) await this.tocar(this.t('detalhe-mais'));
    await expect(this.t('detalhe-quantidade')).toHaveText(String(vezes));
    await this.tocar(this.t('detalhe-fechar'));
    await expect(this.t('detalhe')).toBeHidden();
  }

  async contador() {
    for (const id of ['carrinho-quantidade', 'carrinho-contador']) if (await this.t(id).isVisible()) return numero(this.t(id));
    return 0;
  }

  async esperarContador(n) { await expect.poll(() => this.contador(), { message: 'carrinho-contador' }).toBe(n); }

  async abrirCarrinho() {
    // No computador ele já fica aberto ao lado das cartas.
    if (await this.t('abrir-carrinho').isVisible()) await this.tocar(this.t('abrir-carrinho'));
    await expect(this.t('carrinho')).toBeVisible();
  }

  item(nome) {
    return this.t('item').filter({ has: this.t('item-nome').filter({ hasText: nome }) });
  }

  async esperarQuantidade(nome, n) {
    await expect.poll(() => numero(this.item(nome).getByTestId('item-quantidade')), { message: `quantidade de ${nome}` }).toBe(n);
  }

  async abrirDetalhe(nome) {
    await this.tocar(this.carta(nome).getByTestId('carta-abrir'));
    await expect(this.t('detalhe')).toBeVisible();
  }

  /** Finaliza e devolve a conversa que seria aberta. */
  async finalizar() {
    const antes = this.mundo.conversas.length;
    await this.tocar(this.t('carrinho-finalizar'));
    await expect.poll(() => this.mundo.conversas.length, { message: 'abertura do wa.me' }).toBe(antes + 1);
    return lerConversa(this.mundo.conversas.at(-1));
  }
}

export function lerConversa(endereco) {
  const m = endereco.match(/^https:\/\/wa\.me\/(\d+)\/?\?text=([^&#]+)$/);
  expect(m, `formato do endereço: ${endereco}`).toBeTruthy();
  // decodeURIComponent (e não searchParams) acusa espaço codificado como "+".
  const texto = decodeURIComponent(m[2]).replace(/\u00a0/g, ' ').replace(/\r\n/g, '\n');
  return { numero: m[1], texto, linhas: texto.split('\n') };
}

// -------------------------------------------------------------- painel

class Painel extends Vitrine {
  async abrir() { await this.page.goto('admin.html'); }

  /** Relógio controlado: precisa vir antes de abrir a página. */
  async controlarRelogio() { await this.page.clock.install(); }

  async preencherConfiguracao({ token = this.mundo.token, senha = SENHA, repetida = senha } = {}) {
    await this.t('cfg-token').fill(token);
    await this.t('cfg-senha').fill(senha);
    await this.t('cfg-senha2').fill(repetida);
    await this.tocar(this.t('cfg-salvar'));
  }

  async entrarCom(senha) {
    await this.t('entrar-senha').fill(senha);
    await this.tocar(this.t('entrar-botao'));
  }

  /** Primeira configuração até ver o painel. */
  async configurar() {
    await this.abrir();
    await expect(this.t('tela-configurar')).toBeVisible();
    await this.preencherConfiguracao();
    await expect(this.t('tela-painel').or(this.t('tela-entrar')).filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    if (await this.t('tela-entrar').isVisible()) await this.entrarCom(SENHA);
    await expect(this.t('tela-painel')).toBeVisible({ timeout: 20_000 });
  }

  aba(nome) { return this.tocar(this.t(`aba-${nome}`)); }

  resultado(nome, num) {
    return this.t('resultado')
      .filter({ has: this.t('resultado-nome').filter({ hasText: exato(nome) }) })
      .filter({ has: this.t('resultado-numero').filter({ hasText: num }) });
  }

  async buscar(texto) {
    await this.aba('cadastrar');
    await this.t('cad-busca').fill(texto);
    await this.tocar(this.t('cad-buscar'));
  }

  /** Busca pelo número impresso e abre o formulário. */
  async escolherCarta(texto = '199/165', nome = 'Charizard ex', num = '199') {
    await this.buscar(texto);
    await this.tocar(this.resultado(nome, num));
    await expect(this.t('cad-form')).toBeVisible();
  }

  linha(estado) { return this.page.locator(`[data-testid="ref-linha"][data-estado="${estado}"]`); }

  /** { NM: [centavos, /fonte/] } conferido linha a linha. */
  async esperarTabela(esperada) {
    for (const [estado, [centavos, fonte]] of Object.entries(esperada)) {
      await expect(this.linha(estado).getByTestId('ref-preco'), `preço ${estado}`).toHaveText(reais(centavos));
      if (fonte) await expect(this.linha(estado).getByTestId('ref-fonte'), `fonte ${estado}`).toHaveText(fonte);
    }
    await this.conferirDescida();
  }

  /** Invariante: estado pior nunca custa mais que estado melhor. */
  async conferirDescida() {
    const precos = [];
    for (const estado of ['NM', 'SP', 'MP', 'HP', 'D']) {
      const centavos = await centavosDe(this.linha(estado).getByTestId('ref-preco'));
      if (centavos !== null) precos.push([estado, centavos]);
    }
    expect(precos.map(([, c]) => c), `tabela sobe em algum ponto: ${precos.join(' ')}`)
      .toEqual(precos.map(([, c]) => c).sort((a, b) => b - a));
  }

  async estadoMarcado(estado) {
    return this.linha(estado).evaluate((el) => el.matches(':checked, [aria-checked="true"]')
      || !!el.querySelector(':checked, [aria-checked="true"]'));
  }

  /** Avança o relógio de 3 em 3 s até o workflow simulado entregar o preço. */
  async receberPreco() {
    await expect.poll(() => this.mundo.github.disparos.length, { message: 'disparo de preco.yml' }).toBeGreaterThan(0);
    await expect.poll(async () => {
      const ultimo = this.mundo.github.disparos.at(-1);
      if (!ultimo.entregue) await this.page.clock.fastForward(3_000);
      return !!ultimo.entregue;
    }, { message: 'entrega do preço', intervals: [100] }).toBe(true);
  }

  /** Só para telas em que a confirmação é opcional pelo contrato. */
  async confirmarSePedir() {
    const pediu = await this.t('confirmar').waitFor({ state: 'visible', timeout: 700 }).then(() => true, () => false);
    if (pediu) await this.tocar(this.t('confirmar-sim'));
  }

  async salvarCarta() {
    const antes = this.mundo.putsDe('data/cartas.json').filter((p) => p.status < 300).length;
    await this.tocar(this.t('cad-salvar'));
    await expect.poll(() => this.mundo.putsDe('data/cartas.json').filter((p) => p.status < 300).length, { message: 'gravação de cartas.json' }).toBe(antes + 1);
  }

  itemEstoque(nome) {
    return this.t('est-item').filter({ has: this.t('est-nome').filter({ hasText: exato(nome) }) });
  }

  /** Abre a edição da carta e toca em "Excluir esta carta". */
  async pedirExclusao(nome) {
    if (!await this.t('cad-form').isVisible()) await this.tocar(this.itemEstoque(nome).getByTestId('est-editar'));
    await this.tocar(this.t('cad-excluir'));
    await expect(this.t('confirmar')).toBeVisible();
  }

  armazenamento() {
    return this.page.evaluate(async () => {
      const partes = [JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage }), document.cookie];
      for (const { name, version } of await indexedDB.databases()) {
        const db = await new Promise((ok, ruim) => {
          const p = indexedDB.open(name, version);
          p.onsuccess = () => ok(p.result);
          p.onerror = () => ruim(p.error);
        });
        for (const loja of db.objectStoreNames) {
          const tudo = await new Promise((ok, ruim) => {
            const p = db.transaction(loja).objectStore(loja).getAll();
            p.onsuccess = () => ok(p.result);
            p.onerror = () => ruim(p.error);
          });
          partes.push(JSON.stringify(tudo));
        }
        db.close();
      }
      return partes.join('\n');
    });
  }
}

// ------------------------------------------------------------ fixtures

export const test = base.extend({
  /** Estado inicial do repositório simulado: test.use({ inicial: { cartas, loja } }). */
  inicial: [{ cartas: CARTAS, loja: LOJA }, { option: true }],

  mundo: async ({ context, inicial }, use) => {
    const mundo = new Mundo(structuredClone(inicial));
    await mundo.instalar(context);
    await use(mundo);
  },

  /** Vigia de todo teste: rede real, token vazado, erro no console e violação de CSP. */
  vigia: [async ({ context, mundo }, use) => {
    const erros = [];
    const tolerados = [];
    const dialogosNativos = [];
    await context.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (e) => {
        console.error(`[csp] ${e.violatedDirective} ${e.blockedURI} ${e.sourceFile ?? ''}:${e.lineNumber}`);
      });
    });
    context.on('console', (m) => {
      if (m.type() !== 'error') return;
      const daRede = /Failed to load resource/.test(m.text());
      if (daRede && mundo.respostasDeErro.has(m.location().url)) return; // falha pedida pelo próprio teste
      erros.push(`${m.text()} (${m.location().url})`);
    });
    context.on('weberror', (e) => erros.push(`exceção: ${e.error().stack ?? e.error()}`));
    context.on('page', (p) => p.on('dialog', (d) => {
      dialogosNativos.push(d.message());
      return d.accept();
    }));

    await use({ erros, dialogosNativos, tolerar: (re) => tolerados.push(re) });

    expect.soft(mundo.escapes, 'nenhuma chamada fora do simulador').toEqual([]);
    expect.soft(mundo.vazamentos, 'token só pode ir para api.github.com').toEqual([]);
    expect.soft(erros.filter((e) => !tolerados.some((re) => re.test(e))), 'console limpo').toEqual([]);
  }, { auto: true }],

  // Dependem de `vigia` para os ouvintes existirem antes de a página nascer.
  vitrine: async ({ vigia, page, mundo }, use, info) => {
    await use(new Vitrine(page, mundo, !!info.project.use.hasTouch));
  },
  painel: async ({ vigia, page, mundo }, use, info) => {
    await use(new Painel(page, mundo, !!info.project.use.hasTouch));
  },
});
