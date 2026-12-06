# Worker alusignalz — paket lengkap

1. Salin `api/candles.js` dari repo Anda ke folder `api/` ini (wajib, satu-satunya file yang tidak disertakan).
2. Ganti seluruh isi folder `worker` di repo GitHub dengan isi paket ini.
3. Pastikan secret di Worker sudah terisi: DATABASE_URL, ADMIN_CODE, KV_REST_API_URL, KV_REST_API_TOKEN, dan kunci AI.
4. Deploy. Setelah itu tes:
   - POST /api/clients (header x-admin-code) -> daftar klien
   - POST /api/settings (header x-admin-code) -> simpan harga
