// Netlify Function: satu entry point untuk semua /api/*.
// Handler asli tetap di api/ dan lib/ (repo Anda), hanya dibungkus di sini.
import candlesHandler from '../../api/candles.js';
import generateHandler from '../../api/generate.js';
import loginHandler from '../../api/login.js';
import userInfoHandler from '../../api/user-info.js';

const ROUTES = {
  generate: generateHandler,
  candles: candlesHandler,
  login: loginHandler,
  'user-info': userInfoHandler,
};

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-headers': 'content-type,authorization,x-api-key',
};

function makeRes(out) {
  const res = {
    status(code) { out.status = code; return res; },
    setHeader(k, v) { out.headers[k.toLowerCase()] = String(v); return res; },
    json(obj) { out.payload = JSON.stringify(obj); out.headers['content-type'] = 'application/json; charset=utf-8'; return res; },
    send(b) { out.payload = typeof b === 'string' ? b : JSON.stringify(b); return res; },
    end(b) { if (b !== undefined) out.payload = b; return res; },
  };
  return res;
}

export default async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

  const url = new URL(request.url);
  // Ambil nama endpoint dari segmen terakhir path (aman untuk /api/login maupun /.netlify/functions/api/login)
  const name = url.pathname.split('/').filter(Boolean).pop();
  const handler = ROUTES[name];
  if (!handler) {
    return new Response(JSON.stringify({ ok: false, error: 'endpoint tidak dikenal: ' + name }), {
      status: 404, headers: { ...CORS, 'content-type': 'application/json' },
    });
  }

  let body;
  if (request.method === 'POST' || request.method === 'PUT') {
    const text = await request.text();
    try { body = text ? JSON.parse(text) : {}; } catch { body = {}; }
  }
  const req = {
    method: request.method,
    headers: Object.fromEntries(request.headers),
    query: Object.fromEntries(url.searchParams),
    body,
  };
  const out = { status: 200, headers: { ...CORS }, payload: '' };
  try {
    await handler(req, makeRes(out));
  } catch (e) {
    out.status = 500;
    out.payload = JSON.stringify({ ok: false, error: String((e && e.message) || e).slice(0, 200) });
    out.headers['content-type'] = 'application/json; charset=utf-8';
  }
  return new Response(out.payload, { status: out.status, headers: out.headers });
};
