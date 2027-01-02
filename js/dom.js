// Ajudantes de DOM. Texto externo só entra por textContent ou atributo.
import { enderecosDaImagem } from './imagens.js';

export const pegar = (id, raiz = document) => raiz.querySelector(`[data-testid="${id}"]`);

export function clonar(idTemplate) {
  return document.getElementById(idTemplate).content.firstElementChild.cloneNode(true);
}

/** escrever(raiz, { 'carta-nome': 'Pikachu' }) */
export function escrever(raiz, textos) {
  for (const [id, valor] of Object.entries(textos)) pegar(id, raiz).textContent = valor;
}

/** Selo de estado: a cor vem de data-estado no CSS. */
export function escreverEstado(elemento, sigla, texto = sigla) {
  elemento.dataset.estado = sigla;
  elemento.textContent = texto;
}

/** Mostra a imagem do primeiro endereço que abrir ou, sem nenhum, o verso ilustrado com o nome da carta. `aviso` vai escrito sobre a imagem. */
export function mostrarImagem(img, base, nome, { tamanho = 'low', alt = '', aviso = '' } = {}) {
  const figura = img.closest('.figura');
  const urls = enderecosDaImagem(base, tamanho);
  const usarVerso = () => {
    img.onerror = null;
    img.removeAttribute('src');
    delete figura.dataset.aviso;
    figura.dataset.semImagem = nome;
  };
  img.alt = alt;
  if (!urls.length) return usarVerso();
  delete figura.dataset.semImagem;
  if (aviso) figura.dataset.aviso = aviso;
  else delete figura.dataset.aviso;
  if (urls.includes(img.getAttribute('src'))) return undefined; // já aberta, ou tentando
  const tentar = ([url, ...resto]) => {
    img.onerror = () => (resto.length ? tentar(resto) : usarVerso());
    img.src = url;
  };
  tentar(urls);
  return undefined;
}

/**
 * A imagem do deck: uma carta por linha da lista, com a quantidade embaixo.
 * `escolhida` marca a capa; sem ela os botões só ampliam.
 */
export function desenharDeck(grade, lista, { aoTocar, escolhida }) {
  grade.replaceChildren(...lista.map((linha) => {
    const [item, botao, figura, vezes] = ['li', 'button', 'span', 'span'].map((tag) => document.createElement(tag));
    const img = Object.assign(new Image(245, 337), { loading: 'lazy', decoding: 'async' });
    botao.type = 'button';
    botao.dataset.testid = 'deck-carta';
    botao.title = linha.nome;
    botao.setAttribute('aria-label', `${linha.quantidade} ${linha.nome}`);
    if (escolhida !== undefined) botao.setAttribute('aria-pressed', String(Boolean(linha.imagem) && linha.imagem === escolhida));
    botao.addEventListener('click', () => aoTocar(linha));
    figura.className = 'figura';
    vezes.className = 'deck-vezes';
    vezes.textContent = linha.quantidade;
    figura.append(img);
    botao.append(figura, vezes);
    item.append(botao);
    mostrarImagem(img, linha.imagem, linha.nome);
    return item;
  }));
}

export function mostrarRecado(elemento, texto, tom) {
  elemento.textContent = texto;
  if (tom) elemento.dataset.tom = tom;
  elemento.hidden = !texto;
}

let relogioDoAviso;
/** Aviso passageiro. `acao`, opcional: { rotulo, fazer } vira um botão, como Desfazer. */
export function avisar(texto, tom = 'ok', acao = null) {
  const aviso = pegar('aviso');
  mostrarRecado(aviso, texto, tom);
  if (acao) {
    const botao = Object.assign(document.createElement('button'), { type: 'button', className: 'botao-texto', textContent: acao.rotulo });
    botao.dataset.testid = 'aviso-acao';
    botao.addEventListener('click', () => {
      aviso.hidden = true;
      acao.fazer();
    });
    aviso.append(botao);
  }
  clearTimeout(relogioDoAviso);
  relogioDoAviso = setTimeout(() => (aviso.hidden = true), acao ? 10_000 : Math.max(3500, texto.length * 70));
}

/** Fecha pelo botão ou tocando fora. Esc e o "voltar" do Android já são do navegador. */
export function prepararDialogo(dialogo, botaoFechar) {
  botaoFechar.addEventListener('click', () => dialogo.close());
  dialogo.addEventListener('click', (e) => {
    if (e.target === dialogo && dialogo.matches(':modal')) dialogo.close();
  });
}

/** Enquanto `tarefa` roda: desativa os botões, mostra o giro no primeiro e impede envio duplo. */
export async function comEspera([principal, ...outros], tarefa) {
  if (principal.getAttribute('aria-busy') === 'true') return undefined;
  const botoes = [principal, ...outros];
  principal.setAttribute('aria-busy', 'true');
  for (const b of botoes) b.disabled = true;
  try {
    return await tarefa();
  } finally {
    principal.removeAttribute('aria-busy');
    for (const b of botoes) b.disabled = false;
  }
}
