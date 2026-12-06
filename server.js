// server.js — entry point API untuk Wasmer (Node). Tidak mengubah api/ atau lib/.
// Memakai handler yang sudah ada: api/candles.js, api/login.js, api/user-info.js, api/generate.js
import http from 'node:http';
import candlesHandler from './api/candles.js';
import loginHandler from './api/login.js';
import userInfoHandler from './api/user-info.js';
import generateHandler from './api/generate.js';

const ROUTES = {
  '/api/candles': candlesHandler,
  '/api/login': loginHandler,
  '/api/user-info': userInfoHandler,
  '/api/generate': generateHandler,
};
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-headers': 'content-type,authorization,x-api-key,x-admin-code',
};

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 15 * 1024 * 1024) req.destroy(); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }

  const handler = ROUTES[url.pathname];
  if (!handler) {
    res.writeHead(404, { ...CORS, 'content-type': 'application/json' });
    return res.end(JSON.stringify({ ok: false, error: 'endpoint tidak dikenal: ' + url.pathname }));
  }

  const body = (req.method === 'POST' || req.method === 'PUT') ? await readBody(req) : undefined;
  const r = {
    method: req.method,
    headers: req.headers,
    query: Object.fromEntries(url.searchParams),
    body,
  };

  // Adapter gaya Express/Vercel: res.status(...).json(...)
  let status = 200;
  const headers = { ...CORS };
  let sent = false;
  const out = {
    status(c) { status = c; return out; },
    setHeader(k, v) { headers[k.toLowerCase()] = String(v); return out; },
    json(o) {
      if (!sent) { sent = true; headers['content-type'] = 'application/json; charset=utf-8'; res.writeHead(status, headers); res.end(JSON.stringify(o)); }
      return out;
    },
    send(b) {
      if (!sent) { sent = true; res.writeHead(status, headers); res.end(typeof b === 'string' ? b : JSON.stringify(b)); }
      return out;
    },
    end(b) {
      if (!sent) { sent = true; res.writeHead(status, headers); res.end(b); }
      return out;
    },
  };

  try {
    await handler(r, out);
  } catch (e) {
    if (!sent) {
      sent = true;
      res.writeHead(500, { ...CORS, 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: String((e && e.message) || e).slice(0, 200) }));
    }
  }
});

const PORT = Number(process.env.PORT) || 8080;
server.listen(PORT, () => console.log('API listening on ' + PORT));
