// Interpreta o que o vendedor digita na busca do catálogo.

/** "006" → "6", "tg05" → "TG5". Serve só para comparar números de carta. */
export function normalizarNumero(numero) {
  return String(numero ?? '').trim().toUpperCase().replace(/^([A-Z]*)0+(?=\d)/, '$1');
}

const NUMERO = '[a-z]{0,5}\\d{1,4}[a-z]?';

/**
 * "charizard" → {nome}; "charizard 199" → {nome, numero};
 * "199/165" → {numero, total}; "charizard 199/165" → {nome, numero, total};
 * "sv03.5-199" → {id}.
 */
export function interpretarBusca(texto) {
  const limpo = String(texto ?? '').replace(/\s+/g, ' ').trim();
  const vazia = { id: '', nome: '', numero: '', total: null };
  if (!limpo) return { ...vazia, tipo: 'vazia' };

  const impresso = limpo.match(new RegExp(`^(?:(.+?)\\s+)?#?(${NUMERO})\\s*/\\s*[a-z]{0,5}(\\d{1,4})$`, 'i'));
  if (impresso) {
    return { ...vazia, tipo: 'impresso', nome: impresso[1] ?? '', numero: impresso[2], total: Number(impresso[3]) };
  }
  // Códigos têm ponto ou dígito antes do hífen; "Ho-Oh" e "Mewtwo-GX" continuam sendo nomes.
  if (/^(?=[a-z.]*\d)[a-z0-9.]+-[a-z]{0,5}\d{1,4}[a-z]?$/i.test(limpo)) return { ...vazia, tipo: 'id', id: limpo };

  const nomeNumero = limpo.match(new RegExp(`^(.*\\p{L}.*?)\\s+#?(${NUMERO})$`, 'iu'));
  if (nomeNumero) return { ...vazia, tipo: 'nome', nome: nomeNumero[1], numero: nomeNumero[2] };
  if (/^#?\d{1,4}$/.test(limpo)) return { ...vazia, tipo: 'so_numero', numero: limpo.replace('#', '') };
  return { ...vazia, tipo: 'nome', nome: limpo };
}
