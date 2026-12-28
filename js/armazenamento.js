import { PREFIXO } from './config.js';

/** localStorage em JSON, com prefixo, que nunca lança (modo privado, cota cheia, JSON corrompido). */
export function criarArmazenamento(storage = globalThis.localStorage) {
  return {
    ler(chave) {
      try {
        return JSON.parse(storage.getItem(PREFIXO + chave));
      } catch {
        return null;
      }
    },
    gravar(chave, valor) {
      try {
        storage.setItem(PREFIXO + chave, JSON.stringify(valor));
        return true;
      } catch {
        return false;
      }
    },
    apagar(chave) {
      try {
        storage.removeItem(PREFIXO + chave);
      } catch {
        // Sem armazenamento não há o que apagar.
      }
    },
  };
}
