// Mudanças no cartas.json, sempre por id e sem tocar nas outras entradas (nem nas que este código não entende).
import { ehDeck, QUANTIDADE_MAXIMA, resumoVersao, validarCarta } from './dominio.js';
import { ErroMescla, mudancasDe } from './mescla.js';

const ROTULOS = { nome: 'o nome', lista: 'a decklist', idioma: 'o idioma', acabamento: 'o acabamento', estado: 'o estado', precoCentavos: 'o preço', quantidade: 'a quantidade', observacao: 'a observação', imagem: 'a imagem' };

function abrir(json) {
  if (json === null) return { versao: 1, cartas: [] };
  if (!Array.isArray(json?.cartas)) throw new Error('O arquivo de cartas está em formato inesperado. Nada foi alterado.');
  return json;
}

function achar(arquivo, id, nome) {
  const carta = arquivo.cartas.find((c) => c?.id === id);
  if (!carta) throw new ErroMescla(`Nada foi salvo: ${nome} não está mais no estoque. Ela foi excluída em outro aparelho.`);
  return carta;
}

/**
 * Inclui uma carta nova. Se ela já estiver lá, é porque uma tentativa anterior gravou e a resposta
 * se perdeu: aplica só o que mudou desde essa tentativa.
 */
export function incluirCarta(json, carta, tentativaAnterior = carta) {
  const arquivo = abrir(json);
  if (arquivo.cartas.some((c) => c?.id === carta.id)) return editarCarta(json, tentativaAnterior, carta);
  return { ...arquivo, cartas: [...arquivo.cartas, carta] };
}

/** Aplica só os campos que o vendedor mudou desde `base`, a cópia que ele abriu. */
export function editarCarta(json, base, editada) {
  const arquivo = abrir(json);
  const existente = achar(arquivo, base.id, base.nome);
  const atual = validarCarta(existente) ?? existente;
  const mudancas = mudancasDe(ROTULOS, { base, editado: editada, atual }, 'Seus dados continuam aqui; anote-os e reabra a carta no Estoque para ver a versão atual.');
  if (!Object.keys(mudancas).length) return json;
  return { ...arquivo, cartas: arquivo.cartas.map((c) => (c === existente ? { ...c, ...mudancas, atualizadoEm: editada.atualizadoEm } : c)) };
}

/** O registro de uma venda: o que foi, por quanto e quando. */
export const vendaDe = (carta, vendidaEm) => ({
  cartaId: carta.id,
  ...(ehDeck(carta) && { tipo: 'deck' }),
  nome: carta.nome,
  numero: carta.numero ?? '',
  versao: resumoVersao(carta),
  imagem: carta.imagem ?? '',
  precoCentavos: carta.precoCentavos,
  vendidaEm,
});

/** Tira uma unidade do estoque e registra a venda, na mesma gravação: uma coisa nunca fica sem a outra. */
export function venderUnidade(json, carta, agora) {
  const novo = somarUnidades(json, carta, -1, agora);
  if (novo === json) return json;
  return { ...novo, vendas: [...(json.vendas ?? []), vendaDe(achar(json, carta.id, carta.nome), agora)] };
}

/** Apaga o registro e devolve a unidade ao estoque, se a carta ainda estiver lá. Já desfeita, não muda nada. */
export function desfazerVenda(json, { cartaId, nome, vendidaEm }, agora) {
  const arquivo = abrir(json);
  const vendas = arquivo.vendas ?? [];
  const i = vendas.findIndex((v) => v?.cartaId === cartaId && v.vendidaEm === vendidaEm);
  if (i < 0) return json;
  const existe = arquivo.cartas.some((c) => c?.id === cartaId);
  return { ...(existe ? somarUnidades(json, { id: cartaId, nome }, 1, agora) : arquivo), vendas: vendas.toSpliced(i, 1) };
}

/** Soma ou tira unidades contando a partir do estoque atual, que pode ter mudado em outro aparelho. */
export function somarUnidades(json, { id, nome }, delta, agora) {
  const arquivo = abrir(json);
  const atual = achar(arquivo, id, nome);
  if (atual.atualizadoEm === agora) return json; // esta mesma venda já foi gravada e só a resposta se perdeu
  const quantidade = atual.quantidade + delta;
  if (quantidade < 0) throw new ErroMescla(`Nada foi salvo: ${nome} já está vendida.`);
  if (quantidade > QUANTIDADE_MAXIMA) throw new ErroMescla(`Nada foi salvo: o limite é de ${QUANTIDADE_MAXIMA} unidades.`);
  return { ...arquivo, cartas: arquivo.cartas.map((c) => (c?.id === id ? { ...c, quantidade, atualizadoEm: agora } : c)) };
}

export function excluirCarta(json, id) {
  const arquivo = abrir(json);
  return { ...arquivo, cartas: arquivo.cartas.filter((c) => c?.id !== id) };
}

/** Totais mostrados no topo do estoque. */
export function resumir(cartas) {
  return cartas.reduce(
    (r, c) => ({
      anuncios: r.anuncios + (c.quantidade > 0 ? 1 : 0),
      unidades: r.unidades + c.quantidade,
      vendidas: r.vendidas + (c.quantidade === 0 ? 1 : 0),
      centavos: r.centavos + c.quantidade * c.precoCentavos,
    }),
    { anuncios: 0, unidades: 0, vendidas: 0, centavos: 0 },
  );
}
