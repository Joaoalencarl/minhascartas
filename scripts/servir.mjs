// Servidor local que imita o GitHub Pages: serve só o que é publicado, em /minhascartas/.
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = '/minhascartas/';
const PORTA = Number(process.env.PORT) || 4173;
// Igual à lista de .github/workflows/publicar.yml.
const PUBLICADOS = /^(index\.html|admin\.html|(css|js|assets|data)\/.+)$/;
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

/** Caminho absoluto do arquivo pedido, ou null se não for algo publicado. */
export function resolver(url) {
  let caminho;
  try {
    caminho = decodeURIComponent(new URL(url, 'http://localhost').pathname);
  } catch {
    return null;
  }
  if (!caminho.startsWith(BASE)) return null;
  const relativo = caminho.slice(BASE.length) || 'index.html';
  if (/[\\\0:]/.test(relativo) || relativo.split('/').some((p) => p.startsWith('.')) || !PUBLICADOS.test(relativo)) return null;
  const arquivo = path.resolve(RAIZ, relativo);
  return arquivo.startsWith(RAIZ + path.sep) ? arquivo : null;
}

export function criarServidor() {
  return createServer(async (req, res) => {
    const responder = (status, texto, cabecalhos = {}) => res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', ...cabecalhos }).end(texto);
    if (req.method !== 'GET' && req.method !== 'HEAD') return responder(405, 'Método não permitido');
    if (req.url === '/' || req.url === BASE.slice(0, -1)) return responder(302, '', { location: BASE });
    const arquivo = resolver(req.url);
    const info = arquivo && (await stat(arquivo).catch(() => null));
    if (!info?.isFile()) return responder(404, 'Não encontrado');
    res.writeHead(200, {
      'content-type': TIPOS[path.extname(arquivo).toLowerCase()] ?? 'application/octet-stream',
      'content-length': info.size,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    if (req.method === 'HEAD') return res.end();
    return createReadStream(arquivo).on('error', () => res.destroy()).pipe(res);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  criarServidor().listen(PORTA, '127.0.0.1', () => console.log(`Loja em http://127.0.0.1:${PORTA}${BASE}`));
}
