# Audit MCP untuk chart MT5 real — ALUSignalZ (v376)

Tanggal audit: 1 Januari 2027. Status: **belum terhubung**. Sinyal SignalZ
saat ini tetap memakai candle/tick Biquote (server + merge browser) dan,
sejak PR #114/v375, gambar chart 3 panel hasil render server dari candle
Biquote yang sama. Dokumen ini menilai apakah MCP bisa menggantikan atau
melengkapi jalur itu dengan chart MT5 broker sungguhan.

## Jawaban singkat

Bisa, tetapi MCP bukan sumber data dan bukan jalan pintas. MCP (Model
Context Protocol) hanya protokol pemanggilan tool. Di belakangnya tetap
harus ada terminal MT5 yang hidup terus (Windows/VPS, login broker) plus
server MCP yang membungkusnya. Cloudflare Worker tidak bisa menjalankan
proses MCP stdio lokal; worker hanya bisa memanggil MCP lewat transport
HTTP (Streamable HTTP/SSE) ke server yang di-host di VPS tersebut.

Paket komunitas yang ada, contohnya `mt5-mcp` di PyPI
(https://pypi.org/project/mt5-mcp/0.6.3/): read-only (blokir trading),
transport stdio + Streamable HTTP, syarat Windows + terminal MT5 berjalan
+ Python 3.10+. Ada juga `mt5-trading-mcp` yang bisa order sungguhan —
itu wilayah auto-trade yang sudah ditunda pemilik, jangan dipakai untuk
jalur baca chart.

## Arsitektur yang masuk akal (bila pemilik memutuskan lanjut)

1. VPS Windows (atau Linux+Wine) menjalankan satu terminal MT5 master
   (akun demo broker pilihan pemilik) + server MCP read-only transport
   HTTP, di belakang HTTPS + token rahasia (env worker, nilai tidak
   ditampilkan di mana pun).
2. Worker memanggil tool MCP baca saja: `copy_rates` per TF
   (M1/M5/M15/H1/H4), tick bid/ask, dan bila tersedia screenshot chart.
   Hasilnya masuk jalur yang sama seperti candle Biquote sekarang
   (provenance + verifikasi silang + dataQuality), bukan jalur baru yang
   melewati receiver.
3. Mode shadow dulu: data MT5 dibandingkan dengan Biquote per generate
   (deviasi harga/candle dicatat di `styleAudit`), sinyal tetap dari
   Biquote. Baru sesudah deviasi terbukti kecil dan stabil, pemilik
   memutuskan sumber utama pindah.
4. Fallback wajib: MCP/VPS mati atau lambat (>3-4 detik) → Biquote,
   generate tidak boleh gagal karena bridge.

## Risiko dan batas

- Harga/spread/symbol tiap broker beda (XAUUSD vs GOLD vs XAUUSDm).
  Level sinyal akan mengikuti broker master, client broker lain tetap
  melihat selisih kecil. Ini keputusan produk, bukan teknis.
- Satu terminal master = satu titik gagal + biaya VPS bulanan + sesi
  login broker yang harus dijaga (update MT5, restart, disconnect).
- Latensi tool-loop AI (model memanggil MCP sendiri berkali-kali) tidak
  disarankan: worker mengambil data sekali secara deterministik lalu
  memberikannya ke AI, seperti sekarang. Lebih cepat, hemat token,
  dan tidak bergantung dukungan tool-calling gateway AI.
- Keamanan: endpoint MCP read-only pun tidak boleh publik tanpa token;
  tool order/trading harus mati total di jalur ini.
- MCP tidak memperbaiki logic sinyal. Temuan audit v376 (zona entry
  bocor TF, entry AI ditimpa resolver, SL NOW transplantasi di PR #114)
  adalah soal logic, bukan sumber chart.

## Kesimpulan

MCP layak sebagai **sumber data MT5 read-only mode shadow** sesudah ada
keputusan broker + VPS dari pemilik. Tanpa dua keputusan itu, jalur
sekarang (Biquote + gambar chart render server v375) adalah pendekatan
terdekat ke "AI melihat chart real" yang bisa jalan untuk semua client.
Status di sinyal: `styleAudit.mt5Mcp` melaporkan `configured` dari env
`MT5_MCP_URL` (nama saja) dan `connected: false` sampai bridge sungguhan
terpasang dan terverifikasi live.
