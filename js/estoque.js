// Mudanças no cartas.json, sempre por id e sem tocar nas outras entradas (nem nas que este código não entende).

function abrir(json) {
  if (json === null) return { versao: 1, cartas: [] };
  if (!Array.isArray(json?.cartas)) throw new Error('O arquivo de cartas está em formato inesperado. Nada foi alterado.');
  return json;
}

/** Inclui a carta ou substitui a de mesmo id, preservando a data de criação. */
export function salvarCarta(json, carta) {
  const arquivo = abrir(json);
  const existente = arquivo.cartas.find((c) => c?.id === carta.id);
  const cartas = existente
    ? arquivo.cartas.map((c) => (c === existente ? { ...c, ...carta, criadoEm: c.criadoEm || carta.criadoEm } : c))
    : [...arquivo.cartas, carta];
  return { ...arquivo, cartas };
}

export function marcarVendida(json, id, agora) {
  const arquivo = abrir(json);
  return { ...arquivo, cartas: arquivo.cartas.map((c) => (c?.id === id ? { ...c, quantidade: 0, atualizadoEm: agora } : c)) };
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
