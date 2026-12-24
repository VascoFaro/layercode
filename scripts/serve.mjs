// Minimal static server for local plugin testing. Binds to localhost only.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';

const root = resolve(import.meta.dirname, '..', process.argv[2] ?? 'dist');
const index = process.env.INDEX ?? 'manifest.json';
const port = Number(process.env.PORT ?? 4400);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

createServer(async (req, res) => {
  // Penpot fetches the manifest and plugin code cross-origin.
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // Local development: always serve the latest build.
  res.setHeader('Cache-Control', 'no-store');
  try {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
    const file = resolve(join(root, rel === '' ? index : rel));
    if (file !== root && !file.startsWith(root + sep)) throw new Error('outside root');
    if (!(await stat(file)).isFile()) throw new Error('not a file');
    res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
    res.end(await readFile(file));
  } catch {
    res.statusCode = 404;
    res.end('Not found');
  }
}).listen(port, process.env.HOST ?? '127.0.0.1', () => {
  console.log(`LayerCode is served at http://localhost:${port}/manifest.json`);
});
