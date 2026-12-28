export const CARTA = {
  id: 'a1', carta: 'sv03.5-199', nome: 'Charizard ex', numero: '199/165', colecao: '151', colecaoId: 'sv03.5',
  raridade: 'Ilustração Rara Especial', imagem: 'https://assets.tcgdex.net/pt/sv/sv03.5/199', idioma: 'PT', acabamento: 'holo',
  estado: 'NM', precoCentavos: 145000, quantidade: 1, observacao: '', criadoEm: '2026-12-01T00:00:00.000Z', atualizadoEm: '2026-12-01T00:00:00.000Z',
};
export const PIKACHU = { ...CARTA, id: 'b2', carta: 'sv03.5-025', nome: 'Pikachu', numero: '025/165', acabamento: 'normal', estado: 'SP', idioma: 'EN', precoCentavos: 1250, quantidade: 3, criadoEm: '2026-12-02T00:00:00.000Z' };
export const ADAMO = { ...CARTA, id: 'c3', carta: 'swsh10-199', nome: 'Ádamo', numero: '199/189', colecao: 'Estrelas Radiantes', colecaoId: 'swsh10', precoCentavos: 2990, estado: 'MP', criadoEm: '2026-12-03T00:00:00.000Z' };

export const resposta = (status, corpo, headers = {}) => new Response(status === 204 ? null : JSON.stringify(corpo), { status, headers });

/** fetch simulado: `rotas(url, opcoes)` devolve a Response; guarda as chamadas. */
export function fetchFalso(rotas) {
  const chamadas = [];
  const falso = async (url, opcoes = {}) => {
    chamadas.push({ url: String(url), metodo: opcoes.method ?? 'GET', corpo: opcoes.body && JSON.parse(opcoes.body), opcoes });
    opcoes.signal?.throwIfAborted();
    return rotas(new URL(url), opcoes, chamadas.length);
  };
  return Object.assign(falso, { chamadas });
}

export function memoria() {
  const mapa = new Map();
  return { mapa, getItem: (k) => mapa.get(k) ?? null, setItem: (k, v) => mapa.set(k, String(v)), removeItem: (k) => mapa.delete(k) };
}
