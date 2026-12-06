# alusignal-api (Cloudflare) — 4 langkah

1. Salin `api/candles.js` dari repo Anda ke folder `api/` ini (satu-satunya file yang perlu disalin).
2. Isi `secrets.template.json`, lalu simpan sebagai `secrets.json`.
3. Jalankan:
   npx wrangler login
   npx wrangler secret bulk secrets.json
   npx wrangler deploy
4. Hapus `secrets.json` setelah deploy (jangan diunggah ke GitHub).

Setelah deploy, salin URL Worker yang muncul ke `API_BASE` di `api-bridge.js` (frontend).
