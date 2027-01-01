# VISION_AI_MODEL_COWORK — model auditor AI co-work SignalZ

Env resmi untuk memilih model AI kedua (auditor) pada AI co-work SignalZ,
sejak worker `v380-signalz-cowork-env` / cache `alu-signal-z-v121`.

> v382 (2027-01-01): auditor diganti `glm-5.3-flash` karena auditor lama
> timeout live v381; AI utama tetap `gpt-6.2-sol`. Nilai env lama
> `deepseek-v4.1-flash` yang tersisa di Cloudflare otomatis dipetakan
> worker ke `glm-5.3-flash`.

| Env | Isi | Wajib? |
| --- | --- | --- |
| `VISION_AI_MODEL_COWORK` | Nama model auditor, contoh `glm-5.3-flash` | Tidak — kosong/tidak terpasang otomatis memakai default `glm-5.3-flash`, cadangan `qwen3.8-flash` |

Ini **nama model, bukan kunci API**. Kunci tetap di env lama
(`VISION_API_KEY` dan kawan-kawan) sebagai Secret; jangan pernah menaruh
nilai kunci di variable ini, di file ini, atau di chat.

Urutan model auditor yang dicoba worker:
`VISION_AI_MODEL_COWORK` → `AI_AUDITOR_MODEL` (nama lama v379, masih
dibaca) → `glm-5.3-flash` → `qwen3.8-flash`.
Env dibaca dinamis per request, jadi ganti model cukup ubah variable lalu
deploy, tanpa edit kode.

## Cara pasang

### Otomatis lewat deploy (sudah terpasang di repo)

`wrangler.toml` sudah memuat `VISION_AI_MODEL_COWORK = "glm-5.3-flash"`
di tiga blok: `[vars]` (worker utama), `[env.cadangan.vars]`, dan
`[env.cadangan2.vars]`. Jadi deploy worker utama dan cadangan versi sama
seperti biasa — env ikut terpasang di Cloudflare untuk ketiganya.

### Manual lewat dashboard Cloudflare (bila mau ganti model tanpa edit repo)

Ulangi untuk **worker utama, cadangan, dan cadangan2** (ketiganya harus sama):

1. Buka dashboard Cloudflare → **Workers & Pages**.
2. Klik worker-nya (utama / cadangan / cadangan2).
3. **Settings → Variables and Secrets**.
4. **Add** → tipe **Variable** (plain text, bukan Secret — ini nama model).
5. Nama: `VISION_AI_MODEL_COWORK` — Nilai: `glm-5.3-flash`
   (atau model auditor lain dari daftar gateway, misalnya `qwen3.8-flash`).
6. **Deploy** / simpan, lalu deploy ulang worker-nya bila dashboard meminta.

Catatan: deploy berikutnya dari `wrangler.toml` repo akan menulis ulang
variable ini ke nilai di repo (`glm-5.3-flash`). Bila mau model lain
permanen, ubah juga ketiga blok di `wrangler.toml`.

## Env co-work lain (opsional)

| Env | Fungsi |
| --- | --- |
| `AI_COWORK=off` | Matikan co-work, kembali satu AI |
| `AI_COWORK_UNTIL=<ISO>` | Batas trial (default `2027-01-08T16:59:59Z` = 8 Jan 2027 23:59 WIB) |
| `AI_COWORK_MS=<4000..20000>` | Budget waktu auditor (default 12000 ms) |
| `AI_AUDITOR_MODEL=<model>` | Nama lama v379; kalah prioritas dari `VISION_AI_MODEL_COWORK` |

## Cek sudah jalan

Sesudah merge + deploy utama dan cadangan versi sama + tutup-buka aplikasi
(cache `alu-signal-z-v121`), generate SignalZ satu kali: label co-work di
kartu harus menyebut verdict auditor (SETUJU/HATI_HATI/TIDAK_SETUJU), bukan
"auditor failed". Diagnosa `modelInfo.cowork` juga menampilkan
`auditorModelEnv: VISION_AI_MODEL_COWORK`, `auditorModelConfigured`, dan
daftar `auditorModels` yang akan dicoba.

