// Painel do vendedor: acesso ao aparelho, abas e gravação no GitHub.
import { iniciarCadastro } from './admin-cadastro.js';
import { iniciarDeck } from './admin-deck.js';
import { iniciarEstoque } from './admin-estoque.js';
import { iniciarLoja } from './admin-loja.js';
import { iniciarVendas } from './admin-vendas.js';
import { criarArmazenamento } from './armazenamento.js';
import { cifrar, cofreValido, decifrar, SENHA_MINIMA, SenhaIncorreta } from './cofre.js';
import { ARQUIVO_CARTAS, ARQUIVO_LOJA } from './config.js';
import { LOJA_PADRAO, validarCartas, validarLoja, validarVendas } from './dominio.js';
import { comEspera, mostrarRecado, pegar } from './dom.js';
import { criarGithub, ErroGithub } from './github.js';
import { validarToken } from './token.js';

const TELAS = ['tela-configurar', 'tela-entrar', 'tela-painel'];
const ABAS = ['cadastrar', 'estoque', 'vendas', 'loja'];
const armazenamento = criarArmazenamento();

/** Estado do painel. O token só existe dentro de `github`, em memória. */
const painel = {
  armazenamento,
  github: null,
  cartas: [],
  vendas: [],
  loja: LOJA_PADRAO,
  abrirAba,
  confirmar,
  /** Grava cartas.json reaplicando `mudar` sobre a versão mais nova. Uma gravação por vez. */
  gravarCartas: (mudar, mensagem) =>
    emFila(async () => {
      let lido = null;
      try {
        lido = await painel.github.atualizarJson(ARQUIVO_CARTAS, (json) => mudar((lido = json)), mensagem);
      } finally {
        // Mesmo recusada, a gravação leu a versão nova: o Estoque precisa mostrá-la para a carta ser reaberta.
        if (Array.isArray(lido?.cartas)) {
          painel.cartas = validarCartas(lido);
          painel.vendas = validarVendas(lido);
          desenharCartas();
        }
      }
    }),
  gravarLoja: (mudar, mensagem) =>
    emFila(async () => {
      painel.loja = validarLoja(await painel.github.atualizarJson(ARQUIVO_LOJA, mudar, mensagem));
    }),
};

function desenharCartas() {
  estoque.desenhar();
  cadastro.desenharUltimas();
  vendas.desenhar();
}

let fila = Promise.resolve();
function emFila(tarefa) {
  const vez = fila.then(tarefa);
  fila = vez.catch(() => {});
  return vez;
}

const deck = iniciarDeck(painel);
const cadastro = iniciarCadastro(painel, { deck });
const estoque = iniciarEstoque(painel, { editar: cadastro.editar });
const vendas = iniciarVendas(painel);
const dadosDaLoja = iniciarLoja(painel);

// ---------------------------------------------------------------- telas

function mostrarTela(nome) {
  for (const tela of TELAS) pegar(tela).hidden = tela !== nome;
  for (const campo of document.querySelectorAll('#form-configurar input:not([name="usuario"]), #form-entrar input:not([name="usuario"])')) campo.value = '';
  mostrarRecado(pegar('cfg-erro'), '');
  mostrarRecado(pegar('entrar-erro'), '');
}

function abrirAba(nome, focar = false) {
  for (const aba of ABAS) {
    const botao = pegar(`aba-${aba}`);
    const ativa = aba === nome;
    botao.setAttribute('aria-selected', String(ativa));
    botao.tabIndex = ativa ? 0 : -1;
    document.getElementById(`painel-${aba}`).hidden = !ativa;
    if (ativa && focar) botao.focus();
  }
  scrollTo({ top: 0 });
}

async function abrirPainel(token) {
  const github = criarGithub({ token });
  const [cartas, loja] = await Promise.all([github.lerJson(ARQUIVO_CARTAS), github.lerJson(ARQUIVO_LOJA)]);
  painel.cartas = cartas.json ? validarCartas(cartas.json) : [];
  painel.vendas = validarVendas(cartas.json);
  painel.loja = validarLoja(loja.json);
  painel.github = github;
  desenharCartas();
  dadosDaLoja.desenhar();
  mostrarTela('tela-painel');
  abrirAba('cadastrar');
}

function sair() {
  pegar('aviso').hidden = true; // o Desfazer dele não funciona sem acesso
  cadastro.fechar();
  deck.fechar();
  cadastro.limparBusca();
  painel.github = null;
  painel.cartas = [];
  painel.vendas = [];
  painel.loja = LOJA_PADRAO;
  mostrarTela('tela-entrar');
  pegar('entrar-senha').focus();
}

// --------------------------------------------------------------- acesso

async function configurar() {
  const token = validarToken(pegar('cfg-token').value.trim());
  const senha = pegar('cfg-senha').value;
  if (senha.length < SENHA_MINIMA) throw new Error(`Use uma senha com ${SENHA_MINIMA} caracteres ou mais.`);
  if (senha !== pegar('cfg-senha2').value) throw new Error('As duas senhas estão diferentes.');
  await criarGithub({ token }).verificar();
  if (!armazenamento.gravar('cofre', await cifrar(token, senha))) {
    throw new Error('Este navegador não deixou guardar o acesso. Saia do modo anônimo ou libere espaço.');
  }
  await abrirPainel(token);
}

async function entrar() {
  const senha = pegar('entrar-senha').value;
  if (!senha) throw new Error('Digite sua senha.');
  await abrirPainel(validarToken(await decifrar(armazenamento.ler('cofre'), senha)));
}

function ligarFormulario(idForm, idBotao, idErro, tarefa) {
  document.getElementById(idForm).addEventListener('submit', (evento) => {
    evento.preventDefault();
    comEspera([pegar(idBotao)], async () => {
      mostrarRecado(pegar(idErro), '');
      try {
        await tarefa();
      } catch (erro) {
        const conhecido = erro instanceof SenhaIncorreta || erro instanceof ErroGithub || erro.constructor === Error;
        mostrarRecado(pegar(idErro), conhecido ? erro.message : 'Algo deu errado. Recarregue a página e tente de novo.');
      }
    });
  });
}
ligarFormulario('form-configurar', 'cfg-salvar', 'cfg-erro', configurar);
ligarFormulario('form-entrar', 'entrar-botao', 'entrar-erro', entrar);

pegar('entrar-esquecer').addEventListener('click', async () => {
  const sim = await confirmar({
    titulo: 'Apagar o acesso deste aparelho?',
    texto: 'Você vai precisar colar um token do GitHub de novo. As cartas continuam na loja.',
    acao: 'Apagar acesso',
  });
  if (!sim) return;
  armazenamento.apagar('cofre');
  mostrarTela('tela-configurar');
});
pegar('sair').addEventListener('click', sair);

// ----------------------------------------------------------------- abas

for (const [i, aba] of ABAS.entries()) {
  pegar(`aba-${aba}`).addEventListener('click', () => abrirAba(aba));
  pegar(`aba-${aba}`).addEventListener('keydown', (e) => {
    const passo = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!passo) return;
    e.preventDefault(); // a seta para baixo rolaria a página
    abrirAba(ABAS.at((i + passo) % ABAS.length), true);
  });
}

// ---------------------------------------------------------- confirmação

/** Pergunta e resolve true só se tocar em "sim". Esc, voltar e "não" resolvem false. */
function confirmar({ titulo, texto, acao }) {
  const dialogo = pegar('confirmar');
  document.getElementById('confirmar-titulo').textContent = titulo;
  document.getElementById('confirmar-texto').textContent = texto;
  pegar('confirmar-sim').textContent = acao;
  dialogo.returnValue = '';
  dialogo.showModal();
  return new Promise((resolver) => {
    dialogo.addEventListener('close', () => resolver(dialogo.returnValue === 'sim'), { once: true });
  });
}
pegar('confirmar-sim').addEventListener('click', () => pegar('confirmar').close('sim'));
pegar('confirmar-nao').addEventListener('click', () => pegar('confirmar').close('nao'));

mostrarTela(cofreValido(armazenamento.ler('cofre')) ? 'tela-entrar' : 'tela-configurar');
