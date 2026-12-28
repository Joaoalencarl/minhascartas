# Minhas Cartas

Loja pessoal de cartas Pokémon. O comprador monta o carrinho e a negociação termina no WhatsApp.

- Loja: https://joaoalencarl.github.io/minhascartas/
- Painel do vendedor: https://joaoalencarl.github.io/minhascartas/admin.html

## Preparar (uma vez)

**1. Publicação.** No GitHub, em *Settings → Pages*, escolha *Source: GitHub Actions*.

**2. Token do painel.** Permite que o painel grave as cartas neste repositório.
1. Abra [github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new).
2. Em *Repository access*, marque *Only select repositories* e escolha só `minhascartas`.
3. Em *Permissions*, deixe *Contents* e *Actions* em *Read and write*.
4. Copie o token, abra o painel, cole e crie uma senha de 10 caracteres ou mais.

O token fica cifrado só naquele aparelho. Esqueceu a senha ou o token venceu? Use *Esqueci a senha* e cole um novo. Repita o passo 4 em cada aparelho.

**3. Preços da Jornada Games (opcional).** Crie a chave em [Integrações → Chaves de API](https://www.jornadagames.com/dashboard/integrations/api-keys), com acesso a catálogo e mercado. Depois, no repositório, vá em *Settings → Secrets and variables → Actions → New repository secret*, com o nome `JORNADA_API_KEY`. Nunca coloque a chave em um arquivo. Sem ela, o painel mostra uma estimativa internacional.

**4. WhatsApp.** No painel, aba *Loja*, informe o número com DDD. Ele fica visível para quem visita a loja.

## Cadastrar uma carta

1. Aba *Cadastrar*: busque pelo nome (`charizard`), nome e número (`charizard 199`) ou número impresso (`199/165`).
2. Toque na carta e confira idioma e acabamento.
3. Toque no estado da carta: o preço de referência preenche o seu preço. Mude se quiser.
4. Salve. A loja pública atualiza em cerca de 1 minuto.

O preço da Jornada leva até 1 minuto; dá para preencher e salvar sem esperar. O plano grátis permite cerca de 100 consultas por dia.

## Rodar no computador

Precisa do Node 22 ou mais novo.

```
npm run servir   # http://127.0.0.1:4173/minhascartas/
npm test         # testes da lógica
npm install && npm run e2e   # testes no navegador
```

O painel local grava no repositório de verdade.
