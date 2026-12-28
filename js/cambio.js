import { API_CAMBIO } from './config.js';

const VALIDADE = 12 * 60 * 60 * 1000;
const plausivel = (v) => Number.isFinite(v) && v > 1 && v < 50;

/** Reais por euro, ou null se não der para saber. Guarda por 12 h. */
export async function euroEmReais({ armazenamento, fetch: buscar = (...a) => globalThis.fetch(...a), agora = Date.now }) {
  const salvo = armazenamento.ler('cambio');
  if (plausivel(salvo?.valor) && agora() - salvo.em >= 0 && agora() - salvo.em < VALIDADE) return salvo.valor;
  try {
    const resposta = await buscar(API_CAMBIO);
    const valor = Number((await resposta.json())?.EURBRL?.bid);
    if (!resposta.ok || !plausivel(valor)) return null;
    armazenamento.gravar('cambio', { valor, em: agora() });
    return valor;
  } catch {
    return null;
  }
}

export const converterParaCentavos = (eur, reaisPorEuro) => (eur && reaisPorEuro ? Math.max(1, Math.round(eur * reaisPorEuro * 100)) : null);
