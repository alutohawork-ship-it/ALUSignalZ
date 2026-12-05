import express from 'express';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import candlesHandler from './api/candles.js';
import loginHandler from './api/login.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '1mb' }));
app.use(express.static(join(__dirname, 'public')));

app.use((req, res, next) => {
  res.header('access-control-allow-origin', '*');
  res.header('access-control-allow-methods', 'GET,POST,OPTIONS');
  res.header('access-control-allow-headers', 'content-type,authorization,x-api-key');
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});

function runHandler(handler, req, res) {
  const vReq = { method: req.method, headers: req.headers, query: req.query, body: req.body };
  let status = 200;
  const headers = {};
  let body = '';
  const vRes = {
    status(code) { status = code; return vRes; },
    setHeader(k, v) { headers[k.toLowerCase()] = String(v); return vRes; },
    json(obj) { body = JSON.stringify(obj); headers['content-type'] = 'application/json; charset=utf-8'; return vRes; },
    send(b) { body = typeof b === 'string' ? b : JSON.stringify(b); return vRes; },
    end(b) { if (b !== undefined) body = b; return vRes; },
  };
  Promise.resolve(handler(vReq, vRes))
    .catch(e => { status = 500; body = JSON.stringify({ ok: false, error: String(e?.message || e).slice(0, 200) }); headers['content-type'] = 'application/json; charset=utf-8'; })
    .finally(() => { for (const [k, v] of Object.entries(headers)) res.setHeader(k, v); res.status(status).send(body); });
}

app.post('/api/candles', (req, res) => runHandler(candlesHandler, req, res));
app.post('/api/login', (req, res) => runHandler(loginHandler, req, res));
app.get('*', (req, res) => res.sendFile(join(__dirname, 'public', 'index.html')));

app.listen(PORT, () => console.log(`Alu Signal Z running on port ${PORT}`));