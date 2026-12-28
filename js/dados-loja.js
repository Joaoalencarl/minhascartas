// Mudanças no loja.json, campo a campo.
import { ESTADOS, LOJA_PADRAO, validarLoja } from './dominio.js';
import { mudancasDe } from './mescla.js';

const PERCENTUAIS = Object.fromEntries(ESTADOS.map(({ sigla }) => [sigla, `o percentual de ${sigla}`]));
const ROTULOS = { nome: 'o nome', whatsapp: 'o WhatsApp', descricao: 'a descrição', ...PERCENTUAIS };
const planar = ({ percentuais, ...resto }) => ({ ...resto, ...percentuais });

/** Aplica ao JSON do GitHub só os campos que o vendedor mudou desde `base`. */
export function editarLoja(json, base, editada) {
  const mudancas = mudancasDe(
    ROTULOS,
    { base: planar(base), editado: planar(editada), atual: planar(json ? validarLoja(json) : base) },
    'Copie o que digitou, toque em Sair e entre de novo para ver os dados atuais.',
  );
  const campos = Object.entries(mudancas);
  if (json && !campos.length) return json;
  const doTipo = (percentual) => Object.fromEntries(campos.filter(([c]) => Object.hasOwn(PERCENTUAIS, c) === percentual));
  const arquivo = json ?? LOJA_PADRAO;
  return { ...arquivo, ...doTipo(false), percentuais: { ...arquivo.percentuais, ...doTipo(true) } };
}
