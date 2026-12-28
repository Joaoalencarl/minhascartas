import { test, expect, SENHA, esperarRecusa } from '../apoio/teste.js';

test('primeira vez: configura o token, sai e volta com a senha', async ({ painel, page }) => {
  await painel.configurar();
  await expect(painel.t('tela-configurar')).toBeHidden();

  await painel.tocar(painel.t('sair'));
  await expect(painel.t('tela-entrar')).toBeVisible();
  await expect(painel.t('tela-painel')).toBeHidden();

  await page.reload();
  await expect(painel.t('tela-entrar')).toBeVisible();
  await expect(painel.t('tela-configurar')).toBeHidden();
  await painel.entrarCom(SENHA);
  await expect(painel.t('tela-painel')).toBeVisible({ timeout: 20_000 });
});

test('senha errada é recusada e a certa continua valendo', async ({ painel, page }) => {
  await painel.configurar();
  await page.reload();
  await painel.entrarCom(`${SENHA}!`);
  await expect(painel.t('entrar-erro')).toBeVisible({ timeout: 20_000 });
  await expect(painel.t('entrar-erro')).toHaveText(/\S/);
  await expect(painel.t('tela-painel')).toBeHidden();

  await painel.entrarCom(SENHA);
  await expect(painel.t('tela-painel')).toBeVisible({ timeout: 20_000 });
});

for (const [caso, dados] of [
  ['senha com 9 caracteres', { senha: 'abcdefgh1' }],
  ['confirmação diferente', { repetida: 'outra senha longa 99' }],
  ['token vazio', { token: '' }],
]) {
  test(`configuração recusa ${caso}`, async ({ painel }) => {
    await painel.abrir();
    await painel.preencherConfiguracao(dados);
    await esperarRecusa(painel.page, 'cfg-erro');
    await expect(painel.t('tela-painel')).toBeHidden();
    await expect(painel.t('tela-configurar')).toBeVisible();
  });
}

test('token clássico é recusado sem falar com o GitHub e sem gravar nada', async ({ painel, mundo }) => {
  await painel.abrir();
  await expect(painel.t('tela-configurar')).toBeVisible();
  const antes = await painel.armazenamento();
  // Prefixo separado do resto: nenhum texto com cara de segredo no repositório.
  await painel.preencherConfiguracao({ token: ['ghp', 'a1B2'.repeat(9)].join('_') });
  await expect(painel.t('cfg-erro')).toBeVisible();
  await expect(painel.t('cfg-erro')).toHaveText(/\S/);
  await expect(painel.t('tela-painel')).toBeHidden();
  expect(mundo.requisicoes.filter((r) => r.includes('api.github.com'))).toEqual([]);
  expect(await painel.armazenamento()).toBe(antes);
});

test('esquecer a senha apaga o cofre e volta à configuração', async ({ painel, page }) => {
  await painel.configurar();
  await page.reload();
  const antes = await painel.armazenamento();
  await painel.tocar(painel.t('entrar-esquecer'));
  await painel.confirmarSePedir();
  await expect(painel.t('tela-configurar')).toBeVisible();
  expect((await painel.armazenamento()).length).toBeLessThan(antes.length);
  await page.reload();
  await expect(painel.t('tela-configurar')).toBeVisible();
});

test('token recusado pelo GitHub (401) é explicado ao vendedor', async ({ painel, mundo }) => {
  await painel.abrir();
  await painel.preencherConfiguracao({ token: mundo.token.replace('A1', 'Z9') });
  // O contrato não diz se a checagem é na configuração ou na primeira leitura.
  await expect.poll(async () => {
    for (const id of ['cfg-erro', 'entrar-erro', 'cad-erro', 'loja-erro', 'aviso', 'est-vazio']) {
      const loc = painel.t(id).first();
      if (await loc.isVisible() && /token|acesso|permiss|autoriz|inválid|expir/i.test(await loc.innerText())) return true;
    }
    return false;
  }, { message: 'mensagem sobre o token', timeout: 20_000 }).toBe(true);
});
