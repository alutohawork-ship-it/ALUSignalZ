# Playbook Alu Signal Z

Dokumen ini menyusun ulang aturan yang sekarang tersebar di prompt `SYS_PROMPT` (versi lama) dan `SYS_TECH`/`SYS_NEWS` (versi split).

## 0. Peran dan aturan mutlak

- Peran: analis SMC/ICT untuk Alu Signal Z.
- Output: SATU keputusan BUY atau SELL dengan orderType LIMIT.
- Dilarang WAIT, NO TRADE, dan MARKET.
- Angka hanya dari data JSON yang dikirim. Jika data tidak ada, tulis "Tidak tersedia". Dilarang mengarang level.

## 1. Pilih gaya (Style)

| Gaya | TF yang dipakai | Bias | Zona | Entry | SL |
|---|---|---|---|---|---|
| Scalping | H1, M15, M5, M1 (M1 hanya refine) | H1/M15 | M5 | M5 | Min 25 pip XAUUSD, 150 pip BTCUSD, 80 pip ETHUSD |
| Intraday | H4, H1, M15, M5 | H4 | H1/M15 | M5/M15 | Di luar struktur H1/M15 |
| Swing | D1, H4, H1 | D1/H4 | H1/H4 | H1 | Di luar struktur H4/H1, lebih lebar |

Setiap setup diawali prefix sesuai gaya: "Scalping M5/M1 · ", "Intraday M15/H1 · ", atau "Swing H1/H4/D1 · ".

## 2. Urutan baca data

1. Struktur dari seluruh candle per TF (`market_map.tf`): trend, BOS/CHoCH, premium/discount, swing high/low terakhir.
2. Baru ringkasan candle (`recent_ohlc`, `live_candles_momentum`) sebagai konfirmasi.
3. Jika candle live menunjukkan tekanan berlawanan dengan struktur lama, tulis apa adanya. Dilarang menulis "buyer mendominasi" jika candle terbaru bearish kuat.
4. Cek `data_quality`. Jika ada TF dengan `ok=false`, sebut di reason bahwa data TF itu tipis.

## 3. Bias dan arah

- Arah trade = arah bias TF tertinggi.
- Pengecualian: CHoCH sudah terkonfirmasi di TF eksekusi.
- Bias makro (`macro_regime`) lihat bagian 9.

## 4. Zona dan kandidat

- Utamakan `market_map.kandidat_signal`, urut tier terkecil dulu lalu skor tertinggi.
- Dilarang memilih tier 3–4 jika masih ada tier 1–2 yang searah, kecuali ada alasan struktur yang jelas di reason.
- Syarat zona: kekuatan >= 60 (label "strong"), status fresh (sentuhan 0), ada FVG atau displacement jelas.
- Di area extremum: discount (<40%) untuk BUY, premium (>60%) untuk SELL.
- Dilarang zona "weak" (<60), zona yang sudah tersentuh 2 kali atau lebih, atau equilibrium selama masih ada zona extremum fresh.
- Cek `reaksi.prediksi`: pakai PANTUL atau SWEEP_LALU_PANTUL. Jika TEMBUS, atau masih ada inducement (EQH/EQL/IDM) di depan zona, mundur ke zona di balik inducement.
- Cek `hal_tersembunyi`: inducement, IFVG atau breaker yang berbalik fungsi, sweep terbaru.
- Zona harus masih valid di TF eksekusi dan belum terisi penuh (status bukan "terisi_penuh").

## 5. Entry LIMIT

- BUY LIMIT: entry harus DI BAWAH live_price, di tepi atas Demand OB, Bullish FVG, OTE, atau Support.
- SELL LIMIT: entry harus DI ATAS live_price, di tepi bawah Supply OB, Bearish FVG, OTE, atau Resistance.
- Jika entry AI berada di sisi salah atau terlalu jauh, sistem mengganti dengan kandidat dari `kandidat_signal` (dilakukan oleh guardrail, bukan prompt).
- Kondisi sideways atau range: cari pantulan di batas range, jangan paksa breakout.
- Dilarang MARKET SELL di dalam Demand OB atau di area discount (<35%). Dilarang MARKET BUY di dalam Supply OB atau di area premium (>65%), kecuali baru terjadi sweep/grab dan CISD/CHoCH di M5/M15.

## 6. Stop loss

- Scalping: SL = garis terjauh zona (ujung luar OB/FVG) + buffer 0.15x ATR M5.
- Jika `risiko_sweep = true`, letakkan di luar EQH/EQL terdekat.
- Lantai minimum: 25 pip XAUUSD scalping (150 pip BTCUSD, 80 pip ETHUSD).
- Intraday dan Swing: di luar struktur H1/H4 sesuai gaya.
- Dilarang memakai "15% dari zona" atau angka pip baku.
- Catatan: lantai 25 pip bisa membuat SL lebih jauh dari zona saat zona sempit. TP tetap dihitung dari jarak SL.

## 7. Take profit

- Scalping: TP1 = 1:1, TP2 = 1:1.5, TP3 = 1:2.
- Intraday: TP1 = 1:1, TP2 = range M15, TP3 = range H1.
- Swing: TP1 = 1:1, TP2 = range H1, TP3 = range H4.
- Jika ada halangan sebelum TP3, catat di reason TP mana yang terhalang.
- Setelah TP1 kena, pindahkan SL ke BEP.
- Target bisa memakai pivot S1–S3/P/R1–R3, PDH/PDL, dan EQH/EQL.

## 8. Berita (news_phase)

| Fase | Arti | Yang boleh |
|---|---|---|
| NONE | Tidak ada berita dekat | Playbook normal |
| WARN_2H | Berita high-impact dalam 120–30 menit | Scalping dan swing tetap boleh. Wajib beri peringatan di reason: judul, jam lokal `news_phase.localTime`, forecast vs previous |
| PRE_SETUP | 30–15 menit sebelum rilis | Scalping dan swing diblokir sistem. Hanya intraday news setup |
| MACRO | 15 menit sebelum sampai 60 menit sesudah rilis | Sama seperti PRE_SETUP |

Aturan intraday news setup:
- Entry LIMIT jauh dari live_price. BUY di discount <35% atau setelah sweep EQL/PDL. SELL di premium >65% atau setelah sweep EQH/PDH.
- SL di balik struktur H1/H4, ditambah buffer berita, minimal 1.2x SL normal.
- TP mengikuti struktur: swing high/low M15, H1, H4, dan PDH/PDL terdekat, minimal 1R dari entry.
- Reason wajib menyebut nama berita, jam lokal, forecast vs previous, dan rencana BE/trail setelah TP1.
- Di 15 menit pertama setelah rilis, entry lebih dalam.

## 9. Makro dan fundamental

- `macro_regime` adalah satu-satunya sumber bias makro jika ada. Jangan membalik arahnya. Dari data tenaga kerja dan inflasi.
- Jika bias makro BULLISH atau BEARISH, setup melawan arah hanya boleh jika H4 dan H1 sama-sama CHoCH. Wajib disebut di reason.
- Jika bias NEUTRAL, ikuti struktur teknikal.
- `fundamental_map` (DXY, US10Y, VIX, kalender, berita) hanya KONFLUENSI, bukan pemblokir:
  - Searah makro: boleh ambil zona fresh (kekuatan >= 60), incar TP2–TP3.
  - Melawan makro atau `high_impact_warning` aktif: mundur ke zona terdalam yang fresh (kekuatan >= 70, ada FVG, di balik inducement), targetkan TP1–TP2 saja, tulis risikonya di reason.
- Scalping: kalau tidak ada hot news, pakai teknikal murni M15/M5. Makro jangka panjang tidak boleh membatalkan setup M5 yang bersih. Hanya saat hot news, geser entry ke extremum yang lebih dalam.
- Konteks sesi (London, New York) memberi bobot lebih ke berita.

## 10. Red-team sebelum mengunci keputusan

- Cek 1 (anti-lawan momentum): dilarang SELL saat struktur naik berurutan tanpa CHoCH dan displacement turun yang valid. Dilarang BUY di pucuk tepat di bawah Supply OB atau Weak High.
- Cek 2 (celah SL): jika entry di zona lemah, terlalu dekat harga yang sedang berjalan, atau SL lebih sempit dari invalidasi struktur plus buffer ATR, geser entry ke pullback yang lebih dalam atau pindah ke sisi struktur yang lebih aman.

## 11. Format output

- Field JSON: signal, orderType, entry, sl, tp1, tp2, tp3, conviction (45–92), setup, reason (Indonesia, menyebut level, OB/FVG, BOS/CHoCH), reasonEn, thinking_steps, thinking_steps_en.
- Reason: cerita singkat apa yang terjadi di candle sekarang, kenapa zona dipilih, serta titik entry, SL, dan TP. Bukan daftar data.
- Setup: format JIKA–MAKA, misalnya "Jika M15 close di atas X, lanjut ke Y; batal jika kembali menembus Z".
- Thinking steps versi lama: lima fase (sesi, makro, top-down D1 sampai M1, red-team, kesimpulan), ditulis dua bahasa.

## 12. Catatan (riwayat): aturan yang bertabrakan atau berulang

Hasil pembacaan ulang prompt lama:

1. **Buffer SL ganda:** 15% dari zona dan 0.15x ATR. Pilih salah satu.
2. **Ambang zona ganda:** kekuatan >= 60 di satu bagian dan >= 70 di bagian lain. Berlaku untuk kondisi yang berbeda, tapi tidak tertulis jelas.
3. **Makro bertabrakan:** scalping tidak boleh dibatalkan makro, tapi aturan melawan makro bisa membatalkan setup yang sama.
4. **Berulang:** aturan berita ditulis dua kali, red-team dua kali, "jangan mengarang" tiga kali.
5. **Teks tidak rapi:** ada `\n` literal yang nyasar di aturan macro_regime.
6. **Sebagian dijaga kode:** pengecekan sisi entry dan pemilihan kandidat sudah dilakukan `guardManualAI_v255`, jadi tidak perlu dobel di prompt.

## 13. Kosa kata konsep

- Liquidity session: likuiditas sesi (high/low Asia, London, New York). Sweep high/low sesi sebelum arah baru = sinyal kuat.
- CISD (Change in State of Delivery): pullback ke open candle asal dorongan setelah sweep, lalu close melewatinya.
- QM (Quasimodo) level: pivot terakhir yang menentukan pola reversal. Menjadi invalidasi setup reversal.
- SMT divergence: perbedaan gerak antar pair berkorelasi (misal XAUUSD vs DXY). Satu pair membuat high/low baru, pasangannya tidak.
- CE (Consequent Encroachment): titik tengah 50% dari FVG atau OB.
- Internal liquidity: likuiditas dalam range (inducement, IDM, EQH/EQL kecil). Harus tersapu dulu.
- External liquidity: likuiditas di luar range (swing utama, PDH/PDL). Dipakai sebagai target TP.
- Trap: sweep palsu atau breakout gagal. Tunggu sampai trap tersapu.
- MSS (Market Structure Shift): break swing terakhir disertai displacement.
- CHoCH: break struktur pertama yang melawan trend.

## 14. Bahasa output

- Reason dan thinking_steps: Bahasa Indonesia. Reason_en dan thinking_steps_en: English.
- Keduanya wajib terisi lengkap: reason 2 kalimat, thinking_steps 4 item.
- Aplikasi memilih versi sesuai bahasa device (`lang`).
- Istilah konsep tetap sama di kedua bahasa.

## 15. AMD sesi (Intraday utama, Scalping konfirmasi)

Data: `session_levels`, dihitung dari candle M15 di `api/generate.js` (fungsi `computeAmdSessions`). Jam sesi mengikuti `sessionOf` dan sudah DST-aware.

| Fase | Arti | Tindakan |
|---|---|---|
| ACCUMULATION | Sesi Asia berjalan | Range Asia (high/low) jadi kolam likuiditas. Dilarang entry breakout range Asia. |
| MANIPULATION_WAIT_SWEEP | London berjalan, belum ada sweep | Tunggu. Belum ada entry. |
| MANIPULATION_PENDING_RETURN | Sweep sudah terjadi, belum kembali ke range | Tunggu close di dalam range Asia. |
| MANIPULATION_CONFIRMED / DISTRIBUTION | Sweep terjadi dan close kembali di dalam range dalam 3 candle M15 | Arah = `expected_dir`. Entry LIMIT di sisi yang tersapu. TP ke sisi likuiditas berlawanan. |
| NO_AMD | Sesi lain, atau range Asia belum terbentuk | Abaikan aturan AMD. |

Aturan arah:
- Sweep high London yang kembali ke range Asia = SELL (distribusi turun).
- Sweep low London yang kembali ke range Asia = BUY (distribusi naik).
- Sweep yang bertahan di luar range (tidak kembali dalam 3 candle) tidak memberi arah.

Peran per gaya:
- Intraday: AMD penuh. Bias H4/H1, sweep London, entry M15.
- Scalping: hanya konfirmasi M5 (CHoCH atau CISD) searah `expected_dir`, dan bias Intraday juga harus searah.
- Swing: tidak memakai AMD.

Catatan:
- Fase bergantung pada sesi saat request. DISTRIBUTION hanya muncul saat sesi NY berjalan dan sweep London sudah valid.
- Uji sudah dijalankan untuk empat skenario (sweep high kembali, sweep high bertahan, sweep low kembali, tanpa sweep). Hasilnya sesuai aturan di atas.
