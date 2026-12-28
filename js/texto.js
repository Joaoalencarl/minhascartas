/** Minúsculas, sem acento e com espaços simples: para comparar textos digitados. */
export function normalizar(valor) {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[’‘`´]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function plural(n, um, varios) {
  return `${n} ${n === 1 ? um : varios}`;
}
