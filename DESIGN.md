# Design

Baseado no [Marketplace Design System 2.0](https://www.figma.com/community/file/1312879724202638849), da Codelevate (CC BY 4.0), com adaptações: cor primária `#FFB5C0` e letra Roboto. Só a capa pública do arquivo pôde ser consultada; medidas e peças vieram dela. O crédito fica no rodapé da loja e não deve sair.

Fundo cinza bem claro, cartões brancos de borda fina e rosa só onde há ação ou escolha. A arte da carta é a parte mais colorida da tela.

## Tokens (`css/base.css`)

| Token | Valor | Uso |
| - | - | - |
| `--primaria` | `#ffb5c0` | topo da loja, botão principal, aba ativa |
| `--primaria-forte` | `#ff9dac` | passagem do mouse e toque |
| `--primaria-clara` / `--primaria-fundo` | `#ffe9ec` / `#fff4f5` | item escolhido / lembrete |
| `--vinho` | `#9d2449` | rosa em texto e cursor; o rosa claro nunca é cor de texto |
| `--tinta` / `--tinta-suave` | `#111827` / `#5b6472` | texto, foco, carta já no carrinho |
| `--fundo` / `--cartao` / `--linha` / `--cinza` | `#f9fafb` / `#fff` / `#e5e7eb` / `#f3f4f6` | superfícies |
| `--campo-borda` | `#858d9b` | borda de campo (3,3:1) |
| `--raio` / `--raio-cartao` | 8 px / 12 px | controles / cartões |

Texto sobre rosa é sempre `--tinta` (10,7:1); branco sobre rosa não passa no contraste. Estados NM a D vão de verde a vermelho, fundo claro e texto escuro (6,1:1 ou mais), sempre com a sigla.

Letra: Roboto variável em `assets/fontes/` (licença junto), servida pelo próprio site. Títulos em 600. Campos com 16 px ou mais, para o iPhone não dar zoom.

## Decisões da loja

- Grade: 2 colunas até 599 px, 3 até 767, 4 acima.
- Botão do cartão: `+`; com uma unidade, `− +`; com duas ou mais, `− 2 +`; no limite do estoque, `− 3` (a quantidade ocupa o lugar do +).
- 40 cartas por página. Filtro, busca ou ordem voltam à primeira. A loja abre pelo maior preço.
- Busca, filtros, ordem e limpar ficam juntos logo acima das cartas e rolam com a página. São ícones (nome em `aria-label` e `title`), menos a busca. Ícone rosa é filtro em uso; o que foi escolhido aparece por extenso ao lado da contagem. O seletor do próprio aparelho cobre o ícone, invisível.
- Barra de baixo (até 1023 px) só aparece com algo no carrinho; ela confirma a adição, sem aviso por cima.
- Carrinho: folha no celular, lateral no tablet e coluna fixa a partir de 1024 px. É o mesmo `<dialog>`: modal nas telas menores, só com `open` no computador. Estilo de janela vai em `:modal`.
- Remover não pergunta: remove e oferece Desfazer.
- O detalhe troca o endereço para `#carta=<id>`, que é o link compartilhado.
- Deck aparece como um cartão comum, com a carta de capa e a faixa "Deck completo". No detalhe, a lista vira a imagem: grade escura (`.deck-cartas`), uma carta por linha da lista e a quantidade embaixo. Tocar amplia.
- Proposta e recado ficam guardados com o carrinho e entram na mensagem depois do total.

## Decisões do painel

- Abas no topo até 1023 px; menu lateral acima.
- Cadastro: preço, quantidade e Salvar presos embaixo. Em tela baixa (teclado aberto) deixam de ser fixos.
- Cadastrar alterna entre "Carta avulsa" e "Deck completo". No deck, a imagem se monta ao colar a lista; tocar em uma carta escolhe a capa. Sem referência de preço.
- Vendas: total em destaque e lista por dia, da mais nova para a mais antiga. Desfazer pede confirmação.
- Excluir fica dentro da edição e pede confirmação. "Vendi 1" e "Repor 1" gravam na hora e oferecem Desfazer.
- Estoque: a mesma lista vira tabela no computador, com preço e quantidade gravados ao sair do campo. Esc desiste.
- Avisos embaixo, menos com o formulário aberto, quando vão para cima.

Links sozinhos na linha usam `.link-solto` (44 px de toque). Movimento: só a abertura das janelas e os indicadores de espera.

## Ganchos além do contrato

| Gancho | Efeito |
| - | - |
| `data-estado="NM"` em `carta-estado`, `est-estado`, `ref-linha` e na escala do detalhe | cor do estado |
| `data-aviso="Imagem em inglês"` em `.figura` | faixa escura no pé da imagem emprestada de outra língua ou de outra versão (`Imagem de outra versão`) (some em miniaturas) |
| `data-sem-imagem="Nome"` em `.figura` (pai da imagem) | mostra o verso com o nome (sem o nome em miniaturas) |
| `data-no-carrinho="true"` em `carta-passos` | botão escuro: a carta está no carrinho |
| `data-vendida="true"` em `est-item` | imagem cinza |
| `aria-busy="true"` em `grade`, `ref-tabela`, `ref-status`, `cad-status`, `cad-resultados` ou `.botao` | espera |
| `data-testid="loja-descricao"` | frase do topo; o HTML traz um texto padrão |
| `aria-selected` nas abas e `hidden` em `#painel-cadastrar`, `#painel-estoque`, `#painel-loja` | troca de aba |

Textos vazios em `ref-status` e `ref-fonte`, e a caixa da observação sem texto, somem sozinhos. `ref-preco` vazio mostra "Sem preço" ou o esqueleto, se a tabela estiver em espera.

## Voz

Português simples, frases curtas, verbo no botão. O nome da ação se repete no aviso. Erro diz o que houve e o que fazer.

## Imagem de compartilhamento

`assets/og.png`, 1200×630, usa só desenhos próprios. Refaça se o nome da loja mudar.
