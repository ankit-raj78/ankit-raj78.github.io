import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pipeline } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const contentType = (file) => CONTENT_TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';

/**
 * Map a request URL to a file under `root`. The path is decoded, a trailing
 * slash means `index.html`, and anything that lands outside `root` gives null.
 * Does not touch the disk, so a directory without a trailing slash is for the server to handle.
 * @param {string} root
 * @param {string} urlPath The request target, query and fragment allowed.
 * @returns {string | null}
 */
export function resolveRequestPath(root, urlPath) {
  let pathname;
  try {
    pathname = decodeURIComponent(urlPath.split(/[?#]/, 1)[0]);
  } catch {
    return null;
  }
  if (pathname.includes('\0')) return null;
  if (pathname.endsWith('/')) pathname += 'index.html';
  const base = path.resolve(root);
  const target = path.join(base, pathname);
  return target.startsWith(base.endsWith(path.sep) ? base : base + path.sep) ? target : null;
}

function send(res, status, text, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...headers });
  res.end(text);
}

async function handle(root, req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return send(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
  }
  const file = resolveRequestPath(root, req.url ?? '/');
  if (file === null) return send(res, 404, 'Not found');

  let stat;
  try {
    stat = await fs.promises.stat(file);
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return send(res, 404, 'Not found');
    throw err;
  }
  if (stat.isDirectory()) {
    // Built from the resolved path, never the raw request, so it cannot become "//host/".
    const segments = path.relative(path.resolve(root), file).split(path.sep).map(encodeURIComponent);
    return send(res, 301, '', { Location: `/${segments.join('/')}/` });
  }
  if (!stat.isFile()) return send(res, 404, 'Not found');

  res.writeHead(200, {
    'Content-Type': contentType(file),
    'Content-Length': stat.size,
    'Cache-Control': 'no-cache',
  });
  if (req.method === 'HEAD') return res.end();
  pipeline(fs.createReadStream(file), res, () => {});
}

/**
 * A small static file server for previewing a build.
 * @param {string} root The folder to serve.
 * @returns {http.Server} Not yet listening.
 */
export function createStaticServer(root) {
  return http.createServer((req, res) => {
    handle(root, req, res).catch(() => {
      if (!res.headersSent) send(res, 500, 'Server error');
      else res.destroy();
    });
  });
}

function main(args) {
  const usage = 'Usage: node scripts/serve.mjs <dir> [--port 4173]';
  const { values, positionals } = parseArgs({ args, options: { port: { type: 'string', default: '4173' } }, allowPositionals: true });
  const port = Number(values.port);
  if (positionals.length !== 1 || !Number.isInteger(port) || port < 0 || port > 65535) {
    console.error(usage);
    process.exitCode = 1;
    return;
  }
  const root = path.resolve(positionals[0]);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    console.error(`${positionals[0]} is not a folder. Build the site first.`);
    process.exitCode = 1;
    return;
  }
  const server = createStaticServer(root);
  server.on('error', (err) => {
    console.error(err.code === 'EADDRINUSE' ? `Port ${port} is already in use. Try --port ${port + 1}.` : err.message);
    process.exitCode = 1;
  });
  server.listen(port, '127.0.0.1', () => {
    console.log(`Serving ${positionals[0]} at http://localhost:${server.address().port}`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}
