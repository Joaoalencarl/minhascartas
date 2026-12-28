# Testes de ponta a ponta

Escritos a partir do `PLANO.md`, não do código. Rodam no Edge já instalado, sem baixar navegador e **sem tocar na rede real**: GitHub, TCGdex, câmbio, imagens e WhatsApp são simulados em `tests/apoio/servicos.js`, com um único estado compartilhado entre painel e vitrine.

```
npm install                                # com PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
npx playwright test                        # tudo, nos três aparelhos
npx playwright test --project=celular      # só um aparelho
npx playwright test comprador -g WhatsApp  # um arquivo, um assunto
npx playwright show-report                 # relatório; o trace só existe em falha
```

Aparelhos: **C** celular 390×844 (toque), **T** tablet 820×1180 (toque), **D** computador 1280×800.

## Vigiado em todos os testes
Reprovam qualquer teste: chamada a host não simulado, token enviado a outro lugar que não `api.github.com`, erro ou exceção no console, violação de CSP. As exceções são declaradas no próprio teste com `vigia.tolerar(...)`.

## Matriz

| Requisito | O que é conferido | Arquivo | Aparelho |
| - | - | - | - |
| Vitrine | só cartas com quantidade > 0; preço, número, estado, idioma e imagem exatos | `comprador` | C T D |
| Busca e filtros | sem acento, coleção + idioma + estado juntos, ordem por preço, limpar | `comprador` | C T D |
| Detalhe | todos os campos, imagem grande, quantidade, ampliar, link direto, compartilhar, perguntar | `comprador` | C T D |
| Imagem | ausente ou quebrada não mostra ícone de erro | `comprador` | C T D |
| Carga | loja vazia, erro 500, JSON corrompido, nova tentativa | `comprador` | C T D |
| Carrinho | totais, desfazer, limite de estoque, recarregar, vendida, excluída, preço e estoque alterados | `comprador` | C T D |
| WhatsApp | mensagem linha a linha, número, várias cartas, proposta e recado, não configurado, carrinho vazio | `comprador` | C T D |
| Acesso | configurar, sair, senha errada, recusas, token clássico, esquecer, token 401 | `vendedor-acesso` | C T D |
| Catálogo | por nome (pt + en), `199/165`, `25/165`, sem resultado, fora do ar, link da Liga | `vendedor-cadastro` | C T D |
| Referência | NM→D da Jornada, parcial calculada, sem NM, anúncios invertidos, tabela que nunca sobe, mercado (`reference` sim, `ask` não), estimativa em `sem_chave`/`limite`/`nao_encontrada`/`erro`, 120 s, NM manual, reuso por 6 h | `vendedor-cadastro` | C T D |
| Preço | toque na linha preenche; digitado resiste à Jornada; trocar o estado substitui | `vendedor-cadastro` | C T D |
| Salvar | registro exato, sem duplicar, sem preço, conflito 409, conflito sem fim, 403 | `vendedor-cadastro` | C T D |
| Estoque | buscar, editar, vender, repor, desfazer, repetir cadastro, preço e quantidade na linha (D), excluir com confirmação, conflito ao excluir, vazio | `vendedor-estoque-loja` | C T D |
| Dois aparelhos | vendida, excluída ou alterada em outro aparelho, antes de salvar e no meio da gravação; dados da loja; "Vendi 1" depois de venda no outro aparelho | `dois-aparelhos` | C T D |
| Loja | lembrete e número do WhatsApp com 55, nome, descrição, percentuais aplicados na tabela | `vendedor-estoque-loja` | C T D |
| Fluxo completo | loja vazia → configurar → cadastrar → vitrine → carrinho → WhatsApp | `fluxo` | C T D |
| Segurança | token e senha fora do armazenamento, PBKDF2/AES-GCM, HTML inerte, imagem de fora, CSP | `seguranca` | C T D |
| Responsividade | sem rolagem lateral com textos longos, proporção 63:88 | `telas` | C T D |
| Toque | alvos ≥ 44 px em todas as telas | `telas` | C T |
| Teclado | Enter abre, foco preso, Esc fecha, foco volta, setas na tabela | `telas` | C T D |
| Simulador | sha, 409, 401, entrega após N consultas, detecção de escape | `simulador` | D |

## Fora do alcance desta suíte
`scripts/preco.mjs` e o workflow (testes unitários), a API real da Jornada, o cache HTTP real do GitHub (o Playwright o desliga), contraste de cores, Safari/iPhone real e a conferência no endereço público.
