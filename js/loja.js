// Vitrine e carrinho do comprador.
import { criarArmazenamento } from './armazenamento.js';
import { adicionar, contarCartas, contarItens, definirQuantidade, linhas, quantidadeNoCarrinho, reconciliar, remover, totais, validarCarrinho } from './carrinho.js';
import { ARQUIVO_CARTAS, ARQUIVO_LOJA, PREFIXO } from './config.js';
import { formatarBRL, interpretarPreco } from './dinheiro.js';
import { ACABAMENTOS, avisoDaImagem, cartasDoDeck, ehDeck, ESTADOS, estadoPorSigla, IDIOMAS, linguaTrocada, LOJA_PADRAO, outraVersao, resumoVersao, validarCartas, validarLoja } from './dominio.js';
import { avisar, clonar, desenharDeck, escrever, escreverEstado, mostrarImagem, mostrarRecado, pegar, prepararDialogo } from './dom.js';
import { colecoesDe, filtrar, numerosDePagina, ordenar, paginar } from './filtros.js';
import { plural } from './texto.js';
import { montarMensagem, urlPergunta, urlWhatsapp } from './whatsapp.js';

const TEMPO_LIMITE = 15_000;
const armazenamento = criarArmazenamento();
const el = Object.fromEntries(
  [
    'loja-nome', 'loja-descricao', 'busca', 'filtros-ativos', 'paginas', 'paginas-numeros', 'pagina-atual', 'pagina-anterior', 'pagina-proxima', 'filtro-colecao', 'filtro-estado', 'filtro-idioma', 'ordenar', 'limpar-filtros',
    'resultado-contagem', 'grade', 'vazio-loja', 'vazio-busca', 'erro-carga', 'tentar-novamente',
    'barra-carrinho', 'barra-total', 'abrir-carrinho', 'carrinho-contador', 'carrinho-recado-barra',
    'detalhe', 'detalhe-fechar', 'detalhe-adicionar', 'detalhe-passos', 'detalhe-menos', 'detalhe-mais', 'detalhe-quantidade',
    'detalhe-deck', 'detalhe-deck-cartas', 'detalhe-ampliar', 'detalhe-escala', 'detalhe-perguntar', 'detalhe-compartilhar', 'detalhe-compartilhar-texto', 'ampliada', 'ampliada-fechar', 'ampliada-imagem',
    'carrinho', 'carrinho-lista', 'carrinho-vazio', 'carrinho-aviso', 'carrinho-quantidade', 'carrinho-total',
    'carrinho-desfeito', 'carrinho-desfeito-texto', 'carrinho-desfazer', 'carrinho-proposta', 'carrinho-proposta-erro', 'carrinho-recado',
    'carrinho-ver-mensagem', 'carrinho-mensagem', 'carrinho-finalizar', 'carrinho-motivo', 'carrinho-limpar', 'carrinho-fechar',
  ].map((id) => [id, pegar(id)]),
);
const CAMPOS_DO_PEDIDO = ['carrinho-proposta', 'carrinho-recado'];
const FILTROS = ['busca', 'filtro-colecao', 'filtro-estado', 'filtro-idioma'];

let loja = LOJA_PADRAO;
let cartas = []; // só as que estão à venda
let itens = validarCarrinho(armazenamento.ler('carrinho'));
let avisosDoCarrinho = [];
let cartaAberta = null;
let carregada = false;
let pagina = 1;
const nosDaGrade = new Map();
const nosDoCarrinho = new Map();
/** No computador o carrinho fica sempre aberto ao lado das cartas; nos outros, é uma janela. */
const telaLarga = matchMedia('(min-width: 1024px)');
/** Itens de antes de remover ou esvaziar, para o Desfazer. */
let antesDeRemover = null;
let recadoDaBarra = '';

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
  abrirCartaDoEndereco();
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
    pegar('carta-adicionar', no).addEventListener('click', () => mudarNaGrade(carta.id, 1));
    pegar('carta-menos', no).addEventListener('click', () => mudarNaGrade(carta.id, -1));
    pegar('carta-passos', no).setAttribute('aria-label', `${carta.nome}: quantidade no carrinho`);
    pegar('carta-adicionar', no).setAttribute('aria-label', `Adicionar ${carta.nome} ao carrinho`);
    pegar('carta-menos', no).setAttribute('aria-label', `Tirar ${carta.nome} do carrinho`);
  }
  escrever(no, {
    'carta-nome': carta.nome,
    'carta-numero': ehDeck(carta) ? `${cartasDoDeck(carta)} cartas` : carta.numero,
    'carta-unidades': carta.quantidade > 1 ? `${carta.quantidade} un.` : '',
    'carta-idioma': carta.idioma,
    'carta-acabamento': ACABAMENTOS[carta.acabamento] ?? '',
    'carta-preco': formatarBRL(carta.precoCentavos),
  });
  escreverEstado(pegar('carta-estado', no), carta.estado);
  no.dataset.deck = String(ehDeck(carta));
  pegar('carta-idioma', no).title = IDIOMAS[carta.idioma] ?? '';
  pegar('carta-estado', no).title = estadoPorSigla(carta.estado)?.nome ?? '';
  mostrarImagem(pegar('carta-imagem', no), carta.imagem, carta.nome, { aviso: ehDeck(carta) ? 'Deck completo' : avisoDaImagem(carta) });
  return no;
}

function desenharGrade() {
  const achadas = ordenar(
    filtrar(cartas, { busca: el.busca.value, colecao: el['filtro-colecao'].value, estado: el['filtro-estado'].value, idioma: el['filtro-idioma'].value }),
    el.ordenar.value,
  );
  const filtrando = FILTROS.some((id) => el[id].value.trim());
  const { itens: visiveis, ...paginacao } = paginar(achadas, pagina);
  pagina = paginacao.pagina;
  const foco = document.activeElement;
  el.grade.replaceChildren(...visiveis.map(noDaCarta));
  if (el.grade.contains(foco)) foco.focus({ preventScroll: true }); // recolocar o nó tira o foco dele
  el.grade.hidden = !visiveis.length;
  el['vazio-loja'].hidden = cartas.length > 0;
  el['vazio-busca'].hidden = !cartas.length || visiveis.length > 0;
  el['limpar-filtros'].hidden = !filtrando;
  el['resultado-contagem'].textContent = filtrando ? `${achadas.length} de ${contarAnuncios()}` : contarAnuncios();
  el['filtros-ativos'].textContent = filtrosAtivos().join(' · ');
  desenharPaginas(paginacao.total);
  marcarNoCarrinho();
}

const contarAnuncios = () => contarItens(cartas.map((carta) => ({ carta, quantidade: 1 })));

/** Os filtros são só ícones: aqui aparece por extenso o que está escolhido. */
function filtrosAtivos() {
  const busca = el.busca.value.trim();
  const escolhidos = [...FILTROS.slice(1), 'ordenar'].filter((id) => el[id].selectedIndex > 0).map((id) => el[id].selectedOptions[0].text);
  return [busca && `“${busca}”`, ...escolhidos].filter(Boolean);
}

function desenharPaginas(total) {
  el.paginas.hidden = total < 2;
  el['pagina-atual'].textContent = `Página ${pagina} de ${total}`;
  el['pagina-anterior'].disabled = pagina === 1;
  el['pagina-proxima'].disabled = pagina === total;
  el['paginas-numeros'].replaceChildren(...numerosDePagina(pagina, total).map((n) => {
    if (n === null) return Object.assign(document.createElement('span'), { textContent: '…' });
    const botao = Object.assign(document.createElement('button'), { type: 'button', className: 'pagina', textContent: n, ariaLabel: `Página ${n}` });
    if (n === pagina) botao.setAttribute('aria-current', 'page');
    botao.addEventListener('click', () => irParaPagina(n));
    return botao;
  }));
}

function irParaPagina(n) {
  pagina = n;
  desenharGrade();
  voltarAoInicio();
  document.getElementById('cartas').focus({ preventScroll: true }); // o botão tocado pode ter sumido
}

/** Filtro, busca e ordem começam sempre da primeira página. */
function refazerBusca() {
  pagina = 1;
  desenharGrade();
  voltarAoInicio();
}

/** Mostra os filtros e o começo do resultado, se ficaram para cima. */
function voltarAoInicio() {
  const lista = document.getElementById('cartas');
  if (lista.getBoundingClientRect().top < 0) lista.scrollIntoView();
}

/** Um item: − +. No limite do estoque, a quantidade ocupa o lugar do +. */
function marcarNoCarrinho() {
  for (const carta of cartas) {
    const no = nosDaGrade.get(carta.id);
    if (!no) continue;
    const quantidade = quantidadeNoCarrinho(itens, carta.id);
    const noLimite = quantidade >= carta.quantidade;
    const numero = pegar('carta-no-carrinho', no);
    pegar('carta-passos', no).dataset.noCarrinho = String(quantidade > 0);
    pegar('carta-menos', no).hidden = !quantidade;
    pegar('carta-adicionar', no).hidden = noLimite;
    numero.hidden = !noLimite && quantidade < 2;
    numero.textContent = quantidade || '';
    numero.title = noLimite ? 'Todas as unidades disponíveis' : '';
  }
}

/** Soma ou tira uma unidade; se o botão tocado sumir, o foco passa para o outro. */
function mudarNaGrade(id, delta) {
  const carta = cartas.find((c) => c.id === id);
  if (!carta) return;
  recadoDaBarra = delta > 0 ? `${carta.nome} no carrinho` : '';
  mudarCarrinho(delta > 0 ? adicionar(itens, carta) : definirQuantidade(itens, carta, quantidadeNoCarrinho(itens, id) - 1));
  const no = nosDaGrade.get(id);
  const [mais, menos] = [pegar('carta-adicionar', no), pegar('carta-menos', no)];
  if (delta > 0 && mais.hidden) menos.focus({ preventScroll: true });
  if (delta < 0 && menos.hidden) mais.focus({ preventScroll: true });
}

// --------------------------------------------------------------- detalhe

const enderecoDaCarta = (id) => `${location.origin}${location.pathname}#carta=${encodeURIComponent(id)}`;

function abrirDetalhe(id) {
  cartaAberta = cartas.find((c) => c.id === id);
  if (!cartaAberta) return;
  desenharDetalhe();
  el['detalhe-compartilhar-texto'].textContent = 'Compartilhar';
  // O endereço da página passa a ser o da carta: copiar da barra do navegador também funciona.
  history.replaceState(null, '', enderecoDaCarta(id));
  if (!el.detalhe.open) el.detalhe.showModal();
  el.detalhe.querySelector('.detalhe-corpo').scrollTop = 0;
}

/** Abre a carta de um link compartilhado: index.html#carta=<id>. */
function abrirCartaDoEndereco() {
  if (!location.hash.startsWith('#carta=')) return;
  const id = new URLSearchParams(location.hash.slice(1)).get('carta');
  if (cartas.some((c) => c.id === id)) return void abrirDetalhe(id);
  limparEndereco();
  avisar('Esta carta não está mais à venda. Veja as outras.');
}

function limparEndereco() {
  history.replaceState(null, '', location.pathname + location.search);
}

function desenharDetalhe() {
  const c = cartaAberta;
  const deck = ehDeck(c);
  el.detalhe.dataset.deck = String(deck);
  el['detalhe-deck'].hidden = !deck;
  escrever(el.detalhe, {
    'detalhe-nome': c.nome,
    'detalhe-colecao': deck ? resumoVersao(c) : c.colecao,
    'detalhe-preco': formatarBRL(c.precoCentavos),
    'detalhe-disponivel': plural(c.quantidade, 'disponível', 'disponíveis'),
    'detalhe-deck-descricao': deck ? c.observacao : '',
  });
  if (deck) desenharDeck(el['detalhe-deck-cartas'], c.lista, { aoTocar: (l) => l.imagem && ampliar(l) });
  else desenharDetalheDaCarta(c);
  const pergunta = urlPergunta(loja, c, enderecoDaCarta(c.id));
  el['detalhe-perguntar'].hidden = !pergunta;
  if (pergunta) el['detalhe-perguntar'].href = pergunta;
  desenharQuantidadeDoDetalhe();
}

function desenharDetalheDaCarta(c) {
  const estado = estadoPorSigla(c.estado);
  const lingua = linguaTrocada(c);
  const avisoLingua = lingua && `A imagem é da versão em ${lingua}. A carta à venda é em ${IDIOMAS[c.idioma].toLowerCase()}.`;
  const avisoVersao = `A imagem é de outra versão desta carta${lingua && `, em ${lingua}`}. O desenho pode ser diferente: peça uma foto ao vendedor.`;
  escrever(el.detalhe, {
    'detalhe-numero': c.numero,
    'detalhe-raridade': c.raridade,
    'detalhe-idioma': IDIOMAS[c.idioma],
    'detalhe-acabamento': ACABAMENTOS[c.acabamento],
    'detalhe-estado': `Estado: ${estado.nome.toLowerCase()}`,
    'detalhe-estado-descricao': `${estado.descricao}.`,
    'detalhe-observacao': c.observacao,
    'detalhe-imagem-aviso': outraVersao(c) ? avisoVersao : avisoLingua,
  });
  el['detalhe-escala'].replaceChildren(...ESTADOS.map(({ sigla }) => {
    const degrau = document.createElement('span');
    degrau.textContent = sigla;
    if (sigla === c.estado) degrau.dataset.estado = sigla;
    return degrau;
  }));
  mostrarImagem(pegar('detalhe-imagem'), c.imagem, c.nome, { tamanho: 'high', alt: `Carta ${c.nome}` });
}

/** O estoque foi relido com o detalhe aberto: mostra o preço e a quantidade de agora. */
function atualizarDetalhe() {
  if (!el.detalhe.open) return;
  cartaAberta = cartas.find((c) => c.id === cartaAberta.id) ?? null;
  if (cartaAberta) return void desenharDetalhe();
  el.detalhe.close();
  avisar('Esta carta não está mais à venda. Veja as outras.');
}

function desenharQuantidadeDoDetalhe() {
  if (!cartaAberta) return;
  const quantidade = quantidadeNoCarrinho(itens, cartaAberta.id);
  el['detalhe-adicionar'].hidden = quantidade > 0;
  el['detalhe-passos'].hidden = !quantidade;
  el['detalhe-quantidade'].textContent = quantidade;
  el['detalhe-mais'].disabled = quantidade >= cartaAberta.quantidade;
}

/** Soma ou tira uma unidade sem perder o foco quando o botão tocado some. */
function mudarNoDetalhe(delta) {
  const { id } = cartaAberta;
  const atual = cartas.find((c) => c.id === id);
  if (!atual) return;
  const quantidade = quantidadeNoCarrinho(itens, id) + delta;
  recadoDaBarra = delta > 0 ? `${atual.nome} no carrinho` : '';
  mudarCarrinho(definirQuantidade(itens, atual, quantidade));
  if (quantidade <= 0) el['detalhe-adicionar'].focus();
  else if (delta > 0) el[el['detalhe-mais'].disabled ? 'detalhe-menos' : 'detalhe-mais'].focus();
}

async function compartilhar() {
  const { id, nome } = cartaAberta;
  const url = enderecoDaCarta(id);
  const texto = el['detalhe-compartilhar-texto'];
  // No celular abre o menu do aparelho; no computador, copiar é mais direto.
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ title: `${nome} · ${loja.nome}`, url });
      return;
    } catch (erro) {
      if (erro.name === 'AbortError') return; // desistiu de compartilhar
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    texto.textContent = 'Link copiado';
  } catch {
    texto.textContent = 'Copie da barra de endereço';
  }
}

/** `carta`: a que está aberta ou uma linha do deck. */
function ampliar({ nome, imagem }, aviso = '') {
  mostrarImagem(el['ampliada-imagem'], imagem, nome, { tamanho: 'high', alt: `Carta ${nome}`, aviso });
  el.ampliada.showModal();
}

// -------------------------------------------------------------- carrinho

function mudarCarrinho(novos, { desfazer = null } = {}) {
  if (!itens.length && novos.length) limparPedido(); // carrinho novo não herda a proposta do anterior
  itens = novos;
  antesDeRemover = desfazer;
  if (telaLarga.matches) avisosDoCarrinho = []; // já estavam à vista
  armazenamento.gravar('carrinho', itens);
  desenharCarrinho();
}

function limparPedido() {
  armazenamento.apagar('pedido');
  for (const id of CAMPOS_DO_PEDIDO) el[id].value = '';
}

function tirarDoCarrinho(carta) {
  recadoDaBarra = '';
  mudarCarrinho(remover(itens, carta.id), { desfazer: { itens, texto: `${carta.nome} saiu do carrinho.` } });
  el['carrinho-desfazer'].focus();
}

function noDoItem({ carta, quantidade }) {
  const existente = nosDoCarrinho.get(carta.id);
  const no = existente ?? clonar('tpl-item');
  const mudarPara = (delta) => {
    const atual = cartas.find((c) => c.id === carta.id);
    const nova = quantidadeNoCarrinho(itens, carta.id) + delta;
    recadoDaBarra = '';
    if (atual && nova < 1) tirarDoCarrinho(atual);
    else if (atual) mudarCarrinho(definirQuantidade(itens, atual, nova));
  };
  if (!existente) {
    nosDoCarrinho.set(carta.id, no);
    pegar('item-menos', no).addEventListener('click', () => mudarPara(-1));
    pegar('item-mais', no).addEventListener('click', () => mudarPara(1));
    pegar('item-remover', no).addEventListener('click', () => tirarDoCarrinho(carta));
    pegar('item-remover', no).setAttribute('aria-label', `Remover ${carta.nome} do carrinho`);
    pegar('item-menos', no).setAttribute('aria-label', `Diminuir quantidade de ${carta.nome}`);
    pegar('item-mais', no).setAttribute('aria-label', `Aumentar quantidade de ${carta.nome}`);
  }
  escrever(no, {
    'item-nome': carta.nome,
    'item-detalhes': [carta.numero, resumoVersao(carta), quantidade > 1 && `${formatarBRL(carta.precoCentavos)} cada`].filter(Boolean).join(' · '),
    'item-preco': formatarBRL(carta.precoCentavos * quantidade),
    'item-quantidade': quantidade,
  });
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
  const contados = contarItens(lista);
  desenharItens(lista);
  // Antes de a loja carregar ainda não dá para conferir: mostra o que estava guardado.
  const contagem = carregada ? quantidade : itens.reduce((n, i) => n + i.quantidade, 0);
  const total = carregada ? centavos : itens.reduce((n, i) => n + i.quantidade * i.precoCentavos, 0);
  el['barra-carrinho'].hidden = !contagem && !avisosDoCarrinho.length;
  el['carrinho-contador'].textContent = carregada ? contados : contarCartas(contagem);
  el['barra-total'].textContent = formatarBRL(total);
  mostrarRecado(el['carrinho-recado-barra'], avisosDoCarrinho.length ? 'confira as mudanças' : recadoDaBarra);
  el['carrinho-quantidade'].textContent = contados;
  el['carrinho-total'].textContent = formatarBRL(centavos);
  el['carrinho-vazio'].hidden = lista.length > 0;
  el['carrinho-lista'].hidden = !lista.length;
  el['carrinho-desfeito'].hidden = !antesDeRemover;
  el['carrinho-desfeito-texto'].textContent = antesDeRemover?.texto ?? '';
  desenharPedido(lista);
  mostrarRecado(el['carrinho-aviso'], avisosDoCarrinho.join(' '));
  marcarNoCarrinho();
  desenharQuantidadeDoDetalhe();
}

/** O que o comprador escreveu para o vendedor. `invalida`: a proposta tem texto que não é um valor. */
function lerPedido() {
  const digitado = el['carrinho-proposta'].value.trim();
  const propostaCentavos = interpretarPreco(digitado) || null;
  return { propostaCentavos, recado: el['carrinho-recado'].value.trim(), invalida: Boolean(digitado) && !propostaCentavos };
}

function desenharPedido(lista = linhas(itens, cartas)) {
  const pedido = lerPedido();
  if (!pedido.invalida) mostrarErroDaProposta(false);
  el['carrinho-mensagem'].textContent = lista.length ? montarMensagem(loja.nome, lista, pedido) : '';
  const temNumero = Boolean(urlWhatsapp(loja, lista));
  el['carrinho-finalizar'].disabled = !temNumero;
  mostrarRecado(el['carrinho-motivo'], lista.length && !temNumero ? 'O vendedor ainda não cadastrou o WhatsApp. Seu carrinho fica salvo neste aparelho.' : '');
}

function mostrarErroDaProposta(errado) {
  el['carrinho-proposta-erro'].hidden = !errado;
  el['carrinho-proposta'].setAttribute('aria-invalid', String(errado));
}

function desenharTudo() {
  desenharLoja();
  desenharColecoes();
  desenharGrade();
  desenharCarrinho();
  arrumarCarrinho();
  atualizarDetalhe();
}

/** Escolhe entre a coluna fixa e a janela conforme a largura da tela. */
function arrumarCarrinho() {
  const aberto = el.carrinho.open;
  const janela = aberto && el.carrinho.matches(':modal');
  if (telaLarga.matches) {
    if (janela) el.carrinho.close();
    el.carrinho.open = carregada && (cartas.length > 0 || avisosDoCarrinho.length > 0); // o atributo não rouba o foco, como show() faria
  } else if (aberto && !janela) {
    el.carrinho.open = false;
  }
}

async function abrirCarrinho() {
  desenharCarrinho();
  el.carrinho.showModal();
  await atualizarEstoque();
}

/** O estoque pode ter mudado com a página aberta. */
async function atualizarEstoque() {
  if (!carregada) return;
  try {
    await buscarDados();
  } catch {
    return; // segue com o que já estava na tela
  }
  armazenamento.gravar('carrinho', itens);
  desenharTudo();
}

function finalizar() {
  const pedido = lerPedido();
  if (pedido.invalida) {
    mostrarErroDaProposta(true);
    el['carrinho-proposta'].focus();
    return;
  }
  const url = urlWhatsapp(loja, linhas(itens, cartas), pedido);
  if (!url) return;
  const link = Object.assign(document.createElement('a'), { href: url, target: '_blank', rel: 'noopener noreferrer' });
  link.click();
}

// --------------------------------------------------------------- eventos

el.busca.addEventListener('input', refazerBusca);
el['pagina-anterior'].addEventListener('click', () => irParaPagina(pagina - 1));
el['pagina-proxima'].addEventListener('click', () => irParaPagina(pagina + 1));
for (const id of [...FILTROS.slice(1), 'ordenar']) el[id].addEventListener('change', refazerBusca);
el['limpar-filtros'].addEventListener('click', () => {
  for (const id of FILTROS) el[id].value = '';
  refazerBusca();
  document.getElementById('cartas').focus({ preventScroll: true });
});
el['tentar-novamente'].addEventListener('click', carregar);
el['detalhe-adicionar'].addEventListener('click', () => mudarNoDetalhe(1));
el['detalhe-mais'].addEventListener('click', () => mudarNoDetalhe(1));
el['detalhe-menos'].addEventListener('click', () => mudarNoDetalhe(-1));
el['detalhe-ampliar'].addEventListener('click', () => ampliar(cartaAberta, avisoDaImagem(cartaAberta)));
el['detalhe-compartilhar'].addEventListener('click', compartilhar);
el.detalhe.addEventListener('close', limparEndereco);
el['abrir-carrinho'].addEventListener('click', abrirCarrinho);
el['carrinho-limpar'].addEventListener('click', () => {
  avisosDoCarrinho = [];
  recadoDaBarra = '';
  mudarCarrinho([], { desfazer: { itens, texto: 'Carrinho esvaziado.' } });
  el['carrinho-desfazer'].focus();
});
el['carrinho-desfazer'].addEventListener('click', () => {
  itens = antesDeRemover.itens;
  conferirCarrinho(); // o estoque pode ter mudado nesse meio-tempo
  const avisos = avisosDoCarrinho;
  mudarCarrinho(itens);
  avisosDoCarrinho = avisos;
  desenharCarrinho();
  el['carrinho-lista'].querySelector('button')?.focus();
});
for (const id of CAMPOS_DO_PEDIDO) {
  el[id].addEventListener('input', () => {
    armazenamento.gravar('pedido', CAMPOS_DO_PEDIDO.map((campo) => el[campo].value));
    desenharPedido();
  });
}
el['carrinho-proposta'].addEventListener('change', () => mostrarErroDaProposta(lerPedido().invalida));
el['carrinho-ver-mensagem'].addEventListener('click', () => {
  const abrir = el['carrinho-mensagem'].hidden;
  el['carrinho-mensagem'].hidden = !abrir;
  el['carrinho-ver-mensagem'].setAttribute('aria-expanded', String(abrir));
  el['carrinho-ver-mensagem'].textContent = abrir ? 'Esconder a mensagem' : 'Ver a mensagem que será enviada';
});
el['carrinho-finalizar'].addEventListener('click', finalizar);
el.carrinho.addEventListener('close', () => {
  if (el.carrinho.open) return; // virou a coluna do computador: avisos e Desfazer continuam
  avisosDoCarrinho = [];
  antesDeRemover = null;
  desenharCarrinho();
});
prepararDialogo(el.detalhe, el['detalhe-fechar']);
prepararDialogo(el.carrinho, el['carrinho-fechar']);
prepararDialogo(el.ampliada, el['ampliada-fechar']);
telaLarga.addEventListener('change', arrumarCarrinho);
addEventListener('hashchange', () => carregada && abrirCartaDoEndereco());
// No computador não há o momento de abrir o carrinho: confere o estoque quando a pessoa volta à página.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && telaLarga.matches && itens.length) atualizarEstoque();
});

// Outra aba mudou o carrinho.
addEventListener('storage', (e) => {
  if (e.key !== null && e.key !== `${PREFIXO}carrinho`) return;
  itens = validarCarrinho(armazenamento.ler('carrinho'));
  antesDeRemover = null;
  if (carregada) conferirCarrinho();
  desenharCarrinho();
});

// Proposta e recado sobrevivem à ida ao WhatsApp, mas não passam para um carrinho novo.
if (itens.length) {
  const guardado = armazenamento.ler('pedido');
  CAMPOS_DO_PEDIDO.forEach((id, i) => {
    if (typeof guardado?.[i] === 'string') el[id].value = guardado[i].slice(0, el[id].maxLength);
  });
}
desenharCarrinho();
carregar();
