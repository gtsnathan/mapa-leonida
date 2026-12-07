// Mapa de Leonida — Worker com acesso pago (Pix Mercado Pago), login por código no e-mail e 1 aparelho por vez.
import APP_HTML from './app.html';
import LANDING_HTML from './landing.html';

const DAY = 86400000;
const enc = new TextEncoder();

export default {
  async fetch(req, env) {
    try {
      return await route(req, env);
    } catch (e) {
      console.error(e && e.stack || e);
      return json({ error: 'Erro interno. Tente de novo em instantes.' }, 500);
    }
  }
};

async function route(req, env) {
  const url = new URL(req.url);
  const p = url.pathname;
  const m = req.method;

  if (p === '/' && m === 'GET') {
    const s = await getSession(req, env);
    return html(s ? APP_HTML : LANDING_HTML.replaceAll('{{PRICE}}', priceLabel(env)));
  }
  if (p === '/api/checkout' && m === 'POST') return checkout(req, env, url);
  if (p === '/api/checkout/status' && m === 'GET') return checkoutStatus(req, env, url);
  if (p === '/api/mp/webhook' && m === 'POST') return webhook(req, env, url);
  if (p === '/api/login/start' && m === 'POST') return loginStart(req, env);
  if (p === '/api/login/verify' && m === 'POST') return loginVerify(req, env);
  if (p === '/api/me' && m === 'GET') {
    const s = await getSession(req, env);
    return s ? json({ email: s.email }) : json({ error: 'Sem acesso' }, 401);
  }
  if (p === '/api/logout' && m === 'POST') return logout(req, env);
  if (p.startsWith('/api/admin/') && m === 'POST') return admin(req, env, p);
  if (m === 'GET' && !p.startsWith('/api/')) return Response.redirect(url.origin + '/', 302);
  return json({ error: 'Não encontrado' }, 404);
}

// ---------- util ----------
const now = () => Date.now();
function json(o, status = 200, headers = {}) {
  return new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
}
function html(body) {
  return new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'same-origin', 'x-content-type-options': 'nosniff' } });
}
function priceLabel(env) { return Number(env.PRICE || '9.99').toFixed(2).replace('.', ','); }
function normEmail(e) {
  e = String(e || '').trim().toLowerCase();
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) ? e : null;
}
async function sha256(s) {
  const b = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
function randToken(n = 32) {
  const a = crypto.getRandomValues(new Uint8Array(n));
  return btoa(String.fromCharCode(...a)).replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' }[c]));
}
function cookies(req) {
  const o = {};
  (req.headers.get('cookie') || '').split(';').forEach(kv => { const i = kv.indexOf('='); if (i > 0) o[kv.slice(0, i).trim()] = kv.slice(i + 1).trim(); });
  return o;
}
const cookie = (k, v, maxAge) => `${k}=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
async function body(req) { try { return await req.json(); } catch { return {}; } }
function safeEq(a, b) {
  a = String(a || ''); b = String(b || '');
  if (!a || a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// ---------- sessão (1 aparelho por vez) ----------
async function getSession(req, env) {
  const t = cookies(req).ml_s;
  if (!t) return null;
  const h = await sha256(t);
  const s = await env.DB.prepare('SELECT s.email, s.last_seen FROM sessions s JOIN users u ON u.email = s.email WHERE s.token_hash = ? AND u.paid = 1').bind(h).first();
  if (!s) return null;
  if (now() - s.last_seen > 3600000) await env.DB.prepare('UPDATE sessions SET last_seen = ? WHERE token_hash = ?').bind(now(), h).run();
  return s;
}
// Cria a sessão deste aparelho e derruba as outras (só 1 aparelho com acesso).
async function newSession(env, email) {
  const t = randToken();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE email = ?').bind(email),
    env.DB.prepare('INSERT INTO sessions (token_hash, email, created_at, last_seen) VALUES (?, ?, ?, ?)').bind(await sha256(t), email, now(), now())
  ]);
  return cookie('ml_s', t, 31536000);
}
async function logout(req, env) {
  const t = cookies(req).ml_s;
  if (t) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(t)).run();
  return json({ ok: true }, 200, { 'set-cookie': cookie('ml_s', '', 0) });
}

// ---------- Mercado Pago ----------
async function mp(env, path, init = {}) {
  const r = await fetch('https://api.mercadopago.com' + path, {
    ...init,
    headers: { authorization: 'Bearer ' + env.MP_ACCESS_TOKEN, 'content-type': 'application/json', ...(init.headers || {}) }
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Mercado Pago ' + r.status + ': ' + JSON.stringify(data).slice(0, 300));
  return data;
}
function isPaid(pay, env) {
  return pay && pay.status === 'approved' && (pay.currency_id || 'BRL') === 'BRL' && Number(pay.transaction_amount) >= Number(env.PRICE || '9.99') - 0.001;
}
// Grava o resultado de um pagamento consultado no Mercado Pago (fonte da verdade).
async function applyPayment(env, pay) {
  const id = String(pay.id);
  const row = await env.DB.prepare('SELECT email, status FROM payments WHERE id = ?').bind(id).first();
  if (!row) return null;
  const paid = isPaid(pay, env);
  const status = paid ? 'approved' : String(pay.status || 'pending');
  const stmts = [env.DB.prepare('UPDATE payments SET status = ?, updated_at = ? WHERE id = ?').bind(status, now(), id)];
  if (paid) stmts.push(env.DB.prepare('INSERT INTO users (email, paid, payment_id, created_at) VALUES (?, 1, ?, ?) ON CONFLICT(email) DO UPDATE SET paid = 1, payment_id = excluded.payment_id').bind(row.email, id, now()));
  await env.DB.batch(stmts);
  return { email: row.email, status };
}

async function checkout(req, env, url) {
  if (!env.MP_ACCESS_TOKEN) return json({ error: 'Pagamento ainda não configurado.' }, 503);
  const email = normEmail((await body(req)).email);
  if (!email) return json({ error: 'Digite um e-mail válido.' }, 400);
  const u = await env.DB.prepare('SELECT paid FROM users WHERE email = ?').bind(email).first();
  if (u && u.paid) return json({ already: true, error: 'Esse e-mail já tem acesso. Entre com o código.' }, 409);

  // Limite simples contra abuso: 5 Pix por e-mail por hora
  const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM payments WHERE email = ? AND created_at > ?').bind(email, now() - 3600000).first();
  if (recent && recent.n >= 5) return json({ error: 'Muitas tentativas. Espere um pouco e tente de novo.' }, 429);

  const claim = randToken();
  const exp = new Date(now() + 30 * 60000).toISOString().replace('Z', '+00:00');
  const pay = await mp(env, '/v1/payments', {
    method: 'POST',
    headers: { 'x-idempotency-key': crypto.randomUUID() },
    body: JSON.stringify({
      transaction_amount: Number(env.PRICE || '9.99'),
      description: 'Mapa de Leonida - acesso',
      payment_method_id: 'pix',
      payer: { email },
      date_of_expiration: exp,
      notification_url: url.origin + '/api/mp/webhook'
    })
  });
  const td = (pay.point_of_interaction || {}).transaction_data || {};
  await env.DB.prepare('INSERT INTO payments (id, email, status, amount, claim_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(String(pay.id), email, String(pay.status || 'pending'), Number(pay.transaction_amount), await sha256(claim), now(), now()).run();
  return json({ id: String(pay.id), qr: td.qr_code || '', qrImage: td.qr_code_base64 || '', ticket: td.ticket_url || '' }, 200, { 'set-cookie': cookie('ml_c', claim, 3600) });
}

// O aparelho que gerou o Pix fica perguntando; quando cai, ganha o acesso na hora.
async function checkoutStatus(req, env, url) {
  const id = String(url.searchParams.get('id') || '');
  const claim = cookies(req).ml_c;
  if (!/^\d{1,20}$/.test(id) || !claim) return json({ error: 'Pagamento não encontrado.' }, 404);
  const row = await env.DB.prepare('SELECT email, status, claim_hash FROM payments WHERE id = ?').bind(id).first();
  if (!row || !safeEq(row.claim_hash, await sha256(claim))) return json({ error: 'Pagamento não encontrado.' }, 404);
  let status = row.status;
  if (status !== 'approved') {
    try { const r = await applyPayment(env, await mp(env, '/v1/payments/' + id)); if (r) status = r.status; } catch (e) { console.error(e); }
  }
  if (status === 'approved') {
    const set = await newSession(env, row.email);
    const h = new Headers({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    h.append('set-cookie', set); h.append('set-cookie', cookie('ml_c', '', 0));
    return new Response(JSON.stringify({ status }), { headers: h });
  }
  return json({ status });
}

async function webhook(req, env, url) {
  const b = await body(req);
  const id = String(url.searchParams.get('data.id') || (b.data && b.data.id) || url.searchParams.get('id') || '');
  const type = url.searchParams.get('type') || url.searchParams.get('topic') || b.type || b.topic;
  if (type && type !== 'payment') return json({ ok: true });
  if (!/^\d{1,20}$/.test(id)) return json({ ok: true });
  if (env.MP_WEBHOOK_SECRET && !(await validSignature(req, env, id))) return json({ error: 'assinatura inválida' }, 401);
  await applyPayment(env, await mp(env, '/v1/payments/' + id));
  return json({ ok: true });
}
// Assinatura x-signature do Mercado Pago: HMAC-SHA256 de "id:{id};request-id:{x-request-id};ts:{ts};"
async function validSignature(req, env, id) {
  const sig = req.headers.get('x-signature') || '';
  const reqId = req.headers.get('x-request-id') || '';
  const parts = Object.fromEntries(sig.split(',').map(s => s.trim().split('=')).filter(a => a.length === 2));
  if (!parts.ts || !parts.v1) return false;
  let manifest = `id:${id.toLowerCase()};`;
  if (reqId) manifest += `request-id:${reqId};`;
  manifest += `ts:${parts.ts};`;
  const key = await crypto.subtle.importKey('raw', enc.encode(env.MP_WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(manifest));
  const hex = [...new Uint8Array(mac)].map(x => x.toString(16).padStart(2, '0')).join('');
  return safeEq(hex, parts.v1);
}

// ---------- login por código no e-mail ----------
async function loginStart(req, env) {
  const email = normEmail((await body(req)).email);
  if (!email) return json({ error: 'Digite um e-mail válido.' }, 400);
  const u = await env.DB.prepare('SELECT paid FROM users WHERE email = ?').bind(email).first();
  if (!u || !u.paid) return json({ error: 'Não achamos uma compra com esse e-mail. Confira o e-mail ou compre o acesso.' }, 404);

  const c = await env.DB.prepare('SELECT sent_count, window_start FROM codes WHERE email = ?').bind(email).first();
  let sent = c ? c.sent_count : 0, win = c ? c.window_start : now();
  if (now() - win > 3600000) { sent = 0; win = now(); }
  if (sent >= 5) return json({ error: 'Muitos códigos pedidos. Espere uma hora e tente de novo.' }, 429);

  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
  await env.DB.prepare('INSERT INTO codes (email, code_hash, expires_at, attempts, sent_count, window_start) VALUES (?, ?, ?, 0, ?, ?) ON CONFLICT(email) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, sent_count = excluded.sent_count, window_start = excluded.window_start')
    .bind(email, await sha256(email + ':' + code), now() + 10 * 60000, sent + 1, win).run();

  if (env.BREVO_API_KEY && env.MAIL_FROM) {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: env.MAIL_FROM, name: 'Mapa de Leonida' },
        to: [{ email }],
        subject: `Seu código de acesso: ${code}`,
        htmlContent: `<div style="font-family:Arial,sans-serif;font-size:16px;color:#0b2a35"><p>Seu código para entrar no <b>Mapa de Leonida</b>:</p><p style="font-size:32px;letter-spacing:6px;font-weight:bold">${code}</p><p>Vale por 10 minutos. Se não foi você, ignore este e-mail.</p></div>`
      })
    });
    if (!r.ok) { console.error('Brevo', r.status, await r.text()); return json({ error: 'Não deu para enviar o e-mail agora. Tente de novo.' }, 502); }
    return json({ ok: true });
  }
  if (env.DEV_SHOW_CODE === '1') return json({ ok: true, devCode: code }); // só para testes locais
  return json({ error: 'Envio de e-mail ainda não configurado.' }, 503);
}

async function loginVerify(req, env) {
  const b = await body(req);
  const email = normEmail(b.email);
  const code = String(b.code || '').replace(/\D/g, '');
  if (!email || code.length !== 6) return json({ error: 'Digite o código de 6 números.' }, 400);
  const c = await env.DB.prepare('SELECT code_hash, expires_at, attempts FROM codes WHERE email = ?').bind(email).first();
  if (!c || !c.code_hash || c.expires_at < now()) return json({ error: 'Código vencido. Peça outro.' }, 400);
  if (c.attempts >= 5) return json({ error: 'Muitas tentativas erradas. Peça outro código.' }, 429);
  if (!safeEq(c.code_hash, await sha256(email + ':' + code))) {
    await env.DB.prepare('UPDATE codes SET attempts = attempts + 1 WHERE email = ?').bind(email).run();
    return json({ error: 'Código errado.' }, 400);
  }
  await env.DB.prepare('UPDATE codes SET code_hash = NULL WHERE email = ?').bind(email).run();

  // Já existe outro aparelho com acesso? Então isto é uma troca de aparelho, que tem limite.
  const active = await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions WHERE email = ?').bind(email).first();
  if (active && active.n > 0) {
    const max = Number(env.MAX_DEVICE_CHANGES || '2');
    const used = await env.DB.prepare('SELECT COUNT(*) AS n FROM device_changes WHERE email = ? AND at > ?').bind(email, now() - 30 * DAY).first();
    if (used && used.n >= max) return json({ error: `Seu acesso já trocou de aparelho ${max} vezes nos últimos 30 dias. Fale com o suporte para liberar.` }, 403);
    await env.DB.prepare('INSERT INTO device_changes (email, at) VALUES (?, ?)').bind(email, now()).run();
  }
  return json({ ok: true }, 200, { 'set-cookie': await newSession(env, email) });
}

// ---------- admin (liberar acesso na mão, zerar trocas) ----------
async function admin(req, env, p) {
  const auth = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!env.ADMIN_TOKEN || !safeEq(auth, env.ADMIN_TOKEN)) return json({ error: 'Não autorizado' }, 401);
  const email = normEmail((await body(req)).email);
  if (!email) return json({ error: 'E-mail inválido' }, 400);
  if (p === '/api/admin/grant') {
    await env.DB.prepare('INSERT INTO users (email, paid, payment_id, created_at) VALUES (?, 1, ?, ?) ON CONFLICT(email) DO UPDATE SET paid = 1').bind(email, 'manual', now()).run();
    return json({ ok: true, email, paid: true });
  }
  if (p === '/api/admin/revoke') {
    await env.DB.batch([env.DB.prepare('UPDATE users SET paid = 0 WHERE email = ?').bind(email), env.DB.prepare('DELETE FROM sessions WHERE email = ?').bind(email)]);
    return json({ ok: true, email, paid: false });
  }
  if (p === '/api/admin/reset-devices') {
    await env.DB.prepare('DELETE FROM device_changes WHERE email = ?').bind(email).run();
    return json({ ok: true, email });
  }
  return json({ error: 'Não encontrado' }, 404);
}
