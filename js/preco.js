// Pede um preço à Jornada pelo GitHub Actions e espera o resultado no branch de preços.
import { esperar as esperarPadrao } from './espera.js';

const INTERVALO = 3000;
const LIMITE = 120_000;
const VALIDADE = 6 * 60 * 60 * 1000;
const FALHAS_TOLERADAS = 5;
// O workflow recusa ids fora deste formato (ex.: exu-!).
const CONSULTAVEL = /^[A-Za-z0-9.-]{1,24}-[A-Za-z0-9]{1,8}$/;
const STATUS = ['ok', 'nao_encontrada', 'sem_chave', 'limite', 'erro'];

const centavos = (v) => (Number.isInteger(v) && v > 0 ? v : null);
const texto = (v) => (typeof v === 'string' ? v.slice(0, 300) : '');

/** Normaliza o resultado gravado pelo workflow, ou null se for de outra carta ou malformado. */
export function validarResultado(json, carta) {
  if (!json || json.carta !== carta || !STATUS.includes(json.status)) return null;
  return {
    carta,
    status: json.status,
    mensagem: texto(json.mensagem),
    atualizadoEm: texto(json.atualizadoEm),
    mercado: centavos(json.mercado?.centavos) ? { centavos: json.mercado.centavos, tipo: json.mercado.tipo === 'reference' ? 'reference' : 'ask' } : null,
    skus: (Array.isArray(json.skus) ? json.skus : [])
      .filter((s) => s && typeof s === 'object')
      .map((s) => ({ condicao: texto(s.condicao), idioma: texto(s.idioma), acabamento: texto(s.acabamento), menorCentavos: centavos(s.menorCentavos), anuncios: Number.isInteger(s.anuncios) ? s.anuncios : 0 })),
  };
}

export function precoSalvo({ armazenamento, agora = Date.now }, carta) {
  const salvo = armazenamento.ler(`preco:${carta}`);
  const idade = agora() - salvo?.em;
  return idade >= 0 && idade < VALIDADE ? validarResultado(salvo.resultado, carta) : null;
}

/**
 * Devolve o resultado validado. `forcar` ignora o guardado das últimas 6 h.
 * Lança ErroGithub se não conseguir pedir; no estouro do tempo devolve status "erro".
 */
export async function consultarPreco({ github, armazenamento, agora = Date.now, esperar = esperarPadrao, novoId = () => crypto.randomUUID() }, carta, { signal, forcar = false } = {}) {
  const salvo = !forcar && precoSalvo({ armazenamento, agora }, carta);
  if (salvo) return salvo;

  if (!CONSULTAVEL.test(carta)) return falha(carta, 'Esta carta não pode ser consultada na Jornada Games.');

  const pedido = novoId();
  await github.dispararPreco(pedido, carta);
  const fim = agora() + LIMITE;
  let falhas = 0;
  while (agora() < fim) {
    await esperar(INTERVALO, signal);
    let json;
    try {
      json = await github.lerPreco(pedido, signal);
      falhas = 0;
    } catch (erro) {
      if (signal?.aborted || erro.codigo === 'token_invalido' || ++falhas >= FALHAS_TOLERADAS) throw erro;
      continue;
    }
    if (json === null) continue;
    const resultado = json.pedido === pedido ? validarResultado(json, carta) : null;
    if (!resultado) return falha(carta, 'A consulta voltou com dados inesperados.');
    if (resultado.status === 'ok' || resultado.status === 'nao_encontrada') armazenamento.gravar(`preco:${carta}`, { em: agora(), resultado });
    return resultado;
  }
  return falha(carta, 'A consulta demorou demais. Tente atualizar daqui a pouco.');
}

const falha = (carta, mensagem) => ({ carta, status: 'erro', mensagem, atualizadoEm: '', mercado: null, skus: [] });
