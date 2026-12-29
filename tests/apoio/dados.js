// Dados de exemplo. Só existem aqui: a produção começa vazia.

const IMG = 'https://assets.tcgdex.net';

export const LOJA = {
  nome: 'Loja de Teste',
  whatsapp: '5511987654321',
  descricao: 'Cartas da minha coleção',
  percentuais: { NM: 100, SP: 85, MP: 70, HP: 50, D: 30 },
};

export const LOJA_PRODUCAO = { ...LOJA, nome: 'Minhas Cartas', whatsapp: '', descricao: '' };

const base = {
  colecao: '151',
  colecaoId: 'sv03.5',
  raridade: 'Comum',
  idioma: 'PT',
  acabamento: 'normal',
  estado: 'NM',
  quantidade: 1,
  observacao: '',
};

const quando = (dia) => ({
  criadoEm: `2026-12-${dia}T12:00:00.000Z`,
  atualizadoEm: `2026-12-${dia}T12:00:00.000Z`,
});

export const CHARIZARD = {
  ...base,
  id: '11111111-1111-4111-8111-111111111111',
  carta: 'sv03.5-199',
  nome: 'Charizard ex',
  numero: '199/165',
  raridade: 'Ilustração Rara Especial',
  imagem: `${IMG}/pt/sv/sv03.5/199`,
  acabamento: 'holo',
  precoCentavos: 145000,
  ...quando('10'),
};

export const PIKACHU = {
  ...base,
  id: '22222222-2222-4222-8222-222222222222',
  carta: 'sv03.5-025',
  nome: 'Pikachu',
  numero: '025/165',
  imagem: `${IMG}/en/sv/sv03.5/025`,
  idioma: 'EN',
  estado: 'SP',
  precoCentavos: 1250,
  quantidade: 3,
  ...quando('11'),
};

export const ADAMO = {
  ...base,
  id: '33333333-3333-4333-8333-333333333333',
  carta: 'swsh10-199',
  nome: 'Ádamo',
  numero: '199/189',
  colecao: 'Estrelas Radiantes',
  colecaoId: 'swsh10',
  raridade: 'Ultra Rara',
  imagem: `${IMG}/pt/swsh/swsh10/199`,
  acabamento: 'holo',
  estado: 'MP',
  precoCentavos: 2990,
  quantidade: 2,
  observacao: 'Canto direito com desgaste leve',
  ...quando('12'),
};

export const MEWTWO = {
  ...base,
  id: '44444444-4444-4444-8444-444444444444',
  carta: 'base1-10',
  nome: 'Mewtwo',
  numero: '10/102',
  colecao: 'Coleção Básica',
  colecaoId: 'base1',
  raridade: 'Rara',
  imagem: `${IMG}/pt/base/base1/10`,
  acabamento: 'holo',
  estado: 'HP',
  precoCentavos: 32000,
  ...quando('13'),
};

// Carta que a TCGdex conhece, mas sem imagem.
export const SEM_IMAGEM = {
  ...base,
  id: '55555555-5555-4555-8555-555555555555',
  carta: 'zz1-7',
  nome: 'Zubat',
  numero: '7/30',
  colecao: 'Coleção Sem Foto',
  colecaoId: 'zz1',
  imagem: '',
  idioma: 'JP',
  estado: 'D',
  precoCentavos: 500,
  ...quando('14'),
};

export const VENDIDA = {
  ...base,
  id: '66666666-6666-4666-8666-666666666666',
  carta: 'sv03.5-001',
  nome: 'Bulbasaur',
  numero: '001/165',
  imagem: `${IMG}/pt/sv/sv03.5/001`,
  precoCentavos: 900,
  quantidade: 0,
  ...quando('09'),
};

export const CARTAS = [CHARIZARD, PIKACHU, ADAMO, MEWTWO, SEM_IMAGEM, VENDIDA];
export const A_VENDA = CARTAS.filter((c) => c.quantidade > 0);

// ---------------------------------------------------------------- TCGdex

const conjuntos = {
  'sv03.5': { serie: 'sv', oficial: 165, total: 207, sigla: 'MEW', pt: '151', en: '151' },
  swsh10: { serie: 'swsh', oficial: 189, total: 216, pt: 'Estrelas Radiantes', en: 'Astral Radiance' },
  base1: { serie: 'base', oficial: 102, total: 102, pt: 'Coleção Básica', en: 'Base Set' },
};

const cardmarket = (low) => ({
  updated: '2026-12-28T12:00:00.000Z', unit: 'EUR', idProduct: 1,
  avg: low * 1.6, low, trend: low * 1.7, avg1: low * 1.5, avg7: low * 1.6, avg30: low * 1.6,
  'avg-holo': null, 'low-holo': null, 'trend-holo': 0, 'avg1-holo': null, 'avg7-holo': null, 'avg30-holo': null,
});

// [conjunto, número local, nome pt (null = só existe em inglês), nome en, raridade pt, raridade en, variantes, mínimo EUR]
const linhas = [
  ['sv03.5', '199', 'Charizard ex', 'Charizard ex', 'Ilustração Rara Especial', 'Special illustration rare', { holo: true }, 198],
  ['sv03.5', '006', 'Charizard ex', 'Charizard ex', 'Rara Dupla', 'Double rare', { holo: true }, 3],
  ['sv03.5', '025', 'Pikachu', 'Pikachu', 'Comum', 'Common', { normal: true, reverse: true }, 0.5],
  ['sv03.5', '001', 'Bulbasaur', 'Bulbasaur', 'Comum', 'Common', { normal: true, reverse: true }, 0.2],
  // Sem nenhum preço internacional: obriga o vendedor a digitar o NM.
  ['swsh10', '199', 'Ádamo', 'Adaman', 'Ultra Rara', 'Ultra Rare', { holo: true }, null],
  ['base1', '10', 'Mewtwo', 'Mewtwo', 'Rara', 'Rare', { holo: true }, 20],
  ['base1', '4', null, 'Charizard', null, 'Rare', { holo: true }, 150],
];

function carta(lingua, [set, local, pt, en, rpt, ren, variantes, low]) {
  const nome = lingua === 'pt' ? pt : en;
  if (!nome) return null;
  const c = conjuntos[set];
  const pricing = { cardmarket: low === null ? null : cardmarket(low), tcgplayer: null };
  return {
    category: lingua === 'pt' ? 'Pokémon' : 'Pokemon',
    id: `${set}-${local}`,
    localId: local,
    name: nome,
    image: `${IMG}/${lingua}/${c.serie}/${set}/${local}`,
    rarity: lingua === 'pt' ? rpt : ren,
    set: { id: set, name: c[lingua], cardCount: { official: c.oficial, total: c.total } },
    variants: { firstEdition: false, holo: false, normal: false, reverse: false, wPromo: false, ...variantes },
    pricing,
  };
}

export function criarCatalogo() {
  const cartas = {};
  const colecoes = {};
  for (const lingua of ['pt', 'en']) {
    cartas[lingua] = linhas.map((l) => carta(lingua, l)).filter(Boolean);
    colecoes[lingua] = Object.entries(conjuntos).map(([id, c]) => ({
      id, name: c[lingua], serie: { id: c.serie, name: c.serie }, cardCount: { official: c.oficial, total: c.total }, abbreviation: { official: c.sigla },
    }));
  }
  return { cartas, colecoes };
}

// --------------------------------------------------------------- Jornada

// Único lugar que assume o vocabulário dos skus (o contrato só fixa os nomes dos campos):
// condição como na API, idioma e acabamento como em data/cartas.json.
export const sku = (condicao, menorCentavos, idioma = 'PT', acabamento = 'holo') => ({
  condicao, idioma, acabamento, menorCentavos, anuncios: 4,
});

export const JORNADA_COMPLETA = {
  status: 'ok',
  mensagem: '',
  jornadaId: 'jg-199',
  mercado: { centavos: 139000, tipo: 'ask' },
  skus: [
    sku('near_mint', 140000),
    sku('lightly_played', 118000),
    sku('moderately_played', 95000),
    sku('heavily_played', 65000),
    sku('damaged', 40000),
    // Iscas: outro idioma e outro acabamento, mais baratos.
    sku('near_mint', 90000, 'EN', 'holo'),
    sku('near_mint', 50000, 'PT', 'normal'),
  ],
};

export const JORNADA_PARCIAL = {
  ...JORNADA_COMPLETA,
  skus: [sku('near_mint', 140000), sku('lightly_played', 118000), sku('heavily_played', 65000)],
};

// Casos reais que já mostraram preço absurdo.
export const JORNADA_INVERTIDA = {
  ...JORNADA_COMPLETA,
  skus: [sku('near_mint', 210000), sku('lightly_played', 299000)],
};

// base1-4: sem NM, e o "mercado" do tipo ask é só o anúncio danificado.
export const JORNADA_SEM_NM = {
  ...JORNADA_COMPLETA,
  jornadaId: 'jg-base1-4',
  mercado: { centavos: 150000, tipo: 'ask' },
  skus: [sku('lightly_played', 649000), sku('moderately_played', 500000), sku('damaged', 150000)],
};

export const semPreco = (status, mensagem) => ({
  status, mensagem, jornadaId: null, mercado: null, skus: [],
});
