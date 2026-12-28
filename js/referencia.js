// Tabela de referência de preço por estado, de NM para baixo.
import { aplicarPercentual } from './dinheiro.js';
import { ESTADOS } from './dominio.js';

const valido = (v) => Number.isInteger(v) && v > 0;

function menorAnuncio(skus, condicao, idioma, acabamento) {
  const precos = skus
    .filter((s) => s.condicao === condicao && s.idioma === idioma && (!acabamento || s.acabamento === acabamento))
    .map((s) => s.menorCentavos)
    .filter(valido);
  return precos.length ? Math.min(...precos) : null;
}

/** De onde sai o NM: {origem, centavos}, ou null se não houver nenhuma referência. */
export function nmDeReferencia({ resultado, idioma, acabamento, estimativaCentavos, nmManualCentavos }) {
  const skus = resultado?.skus ?? [];
  const candidatos = [
    ['manual', nmManualCentavos],
    ['anuncio', menorAnuncio(skus, 'near_mint', idioma, acabamento)],
    ['outro_acabamento', menorAnuncio(skus, 'near_mint', idioma)],
    ['mercado', resultado?.mercado?.centavos],
    ['estimativa', estimativaCentavos],
  ];
  const achado = candidatos.find(([, centavos]) => valido(centavos));
  return achado ? { origem: achado[0], centavos: achado[1] } : null;
}

/**
 * Uma linha por estado: {estado, centavos, fonte}, fonte 'jornada'|'calculado'|'estimativa'|null.
 * O NM digitado pelo vendedor manda: com ele a tabela inteira é recalculada, sem anúncios.
 */
export function montarTabela(entrada) {
  const { resultado, idioma, acabamento, percentuais } = entrada;
  const nm = nmDeReferencia(entrada);
  const skus = nm?.origem === 'manual' ? [] : (resultado?.skus ?? []);
  const linhas = ESTADOS.map(({ sigla, jornada }) => {
    const anuncio = menorAnuncio(skus, jornada, idioma, acabamento);
    if (anuncio) return { estado: sigla, centavos: anuncio, fonte: 'jornada' };
    if (!nm) return { estado: sigla, centavos: null, fonte: null };
    return {
      estado: sigla,
      centavos: Math.max(1, aplicarPercentual(nm.centavos, percentuais[sigla])),
      fonte: nm.origem === 'estimativa' ? 'estimativa' : 'calculado',
    };
  });
  return { nm, linhas };
}
