// Roda no GitHub Actions: consulta a Jornada Games e grava <pedido>.json no branch "precos".
// Entradas só por env: PEDIDO, CARTA, JORNADA_API_KEY, GITHUB_TOKEN, GITHUB_REPOSITORY.
import { pathToFileURL } from 'node:url';
import { normalizarNumero } from '../js/busca.js';

const JORNADA = 'https://api.jornadagames.com/v1/public';
const RAMO = 'precos';
const MANTER = 20;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const CARTA = /^[A-Za-z0-9.-]{1,24}-[A-Za-z0-9]{1,8}$/;
const TEMPO_POR_PEDIDO = 20_000;
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

export function validarEntradas({ pedido, carta }) {
  if (!UUID.test(pedido ?? '')) throw new Error('PEDIDO inválido: esperado um UUID.');
  if (!CARTA.test(carta ?? '')) throw new Error('CARTA inválida: esperado um id como sv03.5-199.');
}

/** "SV03.5-006" e "sv03.5-6" comparam iguais. */
export function normalizarCodigo(codigo) {
  const corte = String(codigo ?? '').lastIndexOf('-');
  return `${String(codigo ?? '').slice(0, corte).toLowerCase()}-${normalizarNumero(String(codigo ?? '').slice(corte + 1))}`;
}

class Falha extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

async function pedirJornada(caminho, { chave, buscar, esperar }) {
  for (let tentativa = 1; ; tentativa++) {
    let resposta;
    try {
      resposta = await buscar(JORNADA + caminho, {
        headers: { Authorization: `Bearer ${chave}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(TEMPO_POR_PEDIDO),
      });
    } catch {
      throw new Falha('erro', 'A Jornada Games não respondeu. Tente de novo em instantes.');
    }
    if (resposta.ok) return resposta.json();
    const corpo = await resposta.json().catch(() => ({}));
    if (resposta.status === 429) {
      const segundos = Number(resposta.headers.get('retry-after') ?? NaN);
      if (corpo?.code !== 'QUOTA_EXCEEDED' && tentativa === 1 && segundos >= 0 && segundos <= 60) {
        await esperar((segundos + 1) * 1000);
        continue;
      }
      throw new Falha('limite', 'O limite de consultas da Jornada Games acabou por enquanto. Tente mais tarde.');
    }
    if (resposta.status === 401) throw new Falha('sem_chave', 'A Jornada Games recusou a chave: inválida, vencida ou revogada. Atualize o segredo JORNADA_API_KEY.');
    if (resposta.status === 403) throw new Falha('sem_chave', 'A chave da Jornada Games não tem acesso a catálogo e mercado. Crie outra com esses acessos.');
    if (resposta.status === 404) throw new Falha('nao_encontrada', 'A Jornada Games não tem preços para esta carta.');
    throw new Falha('erro', `A Jornada Games respondeu com erro ${resposta.status}.`);
  }
}

/** O texto da busca casa o código literalmente; tenta também as outras grafias do número. */
function grafias(carta) {
  const corte = carta.lastIndexOf('-');
  const [colecao, numero] = [carta.slice(0, corte), carta.slice(corte + 1)];
  if (!/^\d+$/.test(numero)) return [carta];
  const curto = String(Number(numero));
  return [...new Set([carta, `${colecao}-${curto.padStart(3, '0')}`, `${colecao}-${curto}`])];
}

const CONDICOES = new Set(['near_mint', 'lightly_played', 'moderately_played', 'heavily_played', 'damaged']);
const IDIOMAS = { pt: 'PT', pt_br: 'PT', en: 'EN', en_us: 'EN', jp: 'JP', ja: 'JP', ja_jp: 'JP' };
const ACABAMENTOS = {
  normal: 'normal',
  holo: 'holo', holofoil: 'holo', foil: 'holo',
  reverse: 'reverse_holo', reverse_holo: 'reverse_holo', reverse_holofoil: 'reverse_holo', reverse_foil: 'reverse_holo',
  pokeball: 'pokeball', poke_ball: 'pokeball',
  masterball: 'masterball', master_ball: 'masterball',
  first_edition: 'first_edition', '1st_edition': 'first_edition',
};
const rotuloPadrao = (v) => (typeof v === 'string' ? v.trim().toLowerCase().replace(/[\s-]+/g, '_') : '');
const traduzir = (mapa, v) => (Object.hasOwn(mapa, rotuloPadrao(v)) ? mapa[rotuloPadrao(v)] : null);

/**
 * Passa os anúncios ativos para o vocabulário da loja. O que não reconhecer é descartado, nunca
 * aproximado; `ignorados` conta cada rótulo para aparecer no log.
 */
export function normalizarSkus(brutos) {
  const skus = [];
  const ignorados = {};
  for (const s of Array.isArray(brutos) ? brutos : []) {
    if (!centavos(s?.lowestPriceCents)) continue;
    const campos = {
      condicao: CONDICOES.has(rotuloPadrao(s.condition)) ? rotuloPadrao(s.condition) : null,
      idioma: traduzir(IDIOMAS, s.language),
      acabamento: traduzir(ACABAMENTOS, s.finish),
    };
    const originais = { condicao: s.condition, idioma: s.language, acabamento: s.finish };
    const estranhos = Object.keys(campos).filter((c) => campos[c] === null);
    for (const c of estranhos) {
      const rotulo = `${c} "${String(originais[c]).replace(/[^\w .-]/g, '?').slice(0, 40)}"`;
      ignorados[rotulo] = (ignorados[rotulo] ?? 0) + 1;
    }
    if (!estranhos.length) skus.push({ ...campos, menorCentavos: s.lowestPriceCents, anuncios: Number.isInteger(s.listings) ? s.listings : 0 });
  }
  return { skus, ignorados };
}

const centavos = (v) => (Number.isInteger(v) && v > 0 ? v : null);

export async function consultarJornada(carta, { chave, buscar = fetch, esperar = dormir }) {
  const vazio = { jornadaId: null, mercado: null, skus: [] };
  if (!chave) return { ...vazio, status: 'sem_chave', mensagem: 'Falta cadastrar a chave da Jornada Games no segredo JORNADA_API_KEY.' };
  const contexto = { chave, buscar, esperar };
  try {
    let iguais = [];
    for (const codigo of grafias(carta)) {
      const { data } = await pedirJornada(`/cards/search?${new URLSearchParams({ q: codigo, game: 'pokemon' })}`, contexto);
      iguais = (Array.isArray(data) ? data : []).filter((c) => Number.isInteger(c?.id) && normalizarCodigo(c.code) === normalizarCodigo(carta));
      if (iguais.length) break;
    }
    if (!iguais.length) return { ...vazio, status: 'nao_encontrada', mensagem: 'Esta carta não está no catálogo da Jornada Games.' };

    const precos = await pedirJornada(`/cards/${iguais[0].id}/prices`, contexto);
    const preco = precos?.market?.price;
    const { skus, ignorados } = normalizarSkus(precos?.skus);
    const mercado = centavos(preco?.amount) ? { centavos: preco.amount, tipo: preco.kind === 'reference' ? 'reference' : 'ask' } : null;
    const avisos = [];
    if (!skus.length) {
      if (!mercado) avisos.push('A carta existe na Jornada Games, mas está sem anúncios e sem vendas.');
      else if (mercado.tipo === 'reference') avisos.push('Sem anúncios ativos agora.');
      else avisos.push('Há anúncios, mas nenhum em estado, idioma e acabamento que a loja reconhece.');
    }
    if (iguais.length > 1) avisos.push(`Há ${iguais.length} versões com este código; confira se o preço é o da sua.`);
    return { status: 'ok', mensagem: avisos.join(' '), jornadaId: iguais[0].id, mercado, skus, ignorados };
  } catch (erro) {
    if (erro instanceof Falha) return { ...vazio, status: erro.status, mensagem: erro.message };
    return { ...vazio, status: 'erro', mensagem: 'A resposta da Jornada Games veio em formato inesperado.' };
  }
}

export function criarGravador({ token, repositorio, buscar = fetch, esperar = dormir }) {
  async function github(caminho, metodo = 'GET', corpo) {
    const resposta = await buscar(`https://api.github.com/repos/${repositorio}${caminho}`, {
      method: metodo,
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
      body: corpo && JSON.stringify(corpo),
      signal: AbortSignal.timeout(TEMPO_POR_PEDIDO),
    });
    return { status: resposta.status, ok: resposta.ok, json: await resposta.json().catch(() => null) };
  }
  const exigir = (r, oque) => {
    if (!r.ok) throw new Error(`GitHub respondeu ${r.status} ao ${oque}.`);
    return r.json;
  };

  /** Branch órfão: não carrega o código da loja nem dispara a publicação. */
  async function garantirRamo() {
    const atual = await github(`/git/ref/heads/${RAMO}`);
    if (atual.ok) return;
    if (atual.status !== 404) exigir(atual, 'procurar o branch de preços');
    const leiame = 'Resultados temporários das consultas de preço. Gerado por scripts/preco.mjs.\n';
    const arvore = exigir(await github('/git/trees', 'POST', { tree: [{ path: 'README.md', mode: '100644', type: 'blob', content: leiame }] }), 'criar a árvore');
    const commit = exigir(await github('/git/commits', 'POST', { message: 'Cria o branch de preços', tree: arvore.sha, parents: [] }), 'criar o commit');
    const criado = await github('/git/refs', 'POST', { ref: `refs/heads/${RAMO}`, sha: commit.sha });
    if (!criado.ok && criado.status !== 422) exigir(criado, 'criar o branch de preços'); // 422: outra execução criou antes
  }

  async function gravar(resultado) {
    await garantirRamo();
    const corpo = { message: `Preço ${resultado.pedido}`, branch: RAMO, content: Buffer.from(`${JSON.stringify(resultado, null, 2)}\n`).toString('base64') };
    for (let tentativa = 1; ; tentativa++) {
      const r = await github(`/contents/${resultado.pedido}.json`, 'PUT', corpo);
      if (r.ok) return;
      if (r.status !== 409 || tentativa >= 5) exigir(r, 'gravar o resultado');
      await esperar(400 * 2 ** (tentativa - 1) + Math.random() * 300);
    }
  }

  /** Apaga os resultados fora dos 20 mais recentes. A ordem vem das mensagens de commit. */
  async function limpar(pedidoAtual) {
    const arquivos = exigir(await github(`/contents/?ref=${RAMO}`), 'listar os resultados').filter((a) => UUID.test(a.name.replace(/\.json$/, '')));
    if (arquivos.length <= MANTER) return;
    const commits = exigir(await github(`/commits?sha=${RAMO}&per_page=100`), 'ler o histórico');
    const recentes = [...new Set(commits.map((c) => /^Preço (\S+)/.exec(c.commit.message)?.[1]).filter(Boolean))].slice(0, MANTER);
    const manter = new Set([pedidoAtual, ...recentes]);
    for (const a of arquivos.filter((x) => !manter.has(x.name.replace(/\.json$/, ''))).slice(0, 10)) {
      // Conflito aqui não importa: a próxima consulta tenta de novo.
      await github(`/contents/${a.name}`, 'DELETE', { message: `Limpa ${a.name}`, sha: a.sha, branch: RAMO });
    }
  }

  return { gravar, limpar };
}

export async function executar({ env, buscar = fetch, esperar = dormir, registrar = console.log }) {
  const [pedido, carta] = [env.PEDIDO, env.CARTA];
  validarEntradas({ pedido, carta });
  const consulta = await consultarJornada(carta, { chave: env.JORNADA_API_KEY?.trim(), buscar, esperar });
  const { status, mensagem, jornadaId, mercado, skus, ignorados = {} } = consulta;
  const resultado = { pedido, carta, status, mensagem, jornadaId, atualizadoEm: new Date().toISOString(), mercado, skus };
  const gravador = criarGravador({ token: env.GITHUB_TOKEN, repositorio: env.GITHUB_REPOSITORY, buscar, esperar });
  await gravador.gravar(resultado);
  registrar(`${carta}: ${status}, ${skus.length} anúncio(s) por versão.`);
  for (const [rotulo, vezes] of Object.entries(ignorados)) registrar(`Não reconhecido: ${rotulo}, ${vezes} vez(es).`);
  await gravador.limpar(pedido).catch((erro) => registrar(`Limpeza adiada: ${erro.message}`));
  return resultado;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  executar({ env: process.env }).catch((erro) => {
    console.error(erro.message);
    process.exitCode = 1;
  });
}
