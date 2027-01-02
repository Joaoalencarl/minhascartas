import assert from 'node:assert/strict';
import test from 'node:test';
import { enderecosDaImagem } from '../../js/imagens.js';

const IMG = 'https://assets.tcgdex.net';
const LIMITLESS = 'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com';
const OFICIAL = 'https://assets.pokemon.com/static-assets/content-assets';
const de = (caminho, tamanho) => enderecosDaImagem(`${IMG}/${caminho}`, tamanho);

test('três fontes, na ordem: Limitless, site oficial e catálogo', () => {
  assert.deepEqual(de('pt/sm/sm2/6', 'high'), [
    `${LIMITLESS}/tpci/GRI/GRI_006_R_PT_LG.png`,
    `${OFICIAL}/cms2-pt-br/img/cards/web/SM2/SM2_PT-BR_6.png`,
    `${IMG}/pt/sm/sm2/6/high.webp`,
  ]);
  assert.equal(de('en/swsh/swshp/SWSH136')[0], `${LIMITLESS}/tpci/SP/SP_136_R_EN_SM.png`);
  assert.equal(de('ja/S/S8b/076')[0], `${LIMITLESS}/tpc/S8b/S8b_76_R_JP_SM.png`);
});

test('siglas do site oficial', () => {
  const casos = {
    'sv/sv03.5/199': 'SV3PT5/SV3PT5_PT-BR_199', 'me/me02.5/047': 'ME2PT5/ME2PT5_PT-BR_47', 'sv/sv10/087': 'SV10/SV10_PT-BR_87',
    'sv/sv10.5b/132': 'ZSV10PT5/ZSV10PT5_PT-BR_132', 'sv/sv10.5w/045': 'RSV10PT5/RSV10PT5_PT-BR_45', 'sm/sm7.5/10': 'SM75/SM75_PT-BR_10',
    'swsh/swsh4.5/10': 'SWSH45/SWSH45_PT-BR_10', 'swsh/swsh12.5/152': 'SWSH12PT5/SWSH12PT5_PT-BR_152',
  };
  for (const [caminho, fim] of Object.entries(casos)) assert.ok(de(`pt/${caminho}`).some((u) => u.endsWith(`/${fim}.png`)), caminho);
});

test('galerias e coleções com sigla repetida não vão ao Limitless, onde mostrariam outra carta', () => {
  const casos = {
    'swsh/swsh9/TG17': 'SWSH9/SWSH9_PT-BR_TG17', 'swsh/swsh12/TG03': 'SWSH12TG/SWSH12TG_PT-BR_TG03',
    'swsh/swsh12.5/GG39': 'SWSH12PT5GG/SWSH12PT5GG_PT-BR_GG39', 'me/30th-c/002': '30TH-C/30TH-C_PT-BR_2', 'sm/smp/SM29': 'SMP/SMP_PT-BR_SM29',
  };
  for (const [caminho, fim] of Object.entries(casos)) assert.ok(de(`pt/${caminho}`)[0].endsWith(`/${fim}.png`), caminho);
});

test('outras línguas ficam só com o catálogo; chave inválida não gera endereço', () => {
  assert.deepEqual(de('de/me/mep/050'), [`${IMG}/de/me/mep/050/low.webp`]);
  for (const ruim of ['', undefined, 'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/x', `${IMG}/../x`]) assert.deepEqual(enderecosDaImagem(ruim), []);
});
