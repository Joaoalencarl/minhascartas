// Vocabulário da loja e validação dos dados que vêm de fora (JSON, localStorage).
import { ORIGEM_IMAGENS } from './config.js';
import { PRECO_MAXIMO } from './dinheiro.js';

export const ESTADOS = [
  { sigla: 'NM', jornada: 'near_mint', nome: 'Quase nova', descricao: 'Sem marcas visíveis ou quase imperceptíveis' },
  { sigla: 'SP', jornada: 'lightly_played', nome: 'Pouco jogada', descricao: 'Desgaste leve nas bordas ou poucos riscos' },
  { sigla: 'MP', jornada: 'moderately_played', nome: 'Jogada', descricao: 'Desgaste visível, sem dano grave' },
  { sigla: 'HP', jornada: 'heavily_played', nome: 'Muito jogada', descricao: 'Desgaste forte em toda a carta' },
  { sigla: 'D', jornada: 'damaged', nome: 'Danificada', descricao: 'Dobra, rasgo, mancha ou escrita' },
];

export const IDIOMAS = { PT: 'Português', EN: 'Inglês', JP: 'Japonês' };

export const ACABAMENTOS = {
  normal: 'Normal',
  holo: 'Holo',
  reverse_holo: 'Reverse Holo',
  pokeball: 'Poké Ball',
  masterball: 'Master Ball',
  first_edition: '1ª edição',
};

export const PERCENTUAIS_PADRAO = { NM: 100, SP: 85, MP: 70, HP: 50, D: 30 };
export const LOJA_PADRAO = { nome: 'Minhas Cartas', whatsapp: '', descricao: '', percentuais: { ...PERCENTUAIS_PADRAO } };
export const QUANTIDADE_MAXIMA = 999;

const SIGLAS = ESTADOS.map((e) => e.sigla);
const ehObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const texto = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const possui = (mapa, chave) => typeof chave === 'string' && Object.hasOwn(mapa, chave);

export function estadoPorSigla(sigla) {
  return ESTADOS.find((e) => e.sigla === sigla) ?? null;
}

export function percentualValido(valor) {
  return Number.isInteger(valor) && valor >= 1 && valor <= 200;
}

/** Só aceita imagens do TCGdex, sem query nem caminhos estranhos. */
export function imagemSegura(url) {
  if (typeof url !== 'string' || !url.startsWith(ORIGEM_IMAGENS)) return '';
  return /^[\w./%-]+$/.test(url.slice(ORIGEM_IMAGENS.length)) && !url.includes('..') ? url : '';
}

export function urlImagem(base, tamanho = 'low') {
  const segura = imagemSegura(base);
  return segura ? `${segura}/${tamanho}.webp` : '';
}

/** Língua da imagem no TCGdex para cada idioma da loja. */
export const LINGUA_DA_IMAGEM = { PT: 'pt', EN: 'en', JP: 'ja' };
const NOMES_DE_LINGUA = { pt: 'português', en: 'inglês', ja: 'japonês', es: 'espanhol', fr: 'francês', it: 'italiano', de: 'alemão' };

/** Em que língua está a imagem ("inglês"), se não for a da carta; senão, ''. */
export function linguaTrocada({ imagem, idioma }) {
  const segura = imagemSegura(imagem);
  if (!segura) return '';
  const lingua = segura.slice(ORIGEM_IMAGENS.length).split('/')[0];
  if (lingua === LINGUA_DA_IMAGEM[idioma]) return '';
  return possui(NOMES_DE_LINGUA, lingua) ? NOMES_DE_LINGUA[lingua] : 'outra língua';
}

/** Se a imagem é de outra versão da carta: o endereço termina em coleção/número e não bate com o código dela. */
export function outraVersao({ imagem, carta }) {
  const segura = imagemSegura(imagem);
  if (!segura || !carta) return false;
  // As galerias (TG, GG) ficam na pasta da coleção principal.
  return segura.split('/').slice(-2).join('-') !== carta.replace(/^(swsh[\d.]+)(tg|gg)-/, '$1-');
}

/** Aviso curto que vai sobre a imagem. */
export function avisoDaImagem(carta) {
  if (outraVersao(carta)) return 'Imagem de outra versão';
  const lingua = linguaTrocada(carta);
  return lingua && `Imagem em ${lingua}`;
}

/** Devolve a carta normalizada ou null se algum campo essencial for inválido. */
export function validarCarta(bruta) {
  if (!ehObjeto(bruta)) return null;
  const id = texto(bruta.id, 100);
  const nome = texto(bruta.nome);
  if (!id || !nome) return null;
  if (!possui(IDIOMAS, bruta.idioma) || !possui(ACABAMENTOS, bruta.acabamento) || !SIGLAS.includes(bruta.estado)) return null;
  if (!Number.isInteger(bruta.precoCentavos) || bruta.precoCentavos < 1 || bruta.precoCentavos > PRECO_MAXIMO) return null;
  if (!Number.isInteger(bruta.quantidade) || bruta.quantidade < 0 || bruta.quantidade > QUANTIDADE_MAXIMA) return null;
  return {
    id,
    carta: texto(bruta.carta, 60),
    nome,
    numero: texto(bruta.numero, 40),
    colecao: texto(bruta.colecao),
    colecaoId: texto(bruta.colecaoId, 60),
    raridade: texto(bruta.raridade),
    imagem: imagemSegura(bruta.imagem),
    idioma: bruta.idioma,
    acabamento: bruta.acabamento,
    estado: bruta.estado,
    precoCentavos: bruta.precoCentavos,
    quantidade: bruta.quantidade,
    observacao: texto(bruta.observacao, 500),
    criadoEm: texto(bruta.criadoEm, 40),
    atualizadoEm: texto(bruta.atualizadoEm, 40),
  };
}

/** Lança se o arquivo não tiver o formato esperado; descarta só as cartas inválidas ou repetidas. */
export function validarCartas(json) {
  if (!ehObjeto(json) || !Array.isArray(json.cartas)) throw new Error('Arquivo de cartas em formato inesperado.');
  const vistas = new Set();
  return json.cartas.map(validarCarta).filter((c) => c && !vistas.has(c.id) && vistas.add(c.id));
}

export function validarLoja(json) {
  const bruta = ehObjeto(json) ? json : {};
  const pct = ehObjeto(bruta.percentuais) ? bruta.percentuais : {};
  return {
    nome: texto(bruta.nome, 60) || LOJA_PADRAO.nome,
    whatsapp: /^\d{12,13}$/.test(bruta.whatsapp) ? bruta.whatsapp : '',
    descricao: texto(bruta.descricao, 300),
    percentuais: Object.fromEntries(SIGLAS.map((s) => [s, percentualValido(pct[s]) ? pct[s] : PERCENTUAIS_PADRAO[s]])),
  };
}

/** "PT · NM · Holo" */
export function resumoVersao({ idioma, estado, acabamento }) {
  return [idioma, estado, ACABAMENTOS[acabamento]].filter(Boolean).join(' · ');
}
