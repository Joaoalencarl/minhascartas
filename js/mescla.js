// Junta uma edição feita sobre uma cópia antiga com a versão que está no GitHub agora.

/** A gravação foi recusada para não passar por cima do que outro aparelho mudou. */
export class ErroMescla extends Error {}

const igual = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b); // a lista do deck é um array

/**
 * Só o que o vendedor mudou, campo a campo: {campo: valor novo}.
 * `base` é a cópia que ele abriu, `editado` o que está no formulário e `atual` a versão do GitHub.
 * Se um mesmo campo mudou dos dois lados para valores diferentes, lança ErroMescla.
 */
export function mudancasDe(rotulos, { base, editado, atual }, comoResolver) {
  const mudados = Object.keys(rotulos).filter((c) => !igual(editado[c], base[c]));
  const disputados = mudados.filter((c) => !igual(atual[c], base[c]) && !igual(atual[c], editado[c]));
  if (disputados.length) {
    const nomes = new Intl.ListFormat('pt-BR').format(disputados.map((c) => rotulos[c]));
    throw new ErroMescla(`Nada foi salvo: outro aparelho também mudou ${nomes}. ${comoResolver}`);
  }
  return Object.fromEntries(mudados.filter((c) => !igual(atual[c], editado[c])).map((c) => [c, editado[c]]));
}
