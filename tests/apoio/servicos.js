import { createHash } from 'node:crypto';
import { LOJA, criarCatalogo } from './dados.js';

/**
 * Mundo simulado: um único estado compartilhado entre o painel e a vitrine.
 * Tudo que o navegador pede passa por aqui; host desconhecido é bloqueado e
 * anotado em `escapes`, o que reprova o teste.
 */

export const ORIGEM = process.env.ORIGEM_E2E ?? 'http://127.0.0.1:4173';
export const REPO = 'joaoalencarl/minhascartas';
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*, Authorization',
  'access-control-allow-methods': '*',
  'access-control-expose-headers': 'ETag, Retry-After',
};

const copia = (v) => JSON.parse(JSON.stringify(v));
const emBase64 = (texto) => Buffer.from(texto, 'utf8').toString('base64').replace(/(.{60})/g, '$1\n');
// Mesma conta do git, para o sha mudar exatamente quando o conteúdo muda.
const shaDe = (texto) => {
  const b = Buffer.from(texto, 'utf8');
  return createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
};
const json = (status, corpo, headers = {}) => ({
  status,
  headers: { ...CORS, 'content-type': 'application/json; charset=utf-8', ...headers },
  body: corpo === null ? '' : JSON.stringify(corpo),
});

const DESENHO = '<svg xmlns="http://www.w3.org/2000/svg" width="630" height="880" viewBox="0 0 63 88"><rect width="63" height="88" rx="3" fill="#335c81"/><circle cx="31" cy="36" r="16" fill="#f2c14e"/></svg>';

export class Mundo {
  constructor({ cartas = [], loja = LOJA } = {}) {
    // Token montado em tempo de execução, para nenhum texto com cara de segredo ficar no repositório.
    this.token = `github_pat_${'A1'.repeat(11)}_${'b2C'.repeat(19)}d3`;
    this.arquivos = new Map();
    this.gravar('data/loja.json', loja);
    this.gravar('data/cartas.json', { versao: 1, cartas });
    this.catalogo = criarCatalogo();

    this.escapes = [];
    this.vazamentos = [];
    this.requisicoes = [];
    this.respostasDeErro = new Set();
    this.conversas = [];
    this.imagensPedidas = [];
    this.imagensQuebradas = [];

    this.github = {
      falhaDeLeitura: null, // status a devolver nos GET
      falhaDeEscrita: null, // status a devolver nos PUT
      sempreConflito: false,
      perderProximaResposta: false, // grava, mas o painel recebe 502
      segurarPut: null, // promessa que os PUT esperam antes de gravar
      antesDoProximoPut: null, // simula outro aparelho gravando no meio
      leituras: [],
      puts: [], // { caminho, status, dados }
      disparos: [], // { ref, pedido, carta }
    };
    this.precos = { consultasAteEntregar: 1, nuncaEntregar: false, porCarta: {}, consultas: 0, entregues: 0 };
    this.tcgdex = { fora: false, consultas: [] };
    this.cambio = { fora: false, valor: '6.0000' };
    this.dados = { falha: null }; // { status } ou { corpo } para data/*.json
  }

  // ------------------------------------------------------------- estado

  gravar(caminho, valor) {
    this.arquivos.set(caminho, `${JSON.stringify(valor, null, 2)}\n`);
  }

  get cartas() { return JSON.parse(this.arquivos.get('data/cartas.json')).cartas; }
  get loja() { return JSON.parse(this.arquivos.get('data/loja.json')); }

  mudarCartas(fn) {
    const doc = JSON.parse(this.arquivos.get('data/cartas.json'));
    doc.cartas = fn(copia(doc.cartas)) ?? doc.cartas;
    this.gravar('data/cartas.json', doc);
  }

  mudarCarta(id, mudancas) {
    this.mudarCartas((cs) => cs.map((c) => (c.id === id ? { ...c, ...mudancas } : c)));
  }

  putsDe(caminho) { return this.github.puts.filter((p) => p.caminho === caminho); }

  /** Resultado que o workflow entregará para a carta. */
  responderPreco(carta, resultado) { this.precos.porCarta[carta] = resultado; }

  // --------------------------------------------------------------- rede

  async instalar(context) {
    await context.route('**/*', async (route) => {
      try {
        await this.atender(route);
      } catch (erro) {
        // Página fechada no meio do pedido não é falha do simulador.
        if (!/closed|disposed|already handled/i.test(String(erro))) {
          this.escapes.push(`erro no simulador: ${erro.stack}`);
          await route.abort().catch(() => {});
        }
      }
    });
  }

  async atender(route) {
    const req = route.request();
    const url = new URL(req.url());
    if (!/^https?:$/.test(url.protocol)) return route.continue();

    this.requisicoes.push(`${req.method()} ${req.url()}`);
    this.vigiarToken(req, url);

    let resposta;
    if (url.origin === ORIGEM) {
      const m = url.pathname.match(/^\/minhascartas\/(data\/(?:cartas|loja)\.json)$/);
      if (!m) return route.continue();
      resposta = this.servirDados(m[1]);
    } else if (req.method() === 'OPTIONS') {
      resposta = { status: 204, headers: CORS, body: '' };
    } else {
      if (req.method() === 'PUT') await this.github.segurarPut;
      resposta = this.servirExterno(req, url);
    }

    if (!resposta) {
      this.escapes.push(`${req.method()} ${req.url()}`);
      return route.abort();
    }
    if (resposta.status >= 400) this.respostasDeErro.add(req.url());
    return route.fulfill(resposta);
  }

  vigiarToken(req, url) {
    const autorizado = url.hostname === 'api.github.com';
    const noEndereco = decodeURIComponent(req.url().replace(/%(?![0-9a-f]{2})/gi, '%25')).includes(this.token);
    const noResto = `${JSON.stringify(req.headers())}${req.postData() ?? ''}`.includes(this.token);
    if (noEndereco || (noResto && !autorizado)) this.vazamentos.push(`${req.method()} ${url.origin}${url.pathname}`);
  }

  servirDados(caminho) {
    const f = this.dados.falha;
    if (f?.status) return json(f.status, { erro: 'simulado' });
    return {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: f?.corpo ?? this.arquivos.get(caminho),
    };
  }

  servirExterno(req, url) {
    switch (url.hostname) {
      case 'api.github.com': return this.servirGithub(req, url);
      case 'raw.githubusercontent.com': return this.servirRaw(url);
      case 'api.tcgdex.net': return this.servirTcgdex(req, url);
      case 'limitlesstcg.nyc3.cdn.digitaloceanspaces.com':
      case 'assets.pokemon.com':
      case 'assets.tcgdex.net': return this.servirImagem(url);
      case 'economia.awesomeapi.com.br': return this.servirCambio(url);
      case 'wa.me': {
        this.conversas.push(url.href);
        return { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: '<!doctype html><title>WhatsApp simulado</title><p>Conversa</p>' };
      }
      default: return null;
    }
  }

  // ------------------------------------------------------------- GitHub

  servirGithub(req, url) {
    const metodo = req.method();
    const auth = req.headers().authorization ?? '';
    if (auth.replace(/^(bearer|token)\s+/i, '') !== this.token) return json(401, { message: 'Bad credentials' });

    if (url.pathname === '/user') return json(200, { login: 'Joaoalencarl' });
    const partes = url.pathname.split('/').slice(1).map(decodeURIComponent);
    if (partes[0] !== 'repos' || `${partes[1]}/${partes[2]}`.toLowerCase() !== REPO) return json(404, { message: 'Not Found' });
    const resto = partes.slice(3);

    if (metodo === 'GET' && this.github.falhaDeLeitura) return json(this.github.falhaDeLeitura, { message: 'Falha simulada' });
    if (!resto.length) return json(200, { full_name: 'Joaoalencarl/minhascartas', private: false, default_branch: 'main', permissions: { admin: true, push: true, pull: true } });

    if (resto[0] === 'contents') {
      const caminho = resto.slice(1).join('/');
      return metodo === 'PUT'
        ? this.gravarConteudo(req, caminho)
        : this.lerConteudo(req, caminho, url.searchParams.get('ref') ?? 'main');
    }
    if (resto[0] === 'actions') return this.servirActions(req, metodo, resto.slice(1));
    if (resto[0] === 'branches' || (resto[0] === 'git' && /^refs?$/.test(resto[1]))) {
      return json(200, { name: resto.at(-1), ref: `refs/heads/${resto.at(-1)}`, commit: { sha: shaDe('c') }, object: { sha: shaDe('c') } });
    }
    return json(404, { message: 'Not Found' });
  }

  lerConteudo(req, caminho, ref) {
    const ramo = ref.replace(/^refs\/heads\//, '');
    const texto = ramo === 'precos' ? this.consultarPreco(caminho) : this.arquivos.get(caminho);
    if (ramo === 'main') this.github.leituras.push(caminho);
    if (texto === undefined) return json(404, { message: 'Not Found', status: '404' });
    if (/raw/.test(req.headers().accept ?? '')) {
      return { status: 200, headers: { ...CORS, 'content-type': 'application/vnd.github.raw+json; charset=utf-8', etag: `"${shaDe(texto)}"` }, body: texto };
    }
    return json(200, {
      type: 'file', encoding: 'base64', name: caminho.split('/').at(-1), path: caminho,
      size: Buffer.byteLength(texto), sha: shaDe(texto), content: emBase64(texto),
    }, { etag: `"${shaDe(texto)}"` });
  }

  gravarConteudo(req, caminho) {
    const corpo = req.postDataJSON();
    const texto = Buffer.from(corpo.content ?? '', 'base64').toString('utf8');
    const anotar = (status) => {
      let dados = null;
      try { dados = JSON.parse(texto); } catch { /* fica nulo: a asserção acusa */ }
      this.github.puts.push({ caminho, status, dados, mensagem: corpo.message });
      return status;
    };

    if (this.github.falhaDeEscrita) {
      return json(anotar(this.github.falhaDeEscrita), { message: 'Resource not accessible by personal access token' });
    }
    if (!corpo.message) return json(anotar(422), { message: '"message" wasn\'t supplied.' });
    if (corpo.branch && corpo.branch !== 'main') return json(anotar(404), { message: `Branch ${corpo.branch} not found` });

    const intruso = this.github.antesDoProximoPut;
    this.github.antesDoProximoPut = null;
    intruso?.();

    const atual = this.arquivos.get(caminho);
    if (atual !== undefined && !corpo.sha) return json(anotar(422), { message: 'Invalid request.\n\n"sha" wasn\'t supplied.' });
    if (this.github.sempreConflito || (atual !== undefined && corpo.sha !== shaDe(atual))) {
      return json(anotar(409), { message: `${caminho} does not match ${corpo.sha}` });
    }
    this.arquivos.set(caminho, texto);
    anotar(atual === undefined ? 201 : 200);
    if (this.github.perderProximaResposta) {
      this.github.perderProximaResposta = false;
      return json(502, { message: 'Bad Gateway' });
    }
    return json(atual === undefined ? 201 : 200, {
      content: { name: caminho.split('/').at(-1), path: caminho, sha: shaDe(texto), size: Buffer.byteLength(texto) },
      commit: { sha: shaDe(`${texto}commit`), message: corpo.message },
    });
  }

  servirActions(req, metodo, resto) {
    if (metodo === 'POST' && resto.join('/') === 'workflows/preco.yml/dispatches') {
      if (this.github.falhaDeEscrita) return json(this.github.falhaDeEscrita, { message: 'Resource not accessible by personal access token' });
      const { ref, inputs = {} } = req.postDataJSON();
      this.github.disparos.push({ ref, ...inputs });
      return { status: 204, headers: CORS, body: '' };
    }
    if (metodo === 'GET' && resto.at(-1) === 'runs') return json(200, { total_count: 0, workflow_runs: [] });
    if (metodo === 'GET' && resto.at(-1) === 'preco.yml') return json(200, { id: 1, name: 'preco', path: '.github/workflows/preco.yml', state: 'active' });
    return json(404, { message: 'Not Found' });
  }

  /** O arquivo do pedido só aparece depois de N consultas, como o workflow real. */
  consultarPreco(caminho) {
    const disparo = this.github.disparos.find((d) => caminho === `${d.pedido}.json`);
    if (!disparo) return undefined;
    this.precos.consultas += 1;
    disparo.consultas = (disparo.consultas ?? 0) + 1;
    if (this.precos.nuncaEntregar || disparo.consultas < this.precos.consultasAteEntregar) return undefined;
    const resultado = this.precos.porCarta[disparo.carta]
      ?? { status: 'nao_encontrada', mensagem: 'Carta não encontrada na Jornada.', jornadaId: null, mercado: null, skus: [] };
    this.precos.entregues += 1;
    disparo.entregue = true;
    return JSON.stringify({ pedido: disparo.pedido, carta: disparo.carta, atualizadoEm: new Date().toISOString(), ...resultado });
  }

  servirRaw(url) {
    const [, dono, repo, ...resto] = url.pathname.split('/').map(decodeURIComponent);
    if (`${dono}/${repo}`.toLowerCase() !== REPO) return null;
    const [ramo, caminho] = [resto.shift(), resto.join('/')];
    const texto = ramo === 'precos' ? this.consultarPreco(caminho) : this.arquivos.get(caminho);
    if (texto === undefined) return { status: 404, headers: CORS, body: '404: Not Found' };
    return { status: 200, headers: { ...CORS, 'content-type': 'text/plain; charset=utf-8' }, body: texto };
  }

  // ------------------------------------------------------------- TCGdex

  servirTcgdex(req, url) {
    this.tcgdex.consultas.push(url.pathname + url.search);
    if (this.tcgdex.fora) return json(503, { title: 'Indisponível (simulado)' });
    const naoAchou = () => json(404, { title: 'The resource you are trying to reach does not exists', status: 404 });
    const [versao, lingua, tipo, id, local] = url.pathname.split('/').slice(1).map(decodeURIComponent);
    const cartas = this.catalogo.cartas[lingua];
    if (versao !== 'v2' || !cartas || req.method() !== 'GET') return naoAchou();
    const resumo = ({ id: i, localId, name, image }) => ({ id: i, localId, name, image });

    if (tipo === 'cards') {
      if (!id) return json(200, filtrar(cartas, url.searchParams).map(resumo));
      const achada = cartas.find((c) => c.id === id);
      return achada ? json(200, achada) : naoAchou();
    }
    if (tipo === 'sets') {
      const colecoes = this.catalogo.colecoes[lingua];
      if (!id) return json(200, filtrar(colecoes, url.searchParams).map(({ serie, ...c }) => c));
      const colecao = colecoes.find((c) => c.id === id);
      if (!colecao) return naoAchou();
      const daColecao = cartas.filter((c) => c.set.id === id);
      if (!local) return json(200, { ...colecao, cards: daColecao.map(resumo) });
      const achada = daColecao.find((c) => mesmoNumero(c.localId, local));
      return achada ? json(200, achada) : naoAchou();
    }
    return naoAchou();
  }

  servirImagem(url) {
    this.imagensPedidas.push(url.href);
    const conhecida = url.hostname === 'assets.tcgdex.net' ? /\/(low|high)\.webp$/.test(url.pathname) : /\.png$/.test(url.pathname);
    if (!conhecida || this.imagensQuebradas.some((q) => url.pathname.includes(q))) {
      return { status: 404, headers: CORS, body: '' };
    }
    return { status: 200, headers: { ...CORS, 'content-type': 'image/svg+xml' }, body: DESENHO };
  }

  servirCambio(url) {
    if (this.cambio.fora) return json(503, { message: 'simulado' });
    if (!/EUR-BRL/.test(url.pathname)) return json(404, { status: 404, code: 'CoinNotExists' });
    const v = this.cambio.valor;
    return json(200, { EURBRL: { code: 'EUR', codein: 'BRL', name: 'Euro/Real Brasileiro', high: v, low: v, bid: v, ask: v, varBid: '0', pctChange: '0', timestamp: '1798485945', create_date: '2026-12-28 16:25:45' } });
  }
}

const mesmoNumero = (a, b) => (/^\d+$/.test(a) && /^\d+$/.test(b) ? Number(a) === Number(b) : a.toLowerCase() === String(b).toLowerCase());
const campo = (obj, caminho) => caminho.split('.').reduce((o, k) => o?.[k], obj);

/** Filtros da TCGdex: `campo=valor` contém (sem maiúsculas, COM acento), `eq:valor` é igual, `|` é "ou". */
function filtrar(lista, params) {
  let saida = lista;
  for (const [chave, bruto] of params) {
    if (/^(pagination|sort):/.test(chave)) continue;
    const exato = bruto.startsWith('eq:');
    const valores = bruto.replace(/^(eq|like):/, '').split('|').map((v) => v.toLowerCase());
    saida = saida.filter((item) => {
      const v = campo(item, chave === 'set' ? 'set.id' : chave);
      if (v === undefined || v === null) return false;
      const texto = String(v).toLowerCase();
      return valores.some((alvo) => (exato ? texto === alvo : texto.includes(alvo) || (/^\d+$/.test(alvo) && mesmoNumero(texto, alvo))));
    });
  }
  const pagina = Number(params.get('pagination:page') ?? 1);
  const porPagina = Number(params.get('pagination:itemsPerPage') ?? 0);
  return porPagina ? saida.slice((pagina - 1) * porPagina, pagina * porPagina) : saida;
}
