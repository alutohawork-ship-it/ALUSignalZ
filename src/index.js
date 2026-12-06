// Adapter Cloudflare Worker: handler gaya Vercel (req, res) -> Response.
import candlesHandler from '../api/candles.js';
import loginHandler from '../api/login.js';
import userInfoHandler from '../api/user-info.js';
import generateHandler from '../api/generate.js';
import clientsHandler from '../api/clients.js';
import settingsHandler from '../api/settings.js';

const ROUTES = {
  '/api/candles': candlesHandler,
  '/api/login': loginHandler,
  '/api/user-info': userInfoHandler,
  '/api/generate': generateHandler,
  '/api/clients': clientsHandler,
  '/api/settings': settingsHandler,
};
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS',
  'access-control-allow-headers': 'content-type,authorization,x-api-key,x-admin-code',
};

async function toReq(request, url) {
  let body;
  if (request.method === 'POST' || request.method === 'PUT') {
    const text = await request.text();
    try { body = text ? JSON.parse(text) : {}; } catch { body = {}; }
  }
  return { method: request.method, headers: Object.fromEntries(request.headers), query: Object.fromEntries(url.searchParams), body };
}
function makeRes(out) {
  const res = {
    status(c) { out.status = c; return res; },
    setHeader(k, v) { out.headers[k.toLowerCase()] = String(v); return res; },
    json(o) { out.payload = JSON.stringify(o); out.headers['content-type'] = 'application/json; charset=utf-8'; return res; },
    send(b) { out.payload = typeof b === 'string' ? b : JSON.stringify(b); return res; },
    end(b) { if (b !== undefined) out.payload = b; return res; },
  };
  return res;
}
export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const handler = ROUTES[url.pathname];
    if (!handler) return new Response(JSON.stringify({ ok: false, error: 'endpoint tidak dikenal: ' + url.pathname }), { status: 404, headers: { ...CORS, 'content-type': 'application/json' } });
    const out = { status: 200, headers: { ...CORS }, payload: '' };
    try { await handler(await toReq(request, url), makeRes(out)); }
    catch (e) { out.status = 500; out.payload = JSON.stringify({ ok: false, error: String((e && e.message) || e).slice(0, 200) }); out.headers['content-type'] = 'application/json; charset=utf-8'; }
    return new Response(out.payload, { status: out.status, headers: out.headers });
  },
};
