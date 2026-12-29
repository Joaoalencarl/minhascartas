// Aba "Cadastrar": busca no catálogo, formulário da carta e tabela de referência de preço.
import { converterParaCentavos, euroEmReais } from './cambio.js';
import { formatarBRL, interpretarPreco, numeroBR } from './dinheiro.js';
import { ACABAMENTOS, ehDeck, ESTADOS, linguaTrocada, QUANTIDADE_MAXIMA, resumoVersao } from './dominio.js';
import { avisar, clonar, comEspera, escrever, escreverEstado, mostrarImagem, mostrarRecado, pegar } from './dom.js';
import { editarCarta, excluirCarta, incluirCarta } from './estoque.js';
import { ordenar } from './filtros.js';
import { consultarPreco } from './preco.js';
import { descreverFonte, montarTabela } from './referencia.js';
import { criarTcgdex } from './tcgdex.js';

const TEMPO_DO_DETALHE = 8000;
const QUANTAS_ULTIMAS = 3;
const URL_LIGA = 'https://www.ligapokemon.com.br/?view=cards/search&card=';

export function iniciarCadastro(painel, { deck }) {
  const tcgdex = criarTcgdex();
  const form = pegar('cad-form');
  const status = pegar('cad-status');
  const resultados = pegar('cad-resultados');
  const campos = Object.fromEntries(['idioma', 'acabamento', 'quantidade', 'observacao', 'preco', 'nm-manual'].map((c) => [c, pegar(`cad-${c}`)]));
  const linhas = criarLinhas();
  let busca = new AbortController();
  /** Carta aberta no formulário, ou null. */
  let aberta = null;

  // ------------------------------------------------------------- busca

  /** Cancela a busca ou abertura anterior e mostra que uma nova começou. */
  function comecarBusca(texto) {
    busca.abort();
    busca = new AbortController();
    mostrarRecado(status, texto, 'info');
    for (const no of [status, resultados]) no.setAttribute('aria-busy', 'true');
    return busca.signal;
  }

  function terminarBusca(mensagem = '', tom = 'info') {
    for (const no of [status, resultados]) no.removeAttribute('aria-busy');
    mostrarRecado(status, mensagem, tom);
  }

  async function buscar() {
    const signal = comecarBusca('Buscando…');
    let resposta;
    try {
      resposta = await tcgdex.buscar(pegar('cad-busca').value, signal);
    } catch (erro) {
      resposta = { cartas: [], mensagem: erro.message, tom: 'erro' };
    }
    if (signal.aborted) return; // chegou depois de uma busca mais nova
    resultados.replaceChildren(...resposta.cartas.map(noDoResultado));
    terminarBusca(resposta.mensagem, resposta.tom);
  }

  function noDoResultado(carta) {
    const no = clonar('tpl-resultado');
    escrever(no, { 'resultado-nome': carta.nome, 'resultado-colecao': carta.colecao, 'resultado-numero': carta.numero });
    mostrarImagem(pegar('resultado-imagem', no), carta.imagem, carta.nome);
    pegar('resultado', no).addEventListener('click', () => escolher(carta));
    return no;
  }

  /** Abre a carta escolhida já com os detalhes; se eles falharem, segue com o que a busca trouxe. */
  async function escolher(resumo) {
    const signal = comecarBusca(`Abrindo ${resumo.nome}…`);
    const limite = AbortSignal.any([signal, AbortSignal.timeout(TEMPO_DO_DETALHE)]);
    const detalhe = await tcgdex.detalhar(resumo.id, limite, resumo.linguas).catch(() => null);
    if (signal.aborted) return;
    terminarBusca();
    const { nome, numero, colecao, colecaoId } = resumo; // já vem com os nomes em português quando existem
    abrir({
      // O id nasce aqui: se a gravação cair no meio e for repetida, não duplica a carta.
      dados: { id: crypto.randomUUID(), carta: resumo.id, nome, numero, colecao, colecaoId, raridade: detalhe?.raridade ?? '', imagem: detalhe?.imagem || resumo.imagem, criadoEm: '' },
      valores: { idioma: 'PT', acabamento: detalhe?.acabamentos[0] ?? 'normal', estado: '', quantidade: 1 },
      detalhe,
      nova: true,
    });
  }

  function limparBusca() {
    busca.abort();
    pegar('cad-busca').value = '';
    resultados.replaceChildren();
    terminarBusca();
  }

  /** Atalho para quem cadastra várias cópias da mesma carta. */
  function desenharUltimas() {
    const ultimas = ordenar(painel.cartas, 'recentes').slice(0, QUANTAS_ULTIMAS);
    pegar('ultimas').hidden = !ultimas.length;
    pegar('ultimas-lista').replaceChildren(...ultimas.map((carta) => {
      const no = clonar('tpl-ultima');
      escrever(no, {
        'ultima-nome': carta.nome,
        'ultima-versao': ehDeck(carta) ? resumoVersao(carta) : [carta.numero, carta.idioma, ACABAMENTOS[carta.acabamento]].filter(Boolean).join(' · '),
        'ultima-preco': formatarBRL(carta.precoCentavos),
      });
      escreverEstado(pegar('ultima-estado', no), carta.estado);
      mostrarImagem(pegar('ultima-imagem', no), carta.imagem, carta.nome);
      pegar('ultima-outra', no).setAttribute('aria-label', `Outra igual: cadastrar mais uma ${carta.nome}`);
      pegar('ultima-outra', no).addEventListener('click', () => copiar(carta));
      return no;
    }));
  }

  /** Abre um cadastro novo já preenchido com os dados de outra carta. */
  function copiar(carta) {
    if (ehDeck(carta)) return void deck.editar(carta, { nova: true });
    abrir({
      dados: { ...carta, id: crypto.randomUUID(), criadoEm: '' },
      valores: { ...carta, preco: numeroBR(carta.precoCentavos), quantidade: 1, observacao: '' },
      detalhe: null,
      nova: true,
    });
  }

  // -------------------------------------------------------- formulário

  function editar(carta) {
    fechar();
    if (ehDeck(carta)) return void deck.editar(carta);
    deck.fechar();
    painel.abrirAba('cadastrar');
    abrir({ dados: carta, valores: { ...carta, preco: numeroBR(carta.precoCentavos) }, detalhe: null, nova: false });
  }

  function abrir({ dados, valores, detalhe, nova }) {
    fechar();
    aberta = {
      dados,
      nova,
      detalhe,
      cancelar: new AbortController(),
      imagem: dados.imagem,
      detalhando: null, // promessa do detalhe do catálogo
      procura: null, // promessa da imagem no idioma escolhido
      precoDigitado: Boolean(valores.preco), // o preço já salvo é uma escolha do vendedor: a referência não mexe nele
      resultado: null,
      reaisPorEuro: null,
      tentativa: undefined, // carta nova já enviada ao GitHub, talvez sem resposta
      falha: '', // por que a última consulta à Jornada não trouxe preço
    };
    escrever(form, { 'cad-nome': dados.nome, 'cad-colecao': [dados.colecao, dados.numero, dados.raridade].filter(Boolean).join(' · ') });
    for (const [nome, campo] of Object.entries(campos)) campo.value = valores[nome] ?? '';
    campos.quantidade.min = nova ? 1 : 0;
    for (const [sigla, { radio }] of linhas) radio.checked = sigla === valores.estado;
    pegar('ref-liga').href = URL_LIGA + encodeURIComponent(dados.nome);
    pegar('cad-excluir').hidden = nova;
    pegar('cad-salvar').textContent = nova ? 'Salvar carta' : 'Salvar mudanças';
    mostrarRecado(pegar('cad-erro'), '');
    form.hidden = false;
    pegar('cad-nome').tabIndex = -1;
    pegar('cad-nome').focus({ preventScroll: true });
    scrollTo({ top: 0 });
    desenharImagem();
    desenharTabela();
    aberta.detalhando = detalhe ? Promise.resolve(detalhe) : tcgdex.detalhar(dados.carta, aberta.cancelar.signal).catch(() => null);
    procurarImagem();
    carregarEstimativa(aberta);
    carregarPreco(aberta);
  }

  function desenharImagem() {
    const { dados, imagem } = aberta;
    mostrarImagem(pegar('cad-imagem'), imagem, dados.nome, { alt: `Carta ${dados.nome}` });
    const lingua = linguaTrocada({ imagem, idioma: campos.idioma.value });
    pegar('cad-imagem-aviso').textContent = lingua && `Imagem em ${lingua}. A loja avisa o comprador.`;
  }

  /** Busca a imagem no idioma escolhido ou, sem ela, em outra língua. A que já foi salva é mantida. */
  function procurarImagem() {
    const alvo = aberta;
    const idioma = campos.idioma.value;
    const { signal } = alvo.cancelar;
    const mesma = alvo.dados.imagem && alvo.dados.idioma === idioma;
    const procura = (async () => {
      const achada = await (mesma ? alvo.dados.imagem : alvo.detalhando.then((d) => d?.acharImagem(idioma, signal)).catch(() => ''));
      if (signal.aborted || alvo.procura !== procura) return; // já escolheu outro idioma
      if (achada) alvo.imagem = achada;
      desenharImagem();
    })();
    alvo.procura = procura;
  }

  function fechar() {
    aberta?.cancelar.abort();
    aberta = null;
    form.hidden = true;
  }

  function lerCampos() {
    const estado = estadoEscolhido();
    if (!estado) throw new Error('Escolha o estado da carta na tabela.');
    const precoCentavos = interpretarPreco(campos.preco.value);
    if (!precoCentavos) throw new Error('Informe o preço, como 12,50.');
    const quantidade = Number(campos.quantidade.value);
    const minimo = aberta.nova ? 1 : 0;
    if (campos.quantidade.value.trim() === '' || !Number.isInteger(quantidade) || quantidade < minimo || quantidade > QUANTIDADE_MAXIMA) {
      throw new Error(`A quantidade precisa ser um número inteiro de ${minimo} a ${QUANTIDADE_MAXIMA}.`);
    }
    const { id, carta, nome, numero, colecao, colecaoId, raridade, criadoEm } = aberta.dados;
    const { imagem } = aberta;
    const agora = new Date().toISOString();
    return {
      id, carta, nome, numero, colecao, colecaoId, raridade, imagem,
      idioma: campos.idioma.value,
      acabamento: campos.acabamento.value,
      estado,
      precoCentavos,
      quantidade,
      observacao: campos.observacao.value.trim(),
      criadoEm: criadoEm || agora,
      atualizadoEm: agora,
    };
  }

  function salvar() {
    return comEspera([pegar('cad-salvar'), pegar('cad-cancelar'), pegar('cad-excluir')], async () => {
      const alvo = aberta;
      mostrarRecado(pegar('cad-erro'), '');
      try {
        const carta = lerCampos();
        await alvo.procura; // salvou antes de a imagem chegar
        carta.imagem = alvo.imagem;
        const mudar = (json) => (alvo.nova ? incluirCarta(json, carta, alvo.tentativa) : editarCarta(json, alvo.dados, carta));
        await painel.gravarCartas((json) => {
          const novo = mudar(json);
          if (alvo.nova) alvo.tentativa ??= carta;
          return novo;
        }, `${alvo.nova ? 'Cadastra' : 'Atualiza'} ${carta.nome} (${carta.numero})`);
        avisar(`${carta.nome} ${alvo.nova ? 'está cadastrada' : 'foi atualizada'}. A loja pública atualiza em cerca de 1 minuto.`);
        if (aberta !== alvo) return; // o vendedor já saiu ou abriu outra carta
        fechar();
        limparBusca();
        if (!alvo.nova) return void painel.abrirAba('estoque');
        pegar('cad-busca').focus({ preventScroll: true });
        scrollTo({ top: 0 });
      } catch (erro) {
        mostrarRecado(pegar('cad-erro'), erro.message);
      }
    });
  }

  async function excluir() {
    const alvo = aberta;
    const { id, nome } = alvo.dados;
    const sim = await painel.confirmar({
      titulo: 'Excluir esta carta?',
      texto: `${nome} (${resumoVersao(alvo.dados)}) sai da loja e do estoque. Não dá para desfazer.`,
      acao: 'Excluir',
    });
    if (!sim || aberta !== alvo) return;
    await comEspera([pegar('cad-excluir'), pegar('cad-salvar'), pegar('cad-cancelar')], async () => {
      mostrarRecado(pegar('cad-erro'), '');
      try {
        await painel.gravarCartas((json) => excluirCarta(json, id), `Exclui ${nome}`);
        if (aberta === alvo) {
          fechar();
          painel.abrirAba('estoque');
        }
        avisar(`${nome} foi excluída. A loja pública atualiza em cerca de 1 minuto.`);
      } catch (erro) {
        mostrarRecado(pegar('cad-erro'), erro.message);
      }
    });
  }

  /** Botões − e +: param nos limites do campo. */
  function somarQuantidade(delta) {
    const campo = campos.quantidade;
    const nova = (Number.parseInt(campo.value, 10) || 0) + delta;
    campo.value = Math.min(QUANTIDADE_MAXIMA, Math.max(Number(campo.min), nova));
  }

  // -------------------------------------------------------- referência

  function criarLinhas() {
    const mapa = new Map();
    for (const { sigla, nome, descricao } of ESTADOS) {
      const no = clonar('tpl-ref');
      const radio = no.querySelector('input');
      no.dataset.estado = sigla;
      no.title = descricao;
      radio.value = sigla;
      escrever(no, { 'ref-estado': sigla, 'ref-descricao': nome });
      // click, e não change: tocar de novo na linha já marcada volta a usar o preço dela.
      radio.addEventListener('click', () => usarPrecoDa(sigla));
      mapa.set(sigla, { no, radio, centavos: null });
    }
    pegar('ref-tabela').replaceChildren(...[...mapa.values()].map((l) => l.no));
    return mapa;
  }

  const estadoEscolhido = () => ESTADOS.find(({ sigla }) => linhas.get(sigla).radio.checked)?.sigla ?? '';

  function usarPrecoDa(sigla) {
    const { centavos } = linhas.get(sigla);
    if (centavos) campos.preco.value = numeroBR(centavos);
    else if (!aberta.precoDigitado) campos.preco.value = '';
    else return; // sem referência, vale o que o vendedor digitou
    aberta.precoDigitado = false;
  }

  /** Recalcula tudo a partir do que já chegou. O preço do campo só acompanha se não foi digitado. */
  function desenharTabela() {
    const acabamento = campos.acabamento.value;
    const { nm, linhas: calculadas } = montarTabela({
      resultado: aberta.resultado,
      idioma: campos.idioma.value,
      acabamento,
      percentuais: painel.loja.percentuais,
      estimativaCentavos: estimativa(),
      nmManualCentavos: interpretarPreco(campos['nm-manual'].value),
    });
    for (const calculada of calculadas) {
      const { estado, centavos } = calculada;
      const linha = linhas.get(estado);
      linha.centavos = centavos;
      escrever(linha.no, { 'ref-preco': centavos ? formatarBRL(centavos) : '', 'ref-fonte': descreverFonte(calculada, nm, painel.loja.percentuais) });
    }
    const escolhido = estadoEscolhido();
    if (escolhido && !aberta.precoDigitado) usarPrecoDa(escolhido);
    desenharFalha();
  }

  const estimativa = () => converterParaCentavos(aberta.detalhe?.minimoEur(campos.acabamento.value), aberta.reaisPorEuro);

  /** Explica a falha e o que fazer agora. A estimativa pode chegar depois, por isso é refeita. */
  function desenharFalha() {
    if (!aberta.falha) return;
    let saida = 'Digite o preço NM que você encontrou.';
    if (aberta.resultado) saida = 'Continuam na tabela os preços da consulta anterior.';
    else if (estimativa()) saida = 'Use a estimativa ou digite o preço NM que você encontrou.';
    pegar('ref-status').textContent = `${aberta.falha} ${saida}`;
  }

  async function carregarEstimativa(alvo) {
    const { signal } = alvo.cancelar;
    const [detalhe, reaisPorEuro] = await Promise.all([
      alvo.detalhando,
      euroEmReais({ armazenamento: painel.armazenamento }),
    ]);
    if (signal.aborted) return;
    Object.assign(alvo, { detalhe, reaisPorEuro });
    desenharTabela();
  }

  async function carregarPreco(alvo, forcar = false) {
    const { signal } = alvo.cancelar;
    const aviso = pegar('ref-status');
    const tabela = pegar('ref-tabela');
    const botao = pegar('ref-atualizar');
    mostrarRecado(aviso, 'Consultando a Jornada Games. Leva até 1 minuto; você já pode preencher e salvar.', 'info');
    for (const no of [aviso, tabela]) no.setAttribute('aria-busy', 'true');
    botao.disabled = true;
    alvo.falha = '';
    let resultado;
    try {
      resultado = await consultarPreco({ github: painel.github, armazenamento: painel.armazenamento }, alvo.dados.carta, { signal, forcar });
    } catch (erro) {
      resultado = { status: 'erro', mensagem: erro.message };
    }
    if (signal.aborted) return;
    for (const no of [aviso, tabela]) no.removeAttribute('aria-busy');
    botao.disabled = false;
    if (resultado.status === 'ok') {
      alvo.resultado = resultado; // uma falha não apaga o preço que já estava na tela
      mostrarRecado(aviso, ['Preços da Jornada Games recebidos.', resultado.mensagem].filter(Boolean).join(' '), 'ok');
    } else {
      alvo.falha = resultado.mensagem || 'Não consegui consultar a Jornada Games.';
      mostrarRecado(aviso, alvo.falha, resultado.status === 'nao_encontrada' ? 'info' : 'erro');
    }
    desenharTabela();
  }

  // ----------------------------------------------------------- eventos

  document.getElementById('form-busca').addEventListener('submit', (e) => {
    e.preventDefault();
    buscar();
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    salvar();
  });
  pegar('cad-cancelar').addEventListener('click', () => {
    const { nova } = aberta;
    fechar();
    if (!nova) painel.abrirAba('estoque');
  });
  pegar('cad-excluir').addEventListener('click', excluir);
  pegar('cad-menos').addEventListener('click', () => somarQuantidade(-1));
  pegar('cad-mais').addEventListener('click', () => somarQuantidade(1));
  campos.preco.addEventListener('input', () => (aberta.precoDigitado = campos.preco.value.trim() !== ''));
  for (const nome of ['idioma', 'acabamento']) campos[nome].addEventListener('change', desenharTabela);
  campos.idioma.addEventListener('change', procurarImagem);
  campos['nm-manual'].addEventListener('input', desenharTabela);
  pegar('ref-atualizar').addEventListener('click', () => carregarPreco(aberta, true));

  return { editar, fechar, limparBusca, desenharUltimas };
}
