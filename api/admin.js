'use strict';
// VEXO SUB Vercel Admin Panel Proxy (zero npm deps).
// Passwordless single-owner auth: owner runs /panel in @vexosubbot to get a single-use
// magic link -> exchanged here for a 15-minute HttpOnly session cookie verified against Railway.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { html } = require('../dashboard.cjs');

const ROOT = path.resolve(__dirname, '..');
const COOKIE_NAME = 'vexo_sid';

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
  }
  return out;
}

function getConfig(env = process.env) {
  const railwayUrl = String(env.RAILWAY_API_URL || '').replace(/\/+$/, '');
  const cloudSecret = String(env.CLOUD_ADMIN_SECRET || '').trim();
  return { railwayUrl, cloudSecret };
}

function setSecurityHeaders(res, nonce) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'`
  );
}

function lockedHtml(reason) {
  const isExpired = reason === 'expired';
  const isBadLink = reason === 'invalid_link';
  const title = isBadLink ? 'الرابط غير صالح أو منتهي' : isExpired ? 'انتهت مدة الجلسة (15 دقيقة)' : 'لوحة التحكم محمية';
  const body = isBadLink
    ? 'هذا الرابط استُخدم مسبقًا أو انتهت صلاحيته (5 دقائق). أرسل الأمر /panel في البوت للحصول على رابط جديد.'
    : 'للدخول بدون كلمة مرور: افتح البوت على تيليجرام وأرسل الأمر /panel ليصلك رابط دخول خاص صالح لمدة 15 دقيقة.';
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>VEXO SUB · ${title}</title>
<style>
*,*::before,*::after{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f7f9;color:#181a20;font:14px/1.6 'IBM Plex Sans Arabic','Segoe UI',Tahoma,system-ui,sans-serif;padding:20px}
.card{width:100%;max-width:420px;background:#fff;border:1px solid #e7e9ee;border-radius:18px;padding:30px;text-align:center;box-shadow:0 12px 32px rgba(24,26,32,.06)}
.dot{width:14px;height:14px;border-radius:50%;background:#ff9f24;box-shadow:0 0 0 5px rgba(255,159,24,.18);margin:0 auto 14px}
h1{margin:0 0 10px;font-size:20px;font-weight:700}
p{margin:0 0 18px;color:#555d69;font-size:14px}
code{display:inline-block;padding:3px 8px;border-radius:8px;background:#f6f7f9;border:1px solid #e7e9ee;direction:ltr;font-weight:700;color:#181a20}
.note{font-size:12px;color:#666e7b}
</style>
</head>
<body>
<main class="card">
  <div class="dot"></div>
  <h1>${title}</h1>
  <p>${body}</p>
  <p class="note">الأمر يعمل لحساب المالك فقط داخل البوت: <code>/panel</code></p>
</main>
</body>
</html>`;
}

function json(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

function expectedOriginOk(req) {
  const origin = String(req.headers.origin || '');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  if (!origin || !host) return false;
  return origin === 'https://' + host || origin === 'http://' + host;
}

function buildCookie(token, maxAge, secure = true) {
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

function readJsonBody(req, maxBytes = 65536) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > maxBytes) { reject(Error('too_large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        const parsed = raw ? JSON.parse(raw) : {};
        resolve(parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {});
      } catch { reject(Error('invalid_json')); }
    });
    req.on('error', reject);
  });
}

async function verifySessionWithRailway(sessionToken, cfg, fetchImpl) {
  if (!sessionToken || !cfg.railwayUrl || !cfg.cloudSecret) return false;
  try {
    const r = await fetchImpl(`${cfg.railwayUrl}/cloud/verify-session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Cloud-Admin-Secret': cfg.cloudSecret },
      body: JSON.stringify({ sessionToken }),
      signal: AbortSignal.timeout(8000)
    });
    return r.ok;
  } catch { return false; }
}

function injectLogoutBar(pageHtml, nonce) {
  const snippet = `<button id="cloudLogoutBtn" type="button" style="position:fixed;bottom:14px;left:14px;z-index:9999;padding:7px 12px;border:1px solid #e7e9ee;border-radius:999px;background:#ffffff;color:#c5313e;font:600 12px/1 'IBM Plex Sans Arabic','Segoe UI',sans-serif;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.08)">إنهاء الجلسة</button><script nonce="${nonce}">document.getElementById('cloudLogoutBtn')?.addEventListener('click',async()=>{await fetch('/auth/logout',{method:'POST'});location.href='/'});</script>`;
  return pageHtml.replace('</body>', snippet + '</body>');
}

function createHandler({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  return async (req, res) => {
    const cfg = getConfig(env);
    const nonce = randomUUID();
    setSecurityHeaders(res, nonce);
    const reqUrl = new URL(req.url || '/', 'https://' + (req.headers['x-forwarded-host'] || req.headers.host || 'localhost'));
    const pathname = reqUrl.pathname;
    const isSecure = String(req.headers['x-forwarded-proto'] || 'https').includes('https');

    if (!cfg.railwayUrl || !cfg.cloudSecret) {
      return json(res, 503, { error: 'Backend API secret is not configured.' });
    }

    // One-time magic link from /panel in Telegram -> exchange for 15-min HttpOnly cookie and strip ?t= from URL.
    if (pathname === '/auth/magic' && req.method === 'GET') {
      const purpose = String(req.headers.purpose || req.headers['sec-purpose'] || '').toLowerCase();
      if (purpose.includes('prefetch')) {
        res.writeHead(204);
        return res.end();
      }
      const token = String(reqUrl.searchParams.get('t') || '');
      if (!token || token.length < 32) {
        res.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(lockedHtml('invalid_link'));
      }
      try {
        const up = await fetchImpl(`${cfg.railwayUrl}/cloud/consume-magic`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Cloud-Admin-Secret': cfg.cloudSecret },
          body: JSON.stringify({ token }),
          signal: AbortSignal.timeout(8000)
        });
        const data = await up.json().catch(() => null);
        if (!up.ok || !data?.sessionToken) {
          res.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8' });
          return res.end(lockedHtml('invalid_link'));
        }
        const maxAge = Math.min(900, Math.max(60, Number(data.expiresIn) || 900));
        res.setHeader('Set-Cookie', buildCookie(data.sessionToken, maxAge, isSecure));
        res.writeHead(302, { Location: '/' });
        return res.end();
      } catch {
        res.writeHead(502, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(lockedHtml('invalid_link'));
      }
    }

    if (pathname === '/auth/logout' && req.method === 'POST') {
      if (req.headers.origin && !expectedOriginOk(req)) return json(res, 403, { error: 'Invalid origin' });
      const sessionToken = parseCookies(req.headers.cookie)[COOKIE_NAME] || '';
      if (sessionToken) {
        await fetchImpl(`${cfg.railwayUrl}/cloud/revoke-session`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Cloud-Admin-Secret': cfg.cloudSecret },
          body: JSON.stringify({ sessionToken }),
          signal: AbortSignal.timeout(5000)
        }).catch(() => null);
      }
      res.setHeader('Set-Cookie', buildCookie('', 0, isSecure));
      return json(res, 200, { ok: true });
    }

    const sessionToken = parseCookies(req.headers.cookie)[COOKIE_NAME] || '';

    // Fast path for /api: Railway checks BOTH X-Cloud-Admin-Secret and X-Cloud-Admin-Session in 1 hop.
    if (pathname === '/api' && req.method === 'POST') {
      if (!expectedOriginOk(req)) return json(res, 403, { error: 'Invalid origin' });
      if (!sessionToken) return json(res, 401, { error: 'انتهت الجلسة — أرسل /panel في البوت للحصول على رابط جديد.' });
      let body;
      try { body = await readJsonBody(req, 65536); } catch { return json(res, 400, { error: 'Invalid request body' }); }
      try {
        const up = await fetchImpl(`${cfg.railwayUrl}/api`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Cloud-Admin-Secret': cfg.cloudSecret,
            'X-Cloud-Admin-Session': sessionToken
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(25000)
        });
        if (up.status === 401) {
          res.setHeader('Set-Cookie', buildCookie('', 0, isSecure));
        }
        const txt = await up.text();
        res.writeHead(up.status, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(txt);
      } catch {
        return json(res, 502, { error: 'تعذر الاتصال بخادم البوت على Railway.' });
      }
    }

    const valid = await verifySessionWithRailway(sessionToken, cfg, fetchImpl);
    if (!valid) {
      if (sessionToken) res.setHeader('Set-Cookie', buildCookie('', 0, isSecure));
      if (pathname === '/' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(lockedHtml(sessionToken ? 'expired' : 'locked'));
      }
      return json(res, 401, { error: 'unauthorized' });
    }

    if (pathname === '/' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(injectLogoutBar(html.replaceAll('__NONCE__', nonce), nonce));
    }

    if (pathname === '/assets/welcome-banner.jpg' && req.method === 'GET') {
      const p = path.join(ROOT, 'assets', 'welcome-banner.jpg');
      return fs.readFile(p, (err, data) => {
        if (err) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' });
        res.end(data);
      });
    }

    const emojiMatch = /^\/emoji\/(\d{15,21}\.webp)$/.exec(pathname);
    if (emojiMatch && req.method === 'GET') {
      const p = path.join(ROOT, 'emoji-cache', emojiMatch[1]);
      return fs.readFile(p, (err, data) => {
        if (err) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': 'private, max-age=86400' });
        res.end(data);
      });
    }

    return json(res, 404, { error: 'not_found' });
  };
}

const handler = createHandler();
module.exports = handler;
module.exports.createHandler = createHandler;
