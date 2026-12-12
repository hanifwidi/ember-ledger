// serve.ts — a tiny static server for playing Ember Ledger
// locally: `node serve.ts`, then open http://localhost:8080.
// Serves only the game/ directory beside this file.

import { createServer } from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const gameRoot = join(here, 'game');
const port = Number(process.env.PORT || 8080);

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};

const server = createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  const rel = normalize(decodeURIComponent(url.pathname)).replace(/^[/.]+/, '');
  const full = join(gameRoot, rel === '' ? 'index.html' : rel);
  if (!full.startsWith(gameRoot)) {
    res.writeHead(403);
    res.end('forbidden');
    return;
  }
  try {
    if (!statSync(full).isFile()) throw new Error('not a file');
    res.writeHead(200, {
      'content-type': TYPES[extname(full)] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(readFileSync(full));
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log('Ember Ledger at http://localhost:' + port + ' (serving game/)');
  console.log('Try http://localhost:' + port + '/?seed=ember-ledger for a seeded run.');
});
