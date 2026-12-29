import { ESTADOS } from './dominio.js';
import { normalizar } from './texto.js';

const ORDEM_ESTADO = new Map(ESTADOS.map((e, i) => [e.sigla, i]));
const posicaoDoEstado = ({ estado }) => ORDEM_ESTADO.get(estado) ?? ESTADOS.length; // deck não tem estado: vai para o fim
const colacao = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
const porNome = (a, b) => colacao.compare(a.nome, b.nome) || colacao.compare(a.numero, b.numero);

const ORDENS = {
  recentes: (a, b) => b.criadoEm.localeCompare(a.criadoEm) || porNome(a, b),
  'menor-preco': (a, b) => a.precoCentavos - b.precoCentavos || porNome(a, b),
  'maior-preco': (a, b) => b.precoCentavos - a.precoCentavos || porNome(a, b),
  nome: porNome,
  estado: (a, b) => posicaoDoEstado(a) - posicaoDoEstado(b) || porNome(a, b),
};

export const POR_PAGINA = 40;

/** A fatia da página pedida, presa entre a primeira e a última: {itens, pagina, total}. */
export function paginar(lista, pedida, porPagina = POR_PAGINA) {
  const total = Math.max(1, Math.ceil(lista.length / porPagina));
  const pagina = Math.min(total, Math.max(1, pedida));
  return { itens: lista.slice((pagina - 1) * porPagina, pagina * porPagina), pagina, total };
}

/** Números para mostrar: as pontas e as vizinhas da atual; null marca o que foi pulado. */
export function numerosDePagina(pagina, total) {
  const numeros = [];
  for (let n = 1; n <= total; n += 1) {
    if (n === 1 || n === total || Math.abs(n - pagina) <= 1) numeros.push(n);
    else if (numeros.at(-1) !== null) numeros.push(null);
  }
  return numeros;
}

/** Todas as palavras precisam aparecer no nome, número ou coleção. */
export function combinaBusca(carta, busca) {
  const palavras = normalizar(busca).split(' ').filter(Boolean);
  if (!palavras.length) return true;
  const alvo = normalizar(`${carta.nome} ${carta.numero} ${carta.colecao} ${carta.carta}`);
  return palavras.every((p) => alvo.includes(p));
}

export function filtrar(cartas, { busca = '', colecao = '', estado = '', idioma = '' } = {}) {
  return cartas.filter(
    (c) =>
      (!colecao || chaveColecao(c) === colecao) &&
      (!estado || c.estado === estado) &&
      (!idioma || c.idioma === idioma) &&
      combinaBusca(c, busca),
  );
}

export function ordenar(cartas, criterio) {
  const comparar = Object.hasOwn(ORDENS, criterio) ? ORDENS[criterio] : ORDENS.recentes;
  return [...cartas].sort(comparar);
}

export const chaveColecao = (carta) => carta.colecaoId || carta.colecao;

/** Coleções presentes na vitrine, em ordem alfabética: [{valor, nome}]. */
export function colecoesDe(cartas) {
  const mapa = new Map(cartas.filter(chaveColecao).map((c) => [chaveColecao(c), c.colecao || c.colecaoId]));
  return [...mapa].map(([valor, nome]) => ({ valor, nome })).sort((a, b) => colacao.compare(a.nome, b.nome));
}
