import assert from 'node:assert/strict';
import test from 'node:test';
import { criarArmazenamento } from '../../js/armazenamento.js';
import { cifrar, cofreValido, decifrar, SenhaIncorreta } from '../../js/cofre.js';
import { memoria } from './apoio.js';

const SEGREDO = 'token-de-exemplo';
const SENHA = 'senha com açúcar 🍬';

test('cifra e decifra; senha errada e dado adulterado falham', async () => {
  const [a, b] = await Promise.all([cifrar(SEGREDO, SENHA), cifrar(SEGREDO, SENHA)]);
  assert.ok(a.iteracoes >= 600_000);
  assert.notEqual(a.sal, b.sal);
  assert.notEqual(a.iv, b.iv);
  assert.ok(!JSON.stringify(a).includes(SEGREDO));
  assert.equal(await decifrar(JSON.parse(JSON.stringify(a)), SENHA), SEGREDO);
  await assert.rejects(decifrar(a, 'outra senha qualquer'), SenhaIncorreta);
  await assert.rejects(decifrar({ ...a, dados: b.dados }, SENHA), SenhaIncorreta);
});

test('cofre inválido é recusado antes de derivar a chave', async () => {
  const base = { v: 1, iteracoes: 600_000, sal: 'YQ==', iv: 'YQ==', dados: 'YQ==' };
  assert.ok(cofreValido(base));
  for (const r of [null, {}, { ...base, v: 2 }, { ...base, iteracoes: 1000 }, { ...base, iteracoes: 1e12 }, { ...base, sal: '<>' }, { ...base, dados: undefined }]) assert.ok(!cofreValido(r));
  await assert.rejects(decifrar({ ...base, iteracoes: 1 }, SENHA), /danificado/);
});

test('armazenamento usa prefixo e nunca lança', () => {
  const m = memoria();
  const a = criarArmazenamento(m);
  assert.ok(a.gravar('x', { n: 1 }));
  assert.deepEqual([...m.mapa.keys()], ['minhascartas:x']);
  assert.deepEqual(a.ler('x'), { n: 1 });
  m.setItem('minhascartas:x', '{quebrado');
  assert.equal(a.ler('x'), null);
  a.apagar('x');
  assert.equal(m.mapa.size, 0);
  const bloqueado = criarArmazenamento({ getItem() { throw new Error(); }, setItem() { throw new Error(); }, removeItem() { throw new Error(); } });
  assert.equal(bloqueado.ler('x'), null);
  assert.equal(bloqueado.gravar('x', 1), false);
  bloqueado.apagar('x');
});
