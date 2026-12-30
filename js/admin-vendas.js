// Aba "Vendas": o que já foi vendido, por dia, e o total.
import { contarItens } from './carrinho.js';
import { formatarBRL } from './dinheiro.js';
import { avisar, clonar, comEspera, escrever, mostrarImagem, pegar } from './dom.js';
import { desfazerVenda } from './estoque.js';

const formatoDia = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
const formatoHora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const somar = (vendas) => vendas.reduce((n, v) => n + v.precoCentavos, 0);
const contar = (vendas) => contarItens(vendas.map((carta) => ({ carta, quantidade: 1 })));

function nomeDoDia(data) {
  const ontem = new Date();
  ontem.setDate(ontem.getDate() - 1);
  const dia = data.toDateString();
  if (dia === new Date().toDateString()) return 'Hoje';
  return dia === ontem.toDateString() ? 'Ontem' : formatoDia.format(data);
}

export function iniciarVendas(painel) {
  const dias = pegar('ven-dias');

  async function desfazer(venda, botao) {
    const { cartaId, nome } = venda;
    const volta = painel.cartas.some((c) => c.id === cartaId);
    const sim = await painel.confirmar({
      titulo: 'Desfazer esta venda?',
      texto: `${nome} sai do total vendido${volta ? ' e volta para o estoque' : '. O anúncio foi excluído, então nada volta para o estoque'}.`,
      acao: 'Desfazer venda',
    });
    if (!sim) return;
    await comEspera([botao], async () => {
      try {
        const agora = new Date().toISOString();
        await painel.gravarCartas((json) => desfazerVenda(json, venda, agora), `Desfaz a venda de 1 ${nome}`);
        avisar(`${nome}: venda desfeita.`);
      } catch (erro) {
        avisar(erro.message, 'erro');
      }
    });
  }

  function noDaVenda(venda) {
    const no = clonar('tpl-venda');
    escrever(no, {
      'ven-nome': venda.nome,
      'ven-versao': [venda.numero, venda.versao].filter(Boolean).join(' · '),
      'ven-hora': formatoHora.format(new Date(venda.vendidaEm)),
      'ven-preco': formatarBRL(venda.precoCentavos),
    });
    mostrarImagem(pegar('ven-imagem', no), venda.imagem, venda.nome);
    const botao = pegar('ven-desfazer', no);
    botao.setAttribute('aria-label', `Desfazer a venda de ${venda.nome}`);
    botao.addEventListener('click', () => desfazer(venda, botao));
    return no;
  }

  function desenhar() {
    const vendas = painel.vendas.toSorted((a, b) => b.vendidaEm.localeCompare(a.vendidaEm));
    const grupos = Map.groupBy(vendas, (v) => new Date(v.vendidaEm).toDateString());
    escrever(document, { 'ven-total': formatarBRL(somar(vendas)), 'ven-quantidade': contar(vendas) });
    pegar('ven-vazio').hidden = vendas.length > 0;
    dias.replaceChildren(...[...grupos.values()].map((doDia) => {
      const no = clonar('tpl-dia');
      escrever(no, {
        'ven-dia-nome': nomeDoDia(new Date(doDia[0].vendidaEm)),
        'ven-dia-total': `${contar(doDia)}, ${formatarBRL(somar(doDia))}`,
      });
      pegar('ven-dia-lista', no).append(...doDia.map(noDaVenda));
      return no;
    }));
  }

  return { desenhar };
}
