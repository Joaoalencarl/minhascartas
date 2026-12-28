// Aba "Loja": nome, WhatsApp, descrição e percentuais.
import { editarLoja } from './dados-loja.js';
import { ESTADOS, percentualValido } from './dominio.js';
import { avisar, comEspera, mostrarRecado, pegar } from './dom.js';
import { formatarWhatsapp, normalizarWhatsapp } from './whatsapp.js';

export function iniciarLoja(painel) {
  const campo = (id) => pegar(`loja-campo-${id}`);
  let base = painel.loja; // o que os campos mostravam antes de o vendedor mexer

  function desenhar() {
    base = painel.loja;
    const { nome, whatsapp, descricao, percentuais } = base;
    campo('nome').value = nome;
    campo('whatsapp').value = formatarWhatsapp(whatsapp);
    campo('descricao').value = descricao;
    for (const { sigla } of ESTADOS) pegar(`loja-pct-${sigla}`).value = percentuais[sigla];
  }

  function lerCampos() {
    const nome = campo('nome').value.trim();
    if (!nome) throw new Error('Dê um nome para a loja.');
    const whatsapp = normalizarWhatsapp(campo('whatsapp').value);
    if (whatsapp === null) throw new Error('Confira o WhatsApp: use DDD e número, como (11) 91234-5678.');
    const percentuais = Object.fromEntries(ESTADOS.map(({ sigla }) => [sigla, Number(pegar(`loja-pct-${sigla}`).value)]));
    const errado = ESTADOS.find(({ sigla }) => !percentualValido(percentuais[sigla]));
    if (errado) throw new Error(`O percentual de ${errado.sigla} precisa ser um número inteiro de 1 a 200.`);
    return { nome, whatsapp, descricao: campo('descricao').value.trim(), percentuais };
  }

  pegar('loja-form').addEventListener('submit', (evento) => {
    evento.preventDefault();
    comEspera([pegar('loja-salvar')], async () => {
      mostrarRecado(pegar('loja-erro'), '');
      try {
        const dados = lerCampos();
        await painel.gravarLoja((json) => editarLoja(json, base, dados), 'Atualiza dados da loja');
        desenhar();
        avisar('Dados salvos. A loja pública atualiza em cerca de 1 minuto.');
      } catch (erro) {
        mostrarRecado(pegar('loja-erro'), erro.message);
      }
    });
  });

  return { desenhar };
}
