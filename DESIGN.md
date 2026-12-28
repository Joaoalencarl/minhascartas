# Design

A vitrine é uma folha de fichário: as cartas ficam em bolsos que dividem a mesma costura, sem caixas soltas. Do tablet para cima aparece a margem furada. A arte da carta é a única coisa muito colorida; o resto é quieto.

## Tokens (`css/base.css`)

| Token | Valor | Uso |
| - | - | - |
| `--capa` | `#0f3d44` | topo e botões |
| `--folha` / `--bolso` / `--costura` | `#dfe8e8` / `#f5f9f9` / `#b9c9ca` | fundo, bolso, linhas |
| `--tinta` / `--tinta-suave` | `#10282d` / `#466066` | texto |
| `--preco` | `#ffcb3d` | **só preço** e a linha de estado escolhida, que define o preço |
| `--conversa` | `#0b7446` | finalizar no WhatsApp |
| `--nm` `--sp` `--mp` `--hp` `--d` | verde a vermelho | estado, sempre com a sigla |

Letra: títulos e preços na condensada nativa de cada sistema (`--estreita`); texto na fonte do sistema. Nada para baixar. Campos com 16 px ou mais, para o iPhone não dar zoom.

## Decisões

- Grade: 2 colunas até 599 px, 3 até 767, 4 até 1023, 5 acima. Abaixo de 360 px, preço e botão empilham.
- Etiqueta: preço e botão + são uma peça só, para comprar sem abrir a carta.
- Filtros: três seletores nativos em uma linha. Só a busca acompanha a rolagem.
- Carrinho: fixo no canto inferior direito até 1023 px; na barra da busca acima disso. Abre como folha no celular e como lateral no tablet.
- Cadastro: ao abrir o formulário, a busca some por CSS; Cancelar traz de volta. Salvar fica preso embaixo.
- Computador: no cadastro, a carta fica menor para o preço aparecer ao lado da tabela sem rolar.
- Links sozinhos na linha usam `.link-solto` (44 px de toque).
- Movimento: só a abertura das janelas e os indicadores de espera.

## Ganchos além do contrato

| Gancho | Efeito |
| - | - |
| `data-estado="NM"` em `carta-estado`, `detalhe-estado`, `ref-linha` | cor do estado |
| `data-sem-imagem="Nome"` em `.figura` (pai da imagem) | mostra o verso com o nome (sem o nome em miniaturas) |
| `data-no-carrinho="true"` em `carta-adicionar` | troca + por ✓ |
| `data-vendida="true"` em `est-item` | imagem cinza e preço apagado |
| `aria-busy="true"` em `grade`, `ref-tabela`, `ref-status`, `cad-status`, `cad-resultados` ou `.botao` | espera |
| `data-testid="loja-descricao"` | frase do topo; o HTML traz um texto padrão |
| `aria-selected` nas abas e `hidden` em `#painel-cadastrar`, `#painel-estoque`, `#painel-loja` | troca de aba |

Textos vazios na ficha do detalhe, na observação, em `ref-status` e em `ref-fonte` somem sozinhos. `ref-preco` vazio mostra "Sem preço" ou o esqueleto, se a tabela estiver em espera.

## Voz

Português simples, frases curtas, verbo no botão. O nome da ação se repete no aviso. Erro diz o que houve e o que fazer.

## Imagem de compartilhamento

`assets/og.png`, 1200×630, usa só desenhos próprios. Refaça se o nome da loja mudar.
