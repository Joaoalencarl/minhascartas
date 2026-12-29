// Decklist colada pelo vendedor: texto do Pokémon TCG Live ou do Limitless.
import { ORIGEM_IMAGENS } from './config.js';
import { normalizar } from './texto.js';

export const LINHAS_MAXIMAS = 80;

const CODIGO = String.raw`([A-Z][A-Z0-9]{1,4}(?:-[A-Z]{2,3})?)\s+([A-Z]{0,5}\d{1,3}[a-z]?)`;
const LINHA = new RegExp(String.raw`^(\d{1,2})\s*[xX]?\s+(\S.*?)(?:\s+${CODIGO})?(?:\s+PH)?$`);
// "Pokémon: 8", "Treinador (30)", "Total Cards: 60"
const TITULO = /^(#|=|-)|^(pokemon|trainers?|treinador(es)?|energy|energies|energias?|total( de)?( cards| cartas)?)\b\W*\d*\W*$/;

const ENERGIAS = [
  ['Energia de Grama', '{g}|grass|(de )?(grama|planta)'],
  ['Energia de Fogo', '{r}|fire|(de )?fogo'],
  ['Energia de Água', '{w}|water|(de )?agua'],
  ['Energia de Raios', '{l}|lightning|(de )?raios?'],
  ['Energia Psíquica', '{p}|psychic|psiquica'],
  ['Energia de Luta', '{f}|fighting|(de )?luta(dor)?'],
  ['Energia de Escuridão', '{d}|darkness|(de )?(escuridao|noturna)'],
  ['Energia de Metal', '{m}|metal|(de )?metal'],
].map(([nome, tipos], i) => ({
  nome,
  padrao: new RegExp(`^(basic )?(${tipos}) energy( energy)?$|^energia (basica )?(${tipos})( basica)?$`.replace(/[{}]/g, '\\$&')),
  // O catálogo não tem a imagem das energias avulsas (SVE, MEE): valem as de Realeza Absoluta, na mesma ordem.
  imagem: `${ORIGEM_IMAGENS}pt/swsh/swsh12.5/${152 + i}`,
}));

/** {nome, imagem} se for uma energia básica, em português ou inglês; senão, null. */
export function energiaBasica(nome) {
  const limpo = normalizar(nome);
  const achada = ENERGIAS.find((e) => e.padrao.test(limpo));
  return achada ? { nome: achada.nome, imagem: achada.imagem } : null;
}

/** {linhas: [{quantidade, nome, codigo}], ignoradas: [texto]}. `codigo` é "OBF 125" ou ''. */
export function lerDecklist(texto) {
  const linhas = [];
  const ignoradas = [];
  for (const bruta of String(texto ?? '').split(/\r?\n/)) {
    const limpa = bruta.replace(/^\s*[*•]\s*/, '').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!limpa || TITULO.test(normalizar(limpa))) continue;
    const [, quantidade, nome, colecao, numero] = LINHA.exec(limpa) ?? [];
    if (!Number(quantidade)) ignoradas.push(limpa);
    else linhas.push({ quantidade: Number(quantidade), nome: nome.slice(0, 100), codigo: colecao ? `${colecao} ${numero}` : '' });
  }
  return { linhas: linhas.slice(0, LINHAS_MAXIMAS), ignoradas: [...ignoradas, ...linhas.slice(LINHAS_MAXIMAS).map((l) => l.nome)] };
}

/** O caminho de volta, para editar um deck salvo. */
export const escreverDecklist = (lista) => lista.map(({ quantidade, nome, codigo }) => [quantidade, nome, codigo].filter(Boolean).join(' ')).join('\n');

/** A carta que ilustra o deck: a primeira forte (ex, V, GX...) ou, sem ela, a primeira com imagem. */
export function capaSugerida(lista) {
  const comImagem = lista.filter((l) => l.imagem);
  return (comImagem.find((l) => /(\b|-)(ex|gx|v|vmax|vstar|v-astro|break)$/i.test(l.nome)) ?? comImagem[0])?.imagem ?? '';
}
