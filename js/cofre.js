// Cofre do token: PBKDF2-SHA-256 + AES-GCM. O texto claro nunca vai para o armazenamento.
import { base64ParaBytes, bytesParaBase64 } from './base64.js';

export const ITERACOES = 600_000;
const ITERACOES_MAXIMAS = 5_000_000;
export const SENHA_MINIMA = 10;

export class SenhaIncorreta extends Error {
  constructor() {
    super('Senha incorreta.');
    this.name = 'SenhaIncorreta';
  }
}

async function derivarChave(senha, sal, iteracoes) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteracoes },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function cifrar(segredo, senha) {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const chave = await derivarChave(senha, sal, ITERACOES);
  const dados = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, new TextEncoder().encode(segredo));
  return {
    v: 1,
    iteracoes: ITERACOES,
    sal: bytesParaBase64(sal),
    iv: bytesParaBase64(iv),
    dados: bytesParaBase64(new Uint8Array(dados)),
  };
}

export function cofreValido(cofre) {
  return (
    cofre?.v === 1 &&
    Number.isInteger(cofre.iteracoes) && cofre.iteracoes >= ITERACOES && cofre.iteracoes <= ITERACOES_MAXIMAS &&
    [cofre.sal, cofre.iv, cofre.dados].every((v) => typeof v === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(v))
  );
}

/** Devolve o segredo ou lança SenhaIncorreta. O AES-GCM autentica: dado adulterado também falha aqui. */
export async function decifrar(cofre, senha) {
  if (!cofreValido(cofre)) throw new Error('O acesso salvo neste aparelho está danificado. Configure de novo.');
  const chave = await derivarChave(senha, base64ParaBytes(cofre.sal), cofre.iteracoes);
  try {
    const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: base64ParaBytes(cofre.iv) }, chave, base64ParaBytes(cofre.dados));
    return new TextDecoder().decode(claro);
  } catch {
    throw new SenhaIncorreta();
  }
}
