import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createStaticServer, resolveRequestPath } from '../scripts/serve.mjs';

test('resolveRequestPath stays inside root', () => {
  assert.equal(resolveRequestPath('/r', '/'), '/r/index.html');
  assert.equal(resolveRequestPath('/r', '/journeys/'), '/r/journeys/index.html');
  assert.equal(resolveRequestPath('/r', '/journeys/a.html'), '/r/journeys/a.html');
  assert.equal(resolveRequestPath('/r', '/a%20b.html'), '/r/a b.html');
  assert.equal(resolveRequestPath('/r', '/a.html?x=1#top'), '/r/a.html');
  assert.equal(resolveRequestPath('/r', '/../etc/passwd'), null);
  assert.equal(resolveRequestPath('/r', '/%2e%2e/x'), null);
  assert.equal(resolveRequestPath('/r', '/a/../../x'), null);
  assert.equal(resolveRequestPath('/r', '/%2e%2e%2fx'), null);
  assert.equal(resolveRequestPath('/r', '/%'), null, 'a malformed escape is refused, not thrown');
  assert.equal(resolveRequestPath('/r', '/a%00.html'), null);
  assert.equal(resolveRequestPath('/r', '/../r2/x'), null, 'a sibling that shares the prefix is outside');
  assert.equal(resolveRequestPath('/r/', '/x.html'), '/r/x.html');
});

const tempDirs = [];
after(() => Promise.all(tempDirs.map((dir) => fs.rm(dir, { recursive: true, force: true }))));

/** Send a request with the path exactly as given, because fetch would tidy up "/../". */
function request(port, requestPath, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: requestPath, method }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('the static server sends the right content types and refuses paths outside the root', async () => {
  const outer = await fs.mkdtemp(path.join(os.tmpdir(), 'serve-'));
  tempDirs.push(outer);
  const root = path.join(outer, 'root');
  await fs.mkdir(path.join(root, 'sub'), { recursive: true });
  await fs.writeFile(path.join(outer, 'secret.txt'), 'secret');
  const files = {
    'index.html': '<p>home</p>',
    'a b.html': '<p>spaced</p>',
    'app.mjs': 'export {};',
    'old.js': '1;',
    'site.css': 'a{}',
    'pic.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
    'photo.JPG': 'jpg',
    'data.bin': 'x',
    'sub/index.html': '<p>sub</p>',
  };
  for (const [name, text] of Object.entries(files)) await fs.writeFile(path.join(root, name), text);

  const server = createStaticServer(root);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const type = async (p) => (await request(port, p)).headers['content-type'];
    assert.equal(await type('/'), 'text/html; charset=utf-8');
    assert.equal(await type('/app.mjs'), 'text/javascript; charset=utf-8');
    assert.equal(await type('/old.js'), 'text/javascript; charset=utf-8');
    assert.equal(await type('/site.css'), 'text/css; charset=utf-8');
    assert.equal(await type('/pic.svg'), 'image/svg+xml');
    assert.equal(await type('/photo.JPG'), 'image/jpeg');
    assert.equal(await type('/data.bin'), 'application/octet-stream');

    const home = await request(port, '/');
    assert.equal(home.status, 200);
    assert.equal(home.body, '<p>home</p>');
    assert.equal((await request(port, '/a%20b.html')).body, '<p>spaced</p>');
    assert.equal((await request(port, '/sub/')).body, '<p>sub</p>');
    const head = await request(port, '/', 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(head.body, '');

    const redirect = await request(port, '/sub');
    assert.equal(redirect.status, 301);
    assert.equal(redirect.headers.location, '/sub/');

    assert.equal((await request(port, '/missing.html')).status, 404);
    for (const outside of ['/../secret.txt', '/%2e%2e/secret.txt', '/sub/../../secret.txt']) {
      const res = await request(port, outside);
      assert.equal(res.status, 404, outside);
      assert.ok(!res.body.includes('secret'), outside);
    }
    assert.equal((await request(port, '/', 'POST')).status, 405);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
