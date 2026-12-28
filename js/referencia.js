// Tabela de referência de preço por estado, de NM para baixo.
import { aplicarPercentual, formatarBRL } from './dinheiro.js';
import { ESTADOS, IDIOMAS } from './dominio.js';

const valido = (v) => Number.isInteger(v) && v > 0;

/** O anúncio mais barato entre os que passam em `filtro`, ou undefined. */
const maisBarato = (skus, filtro) =>
  skus.filter((s) => valido(s.menorCentavos) && filtro(s)).reduce((menor, s) => (menor && menor.menorCentavos <= s.menorCentavos ? menor : s), undefined);

/**
 * De onde sai o NM de referência: {origem, centavos, ...detalhes}, ou null se não houver nada.
 * O preço de mercado "ask" nunca entra: ele é o menor anúncio de QUALQUER estado, muitas vezes o danificado.
 */
export function nmDeReferencia({ resultado, idioma, acabamento, percentuais, estimativaCentavos, nmManualCentavos }) {
  if (valido(nmManualCentavos)) return { origem: 'manual', centavos: nmManualCentavos };

  const skus = resultado?.skus ?? [];
  const daVersao = skus.filter((s) => s.idioma === idioma && s.acabamento === acabamento);
  for (const { sigla, jornada } of ESTADOS) {
    const anuncio = maisBarato(daVersao, (s) => s.condicao === jornada);
    if (!anuncio) continue;
    if (sigla === 'NM') return { origem: 'anuncio', centavos: anuncio.menorCentavos };
    return { origem: 'outro_estado', centavos: Math.round((anuncio.menorCentavos * 100) / percentuais[sigla]), estado: sigla };
  }

  const nms = skus.filter((s) => s.condicao === 'near_mint');
  const outroAcabamento = maisBarato(nms, (s) => s.idioma === idioma);
  if (outroAcabamento) return { origem: 'outro_acabamento', centavos: outroAcabamento.menorCentavos };
  const outroIdioma = maisBarato(nms, (s) => s.acabamento === acabamento) ?? maisBarato(nms, () => true);
  if (outroIdioma) {
    return { origem: 'outro_idioma', centavos: outroIdioma.menorCentavos, idioma: outroIdioma.idioma, mesmoAcabamento: outroIdioma.acabamento === acabamento };
  }

  const mercado = resultado?.mercado;
  if (mercado?.tipo === 'reference' && valido(mercado.centavos)) return { origem: 'ultima_venda', centavos: mercado.centavos };
  return valido(estimativaCentavos) ? { origem: 'estimativa', centavos: estimativaCentavos } : null;
}

/**
 * Uma linha por estado: {estado, centavos, fonte}, fonte 'jornada'|'calculado'|'estimativa'|null.
 * O NM digitado pelo vendedor manda: com ele a tabela inteira é recalculada, sem anúncios.
 *
 * A tabela nunca sobe de NM para D. Anúncio mais caro que o estado melhor é descartado e vem em
 * `anuncioDescartado`; cálculo acima do estado melhor é cortado nele e vem com `limitado`.
 */
export function montarTabela(entrada) {
  const { resultado, idioma, acabamento, percentuais } = entrada;
  const nm = nmDeReferencia(entrada);
  const skus = nm?.origem === 'manual' ? [] : (resultado?.skus ?? []);
  let teto = Infinity; // preço do estado imediatamente melhor
  const linhas = ESTADOS.map(({ sigla, jornada }) => {
    const anuncio = maisBarato(skus, (s) => s.condicao === jornada && s.idioma === idioma && s.acabamento === acabamento)?.menorCentavos;
    if (anuncio <= teto) {
      teto = anuncio;
      return { estado: sigla, centavos: anuncio, fonte: 'jornada' };
    }
    if (!nm) return { estado: sigla, centavos: null, fonte: null };
    const calculado = Math.max(1, aplicarPercentual(nm.centavos, percentuais[sigla]));
    const limitado = calculado > teto;
    teto = Math.min(calculado, teto);
    return {
      estado: sigla,
      centavos: teto,
      fonte: nm.origem === 'estimativa' ? 'estimativa' : 'calculado',
      ...(limitado && { limitado }),
      ...(anuncio && { anuncioDescartado: anuncio }),
    };
  });
  return { nm, linhas };
}

function descreverNm(nm) {
  switch (nm.origem) {
    case 'manual': return 'Calculado com o preço que você digitou';
    case 'outro_estado': return `Calculado a partir do anúncio ${nm.estado}`;
    case 'outro_acabamento': return 'Anúncio NM de outro acabamento';
    case 'outro_idioma': return `Anúncio NM em ${IDIOMAS[nm.idioma]?.toLowerCase() ?? 'outro idioma'}${nm.mesmoAcabamento ? '' : ', outro acabamento'}`;
    case 'ultima_venda': return 'Última venda, estado não informado';
    default: return 'Estimativa internacional';
  }
}

/** Texto que diz ao vendedor de onde veio o preço da linha. */
export function descreverFonte({ estado, fonte, limitado, anuncioDescartado }, nm, percentuais) {
  if (!fonte) return '';
  if (fonte === 'jornada') return 'Menor anúncio na Jornada Games';
  const conta = limitado ? 'igual ao estado acima' : `${percentuais[estado]}% do NM`;
  const texto = estado === 'NM' ? descreverNm(nm) : `${fonte === 'estimativa' ? 'Estimativa' : 'Calculado'}, ${conta}`;
  return anuncioDescartado ? `${texto} (anúncio a ${formatarBRL(anuncioDescartado)})` : texto;
}
