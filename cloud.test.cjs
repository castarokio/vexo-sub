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
const {
  createServer,
  issueAdminMagicToken,
  consumeAdminMagicToken,
  verifyAdminCloudSession,
  revokeAdminCloudSession
} = require('./takila.cjs');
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

test('admin magic tokens are single-use and 15-minute cloud sessions expire and revoke cleanly', () => {
  const t0 = 1_000_000;
  const { token, expiresAt } = issueAdminMagicToken(t0);
  assert.equal(expiresAt, t0 + 5 * 60 * 1000);
  const sess = consumeAdminMagicToken(token, t0 + 1000);
  assert.ok(sess?.sessionToken);
  assert.equal(sess.expiresIn, 900);
  // Cannot reuse the same magic link
  assert.equal(consumeAdminMagicToken(token, t0 + 2000), null);
  // Valid during 15 min window, revocable immediately, and expires at 15 min
  assert.equal(verifyAdminCloudSession(sess.sessionToken, t0 + 1000 + 14 * 60 * 1000), true);
  assert.equal(revokeAdminCloudSession(sess.sessionToken), true);
  assert.equal(verifyAdminCloudSession(sess.sessionToken, t0 + 2000), false);
  const sess2 = consumeAdminMagicToken(issueAdminMagicToken(t0).token, t0 + 1000);
  assert.equal(verifyAdminCloudSession(sess2.sessionToken, t0 + 1000 + 15 * 60 * 1000 + 1), false);
});

test('cloud API mode enforces /health, timing-safe secret auth, magic endpoints, and 15-min session on /api', async () => {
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

    const { token } = issueAdminMagicToken();
    const consumed = await reqHttp(port, 'POST', '/cloud/consume-magic', { 'Content-Type': 'application/json', 'X-Cloud-Admin-Secret': secret }, JSON.stringify({ token }));
    assert.equal(consumed.status, 200);
    const { sessionToken } = JSON.parse(consumed.text);

    const replay = await reqHttp(port, 'POST', '/cloud/consume-magic', { 'Content-Type': 'application/json', 'X-Cloud-Admin-Secret': secret }, JSON.stringify({ token }));
    assert.equal(replay.status, 401);

    const badSessApi = await reqHttp(port, 'POST', '/api', { 'Content-Type': 'application/json', 'X-Cloud-Admin-Secret': secret, 'X-Cloud-Admin-Session': 'invalid-session' }, JSON.stringify({ op: 'summary' }));
    assert.equal(badSessApi.status, 401);

    const okSessApi = await reqHttp(port, 'POST', '/api', { 'Content-Type': 'application/json', 'X-Cloud-Admin-Secret': secret, 'X-Cloud-Admin-Session': sessionToken }, JSON.stringify({ op: 'summary' }));
    assert.equal(okSessApi.status, 200);
    assert.ok(Array.isArray(JSON.parse(okSessApi.text).products));

    const revoked = await reqHttp(port, 'POST', '/cloud/revoke-session', { 'Content-Type': 'application/json', 'X-Cloud-Admin-Secret': secret }, JSON.stringify({ sessionToken }));
    assert.equal(revoked.status, 200);

    const afterRevoke = await reqHttp(port, 'POST', '/cloud/verify-session', { 'Content-Type': 'application/json', 'X-Cloud-Admin-Secret': secret }, JSON.stringify({ sessionToken }));
    assert.equal(afterRevoke.status, 401);
  } finally {
    server.closeAllConnections?.();
    await new Promise(r => server.close(r));
  }
});

test('Vercel admin proxy exchanges /auth/magic for 15-min HttpOnly cookie and gates all routes', async () => {
  const validTok = 'm'.repeat(43);
  const validSess = 'sess_' + 'x'.repeat(38);
  let consumed = false;
  const fakeFetch = async (url, opts = {}) => {
    assert.equal(opts.headers['X-Cloud-Admin-Secret'], 'secret-xyz-123456789012345678901');
    if (url === 'https://bot.test/cloud/consume-magic') {
      const b = JSON.parse(opts.body);
      if (b.token === validTok && !consumed) {
        consumed = true;
        return { ok: true, status: 200, json: async () => ({ ok: true, sessionToken: validSess, expiresIn: 900 }) };
      }
      return { ok: false, status: 401, json: async () => ({ error: 'invalid' }) };
    }
    if (url === 'https://bot.test/cloud/verify-session') {
      const b = JSON.parse(opts.body);
      return { ok: b.sessionToken === validSess, status: b.sessionToken === validSess ? 200 : 401 };
    }
    if (url === 'https://bot.test/cloud/revoke-session') {
      return { ok: true, status: 200 };
    }
    if (url === 'https://bot.test/api') {
      const ok = opts.headers['X-Cloud-Admin-Session'] === validSess;
      return { status: ok ? 200 : 401, text: async () => JSON.stringify(ok ? { ok: true, proxied: true } : { error: 'expired' }) };
    }
    return { ok: false, status: 404, text: async () => '{}' };
  };

  const handler = createHandler({
    env: { RAILWAY_API_URL: 'https://bot.test', CLOUD_ADMIN_SECRET: 'secret-xyz-123456789012345678901' },
    fetchImpl: fakeFetch
  });

  const server = http.createServer(handler);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const locked = await reqHttp(port, 'GET', '/', { Host: '127.0.0.1:' + port });
    assert.equal(locked.status, 200);
    assert.match(locked.text, /\/panel/);

    const unauthApi = await reqHttp(port, 'POST', '/api', { Host: '127.0.0.1:' + port, Origin: 'http://127.0.0.1:' + port, 'Content-Type': 'application/json' }, '{"op":"summary"}');
    assert.equal(unauthApi.status, 401);

    const prefetch = await reqHttp(port, 'GET', '/auth/magic?t=' + validTok, { Host: '127.0.0.1:' + port, 'Sec-Purpose': 'prefetch' });
    assert.equal(prefetch.status, 204);
    assert.equal(consumed, false);

    const magic = await reqHttp(port, 'GET', '/auth/magic?t=' + validTok, { Host: '127.0.0.1:' + port });
    assert.equal(magic.status, 302);
    assert.equal(magic.headers.location, '/');
    const cookie = String(magic.headers['set-cookie'] || '');
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /Max-Age=900/);

    const replay = await reqHttp(port, 'GET', '/auth/magic?t=' + validTok, { Host: '127.0.0.1:' + port });
    assert.equal(replay.status, 401);

    const panel = await reqHttp(port, 'GET', '/', { Host: '127.0.0.1:' + port, Cookie: 'vexo_sid=' + validSess });
    assert.equal(panel.status, 200);
    assert.match(panel.text, /cloudLogoutBtn/);
    assert.doesNotMatch(panel.text, /secret-xyz/);

    const okApi = await reqHttp(port, 'POST', '/api', { Host: '127.0.0.1:' + port, Origin: 'http://127.0.0.1:' + port, Cookie: 'vexo_sid=' + validSess, 'Content-Type': 'application/json' }, '{"op":"summary"}');
    assert.equal(okApi.status, 200);
    assert.equal(JSON.parse(okApi.text).proxied, true);

    const emojiOk = await reqHttp(port, 'GET', '/emoji/5195033767969839232.webp', { Host: '127.0.0.1:' + port, Cookie: 'vexo_sid=' + validSess });
    assert.equal(emojiOk.status, 200);
    assert.match(String(emojiOk.headers['content-type'] || ''), /image\/webp/);

    const bannerOk = await reqHttp(port, 'GET', '/assets/welcome-banner.jpg', { Host: '127.0.0.1:' + port, Cookie: 'vexo_sid=' + validSess });
    assert.equal(bannerOk.status, 200);
    assert.match(String(bannerOk.headers['content-type'] || ''), /image\/jpeg/);

    const badLogoutOrigin = await reqHttp(port, 'POST', '/auth/logout', { Host: '127.0.0.1:' + port, Origin: 'https://evil.example', Cookie: 'vexo_sid=' + validSess });
    assert.equal(badLogoutOrigin.status, 403);

    const expiredApi = await reqHttp(port, 'POST', '/api', { Host: '127.0.0.1:' + port, Origin: 'http://127.0.0.1:' + port, Cookie: 'vexo_sid=expired-token-000000000000000000000000', 'Content-Type': 'application/json' }, '{"op":"summary"}');
    assert.equal(expiredApi.status, 401);
    assert.match(String(expiredApi.headers['set-cookie'] || ''), /Max-Age=0/);
  } finally {
    server.closeAllConnections?.();
    await new Promise(r => server.close(r));
  }
});
