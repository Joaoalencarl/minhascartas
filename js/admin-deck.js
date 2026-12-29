// Aba "Cadastrar", modo deck: decklist colada, imagem montada na hora e preço digitado.
import { interpretarPreco, numeroBR } from './dinheiro.js';
import { capaSugerida, escreverDecklist, lerDecklist } from './deck.js';
import { cartasDoDeck, QUANTIDADE_MAXIMA, validarCarta } from './dominio.js';
import { avisar, comEspera, desenharDeck, mostrarRecado, pegar } from './dom.js';
import { editarCarta, excluirCarta, incluirCarta } from './estoque.js';
import { criarTcgdex } from './tcgdex.js';
import { plural } from './texto.js';

const ESPERA_DA_DIGITACAO = 500;
const chave = ({ nome, codigo }) => codigo || nome;

export function iniciarDeck(painel) {
  const tcgdex = criarTcgdex();
  const form = pegar('deck-form');
  const status = pegar('deck-status');
  const imagem = pegar('deck-imagem');
  const campos = Object.fromEntries(['nome', 'lista', 'descricao', 'preco', 'quantidade'].map((c) => [c, pegar(`deck-${c}`)]));
  const botoes = ['deck-salvar', 'deck-cancelar', 'deck-excluir'].map((id) => pegar(id));
  let aberto = null;
  let relogio;

  /** `deck`: um existente ou, sem ele, um formulário em branco. */
  function abrir(deck = null, { nova = !deck } = {}) {
    aberto?.cancelar.abort();
    clearTimeout(relogio);
    aberto = {
      dados: deck,
      // O id nasce aqui: se a gravação cair no meio e for repetida, não duplica o deck.
      id: nova ? crypto.randomUUID() : deck.id,
      nova,
      lista: deck?.lista ?? [],
      prontas: new Map((deck?.lista ?? []).filter((l) => l.imagem).map((l) => [chave(l), l])), // pelo que foi digitado: o nome volta traduzido
      capa: deck?.imagem ?? '',
      cancelar: new AbortController(),
      montando: null,
      tentativa: undefined, // deck novo já enviado ao GitHub, talvez sem resposta
    };
    campos.nome.value = deck?.nome ?? '';
    campos.lista.value = escreverDecklist(aberto.lista);
    campos.descricao.value = deck?.observacao ?? '';
    campos.preco.value = deck ? numeroBR(deck.precoCentavos) : '';
    campos.quantidade.value = nova ? 1 : deck.quantidade;
    campos.quantidade.min = nova ? 1 : 0;
    pegar('deck-excluir').hidden = nova;
    pegar('deck-salvar').textContent = nova ? 'Salvar deck' : 'Salvar mudanças';
    mostrarRecado(pegar('deck-erro'), '');
    mostrarRecado(status, '');
    desenhar();
    scrollTo({ top: 0 });
  }

  function desenhar() {
    const { lista, capa } = aberto;
    pegar('deck-previa').hidden = !lista.length;
    if (!lista.length) return;
    pegar('deck-total').textContent = plural(cartasDoDeck({ lista }), 'carta', 'cartas');
    desenharDeck(imagem, lista, { escolhida: capa, aoTocar: (linha) => {
      if (!linha.imagem) return;
      aberto.capa = linha.imagem;
      desenhar();
      imagem.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    } });
  }

  /** Relê o texto e procura só as cartas que ainda não têm imagem. */
  function montar() {
    clearTimeout(relogio);
    const alvo = aberto;
    alvo.cancelar.abort();
    alvo.cancelar = new AbortController();
    const { signal } = alvo.cancelar;
    const { linhas, ignoradas } = lerDecklist(campos.lista.value);
    const { prontas } = alvo;
    const montando = (async () => {
      let erro = '';
      const faltam = linhas.filter((l) => !prontas.has(chave(l)));
      if (faltam.length) {
        mostrarRecado(status, 'Montando a imagem do deck…', 'info');
        status.setAttribute('aria-busy', 'true');
        try {
          const achadas = await tcgdex.montarDeck(faltam, signal);
          achadas.forEach((l, i) => l.imagem && prontas.set(chave(faltam[i]), l));
        } catch (e) {
          erro = e.message;
        }
      }
      if (signal.aborted) return;
      status.removeAttribute('aria-busy');
      alvo.lista = linhas.map((l) => ({ ...l, imagem: '', ...prontas.get(chave(l)), quantidade: l.quantidade }));
      if (!alvo.capa || !alvo.lista.some((l) => l.imagem === alvo.capa)) alvo.capa = capaSugerida(alvo.lista);
      desenhar();
      const semImagem = alvo.lista.filter((l) => !l.imagem).map((l) => l.nome);
      const recados = [
        erro,
        ignoradas.length && `Não entendi: ${ignoradas.slice(0, 3).join('; ')}${ignoradas.length > 3 ? '…' : ''}. Comece a linha pela quantidade, como 4 Arven.`,
        !erro && semImagem.length && `Sem imagem: ${semImagem.join(', ')}. Confira o nome ou o código.`,
      ].filter(Boolean);
      mostrarRecado(status, recados.join(' '), erro ? 'erro' : 'info');
    })();
    alvo.montando = montando;
    return montando;
  }

  function lerCampos() {
    const nome = campos.nome.value.trim();
    if (!nome) throw new Error('Dê um nome ao deck.');
    if (!aberto.lista.length) throw new Error('Cole a decklist, com uma carta por linha.');
    const precoCentavos = interpretarPreco(campos.preco.value);
    if (!precoCentavos) throw new Error('Informe o preço, como 250,00.');
    const quantidade = Number(campos.quantidade.value);
    const minimo = aberto.nova ? 1 : 0;
    if (campos.quantidade.value.trim() === '' || !Number.isInteger(quantidade) || quantidade < minimo || quantidade > QUANTIDADE_MAXIMA) {
      throw new Error(`A quantidade precisa ser um número inteiro de ${minimo} a ${QUANTIDADE_MAXIMA}.`);
    }
    const agora = new Date().toISOString();
    return validarCarta({
      id: aberto.id, tipo: 'deck', nome, lista: aberto.lista, imagem: aberto.capa, precoCentavos, quantidade,
      observacao: campos.descricao.value, criadoEm: aberto.nova ? agora : aberto.dados.criadoEm, atualizadoEm: agora,
    });
  }

  function salvar() {
    return comEspera(botoes, async () => {
      const alvo = aberto;
      mostrarRecado(pegar('deck-erro'), '');
      try {
        await montar(); // salvou antes de a imagem ficar pronta
        if (aberto !== alvo) return;
        const deck = lerCampos();
        await painel.gravarCartas((json) => {
          const novo = alvo.nova ? incluirCarta(json, deck, alvo.tentativa) : editarCarta(json, alvo.dados, deck);
          if (alvo.nova) alvo.tentativa ??= deck;
          return novo;
        }, `${alvo.nova ? 'Cadastra' : 'Atualiza'} o deck ${deck.nome}`);
        avisar(`${deck.nome} ${alvo.nova ? 'está cadastrado' : 'foi atualizado'}. A loja pública atualiza em cerca de 1 minuto.`);
        if (aberto === alvo) sair();
      } catch (erro) {
        mostrarRecado(pegar('deck-erro'), erro.message);
      }
    });
  }

  async function excluir() {
    const alvo = aberto;
    const { id, nome } = alvo.dados;
    const sim = await painel.confirmar({ titulo: 'Excluir este deck?', texto: `${nome} sai da loja e do estoque. Não dá para desfazer.`, acao: 'Excluir' });
    if (!sim || aberto !== alvo) return;
    await comEspera([pegar('deck-excluir'), pegar('deck-salvar'), pegar('deck-cancelar')], async () => {
      mostrarRecado(pegar('deck-erro'), '');
      try {
        await painel.gravarCartas((json) => excluirCarta(json, id), `Exclui o deck ${nome}`);
        if (aberto === alvo) sair();
        avisar(`${nome} foi excluído. A loja pública atualiza em cerca de 1 minuto.`);
      } catch (erro) {
        mostrarRecado(pegar('deck-erro'), erro.message);
      }
    });
  }

  /** Terminou ou desistiu: volta para onde estava. */
  function sair() {
    const { nova } = aberto;
    mostrarModo('carta');
    if (!nova) painel.abrirAba('estoque');
  }

  /** "carta" ou "deck". Sair do deck descarta o que estava aberto. */
  function mostrarModo(modo) {
    const deck = modo === 'deck';
    pegar('cad-modo-carta').setAttribute('aria-pressed', String(!deck));
    pegar('cad-modo-deck').setAttribute('aria-pressed', String(deck));
    form.hidden = !deck;
    if (!deck) {
      aberto?.cancelar.abort();
      clearTimeout(relogio);
      aberto = null;
    }
  }

  /** Abre um deck para mudar ou, com `nova`, uma cópia dele. */
  function editar(deck, opcoes) {
    painel.abrirAba('cadastrar');
    mostrarModo('deck');
    abrir(deck, opcoes);
    campos.nome.focus({ preventScroll: true });
  }

  function somarQuantidade(delta) {
    const nova = (Number.parseInt(campos.quantidade.value, 10) || 0) + delta;
    campos.quantidade.value = Math.min(QUANTIDADE_MAXIMA, Math.max(Number(campos.quantidade.min), nova));
  }

  pegar('cad-modo-carta').addEventListener('click', () => mostrarModo('carta'));
  pegar('cad-modo-deck').addEventListener('click', () => {
    if (aberto) return;
    mostrarModo('deck');
    abrir();
  });
  campos.lista.addEventListener('input', () => {
    clearTimeout(relogio);
    relogio = setTimeout(montar, ESPERA_DA_DIGITACAO);
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    salvar();
  });
  pegar('deck-cancelar').addEventListener('click', sair);
  pegar('deck-excluir').addEventListener('click', excluir);
  pegar('deck-menos').addEventListener('click', () => somarQuantidade(-1));
  pegar('deck-mais').addEventListener('click', () => somarQuantidade(1));

  return { editar, fechar: () => mostrarModo('carta') };
}
