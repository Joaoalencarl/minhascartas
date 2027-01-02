// Catálogo TCGdex: busca em pt e en, une por id e prefere pt.
import { interpretarBusca, normalizarNumero } from './busca.js';
import { API_TCGDEX, ORIGEM_IMAGENS } from './config.js';
import { energiaBasica } from './deck.js';
import { imagemSegura, LINGUA_DA_IMAGEM } from './dominio.js';
import { enderecosDaImagem } from './imagens.js';
import { normalizar } from './texto.js';

const LINGUAS = ['pt', 'en'];
// Quando falta a imagem na língua da carta, vale a primeira destas que existir.
const OUTRAS_LINGUAS = ['pt', 'en', 'es', 'fr', 'it', 'de'];
const TEMPO_DA_IMAGEM = 6000;
const MAXIMO_RESULTADOS = 60;
const ID_CARTA = /^[^\s/\\]{1,60}$/;
// Promos não têm total impresso: o número sai sozinho ("056", não "056/225").
const COLECOES_PROMO = new Set(['svp', 'swshp', 'smp', 'xyp', 'bwp', 'hgssp', 'dpp', 'np', 'basep', 'wp', 'mep']);
// Pokémon TCG Pocket é só digital: A1, A1a, B2, P-A...
const ehPocket = (colecaoId) => /^([A-Z]\d+[a-z]?|P-[A-Z])$/.test(colecaoId);

// Códigos que as decklists usam para as promos e o catálogo não conhece.
const CODIGOS_PROMO = { 'PR-SV': 'svp', 'PR-SW': 'swshp', 'PR-SM': 'smp', 'PR-XY': 'xyp', 'PR-BLW': 'bwp', 'PR-HS': 'hgssp' };

const NOMES_VARIANTE = { normal: 'normal', holo: 'holo', reverse: 'reverse_holo' };

export class ErroCatalogo extends Error {}

const idDaColecao = (resumo) => resumo.id.slice(0, -(String(resumo.localId).length + 1));

/** Número como está na carta: "006/165", "4/102", "TG12/TG30" ou só "056" nas promos. */
export function numeroImpresso(localId, colecao) {
  const numero = String(localId);
  const oficial = colecao?.cardCount?.official;
  if (!(oficial > 0) || COLECOES_PROMO.has(colecao.id)) return numero;
  const letras = /^[A-Za-z]*/.exec(numero)[0];
  if (letras && !/(tg|gg|sv|rc)$/.test(colecao.id)) return numero; // subconjunto sem total próprio
  return `${numero}/${letras}${String(oficial).padStart(numero.length - letras.length, '0')}`;
}

function acabamentoDaVariante(v) {
  const brilho = normalizar(v.foil);
  if (brilho.includes('master')) return 'masterball';
  if (/^poke ?ball?|^poke bola/.test(brilho)) return 'pokeball';
  if ([v.stamp ?? []].flat().some((s) => /1st|1ª|primeira/i.test(s))) return 'first_edition';
  if (v.foil || v.stamp) return null; // versões especiais que a loja não distingue
  return NOMES_VARIANTE[normalizar(v.type).split(' ')[0]] ?? null;
}

const positivo = (v) => (typeof v === 'number' && v > 0 ? v : null);

/** Mínimo da Cardmarket em EUR para o acabamento, ou null. */
export function minimoCardmarket(carta, acabamento) {
  const variante = (carta.variants_detailed ?? []).find((v) => acabamentoDaVariante(v) === acabamento);
  for (const preco of [variante?.pricing?.cardmarket, carta.pricing?.cardmarket]) {
    if (preco?.unit !== 'EUR') continue;
    const minimo = (acabamento === 'reverse_holo' && positivo(preco['low-holo'])) || positivo(preco.low);
    if (minimo) return minimo;
  }
  return null;
}

function acabamentosDe(carta) {
  const v = carta.variants ?? {};
  const lista = (carta.variants_detailed ?? []).map(acabamentoDaVariante).filter(Boolean);
  if (v.normal) lista.push('normal');
  if (v.holo) lista.push('holo');
  if (v.reverse) lista.push('reverse_holo');
  if (v.firstEdition) lista.push('first_edition');
  const ordem = ['normal', 'holo', 'reverse_holo', 'pokeball', 'masterball', 'first_edition'];
  return ordem.filter((a) => lista.includes(a));
}

/** Se a imagem abre. Usa <img>, e não fetch, porque a política da página só libera imagens desse endereço. */
function imagemAbre(url, signal) {
  return new Promise((resolver) => {
    const img = new Image();
    const limite = AbortSignal.any([AbortSignal.timeout(TEMPO_DA_IMAGEM), ...(signal ? [signal] : [])]);
    limite.addEventListener('abort', () => resolver(false));
    img.onload = () => resolver(true);
    img.onerror = () => resolver(false);
    img.src = url;
  });
}

/** Se a imagem abre em algum dos endereços; responde assim que o primeiro abrir. */
const abreEmAlgum = (base, existe) =>
  Promise.any(enderecosDaImagem(base).map(async (url) => (await existe(url)) || Promise.reject())).then(() => true, () => false);

export function criarTcgdex({ fetch: buscarHttp = (...a) => globalThis.fetch(...a), imagemExiste = imagemAbre } = {}) {
  const cache = new Map();

  /** JSON, ou null em 404. */
  async function ler(caminho, signal) {
    if (cache.has(caminho)) return cache.get(caminho);
    let resposta;
    try {
      resposta = await buscarHttp(API_TCGDEX + caminho, { signal });
    } catch (erro) {
      if (signal?.aborted) throw erro;
      throw new ErroCatalogo('Não consegui falar com o catálogo de cartas. Confira a internet e tente de novo.');
    }
    if (resposta.status === 404) return null;
    if (!resposta.ok) throw new ErroCatalogo(`O catálogo de cartas está fora do ar (erro ${resposta.status}). Tente de novo em instantes.`);
    const json = await resposta.json();
    cache.set(caminho, json);
    return json;
  }

  /** Lê em cada língua, na ordem pt, en; basta uma responder. Só falha se todas falharem. */
  async function lerLinguas(montarCaminho, signal, linguas = LINGUAS) {
    const respostas = await Promise.allSettled(LINGUAS.map((l) => (linguas.includes(l) ? ler(montarCaminho(l), signal) : null)));
    signal?.throwIfAborted();
    const falhas = respostas.filter((r) => r.status === 'rejected');
    if (falhas.length === linguas.length) throw falhas[0].reason;
    return respostas.map((r) => r.value ?? null);
  }

  async function colecoes(signal) {
    const [pt, en] = await lerLinguas((l) => `/${l}/sets`, signal);
    const mapa = new Map();
    for (const [lingua, lista] of [['en', en], ['pt', pt]]) {
      for (const c of lista ?? []) {
        const anterior = mapa.get(c.id);
        if (!ehPocket(c.id)) mapa.set(c.id, { ...anterior, ...c, linguas: [...(anterior?.linguas ?? []), lingua] });
      }
    }
    return mapa;
  }

  /**
   * "me/mep/037": onde a imagem fica dentro de cada língua, ou '' se não der para saber.
   * O catálogo guarda imagens que não lista na carta; por isso o caminho é montado e depois conferido.
   */
  async function caminhoDaImagem(carta, conhecida, linguaDoSet, signal) {
    if (conhecida) return conhecida.slice(ORIGEM_IMAGENS.length).replace(/^[^/]+\//, '');
    const colecao = await ler(`/${linguaDoSet}/sets/${encodeURIComponent(carta.set.id)}`, signal);
    // As galerias (TG, GG) ficam na pasta da coleção principal.
    const pasta = carta.set.id.replace(/^(swsh[\d.]+)(tg|gg)$/, '$1');
    return colecao?.serie?.id ? `${colecao.serie.id}/${pasta}/${carta.localId}` : '';
  }

  /** Imagem na língua do idioma pedido ou, sem ela, em outra. '' se não houver nenhuma. */
  async function acharImagem({ pt, en }, idioma, signal) {
    const listadas = { pt: imagemSegura(pt?.image), en: imagemSegura(en?.image) };
    const preferida = LINGUA_DA_IMAGEM[idioma];
    // Em japonês a numeração é outra: montar o caminho levaria à carta errada.
    const ordem = [...new Set([preferida, ...OUTRAS_LINGUAS])].filter((l) => l !== 'ja');
    if (listadas[preferida]) return listadas[preferida];
    const caminho = await caminhoDaImagem(pt ?? en, listadas.pt || listadas.en, pt ? 'pt' : 'en', signal).catch(() => '');
    for (const lingua of ordem) {
      if (listadas[lingua]) return listadas[lingua];
      if (!caminho || (lingua === 'pt' && !pt) || (lingua === 'en' && !en)) continue;
      const base = imagemSegura(`${ORIGEM_IMAGENS}${lingua}/${caminho}`);
      if (base && (await abreEmAlgum(base, (url) => imagemExiste(url, signal)))) return base;
      if (signal?.aborted) return '';
    }
    return '';
  }

  /** `respostas`: vários pares [cartas em pt, cartas em en]. */
  function unir(respostas, mapaColecoes) {
    const cartas = new Map();
    const resumos = LINGUAS.flatMap((lingua, i) => respostas.flatMap((par) => (par[i] ?? []).map((resumo) => ({ resumo, lingua }))));
    for (const { resumo, lingua } of resumos) {
      const colecaoId = idDaColecao(resumo);
      if (ehPocket(colecaoId)) continue;
      const anterior = cartas.get(resumo.id);
      if (anterior) {
        anterior.imagem ||= imagemSegura(resumo.image);
        anterior.nomes.push(resumo.name);
        anterior.linguas.push(lingua);
        continue;
      }
      const colecao = mapaColecoes.get(colecaoId);
      cartas.set(resumo.id, {
        id: resumo.id,
        nome: resumo.name,
        nomes: [resumo.name],
        linguas: [lingua],
        localId: String(resumo.localId),
        numero: numeroImpresso(resumo.localId, colecao),
        colecao: colecao?.name?.trim() ?? colecaoId,
        colecaoId,
        imagem: imagemSegura(resumo.image),
      });
    }
    return [...cartas.values()];
  }

  async function porNumeroImpresso({ nome, numero, total }, signal) {
    const mapa = await colecoes(signal);
    const candidatas = [...mapa.values()].filter((c) => c.cardCount?.official === total);
    if (!candidatas.length) {
      return { cartas: [], mensagem: `Nenhuma coleção do catálogo tem ${total} cartas. Confira o número impresso ou busque pelo nome.` };
    }
    const listas = await Promise.all(candidatas.map((c) => lerLinguas((l) => `/${l}/sets/${encodeURIComponent(c.id)}`, signal, c.linguas)));
    const procurado = normalizarNumero(numero);
    const achadas = unir(listas.map((par) => par.map((c) => c?.cards)), mapa).filter((c) => normalizarNumero(c.localId) === procurado);
    if (!achadas.length) return { cartas: [], mensagem: `Não achei a carta ${numero}/${total}. Confira o número impresso ou busque pelo nome.` };
    const comNome = achadas.filter((c) => c.nomes.some((n) => normalizar(n).includes(normalizar(nome))));
    if (nome && !comNome.length) return { cartas: achadas, mensagem: `O número ${numero}/${total} não é de "${nome}". Veja o que encontrei com esse número.` };
    return { cartas: comNome, mensagem: '' };
  }

  async function porNome({ nome, numero }, signal) {
    const consulta = `name=${encodeURIComponent(nome)}${numero ? `&localId=${encodeURIComponent(numero)}` : ''}`;
    const [mapa, listas] = await Promise.all([colecoes(signal), lerLinguas((l) => `/${l}/cards?${consulta}`, signal)]);
    let cartas = unir([listas], mapa);
    // O TCGdex casa localId de modo frouxo (6 traz 006, 36 e 136): confira aqui.
    if (numero) cartas = cartas.filter((c) => normalizarNumero(c.localId) === normalizarNumero(numero));
    const posicao = new Map([...mapa.keys()].map((id, i) => [id, i]));
    const exato = (c) => c.nomes.some((n) => normalizar(n) === normalizar(nome));
    cartas.sort(
      (a, b) =>
        exato(b) - exato(a) ||
        (posicao.get(b.colecaoId) ?? -1) - (posicao.get(a.colecaoId) ?? -1) ||
        a.localId.localeCompare(b.localId, 'pt-BR', { numeric: true }),
    );
    if (!cartas.length) {
      const dica = numero ? 'Confira o número ou busque só pelo nome.' : 'Confira a grafia e os acentos, ou busque pelo número impresso, como 199/165.';
      return { cartas, mensagem: `Nenhuma carta encontrada. ${dica}` };
    }
    const mensagem = cartas.length > MAXIMO_RESULTADOS ? `Mostrando ${MAXIMO_RESULTADOS} de ${cartas.length} cartas. Inclua o número para achar mais rápido.` : '';
    return { cartas: cartas.slice(0, MAXIMO_RESULTADOS), mensagem };
  }

  async function porId({ id }, signal) {
    const [listas, mapa] = await Promise.all([lerLinguas((l) => `/${l}/cards/${encodeURIComponent(id)}`, signal), colecoes(signal)]);
    const cartas = unir([listas.map((c) => c && [c])], mapa);
    return { cartas, mensagem: cartas.length ? '' : `Não achei a carta de código ${id}.` };
  }

  /** Carta de uma linha da decklist pelo código impresso ("OBF 125"): {id, pt, en} ou null. */
  async function porCodigo({ codigo, nome }, uma, signal) {
    const [sigla, numero] = codigo.split(' ');
    const letras = /^(TG|GG)/.exec(numero)?.[0]; // as galerias são coleções à parte: "BRS:TG"
    const oficial = letras ? `${sigla.split('-')[0]}:${letras}` : sigla;
    const ids = CODIGOS_PROMO[sigla] ? [CODIGOS_PROMO[sigla]] : ((await uma(`/en/sets?abbreviation.official=eq:${encodeURIComponent(oficial)}`)) ?? []).map((c) => c.id);
    const mesmo = (c) => normalizarNumero(c.localId) === normalizarNumero(numero) || normalizarNumero(c.localId).replace(/^SWSH|^SM|^XY|^BW/, '').replace(/^0+/, '') === normalizarNumero(numero);
    const achadas = await Promise.all(ids.map(async (id) => {
      const [pt, en] = (await Promise.all(LINGUAS.map((l) => uma(`/${l}/sets/${encodeURIComponent(id)}`)))).map((c) => c?.cards?.find(mesmo));
      return (pt ?? en) && { id: (pt ?? en).id, pt, en };
    }));
    signal?.throwIfAborted();
    const possiveis = achadas.filter(Boolean);
    return possiveis.find((a) => [a.pt, a.en].some((c) => c && normalizar(c.name) === normalizar(nome))) ?? possiveis[0] ?? null;
  }

  /** A versão mais nova com esse nome, para linhas sem código. */
  async function porNomeExato({ nome }, signal) {
    const [mapa, [pt, en]] = await Promise.all([colecoes(signal), lerLinguas((l) => `/${l}/cards?name=${encodeURIComponent(nome)}`, signal)]);
    const posicao = new Map([...mapa.keys()].map((id, i) => [id, i]));
    const candidatas = [...(pt ?? []), ...(en ?? [])].filter((c) => normalizar(c.name) === normalizar(nome) && posicao.has(idDaColecao(c)));
    candidatas.sort((a, b) => Boolean(b.image) - Boolean(a.image) || posicao.get(idDaColecao(b)) - posicao.get(idDaColecao(a)));
    return candidatas[0] ? { id: candidatas[0].id } : null;
  }

  return {
    /** Completa cada linha da decklist com o nome em português e a imagem. A que não for achada fica com imagem ''. */
    async montarDeck(linhas, signal) {
      const pedidos = new Map(); // várias cartas da mesma coleção: um pedido só
      const uma = (caminho) => pedidos.get(caminho) ?? pedidos.set(caminho, ler(caminho, signal)).get(caminho);
      let falha = null;
      const lista = await Promise.all(linhas.map(async (linha) => {
        const energia = energiaBasica(linha.nome);
        if (energia) return { ...linha, ...energia };
        try {
          const achada = (linha.codigo && (await porCodigo(linha, uma, signal))) || (await porNomeExato(linha, signal));
          if (!achada) return { ...linha, imagem: '' };
          const imagem = imagemSegura(achada.pt?.image);
          if (imagem) return { ...linha, nome: achada.pt.name, imagem };
          const detalhe = await this.detalhar(achada.id, signal);
          return { ...linha, nome: detalhe.nome, imagem: await detalhe.acharImagem('PT', signal) };
        } catch (erro) {
          falha = erro;
          return { ...linha, imagem: '' };
        }
      }));
      signal?.throwIfAborted();
      if (falha && !lista.some((l) => l.imagem)) throw falha;
      return lista;
    },

    /** {cartas, mensagem}. Lança ErroCatalogo, ou o motivo do cancelamento. */
    async buscar(texto, signal) {
      const pedido = interpretarBusca(texto);
      if (pedido.tipo === 'impresso') return porNumeroImpresso(pedido, signal);
      if (pedido.tipo === 'id') return porId(pedido, signal);
      if (pedido.tipo === 'so_numero') return { cartas: [], mensagem: `Só o número não basta. Digite como está na carta, por exemplo ${pedido.numero}/165, ou junte o nome.` };
      if (normalizar(pedido.nome).length < 2) return { cartas: [], mensagem: 'Digite o nome da carta ou o número impresso, como 199/165.' };
      return porNome(pedido, signal);
    },

    /** Dados completos da carta, com o que o pt não tiver vindo do en. */
    async detalhar(id, signal, linguas = LINGUAS) {
      if (!ID_CARTA.test(id)) throw new ErroCatalogo('Código de carta inválido.');
      const [pt, en] = await lerLinguas((l) => `/${l}/cards/${encodeURIComponent(id)}`, signal, linguas);
      const carta = pt ?? en;
      if (!carta) throw new ErroCatalogo('Esta carta não está mais no catálogo.');
      return {
        carta: carta.id,
        nome: carta.name,
        nomeIngles: en?.name ?? '',
        numero: numeroImpresso(carta.localId, carta.set),
        colecao: carta.set.name.trim(),
        colecaoId: carta.set.id,
        raridade: carta.rarity ?? '',
        imagem: imagemSegura(pt?.image) || imagemSegura(en?.image),
        acabamentos: acabamentosDe(carta),
        minimoEur: (acabamento) => minimoCardmarket(carta, acabamento),
        acharImagem: (idioma, sinal) => acharImagem({ pt, en }, idioma, sinal),
      };
    },
  };
}
