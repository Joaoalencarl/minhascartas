import { contarItens, totais } from './carrinho.js';
import { formatarBRL } from './dinheiro.js';
import { ehDeck, resumoVersao } from './dominio.js';

const LIMITE_URL = 6000; // acima disso alguns aparelhos cortam o texto

// encodeURIComponent lança com um emoji cortado ao meio.
const semSubstitutosSoltos = (t) => t.replace(/\p{Surrogate}/gu, '\uFFFD');

/** Devolve só dígitos com 55 na frente, '' se vazio, ou null se não parecer um número brasileiro. */
export function normalizarWhatsapp(texto) {
  if (!String(texto ?? '').trim()) return '';
  if (/[^\d\s()+.\-]/.test(texto)) return null;
  let digitos = String(texto).replace(/\D/g, '').replace(/^0+/, '');
  if (digitos.length === 10 || digitos.length === 11) digitos = `55${digitos}`;
  // 55 + DDD (sem zero) + celular com 9 ou fixo (WhatsApp Business aceita fixo).
  return /^55[1-9][1-9](9\d{8}|[2-9]\d{7})$/.test(digitos) ? digitos : null;
}

export function formatarWhatsapp(digitos) {
  const partes = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(digitos ?? '');
  return partes ? `(${partes[1]}) ${partes[2]}-${partes[3]}` : '';
}

function descrever({ carta, quantidade }, compacta) {
  const numero = carta.numero ? ` (${carta.numero})` : '';
  const preco = `${formatarBRL(carta.precoCentavos)}${quantidade > 1 ? ' cada' : ''}`;
  if (ehDeck(carta)) return `${quantidade}x ${carta.nome}${compacta ? ' · ' : '\n   '}${resumoVersao(carta)} · ${preco}`;
  if (compacta) return `${quantidade}x ${carta.nome}${numero} ${carta.idioma} ${carta.estado} ${preco}`;
  const colecao = carta.colecao ? ` · ${carta.colecao}` : '';
  return `${quantidade}x ${carta.nome}${numero}${colecao}\n   ${resumoVersao(carta)} · ${preco}`;
}

export function montarMensagem(nomeLoja, linhas, { compacta = false, maximo = Infinity, propostaCentavos = null, recado = '' } = {}) {
  const { centavos } = totais(linhas);
  const itens = linhas.slice(0, maximo).map((l) => descrever(l, compacta));
  const restantes = linhas.slice(maximo);
  if (restantes.length) itens.push(`… e mais ${contarItens(restantes)} que envio na conversa`);
  return [
    `Olá! Vi sua loja ${nomeLoja} e tenho interesse ${linhas.some((l) => ehDeck(l.carta)) ? 'nestes itens' : 'nestas cartas'}:`,
    '',
    ...itens,
    '',
    `Total: ${formatarBRL(centavos)} (${contarItens(linhas)})`,
    ...(propostaCentavos ? [`Minha proposta: ${formatarBRL(propostaCentavos)}`] : []),
    ...(recado ? [`Recado: ${recado}`] : []),
    'Podemos negociar?',
  ].join('\n');
}

function conversa(loja, texto) {
  const numero = normalizarWhatsapp(loja.whatsapp);
  return numero ? `https://wa.me/${numero}?text=${encodeURIComponent(semSubstitutosSoltos(texto))}` : null;
}

/** Link para tirar uma dúvida sobre uma carta, ou null sem WhatsApp válido. */
export function urlPergunta(loja, carta, endereco) {
  return conversa(loja, [
    `Olá! Vi sua loja ${loja.nome} e tenho uma pergunta sobre ${ehDeck(carta) ? 'este deck' : 'esta carta'}:`,
    '',
    descrever({ carta, quantidade: 1 }),
    '',
    endereco,
  ].join('\n'));
}

/** Link da conversa, ou null sem WhatsApp válido ou carrinho vazio. Carrinhos enormes viram uma lista resumida. */
export function urlWhatsapp(loja, linhas, pedido = {}) {
  if (!linhas.length || !normalizarWhatsapp(loja.whatsapp)) return null;
  const montar = (opcoes) => conversa(loja, montarMensagem(loja.nome, linhas, { ...pedido, ...opcoes }));
  let url = montar({});
  if (url.length > LIMITE_URL) url = montar({ compacta: true });
  for (let maximo = linhas.length - 1; url.length > LIMITE_URL && maximo > 0; maximo--) url = montar({ compacta: true, maximo });
  return url;
}
