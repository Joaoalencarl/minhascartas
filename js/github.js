// Cliente mínimo da API do GitHub: lê e grava os JSON da loja e dispara a consulta de preço.
import { base64ParaTexto, textoParaBase64 } from './base64.js';
import { API_GITHUB, DONO, RAMO, RAMO_PRECOS, REPOSITORIO, WORKFLOW_PRECO } from './config.js';
import { esperar as esperarPadrao } from './espera.js';

const TENTATIVAS = 5;

export class ErroGithub extends Error {
  constructor(codigo, mensagem, status = 0) {
    super(mensagem);
    this.name = 'ErroGithub';
    this.codigo = codigo;
    this.status = status;
  }
}

const semPermissao = (permissao, status) =>
  new ErroGithub(
    'sem_permissao',
    `O token não tem permissão para ${permissao === 'Actions' ? 'consultar preços' : 'gravar na loja'}. No GitHub, abra Settings → Developer settings → Fine-grained tokens, edite este token, inclua o repositório ${REPOSITORIO} e deixe ${permissao} em Read and write. Depois tente de novo aqui, sem colar o token outra vez.`,
    status,
  );

/** `permissao` é a que o pedido exige do token: "Contents" ou "Actions". */
async function erroDaResposta(resposta, permissao) {
  const { status } = resposta;
  const corpo = await resposta.json().catch(() => ({}));
  const detalhe = String(corpo?.message ?? '');
  if (status === 401) return new ErroGithub('token_invalido', 'O GitHub recusou o token: ele está errado, venceu ou foi revogado. Gere outro e configure de novo.', status);
  if (status === 429 || (status === 403 && (resposta.headers.get('x-ratelimit-remaining') === '0' || /rate limit/i.test(detalhe)))) {
    return new ErroGithub('limite', 'O GitHub pediu uma pausa por excesso de uso. Espere alguns minutos e tente de novo.', status);
  }
  if (status === 403) return semPermissao(permissao, status);
  if (status === 404) return new ErroGithub('nao_encontrado', `Não encontrei ${DONO}/${REPOSITORIO} (ou o arquivo) com este token. Confira se ele inclui esse repositório.`, status);
  if (status === 409 || (status === 422 && /sha/i.test(detalhe))) return new ErroGithub('conflito', 'Os dados mudaram enquanto eram salvos. Tente de novo.', status);
  return new ErroGithub('outro', `O GitHub respondeu com erro ${status}. Tente de novo em instantes.`, status);
}

export function criarGithub({ token, fetch: buscar = (...a) => globalThis.fetch(...a), esperar = esperarPadrao }) {
  const raiz = `/repos/${DONO}/${REPOSITORIO}`;

  async function pedir(caminho, { metodo = 'GET', corpo, signal, permissao = 'Contents' } = {}) {
    let resposta;
    try {
      resposta = await buscar(API_GITHUB + caminho, {
        method: metodo,
        cache: 'no-store',
        signal,
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(corpo && { 'Content-Type': 'application/json' }),
        },
        body: corpo && JSON.stringify(corpo),
      });
    } catch (erro) {
      if (signal?.aborted) throw erro;
      throw new ErroGithub('rede', 'Sem conexão com o GitHub. Confira a internet e tente de novo.');
    }
    if (!resposta.ok) throw await erroDaResposta(resposta, permissao);
    return resposta;
  }

  /** {json, sha}, ou {json: null, sha: null} se o arquivo não existir. */
  async function lerJson(caminho, { ramo = RAMO, signal } = {}) {
    let arquivo;
    try {
      arquivo = await (await pedir(`${raiz}/contents/${caminho}?ref=${ramo}`, { signal })).json();
    } catch (erro) {
      if (erro.codigo === 'nao_encontrado') return { json: null, sha: null };
      throw erro;
    }
    // Acima de 1 MB o conteúdo não vem junto; o blob traz até 100 MB.
    if (arquivo.encoding !== 'base64') arquivo.content = (await (await pedir(`${raiz}/git/blobs/${arquivo.sha}`, { signal })).json()).content;
    try {
      return { json: JSON.parse(base64ParaTexto(arquivo.content)), sha: arquivo.sha };
    } catch {
      throw new ErroGithub('arquivo_invalido', `O arquivo ${caminho} está danificado no GitHub. Nada foi alterado.`);
    }
  }

  return {
    lerJson,

    /**
     * Confere se o token é aceito e enxerga o repositório. `permissions` é do usuário, não do token:
     * recusa quem não pode gravar, mas a permissão do token só aparece na primeira gravação.
     */
    async verificar() {
      const repositorio = await (await pedir(raiz)).json();
      if (repositorio.permissions && repositorio.permissions.push !== true) {
        throw semPermissao('Contents');
      }
    },

    /**
     * Lê a versão mais nova, aplica `mudar(json)` e grava. Se outra gravação passar na frente,
     * relê e reaplica: `mudar` precisa ser pura e agir por id. Devolve o JSON gravado.
     */
    async atualizarJson(caminho, mudar, mensagem) {
      for (let tentativa = 1; ; tentativa++) {
        const { json, sha } = await lerJson(caminho);
        const novo = mudar(json);
        if (novo === json) return json; // nada a gravar
        try {
          await pedir(`${raiz}/contents/${caminho}`, {
            metodo: 'PUT',
            corpo: {
              message: mensagem,
              content: textoParaBase64(`${JSON.stringify(novo, null, 2)}\n`),
              branch: RAMO,
              ...(sha && { sha }),
            },
          });
          return novo;
        } catch (erro) {
          if (erro.codigo !== 'conflito' || tentativa >= TENTATIVAS) throw erro;
          await esperar(300 * 2 ** (tentativa - 1) + Math.random() * 200);
        }
      }
    },

    async dispararPreco(pedido, carta) {
      await pedir(`${raiz}/actions/workflows/${WORKFLOW_PRECO}/dispatches`, {
        metodo: 'POST',
        permissao: 'Actions',
        corpo: { ref: RAMO, inputs: { pedido, carta } },
      });
    },

    /** Resultado da consulta, ou null enquanto não estiver pronto. */
    async lerPreco(pedido, signal) {
      return (await lerJson(`${pedido}.json`, { ramo: RAMO_PRECOS, signal })).json;
    },
  };
}
