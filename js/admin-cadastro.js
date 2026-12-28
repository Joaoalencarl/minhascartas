// Aba "Cadastrar": busca no catálogo, formulário da carta e tabela de referência de preço.
import { converterParaCentavos, euroEmReais } from './cambio.js';
import { formatarBRL, interpretarPreco, numeroBR } from './dinheiro.js';
import { ESTADOS, QUANTIDADE_MAXIMA } from './dominio.js';
import { avisar, clonar, comEspera, escrever, mostrarImagem, mostrarRecado, pegar } from './dom.js';
import { salvarCarta } from './estoque.js';
import { consultarPreco } from './preco.js';
import { montarTabela } from './referencia.js';
import { criarTcgdex } from './tcgdex.js';

const TEMPO_DO_DETALHE = 8000;
const URL_LIGA = 'https://www.ligapokemon.com.br/?view=cards/search&card=';

export function iniciarCadastro(painel) {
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

  // -------------------------------------------------------- formulário

  function editar(carta) {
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
      precoDigitado: !nova, // o preço salvo é uma escolha do vendedor: a referência não mexe nele
      resultado: null,
      reaisPorEuro: null,
      falha: '', // por que a última consulta à Jornada não trouxe preço
    };
    escrever(form, { 'cad-nome': dados.nome, 'cad-colecao': [dados.colecao, dados.numero, dados.raridade].filter(Boolean).join(' · ') });
    mostrarImagem(pegar('cad-imagem'), dados.imagem, dados.nome, { alt: `Carta ${dados.nome}` });
    for (const [nome, campo] of Object.entries(campos)) campo.value = valores[nome] ?? '';
    campos.quantidade.min = nova ? 1 : 0;
    for (const [sigla, { radio }] of linhas) radio.checked = sigla === valores.estado;
    pegar('ref-liga').href = URL_LIGA + encodeURIComponent(dados.nome);
    pegar('cad-salvar').textContent = nova ? 'Salvar carta' : 'Salvar mudanças';
    mostrarRecado(pegar('cad-erro'), '');
    form.hidden = false;
    pegar('cad-nome').tabIndex = -1;
    pegar('cad-nome').focus({ preventScroll: true });
    scrollTo({ top: 0 });
    desenharTabela();
    carregarEstimativa(aberta);
    carregarPreco(aberta);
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
    const { id, carta, nome, numero, colecao, colecaoId, raridade, imagem, criadoEm } = aberta.dados;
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
    return comEspera([pegar('cad-salvar'), pegar('cad-cancelar')], async () => {
      const alvo = aberta;
      mostrarRecado(pegar('cad-erro'), '');
      try {
        const carta = lerCampos();
        await painel.gravarCartas((json) => salvarCarta(json, carta), `${alvo.nova ? 'Cadastra' : 'Atualiza'} ${carta.nome} (${carta.numero})`);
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
    for (const { estado, centavos, fonte } of calculadas) {
      const linha = linhas.get(estado);
      linha.centavos = centavos;
      escrever(linha.no, { 'ref-preco': centavos ? formatarBRL(centavos) : '', 'ref-fonte': descreverFonte(fonte, estado, nm) });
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

  function descreverFonte(fonte, estado, nm) {
    const percentual = `${painel.loja.percentuais[estado]}% do NM`;
    if (fonte === 'jornada') return 'Menor anúncio na Jornada Games';
    if (fonte === 'estimativa') return estado === 'NM' ? 'Estimativa internacional' : `Estimativa, ${percentual}`;
    if (fonte !== 'calculado') return '';
    if (estado !== 'NM') return `Calculado, ${percentual}`;
    return { manual: 'Calculado com o preço que você digitou', mercado: 'Calculado pelo valor de mercado', outro_acabamento: 'Calculado por outro acabamento' }[nm.origem];
  }

  async function carregarEstimativa(alvo) {
    const { signal } = alvo.cancelar;
    const [detalhe, reaisPorEuro] = await Promise.all([
      alvo.detalhe ?? tcgdex.detalhar(alvo.dados.carta, signal).catch(() => null),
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
  campos.preco.addEventListener('input', () => (aberta.precoDigitado = campos.preco.value.trim() !== ''));
  for (const nome of ['idioma', 'acabamento']) campos[nome].addEventListener('change', desenharTabela);
  campos['nm-manual'].addEventListener('input', desenharTabela);
  pegar('ref-atualizar').addEventListener('click', () => carregarPreco(aberta, true));

  return { editar, fechar, limparBusca };
}
