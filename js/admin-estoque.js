// Aba "Estoque": lista, busca, vender, repor e mudar preço ou quantidade na própria linha.
import { formatarBRL, interpretarPreco, numeroBR } from './dinheiro.js';
import { ACABAMENTOS, cartasDoDeck, ehDeck, QUANTIDADE_MAXIMA } from './dominio.js';
import { avisar, clonar, escrever, escreverEstado, mostrarImagem, pegar } from './dom.js';
import { desfazerVenda, editarCarta, resumir, somarUnidades, venderUnidade } from './estoque.js';
import { combinaBusca, ordenar } from './filtros.js';
import { plural } from './texto.js';

export function iniciarEstoque(painel, { editar }) {
  const lista = pegar('est-lista');
  const nos = new Map();
  let vendidas = false; // qual grupo está à mostra
  let redesenhando = false;
  /** Gravações na fila por carta: a lista é redesenhada enquanto elas esperam. */
  const pendentes = new Map();
  /** Vendas que falharam, com a hora usada: repetir com a mesma hora não desconta duas vezes. */
  const tentativas = new Map();

  /** Trava "Vendi 1" e a edição da carta enquanto houver gravação dela na fila. */
  function refletirEspera(id, no = nos.get(id)) {
    if (!no) return;
    const espera = pendentes.has(id);
    pegar('est-vender', no).disabled = espera;
    pegar('est-editar', no).disabled = espera;
    if (espera) pegar('est-vender', no).setAttribute('aria-busy', 'true');
    else pegar('est-vender', no).removeAttribute('aria-busy');
  }

  /** Devolve true se gravou. */
  async function gravar(id, mudar, mensagem) {
    pendentes.set(id, (pendentes.get(id) ?? 0) + 1);
    refletirEspera(id);
    try {
      await painel.gravarCartas(mudar, mensagem);
      return true;
    } catch (erro) {
      avisar(erro.message, 'erro');
      return false;
    } finally {
      if (pendentes.get(id) > 1) pendentes.set(id, pendentes.get(id) - 1);
      else pendentes.delete(id);
      refletirEspera(id);
    }
  }

  /** Vende (-1) ou repõe (+1) e oferece desfazer. `desfazendo`: a hora da operação anterior, que esta cancela. */
  async function somar(carta, delta, desfazendo = '') {
    const { id, nome } = carta;
    if (pendentes.has(id)) return;
    const vender = delta < 0;
    const operacao = `${id} ${delta} ${desfazendo}`;
    const atual = () => painel.cartas.find((c) => c.id === id);
    // Se a tela já mostra a tentativa anterior gravada, este toque é uma venda nova.
    if (atual()?.atualizadoEm === tentativas.get(operacao)) tentativas.delete(operacao);
    const agora = tentativas.get(operacao) ?? new Date().toISOString();
    tentativas.set(operacao, agora);
    const mudar = (json) => {
      if (vender && !desfazendo) return venderUnidade(json, carta, agora);
      if (desfazendo && !vender) return desfazerVenda(json, { cartaId: id, nome, vendidaEm: desfazendo }, agora);
      return somarUnidades(json, carta, delta, agora);
    };
    const acao = desfazendo ? `Desfaz a ${vender ? 'reposição' : 'venda'} de` : vender ? 'Vende' : 'Repõe';
    const gravou = await gravar(id, mudar, `${acao} 1 ${nome}`);
    devolverFoco(id);
    if (!gravou) return;
    tentativas.delete(operacao);
    const restam = atual()?.quantidade ?? 0;
    const saldo = restam ? `${restam === 1 ? 'resta' : 'restam'} ${restam}` : 'saiu da vitrine';
    const desfazer = { rotulo: 'Desfazer', fazer: () => somar(carta, -delta, agora) };
    if (desfazendo) avisar(`${nome}: desfeito. ${restam ? plural(restam, 'unidade', 'unidades') : 'Continua vendida'}.`);
    else if (vender) avisar(`${nome}: vendida 1, ${saldo}.`, 'ok', desfazer);
    else avisar(`${nome} voltou para a vitrine, com ${plural(restam, 'unidade', 'unidades')}.`, 'ok', desfazer);
  }

  /** O botão tocado saiu da tela com o redesenho: quem usa teclado continua na mesma carta, ou nos grupos se ela mudou de grupo. */
  function devolverFoco(id) {
    if (document.activeElement && document.activeElement !== document.body) return;
    const alvo = nos.has(id) ? pegar('est-vender', nos.get(id)) : pegar(vendidas ? 'est-ver-vendidas' : 'est-ver-venda');
    alvo.focus({ preventScroll: true });
  }

  /**
   * Campo que grava ao sair ou com Enter. Esc volta ao valor salvo.
   * `ler` devolve o valor novo ou null se não der para entender.
   */
  function ligarCampo(campo, carta, { valor, ler, nomeDoCampo, erro, descrever }) {
    const { nome } = carta;
    campo.value = valor;
    campo.dataset.salvo = valor;
    campo.setAttribute('aria-label', `${nomeDoCampo} de ${nome}`);
    campo.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') campo.value = valor;
      if (e.key === 'Enter' || e.key === 'Escape') campo.blur();
    });
    campo.addEventListener('blur', async () => {
      if (redesenhando || campo.disabled) return;
      if (campo.value.trim() === valor) {
        if (campo.closest('.est-item')?.dataset.antiga) setTimeout(desenhar); // a linha esperou a digitação: agora mostra o que mudou
        return;
      }
      const mudanca = ler(campo.value);
      if (!mudanca) {
        campo.value = valor;
        avisar(`${nome}: ${erro}`, 'erro');
        return;
      }
      if (Object.entries(mudanca).every(([chave, novo]) => carta[chave] === novo)) {
        campo.value = valor; // só escreveu o mesmo valor de outro jeito
        return;
      }
      campo.disabled = true;
      const gravou = await gravar(
        carta.id,
        (json) => editarCarta(json, carta, { ...carta, ...mudanca, atualizadoEm: new Date().toISOString() }),
        `Atualiza ${nome} (${carta.numero})`,
      );
      if (gravou) avisar(`${nome}: ${descrever(mudanca)}. A loja pública atualiza em cerca de 1 minuto.`);
      if (!campo.isConnected) return; // a gravação já redesenhou a linha
      campo.disabled = false;
      if (!gravou) campo.value = valor;
    });
  }

  function noDoItem(carta) {
    const no = clonar('tpl-estoque');
    const vendida = carta.quantidade === 0;
    const versao = ehDeck(carta) ? `${cartasDoDeck(carta)} cartas` : `${carta.idioma} · ${ACABAMENTOS[carta.acabamento]}`;
    no.dataset.id = carta.id;
    no.dataset.vendida = String(vendida);
    escrever(no, {
      'est-nome': carta.nome,
      'est-numero': carta.numero,
      'est-colecao': carta.colecao,
      'est-junto': `${carta.numero ? ' · ' : ''}${versao}`, // no celular a versão vem ao lado do número
      'est-versao': versao,
      'est-preco': formatarBRL(carta.precoCentavos),
      'est-quantidade': vendida ? '' : `${carta.quantidade} un.`,
      'est-vender': vendida ? 'Repor 1' : 'Vendi 1',
    });
    escreverEstado(pegar('est-estado', no), carta.estado);
    mostrarImagem(pegar('est-imagem', no), carta.imagem, carta.nome);

    ligarCampo(pegar('est-campo-preco', no), carta, {
      valor: numeroBR(carta.precoCentavos),
      ler: (texto) => {
        const precoCentavos = interpretarPreco(texto);
        return precoCentavos ? { precoCentavos } : null;
      },
      nomeDoCampo: 'Preço',
      erro: 'escreva o preço como 12,50. Nada foi mudado.',
      descrever: ({ precoCentavos }) => `preço agora é ${formatarBRL(precoCentavos)}`,
    });
    ligarCampo(pegar('est-campo-quantidade', no), carta, {
      valor: String(carta.quantidade),
      ler: (texto) => {
        const quantidade = Number(texto);
        return texto.trim() && Number.isInteger(quantidade) && quantidade >= 0 && quantidade <= QUANTIDADE_MAXIMA ? { quantidade } : null;
      },
      nomeDoCampo: 'Quantidade',
      erro: `a quantidade vai de 0 a ${QUANTIDADE_MAXIMA}. Nada foi mudado.`,
      descrever: ({ quantidade }) => (quantidade ? `quantidade agora é ${quantidade}` : 'saiu da vitrine'),
    });

    const botaoVender = pegar('est-vender', no);
    const botaoEditar = pegar('est-editar', no);
    botaoVender.setAttribute('aria-label', `${vendida ? 'Repor 1' : 'Vendi 1'}: ${carta.nome}`);
    botaoVender.addEventListener('click', () => somar(carta, vendida ? 1 : -1));
    botaoEditar.setAttribute('aria-label', `Editar ${carta.nome}`);
    botaoEditar.addEventListener('click', () => editar(carta));
    refletirEspera(carta.id, no);
    return no;
  }

  /**
   * Redesenha a lista guardando o foco. A linha com texto ainda não salvo fica como está: ao gravar,
   * ela é comparada com o que a pessoa via, e uma mudança do outro aparelho aparece como conflito.
   */
  function desenharLista(visiveis) {
    const ativo = lista.contains(document.activeElement) ? document.activeElement : null;
    const foco = ativo && { id: ativo.closest('.est-item').dataset.id, campo: ativo.dataset.testid };
    const digitando = ativo && 'salvo' in ativo.dataset && ativo.value !== ativo.dataset.salvo ? ativo.closest('.est-item') : null;
    if (digitando) digitando.dataset.antiga = 'true';
    redesenhando = true;
    nos.clear();
    for (const carta of visiveis) nos.set(carta.id, digitando?.dataset.id === carta.id ? digitando : noDoItem(carta));
    lista.replaceChildren(...nos.values());
    redesenhando = false;
    const novo = foco && nos.get(foco.id) && pegar(foco.campo, nos.get(foco.id));
    if (!novo) return;
    novo.focus({ preventScroll: true });
    if (!digitando && 'salvo' in novo.dataset) novo.select();
  }

  function desenhar() {
    const { cartas } = painel;
    const busca = pegar('est-busca').value;
    const doGrupo = (c) => (c.quantidade === 0) === vendidas;
    const visiveis = ordenar(cartas, 'recentes').filter((c) => doGrupo(c) && combinaBusca(c, busca));
    desenharLista(visiveis);

    const r = resumir(cartas);
    const valor = formatarBRL(r.centavos);
    escrever(document, {
      'est-unidades': `${cartas.some(ehDeck) ? plural(r.unidades, 'item', 'itens') : plural(r.unidades, 'carta', 'cartas')} à venda`,
      'est-valor': valor,
      'ind-unidades': r.unidades,
      'ind-valor': valor,
      'ind-vendidas': r.vendidas,
      'est-ver-venda': `À venda (${r.anuncios})`,
      'est-ver-vendidas': `Vendidas (${r.vendidas})`,
      'est-vazio-texto': busca.trim()
        ? 'Nada combina com a busca neste grupo. Confira a grafia ou veja o outro grupo.'
        : vendidas ? 'As cartas que acabarem aparecem aqui, prontas para repor.' : 'Use a aba Cadastrar para colocar cartas à venda.',
    });
    pegar('est-ver-venda').setAttribute('aria-pressed', String(!vendidas));
    pegar('est-ver-vendidas').setAttribute('aria-pressed', String(vendidas));
    pegar('est-quadro').hidden = !visiveis.length;
    pegar('est-vazio').hidden = visiveis.length > 0;
  }

  const verGrupo = (qual) => () => {
    vendidas = qual;
    desenhar();
  };
  pegar('est-ver-venda').addEventListener('click', verGrupo(false));
  pegar('est-ver-vendidas').addEventListener('click', verGrupo(true));
  pegar('est-busca').addEventListener('input', desenhar);
  return { desenhar };
}
