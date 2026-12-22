'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const file = path.join(os.tmpdir(), crypto.randomUUID() + '.json');
process.env.TAKILA_PREVIEW_FILE = file;
const { createServer } = require('./takila.cjs');
const { createHandler } = require('./api/admin.js');

test.after(() => fs.rmSync(file, { force: true }));

function reqHttp(port, method, reqPath, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: reqPath, headers }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
    });
    r.on('error', reject);
    if (body !== null) r.write(body);
    r.end();
  });
}

test('cloud API mode enforces /health, timing-safe secret auth, hides HTML, and gates /cloud/seed', async () => {
  const secret = 's'.repeat(32);
  const { server } = createServer({ host: '127.0.0.1', port: 0, cloudSecret: secret });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const h = await reqHttp(port, 'GET', '/health');
    assert.equal(h.status, 200);
    assert.equal(JSON.parse(h.text).ok, true);

    const noAuth = await reqHttp(port, 'POST', '/api', { 'Content-Type': 'application/json' }, JSON.stringify({ op: 'summary' }));
    assert.equal(noAuth.status, 401);

    const badAuth = await reqHttp(port, 'POST', '/api', { 'Content-Type': 'application/json', 'X-Cloud-Admin-Secret': 'wrong' }, JSON.stringify({ op: 'summary' }));
    assert.equal(badAuth.status, 401);

    const htmlBlock = await reqHttp(port, 'GET', '/', { 'X-Cloud-Admin-Secret': secret });
    assert.equal(htmlBlock.status, 404);

    const seedOff = await reqHttp(port, 'POST', '/cloud/seed', { 'Content-Type': 'application/json', 'X-Cloud-Admin-Secret': secret }, '{}');
    assert.equal(seedOff.status, 403);

    const okApi = await reqHttp(port, 'POST', '/api', { 'Content-Type': 'application/json', 'X-Cloud-Admin-Secret': secret }, JSON.stringify({ op: 'summary' }));
    assert.equal(okApi.status, 200);
    assert.ok(Array.isArray(JSON.parse(okApi.text).products));
  } finally {
    server.closeAllConnections?.();
    await new Promise(r => server.close(r));
  }
});

test('Vercel admin proxy enforces Supabase Auth + ADMIN_EMAILS allowlist and proxies safely', async () => {
  const calls = [];
  const fakeFetch = async (url, opts = {}) => {
    calls.push({ url, opts });
    if (url.endsWith('/auth/v1/user')) {
      const auth = opts.headers?.Authorization || '';
      if (auth === 'Bearer valid-owner') return { ok: true, status: 200, json: async () => ({ email: 'elwehch123@gmail.com' }) };
      if (auth === 'Bearer valid-stranger') return { ok: true, status: 200, json: async () => ({ email: 'intruder@example.com' }) };
      return { ok: false, status: 401, json: async () => ({}) };
    }
    if (url.endsWith('/auth/v1/token?grant_type=password')) {
      const b = JSON.parse(opts.body);
      if (b.email === 'elwehch123@gmail.com' && b.password === 'correct') {
        return { ok: true, status: 200, json: async () => ({ access_token: 'valid-owner', expires_in: 3600, user: { email: 'elwehch123@gmail.com' } }) };
      }
      return { ok: false, status: 400, json: async () => ({}) };
    }
    if (url === 'https://bot.test/api') {
      assert.equal(opts.headers['X-Cloud-Admin-Secret'], 'secret-xyz-123456789012345678901');
      return { status: 200, text: async () => JSON.stringify({ ok: true, proxied: true }) };
    }
    return { ok: false, status: 404, text: async () => '{}' };
  };

  const handler = createHandler({
    env: {
      SUPABASE_URL: 'https://sb.test',
      SUPABASE_PUBLISHABLE_KEY: 'sb_pub_test',
      RAILWAY_API_URL: 'https://bot.test',
      CLOUD_ADMIN_SECRET: 'secret-xyz-123456789012345678901',
      ADMIN_EMAILS: 'elwehch123@gmail.com'
    },
    fetchImpl: fakeFetch
  });

  const server = http.createServer(handler);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const loginPage = await reqHttp(port, 'GET', '/', { Host: '127.0.0.1:' + port });
    assert.equal(loginPage.status, 200);
    assert.match(loginPage.text, /تسجيل الدخول/);

    const unauthApi = await reqHttp(port, 'POST', '/api', { Host: '127.0.0.1:' + port, Origin: 'http://127.0.0.1:' + port, 'Content-Type': 'application/json' }, '{"op":"summary"}');
    assert.equal(unauthApi.status, 401);

    const badEmail = await reqHttp(port, 'POST', '/auth/login', { Host: '127.0.0.1:' + port, Origin: 'http://127.0.0.1:' + port, 'Content-Type': 'application/json' }, JSON.stringify({ email: 'intruder@example.com', password: 'x' }));
    assert.equal(badEmail.status, 403);

    const goodLogin = await reqHttp(port, 'POST', '/auth/login', { Host: '127.0.0.1:' + port, Origin: 'http://127.0.0.1:' + port, 'Content-Type': 'application/json' }, JSON.stringify({ email: 'elwehch123@gmail.com', password: 'correct' }));
    assert.equal(goodLogin.status, 200);
    assert.match(String(goodLogin.headers['set-cookie'] || ''), /HttpOnly/i);

    const strangerApi = await reqHttp(port, 'POST', '/api', { Host: '127.0.0.1:' + port, Origin: 'http://127.0.0.1:' + port, Cookie: 'vexo_sb=valid-stranger', 'Content-Type': 'application/json' }, '{"op":"summary"}');
    assert.equal(strangerApi.status, 401);

    const ownerPage = await reqHttp(port, 'GET', '/', { Host: '127.0.0.1:' + port, Cookie: 'vexo_sb=valid-owner' });
    assert.equal(ownerPage.status, 200);
    assert.match(ownerPage.text, /cloudLogoutBtn/);
    assert.doesNotMatch(ownerPage.text, /secret-xyz/);

    const ownerApi = await reqHttp(port, 'POST', '/api', { Host: '127.0.0.1:' + port, Origin: 'http://127.0.0.1:' + port, Cookie: 'vexo_sb=valid-owner', 'Content-Type': 'application/json' }, '{"op":"summary"}');
    assert.equal(ownerApi.status, 200);
    assert.equal(JSON.parse(ownerApi.text).proxied, true);
  } finally {
    server.closeAllConnections?.();
    await new Promise(r => server.close(r));
  }
});
