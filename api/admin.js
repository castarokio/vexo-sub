'use strict';
// VEXO SUB Vercel Admin Panel Proxy (zero npm deps).
// Authenticates strictly via Supabase Auth (HttpOnly cookie) + ADMIN_EMAILS allowlist,
// then serves Console v3.0 (dashboard.cjs) and proxies /api server-side to Railway.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { html } = require('../dashboard.cjs');

const ROOT = path.resolve(__dirname, '..');
const COOKIE_NAME = 'vexo_sb';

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
  const supabaseUrl = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const supabaseKey = String(env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || '').trim();
  const railwayUrl = String(env.RAILWAY_API_URL || '').replace(/\/+$/, '');
  const cloudSecret = String(env.CLOUD_ADMIN_SECRET || '').trim();
  const adminEmails = new Set(
    String(env.ADMIN_EMAILS || '')
      .split(',')
      .map(s => s.trim().toLowerCase())
      .filter(Boolean)
  );
  return { supabaseUrl, supabaseKey, railwayUrl, cloudSecret, adminEmails };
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

function loginHtml(nonce) {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>VEXO SUB · تسجيل الدخول</title>
<style>
*,*::before,*::after{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f7f9;color:#181a20;font:14px/1.55 'IBM Plex Sans Arabic','Segoe UI',Tahoma,system-ui,sans-serif;padding:20px}
.card{width:100%;max-width:400px;background:#fff;border:1px solid #e7e9ee;border-radius:18px;padding:28px;box-shadow:0 12px 32px rgba(24,26,32,.06)}
.brand{display:flex;align-items:center;gap:10px;margin-bottom:8px}
.dot{width:12px;height:12px;border-radius:50%;background:#ff9f24;box-shadow:0 0 0 4px rgba(255,159,24,.18)}
h1{margin:0;font-size:20px;font-weight:700}
p{margin:0 0 20px;color:#555d69;font-size:13px}
label{display:block;font-size:12px;font-weight:600;color:#555d69;margin-bottom:6px}
input{width:100%;padding:11px 12px;border:1px solid #d7dbe1;border-radius:10px;font:inherit;direction:ltr;margin-bottom:14px;background:#fff;color:#181a20}
input:focus{outline:2px solid #ff9f24;border-color:#ff9f24}
button{width:100%;padding:11px 14px;border:0;border-radius:10px;background:#ff9f24;color:#161719;font:inherit;font-weight:700;cursor:pointer}
button:hover{filter:brightness(.96)}
button.ghost{margin-top:10px;background:transparent;color:#245fc1;border:1px solid #e7e9ee;font-weight:600}
.msg{margin-top:12px;padding:10px 12px;border-radius:10px;font-size:13px;display:none}
.msg.err{display:block;background:#fef2f2;color:#c5313e;border:1px solid #fecaca}
.msg.ok{display:block;background:#ecfdf5;color:#087953;border:1px solid #a7f3d0}
</style>
</head>
<body>
<main class="card">
  <div class="brand"><span class="dot"></span><h1>VEXO SUB · لوحة التحكم</h1></div>
  <p>دخول خاص بالمالك فقط عبر Supabase Auth</p>
  <form id="loginForm">
    <label for="email">البريد الإلكتروني</label>
    <input id="email" type="email" autocomplete="username" required placeholder="owner@example.com">
    <label for="password">كلمة المرور</label>
    <input id="password" type="password" autocomplete="current-password" required placeholder="••••••••">
    <button type="submit" id="subBtn">تسجيل الدخول</button>
    <button type="button" class="ghost" id="recBtn">إرسال رابط تعيين / إعادة كلمة المرور</button>
    <div id="msg" class="msg"></div>
  </form>
</main>
<script nonce="${nonce}">
const $=id=>document.getElementById(id);
const show=(t,k)=>{const m=$('msg');m.textContent=t;m.className='msg '+k};
$('loginForm').onsubmit=async e=>{
  e.preventDefault();
  $('subBtn').disabled=true;
  try{
    const r=await fetch('/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:$('email').value.trim(),password:$('password').value})});
    const j=await r.json().catch(()=>({}));
    if(!r.ok)throw Error(j.error||'فشل تسجيل الدخول');
    location.href='/';
  }catch(err){show(err.message,'err')}
  finally{$('subBtn').disabled=false}
};
$('recBtn').onclick=async()=>{
  const email=$('email').value.trim();
  if(!email){show('أدخل البريد الإلكتروني أولًا','err');return}
  $('recBtn').disabled=true;
  try{
    const r=await fetch('/auth/recover',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email})});
    const j=await r.json().catch(()=>({}));
    if(!r.ok)throw Error(j.error||'تعذر الإرسال');
    show('إذا كان البريد مصرحًا به فستصلك رسالة التعيين الآن.','ok');
  }catch(err){show(err.message,'err')}
  finally{$('recBtn').disabled=false}
};
</script>
</body>
</html>`;
}

function readJsonBody(req, maxBytes = 65536) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(Error('too_large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        const parsed = raw ? JSON.parse(raw) : {};
        resolve(parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {});
      } catch {
        reject(Error('invalid_json'));
      }
    });
    req.on('error', reject);
  });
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

async function verifySession(req, cfg, fetchImpl = globalThis.fetch) {
  const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
  if (!token || !cfg.supabaseUrl || !cfg.supabaseKey || !cfg.adminEmails.size) return null;
  try {
    const r = await fetchImpl(`${cfg.supabaseUrl}/auth/v1/user`, {
      headers: { apikey: cfg.supabaseKey, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000)
    });
    if (!r.ok) return null;
    const user = await r.json();
    const email = String(user?.email || '').trim().toLowerCase();
    if (!email || !cfg.adminEmails.has(email)) return null;
    return { email, token };
  } catch {
    return null;
  }
}

function buildCookie(token, maxAge, secure = true) {
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

function injectLogoutBar(pageHtml, nonce) {
  const snippet = `<button id="cloudLogoutBtn" type="button" style="position:fixed;bottom:14px;left:14px;z-index:9999;padding:7px 12px;border:1px solid #e7e9ee;border-radius:999px;background:#ffffff;color:#c5313e;font:600 12px/1 'IBM Plex Sans Arabic','Segoe UI',sans-serif;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.08)">تسجيل الخروج</button><script nonce="${nonce}">document.getElementById('cloudLogoutBtn')?.addEventListener('click',async()=>{await fetch('/auth/logout',{method:'POST'});location.href='/'});</script>`;
  return pageHtml.replace('</body>', snippet + '</body>');
}

function createHandler({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  return async (req, res) => {
    const cfg = getConfig(env);
    const nonce = randomUUID();
    setSecurityHeaders(res, nonce);
    const reqUrl = new URL(req.url || '/', 'https://' + (req.headers.host || 'localhost'));
    const pathname = reqUrl.pathname;
    const isSecure = String(req.headers['x-forwarded-proto'] || 'https').includes('https');

    if (!cfg.supabaseUrl || !cfg.supabaseKey || !cfg.adminEmails.size) {
      return json(res, 503, { error: 'Admin panel auth is not configured.' });
    }

    // Auth routes
    if (pathname === '/auth/logout' && req.method === 'POST') {
      res.setHeader('Set-Cookie', buildCookie('', 0, isSecure));
      return json(res, 200, { ok: true });
    }
    if (pathname === '/auth/login' && req.method === 'POST') {
      if (!expectedOriginOk(req)) return json(res, 403, { error: 'Invalid origin' });
      let body;
      try { body = await readJsonBody(req, 4096); } catch { return json(res, 400, { error: 'Invalid body' }); }
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!email || !password) return json(res, 400, { error: 'أدخل البريد وكلمة المرور' });
      if (!cfg.adminEmails.has(email)) return json(res, 403, { error: 'هذا البريد غير مصرح له بالدخول' });
      const r = await fetchImpl(`${cfg.supabaseUrl}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { apikey: cfg.supabaseKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
        signal: AbortSignal.timeout(10000)
      }).catch(() => null);
      const data = r ? await r.json().catch(() => null) : null;
      if (!r || !r.ok || !data?.access_token) {
        return json(res, 401, { error: 'بيانات الدخول غير صحيحة' });
      }
      const userEmail = String(data.user?.email || '').trim().toLowerCase();
      if (!cfg.adminEmails.has(userEmail)) return json(res, 403, { error: 'غير مصرح' });
      const maxAge = Math.min(86400, Math.max(300, Number(data.expires_in) || 3600));
      res.setHeader('Set-Cookie', buildCookie(data.access_token, maxAge, isSecure));
      return json(res, 200, { ok: true });
    }
    if (pathname === '/auth/recover' && req.method === 'POST') {
      if (!expectedOriginOk(req)) return json(res, 403, { error: 'Invalid origin' });
      let body;
      try { body = await readJsonBody(req, 2048); } catch { return json(res, 400, { error: 'Invalid body' }); }
      const email = String(body.email || '').trim().toLowerCase();
      if (cfg.adminEmails.has(email)) {
        await fetchImpl(`${cfg.supabaseUrl}/auth/v1/recover`, {
          method: 'POST',
          headers: { apikey: cfg.supabaseKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
          signal: AbortSignal.timeout(8000)
        }).catch(() => null);
      }
      return json(res, 200, { ok: true });
    }

    // Require valid Supabase session + allowlisted owner email for everything else.
    const session = await verifySession(req, cfg, fetchImpl);
    if (!session) {
      if (pathname === '/' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(loginHtml(nonce));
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

    if (pathname === '/api' && req.method === 'POST') {
      if (!expectedOriginOk(req)) return json(res, 403, { error: 'Invalid origin' });
      if (!cfg.railwayUrl || !cfg.cloudSecret) return json(res, 503, { error: 'Backend API is not configured.' });
      let body;
      try { body = await readJsonBody(req, 65536); } catch { return json(res, 400, { error: 'Invalid request body' }); }
      try {
        const up = await fetchImpl(`${cfg.railwayUrl}/api`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Cloud-Admin-Secret': cfg.cloudSecret },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(25000)
        });
        const txt = await up.text();
        res.writeHead(up.status, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(txt);
      } catch {
        return json(res, 502, { error: 'تعذر الاتصال بخادم البوت على Railway.' });
      }
    }

    return json(res, 404, { error: 'not_found' });
  };
}

const handler = createHandler();
module.exports = handler;
module.exports.createHandler = createHandler;
