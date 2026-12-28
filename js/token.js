const CRIAR = 'Crie um em GitHub → Settings → Developer settings → Fine-grained tokens, só para o repositório minhascartas, com Contents e Actions em Read and write.';

/** Aceita só token fine-grained; o clássico valeria para todos os repositórios da conta. */
export function validarToken(token) {
  if (/^gh[a-z]_|^[0-9a-f]{40}$/i.test(token)) {
    throw new Error(`Este token é do tipo clássico e daria acesso a todos os seus repositórios. ${CRIAR}`);
  }
  if (!/^github_pat_[A-Za-z0-9_]{20,244}$/.test(token)) throw new Error('Cole o token do GitHub inteiro. Ele começa com github_pat_.');
  return token;
}
