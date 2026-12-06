# Alu Signal Z - paket repo (Netlify)

Paket ini berisi bagian yang sudah dibuat. Bagian dari repo Anda (api/candles.js, api/login.js, lib/) tidak ikut, karena versi terbarunya ada di repo Anda.

## Isi paket
- netlify.toml                 redirect /api/* -> function
- netlify/functions/api.js     router semua /api/*
- api/user-info.js             endpoint status klien (Postgres)
- public/index.html            hasil middleware (patch & script sudah disisipkan)
- public/*.js                  script frontend

## Yang harus Anda tambahkan ke repo
- api/candles.js, api/login.js  dari repo (versi terbaru)
- lib/access.js, lib/db.js, lib/calendar.js, lib/news.js, lib/chart_symbols.js  dari repo

## Script yang BELUM ada (perlu diunggah ke public/)
Ini dirujuk oleh public/index.html, jadi halaman akan memanggilnya dan dapat 404 sampai ditambahkan:
- live-i18n.js
- live-news-fix.js
- live-calendar-fix.js
- live-map-smc-fix.js
- signalz-engine-fix.js

Tambahkan ke public/ dengan nama persis seperti di atas.

## Hapus dari repo (tidak dipakai di Netlify)
- src/, wrangler.toml, functions/, pages/  (Cloudflare)
- vercel.json, middleware.js  (Vercel)
