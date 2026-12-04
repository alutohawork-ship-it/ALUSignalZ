# alu-signal-api (Cloudflare Workers)

Menjalankan handler `api/candles.js` (v20) di Cloudflare Workers lewat adapter `src/index.js`.

## Langkah deploy
1. Install: `npm i -g wrangler` lalu `wrangler login`
2. Isi rahasia (satu per satu, nilai diminta di terminal):
   `npx wrangler secret put KV_REST_API_URL`
   `npx wrangler secret put KV_REST_API_TOKEN`
   `npx wrangler secret put TICKERLAYER_API_KEY` (dan _1.._19 bila ada)
3. Uji lokal: `npx wrangler dev`
4. Deploy: `npx wrangler deploy`

## Uji cepat
- `curl -X POST https://<nama>.workers.dev/api/candles -H "content-type: application/json" -d '{"mode":"symbols"}'`
  → harus `count` 389 atau lebih.
- `curl -X POST .../api/candles -d '{"mode":"candles","symbol":"EURUSD","interval":"1h","limit":5}'`
  → `source` harus biquote-fallback, tickerlayer-fallback, atau binance-fallback.

## Belum termasuk
- Frontend (Cloudflare Pages), middleware HTML.
- `generate`, `bot`, `push`, `cron`: perlu adapter yang sama, dan `generate` mungkin perlu paket berbayar karena batas CPU.
