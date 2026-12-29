// Carrinho: lista de {id, quantidade, precoCentavos, nome}. Funções puras; o estoque manda.
// Preço e nome guardados servem só para perceber mudanças desde a última visita.
import { formatarBRL } from './dinheiro.js';
import { ehDeck } from './dominio.js';
import { plural } from './texto.js';

const MAXIMO_ITENS = 500;
/** Espaço rígido: no aviso corrido, "R$" não pode ficar sozinho no fim da linha. */
const precoSemQuebra = (centavos) => formatarBRL(centavos).replace(' ', '\u00a0');

export function validarCarrinho(bruto) {
  if (!Array.isArray(bruto)) return [];
  const vistos = new Set();
  return bruto
    .filter((i) => {
      const valido =
        i && typeof i.id === 'string' && i.id && Number.isInteger(i.quantidade) && i.quantidade > 0 &&
        Number.isInteger(i.precoCentavos) && typeof i.nome === 'string' && !vistos.has(i.id);
      if (valido) vistos.add(i.id);
      return valido;
    })
    .slice(0, MAXIMO_ITENS)
    .map(({ id, quantidade, precoCentavos, nome }) => ({ id, quantidade, precoCentavos, nome }));
}

export function quantidadeNoCarrinho(itens, id) {
  return itens.find((i) => i.id === id)?.quantidade ?? 0;
}

/** Define a quantidade respeitando o estoque; zero remove. */
export function definirQuantidade(itens, carta, quantidade) {
  const nova = Math.min(quantidade, carta.quantidade);
  if (nova <= 0) return remover(itens, carta.id);
  const item = { id: carta.id, quantidade: nova, precoCentavos: carta.precoCentavos, nome: carta.nome };
  return itens.some((i) => i.id === carta.id) ? itens.map((i) => (i.id === carta.id ? item : i)) : [...itens, item];
}

export function adicionar(itens, carta) {
  return definirQuantidade(itens, carta, quantidadeNoCarrinho(itens, carta.id) + 1);
}

export function remover(itens, id) {
  return itens.filter((i) => i.id !== id);
}

/** Corrige o carrinho conforme o estoque atual e explica cada mudança. */
export function reconciliar(itens, cartas) {
  const estoque = new Map(cartas.map((c) => [c.id, c]));
  const avisos = [];
  const corrigidos = [];
  for (const item of itens) {
    const carta = estoque.get(item.id);
    if (!carta || carta.quantidade < 1) {
      avisos.push(`${item.nome} não está mais disponível e saiu do carrinho.`);
      continue;
    }
    if (carta.precoCentavos !== item.precoCentavos) {
      avisos.push(`${carta.nome} mudou de ${precoSemQuebra(item.precoCentavos)} para ${precoSemQuebra(carta.precoCentavos)}.`);
    }
    if (item.quantidade > carta.quantidade) {
      avisos.push(`${carta.nome}: ${carta.quantidade === 1 ? 'só há 1 unidade' : `só há ${carta.quantidade} unidades`}.`);
    }
    corrigidos.push({
      id: carta.id,
      quantidade: Math.min(item.quantidade, carta.quantidade),
      precoCentavos: carta.precoCentavos,
      nome: carta.nome,
    });
  }
  return { itens: corrigidos, avisos };
}

/** Junta cada item com a carta do estoque. Use depois de reconciliar. */
export function linhas(itens, cartas) {
  const estoque = new Map(cartas.map((c) => [c.id, c]));
  return itens.filter((i) => estoque.has(i.id)).map((i) => ({ carta: estoque.get(i.id), quantidade: i.quantidade }));
}

export function totais(linhasDoCarrinho) {
  return linhasDoCarrinho.reduce(
    (t, { carta, quantidade }) => ({
      quantidade: t.quantidade + quantidade,
      centavos: t.centavos + carta.precoCentavos * quantidade,
    }),
    { quantidade: 0, centavos: 0 },
  );
}

export const contarCartas = (n) => plural(n, 'carta', 'cartas');

/** "3 cartas", "1 deck" ou "3 cartas e 1 deck". */
export function contarItens(linhasDoCarrinho) {
  const decks = totais(linhasDoCarrinho.filter((l) => ehDeck(l.carta))).quantidade;
  const avulsas = totais(linhasDoCarrinho).quantidade - decks;
  if (!decks) return contarCartas(avulsas);
  return [avulsas && contarCartas(avulsas), plural(decks, 'deck', 'decks')].filter(Boolean).join(' e ');
}
