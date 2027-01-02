# Redis self-host ALUSignalZ (Valkey + SRH)

Pengganti Upstash `signalz-cadangan` yang suspend karena bandwidth
10 GB/bulan habis. Kit ini **tidak mengubah kode worker**: audit
2027-01-02 membuktikan semua panggilan KV worker memakai gaya yang
didukung SRH (serverless-redis-http) persis — `POST` ke URL dasar,
header `Authorization: Bearer <token>`, body JSON array perintah
(`["GET","key"]`, `["SET",...,"NX","EX",...]`, `EVAL`, `LPUSH`,
`SADD`, `ZADD`, `MGET`, `INCR`, `SCAN` semua perintah Redis standar),
respons `{"result": ...}`. Tidak ada perintah via path
(`/get/key`) dan tidak ada token via query — dua hal yang memang
tidak didukung SRH. Pipeline/multi-exec tidak dipakai worker.

## Cara pasang (VPS)

1. Sewa VPS kecil (1 vCPU / 1 GB cukup), region Singapore
   disarankan agar latency poll bot rendah. Pasang Docker +
   compose plugin.
2. Arahkan DNS A record subdomain (mis. `kv.alusignalz.web.id`)
   ke IP VPS.
3. Salin folder ini ke VPS, lalu:

   ```sh
   cp .env.example .env
   # isi DOMAIN + SRH_TOKEN (openssl rand -hex 32)
   docker compose up -d
   curl -s -X POST https://<DOMAIN>/ \
     -H "Authorization: Bearer <SRH_TOKEN>" \
     -H "Content-Type: application/json" -d '["PING"]'
   # harus membalas {"result":"PONG"}
   ```

4. Di ketiga worker Cloudflare (utama + cadangan + cadangan2)
   pasang env yang sama, lalu deploy ulang versi sama (v413+):

   - `KV_REST_API_URL_BACKUP2` = `https://<DOMAIN>`
   - `KV_REST_API_TOKEN_BACKUP2` = token SRH (sebagai secret)

   Begitu terisi, endpoint suspend dilewati, Redis self-host jadi
   sumber utama KV, KV lama tetap cermin, dan rekonsiliasi/migrasi
   pulang mengisi Redis baru dari cermin otomatis (perilaku v413).
   Token Upstash lama tidak dipakai lagi.

## Operasional (jujur)

- **Single point of failure**: VPS mati = KV utama mati. Mitigasi
  yang sudah ada: cermin KV lama + circuit-breaker v413 membuat
  sistem tetap jalan dari cermin; redundansi pulih saat VPS hidup.
- **Backup**: AOF `appendfsync everysec` + snapshot RDB aktif di
  volume `valkey-data`. Tetap jadwalkan salin volume/snapshot ke
  luar VPS (mis. harian) dan uji restore sekali — backup yang
  belum pernah di-restore belum terbukti.
- **Keamanan**: port Valkey tidak publik (jaringan internal
  compose), hanya SRH di belakang Caddy HTTPS + token Bearer.
  Jaga token seperti secret worker; rotasi = ganti `SRH_TOKEN`
  di `.env` + env ketiga worker lalu deploy ulang.
- **Memori**: `maxmemory 512mb` + `noeviction` — bila penuh,
  tulis gagal berlabel (bukan data hilang diam-diam). Naikkan
  sesuai RAM VPS dan pantau `used_memory`.
- **Maintenance**: patch OS/Docker berkala, pantau disk volume
  dan masa berlaku sertifikat (Caddy memperbarui otomatis).
- **Bandwidth**: tidak ada meter kuota seperti Upstash; batasnya
  traffic VPS. Pola baca blob besar tiap poll tetap boros
  subrequest worker — pengurangan pola itu pekerjaan terpisah.

## Kenapa bukan Cloudflare D1 sekarang

Audit yang sama: tiga worker ter-deploy ke **tiga akun Cloudflare
berbeda** (workflow memakai `CLOUDFLARE_ACCOUNT_ID`, `_2`, `_4`).
Binding D1 hanya menunjuk database di akun worker itu sendiri,
jadi binding yang sama di tiga worker = tiga database berbeda
yang akan divergen (lock/state bot pecah). Jalan D1 yang benar
butuh salah satu: (a) pindahkan ketiga worker ke satu akun lalu
binding D1 bersama, atau (b) satu worker proxy D1 + token API
untuk worker lain (REST API D1 kena rate limit global Cloudflare,
tidak cocok poll). Writes terukur dari kode: cron scan 1x/menit
±6–10 tulis state per scan (±9–14 ribu/hari) dan poll bisa
memicu scan tambahan sampai ±3x/menit saat pending
(±17–43 ribu tulis/hari) — masih di bawah kuota gratis D1
100 ribu rows written/hari, tetapi marginnya tipis dan presence/
activity/episode belum ikut. D1 tetap kandidat jangka panjang
sesudah urusan akun dibereskan; self-host ini memulihkan
redundansi sekarang tanpa mengubah arsitektur deploy.
