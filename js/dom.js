// Ajudantes de DOM. Texto externo só entra por textContent ou atributo.
import { urlImagem } from './dominio.js';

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

/** Mostra a imagem ou, sem ela, o verso ilustrado com o nome da carta. `aviso` vai escrito sobre a imagem. */
export function mostrarImagem(img, base, nome, { tamanho = 'low', alt = '', aviso = '' } = {}) {
  const figura = img.closest('.figura');
  const url = urlImagem(base, tamanho);
  const usarVerso = () => {
    img.onerror = null;
    img.removeAttribute('src');
    delete figura.dataset.aviso;
    figura.dataset.semImagem = nome;
  };
  img.alt = alt;
  if (!url) return usarVerso();
  delete figura.dataset.semImagem;
  if (aviso) figura.dataset.aviso = aviso;
  else delete figura.dataset.aviso;
  if (img.getAttribute('src') === url) return undefined;
  img.onerror = usarVerso;
  img.src = url;
  return undefined;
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
