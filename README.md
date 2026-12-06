# Frontend Alu Signal Z (GitHub Pages)

## Langkah
1. Buat repo GitHub (publik), misalnya `alusignalz`.
2. Upload SEMUA file di folder ini ke root repo (atau ke folder docs/).
3. Settings > Pages > Source: Deploy from a branch > main > / (root) > Save.
4. Buka index.html di repo, edit: ganti `https://alusignalz.netlify.app` dengan alamat API Anda (sudah benar kalau pakai netlify.app).
5. Buka https://<username>.github.io/alusignalz/

## Catatan
- Script berikut BELUM ada dan harus diunggah ke folder yang sama:
  live-i18n.js, live-news-fix.js, live-calendar-fix.js, live-map-smc-fix.js, signalz-engine-fix.js
- Jangan pernah menaruh kunci API (OpenAI, Upstash, dll) di file ini. Kunci hanya di Netlify.
