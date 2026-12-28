// Vitrine e carrinho do comprador.
import { criarArmazenamento } from './armazenamento.js';
import { adicionar, contarCartas, definirQuantidade, linhas, quantidadeNoCarrinho, reconciliar, remover, totais, validarCarrinho } from './carrinho.js';
import { ARQUIVO_CARTAS, ARQUIVO_LOJA, PREFIXO } from './config.js';
import { formatarBRL } from './dinheiro.js';
import { ACABAMENTOS, estadoPorSigla, IDIOMAS, LOJA_PADRAO, resumoVersao, validarCartas, validarLoja } from './dominio.js';
import { avisar, clonar, escrever, escreverEstado, mostrarImagem, mostrarRecado, pegar, prepararDialogo } from './dom.js';
import { colecoesDe, filtrar, ordenar } from './filtros.js';
import { plural } from './texto.js';
import { urlWhatsapp } from './whatsapp.js';

const TEMPO_LIMITE = 15_000;
const armazenamento = criarArmazenamento();
const el = Object.fromEntries(
  [
    'loja-nome', 'loja-descricao', 'busca', 'filtro-colecao', 'filtro-estado', 'filtro-idioma', 'ordenar', 'limpar-filtros',
    'resultado-contagem', 'grade', 'vazio-loja', 'vazio-busca', 'erro-carga', 'tentar-novamente', 'abrir-carrinho', 'carrinho-contador',
    'detalhe', 'detalhe-fechar', 'detalhe-adicionar', 'carrinho', 'carrinho-lista', 'carrinho-vazio', 'carrinho-aviso', 'carrinho-total',
    'carrinho-finalizar', 'carrinho-motivo', 'carrinho-limpar', 'carrinho-fechar',
  ].map((id) => [id, pegar(id)]),
);
const FILTROS = ['busca', 'filtro-colecao', 'filtro-estado', 'filtro-idioma'];

let loja = LOJA_PADRAO;
let cartas = []; // só as que estão à venda
let itens = validarCarrinho(armazenamento.ler('carrinho'));
let avisosDoCarrinho = [];
let cartaAberta = null;
let carregada = false;
const nosDaGrade = new Map();
const nosDoCarrinho = new Map();

// ---------------------------------------------------------------- dados

async function lerArquivo(caminho) {
  const resposta = await fetch(caminho, { cache: 'no-store', signal: AbortSignal.timeout(TEMPO_LIMITE) });
  if (!resposta.ok) throw new Error(`${caminho}: ${resposta.status}`);
  return resposta.json();
}

async function buscarDados() {
  const [arquivoLoja, arquivoCartas] = await Promise.all([lerArquivo(ARQUIVO_LOJA), lerArquivo(ARQUIVO_CARTAS)]);
  loja = validarLoja(arquivoLoja);
  cartas = validarCartas(arquivoCartas).filter((c) => c.quantidade > 0);
  carregada = true;
  conferirCarrinho();
}

/** Aplica o estoque atual ao carrinho e acumula os avisos até o comprador vê-los. */
function conferirCarrinho() {
  const conferido = reconciliar(itens, cartas);
  itens = conferido.itens;
  avisosDoCarrinho = [...new Set([...avisosDoCarrinho, ...conferido.avisos])];
}

async function carregar() {
  el['erro-carga'].hidden = true;
  el.grade.hidden = false;
  el.grade.setAttribute('aria-busy', 'true');
  try {
    await buscarDados();
  } catch {
    el.grade.replaceChildren();
    el.grade.hidden = true;
    el['erro-carga'].hidden = false;
    return;
  } finally {
    el.grade.removeAttribute('aria-busy');
  }
  desenharTudo();
}

// --------------------------------------------------------------- vitrine

function desenharLoja() {
  document.title = loja.nome;
  el['loja-nome'].textContent = loja.nome;
  if (loja.descricao) el['loja-descricao'].textContent = loja.descricao;
}

function desenharColecoes() {
  const atual = el['filtro-colecao'].value;
  const opcoes = colecoesDe(cartas).map(({ valor, nome }) => new Option(nome, valor));
  el['filtro-colecao'].replaceChildren(el['filtro-colecao'].options[0], ...opcoes);
  el['filtro-colecao'].value = opcoes.some((o) => o.value === atual) ? atual : '';
}

function noDaCarta(carta) {
  const existente = nosDaGrade.get(carta.id);
  const no = existente ?? clonar('tpl-carta');
  if (!existente) {
    nosDaGrade.set(carta.id, no);
    pegar('carta-abrir', no).addEventListener('click', () => abrirDetalhe(carta.id));
    pegar('carta-adicionar', no).addEventListener('click', () => adicionarAoCarrinho(carta.id));
  }
  escrever(no, {
    'carta-nome': carta.nome,
    'carta-numero': carta.numero,
    'carta-idioma': carta.idioma,
    'carta-preco': formatarBRL(carta.precoCentavos),
  });
  escreverEstado(pegar('carta-estado', no), carta.estado);
  pegar('carta-idioma', no).title = IDIOMAS[carta.idioma];
  pegar('carta-estado', no).title = estadoPorSigla(carta.estado).nome;
  mostrarImagem(pegar('carta-imagem', no), carta.imagem, carta.nome);
  return no;
}

function desenharGrade() {
  const visiveis = ordenar(
    filtrar(cartas, { busca: el.busca.value, colecao: el['filtro-colecao'].value, estado: el['filtro-estado'].value, idioma: el['filtro-idioma'].value }),
    el.ordenar.value,
  );
  const filtrando = FILTROS.some((id) => el[id].value.trim());
  el.grade.replaceChildren(...visiveis.map(noDaCarta));
  el.grade.hidden = !visiveis.length;
  el['vazio-loja'].hidden = cartas.length > 0;
  el['vazio-busca'].hidden = !cartas.length || visiveis.length > 0;
  el['limpar-filtros'].hidden = !filtrando;
  el['resultado-contagem'].textContent = filtrando ? `${visiveis.length} de ${contarCartas(cartas.length)}` : contarCartas(cartas.length);
  marcarNoCarrinho();
}

function marcarNoCarrinho() {
  for (const carta of cartas) {
    const botao = nosDaGrade.has(carta.id) && pegar('carta-adicionar', nosDaGrade.get(carta.id));
    if (!botao) continue;
    const quantidade = quantidadeNoCarrinho(itens, carta.id);
    botao.dataset.noCarrinho = String(quantidade > 0);
    botao.setAttribute('aria-label', quantidade ? `${carta.nome}: ${quantidade} no carrinho. Adicionar mais` : `Adicionar ${carta.nome} ao carrinho`);
  }
}

// --------------------------------------------------------------- detalhe

function abrirDetalhe(id) {
  cartaAberta = cartas.find((c) => c.id === id);
  if (!cartaAberta) return;
  desenharDetalhe();
  el.detalhe.showModal();
  el.detalhe.querySelector('.detalhe-corpo').scrollTop = 0;
}

function desenharDetalhe() {
  const c = cartaAberta;
  escrever(el.detalhe, {
    'detalhe-nome': c.nome,
    'detalhe-numero': c.numero,
    'detalhe-colecao': c.colecao,
    'detalhe-raridade': c.raridade,
    'detalhe-idioma': IDIOMAS[c.idioma],
    'detalhe-acabamento': ACABAMENTOS[c.acabamento],
    'detalhe-preco': formatarBRL(c.precoCentavos),
    'detalhe-disponivel': plural(c.quantidade, 'disponível', 'disponíveis'),
    'detalhe-observacao': c.observacao,
  });
  escreverEstado(pegar('detalhe-estado'), c.estado, `${c.estado} · ${estadoPorSigla(c.estado).nome}`);
  mostrarImagem(pegar('detalhe-imagem'), c.imagem, c.nome, { tamanho: 'high', alt: `Carta ${c.nome}` });
  desenharBotaoDoDetalhe();
}

function desenharBotaoDoDetalhe() {
  if (!cartaAberta) return;
  const quantidade = quantidadeNoCarrinho(itens, cartaAberta.id);
  const completo = quantidade >= cartaAberta.quantidade;
  el['detalhe-adicionar'].disabled = completo;
  el['detalhe-adicionar'].textContent = completo ? 'Já está no carrinho' : quantidade ? `Adicionar mais uma (${quantidade} no carrinho)` : 'Adicionar ao carrinho';
}

// -------------------------------------------------------------- carrinho

function mudarCarrinho(novos) {
  itens = novos;
  armazenamento.gravar('carrinho', itens);
  desenharCarrinho();
}

function adicionarAoCarrinho(id) {
  const carta = cartas.find((c) => c.id === id);
  if (!carta) return;
  if (quantidadeNoCarrinho(itens, id) >= carta.quantidade) {
    avisar(carta.quantidade === 1 ? `${carta.nome} já está no carrinho. Só há 1 unidade.` : `Você já colocou as ${carta.quantidade} unidades de ${carta.nome}.`, 'info');
    return;
  }
  mudarCarrinho(adicionar(itens, carta));
  avisar(`${carta.nome} foi para o carrinho.`);
}

function noDoItem({ carta, quantidade }) {
  const existente = nosDoCarrinho.get(carta.id);
  const no = existente ?? clonar('tpl-item');
  const mudarPara = (delta) => {
    const atual = cartas.find((c) => c.id === carta.id);
    if (atual) mudarCarrinho(definirQuantidade(itens, atual, quantidadeNoCarrinho(itens, carta.id) + delta));
  };
  if (!existente) {
    nosDoCarrinho.set(carta.id, no);
    pegar('item-menos', no).addEventListener('click', () => mudarPara(-1));
    pegar('item-mais', no).addEventListener('click', () => mudarPara(1));
    pegar('item-remover', no).addEventListener('click', () => {
      mudarCarrinho(remover(itens, carta.id));
      el['carrinho-fechar'].focus();
    });
    pegar('item-remover', no).setAttribute('aria-label', `Remover ${carta.nome} do carrinho`);
    pegar('item-menos', no).setAttribute('aria-label', `Diminuir quantidade de ${carta.nome}`);
    pegar('item-mais', no).setAttribute('aria-label', `Aumentar quantidade de ${carta.nome}`);
  }
  escrever(no, {
    'item-nome': carta.nome,
    'item-detalhes': [carta.numero, resumoVersao(carta)].filter(Boolean).join(' · '),
    'item-preco': formatarBRL(carta.precoCentavos) + (quantidade > 1 ? ' cada' : ''),
    'item-quantidade': quantidade,
  });
  pegar('item-menos', no).disabled = quantidade <= 1;
  pegar('item-mais', no).disabled = quantidade >= carta.quantidade;
  mostrarImagem(pegar('item-imagem', no), carta.imagem, carta.nome);
  return no;
}

/** Só mexe nos nós que mudaram, para o foco do teclado continuar no botão tocado. */
function desenharItens(lista) {
  const novos = lista.map(noDoItem);
  for (const no of [...el['carrinho-lista'].children]) if (!novos.includes(no)) no.remove();
  novos.forEach((no, i) => {
    if (el['carrinho-lista'].children[i] !== no) el['carrinho-lista'].insertBefore(no, el['carrinho-lista'].children[i] ?? null);
  });
}

function desenharCarrinho() {
  const lista = linhas(itens, cartas);
  const { quantidade, centavos } = totais(lista);
  desenharItens(lista);
  // Antes de a loja carregar ainda não dá para conferir: mostra o que estava guardado.
  const contagem = carregada ? quantidade : itens.reduce((n, i) => n + i.quantidade, 0);
  el['carrinho-contador'].textContent = contagem;
  el['abrir-carrinho'].setAttribute('aria-label', `Carrinho, ${contarCartas(contagem)}`);
  el['carrinho-total'].textContent = formatarBRL(centavos);
  el['carrinho-vazio'].hidden = lista.length > 0;
  el['carrinho-lista'].hidden = !lista.length;
  const url = urlWhatsapp(loja, lista);
  el['carrinho-finalizar'].disabled = !url;
  mostrarRecado(el['carrinho-motivo'], lista.length && !url ? 'O vendedor ainda não cadastrou o WhatsApp. Seu carrinho fica salvo neste aparelho.' : '');
  mostrarRecado(el['carrinho-aviso'], avisosDoCarrinho.join(' '));
  marcarNoCarrinho();
  desenharBotaoDoDetalhe();
}

function desenharTudo() {
  desenharLoja();
  desenharColecoes();
  desenharGrade();
  desenharCarrinho();
}

async function abrirCarrinho() {
  desenharCarrinho();
  el.carrinho.showModal();
  if (!carregada) return;
  try {
    await buscarDados(); // o estoque pode ter mudado com a página aberta
  } catch {
    return; // segue com o que já estava na tela
  }
  armazenamento.gravar('carrinho', itens);
  desenharTudo();
}

function finalizar() {
  const url = urlWhatsapp(loja, linhas(itens, cartas));
  if (!url) return;
  const link = Object.assign(document.createElement('a'), { href: url, target: '_blank', rel: 'noopener noreferrer' });
  link.click();
}

// --------------------------------------------------------------- eventos

el.busca.addEventListener('input', desenharGrade);
for (const id of [...FILTROS.slice(1), 'ordenar']) el[id].addEventListener('change', desenharGrade);
el['limpar-filtros'].addEventListener('click', () => {
  for (const id of FILTROS) el[id].value = '';
  desenharGrade();
  el.busca.focus({ preventScroll: true });
});
el['tentar-novamente'].addEventListener('click', carregar);
el['detalhe-adicionar'].addEventListener('click', () => {
  el.detalhe.close(); // o aviso ficaria atrás da janela aberta
  adicionarAoCarrinho(cartaAberta.id);
});
el['abrir-carrinho'].addEventListener('click', abrirCarrinho);
el['carrinho-limpar'].addEventListener('click', () => {
  avisosDoCarrinho = [];
  mudarCarrinho([]);
});
el['carrinho-finalizar'].addEventListener('click', finalizar);
el.carrinho.addEventListener('close', () => {
  avisosDoCarrinho = [];
});
prepararDialogo(el.detalhe, el['detalhe-fechar']);
prepararDialogo(el.carrinho, el['carrinho-fechar']);

// Outra aba mudou o carrinho.
addEventListener('storage', (e) => {
  if (e.key !== null && e.key !== `${PREFIXO}carrinho`) return;
  itens = validarCarrinho(armazenamento.ler('carrinho'));
  if (carregada) conferirCarrinho();
  desenharCarrinho();
});

desenharCarrinho();
carregar();
