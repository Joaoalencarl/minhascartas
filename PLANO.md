# Minhas Cartas: plano e contrato

Loja pessoal de cartas Pokémon. Um único vendedor cadastra; qualquer pessoa vê, monta um carrinho e termina a negociação no WhatsApp.
Endereço: `https://joaoalencarl.github.io/minhascartas/` (GitHub Pages, repositório público `Joaoalencarl/minhascartas`). Custo zero.

## 1. Fluxos obrigatórios

**Comprador** (`index.html`): vê a vitrine → busca, filtra, ordena → abre a carta → adiciona ao carrinho → revisa → "Finalizar no WhatsApp" abre `wa.me` com a lista pronta. Sem cadastro, sem pagamento.

**Vendedor** (`admin.html`): entra com senha → busca a carta por nome ou pelo número impresso (`199/165`) → vê a imagem → escolhe idioma, acabamento e estado → vê a referência de preço de NM para baixo → toca num preço para usá-lo ou digita o seu → salva. Também edita, vende e repõe unidades, repete um cadastro, exclui e configura nome da loja, WhatsApp e percentuais.

## 2. Arquitetura

Site estático, HTML + CSS + módulos ES, **sem build e sem dependências em produção**. Caminhos sempre relativos (o site vive em `/minhascartas/`).

| Peça | Como |
| - | - |
| Dados | `data/cartas.json` e `data/loja.json` no próprio repositório |
| Gravação | painel usa a API de conteúdos do GitHub com um token do vendedor (fine-grained, só este repositório: Contents e Actions, leitura e escrita) |
| Catálogo | TCGdex (só os dados), direto do navegador (CORS liberado). Busca em `pt` e `en`, une por `id`, prefere `pt` |
| Imagens | Limitless TCG, depois o site oficial do Pokémon, depois o TCGdex: cada uma só é pedida se a anterior falhar (`js/imagens.js`) |
| Preço | API Jornada Games. É **server-to-server** e bloqueia o navegador: quem chama é um workflow do GitHub Actions, com a chave no segredo `JORNADA_API_KEY` |
| Plano B de preço | mínimo da Cardmarket (via TCGdex, EUR) convertido em BRL pela AwesomeAPI, sempre rotulado como estimativa |

### Consulta de preço (Jornada)
1. Painel dispara `workflow_dispatch` de `preco.yml` na `main` com `pedido` (UUID) e `carta` (id TCGdex, ex. `sv03.5-199`).
2. `scripts/preco.mjs` valida as entradas (vêm **só por env**, nunca interpoladas em shell), chama `GET /v1/public/cards/search?q=<code>&game=pokemon`, aceita apenas `code` idêntico (sem diferenciar maiúsculas; tolera zeros à esquerda no número) e então `GET /v1/public/cards/{id}/prices`.
3. Grava `<pedido>.json` no branch `precos` pela API de conteúdos com `GITHUB_TOKEN` (cria o branch se faltar, repete em 409, apaga os resultados antigos, mantém os 20 últimos).
4. O painel consulta esse arquivo a cada 3 s, por até 120 s. O vendedor já pode preencher tudo e salvar enquanto espera.

Resultado: `{ pedido, carta, status: "ok"|"nao_encontrada"|"sem_chave"|"limite"|"erro", mensagem, jornadaId, atualizadoEm, mercado: {centavos, tipo: "ask"|"reference"}|null, skus: [{condicao, idioma, acabamento, menorCentavos, anuncios}] }`.
Limites do plano grátis: catálogo 10/min e 300/dia; mercado 5/min e 100/dia. Reusar o resultado da mesma carta por 6 h no navegador. Respeitar `Retry-After` uma vez se ≤ 60 s. Nunca imprimir a chave.

### Cálculo da tabela de estados
Estados: `NM, SP, MP, HP, D` = `near_mint, lightly_played, moderately_played, heavily_played, damaged`.
NM de referência, nesta ordem: preço NM digitado pelo vendedor → anúncio NM no mesmo idioma e acabamento → anúncio do melhor estado disponível nessa versão ÷ seu percentual → anúncio NM de outro acabamento ou idioma, sempre rotulado → última venda (`reference`) → estimativa internacional → nenhum.
O mercado `ask` nunca vira NM: é o menor anúncio de qualquer estado, muitas vezes o danificado (caso real: `base1-4`).
Cada estado usa o menor anúncio da mesma versão; sem anúncio, NM de referência × percentual. A tabela **nunca sobe** de NM para D: anúncio mais caro que o estado melhor é descartado e citado na linha (caso real: `sv03.5-199`, SP acima de NM).
Edição concorrente: grava só os campos alterados; carta excluída ou mesmo campo mudado nos dois lados é recusado sem perder o digitado.
Percentuais padrão, editáveis: NM 100, SP 85, MP 70, HP 50, D 30. Dinheiro sempre em **centavos inteiros**.
Há também o link "Ver na Liga" (`https://www.ligapokemon.com.br/?view=cards/search&card=<nome>`), aberto pelo vendedor. **Nunca** consultar a Liga ou a MyP por código: elas bloqueiam robôs.

## 3. Dados

`data/loja.json`
```json
{ "nome": "Minhas Cartas", "whatsapp": "", "descricao": "", "percentuais": { "NM": 100, "SP": 85, "MP": 70, "HP": 50, "D": 30 } }
```
`data/cartas.json`
```json
{ "versao": 1, "cartas": [ { "id": "uuid", "carta": "sv03.5-199", "nome": "Charizard ex", "numero": "199/165", "colecao": "151", "colecaoId": "sv03.5", "raridade": "Ilustração Rara Especial", "imagem": "https://assets.tcgdex.net/pt/sv/sv03.5/199", "idioma": "PT", "acabamento": "holo", "estado": "NM", "precoCentavos": 145000, "quantidade": 1, "observacao": "", "criadoEm": "ISO", "atualizadoEm": "ISO" } ] }
```
`idioma`: PT, EN, JP. `acabamento`: normal, holo, reverse_holo, pokeball, masterball, first_edition. `quantidade: 0` = vendida (não aparece na vitrine).
Imagem: o campo guarda uma chave no formato do TCGdex (língua/série/coleção/número), e `enderecosDaImagem` a traduz para os endereços das três fontes, em tamanho `low` (grade) ou `high` (detalhe). Coleção nova precisa da sigla dela em `SIGLAS`; sem isso, valem o site oficial e o TCGdex. A base vem na língua do `idioma`; se não existir, na primeira de pt, en, es, fr, it, de que abrir (o TCGdex guarda imagens que não lista). A língua está no próprio endereço: se for diferente do `idioma`, a loja avisa "Imagem em …" na grade, no detalhe (`detalhe-imagem-aviso`) e na ampliada, e o painel em `cad-imagem-aviso`. Sem imagem ou com erro: verso ilustrado próprio com o nome da carta.
Produção começa **vazia**. Cartas de exemplo só em `tests/`.

## 4. Segurança
- Token cifrado no aparelho: PBKDF2-SHA-256 (≥ 600 000 iterações) + AES-GCM, sal e IV aleatórios. Decifrado só em memória. Senha com 10+ caracteres. `joaoalencarl.github.io` é uma origem dividida com outros projetos, por isso nada de token em claro no `localStorage` nem no `sessionStorage`.
- Todo texto externo entra por `textContent`/atributos, nunca `innerHTML`. Imagem só dos três endereços de `js/config.js`, montados a partir da chave; os mesmos estão na CSP.
- CSP por `<meta>` nas duas páginas, sem `unsafe-inline`.
- Gravação lê a versão remota mais nova, aplica a mudança por `id` e repete em conflito de `sha`: nunca sobrescreve às cegas.
- Workflows com `permissions` mínimas e ações fixadas por SHA.
- Nada pessoal no repositório além do WhatsApp que o próprio vendedor cadastrar.

## 5. WhatsApp
`https://wa.me/<dígitos>?text=<encodeURIComponent>`. O painel aceita o número formatado e guarda dígitos com `55`. Mensagem:
```
Olá! Vi sua loja Minhas Cartas e tenho interesse nestas cartas:

1x Charizard ex (199/165) · 151
   PT · NM · Holo · R$ 1.450,00

Total: R$ 1.450,00 (1 carta)
Podemos negociar?
```
Sem WhatsApp configurado, o botão fica desativado e explica o motivo. O carrinho continua salvo após abrir a conversa. Ao abrir o carrinho, itens vendidos ou com preço alterado são avisados e corrigidos.

## 6. Contrato de interface (`data-testid`)
UX escreve a marcação; Dev preenche; QA testa por estes nomes. Listas usam `<template id="tpl-...">`.

**index.html**: `loja-nome`, `busca`, `filtro-colecao`, `filtro-estado`, `filtro-idioma`, `ordenar`, `limpar-filtros`, `resultado-contagem`, `filtros-ativos`, `paginas` com `pagina-anterior`, `paginas-numeros`, `pagina-atual`, `pagina-proxima` (40 por página), `grade`, `vazio-loja`, `vazio-busca`, `erro-carga`, `tentar-novamente`, `barra-carrinho` com `abrir-carrinho`, `carrinho-contador`, `barra-total` (só até 1023 px e com algo no carrinho).
`tpl-carta`: `carta` contendo `carta-abrir`, `carta-imagem`, `carta-nome`, `carta-numero`, `carta-estado`, `carta-idioma`, `carta-acabamento`, `carta-unidades`, `carta-preco`, `carta-passos` com `carta-menos`, `carta-no-carrinho`, `carta-adicionar` (some no limite do estoque).
`<dialog data-testid="detalhe">`: `detalhe-imagem`, `detalhe-nome`, `detalhe-numero`, `detalhe-colecao`, `detalhe-raridade`, `detalhe-estado`, `detalhe-idioma`, `detalhe-acabamento`, `detalhe-preco`, `detalhe-disponivel`, `detalhe-observacao`, `detalhe-adicionar`, `detalhe-menos`, `detalhe-quantidade`, `detalhe-mais`, `detalhe-perguntar`, `detalhe-compartilhar`, `detalhe-ampliar` (abre `ampliada`), `detalhe-fechar`. `#carta=<id>` no endereço abre a carta.
`<dialog data-testid="carrinho">`: `carrinho-lista`, `carrinho-vazio`, `carrinho-aviso`, `carrinho-total`, `carrinho-finalizar`, `carrinho-motivo`, `carrinho-limpar`, `carrinho-desfazer`, `carrinho-quantidade`, `carrinho-proposta`, `carrinho-recado`, `carrinho-ver-mensagem`, `carrinho-mensagem`, `carrinho-fechar`. A partir de 1024 px fica sempre aberto, sem ser modal. Proposta e recado viram linhas `Minha proposta: R$ …` e `Recado: …` entre o total e "Podemos negociar?". `tpl-item`: `item` com `item-imagem`, `item-nome`, `item-detalhes`, `item-preco`, `item-menos`, `item-quantidade`, `item-mais`, `item-remover`.
Deck no detalhe: `detalhe-deck`, `detalhe-deck-descricao`, `detalhe-deck-cartas` com `deck-carta`.
`aviso` (toast, `role="status"`).

**Deck completo**: fica em `cartas.json` ao lado das cartas, com `tipo: "deck"`, `lista: [{quantidade, nome, codigo, imagem}]` e `imagem` (a capa); `idioma`, `estado` e `acabamento` vazios. O preço é digitado, sem consulta. Versões antigas do site ignoram essas entradas. No painel: `cad-modo-carta`, `cad-modo-deck`, `deck-form` com `deck-nome`, `deck-lista`, `deck-status`, `deck-previa`, `deck-total`, `deck-imagem`, `deck-descricao`, `deck-preco`, `deck-quantidade`, `deck-menos`, `deck-mais`, `deck-erro`, `deck-cancelar`, `deck-salvar`, `deck-excluir`.

**Vendas**: `cartas.json` tem também `vendas: [{cartaId, tipo?, nome, numero, versao, imagem, precoCentavos, vendidaEm}]`, uma por unidade, gravada junto com a baixa do estoque por "Vendi 1". Desfazer apaga o registro; Repor 1, editar a quantidade ou excluir a carta não mexem nele. A publicação retira `vendas` do arquivo da vitrine. No painel: `aba-vendas`, `ven-total`, `ven-quantidade`, `ven-dias`, `ven-vazio`; `ven-dia` com `ven-dia-nome`, `ven-dia-total`, `ven-dia-lista`; `venda` com `ven-nome`, `ven-versao`, `ven-preco`, `ven-hora`, `ven-desfazer`.

**admin.html**: telas `tela-configurar` (`cfg-token`, `cfg-senha`, `cfg-senha2`, `cfg-salvar`, `cfg-erro`), `tela-entrar` (`entrar-senha`, `entrar-botao`, `entrar-erro`, `entrar-esquecer`), `tela-painel` (abas `aba-cadastrar`, `aba-estoque`, `aba-loja`; `sair`).
Cadastrar: `cad-busca`, `cad-buscar`, `cad-status`, `cad-resultados`; `tpl-resultado`: `resultado` com `resultado-imagem`, `resultado-nome`, `resultado-colecao`, `resultado-numero`. Formulário `cad-form`: `cad-imagem`, `cad-nome`, `cad-colecao`, `cad-idioma`, `cad-acabamento`, `cad-quantidade`, `cad-observacao`, `cad-preco`, `cad-nm-manual`, `ref-status`, `ref-atualizar`, `ref-liga`, `ref-tabela`, `cad-salvar`, `cad-cancelar`, `cad-menos`, `cad-mais`, `cad-excluir` (só ao editar), `cad-erro`. Sem WhatsApp aparece `falta-whatsapp` (`falta-numero`, `falta-salvar`, `falta-erro`). `ultimas`: `ultima` com `ultima-outra` abre um cadastro novo com os mesmos dados. A tabela é um grupo de rádios (estado): `tpl-ref`: `ref-linha` (com `data-estado`) com `ref-estado`, `ref-descricao`, `ref-preco`, `ref-fonte`. Tocar numa linha escolhe o estado e preenche `cad-preco`; se o vendedor já digitou um preço, mudar o estado o substitui, mas a chegada do preço Jornada não.
Estoque: `est-busca`, `est-resumo`, `est-lista`, `est-vazio`; `tpl-estoque`: `est-item` com `est-imagem`, `est-nome`, `est-numero`, `est-preco`, `est-quantidade`, `est-editar`, `est-vender` ("Vendi 1" ou "Repor 1", com `aviso-acao` para desfazer) e, a partir de 1024 px, `est-campo-preco` e `est-campo-quantidade`. `est-ver-venda` e `est-ver-vendidas` trocam o grupo. Editar reabre `cad-form`. Excluir pede confirmação em `<dialog data-testid="confirmar">` (`confirmar-sim`, `confirmar-nao`).
Loja: `loja-form`: `loja-campo-nome`, `loja-campo-whatsapp`, `loja-campo-descricao`, `loja-pct-NM`…`loja-pct-D`, `loja-salvar`, `loja-erro`.
Estados visuais: atributo `hidden` esconde; `aria-busy="true"` indica carregando; `data-tom="ok|erro|info"` em avisos.

## 7. Experiência
Português do Brasil. Alvo principal: celular (360–430 px), depois tablet (768–1024) e computador. Toques ≥ 44 px, contraste AA, foco visível, `prefers-reduced-motion`, sem rolagem lateral. A imagem da carta é a protagonista (proporção 63:88). Rodapé: loja independente, sem vínculo com Nintendo, The Pokémon Company, Liga ou MyP. Não usar logos ou marcas de terceiros. Visual em `DESIGN.md`.

## 8. Responsáveis e verificação cruzada

| Papel | Dono dos arquivos | Verificado por |
| - | - | - |
| Desenvolvimento | `js/`, `scripts/`, `.github/`, `data/`, `package.json`, `tests/unit/` | Testes e revisão de segurança |
| UX design | `index.html`, `admin.html`, `css/`, `assets/`, `DESIGN.md` | Desenvolvimento (integração) e Testes (celular/tablet) |
| Testes | `tests/e2e/`, `tests/apoio/`, `playwright.config.js`, `TESTES.md` | Desenvolvimento e coordenação |

Ninguém edita arquivo de outro papel: relata o problema ao coordenador (chat principal).
Rodadas: (1) os três produzem em paralelo por este contrato; (2) Desenvolvimento integra; (3) Testes executa tudo e UX revisa capturas reais; (4) correções; (5) nova rodada completa; (6) publicação e conferência no ar.

## 9. Pronto quando
Testes unitários e de ponta a ponta passam em 390×844, 820×1180 e 1280×800; nenhum erro no console; o fluxo cadastrar → vitrine → carrinho → WhatsApp funciona no endereço público.
