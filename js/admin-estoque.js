// Aba "Estoque": lista, busca, marcar como vendida e excluir.
import { formatarBRL } from './dinheiro.js';
import { resumoVersao } from './dominio.js';
import { avisar, clonar, comEspera, escrever, mostrarImagem, pegar } from './dom.js';
import { excluirCarta, marcarVendida, resumir } from './estoque.js';
import { combinaBusca, ordenar } from './filtros.js';
import { plural } from './texto.js';

const PRAZO = 'A loja pública atualiza em cerca de 1 minuto.';

export function iniciarEstoque(painel, { editar }) {
  const lista = pegar('est-lista');

  function noDoItem(carta) {
    const no = clonar('tpl-estoque');
    const vendida = carta.quantidade === 0;
    no.dataset.vendida = String(vendida);
    escrever(no, {
      'est-nome': carta.nome,
      'est-detalhes': [carta.numero, carta.colecao, resumoVersao(carta)].filter(Boolean).join(' · '),
      'est-preco': formatarBRL(carta.precoCentavos),
      'est-quantidade': vendida ? 'Vendida' : plural(carta.quantidade, 'unidade', 'unidades'),
    });
    mostrarImagem(pegar('est-imagem', no), carta.imagem, carta.nome);

    const botoes = ['est-vendida', 'est-excluir', 'est-editar'].map((id) => pegar(id, no));
    const [botaoVendida, botaoExcluir, botaoEditar] = botoes;
    botaoVendida.hidden = vendida;
    botaoVendida.setAttribute('aria-label', `Marcar vendida: ${carta.nome}`);
    botaoExcluir.setAttribute('aria-label', `Excluir ${carta.nome}`);
    botaoEditar.setAttribute('aria-label', `Editar ${carta.nome}`);

    const gravar = (botao, mudar, mensagem, aviso) =>
      comEspera([botao, ...botoes.filter((b) => b !== botao)], async () => {
        try {
          await painel.gravarCartas(mudar, mensagem);
          avisar(`${aviso} ${PRAZO}`);
        } catch (erro) {
          avisar(erro.message, 'erro');
        }
      });

    botaoEditar.addEventListener('click', () => editar(carta));
    botaoVendida.addEventListener('click', async () => {
      const varias = carta.quantidade > 1;
      const sim = !varias || (await painel.confirmar({
        titulo: `Marcar as ${carta.quantidade} unidades como vendidas?`,
        texto: `${carta.nome} sai da vitrine. Se vendeu só uma parte, toque em Editar e mude a quantidade.`,
        acao: 'Marcar vendidas',
      }));
      if (!sim) return;
      const agora = new Date().toISOString();
      gravar(botaoVendida, (json) => marcarVendida(json, carta.id, agora), `Marca ${carta.nome} como vendida`, `${carta.nome} saiu da vitrine.`);
    });
    botaoExcluir.addEventListener('click', async () => {
      const sim = await painel.confirmar({
        titulo: 'Excluir esta carta?',
        texto: `${carta.nome} (${resumoVersao(carta)}) sai da loja e do estoque. Não dá para desfazer.`,
        acao: 'Excluir',
      });
      if (sim) gravar(botaoExcluir, (json) => excluirCarta(json, carta.id), `Exclui ${carta.nome}`, `${carta.nome} foi excluída.`);
    });
    return no;
  }

  function desenhar() {
    const { cartas } = painel;
    const recentes = ordenar(cartas, 'recentes').filter((c) => combinaBusca(c, pegar('est-busca').value));
    const visiveis = [...recentes.filter((c) => c.quantidade > 0), ...recentes.filter((c) => c.quantidade === 0)];
    lista.replaceChildren(...visiveis.map(noDoItem));
    pegar('est-vazio').hidden = visiveis.length > 0;
    const r = resumir(cartas);
    pegar('est-resumo').textContent = [
      `${plural(r.unidades, 'carta', 'cartas')} à venda`,
      formatarBRL(r.centavos),
      r.vendidas && plural(r.vendidas, 'vendida', 'vendidas'),
    ].filter(Boolean).join(' · ');
  }

  pegar('est-busca').addEventListener('input', desenhar);
  return { desenhar };
}
