import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import test from 'node:test';
import { criarServidor, resolver } from '../../scripts/servir.mjs';

test('só resolve o que é publicado', () => {
  assert.match(resolver('/minhascartas/'), /index\.html$/);
  assert.match(resolver('/minhascartas/data/loja.json?x=1'), /loja\.json$/);
  for (const u of ['/', '/index.html', '/minhascartas/PLANO.md', '/minhascartas/package.json', '/minhascartas/js/%2e%2e%2fpackage.json', '/minhascartas/js/..%5c..%5cx', '/minhascartas/js/.env', '/minhascartas/js/x%00', '/minhascartas/%zz']) {
    assert.equal(resolver(u), null, u);
  }
});

test('responde como o Pages e barra travessia crua', async (t) => {
  const servidor = criarServidor().listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  t.after(() => servidor.close());
  const pedir = async (path, method = 'GET') => {
    const req = request({ port: servidor.address().port, host: '127.0.0.1', path, method, agent: false }).end();
    const [res] = await once(req, 'response');
    res.resume();
    return res;
  };
  const ok = await pedir('/minhascartas/data/cartas.json');
  assert.deepEqual([ok.statusCode, ok.headers['content-type']], [200, 'application/json; charset=utf-8']);
  assert.equal((await pedir('/minhascartas')).headers.location, '/minhascartas/');
  assert.equal((await pedir('/minhascartas/js/../../PLANO.md')).statusCode, 404);
  assert.equal((await pedir('/minhascartas/js/')).statusCode, 404);
  assert.equal((await pedir('/minhascartas/', 'POST')).statusCode, 405);
});
