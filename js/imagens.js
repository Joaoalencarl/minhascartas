// Onde buscar a foto de cada carta. O campo `imagem` guarda uma chave no formato do catálogo
// (".../<língua>/<série>/<coleção>/<número>"); daqui saem os endereços, do preferido ao último recurso.
import { ORIGEM_IMAGENS, ORIGEM_LIMITLESS, ORIGEM_OFICIAL } from './config.js';
import { imagemSegura } from './dominio.js';

// Sigla de cada coleção no Limitless. A 30th-c fica de fora de propósito: lá ela divide a sigla
// com a 30th, e o mesmo número mostraria outra carta.
const SIGLAS = {
  sm1: 'SUM', sm2: 'GRI', sm3: 'BUS', 'sm3.5': 'SLG', sm4: 'CIN', sm5: 'UPR', sm6: 'FLI', sm7: 'CES', 'sm7.5': 'DRM',
  sm8: 'LOT', sm9: 'TEU', sm10: 'UNB', sm11: 'UNM', sm115: 'HIF', sm12: 'CEC', det1: 'DET',
  swsh1: 'SSH', swsh2: 'RCL', swsh3: 'DAA', 'swsh3.5': 'CPA', swsh4: 'VIV', 'swsh4.5': 'SHF', swsh5: 'BST', swsh6: 'CRE',
  swsh7: 'EVS', swsh8: 'FST', swsh9: 'BRS', swsh10: 'ASR', 'swsh10.5': 'PGO', swsh11: 'LOR', swsh12: 'SIT', 'swsh12.5': 'CRZ',
  cel25: 'CEL', swshp: 'SP',
  sv01: 'SVI', sv02: 'PAL', sv03: 'OBF', 'sv03.5': 'MEW', sv04: 'PAR', 'sv04.5': 'PAF', sv05: 'TEF', sv06: 'TWM', 'sv06.5': 'SFA',
  sv07: 'SCR', sv08: 'SSP', 'sv08.5': 'PRE', sv09: 'JTG', sv10: 'DRI', 'sv10.5b': 'BLK', 'sv10.5w': 'WHT', svp: 'SVP', sve: 'SVE',
  me01: 'MEG', me02: 'PFL', 'me02.5': 'ASC', me03: 'POR', me04: 'CRI', me05: 'PBL', me06: 'DLR', mep: 'MEP', mee: 'MEE', '30th': '30C',
};
const OFICIAIS = { 'sv10.5b': 'ZSV10PT5', 'sv10.5w': 'RSV10PT5', 'swsh10.5': 'PGO', 'swsh12.5': 'SWSH12PT5' };
const PASTAS_OFICIAIS = { pt: ['cms2-pt-br', 'PT-BR'], en: ['cms2', 'EN'] };
const TAMANHOS = { low: 'SM', high: 'LG' };

function doLimitless({ lingua, colecao, numero }, tamanho) {
  const fim = `${TAMANHOS[tamanho]}.png`;
  if (lingua === 'ja') return `${ORIGEM_LIMITLESS}tpc/${colecao}/${colecao}_${numero.replace(/^0+/, '')}_R_JP_${fim}`;
  const sigla = Object.hasOwn(SIGLAS, colecao) ? SIGLAS[colecao] : '';
  const limpo = colecao === 'swshp' ? numero.replace(/^SWSH/, '') : numero;
  // As galerias (TG, GG, SV) e as promos com letras não estão lá.
  if (!sigla || !/^\d+$/.test(limpo) || !['pt', 'en'].includes(lingua)) return '';
  return `${ORIGEM_LIMITLESS}tpci/${sigla}/${sigla}_${limpo.padStart(3, '0')}_R_${lingua.toUpperCase()}_${fim}`;
}

function doSiteOficial({ lingua, colecao, numero }) {
  if (!Object.hasOwn(PASTAS_OFICIAIS, lingua)) return '';
  const [pasta, sufixo] = PASTAS_OFICIAIS[lingua];
  let codigo = Object.hasOwn(OFICIAIS, colecao) ? OFICIAIS[colecao] : colecao.replace(/^(sv|me)0?(\d+)\.5$/, '$1$2pt5').replace('.', '').toUpperCase();
  if (colecao === 'swsh12' && /^TG/.test(numero)) codigo += 'TG';
  if (colecao === 'swsh12.5' && /^GG/.test(numero)) codigo += 'GG';
  return `${ORIGEM_OFICIAL}${pasta}/img/cards/web/${codigo}/${codigo}_${sufixo}_${numero.replace(/^0+(?=\d)/, '')}.png`;
}

/** Endereços da foto, na ordem em que devem ser tentados; [] se a chave não for válida. `tamanho`: low ou high. */
export function enderecosDaImagem(base, tamanho = 'low') {
  const segura = imagemSegura(base);
  if (!segura) return [];
  const [lingua, , colecao, numero, ...resto] = segura.slice(ORIGEM_IMAGENS.length).split('/');
  const chave = { lingua, colecao, numero };
  const outras = numero && !resto.length ? [doLimitless(chave, tamanho), doSiteOficial(chave)] : [];
  return [...outras.filter(Boolean), `${segura}/${tamanho}.webp`];
}
