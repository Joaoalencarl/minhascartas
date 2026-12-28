// Dinheiro sempre em centavos inteiros.

export const PRECO_MAXIMO = 99_999_999; // R$ 999.999,99

export function numeroBR(centavos) {
  const negativo = centavos < 0;
  const absoluto = Math.abs(Math.round(centavos));
  const reais = String(Math.floor(absoluto / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negativo ? '-' : ''}${reais},${String(absoluto % 100).padStart(2, '0')}`;
}

export function formatarBRL(centavos) {
  return `R$ ${numeroBR(centavos)}`;
}

/**
 * Interpreta um preço digitado e devolve centavos, ou null se não der para entender.
 * Aceita "1450", "1.450", "1450,5", "1.450,00", "R$ 12,90" e "12.90".
 */
export function interpretarPreco(texto) {
  const limpo = String(texto ?? '').replace(/r\$/i, '').replace(/\s/g, '');
  let partes;
  if (/^\d+(,\d{1,2})?$/.test(limpo) || /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(limpo)) {
    partes = limpo.replace(/\./g, '').split(',');
  } else if (/^\d+\.\d{1,2}$/.test(limpo)) {
    partes = limpo.split('.');
  } else {
    return null;
  }
  const centavos = Number(partes[0]) * 100 + Number((partes[1] ?? '').padEnd(2, '0'));
  return centavos <= PRECO_MAXIMO ? centavos : null;
}

export function aplicarPercentual(centavos, percentual) {
  return Math.round((centavos * percentual) / 100);
}
