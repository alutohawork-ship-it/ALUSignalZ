// chart-tab-fix.js — Chart-Z Pro v8.5 (Instant TF Candle Cache + Pre-warm + Full Biquote Feed + 60fps Smooth Candle Tick + 1s Live Poll)
(function () {
  const STATE_KEY = 'alu_chart_z_state_v5';
  const FAV_TOOLS_KEY = 'alu_chart_z_fav_tools_v1';
  const FIB_DEFAULT_KEY = 'alu_chart_z_fib_levels_v1';

  const TFS = ['m1', 'm5', 'm15', 'm30', 'h1', 'h4', 'd1'];
  const TF_MS = { m1: 60e3, m5: 300e3, m15: 900e3, m30: 1800e3, h1: 3600e3, h4: 14400e3, d1: 86400e3 };

  const CHART_TYPES = [
    { id: 'candle', label: 'Candles' },
    { id: 'heikin', label: 'Heikin Ashi' },
    { id: 'hollow', label: 'Hollow' },
    { id: 'bar', label: 'OHLC Bars' },
    { id: 'line', label: 'Line' },
    { id: 'area', label: 'Area' },
  ];

  const MA_SOURCES = [
    { id: 'close', label: 'Close' },
    { id: 'open', label: 'Open' },
    { id: 'high', label: 'High' },
    { id: 'low', label: 'Low' },
    { id: 'hl2', label: 'HL/2 (Median)' },
    { id: 'hlc3', label: 'HLC/3 (Typical)' },
  ];

  const INDICATOR_CATALOG = [
    { type: 'ma', name: 'Moving Average (MA / EMA)', pane: 'overlay' },
    { type: 'bb', name: 'Bollinger Bands (BB)', pane: 'overlay' },
    { type: 'vwap', name: 'VWAP (Session)', pane: 'overlay' },
    { type: 'vol', name: 'Volume Histogram', pane: 'overlay' },
    { type: 'rsi', name: 'RSI (Relative Strength)', pane: 'sub' },
    { type: 'stoch', name: 'Stochastic Oscillator', pane: 'sub' },
    { type: 'macd', name: 'MACD (12, 26, 9)', pane: 'sub' },
  ];

  // Kavling VIP Indikator (siap diisi dari Pine Script TradingView VIP)
  const VIP_INDICATOR_CATALOG = window.VIP_INDICATOR_CATALOG || [];

  function getTrialDayClient() {
    if (window.__userTrialDay != null && Number.isFinite(Number(window.__userTrialDay))) {
      return Number(window.__userTrialDay);
    }
    if (window.__userExpiresAt) {
      const start = new Date(window.__userExpiresAt).getTime() - 30 * 86400000;
      const wibMs = 7 * 3600000;
      const dNow = new Date(Date.now() + wibMs).toISOString().slice(0, 10);
      const dStart = new Date(start + wibMs).toISOString().slice(0, 10);
      return Math.floor((Date.parse(dNow) - Date.parse(dStart)) / 86400000) + 1;
    }
    return 1;
  }

  function isVipTrialAllowed() {
    const uStat = String(window.__userStatus || '').toLowerCase();
    if (uStat === 'admin' || uStat === 'lifetime' || uStat === 'monthly' || uStat === 'vip') return true;
    return getTrialDayClient() <= 10;
  }
  window.__aluIsChartVipAllowed = isVipTrialAllowed;

  const DRAWING_TOOLS_CATALOG = [
    // 1. Peralatan (Utilities / Mode)
    { id: 'cursor', name: 'Kursor', cat: 'Peralatan', isUtility: true },
    { id: 'magnet', name: 'Magnet', cat: 'Peralatan', isUtility: true },
    { id: 'stay_drawing', name: 'Tetap Mode Gambar', cat: 'Peralatan', isUtility: true },
    { id: 'lock_all', name: 'Kunci Semua Gambar', cat: 'Peralatan', isUtility: true },
    { id: 'hide_all', name: 'Sembunyikan Semua Gambar', cat: 'Peralatan', isUtility: true },
    { id: 'clear_all', name: 'Hapus Semua Gambar', cat: 'Peralatan', isUtility: true },

    // 2. Peralatan Tren (17 tools - sesuai TradingView)
    { id: 'trend', name: 'Garis Tren', cat: 'Peralatan Tren' },
    { id: 'ray', name: 'Sinar', cat: 'Peralatan Tren' },
    { id: 'infoline', name: 'Garis Info', cat: 'Peralatan Tren' },
    { id: 'extline', name: 'Garis Perpanjangan', cat: 'Peralatan Tren' },
    { id: 'angle', name: 'Sudut Tren', cat: 'Peralatan Tren' },
    { id: 'hline', name: 'Garis Horizontal', cat: 'Peralatan Tren' },
    { id: 'hray', name: 'Sinar Horizontal', cat: 'Peralatan Tren' },
    { id: 'vline', name: 'Garis Vertikal', cat: 'Peralatan Tren' },
    { id: 'crossline', name: 'Garis Persilangan', cat: 'Peralatan Tren' },
    { id: 'channel', name: 'Kanal Paralel', cat: 'Peralatan Tren' },
    { id: 'regchannel', name: 'Tren Regresi', cat: 'Peralatan Tren' },
    { id: 'flattop', name: 'Puncak/Dasar Datar', cat: 'Peralatan Tren' },
    { id: 'disjoint', name: 'Kanal Disjoin', cat: 'Peralatan Tren' },
    { id: 'pitchfork', name: 'Pitchfork', cat: 'Peralatan Tren' },
    { id: 'schiff_pitchfork', name: 'Schiff Pitchfork', cat: 'Peralatan Tren' },
    { id: 'mod_schiff_pitchfork', name: 'Pitchfork Schiff Termodifikasi', cat: 'Peralatan Tren' },
    { id: 'inside_pitchfork', name: 'Pitchfork Dalam', cat: 'Peralatan Tren' },

    // 3. Gann dan Fibonacci (15 tools - sesuai TradingView)
    { id: 'fib', name: 'Fib Retracement', cat: 'Gann dan Fibonacci' },
    { id: 'fibext', name: 'Fib Ekstensi Berbasis Tren', cat: 'Gann dan Fibonacci' },
    { id: 'fibchannel', name: 'Fib Kanal', cat: 'Gann dan Fibonacci' },
    { id: 'fibtz', name: 'Fib Zona Waktu', cat: 'Gann dan Fibonacci' },
    { id: 'fibfan', name: 'Fib Kipas Resisten Kecepatan', cat: 'Gann dan Fibonacci' },
    { id: 'fibtrendtime', name: 'Fib Waktu Berbasis Tren', cat: 'Gann dan Fibonacci' },
    { id: 'fibcircle', name: 'Fib Lingkaran', cat: 'Gann dan Fibonacci' },
    { id: 'fibspiral', name: 'Fib spiral', cat: 'Gann dan Fibonacci' },
    { id: 'fibarc', name: 'Fib Busur Resisten Kecepatan', cat: 'Gann dan Fibonacci' },
    { id: 'fibwedge', name: 'Fib Baji', cat: 'Gann dan Fibonacci' },
    { id: 'pitchfan', name: 'Pitchfan', cat: 'Gann dan Fibonacci' },
    { id: 'gannbox', name: 'Kotak Gann', cat: 'Gann dan Fibonacci' },
    { id: 'gannbox_fixed', name: 'Kotak Gann Paten', cat: 'Gann dan Fibonacci' },
    { id: 'gannsquare', name: 'Persegi Gann', cat: 'Gann dan Fibonacci' },
    { id: 'gannfan', name: 'Kipas Gann', cat: 'Gann dan Fibonacci' },

    // 4. Motif (14 tools - sesuai TradingView)
    { id: 'xabcd', name: 'Motif XABCD', cat: 'Motif' },
    { id: 'cypher', name: 'Motif Cypher', cat: 'Motif' },
    { id: 'hns', name: 'Head dan Shoulder', cat: 'Motif' },
    { id: 'abcd', name: 'Motif ABCD', cat: 'Motif' },
    { id: 'triangle_pat', name: 'Motif Segitiga', cat: 'Motif' },
    { id: 'threedrives', name: 'Three Drives Pattern', cat: 'Motif' },
    { id: 'elliott15', name: 'Gelombang Impulse Elliott (1·2·3·4·5)', cat: 'Motif' },
    { id: 'elliottabc', name: 'Gelombang Koreksi Elliott (A·B·C)', cat: 'Motif' },
    { id: 'elliottabcde', name: 'Gelombang Segitiga Elliott (A·B·C·D·E)', cat: 'Motif' },
    { id: 'elliottwxy', name: 'Gelombang Kombo Dobel Elliott (W·X·Y)', cat: 'Motif' },
    { id: 'elliottwxyxz', name: 'Gelombang Kombo Tripel Elliott (W·X·Y·X·Z)', cat: 'Motif' },
    { id: 'cyclical', name: 'Garis Siklus', cat: 'Motif' },
    { id: 'timecycles', name: 'Siklus Waktu', cat: 'Motif' },
    { id: 'sineline', name: 'Garis Sinus', cat: 'Motif' },

    // 5. Proyeksi dan pengukuran (12 tools - sesuai TradingView)
    { id: 'long', name: 'Posisi Pembelian', cat: 'Proyeksi dan pengukuran' },
    { id: 'short', name: 'Posisi Penjualan', cat: 'Proyeksi dan pengukuran' },
    { id: 'forecast', name: 'Prediksi Posisi', cat: 'Proyeksi dan pengukuran' },
    { id: 'barpattern', name: 'Motif Bar', cat: 'Proyeksi dan pengukuran' },
    { id: 'ghostfeed', name: 'Ghost Feed', cat: 'Proyeksi dan pengukuran' },
    { id: 'sector', name: 'Sektor', cat: 'Proyeksi dan pengukuran' },
    { id: 'anchored_vwap', name: 'VWAP Terjangkar', cat: 'Proyeksi dan pengukuran' },
    { id: 'vp', name: 'Profil Volume Rentang Tetap', cat: 'Proyeksi dan pengukuran' },
    { id: 'anchored_vp', name: 'Profil Volume Terjangkar', cat: 'Proyeksi dan pengukuran' },
    { id: 'pricerange', name: 'Rentang Harga', cat: 'Proyeksi dan pengukuran' },
    { id: 'daterange', name: 'Rentang tanggal', cat: 'Proyeksi dan pengukuran' },
    { id: 'datepricerange', name: 'Rentang Tanggal dan Harga', cat: 'Proyeksi dan pengukuran' },

    // 6. Bentuk-bentuk geometris (16 tools - sesuai TradingView)
    { id: 'brush', name: 'Kuas', cat: 'Bentuk-bentuk geometris' },
    { id: 'highlighter', name: 'Penanda', cat: 'Bentuk-bentuk geometris' },
    { id: 'arrowmarker', name: 'Penanda Panah', cat: 'Bentuk-bentuk geometris' },
    { id: 'arrow', name: 'Panah', cat: 'Bentuk-bentuk geometris' },
    { id: 'arrowup', name: 'Tanda panah ke atas', cat: 'Bentuk-bentuk geometris' },
    { id: 'arrowdown', name: 'Tanda panah ke bawah', cat: 'Bentuk-bentuk geometris' },
    { id: 'box', name: 'Persegi', cat: 'Bentuk-bentuk geometris' },
    { id: 'rotrect', name: 'Persegi Terputar', cat: 'Bentuk-bentuk geometris' },
    { id: 'path', name: 'Jalur', cat: 'Bentuk-bentuk geometris' },
    { id: 'circle', name: 'Lingkaran', cat: 'Bentuk-bentuk geometris' },
    { id: 'ellipse', name: 'Elips', cat: 'Bentuk-bentuk geometris' },
    { id: 'polyline', name: 'Polyline', cat: 'Bentuk-bentuk geometris' },
    { id: 'triangle', name: 'Segitiga', cat: 'Bentuk-bentuk geometris' },
    { id: 'arc', name: 'Busur', cat: 'Bentuk-bentuk geometris' },
    { id: 'curve', name: 'Kurva', cat: 'Bentuk-bentuk geometris' },
    { id: 'doublecurve', name: 'Kurva Ganda', cat: 'Bentuk-bentuk geometris' },

    // 7. Anotasi (14 tools - sesuai TradingView)
    { id: 'text', name: 'Teks', cat: 'Anotasi' },
    { id: 'anchored_text', name: 'Teks Terjangkar', cat: 'Anotasi' },
    { id: 'note', name: 'Catatan', cat: 'Anotasi' },
    { id: 'pricenote', name: 'Catatan Harga', cat: 'Anotasi' },
    { id: 'pin', name: 'Pin', cat: 'Anotasi' },
    { id: 'table_anno', name: 'Tabel', cat: 'Anotasi' },
    { id: 'label_anno', name: 'Label', cat: 'Anotasi' },
    { id: 'comment_anno', name: 'Komentar', cat: 'Anotasi' },
    { id: 'callout', name: 'Label Harga', cat: 'Anotasi' },
    { id: 'signpost', name: 'Signpost', cat: 'Anotasi' },
    { id: 'flag', name: 'Tanda Bendera', cat: 'Anotasi' },
    { id: 'image_anno', name: 'Gambar', cat: 'Anotasi' },
    { id: 'post_anno', name: 'Post', cat: 'Anotasi' },
    { id: 'idea_anno', name: 'Ide', cat: 'Anotasi' },

    // 8. Visual (3 tools - sesuai TradingView)
    { id: 'emoji', name: 'Emoji', cat: 'Visual' },
    { id: 'sticker', name: 'Stiker', cat: 'Visual' },
    { id: 'icon_stamp', name: 'Ikon', cat: 'Visual' },
  ];

  const TOOL_CATEGORIES = [
    'Favorit',
    'Peralatan',
    'Peralatan Tren',
    'Gann dan Fibonacci',
    'Motif',
    'Proyeksi dan pengukuran',
    'Bentuk-bentuk geometris',
    'Anotasi',
    'Visual',
  ];

  const DEFAULT_FAV_TOOLS = ['trend', 'hline', 'hray', 'fib', 'long', 'short', 'box', 'path', 'callout'];

  const VISUAL_PRESETS = {
    emoji: ['🚀', '🔥', '💎', '🎯', '✅', '⚠️', '🛑', '💰', '📈', '📉', '👀', '⚡'],
    sticker: ['BUY ZONE', 'SELL ZONE', 'BOS', 'CHoCH', 'FVG', 'OB', 'LIQ', 'TP HIT', 'SL', 'WAIT'],
    icon_stamp: ['★', '♥', '▲', '▼', '◆', '●', '⚑', '✓', '✕', '⚡', '⊕', '⊗'],
  };

  function getTvToolSvg(id, size = 24) {
    const s = (body) => `<svg width="${size}" height="${size}" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
    const map = {
      cursor: s('<path d="M14 4v20M4 14h20"/><circle cx="14" cy="14" r="2.2" fill="currentColor" stroke="none"/>'),
      magnet: s('<path d="M8 6v8a6 6 0 0 0 12 0V6"/><path d="M8 10h3M17 10h3M8 6h3v4H8zM17 6h3v4h-3z"/>'),
      stay_drawing: s('<path d="M16 4l4 4-9.5 9.5H6.5v-4L16 4z"/><path d="M13.5 6.5l4 4"/><rect x="17" y="17" width="7" height="6" rx="1.2"/><path d="M18.8 17v-1.8a1.7 1.7 0 0 1 3.4 0V17"/>'),
      lock_all: s('<rect x="7" y="12" width="14" height="10" rx="2"/><path d="M10 12V8.5a4 4 0 0 1 8 0V12"/><circle cx="14" cy="17" r="1.2" fill="currentColor"/>'),
      hide_all: s('<path d="M3.5 14s4-6.5 10.5-6.5S24.5 14 24.5 14s-4 6.5-10.5 6.5S3.5 14 3.5 14z"/><circle cx="14" cy="14" r="2.6"/><path d="M5 23L23 5"/>'),
      clear_all: s('<path d="M6 8h16M10 8V5.5h8V8M8 8l1 14h10l1-14M12 12v6M16 12v6"/>'),

      // Peralatan Tren
      trend: s('<line x1="7" y1="21" x2="21" y2="7"/><circle cx="7" cy="21" r="2" fill="#1e1e1e"/><circle cx="21" cy="7" r="2" fill="#1e1e1e"/>'),
      ray: s('<line x1="6" y1="22" x2="23" y2="5"/><circle cx="7" cy="21" r="2" fill="#1e1e1e"/><circle cx="15" cy="13" r="2" fill="#1e1e1e"/>'),
      infoline: s('<line x1="7" y1="20" x2="18" y2="9"/><circle cx="7" cy="20" r="2" fill="#1e1e1e"/><circle cx="18" cy="9" r="2" fill="#1e1e1e"/><rect x="15" y="16" width="7.5" height="5" rx="1.2"/>'),
      extline: s('<line x1="5" y1="23" x2="23" y2="5"/><circle cx="10" cy="18" r="2" fill="#1e1e1e"/><circle cx="18" cy="10" r="2" fill="#1e1e1e"/>'),
      angle: s('<polyline points="22,20 7,20 19,8"/><path d="M13 20a6 6 0 0 0-1.8-4.2"/><circle cx="7" cy="20" r="1.8" fill="#1e1e1e"/><circle cx="19" cy="8" r="1.8" fill="#1e1e1e"/>'),
      hline: s('<line x1="4" y1="14" x2="24" y2="14"/><circle cx="14" cy="14" r="2.2" fill="#1e1e1e"/>'),
      hray: s('<line x1="7" y1="14" x2="24" y2="14"/><circle cx="7" cy="14" r="2.2" fill="#1e1e1e"/>'),
      vline: s('<line x1="14" y1="4" x2="14" y2="24"/><circle cx="14" cy="14" r="2.2" fill="#1e1e1e"/>'),
      crossline: s('<line x1="4" y1="14" x2="24" y2="14"/><line x1="14" y1="4" x2="14" y2="24"/><circle cx="14" cy="14" r="2" fill="#1e1e1e"/>'),
      channel: s('<line x1="6" y1="18" x2="18" y2="6"/><line x1="10" y1="22" x2="22" y2="10"/><circle cx="6" cy="18" r="1.8" fill="#1e1e1e"/><circle cx="18" cy="6" r="1.8" fill="#1e1e1e"/><circle cx="14" cy="18" r="1.8" fill="#1e1e1e"/>'),
      regchannel: s('<path d="M6 12l16-6v10L6 22z"/><line x1="6" y1="17" x2="22" y2="11" stroke-dasharray="2 2"/>'),
      flattop: s('<line x1="6" y1="11" x2="21" y2="7"/><line x1="6" y1="20" x2="21" y2="20"/><circle cx="6" cy="11" r="1.7" fill="#1e1e1e"/><circle cx="21" cy="7" r="1.7" fill="#1e1e1e"/><circle cx="6" cy="20" r="1.7" fill="#1e1e1e"/><circle cx="21" cy="20" r="1.7" fill="#1e1e1e"/>'),
      disjoint: s('<line x1="6" y1="12" x2="21" y2="7"/><line x1="6" y1="17" x2="21" y2="22"/><circle cx="6" cy="12" r="1.7" fill="#1e1e1e"/><circle cx="21" cy="7" r="1.7" fill="#1e1e1e"/><circle cx="6" cy="17" r="1.7" fill="#1e1e1e"/><circle cx="21" cy="22" r="1.7" fill="#1e1e1e"/>'),
      pitchfork: s('<line x1="5" y1="22" x2="21" y2="6"/><line x1="8" y1="13" x2="17" y2="4"/><line x1="14" y1="19" x2="23" y2="10"/><line x1="8" y1="13" x2="14" y2="19"/><circle cx="5" cy="22" r="1.6" fill="#1e1e1e"/><circle cx="8" cy="13" r="1.6" fill="#1e1e1e"/><circle cx="14" cy="19" r="1.6" fill="#1e1e1e"/>'),
      schiff_pitchfork: s('<line x1="6" y1="21" x2="21" y2="6"/><line x1="9" y1="12" x2="18" y2="4"/><line x1="14" y1="19" x2="23" y2="11"/><line x1="9" y1="12" x2="14" y2="19"/><circle cx="6" cy="21" r="1.6" fill="#1e1e1e"/><circle cx="11" cy="15" r="1.6" fill="#1e1e1e"/>'),
      mod_schiff_pitchfork: s('<line x1="6" y1="22" x2="20" y2="5"/><line x1="8" y1="14" x2="16" y2="4"/><line x1="14" y1="20" x2="22" y2="10"/><line x1="8" y1="14" x2="14" y2="20"/><circle cx="6" cy="22" r="1.6" fill="#1e1e1e"/><circle cx="12" cy="16" r="1.6" fill="#1e1e1e"/>'),
      inside_pitchfork: s('<line x1="6" y1="21" x2="12" y2="6"/><line x1="10" y1="21" x2="16" y2="6"/><line x1="14" y1="21" x2="20" y2="6"/><line x1="6" y1="21" x2="18" y2="15"/><circle cx="6" cy="21" r="1.6" fill="#1e1e1e"/><circle cx="18" cy="15" r="1.6" fill="#1e1e1e"/>'),

      // Gann dan Fibonacci
      fib: s('<line x1="5" y1="8" x2="23" y2="8"/><line x1="5" y1="12.5" x2="23" y2="12.5"/><line x1="5" y1="17" x2="23" y2="17"/><line x1="5" y1="21.5" x2="23" y2="21.5"/><circle cx="7" cy="8" r="1.7" fill="#1e1e1e"/><circle cx="7" cy="21.5" r="1.7" fill="#1e1e1e"/>'),
      fibext: s('<polyline points="6,11 14,6 10,13"/><line x1="6" y1="14" x2="22" y2="14"/><line x1="6" y1="18" x2="22" y2="18"/><line x1="6" y1="22" x2="22" y2="22"/><circle cx="6" cy="11" r="1.5" fill="#1e1e1e"/><circle cx="14" cy="6" r="1.5" fill="#1e1e1e"/>'),
      fibchannel: s('<line x1="6" y1="15" x2="22" y2="6"/><line x1="6" y1="19" x2="22" y2="10"/><line x1="6" y1="23" x2="22" y2="14"/><circle cx="6" cy="15" r="1.6" fill="#1e1e1e"/><circle cx="22" cy="6" r="1.6" fill="#1e1e1e"/>'),
      fibtz: s('<line x1="7" y1="5" x2="7" y2="23"/><line x1="12" y1="5" x2="12" y2="23"/><line x1="16" y1="5" x2="16" y2="23"/><line x1="21" y1="5" x2="21" y2="23"/><circle cx="7" cy="11" r="1.7" fill="#1e1e1e"/><circle cx="16" cy="17" r="1.7" fill="#1e1e1e"/>'),
      fibfan: s('<line x1="6" y1="22" x2="22" y2="22"/><line x1="6" y1="22" x2="6" y2="6"/><line x1="6" y1="22" x2="22" y2="6"/><line x1="6" y1="22" x2="22" y2="12"/><line x1="6" y1="22" x2="13" y2="6"/>'),
      fibtrendtime: s('<polyline points="6,10 10,20 14,15"/><line x1="14" y1="6" x2="14" y2="22"/><line x1="18" y1="6" x2="18" y2="22"/><line x1="22" y1="6" x2="22" y2="22"/>'),
      fibcircle: s('<circle cx="14" cy="14" r="9"/><circle cx="14" cy="14" r="5.5"/><circle cx="14" cy="14" r="2.3"/><circle cx="19" cy="9" r="1.5" fill="#1e1e1e"/>'),
      fibspiral: s('<path d="M14 14a2 2 0 1 1 2 2 4 4 0 1 1-4-4 6.5 6.5 0 1 1 6.5 6.5"/><circle cx="20" cy="8" r="1.6" fill="#1e1e1e"/>'),
      fibarc: s('<path d="M6 9a8 8 0 0 0 16 0"/><path d="M9 9a5 5 0 0 0 10 0"/><path d="M11.5 9a2.5 2.5 0 0 0 5 0"/>'),
      fibwedge: s('<polyline points="7,6 7,21 22,21"/><path d="M7 10a11 11 0 0 1 11 11"/><path d="M7 14a7 7 0 0 1 7 7"/><circle cx="7" cy="6" r="1.6" fill="#1e1e1e"/><circle cx="22" cy="21" r="1.6" fill="#1e1e1e"/>'),
      pitchfan: s('<line x1="6" y1="22" x2="22" y2="6"/><line x1="6" y1="22" x2="16" y2="6"/><line x1="6" y1="22" x2="22" y2="13"/><line x1="6" y1="22" x2="22" y2="18"/>'),
      gannbox: s('<rect x="6" y="6" width="16" height="16"/><line x1="11.3" y1="6" x2="11.3" y2="22"/><line x1="16.6" y1="6" x2="16.6" y2="22"/><line x1="6" y1="11.3" x2="22" y2="11.3"/><line x1="6" y1="16.6" x2="22" y2="16.6"/>'),
      gannbox_fixed: s('<rect x="6" y="6" width="16" height="16"/><line x1="6" y1="22" x2="22" y2="6"/><line x1="6" y1="6" x2="22" y2="22"/><line x1="6" y1="14" x2="22" y2="14"/><line x1="14" y1="6" x2="14" y2="22"/>'),
      gannsquare: s('<rect x="6" y="6" width="16" height="16"/><line x1="6" y1="22" x2="22" y2="6"/><line x1="6" y1="22" x2="16" y2="6"/><line x1="6" y1="22" x2="22" y2="12"/><path d="M6 12a10 10 0 0 1 10 10"/>'),
      gannfan: s('<line x1="6" y1="21" x2="22" y2="21"/><line x1="6" y1="21" x2="22" y2="15"/><line x1="6" y1="21" x2="22" y2="8"/><line x1="6" y1="21" x2="16" y2="6"/><line x1="6" y1="21" x2="10" y2="6"/>'),

      // Motif
      xabcd: s('<polyline points="5,20 9,9 14,16 19,8 23,18"/><line x1="5" y1="20" x2="14" y2="16" stroke-dasharray="2 2"/><line x1="9" y1="9" x2="19" y2="8" stroke-dasharray="2 2"/><circle cx="5" cy="20" r="1.5" fill="#1e1e1e"/><circle cx="9" cy="9" r="1.5" fill="#1e1e1e"/><circle cx="14" cy="16" r="1.5" fill="#1e1e1e"/><circle cx="19" cy="8" r="1.5" fill="#1e1e1e"/><circle cx="23" cy="18" r="1.5" fill="#1e1e1e"/>'),
      cypher: s('<polyline points="5,20 9,9 14,16 19,8 23,18"/><circle cx="9" cy="9" r="1.5" fill="#1e1e1e"/><circle cx="19" cy="8" r="1.5" fill="#1e1e1e"/><text x="12" y="24" font-size="7" fill="currentColor" stroke="none" font-weight="700">C</text>'),
      hns: s('<polyline points="4,19 8,12 11,17 14,7 17,17 20,12 24,19"/><line x1="6" y1="17" x2="22" y2="17" stroke-dasharray="2 2"/>'),
      abcd: s('<polyline points="6,20 9,9 17,19 22,8"/><line x1="6" y1="20" x2="17" y2="19" stroke-dasharray="2 2"/><line x1="9" y1="9" x2="22" y2="8" stroke-dasharray="2 2"/>'),
      triangle_pat: s('<polyline points="7,7 7,21 22,14 7,7"/><polyline points="7,19 14,11 17,16 21,14"/>'),
      threedrives: s('<polyline points="5,18 9,9 13,17 17,8 20,16 23,7"/>'),
      elliott15: s('<polyline points="5,20 9,14 13,18 18,12 22,16"/><text x="7" y="10" font-size="7" fill="currentColor" stroke="none" font-weight="700">1</text><text x="19" y="10" font-size="7" fill="currentColor" stroke="none" font-weight="700">5</text>'),
      elliottabc: s('<polyline points="6,20 11,13 16,18 22,12"/><text x="9" y="10" font-size="7" fill="currentColor" stroke="none" font-weight="700">A</text><text x="19" y="10" font-size="7" fill="currentColor" stroke="none" font-weight="700">C</text>'),
      elliottabcde: s('<polyline points="5,20 9,13 13,18 17,13 21,17 24,13"/><text x="8" y="10" font-size="7" fill="currentColor" stroke="none" font-weight="700">A</text><text x="20" y="10" font-size="7" fill="currentColor" stroke="none" font-weight="700">E</text>'),
      elliottwxy: s('<polyline points="5,19 10,13 14,18 19,13 23,17"/><text x="7" y="10" font-size="7" fill="currentColor" stroke="none" font-weight="700">W</text><text x="19" y="10" font-size="7" fill="currentColor" stroke="none" font-weight="700">Y</text>'),
      elliottwxyxz: s('<polyline points="4,19 9,13 13,18 18,13 23,17"/><text x="6" y="10" font-size="7" fill="currentColor" stroke="none" font-weight="700">W</text><text x="19" y="10" font-size="7" fill="currentColor" stroke="none" font-weight="700">Z</text>'),
      cyclical: s('<line x1="6" y1="6" x2="6" y2="22"/><line x1="11.3" y1="6" x2="11.3" y2="22"/><line x1="16.6" y1="6" x2="16.6" y2="22"/><line x1="22" y1="6" x2="22" y2="22"/><circle cx="6" cy="14" r="1.6" fill="#1e1e1e"/><circle cx="11.3" cy="14" r="1.6" fill="#1e1e1e"/>'),
      timecycles: s('<path d="M6 19a4 4 0 0 1 8 0M14 19a4 4 0 0 1 8 0"/><circle cx="10" cy="19" r="1.5" fill="#1e1e1e"/><circle cx="18" cy="19" r="1.5" fill="#1e1e1e"/>'),
      sineline: s('<path d="M5 14c3-7 6-7 9 0s6 7 9 0"/><circle cx="6" cy="11" r="1.5" fill="#1e1e1e"/><circle cx="20" cy="17" r="1.5" fill="#1e1e1e"/>'),

      // Proyeksi dan pengukuran
      long: s('<line x1="5" y1="8" x2="23" y2="8"/><line x1="5" y1="14" x2="23" y2="14"/><line x1="5" y1="20" x2="23" y2="20"/><text x="12" y="12.5" font-size="6.5" fill="currentColor" stroke="none" font-weight="700">L</text>'),
      short: s('<line x1="5" y1="8" x2="23" y2="8"/><line x1="5" y1="14" x2="23" y2="14"/><line x1="5" y1="20" x2="23" y2="20"/><text x="12" y="18.5" font-size="6.5" fill="currentColor" stroke="none" font-weight="700">S</text>'),
      forecast: s('<rect x="6" y="10" width="3" height="8"/><rect x="12" y="7" width="3" height="9"/><line x1="19" y1="6" x2="19" y2="16"/><polyline points="16.5,13.5 19,16 21.5,13.5"/>'),
      barpattern: s('<rect x="6" y="10" width="3" height="8"/><rect x="11" y="7" width="3" height="9"/><rect x="16" y="11" width="3" height="7"/><rect x="21" y="8" width="3" height="8"/>'),
      ghostfeed: s('<rect x="7" y="13" width="2.5" height="6"/><rect x="12" y="9" width="2.5" height="7"/><rect x="17" y="11" width="2.5" height="6"/><line x1="8" y1="10" x2="8" y2="21"/>'),
      sector: s('<polyline points="7,7 7,21 21,21"/><path d="M7 7a14 14 0 0 1 14 14"/><circle cx="7" cy="7" r="1.6" fill="#1e1e1e"/><circle cx="21" cy="21" r="1.6" fill="#1e1e1e"/><circle cx="7" cy="21" r="1.6" fill="#1e1e1e"/>'),
      anchored_vwap: s('<rect x="7" y="12" width="3" height="7"/><rect x="12" y="9" width="3" height="8"/><rect x="17" y="11" width="3" height="7"/><line x1="5" y1="20" x2="23" y2="8"/>'),
      vp: s('<line x1="7" y1="6" x2="7" y2="22"/><line x1="20" y1="6" x2="20" y2="22"/><rect x="7" y="8" width="8" height="3"/><rect x="7" y="13" width="5" height="3"/><rect x="7" y="18" width="9" height="3"/>'),
      anchored_vp: s('<line x1="20" y1="6" x2="20" y2="22"/><rect x="12" y="9" width="8" height="3"/><rect x="8" y="13" width="12" height="3"/><rect x="14" y="17" width="6" height="3"/>'),
      pricerange: s('<line x1="6" y1="7" x2="22" y2="7"/><line x1="6" y1="21" x2="22" y2="21"/><line x1="14" y1="9" x2="14" y2="21"/><polyline points="11,12 14,9 17,12"/>'),
      daterange: s('<line x1="7" y1="6" x2="7" y2="22"/><line x1="21" y1="6" x2="21" y2="22"/><line x1="7" y1="14" x2="19" y2="14"/><polyline points="16,11 19,14 16,17"/>'),
      datepricerange: s('<rect x="7" y="7" width="14" height="14"/><line x1="14" y1="9" x2="14" y2="19"/><line x1="9" y1="14" x2="19" y2="14"/>'),

      // Bentuk-bentuk geometris
      brush: s('<path d="M17 5l4 4-9 9-4 1 1-4 8-10z"/><path d="M6 22c3-2 6 1 9-1 2-1.2 4-1 6 0"/>'),
      highlighter: s('<path d="M16 5l5 5-8 8-5-5 8-8z"/><path d="M7 18l-2 4h6l2-2"/>'),
      arrowmarker: s('<path d="M7 21L21 7"/><polyline points="13,7 21,7 21,15"/>'),
      arrow: s('<line x1="7" y1="21" x2="20" y2="8"/><polyline points="14,8 20,8 20,14"/><circle cx="7" cy="21" r="1.6" fill="#1e1e1e"/>'),
      arrowup: s('<path d="M14 6l7 7h-4.5v8h-5v-8H7l7-7z"/>'),
      arrowdown: s('<path d="M14 22l7-7h-4.5V7h-5v8H7l7 7z"/>'),
      box: s('<rect x="7" y="7" width="14" height="14"/><circle cx="7" cy="7" r="1.6" fill="#1e1e1e"/><circle cx="21" cy="7" r="1.6" fill="#1e1e1e"/><circle cx="7" cy="21" r="1.6" fill="#1e1e1e"/><circle cx="21" cy="21" r="1.6" fill="#1e1e1e"/>'),
      rotrect: s('<polygon points="14,5 23,14 14,23 5,14"/><circle cx="14" cy="5" r="1.5" fill="#1e1e1e"/><circle cx="23" cy="14" r="1.5" fill="#1e1e1e"/>'),
      path: s('<polyline points="5,18 10,12 15,17 22,10"/><polyline points="17,10 22,10 22,15"/><circle cx="5" cy="18" r="1.5" fill="#1e1e1e"/><circle cx="10" cy="12" r="1.5" fill="#1e1e1e"/><circle cx="15" cy="17" r="1.5" fill="#1e1e1e"/>'),
      circle: s('<circle cx="14" cy="14" r="7.5"/><circle cx="14" cy="14" r="1.4" fill="currentColor"/><circle cx="21.5" cy="14" r="1.5" fill="#1e1e1e"/>'),
      ellipse: s('<ellipse cx="14" cy="14" rx="9" ry="5.8"/><circle cx="14" cy="8.2" r="1.4" fill="#1e1e1e"/><circle cx="14" cy="19.8" r="1.4" fill="#1e1e1e"/>'),
      polyline: s('<polyline points="8,20 8,10 17,7 20,14 13,16 14,21"/><circle cx="8" cy="20" r="1.5" fill="#1e1e1e"/><circle cx="8" cy="10" r="1.5" fill="#1e1e1e"/><circle cx="17" cy="7" r="1.5" fill="#1e1e1e"/>'),
      triangle: s('<polygon points="8,7 8,21 22,21"/><circle cx="8" cy="7" r="1.5" fill="#1e1e1e"/><circle cx="8" cy="21" r="1.5" fill="#1e1e1e"/><circle cx="22" cy="21" r="1.5" fill="#1e1e1e"/>'),
      arc: s('<path d="M7 20c8-2 12-7 13-13"/><line x1="7" y1="20" x2="20" y2="7"/><circle cx="7" cy="20" r="1.5" fill="#1e1e1e"/><circle cx="20" cy="7" r="1.5" fill="#1e1e1e"/>'),
      curve: s('<path d="M7 21c1-9 6-13 14-14"/><circle cx="7" cy="21" r="1.5" fill="#1e1e1e"/><circle cx="21" cy="7" r="1.5" fill="#1e1e1e"/>'),
      doublecurve: s('<path d="M7 21c7 0 1-14 14-14"/><circle cx="7" cy="21" r="1.5" fill="#1e1e1e"/><circle cx="21" cy="7" r="1.5" fill="#1e1e1e"/>'),

      // Anotasi
      text: s('<path d="M8 7h12M14 7v14M11 21h6"/>'),
      anchored_text: s('<path d="M7 7h10M12 7v13"/><path d="M21 15v5M18 18c0 2 6 2 6 0"/>'),
      note: s('<rect x="7" y="6" width="14" height="10" rx="1.5"/><path d="M11 9h6M14 9v5M14 16v4"/><circle cx="14" cy="21" r="1.4" fill="#1e1e1e"/>'),
      pricenote: s('<rect x="7" y="6" width="14" height="10" rx="1.5"/><path d="M14 8v6M12.5 9.5h3M12.5 12.5h3M14 16v4"/><circle cx="14" cy="21" r="1.4" fill="#1e1e1e"/>'),
      pin: s('<path d="M14 23s6-6.2 6-11a6 6 0 1 0-12 0c0 4.8 6 11 6 11z"/><circle cx="14" cy="12" r="2.2"/>'),
      table_anno: s('<rect x="6" y="7" width="16" height="14" rx="1"/><line x1="6" y1="12" x2="22" y2="12"/><line x1="6" y1="16.5" x2="22" y2="16.5"/><line x1="12" y1="7" x2="12" y2="21"/>'),
      label_anno: s('<path d="M7 8h14v9h-8l-4 4v-4H7z"/>'),
      comment_anno: s('<path d="M7 10a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3H7v-8z"/>'),
      callout: s('<path d="M8 8h13v8h-7l-4 4v-4H8z"/><line x1="8" y1="16" x2="8" y2="21"/>'),
      signpost: s('<circle cx="14" cy="11.5" r="5.5"/><path d="M14 17v5M14 8.5l.9 1.8 2 .3-1.4 1.4.3 2-1.8-.9-1.8.9.3-2-1.4-1.4 2-.3z"/>'),
      flag: s('<path d="M8 22V6h12l-2.8 4 2.8 4H8"/>'),
      image_anno: s('<rect x="6" y="7" width="16" height="14" rx="2"/><polyline points="6,18 11,13 15,17 18,14 22,18"/><circle cx="10.5" cy="11" r="1.5"/>'),
      post_anno: s('<path d="M8 7l12 14M20 7L8 21"/>'),
      idea_anno: s('<path d="M10 16a5 5 0 1 1 8 0c-.8.9-1 2-1 3h-6c0-1-.2-2.1-1-3z"/><line x1="11.5" y1="21.5" x2="16.5" y2="21.5"/>'),

      // Visual
      emoji: s('<circle cx="14" cy="14" r="9"/><circle cx="11" cy="11.5" r="1" fill="currentColor"/><circle cx="17" cy="11.5" r="1" fill="currentColor"/><path d="M10.5 16c1 1.8 6 1.8 7 0"/>'),
      sticker: s('<path d="M7 6h14v10l-5 5H7z"/><path d="M16 21v-5h5"/><circle cx="11.5" cy="11" r="0.9" fill="currentColor"/><circle cx="16.5" cy="11" r="0.9" fill="currentColor"/><path d="M11.5 14c1 1.2 4 1.2 5 0"/>'),
      icon_stamp: s('<path d="M14 21.5s-7.5-4.7-7.5-10A4.3 4.3 0 0 1 14 8.6a4.3 4.3 0 0 1 7.5 2.9c0 5.3-7.5 10-7.5 10z"/>'),
    };
    return map[id] || map.trend;
  }

  const DEFAULT_FIB_LEVELS = [
    { ratio: 0, color: '#94a3b8', enabled: true },
    { ratio: 0.236, color: '#ef4444', enabled: true },
    { ratio: 0.382, color: '#f59e0b', enabled: true },
    { ratio: 0.50, color: '#10b981', enabled: true },
    { ratio: 0.60, color: '#06b6d4', enabled: true },
    { ratio: 0.618, color: '#38bdf8', enabled: true },
    { ratio: 0.786, color: '#a855f7', enabled: true },
    { ratio: 1, color: '#94a3b8', enabled: true },
  ];

  const PALETTE = ['#38bdf8', '#fbbf24', '#10b981', '#ef4444', '#a855f7', '#f97316', '#ffffff'];
  const LINE_WIDTH_PRESETS = [1, 1.5, 2, 3, 4, 5];
  const FONT_SIZE_PRESETS = [10, 11, 12, 14, 16, 20, 24];

  const DEFAULT_INDICATORS = [
    { uid: 'ind-def-1', type: 'ma', params: { period: 20, method: 'EMA', source: 'close' }, color: '#38bdf8', visible: true },
    { uid: 'ind-def-2', type: 'ma', params: { period: 50, method: 'SMA', source: 'close' }, color: '#f59e0b', visible: true },
    { uid: 'ind-def-3', type: 'vol', params: { heightPct: 18 }, color: '#10b981', visible: true },
  ];

  let savedState = {};
  try { savedState = JSON.parse(localStorage.getItem(STATE_KEY) || '{}'); } catch (e) {}

  let favoriteTools = DEFAULT_FAV_TOOLS;
  try {
    const parsedFav = JSON.parse(localStorage.getItem(FAV_TOOLS_KEY));
    if (Array.isArray(parsedFav) && parsedFav.length) favoriteTools = parsedFav;
  } catch (e) {}

  let defaultFibLevels = DEFAULT_FIB_LEVELS;
  try {
    const parsedFib = JSON.parse(localStorage.getItem(FIB_DEFAULT_KEY));
    if (Array.isArray(parsedFib) && parsedFib.length) defaultFibLevels = parsedFib;
  } catch (e) {}

  const st = {
    symbol: savedState.symbol || 'XAUUSD',
    tf: savedState.tf || 'm15',
    chartType: savedState.chartType || 'candle',
    activeIndicators: Array.isArray(savedState.activeIndicators) ? savedState.activeIndicators : DEFAULT_INDICATORS,
    indDrawerOpen: false,
    candles: [],
    bid: 0,
    targetBid: 0,
    animFromBid: 0,
    animStartAt: 0,
    animDur: 280,
    ask: 0,
    wsStatus: 'CONNECTING',
    syncStatus: 'SYNCED',
    tool: 'cursor',
    activeToolCat: 'Favorit',
    magnetMode: !!savedState.magnetMode,
    stayDrawingMode: !!savedState.stayDrawingMode,
    lockAllDrawings: !!savedState.lockAllDrawings,
    hideAllDrawings: !!savedState.hideAllDrawings,
    color: savedState.color || '#38bdf8',
    lineWidth: Number(savedState.lineWidth) || 1.5,
    lineStyle: savedState.lineStyle || 'solid',
    fontSize: Number(savedState.fontSize) || 11,
    showEndpointPrices: savedState.showEndpointPrices !== false,
    drawingsBySymbol: {},
    selectedId: null,
    draft: null,
    barWidth: 8.5,
    rightOffset: 7,
    priceScaleZoom: 1,
    pricePanOffset: 0,
    crosshair: null,
    activeAxisDrag: null,
  };

  function saveLocalState() {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify({
        symbol: st.symbol,
        tf: st.tf,
        chartType: st.chartType,
        activeIndicators: st.activeIndicators,
        color: st.color,
        lineWidth: st.lineWidth,
        lineStyle: st.lineStyle,
        fontSize: st.fontSize,
        showEndpointPrices: st.showEndpointPrices,
        magnetMode: st.magnetMode,
        stayDrawingMode: st.stayDrawingMode,
        lockAllDrawings: st.lockAllDrawings,
        hideAllDrawings: st.hideAllDrawings,
      }));
    } catch (e) {}
  }

  function saveFavorites() {
    try { localStorage.setItem(FAV_TOOLS_KEY, JSON.stringify(favoriteTools)); } catch (e) {}
    renderFavQuickBar();
  }

  function getEmail() {
    try {
      if (typeof K !== 'undefined') {
        const em = K.email && localStorage.getItem(K.email);
        if (em) return em;
        if (K.type && localStorage.getItem(K.type) === 'admin_reg' && K.admin) {
          const adm = localStorage.getItem(K.admin);
          if (adm) return adm;
        }
      }
      return localStorage.getItem('alu_user_email') || localStorage.getItem('alu_admin_code') || '';
    } catch (e) {
      return '';
    }
  }

  function meta() {
    return window.__aluChartMarkets
      ? window.__aluChartMarkets.getMeta(st.symbol)
      : { symbol: st.symbol, digits: 2, pip: 0.01, category: 'BIQUOTE' };
  }

  function getPipUnit() {
    const sym = String(st.symbol || '').toUpperCase();
    if (sym.includes('XAU') || sym.includes('GOLD')) return 0.1;
    if (sym.includes('XAG') || sym.includes('SILVER')) return 0.01;
    if (sym.includes('BTC') || sym.includes('ETH') || sym.includes('US30') || sym.includes('NAS') || sym.includes('SPX')) return 1.0;
    if (sym.includes('JPY')) return 0.01;
    return 0.0001;
  }

  function fmtPrice(p) {
    if (!Number.isFinite(p)) return '-';
    return p.toFixed(meta().digits);
  }

  function applyLineDash(style, lw = 1.5) {
    if (style === 'dashed') ctx.setLineDash([Math.max(6, lw * 3.5), Math.max(4, lw * 2.2)]);
    else if (style === 'dotted') ctx.setLineDash([Math.max(1.5, lw * 1.1), Math.max(3, lw * 2)]);
    else ctx.setLineDash([]);
  }

  function drawEndpointPriceTag(x, y, price, color, alignSide, w, mainH) {
    if (!Number.isFinite(price)) return;
    ctx.save();
    ctx.setLineDash([]);
    const txt = fmtPrice(price);
    ctx.font = 'bold 9.5px monospace';
    const padX = 5;
    const tagW = ctx.measureText(txt).width + padX * 2;
    const tagH = 15;

    let bx = alignSide === 'left' ? x - tagW - 6 : x + 6;
    if (bx < 3) bx = x + 6;
    if (bx + tagW > w - 3) bx = Math.max(3, x - tagW - 6);

    let by = y - tagH / 2;
    by = Math.max(3, Math.min(mainH - tagH - 3, by));

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(9, 13, 22, 0.92)';
    ctx.fillRect(bx, by, tagW, tagH);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, by, tagW, tagH);

    ctx.fillStyle = '#f8fafc';
    ctx.fillText(txt, bx + padX, by + 10.5);
    ctx.restore();
  }

  function formatIndicatorTitle(ind) {
    const p = ind.params || {};
    if (ind.type === 'ma') {
      const srcMap = { close: 'Close', open: 'Open', high: 'High', low: 'Low', hl2: 'HL/2', hlc3: 'HLC/3' };
      const srcTxt = srcMap[(p.source || 'close').toLowerCase()] || 'Close';
      return `${p.method || 'EMA'}(${p.period || 20}, ${srcTxt})`;
    }
    if (ind.type === 'bb') return `BB(${p.period || 20},${p.mult || 2})`;
    if (ind.type === 'vol') return 'VOL';
    if (ind.type === 'vwap') return 'VWAP';
    if (ind.type === 'rsi') return `RSI(${p.period || 14}) ${p.ob || 70}/${p.os || 30}`;
    if (ind.type === 'stoch') return `STOCH(${p.kPeriod || 14},${p.smoothK || 3},${p.dPeriod || 3})`;
    if (ind.type === 'macd') return `MACD(${p.fast || 12},${p.slow || 26},${p.sig || 9})`;
    return ind.type.toUpperCase();
  }

  function addIndicatorInstance(type) {
    const existingOfType = st.activeIndicators.filter(x => x.type === type);
    const uid = 'ind-' + Date.now() + '-' + Math.floor(Math.random() * 999);
    const col = PALETTE[st.activeIndicators.length % PALETTE.length];

    let inst = { uid, type, params: {}, color: col, visible: true };
    if (type === 'ma') {
      const smartPeriods = [20, 50, 100, 200, 9, 21];
      const nextP = smartPeriods[existingOfType.length % smartPeriods.length];
      inst.params = { period: nextP, method: existingOfType.length % 2 === 0 ? 'EMA' : 'SMA', source: 'close' };
    } else if (type === 'bb') {
      inst.params = { period: 20, mult: 2 };
    } else if (type === 'vwap') {
      inst.params = {};
      inst.color = '#c084fc';
    } else if (type === 'vol') {
      inst.params = { heightPct: 18 };
      inst.color = '#10b981';
    } else if (type === 'rsi') {
      inst.params = { period: existingOfType.length ? 7 : 14, ob: 70, os: 30, obColor: '#ef4444', osColor: '#10b981' };
      inst.color = '#c084fc';
    } else if (type === 'stoch') {
      inst.params = { kPeriod: 14, smoothK: 3, dPeriod: 3, dColor: '#f97316' };
      inst.color = '#38bdf8';
    } else if (type === 'macd') {
      inst.params = { fast: 12, slow: 26, sig: 9, sigColor: '#f59e0b' };
      inst.color = '#38bdf8';
    }

    st.activeIndicators.push(inst);
    saveLocalState();
    renderIndicatorLegend();
    resizeCanvas();
  }

  function removeIndicatorInstance(uid) {
    st.activeIndicators = st.activeIndicators.filter(x => x.uid !== uid);
    saveLocalState();
    renderIndicatorLegend();
    resizeCanvas();
  }

  function toggleIndicatorVisibility(uid) {
    const ind = st.activeIndicators.find(x => x.uid === uid);
    if (!ind) return;
    ind.visible = ind.visible === false ? true : false;
    saveLocalState();
    renderIndicatorLegend();
    resizeCanvas();
  }

  // ---- Auto-Hide Disclaimer saat Tab Chart-Z Aktif ----
  function isChartTabActive() {
    const el = document.getElementById('pane-chart');
    if (!el) return false;
    return el.classList.contains('active') || (el.offsetParent !== null && getComputedStyle(el).display !== 'none');
  }

  function toggleChartDisclaimer(hide) {
    const root = document.getElementById('alu-ct-root');
    const allEls = document.querySelectorAll('div, p, footer, section, small');
    allEls.forEach(el => {
      if (root && root.contains(el)) return;
      if (el.querySelector('#pane-chart') || el.querySelector('nav')) return;
      const txt = (el.textContent || '').trim();
      if (txt.startsWith('DISCLAIMER:') && txt.length < 480) {
        if (hide) {
          if (el.dataset.aluPrevDisplay === undefined) {
            el.dataset.aluPrevDisplay = el.style.display || '';
          }
          el.style.display = 'none';
        } else if (el.dataset.aluPrevDisplay !== undefined) {
          el.style.display = el.dataset.aluPrevDisplay;
        }
      }
    });
  }

  function syncChartChromeState() {
    const active = isChartTabActive();
    toggleChartDisclaimer(active);
    if (active) resizeCanvas();
  }

  // ---- GitHub Drawings Sync (drawings.json) ----
  let saveTimer = null;
  async function loadDrawingsFromGitHub() {
    const email = getEmail();
    if (!email || typeof post !== 'function') return;
    st.syncStatus = 'LOADING...';
    try {
      const r = await post('/api/candles', { value: email, email, mode: 'drawings-get' });
      if (r && r.ok && r.data && r.data.bySymbol) {
        st.drawingsBySymbol = r.data.bySymbol;
        st.syncStatus = r.data.source === 'github' ? 'GH SYNCED ✓' : 'SAVED ✓';
      } else {
        st.syncStatus = 'LOCAL';
      }
    } catch (e) {
      st.syncStatus = 'OFFLINE';
    }
    renderCanvas();
  }

  function scheduleSaveDrawings() {
    st.syncStatus = 'SAVING...';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const email = getEmail();
      if (!email || typeof post !== 'function') return;
      try {
        const r = await post('/api/candles', {
          value: email,
          email,
          mode: 'drawings-save',
          bySymbol: st.drawingsBySymbol,
        });
        st.syncStatus = (r && r.ok) ? (r.data?.source === 'github' ? 'GH SAVED ✓' : 'SAVED ✓') : 'ERR SAVE';
      } catch (e) {
        st.syncStatus = 'ERR SAVE';
      }
    }, 1000);
  }

  function getDrawings() {
    if (!Array.isArray(st.drawingsBySymbol[st.symbol])) st.drawingsBySymbol[st.symbol] = [];
    return st.drawingsBySymbol[st.symbol];
  }

  // ---- Full Biquote Feed (FXOpen WS Disabled) + Smooth 60fps Tick Interpolation & 1s Live Polling ----
  let ws = null;
  let wsSubSym = '';
  let fallbackTimer = null;
  let smoothRaf = 0;

  function stopSmoothLoop() {
    if (smoothRaf) {
      cancelAnimationFrame(smoothRaf);
      smoothRaf = 0;
    }
  }

  function startSmoothLoop() {
    if (smoothRaf) return;
    const step = (now) => {
      smoothRaf = 0;
      if (!isChartTabActive() || !(st.targetBid > 0)) return;
      const dur = st.animDur || 280;
      const elapsed = Math.max(0, now - (st.animStartAt || now));
      const t = Math.min(1, elapsed / dur);
      const ease = 1 - Math.pow(1 - t, 3);
      st.bid = st.animFromBid + (st.targetBid - st.animFromBid) * ease;
      renderCanvas();
      if (t < 1) {
        smoothRaf = requestAnimationFrame(step);
      } else {
        st.bid = st.targetBid;
      }
    };
    smoothRaf = requestAnimationFrame(step);
  }

  function applyLiveTick(bid, ask, ts) {
    if (!(bid > 0)) return;
    if (ask > 0) st.ask = ask;
    const tfMs = TF_MS[st.tf] || 900e3;
    const tNow = ts || Date.now();
    const barStart = Math.floor(tNow / tfMs) * tfMs;

    if (st.candles.length) {
      const last = st.candles[st.candles.length - 1];
      if (last.t === barStart) {
        last.c = bid;
        if (bid > last.h) last.h = bid;
        if (bid < last.l) last.l = bid;
        last.v = (last.v || 1) + 1;
      } else if (barStart > last.t) {
        st.candles.push({ t: barStart, o: bid, h: bid, l: bid, c: bid, v: 1 });
        if (st.candles.length > 500) st.candles.shift();
      }
    } else {
      st.candles.push({ t: barStart, o: bid, h: bid, l: bid, c: bid, v: 1 });
      st.loadStatus = 'ok';
    }
    updatePriceHeader();
    if (st.bid > 0 && Math.abs(bid - st.bid) > 0 && isChartTabActive()) {
      st.animFromBid = st.bid;
      st.targetBid = bid;
      st.animStartAt = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      startSmoothLoop();
    } else {
      st.bid = bid;
      st.targetBid = bid;
      st.animFromBid = bid;
      if (isChartTabActive()) renderCanvas();
    }
  }

  // v-fix: guard candleReqSeq agar XAUUSD & XAGUSD tidak tercampur + kurangi delay candle
  let liveMiss = 0;
  let lastTailSync = 0;
  let candleReqSeq = 0;
  let loadingCandles = false;
  const candleMemCache = new Map();
  function cacheKey(sym, tf) { return `${normSym(sym)}|${String(tf || 'm15').toLowerCase()}`; }
  function prewarmAdjacentTfs(sym, activeTf) {
    const email = getEmail();
    if (!email || typeof post !== 'function') return;
    ['m1', 'm5', 'm15'].forEach((tf, idx) => {
      if (tf === activeTf) return;
      const k = cacheKey(sym, tf);
      const hit = candleMemCache.get(k);
      if (hit && Date.now() - hit.at < 30000) return;
      setTimeout(() => {
        if (normSym(st.symbol) !== normSym(sym)) return;
        post('/api/candles', {
          value: email, email, mode: 'candles', allowAnySymbol: true,
          provider: 'biquote', source: 'biquote', preferBiquote: true, disableFxOpen: true,
          symbol: sym, tf, limit: 220, nocache: false,
        }).then(r => {
          if (r && r.ok && r.data && Array.isArray(r.data.candles) && r.data.candles.length) {
            candleMemCache.set(k, { candles: r.data.candles, at: Date.now() });
          }
        }).catch(() => {});
      }, 350 * (idx + 1));
    });
  }

  function normSym(x) { return String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }

  async function refreshTailCandles() {
    const now = Date.now();
    if (now - lastTailSync < 4000) return;
    lastTailSync = now;
    const email = getEmail();
    if (!email || typeof post !== 'function') return;
    const reqSeq = candleReqSeq;
    const reqSym = st.symbol;
    const reqTf = st.tf;
    try {
      const r = await post('/api/candles', {
        value: email, email, mode: 'candles', allowAnySymbol: true,
        provider: 'biquote', source: 'biquote', preferBiquote: true, disableFxOpen: true,
        symbol: reqSym, tf: reqTf, limit: 30, nocache: true,
      });
      if (reqSeq !== candleReqSeq || reqSym !== st.symbol || reqTf !== st.tf) return;
      const rows = r && r.ok && r.data && Array.isArray(r.data.candles) ? r.data.candles : [];
      if (!rows.length) return;
      const byT = new Map(st.candles.map(c => [c.t, c]));
      rows.forEach(c => { if (c && c.t > 0 && c.c > 0) byT.set(c.t, c); });
      st.candles = Array.from(byT.values()).sort((a, b) => a.t - b.t).slice(-500);
      const last = st.candles[st.candles.length - 1];
      if (last) {
        st.bid = last.c;
        st.targetBid = last.c;
        st.animFromBid = last.c;
      }
      updatePriceHeader();
      if (isChartTabActive()) renderCanvas();
    } catch (e) {}
  }

  function startFallbackPoll() {
    clearInterval(fallbackTimer);
    let pollBusy = false;
    let pollStartedAt = 0;
    fallbackTimer = setInterval(async () => {
      if (!isChartTabActive()) return;
      const nowMs = Date.now();
      if (pollBusy) {
        if (nowMs - pollStartedAt > 6000) pollBusy = false;
        else return;
      }
      const email = getEmail();
      if (!email || typeof post !== 'function') return;
      pollBusy = true;
      pollStartedAt = nowMs;
      const reqSeq = candleReqSeq;
      const sym = st.symbol;
      try {
        const r = await post('/api/candles', {
          value: email, email, mode: 'live',
          provider: 'biquote', source: 'biquote', preferBiquote: true, disableFxOpen: true,
          symbols: [sym],
        });
        if (reqSeq !== candleReqSeq || sym !== st.symbol) return;
        const quotes = r && r.ok && r.data && Array.isArray(r.data.quotes) ? r.data.quotes : [];
        const q = quotes.find(x => normSym(x.symbol) === normSym(sym));
        if (q && Number(q.bid) > 0 && !(r.data && r.data.stale)) {
          liveMiss = 0;
          applyLiveTick(Number(q.bid), Number(q.ask), Date.now());
          if (st.wsStatus !== 'WS LIVE') st.wsStatus = 'REST LIVE';
        } else {
          liveMiss++;
          if (liveMiss === 2) console.warn('[Chart-Z] harga live kosong untuk', sym, '- status HTTP:', r && r.status, r && r.data);
          if (liveMiss >= 2) {
            st.wsStatus = 'LIVE OFF';
            await refreshTailCandles();
          }
        }
      } catch (e) {
        if (reqSeq !== candleReqSeq || sym !== st.symbol) return;
        liveMiss++;
        if (liveMiss >= 2) { st.wsStatus = 'LIVE OFF'; refreshTailCandles(); }
      } finally {
        pollBusy = false;
      }
    }, 1000);
  }

  function subscribeWsSymbol(sym) {
    if (!ws || ws.readyState !== 1) return;
    if (wsSubSym && wsSubSym !== sym) {
      ws.send(JSON.stringify({
        Id: 'unsub-' + Date.now(),
        Request: 'FeedUnsubscribe',
        Params: { Unsubscribe: [wsSubSym] },
      }));
    }
    wsSubSym = sym;
    ws.send(JSON.stringify({
      Id: 'sub-' + Date.now(),
      Request: 'FeedSubscribe',
      Params: { Subscribe: [{ Symbol: sym, BookDepth: 1 }] },
    }));
  }

  async function connectChartWs() {
    // FXOpen WebSocket dinonaktifkan — gunakan full Biquote REST live polling 1s
    if (ws) { try { ws.close(); } catch (e) {} ws = null; }
    wsSubSym = '';
    st.wsStatus = 'REST LIVE';
    return startFallbackPoll();
    /* legacy ws-auth disabled
    const email = getEmail();
    try {
      const r = await post('/api/candles', {
        value: email, email, mode: 'ws-auth',
        provider: 'biquote', source: 'biquote', preferBiquote: true, disableFxOpen: true,
      });
      if (!r || !r.ok || !r.data || !r.data.wsUrl) {
        st.wsStatus = 'REST LIVE';
        return startFallbackPoll();
      }
      if (ws) { try { ws.close(); } catch (e) {} }
      ws = new WebSocket(r.data.wsUrl);
      ws.onopen = () => {
        ws.send(JSON.stringify({
          Id: 'login-' + Date.now(),
          Request: 'Login',
          Params: {
            AuthType: 'HMAC',
            WebApiId: r.data.webApiId,
            WebApiKey: r.data.webApiKey,
            Timestamp: r.data.timestamp,
            Signature: r.data.signature,
          },
        }));
      };
      ws.onmessage = ev => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.Response === 'Login') {
            if (msg.Error) {
              st.wsStatus = 'REST LIVE';
              startFallbackPoll();
            } else {
              st.wsStatus = 'WS LIVE';
              clearInterval(fallbackTimer);
              subscribeWsSymbol(st.symbol);
            }
          } else if (msg.Response === 'FeedTick' && msg.Result) {
            const res = msg.Result;
            if (normSym(res.Symbol) === normSym(st.symbol) && res.BestBid && res.BestBid.Price) {
              applyLiveTick(Number(res.BestBid.Price), Number(res.BestAsk && res.BestAsk.Price), Number(res.Timestamp));
            }
          }
        } catch (e) {}
      };
      ws.onerror = () => {
        st.wsStatus = 'REST LIVE';
        startFallbackPoll();
      };
      ws.onclose = () => {
        if (st.wsStatus === 'WS LIVE') st.wsStatus = 'REST LIVE';
        startFallbackPoll();
      };
    } catch (e) {
      st.wsStatus = 'REST LIVE';
      startFallbackPoll();
    }
    */
  }

  async function loadCandles(silentBg = false) {
    const email = getEmail();
    if (!email || typeof post !== 'function') {
      if (!st.candles.length) { st.loadStatus = 'error'; renderCanvas(); }
      return;
    }
    const reqSeq = ++candleReqSeq;
    const reqSym = st.symbol;
    const reqTf = st.tf;
    loadingCandles = true;
    if (!silentBg && !st.candles.length) {
      st.loadStatus = 'loading';
      renderCanvas();
    }
    try {
      const r = await post('/api/candles', {
        value: email,
        email,
        mode: 'candles',
        allowAnySymbol: true,
        provider: 'biquote',
        source: 'biquote',
        preferBiquote: true,
        disableFxOpen: true,
        symbol: reqSym,
        tf: reqTf,
        limit: 240,
        nocache: true,
      });
      if (reqSeq !== candleReqSeq || reqSym !== st.symbol || reqTf !== st.tf) return;
      if (r && r.ok && r.data && Array.isArray(r.data.candles)) {
        st.candles = r.data.candles;
        if (st.candles.length) {
          st.loadStatus = 'ok';
          candleMemCache.set(cacheKey(reqSym, reqTf), { candles: st.candles.slice(), at: Date.now() });
          const lastC = st.candles[st.candles.length - 1].c;
          st.bid = lastC;
          st.targetBid = lastC;
          st.animFromBid = lastC;
          prewarmAdjacentTfs(reqSym, reqTf);
        } else {
          st.loadStatus = 'empty';
        }
        if (!silentBg) {
          st.rightOffset = 7;
          st.pricePanOffset = 0;
        }
        updatePriceHeader();
        renderCanvas();
      } else if (!st.candles.length) {
        st.loadStatus = 'error';
        renderCanvas();
      }
    } catch (e) {
      if (reqSeq === candleReqSeq && !st.candles.length) {
        st.loadStatus = 'error';
        renderCanvas();
      }
    } finally {
      if (reqSeq === candleReqSeq) loadingCandles = false;
    }
  }

  async function selectSymbol(sym) {
    candleReqSeq++;
    stopSmoothLoop();
    liveMiss = 0;
    lastTailSync = 0;
    st.symbol = sym;
    const cached = candleMemCache.get(cacheKey(sym, st.tf));
    st.candles = (cached && cached.candles.length) ? cached.candles.slice() : [];
    st.selectedId = null;
    st.draft = null;
    const lastCached = st.candles.length ? st.candles[st.candles.length - 1].c : 0;
    st.bid = lastCached;
    st.targetBid = lastCached;
    st.animFromBid = lastCached;
    st.ask = 0;
    st.loadStatus = st.candles.length ? 'ok' : 'loading';
    st.pricePanOffset = 0;
    st.priceScaleZoom = 1;
    saveLocalState();
    updatePriceHeader();
    updateSelectionToolbar();
    renderCanvas();
    await loadCandles(!!st.candles.length);
    subscribeWsSymbol(sym);
  }

  async function selectTf(tf) {
    candleReqSeq++;
    stopSmoothLoop();
    liveMiss = 0;
    lastTailSync = 0;
    st.tf = tf;
    const cached = candleMemCache.get(cacheKey(st.symbol, tf));
    st.candles = (cached && cached.candles.length) ? cached.candles.slice() : [];
    st.loadStatus = st.candles.length ? 'ok' : 'loading';
    if (st.candles.length) {
      const lastC = st.candles[st.candles.length - 1].c;
      st.bid = lastC;
      st.targetBid = lastC;
      st.animFromBid = lastC;
    }
    saveLocalState();
    updateTfButtons();
    renderCanvas();
    await loadCandles(!!st.candles.length);
  }

  // ---- Technical Indicators Math Engine ----
  function getBarVolume(c) {
    if (Number.isFinite(c.v) && c.v > 0) return c.v;
    const pip = meta().pip || 0.01;
    return Math.max(1, ((c.h - c.l) + Math.abs(c.c - c.o) * 0.5) / pip);
  }

  function getPriceSourceSeries(bars, source = 'close') {
    const src = String(source || 'close').toLowerCase();
    if (src === 'open') return bars.map(c => c.o);
    if (src === 'high') return bars.map(c => c.h);
    if (src === 'low') return bars.map(c => c.l);
    if (src === 'hl2') return bars.map(c => (c.h + c.l) / 2);
    if (src === 'hlc3') return bars.map(c => (c.h + c.l + c.c) / 3);
    return bars.map(c => c.c);
  }

  function buildDisplayBars(raw) {
    if (st.chartType !== 'heikin') return raw;
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i];
      const haC = (c.o + c.h + c.l + c.c) / 4;
      const haO = i === 0 ? (c.o + c.c) / 2 : (out[i - 1].o + out[i - 1].c) / 2;
      const haH = Math.max(c.h, haO, haC);
      const haL = Math.min(c.l, haO, haC);
      out.push({ t: c.t, o: haO, h: haH, l: haL, c: haC, v: c.v });
    }
    return out;
  }

  function calcSMA(vals, period) {
    const p = Math.max(1, Math.round(period || 20));
    const out = new Array(vals.length).fill(null);
    let sum = 0;
    for (let i = 0; i < vals.length; i++) {
      sum += vals[i];
      if (i >= p) sum -= vals[i - p];
      if (i >= p - 1) out[i] = sum / p;
    }
    return out;
  }

  function calcWMA(vals, period) {
    const p = Math.max(1, Math.round(period || 20));
    const out = new Array(vals.length).fill(null);
    const denom = (p * (p + 1)) / 2;
    for (let i = p - 1; i < vals.length; i++) {
      let sum = 0;
      for (let j = 0; j < p; j++) sum += vals[i - j] * (p - j);
      out[i] = sum / denom;
    }
    return out;
  }

  function calcEMA(vals, period) {
    const p = Math.max(1, Math.round(period || 20));
    const out = new Array(vals.length).fill(null);
    if (vals.length < p) return out;
    let sum = 0;
    for (let i = 0; i < p; i++) sum += vals[i];
    let prev = sum / p;
    out[p - 1] = prev;
    const k = 2 / (p + 1);
    for (let i = p; i < vals.length; i++) {
      prev = vals[i] * k + prev * (1 - k);
      out[i] = prev;
    }
    return out;
  }

  function calcBB(closes, period = 20, mult = 2) {
    const p = Math.max(2, Math.round(period || 20));
    const basis = calcSMA(closes, p);
    const upper = new Array(closes.length).fill(null);
    const lower = new Array(closes.length).fill(null);
    for (let i = p - 1; i < closes.length; i++) {
      const m = basis[i];
      let sq = 0;
      for (let j = 0; j < p; j++) {
        const d = closes[i - j] - m;
        sq += d * d;
      }
      const sd = Math.sqrt(sq / p);
      upper[i] = m + mult * sd;
      lower[i] = m - mult * sd;
    }
    return { basis, upper, lower };
  }

  function calcVWAP(bars) {
    const out = new Array(bars.length).fill(null);
    let cumPV = 0, cumV = 0, lastDay = -1;
    for (let i = 0; i < bars.length; i++) {
      const c = bars[i];
      const day = Math.floor(c.t / 86400000);
      if (day !== lastDay) { cumPV = 0; cumV = 0; lastDay = day; }
      const tp = (c.h + c.l + c.c) / 3;
      const v = getBarVolume(c);
      cumPV += tp * v;
      cumV += v;
      out[i] = cumV > 0 ? cumPV / cumV : tp;
    }
    return out;
  }

  function calcRSI(closes, period = 14) {
    const p = Math.max(2, Math.round(period || 14));
    const out = new Array(closes.length).fill(null);
    if (closes.length <= p) return out;
    let gainSum = 0, lossSum = 0;
    for (let i = 1; i <= p; i++) {
      const diff = closes[i] - closes[i - 1];
      if (diff >= 0) gainSum += diff;
      else lossSum -= diff;
    }
    let avgGain = gainSum / p;
    let avgLoss = lossSum / p;
    out[p] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    for (let i = p + 1; i < closes.length; i++) {
      const diff = closes[i] - closes[i - 1];
      const g = diff > 0 ? diff : 0;
      const l = diff < 0 ? -diff : 0;
      avgGain = (avgGain * (p - 1) + g) / p;
      avgLoss = (avgLoss * (p - 1) + l) / p;
      out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    }
    return out;
  }

  function calcStoch(bars, kPeriod = 14, smoothK = 3, dPeriod = 3) {
    const kp = Math.max(2, Math.round(kPeriod || 14));
    const sk = Math.max(1, Math.round(smoothK || 3));
    const dp = Math.max(1, Math.round(dPeriod || 3));
    const rawK = new Array(bars.length).fill(50);
    for (let i = 0; i < bars.length; i++) {
      const start = Math.max(0, i - kp + 1);
      let hh = -Infinity, ll = Infinity;
      for (let j = start; j <= i; j++) {
        if (bars[j].h > hh) hh = bars[j].h;
        if (bars[j].l < ll) ll = bars[j].l;
      }
      rawK[i] = hh === ll ? 50 : ((bars[i].c - ll) / (hh - ll)) * 100;
    }
    const kLine = calcSMA(rawK, sk);
    const dLine = calcSMA(kLine.map(v => v ?? 50), dp);
    for (let i = 0; i < kp - 1; i++) { kLine[i] = null; dLine[i] = null; }
    return { kLine, dLine };
  }

  function calcMACD(closes, fast = 12, slow = 26, sig = 9) {
    const f = Math.max(2, Math.round(fast || 12));
    const s = Math.max(f + 1, Math.round(slow || 26));
    const g = Math.max(2, Math.round(sig || 9));
    const emaFast = calcEMA(closes, f);
    const emaSlow = calcEMA(closes, s);
    const macdLine = closes.map((_, i) =>
      emaFast[i] != null && emaSlow[i] != null ? emaFast[i] - emaSlow[i] : null
    );
    const validMacd = macdLine.map(v => v ?? 0);
    const rawSig = calcEMA(validMacd, g);
    const sigLine = macdLine.map((v, i) => (v != null && i >= s + g - 2 ? rawSig[i] : null));
    const hist = macdLine.map((v, i) => (v != null && sigLine[i] != null ? v - sigLine[i] : null));
    return { macdLine, sigLine, hist };
  }

  // ---- Canvas Layout & Coordinate Helpers ----
  let canvas, ctx, width = 360, height = 460;
  const PAD_RIGHT = 68;
  const PAD_BOTTOM = 24;

  function getCustomActiveList() {
    const out = [];
    if (typeof window.__aluGetActiveCustomIndicators === 'function') {
      const arr = window.__aluGetActiveCustomIndicators();
      if (Array.isArray(arr)) out.push(...arr);
    }
    return out;
  }

  function getActiveSubIndicators() {
    const regSubs = st.activeIndicators.filter(x => x.visible !== false && (x.type === 'rsi' || x.type === 'stoch' || x.type === 'macd'));
    const custSubs = getCustomActiveList().filter(x => x.spec && x.spec.pane === 'sub').map(x => ({ uid: x.id, type: 'custom_sub', custom: x, color: (x.spec.lines && x.spec.lines[0] && x.spec.lines[0].color) || '#a855f7' }));
    return [...regSubs, ...custSubs];
  }

  function getLayoutMetrics() {
    const w = Math.max(100, width - PAD_RIGHT);
    const totalH = Math.max(120, height - PAD_BOTTOM);
    const subs = getActiveSubIndicators();
    const subH = subs.length ? Math.max(46, Math.min(72, Math.floor((totalH * 0.44) / subs.length))) : 0;
    const mainH = Math.max(90, totalH - subs.length * subH);
    return { w, totalH, mainH, subH, subs };
  }

  function getVisibleRange() {
    const { w } = getLayoutMetrics();
    const total = st.candles.length;
    if (!total) return { startIdx: 0, endIdx: 0, startFloat: 0, endFloat: 1, minP: 0, maxP: 1 };
    const visibleBars = Math.max(6, w / st.barWidth);
    const endFloat = total + st.rightOffset;
    const startFloat = endFloat - visibleBars;
    const startIdx = Math.max(0, Math.floor(startFloat));
    const endIdx = Math.min(total - 1, Math.ceil(endFloat));

    let minP = Infinity, maxP = -Infinity;
    for (let i = startIdx; i <= endIdx; i++) {
      const c = st.candles[i];
      if (!c) continue;
      if (c.l < minP) minP = c.l;
      if (c.h > maxP) maxP = c.h;
    }
    if (st.bid > 0) {
      if (st.bid < minP) minP = st.bid;
      if (st.bid > maxP) maxP = st.bid;
    }
    if (!Number.isFinite(minP) || minP === maxP) {
      minP = (st.bid || 1) * 0.999;
      maxP = (st.bid || 1) * 1.001;
    }
    const mid = (minP + maxP) / 2 + st.pricePanOffset;
    const half = ((maxP - minP) / 2) * 1.15 * st.priceScaleZoom;
    return { startIdx, endIdx, startFloat, endFloat, minP: mid - half, maxP: mid + half };
  }

  function indexToX(idx, vr) {
    const { w } = getLayoutMetrics();
    return ((idx - vr.startFloat) / (vr.endFloat - vr.startFloat)) * w;
  }

  function xToTime(x, vr) {
    const { w } = getLayoutMetrics();
    const idxFloat = vr.startFloat + (x / w) * (vr.endFloat - vr.startFloat);
    const tfMs = TF_MS[st.tf] || 900e3;
    if (!st.candles.length) return Date.now();
    const baseIdx = Math.max(0, Math.min(st.candles.length - 1, Math.floor(idxFloat)));
    const diffBars = idxFloat - baseIdx;
    return st.candles[baseIdx].t + diffBars * tfMs;
  }

  function timeToIndexFloat(t) {
    if (!st.candles.length) return 0;
    const tfMs = TF_MS[st.tf] || 900e3;
    const first = st.candles[0].t;
    const last = st.candles[st.candles.length - 1].t;
    if (t <= first) return (t - first) / tfMs;
    if (t >= last) return (st.candles.length - 1) + (t - last) / tfMs;
    let lo = 0, hi = st.candles.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (st.candles[mid].t <= t) lo = mid;
      else hi = mid - 1;
    }
    const c0 = st.candles[lo];
    const span = (lo + 1 < st.candles.length) ? (st.candles[lo + 1].t - c0.t) : tfMs;
    return lo + Math.max(0, Math.min(1, (t - c0.t) / (span || tfMs)));
  }

  function timeToX(t, vr) {
    return indexToX(timeToIndexFloat(t), vr);
  }

  function priceToY(p, vr) {
    const { mainH } = getLayoutMetrics();
    return mainH - ((p - vr.minP) / (vr.maxP - vr.minP)) * mainH;
  }

  function yToPrice(y, vr) {
    const { mainH } = getLayoutMetrics();
    return vr.minP + ((mainH - y) / mainH) * (vr.maxP - vr.minP);
  }

  function formatCandleCountdown() {
    const tfMs = TF_MS[st.tf] || 900e3;
    const remSec = Math.max(0, Math.floor((tfMs - (Date.now() % tfMs)) / 1000));
    const hh = Math.floor(remSec / 3600);
    const mm = Math.floor((remSec % 3600) / 60);
    const ss = remSec % 60;
    if (hh > 0) return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
    return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  }

  // ---- Drawing Tools Renderer ----
  function drawItem(d, vr, isSelected) {
    const { w, mainH } = getLayoutMetrics();
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, mainH);
    ctx.clip();

    const col = d.color || '#38bdf8';
    const lw = Number(d.lineWidth) || 1.5;
    const lStyle = d.lineStyle || (d.dashed ? 'dashed' : 'solid');
    const fSize = Number(d.fontSize) || 11;
    const showEndPrices = d.showEndpointPrices !== false;

    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = isSelected ? Math.max(lw + 0.6, 2) : lw;
    applyLineDash(lStyle, lw);

    if (d.type === 'hline' || d.type === 'hray') {
      const y = priceToY(d.p1, vr);
      const startX = d.type === 'hray' && d.t1 != null ? timeToX(d.t1, vr) : 0;
      ctx.beginPath();
      ctx.moveTo(startX, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      ctx.setLineDash([]);
      if (d.label) {
        ctx.font = `bold ${fSize}px sans-serif`;
        ctx.fillText(d.label, Math.max(8, startX + 6), y - 5);
      }
      ctx.fillRect(w + 2, y - 9, PAD_RIGHT - 4, 18);
      ctx.fillStyle = '#090d16';
      ctx.font = 'bold 10px monospace';
      ctx.fillText(fmtPrice(d.p1), w + 5, y + 3);
      if (isSelected) drawHandle(d.type === 'hray' ? startX : w * 0.5, y);
    } else if (d.type === 'vline' || d.type === 'cyclical') {
      const x = timeToX(d.t1, vr);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, mainH);
      ctx.stroke();
      if (d.type === 'cyclical') {
        const span = Math.max(24, Math.abs(timeToX(d.t2 || (d.t1 + (TF_MS[st.tf] || 900e3) * 8), vr) - x) || 48);
        for (let k = 1; k <= 5; k++) {
          ctx.beginPath();
          ctx.moveTo(x + span * k, 0);
          ctx.lineTo(x + span * k, mainH);
          ctx.stroke();
        }
      }
      ctx.setLineDash([]);
      if (d.label) {
        ctx.font = `bold ${fSize}px sans-serif`;
        ctx.fillText(d.label, x + 5, 16);
      }
      if (isSelected) drawHandle(x, mainH * 0.5);
    } else if (d.type === 'crossline') {
      const x = timeToX(d.t1, vr), y = priceToY(d.p1, vr);
      ctx.beginPath();
      ctx.moveTo(0, y); ctx.lineTo(w, y);
      ctx.moveTo(x, 0); ctx.lineTo(x, mainH);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillRect(w + 2, y - 9, PAD_RIGHT - 4, 18);
      ctx.fillStyle = '#090d16';
      ctx.font = 'bold 10px monospace';
      ctx.fillText(fmtPrice(d.p1), w + 5, y + 3);
      if (isSelected) drawHandle(x, y);
    } else if (['brush', 'highlighter', 'path', 'polyline'].includes(d.type)) {
      const pts = Array.isArray(d.points) && d.points.length >= 2
        ? d.points
        : [{ t: d.t1, p: d.p1 }, { t: (d.t1 + d.t2) / 2, p: d.p2 }, { t: d.t2, p: (d.p1 + d.p2) / 2 }];
      ctx.save();
      if (d.type === 'highlighter') {
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = Math.max(10, lw * 5);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
      } else {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
      }
      ctx.beginPath();
      pts.forEach((pt, idx) => {
        const px = timeToX(pt.t, vr), py = priceToY(pt.p, vr);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();
      ctx.setLineDash([]);
      if (d.type === 'path' && pts.length >= 2) {
        const pA = pts[pts.length - 2], pB = pts[pts.length - 1];
        const ax1 = timeToX(pA.t, vr), ay1 = priceToY(pA.p, vr);
        const ax2 = timeToX(pB.t, vr), ay2 = priceToY(pB.p, vr);
        const ang = Math.atan2(ay2 - ay1, ax2 - ax1);
        const headLen = Math.max(9, lw * 3.8);
        ctx.beginPath();
        ctx.moveTo(ax2, ay2);
        ctx.lineTo(ax2 - headLen * Math.cos(ang - 0.4), ay2 - headLen * Math.sin(ang - 0.4));
        ctx.lineTo(ax2 - headLen * Math.cos(ang + 0.4), ay2 - headLen * Math.sin(ang + 0.4));
        ctx.closePath();
        ctx.fill();
      }
      if (isSelected) {
        drawHandle(timeToX(pts[0].t, vr), priceToY(pts[0].p, vr));
        drawHandle(timeToX(pts[pts.length - 1].t, vr), priceToY(pts[pts.length - 1].p, vr));
      }
    } else if (['trend', 'ray', 'extline', 'infoline', 'angle', 'arrow', 'arrowmarker', 'curve', 'doublecurve', 'sineline'].includes(d.type)) {
      const anchorX1 = timeToX(d.t1, vr), anchorY1 = priceToY(d.p1, vr);
      const anchorX2 = timeToX(d.t2, vr), anchorY2 = priceToY(d.p2, vr);
      let drawX2 = anchorX2, drawY2 = anchorY2;

      if (d.type === 'curve') {
        const cx = (anchorX1 + anchorX2) / 2;
        const cy = Math.min(anchorY1, anchorY2) - Math.max(24, Math.abs(anchorY2 - anchorY1) * 0.45);
        ctx.beginPath();
        ctx.moveTo(anchorX1, anchorY1);
        ctx.quadraticCurveTo(cx, cy, anchorX2, anchorY2);
        ctx.stroke();
      } else if (d.type === 'doublecurve') {
        const dx = anchorX2 - anchorX1;
        ctx.beginPath();
        ctx.moveTo(anchorX1, anchorY1);
        ctx.bezierCurveTo(anchorX1 + dx * 0.5, anchorY1, anchorX1 + dx * 0.5, anchorY2, anchorX2, anchorY2);
        ctx.stroke();
      } else if (d.type === 'sineline') {
        const steps = 48;
        const midY = (anchorY1 + anchorY2) / 2;
        const amp = Math.max(12, Math.abs(anchorY2 - anchorY1) / 2);
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const frac = i / steps;
          const sx = anchorX1 + (anchorX2 - anchorX1) * frac;
          const sy = midY - Math.sin(frac * Math.PI * 2) * amp;
          if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
      } else if ((d.type === 'ray' || d.type === 'extline') && Math.abs(anchorX2 - anchorX1) > 1) {
        const slope = (anchorY2 - anchorY1) / (anchorX2 - anchorX1);
        if (d.type === 'extline') {
          ctx.beginPath();
          ctx.moveTo(0, anchorY1 + slope * (0 - anchorX1));
          ctx.lineTo(w, anchorY1 + slope * (w - anchorX1));
          ctx.stroke();
        } else {
          const targetX = anchorX2 > anchorX1 ? w : 0;
          drawY2 = anchorY1 + slope * (targetX - anchorX1);
          drawX2 = targetX;
          ctx.beginPath();
          ctx.moveTo(anchorX1, anchorY1);
          ctx.lineTo(drawX2, drawY2);
          ctx.stroke();
        }
      } else {
        ctx.beginPath();
        ctx.moveTo(anchorX1, anchorY1);
        ctx.lineTo(anchorX2, anchorY2);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      if (d.type === 'arrow' || d.type === 'arrowmarker') {
        const ang = Math.atan2(anchorY2 - anchorY1, anchorX2 - anchorX1);
        const headLen = Math.max(10, lw * 4);
        ctx.beginPath();
        ctx.moveTo(anchorX2, anchorY2);
        ctx.lineTo(anchorX2 - headLen * Math.cos(ang - 0.4), anchorY2 - headLen * Math.sin(ang - 0.4));
        ctx.lineTo(anchorX2 - headLen * Math.cos(ang + 0.4), anchorY2 - headLen * Math.sin(ang + 0.4));
        ctx.closePath();
        ctx.fill();
      } else if (d.type === 'infoline') {
        const pipDiff = Math.round((d.p2 - d.p1) / getPipUnit());
        const barsDiff = Math.round(timeToIndexFloat(d.t2) - timeToIndexFloat(d.t1));
        const infoTxt = `${pipDiff >= 0 ? '+' : ''}${pipDiff} pips (${barsDiff} bar)`;
        ctx.font = `bold ${fSize}px monospace`;
        ctx.fillText(infoTxt, (anchorX1 + anchorX2) / 2, (anchorY1 + anchorY2) / 2 - 6);
      } else if (d.type === 'angle') {
        const deg = (-Math.atan2(anchorY2 - anchorY1, anchorX2 - anchorX1) * 180 / Math.PI).toFixed(1);
        ctx.beginPath();
        ctx.moveTo(anchorX1, anchorY1);
        ctx.lineTo(anchorX1 + 42, anchorY1);
        ctx.stroke();
        ctx.font = `bold ${fSize}px monospace`;
        ctx.fillText(`${deg}°`, anchorX1 + 14, anchorY1 - 6);
      } else if (d.label) {
        ctx.font = `bold ${fSize}px sans-serif`;
        ctx.fillText(d.label, (anchorX1 + anchorX2) / 2, (anchorY1 + anchorY2) / 2 - 6);
      }

      if (showEndPrices && !['curve', 'doublecurve', 'sineline'].includes(d.type)) {
        const leftIs1 = anchorX1 <= anchorX2;
        drawEndpointPriceTag(anchorX1, anchorY1, d.p1, col, leftIs1 ? 'left' : 'right', w, mainH);
        drawEndpointPriceTag(anchorX2, anchorY2, d.p2, col, leftIs1 ? 'right' : 'left', w, mainH);
      }

      if (isSelected) {
        drawHandle(anchorX1, anchorY1);
        drawHandle(anchorX2, anchorY2);
      }
    } else if (['channel', 'disjoint', 'flattop', 'fibchannel'].includes(d.type)) {
      const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
      const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
      const offsetY = d.chOffsetY != null ? d.chOffsetY : -38;
      const y1b = d.type === 'flattop' ? y1 + offsetY : d.type === 'disjoint' ? y1 - offsetY : y1 + offsetY;
      const y2b = d.type === 'flattop' ? y1 + offsetY : d.type === 'disjoint' ? y2 + offsetY : y2 + offsetY;
      ctx.save();
      ctx.globalAlpha = 0.14;
      ctx.beginPath();
      ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
      ctx.lineTo(x2, y2b); ctx.lineTo(x1, y1b);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.beginPath();
      ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
      ctx.moveTo(x1, y1b); ctx.lineTo(x2, y2b);
      ctx.stroke();

      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(x1, (y1 + y1b) / 2); ctx.lineTo(x2, (y2 + y2b) / 2);
      ctx.stroke();
      ctx.restore();

      if (isSelected) { drawHandle(x1, y1); drawHandle(x2, y2); }
    } else if (['pitchfork', 'schiff_pitchfork', 'mod_schiff_pitchfork', 'inside_pitchfork', 'pitchfan'].includes(d.type)) {
      const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
      const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
      const dx = Math.max(40, x2 - x1);
      const dy = y2 - y1;
      const originX = d.type === 'schiff_pitchfork' ? x1 : d.type === 'mod_schiff_pitchfork' ? (x1 + x2) / 2 : x1;
      const originY = d.type === 'schiff_pitchfork' ? (y1 + y2) / 2 : d.type === 'mod_schiff_pitchfork' ? (y1 + y2) / 2 : y1;
      const midX = x2, midY = y2;
      const slope = (midY - originY) / (Math.max(12, midX - originX));
      const extX = Math.max(w, midX + dx);
      const spread = Math.max(26, Math.abs(dy) * 0.65 || 34);

      ctx.beginPath();
      ctx.moveTo(originX, originY);
      ctx.lineTo(extX, originY + slope * (extX - originX));
      ctx.moveTo(midX, midY - spread);
      ctx.lineTo(extX, (midY - spread) + slope * (extX - midX));
      ctx.moveTo(midX, midY + spread);
      ctx.lineTo(extX, (midY + spread) + slope * (extX - midX));
      ctx.moveTo(midX, midY - spread);
      ctx.lineTo(midX, midY + spread);
      ctx.stroke();
      if (isSelected) { drawHandle(x1, y1); drawHandle(x2, y2); }
    } else if (d.type === 'regchannel') {
      const i1 = Math.max(0, Math.min(st.candles.length - 1, Math.round(timeToIndexFloat(d.t1))));
      const i2 = Math.max(0, Math.min(st.candles.length - 1, Math.round(timeToIndexFloat(d.t2))));
      const startI = Math.min(i1, i2);
      const endI = Math.max(i1, i2);
      const n = endI - startI + 1;
      if (n >= 2 && st.candles.length) {
        let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
        for (let k = 0; k < n; k++) {
          const yVal = st.candles[startI + k].c;
          sumX += k; sumY += yVal; sumXY += k * yVal; sumXX += k * k;
        }
        const denom = n * sumXX - sumX * sumX || 1;
        const slope = (n * sumXY - sumX * sumY) / denom;
        const intercept = (sumY - slope * sumX) / n;
        let sqErr = 0;
        for (let k = 0; k < n; k++) {
          const err = st.candles[startI + k].c - (intercept + slope * k);
          sqErr += err * err;
        }
        const std = Math.sqrt(sqErr / n);
        const mult = d.devMult || 2;
        const pStart = intercept, pEnd = intercept + slope * (n - 1);
        const xStart = indexToX(startI, vr), xEnd = indexToX(endI, vr);
        const yMid1 = priceToY(pStart, vr), yMid2 = priceToY(pEnd, vr);
        const yUp1 = priceToY(pStart + mult * std, vr), yUp2 = priceToY(pEnd + mult * std, vr);
        const yDn1 = priceToY(pStart - mult * std, vr), yDn2 = priceToY(pEnd - mult * std, vr);

        ctx.save();
        ctx.globalAlpha = 0.14;
        ctx.beginPath();
        ctx.moveTo(xStart, yUp1); ctx.lineTo(xEnd, yUp2);
        ctx.lineTo(xEnd, yDn2); ctx.lineTo(xStart, yDn1);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.beginPath();
        ctx.moveTo(xStart, yUp1); ctx.lineTo(xEnd, yUp2);
        ctx.moveTo(xStart, yDn1); ctx.lineTo(xEnd, yDn2);
        ctx.stroke();
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(xStart, yMid1); ctx.lineTo(xEnd, yMid2);
        ctx.stroke();
        ctx.restore();

        if (isSelected) { drawHandle(xStart, yMid1); drawHandle(xEnd, yMid2); }
      }
    } else if (d.type === 'anchored_vwap') {
      const startI = Math.max(0, Math.min(st.candles.length - 1, Math.round(timeToIndexFloat(d.t1))));
      if (st.candles.length > startI) {
        let cumPV = 0, cumV = 0;
        ctx.beginPath();
        let started = false;
        for (let i = startI; i < st.candles.length; i++) {
          const c = st.candles[i];
          const tp = (c.h + c.l + c.c) / 3;
          const v = getBarVolume(c) || 1;
          cumPV += tp * v;
          cumV += v;
          const vx = indexToX(i, vr);
          const vy = priceToY(cumPV / cumV, vr);
          if (!started) { ctx.moveTo(vx, vy); started = true; }
          else ctx.lineTo(vx, vy);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        const ax = indexToX(startI, vr), ay = priceToY((st.candles[startI].h + st.candles[startI].l + st.candles[startI].c) / 3, vr);
        ctx.beginPath(); ctx.arc(ax, ay, 4, 0, Math.PI * 2); ctx.fill();
        if (isSelected) drawHandle(ax, ay);
      }
    } else if (d.type === 'vp' || d.type === 'anchored_vp') {
      const i1 = Math.max(0, Math.min(st.candles.length - 1, Math.round(timeToIndexFloat(d.t1))));
      const i2 = d.type === 'anchored_vp'
        ? st.candles.length - 1
        : Math.max(0, Math.min(st.candles.length - 1, Math.round(timeToIndexFloat(d.t2))));
      const startI = Math.min(i1, i2), endI = Math.max(i1, i2);
      const xLeft = indexToX(startI, vr);
      const xRight = Math.max(xLeft + 45, indexToX(endI, vr));
      const boxW = xRight - xLeft;

      let hi = -Infinity, lo = Infinity;
      for (let i = startI; i <= endI; i++) {
        if (st.candles[i].h > hi) hi = st.candles[i].h;
        if (st.candles[i].l < lo) lo = st.candles[i].l;
      }
      if (Number.isFinite(hi) && hi > lo) {
        const rows = 24;
        const bins = new Array(rows).fill(0);
        const step = (hi - lo) / rows;
        for (let i = startI; i <= endI; i++) {
          const c = st.candles[i], v = getBarVolume(c);
          const b0 = Math.max(0, Math.floor((c.l - lo) / step));
          const b1 = Math.min(rows - 1, Math.floor((c.h - lo) / step));
          const share = v / (b1 - b0 + 1);
          for (let b = b0; b <= b1; b++) bins[b] += share;
        }
        let maxBin = 0, pocIdx = 0;
        bins.forEach((val, idx) => { if (val > maxBin) { maxBin = val; pocIdx = idx; } });

        const yTop = priceToY(hi, vr), yBot = priceToY(lo, vr);
        ctx.save();
        ctx.strokeStyle = 'rgba(148,163,184,0.35)';
        ctx.strokeRect(xLeft, yTop, boxW, yBot - yTop);
        for (let b = 0; b < rows; b++) {
          const p0 = lo + b * step, p1 = p0 + step;
          const y0 = priceToY(p1, vr), y1 = priceToY(p0, vr);
          const barLen = maxBin > 0 ? (bins[b] / maxBin) * (boxW * 0.85) : 0;
          ctx.fillStyle = b === pocIdx ? 'rgba(251, 191, 36, 0.85)' : 'rgba(56, 189, 248, 0.38)';
          ctx.fillRect(xLeft + 1, y0 + 0.5, barLen, Math.max(1.5, y1 - y0 - 1));
        }
        const pocPrice = lo + (pocIdx + 0.5) * step;
        const yPoc = priceToY(pocPrice, vr);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(xLeft, yPoc); ctx.lineTo(xRight, yPoc); ctx.stroke();
        ctx.fillStyle = '#fbbf24';
        ctx.font = `bold ${fSize}px monospace`;
        ctx.fillText(`${d.label || 'VP'} POC: ${fmtPrice(pocPrice)}`, xLeft + 4, yTop - 4);
        ctx.restore();
        if (isSelected) { drawHandle(xLeft, (yTop + yBot) / 2); drawHandle(xRight, (yTop + yBot) / 2); }
      }
    } else if (['barpattern', 'ghostfeed'].includes(d.type)) {
      const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
      const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
      const count = 8;
      const stepX = (x2 - x1) / count;
      const stepY = (y2 - y1) / count;
      ctx.save();
      ctx.globalAlpha = 0.72;
      for (let k = 0; k < count; k++) {
        const bx = x1 + stepX * k;
        const wave = Math.sin(k * 1.4) * 10;
        const by = y1 + stepY * k + wave;
        const bh = 12 + (k % 3) * 5;
        ctx.fillStyle = stepY < 0 ? '#10b981' : '#ef4444';
        ctx.fillRect(bx - 2.5, by - bh / 2, 5, bh);
        ctx.beginPath(); ctx.moveTo(bx, by - bh * 0.8); ctx.lineTo(bx, by + bh * 0.8); ctx.stroke();
      }
      ctx.restore();
      if (isSelected) { drawHandle(x1, y1); drawHandle(x2, y2); }
    } else if (['box', 'rotrect', 'gannbox', 'gannbox_fixed', 'gannsquare', 'pricerange', 'daterange', 'datepricerange'].includes(d.type)) {
      const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
      const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
      const rx = Math.min(x1, x2), ry = Math.min(y1, y2);
      const rw = Math.abs(x2 - x1), rh = Math.abs(y2 - y1);

      if (d.type === 'rotrect') {
        const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const len = Math.hypot(x2 - x1, y2 - y1);
        const h = Math.max(24, len * 0.35);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ang);
        ctx.globalAlpha = 0.18;
        ctx.fillRect(-len / 2, -h / 2, len, h);
        ctx.globalAlpha = 1;
        ctx.strokeRect(-len / 2, -h / 2, len, h);
        ctx.restore();
      } else {
        ctx.save();
        ctx.globalAlpha = 0.18;
        ctx.fillRect(rx, ry, rw, rh);
        ctx.restore();
        ctx.strokeRect(rx, ry, rw, rh);
      }
      ctx.setLineDash([]);

      if (['gannbox', 'gannbox_fixed', 'gannsquare'].includes(d.type)) {
        ctx.beginPath();
        ctx.moveTo(rx, ry); ctx.lineTo(rx + rw, ry + rh);
        ctx.moveTo(rx, ry + rh); ctx.lineTo(rx + rw, ry);
        ctx.moveTo(rx + rw / 2, ry); ctx.lineTo(rx + rw / 2, ry + rh);
        ctx.moveTo(rx, ry + rh / 2); ctx.lineTo(rx + rw, ry + rh / 2);
        if (d.type === 'gannsquare') {
          ctx.moveTo(rx, ry + rh); ctx.lineTo(rx + rw * 0.5, ry);
          ctx.moveTo(rx, ry + rh); ctx.lineTo(rx + rw, ry + rh * 0.5);
        }
        ctx.stroke();
      } else if (d.type === 'pricerange' || d.type === 'datepricerange' || d.type === 'daterange') {
        const pipDiff = Math.round((d.p2 - d.p1) / getPipUnit());
        const barsDiff = Math.round(Math.abs(timeToIndexFloat(d.t2) - timeToIndexFloat(d.t1)));
        const txt = d.type === 'daterange' ? `${barsDiff} bar`
          : d.type === 'pricerange' ? `${pipDiff >= 0 ? '+' : ''}${pipDiff} pips`
          : `${pipDiff >= 0 ? '+' : ''}${pipDiff}p • ${barsDiff}b`;
        ctx.font = `bold ${fSize}px monospace`;
        ctx.fillText(txt, rx + 5, ry + fSize + 3);
      } else if (d.label) {
        ctx.font = `bold ${fSize}px sans-serif`;
        ctx.fillText(d.label, rx + 5, ry + fSize + 3);
      }
      if (isSelected) { drawHandle(x1, y1); drawHandle(x2, y2); }
    } else if (['circle', 'ellipse', 'fibcircle', 'fibspiral', 'fibarc', 'arc', 'sector', 'timecycles'].includes(d.type)) {
      const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
      const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
      const rx = Math.abs(x2 - x1) / 2 || 22;
      const ry = (d.type === 'circle' || d.type === 'fibcircle') ? rx : (Math.abs(y2 - y1) / 2 || 22);
      const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;

      if (d.type === 'fibcircle') {
        [0.382, 0.618, 1].forEach(r => {
          ctx.beginPath(); ctx.arc(cx, cy, rx * r, 0, Math.PI * 2); ctx.stroke();
        });
      } else if (d.type === 'fibspiral') {
        ctx.beginPath();
        for (let a = 0; a < Math.PI * 5; a += 0.15) {
          const rad = (rx / (Math.PI * 5)) * a;
          const sx = cx + Math.cos(a) * rad, sy = cy + Math.sin(a) * rad;
          if (a === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
      } else if (d.type === 'fibarc' || d.type === 'arc') {
        const rad = Math.max(18, Math.hypot(x2 - x1, y2 - y1));
        if (d.type === 'fibarc') {
          [0.382, 0.5, 0.618].forEach(r => {
            ctx.beginPath(); ctx.arc(x1, y1, rad * r, 0, Math.PI); ctx.stroke();
          });
        } else {
          ctx.beginPath(); ctx.arc(cx, cy, Math.max(rx, ry), Math.PI, Math.PI * 2); ctx.stroke();
        }
      } else if (d.type === 'sector') {
        const rad = Math.max(22, Math.hypot(x2 - x1, y2 - y1));
        ctx.save(); ctx.globalAlpha = 0.16;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.arc(x1, y1, rad, -Math.PI / 2, 0); ctx.closePath(); ctx.fill();
        ctx.restore();
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.arc(x1, y1, rad, -Math.PI / 2, 0); ctx.closePath(); ctx.stroke();
      } else if (d.type === 'timecycles') {
        const stepX = Math.max(20, Math.abs(x2 - x1) || 32);
        for (let k = 0; k < 5; k++) {
          ctx.beginPath();
          ctx.arc(x1 + stepX * k + stepX / 2, y1, stepX / 2, Math.PI, Math.PI * 2);
          ctx.stroke();
        }
      } else {
        ctx.save();
        ctx.globalAlpha = 0.14;
        ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
      }
      if (isSelected) { drawHandle(x1, y1); drawHandle(x2, y2); }
    } else if (['triangle', 'triangle_pat', 'xabcd', 'cypher', 'hns', 'abcd', 'threedrives', 'elliott15', 'elliottabc', 'elliottabcde', 'elliottwxy', 'elliottwxyxz'].includes(d.type)) {
      const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
      const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
      const dx = x2 - x1, dy = y2 - y1;
      let pts = [];
      let tags = [];
      if (d.type === 'triangle' || d.type === 'triangle_pat') {
        pts = [[x1, y1], [(x1 + x2) / 2, y2], [x2, y1]];
      } else if (d.type === 'xabcd' || d.type === 'cypher') {
        pts = [[x1, y1], [x1 + dx * 0.25, y2], [x1 + dx * 0.5, y1 + dy * 0.45], [x1 + dx * 0.75, y2 + dy * 0.1], [x2, y1 + dy * 0.35]];
        tags = ['X', 'A', 'B', 'C', 'D'];
      } else if (d.type === 'hns') {
        pts = [[x1, y1], [x1 + dx * 0.18, y1 + dy * 0.55], [x1 + dx * 0.32, y1 + dy * 0.15], [x1 + dx * 0.5, y2], [x1 + dx * 0.68, y1 + dy * 0.15], [x1 + dx * 0.82, y1 + dy * 0.55], [x2, y1]];
        tags = ['', 'LS', '', 'H', '', 'RS', ''];
      } else if (d.type === 'abcd') {
        pts = [[x1, y1], [x1 + dx * 0.35, y2], [x1 + dx * 0.65, y1 + dy * 0.45], [x2, y2 + dy * 0.1]];
        tags = ['A', 'B', 'C', 'D'];
      } else if (d.type === 'threedrives') {
        pts = [[x1, y1], [x1 + dx * 0.2, y1 + dy * 0.5], [x1 + dx * 0.35, y1 + dy * 0.2], [x1 + dx * 0.55, y1 + dy * 0.75], [x1 + dx * 0.72, y1 + dy * 0.4], [x2, y2]];
        tags = ['0', '1', '', '2', '', '3'];
      } else if (d.type === 'elliott15' || d.type === 'elliottabcde') {
        pts = [[x1, y1], [x1 + dx * 0.2, y1 + dy * 0.45], [x1 + dx * 0.35, y1 + dy * 0.2], [x1 + dx * 0.6, y1 + dy * 0.85], [x1 + dx * 0.78, y1 + dy * 0.55], [x2, y2]];
        tags = d.type === 'elliott15' ? ['0', '1', '2', '3', '4', '5'] : ['0', 'A', 'B', 'C', 'D', 'E'];
      } else if (d.type === 'elliottabc' || d.type === 'elliottwxy') {
        pts = [[x1, y1], [x1 + dx * 0.35, y2], [x1 + dx * 0.65, y1 + dy * 0.4], [x2, y2 + dy * 0.15]];
        tags = d.type === 'elliottabc' ? ['0', 'A', 'B', 'C'] : ['0', 'W', 'X', 'Y'];
      } else {
        pts = [[x1, y1], [x1 + dx * 0.2, y1 + dy * 0.5], [x1 + dx * 0.36, y1 + dy * 0.2], [x1 + dx * 0.55, y1 + dy * 0.7], [x1 + dx * 0.72, y1 + dy * 0.4], [x2, y2]];
        tags = ['0', 'W', 'X', 'Y', 'X', 'Z'];
      }

      ctx.beginPath();
      pts.forEach((p, idx) => { if (idx === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); });
      if (d.type === 'triangle' || d.type === 'triangle_pat') ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = `bold ${Math.max(10, fSize - 1)}px sans-serif`;
      pts.forEach((p, idx) => {
        if (tags[idx]) ctx.fillText(tags[idx], p[0] - 4, p[1] - 6);
      });
      if (d.label) ctx.fillText(d.label, (x1 + x2) / 2, Math.min(y1, y2) - 8);
      if (isSelected) { drawHandle(x1, y1); drawHandle(x2, y2); }
    } else if (['fib', 'fibext', 'fibfan', 'fibtz', 'fibtrendtime', 'fibwedge', 'gannfan'].includes(d.type)) {
      const x1 = timeToX(d.t1, vr), x2 = timeToX(d.t2, vr);
      const y1 = priceToY(d.p1, vr), y2 = priceToY(d.p2, vr);
      if (d.type === 'fibtz' || d.type === 'fibtrendtime') {
        const baseDx = Math.max(16, Math.abs(x2 - x1) || 24);
        const dir = x2 >= x1 ? 1 : -1;
        [0, 1, 2, 3, 5, 8, 13].forEach(f => {
          const fx = x1 + dir * baseDx * f;
          ctx.beginPath(); ctx.moveTo(fx, 0); ctx.lineTo(fx, mainH); ctx.stroke();
          ctx.fillText(String(f), fx + 3, 14);
        });
      } else if (d.type === 'fibfan' || d.type === 'gannfan' || d.type === 'fibwedge') {
        const ratios = d.type === 'gannfan' ? [0.25, 0.5, 1, 2, 4] : [0.382, 0.5, 0.618, 0.786, 1];
        const dx = Math.max(60, x2 - x1);
        ratios.forEach(r => {
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 + dx * 1.4, y1 + (y2 - y1) * r * 1.4); ctx.stroke();
        });
      } else {
        const left = Math.min(x1, x2), right = Math.max(x1, x2, left + 85);
        const fibLevels = Array.isArray(d.fibLevels) && d.fibLevels.length
          ? d.fibLevels
          : defaultFibLevels;

        ctx.font = `bold ${Math.max(9.5, fSize - 1)}px monospace`;
        for (const lvObj of fibLevels) {
          if (lvObj.enabled === false) continue;
          const lv = Number(lvObj.ratio);
          const lvCol = lvObj.color || col;
          const p = d.p1 + (d.p2 - d.p1) * lv;
          const y = priceToY(p, vr);

          ctx.save();
          ctx.strokeStyle = lvCol;
          ctx.fillStyle = lvCol;
          ctx.lineWidth = lw;
          ctx.globalAlpha = (lv === 0.5 || lv === 0.6 || lv === 0.618 || lv === 0.786) ? 0.98 : 0.68;
          if (d.lineStyle) {
            applyLineDash(d.lineStyle, lw);
          } else {
            ctx.setLineDash(lv === 0 || lv === 1 ? [] : [4, 3]);
          }
          ctx.beginPath();
          ctx.moveTo(left, y);
          ctx.lineTo(right, y);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillText(`${lv.toFixed(lv % 0.01 === 0 ? 2 : 3)} (${fmtPrice(p)})`, left + 4, y - 3);
          ctx.restore();
        }
        ctx.globalAlpha = 1;
        ctx.setLineDash([]);
        if (d.label) {
          ctx.font = `bold ${fSize}px sans-serif`;
          ctx.fillText(d.label, left + 4, priceToY(Math.max(d.p1, d.p2), vr) - 14);
        }
      }
      if (isSelected) {
        drawHandle(x1, y1);
        drawHandle(x2, y2);
      }
    } else if (d.type === 'long' || d.type === 'short' || d.type === 'forecast') {
      const isShort = d.type === 'short';
      const x1 = timeToX(d.t1, vr), x2 = timeToX(d.t2, vr);
      const left = Math.min(x1, x2);
      const right = Math.max(x1, x2, left + 95);
      const rw = right - left;
      const midX = (left + right) / 2;

      const entry = d.p1;
      const tp = d.p2;
      const pipUnit = getPipUnit();
      const defaultRisk = Math.max(Math.abs(tp - entry) * 0.5, pipUnit * 20);
      if (d.sl == null) {
        d.sl = !isShort ? entry - defaultRisk : entry + defaultRisk;
      }
      const sl = d.sl;

      const yEntry = priceToY(entry, vr);
      const yTp = priceToY(tp, vr);
      const ySl = priceToY(sl, vr);

      const tpPips = Math.round(Math.abs(tp - entry) / pipUnit);
      const slPips = Math.round(Math.abs(sl - entry) / pipUnit);
      const rr = slPips > 0 ? (tpPips / slPips).toFixed(2) : '0.00';

      ctx.save();
      ctx.setLineDash([]);

      // Zona Profit (Hijau)
      ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
      ctx.fillRect(left, Math.min(yEntry, yTp), rw, Math.abs(yTp - yEntry));
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.8)';
      ctx.strokeRect(left, Math.min(yEntry, yTp), rw, Math.abs(yTp - yEntry));

      // Zona Stop Loss (Merah)
      ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
      ctx.fillRect(left, Math.min(yEntry, ySl), rw, Math.abs(ySl - yEntry));
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.8)';
      ctx.strokeRect(left, Math.min(yEntry, ySl), rw, Math.abs(ySl - yEntry));

      ctx.textAlign = 'right';
      ctx.font = 'bold 9.5px monospace';

      ctx.fillStyle = '#34d399';
      ctx.fillText(`TP: +${tpPips}p (1:${rr})`, right - 5, !isShort ? yTp + 12 : yTp - 5);

      ctx.fillStyle = '#f87171';
      ctx.fillText(`SL: -${slPips}p`, right - 5, !isShort ? ySl - 5 : ySl + 12);

      const sideLbl = d.label ? d.label : (!isShort ? 'BUY' : 'SELL');
      ctx.font = `bold ${Math.max(10, fSize - 1)}px monospace`;
      const bw = ctx.measureText(sideLbl).width + 12;
      const bh = 18;
      const bx = right - bw - 4;
      const by = yEntry - bh / 2;

      ctx.fillStyle = !isShort ? 'rgba(5, 150, 105, 0.92)' : 'rgba(220, 38, 38, 0.92)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(bx, by, bw, bh);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(sideLbl, bx + bw / 2, yEntry + 3.5);
      ctx.textAlign = 'left';
      ctx.restore();

      if (isSelected) {
        drawHandle(left, yEntry);
        drawHandle(right, yEntry);
        drawHandle(midX, yTp);
        drawHandle(midX, ySl);
      }
    } else {
      // Anotasi & Visual (Teks, Catatan, Label Harga, Emoji, Stiker, Ikon, dll.)
      const x = timeToX(d.t1, vr), y = priceToY(d.p1, vr);
      ctx.setLineDash([]);
      if (d.type === 'emoji' || d.type === 'icon_stamp') {
        const sym = d.label || d.text || (d.type === 'emoji' ? '🚀' : '★');
        ctx.font = `${Math.max(18, fSize + 10)}px sans-serif`;
        ctx.fillText(sym, x - 8, y + 8);
        if (isSelected) drawHandle(x, y);
      } else {
        const pfxMap = {
          pin: '📍 ', flag: '⚑ ', arrowup: '⬆ ', arrowdown: '⬇ ',
          signpost: '✪ ', idea_anno: '💡 ', comment_anno: '💬 ', post_anno: '𝕏 ',
        };
        const prefix = pfxMap[d.type] || '';
        const label = (d.type === 'callout' || d.type === 'pricenote')
          ? `${prefix}${d.label || 'Level'} (${fmtPrice(d.p1)})`
          : `${prefix}${d.label || d.text || 'Catatan'}`;
        ctx.font = `bold ${fSize}px sans-serif`;
        const padX = Math.max(6, Math.round(fSize * 0.55));
        const boxH = fSize + 9;
        const tw = ctx.measureText(label).width + padX * 2;
        ctx.fillStyle = d.type === 'sticker' ? col : 'rgba(30, 34, 45, 0.94)';
        ctx.fillRect(x, y - boxH + 4, tw, boxH);
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.strokeRect(x, y - boxH + 4, tw, boxH);
        ctx.fillStyle = d.type === 'sticker' ? '#090d16' : col;
        ctx.fillText(label, x + padX, y - 2);
        if (isSelected) drawHandle(x, y);
      }
    }

    ctx.restore();
  }

  function drawHandle(x, y) {
    ctx.save();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // ---- Main Canvas Render ----
  function renderCanvas() {
    if (!canvas || !ctx || width <= 0 || height <= 0) return;
    const { w, totalH, mainH, subH, subs } = getLayoutMetrics();
    ctx.clearRect(0, 0, width, height);

    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, width, height);

    const vr = getVisibleRange();
    const dispBars = buildDisplayBars(st.candles);

    if (!dispBars.length) {
      ctx.save();
      const statusText = st.loadStatus === 'loading'
        ? `Memuat chart Biquote ${st.symbol}...`
        : st.loadStatus === 'error'
          ? `Feed Biquote ${st.symbol} belum merespons — mencoba ulang...`
          : `Menunggu data candle Biquote ${st.symbol}...`;
      ctx.font = '600 12px system-ui, -apple-system, sans-serif';
      const tw = ctx.measureText(statusText).width;
      const bx = Math.max(12, (w - tw - 28) / 2);
      const by = Math.max(18, mainH * 0.44);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx, by, tw + 28, 32, 8);
      else ctx.rect(bx, by, tw + 28, 32);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(statusText, bx + (tw + 28) / 2, by + 16);
      ctx.restore();
    }

    // Grid & Price Axis Labels
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.lineWidth = 1;
    const steps = 6;
    for (let i = 1; i < steps; i++) {
      const y = (mainH / steps) * i;
      const p = yToPrice(y, vr);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      ctx.fillText(fmtPrice(p), w + 5, y + 3);
    }

    if (st.activeAxisDrag === 'price') {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.15)';
      ctx.fillRect(w, 0, PAD_RIGHT, totalH);
    } else if (st.activeAxisDrag === 'time') {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.15)';
      ctx.fillRect(0, totalH, w, PAD_BOTTOM);
    }

    // Volume Overlay Instances
    const volInds = st.activeIndicators.filter(x => x.type === 'vol' && x.visible !== false);
    if (volInds.length && dispBars.length) {
      const vInd = volInds[volInds.length - 1];
      let maxV = 0;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        if (!dispBars[i]) continue;
        const v = getBarVolume(dispBars[i]);
        if (v > maxV) maxV = v;
      }
      if (maxV > 0) {
        const pct = Math.max(5, Math.min(45, Number(vInd.params?.heightPct) || 18)) / 100;
        const maxVolH = mainH * pct;
        const bw = Math.max(1.5, st.barWidth * 0.65);
        for (let i = vr.startIdx; i <= vr.endIdx; i++) {
          const c = dispBars[i];
          if (!c) continue;
          const x = indexToX(i, vr);
          const vh = (getBarVolume(c) / maxV) * maxVolH;
          ctx.fillStyle = c.c >= c.o ? 'rgba(16, 185, 129, 0.26)' : 'rgba(239, 68, 68, 0.26)';
          ctx.fillRect(x - bw / 2, mainH - vh, bw, vh);
        }
      }
    }

    // Price Series Render
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, mainH);
    ctx.clip();

    const bodyW = Math.max(1.5, st.barWidth * 0.68);
    if (st.chartType === 'line' || st.chartType === 'area') {
      ctx.beginPath();
      let firstX = null, lastX = null;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        const c = dispBars[i];
        if (!c) continue;
        const dispC = (i === dispBars.length - 1 && st.bid > 0) ? st.bid : c.c;
        const x = indexToX(i, vr);
        const y = priceToY(dispC, vr);
        if (firstX === null) { firstX = x; ctx.moveTo(x, y); }
        else ctx.lineTo(x, y);
        lastX = x;
      }
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.stroke();

      if (st.chartType === 'area' && firstX !== null && lastX !== null) {
        const grad = ctx.createLinearGradient(0, 0, 0, mainH);
        grad.addColorStop(0, 'rgba(56, 189, 248, 0.32)');
        grad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
        ctx.lineTo(lastX, mainH);
        ctx.lineTo(firstX, mainH);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
      }
    } else {
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        const c = dispBars[i];
        if (!c) continue;
        const isLiveLast = (i === dispBars.length - 1 && st.chartType !== 'heikin' && st.bid > 0);
        const dispC = isLiveLast ? st.bid : c.c;
        const dispH = isLiveLast ? Math.max(c.h, dispC) : c.h;
        const dispL = isLiveLast ? Math.min(c.l, dispC) : c.l;
        const x = indexToX(i, vr);
        const prevC = i > 0 ? dispBars[i - 1].c : c.o;
        const bull = st.chartType === 'hollow' ? dispC >= prevC : dispC >= c.o;
        const col = bull ? '#10b981' : '#ef4444';
        const yH = priceToY(dispH, vr);
        const yL = priceToY(dispL, vr);
        const yO = priceToY(c.o, vr);
        const yC = priceToY(dispC, vr);

        ctx.strokeStyle = col;
        ctx.fillStyle = col;
        ctx.lineWidth = 1.1;

        if (st.chartType === 'bar') {
          ctx.beginPath();
          ctx.moveTo(x, yH); ctx.lineTo(x, yL);
          ctx.moveTo(x - bodyW * 0.5, yO); ctx.lineTo(x, yO);
          ctx.moveTo(x, yC); ctx.lineTo(x + bodyW * 0.5, yC);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(x, yH);
          ctx.lineTo(x, yL);
          ctx.stroke();

          const top = Math.min(yO, yC);
          const bh = Math.max(1.5, Math.abs(yC - yO));
          if (st.chartType === 'hollow' && dispC >= c.o) {
            ctx.strokeRect(x - bodyW / 2, top, bodyW, bh);
          } else {
            ctx.fillRect(x - bodyW / 2, top, bodyW, bh);
          }
        }
      }
    }

    // Overlay Indicators
    const closes = dispBars.map(c => c.c);
    if (closes.length) {
      st.activeIndicators.forEach(ind => {
        if (ind.visible === false) return;
        const p = ind.params || {};
        if (ind.type === 'ma') {
          const method = (p.method || 'EMA').toUpperCase();
          const period = Number(p.period) || 20;
          const srcSeries = getPriceSourceSeries(dispBars, p.source || 'close');
          const series = method === 'SMA' ? calcSMA(srcSeries, period)
            : method === 'WMA' ? calcWMA(srcSeries, period)
            : calcEMA(srcSeries, period);
          drawLineSeries(series, vr, ind.color || '#38bdf8', Number(p.lineWidth) || 1.6);
        } else if (ind.type === 'bb') {
          const bb = calcBB(closes, Number(p.period) || 20, Number(p.mult) || 2);
          const c = ind.color || '#38bdf8';
          drawLineSeries(bb.upper, vr, c, 1.2);
          drawLineSeries(bb.basis, vr, c, 1.0, [3, 3]);
          drawLineSeries(bb.lower, vr, c, 1.2);
        } else if (ind.type === 'vwap') {
          const vwap = calcVWAP(dispBars);
          drawLineSeries(vwap, vr, ind.color || '#c084fc', 1.8);
        }
      });
    }

    // Custom / My Indicator & VIP Overlay Renderer
    if (typeof window.__aluRenderCustomOverlays === 'function' && dispBars.length) {
      window.__aluRenderCustomOverlays(ctx, dispBars, vr, {
        w, mainH, indexToX: (idx) => indexToX(idx, vr), priceToY: (p) => priceToY(p, vr), fmtPrice,
      });
    }

    ctx.restore();

    // Drawings Layer
    if (!st.hideAllDrawings) {
      const list = getDrawings();
      for (const d of list) drawItem(d, vr, d.id === st.selectedId);
      if (st.draft) drawItem(st.draft, vr, true);
    }

    // Live Bid Line + Price Badge + Candle Countdown (di Axis Y kanan)
    if (st.bid > 0) {
      const yBid = Math.max(10, Math.min(mainH - 22, priceToY(st.bid, vr)));
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(0, yBid);
      ctx.lineTo(w, yBid);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#0284c7';
      ctx.fillRect(w + 1, yBid - 9, PAD_RIGHT - 2, 17);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px monospace';
      ctx.fillText(fmtPrice(st.bid), w + 4, yBid + 3);

      const cdTxt = formatCandleCountdown();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(w + 1, yBid + 8, PAD_RIGHT - 2, 14);
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1;
      ctx.strokeRect(w + 1, yBid + 8, PAD_RIGHT - 2, 14);
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(cdTxt, w + 6, yBid + 18);
      ctx.restore();
    }

    // Sub-Pane Oscillators
    subs.forEach((ind, idx) => {
      const topY = mainH + idx * subH;
      renderSubPane(ind, topY, subH, w, vr, dispBars, closes);
    });

    // Borders Axis Kanan & Bawah
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w, 0); ctx.lineTo(w, totalH);
    ctx.moveTo(0, totalH); ctx.lineTo(width, totalH);
    ctx.stroke();

    // Time Axis Labels
    ctx.fillStyle = '#64748b';
    ctx.font = '10px monospace';
    const labelStep = Math.max(1, Math.floor(72 / st.barWidth));
    for (let i = vr.startIdx; i <= vr.endIdx; i += labelStep) {
      const c = dispBars[i];
      if (!c) continue;
      const x = indexToX(i, vr);
      const dt = new Date(c.t);
      const txt = st.tf === 'd1'
        ? `${dt.getDate()}/${dt.getMonth() + 1}`
        : `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
      ctx.fillText(txt, x - 14, totalH + 15);
    }

    // Crosshair
    if (st.crosshair) {
      const { x, y } = st.crosshair;
      if (x >= 0 && x <= w && y >= 0 && y <= totalH) {
        ctx.save();
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(x, 0); ctx.lineTo(x, totalH);
        ctx.moveTo(0, y); ctx.lineTo(w, y);
        ctx.stroke();
        ctx.setLineDash([]);
        if (y <= mainH) {
          ctx.fillStyle = '#334155';
          ctx.fillRect(w + 1, y - 9, PAD_RIGHT - 2, 18);
          ctx.fillStyle = '#f8fafc';
          ctx.font = '10px monospace';
          ctx.fillText(fmtPrice(yToPrice(y, vr)), w + 4, y + 3);
        }
        ctx.restore();
      }
    }
  }
  function drawLineSeries(arr, vr, color, lineWidth = 1.5, dash = []) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash(dash);
    ctx.beginPath();
    let started = false;
    for (let i = vr.startIdx; i <= vr.endIdx; i++) {
      const v = arr[i];
      if (v == null || !Number.isFinite(v)) continue;
      const x = indexToX(i, vr);
      const y = priceToY(v, vr);
      if (!started) { ctx.moveTo(x, y); started = true; }
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function renderSubPane(ind, topY, subH, w, vr, bars, closes) {
    const p = ind.params || {};
    ctx.save();
    ctx.fillStyle = '#070b13';
    ctx.fillRect(0, topY, width, subH);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.beginPath();
    ctx.moveTo(0, topY); ctx.lineTo(width, topY);
    ctx.stroke();

    ctx.beginPath();
    ctx.rect(0, topY, w, subH);
    ctx.clip();

    const yVal = (val, minV, maxV) => topY + subH - 6 - ((val - minV) / (maxV - minV || 1)) * (subH - 16);

    if (ind.type === 'rsi') {
      const period = Number(p.period) || 14;
      const ob = Math.max(1, Math.min(99, Number(p.ob) || 70));
      const os = Math.max(1, Math.min(99, Number(p.os) || 30));
      const obCol = p.obColor || '#ef4444';
      const osCol = p.osColor || '#10b981';
      const rsi = calcRSI(closes, period);
      const yOb = yVal(ob, 0, 100);
      const yOs = yVal(os, 0, 100);

      ctx.fillStyle = 'rgba(56, 189, 248, 0.06)';
      ctx.fillRect(0, Math.min(yOb, yOs), w, Math.abs(yOs - yOb));

      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = obCol;
      ctx.beginPath(); ctx.moveTo(0, yOb); ctx.lineTo(w, yOb); ctx.stroke();

      ctx.strokeStyle = osCol;
      ctx.beginPath(); ctx.moveTo(0, yOs); ctx.lineTo(w, yOs); ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = ind.color || '#c084fc';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      let started = false;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        if (rsi[i] == null) continue;
        const x = indexToX(i, vr), y = yVal(rsi[i], 0, 100);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();

      const lastRsi = rsi[rsi.length - 1];
      ctx.fillStyle = ind.color || '#c084fc';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(`RSI(${period}) OB:${ob} OS:${os} • ${lastRsi != null ? lastRsi.toFixed(1) : '-'} ⚙`, 6, topY + 11);
      ctx.fillStyle = obCol;
      ctx.fillText(String(ob), w + 6, yOb + 3);
      ctx.fillStyle = osCol;
      ctx.fillText(String(os), w + 6, yOs + 3);
    } else if (ind.type === 'stoch') {
      const kp = Number(p.kPeriod) || 14;
      const sk = Number(p.smoothK) || 3;
      const dp = Number(p.dPeriod) || 3;
      const { kLine, dLine } = calcStoch(bars, kp, sk, dp);
      const y80 = yVal(80, 0, 100);
      const y20 = yVal(20, 0, 100);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(0, y80); ctx.lineTo(w, y80);
      ctx.moveTo(0, y20); ctx.lineTo(w, y20);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = ind.color || '#38bdf8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      let s1 = false;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        if (kLine[i] == null) continue;
        const x = indexToX(i, vr), y = yVal(kLine[i], 0, 100);
        if (!s1) { ctx.moveTo(x, y); s1 = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.strokeStyle = p.dColor || '#f97316';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      let s2 = false;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        if (dLine[i] == null) continue;
        const x = indexToX(i, vr), y = yVal(dLine[i], 0, 100);
        if (!s2) { ctx.moveTo(x, y); s2 = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();

      const lk = kLine[kLine.length - 1];
      const ld = dLine[dLine.length - 1];
      ctx.fillStyle = ind.color || '#38bdf8';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(`STOCH(${kp},${sk},${dp}): ${lk != null ? lk.toFixed(1) : '-'}/${ld != null ? ld.toFixed(1) : '-'} ⚙`, 6, topY + 11);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('80', w + 6, y80 + 3);
      ctx.fillText('20', w + 6, y20 + 3);
    } else if (ind.type === 'macd') {
      const fast = Number(p.fast) || 12;
      const slow = Number(p.slow) || 26;
      const sig = Number(p.sig) || 9;
      const { macdLine, sigLine, hist } = calcMACD(closes, fast, slow, sig);
      let minM = Infinity, maxM = -Infinity;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        [macdLine[i], sigLine[i], hist[i]].forEach(v => {
          if (v != null && Number.isFinite(v)) {
            if (v < minM) minM = v;
            if (v > maxM) maxM = v;
          }
        });
      }
      if (!Number.isFinite(minM) || minM === maxM) { minM = -1; maxM = 1; }
      const absMax = Math.max(Math.abs(minM), Math.abs(maxM)) * 1.1;
      const yZero = yVal(0, -absMax, absMax);

      const bw = Math.max(1.5, st.barWidth * 0.55);
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        const hv = hist[i];
        if (hv == null) continue;
        const x = indexToX(i, vr);
        const yh = yVal(hv, -absMax, absMax);
        ctx.fillStyle = hv >= 0 ? 'rgba(16, 185, 129, 0.65)' : 'rgba(239, 68, 68, 0.65)';
        ctx.fillRect(x - bw / 2, Math.min(yZero, yh), bw, Math.max(1, Math.abs(yh - yZero)));
      }

      ctx.strokeStyle = ind.color || '#38bdf8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      let sm = false;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        if (macdLine[i] == null) continue;
        const x = indexToX(i, vr), y = yVal(macdLine[i], -absMax, absMax);
        if (!sm) { ctx.moveTo(x, y); sm = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.strokeStyle = p.sigColor || '#f59e0b';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      let ss = false;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        if (sigLine[i] == null) continue;
        const x = indexToX(i, vr), y = yVal(sigLine[i], -absMax, absMax);
        if (!ss) { ctx.moveTo(x, y); ss = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();

      const lm = macdLine[macdLine.length - 1];
      ctx.fillStyle = ind.color || '#38bdf8';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(`MACD(${fast},${slow},${sig}): ${lm != null ? lm.toFixed(meta().digits) : '-'} ⚙`, 6, topY + 11);
    } else if (ind.type === 'custom_sub' && ind.custom && typeof window.__aluRenderCustomSubPane === 'function') {
      ctx.restore();
      window.__aluRenderCustomSubPane(ctx, ind.custom, topY, subH, w, vr, bars, {
        indexToX: (idx) => indexToX(idx, vr),
        yVal,
      });
      return;
    }
  }

  // ---- Capture & Download Gambar Chart (High-Res PNG + Share) ----
  function captureChartImage() {
    closeAllPopovers();
    if (!canvas || width <= 0 || height <= 0) return;

    const prevSelected = st.selectedId;
    const prevCrosshair = st.crosshair;
    st.selectedId = null;
    st.crosshair = null;
    renderCanvas();

    const dpr = Math.max(2, window.devicePixelRatio || 2);
    const headerH = 34;
    const outW = Math.round(width * dpr);
    const outH = Math.round((height + headerH) * dpr);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const octx = outCanvas.getContext('2d');
    octx.scale(dpr, dpr);

    octx.fillStyle = '#0f172a';
    octx.fillRect(0, 0, width, headerH);
    octx.strokeStyle = '#1e293b';
    octx.lineWidth = 1;
    octx.beginPath();
    octx.moveTo(0, headerH - 0.5);
    octx.lineTo(width, headerH - 0.5);
    octx.stroke();

    octx.fillStyle = '#38bdf8';
    octx.fillRect(8, 8, 56, 18);
    octx.fillStyle = '#090d16';
    octx.font = 'bold 9.5px sans-serif';
    octx.fillText('CHART-Z', 14, 20);

    octx.fillStyle = '#f8fafc';
    octx.font = 'bold 12px sans-serif';
    const pairTitle = `${st.symbol} • ${st.tf.toUpperCase()}`;
    octx.fillText(pairTitle, 72, 21);

    const visibleInds = st.activeIndicators.filter(x => x.visible !== false);
    const indSummary = visibleInds.slice(0, 3).map(formatIndicatorTitle).join(' ');
    if (indSummary && width > 320) {
      const pairW = octx.measureText(pairTitle).width;
      octx.fillStyle = '#94a3b8';
      octx.font = '9px monospace';
      octx.fillText(indSummary, 80 + pairW, 20.5);
    }

    const nowDt = new Date();
    const timeStr = `${String(nowDt.getHours()).padStart(2, '0')}:${String(nowDt.getMinutes()).padStart(2, '0')}`;
    octx.textAlign = 'right';
    octx.fillStyle = '#64748b';
    octx.font = '10px monospace';
    octx.fillText(timeStr, width - 8, 21);
    octx.textAlign = 'left';

    octx.drawImage(canvas, 0, headerH, width, height);

    const { w, mainH } = getLayoutMetrics();
    const wmText = 'Chart-Z • Trader Receh';
    octx.font = 'bold 9px sans-serif';
    const wmW = octx.measureText(wmText).width + 12;
    const wmX = Math.max(6, w - wmW - 6);
    const wmY = headerH + mainH - 20;
    octx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    octx.fillRect(wmX, wmY, wmW, 15);
    octx.fillStyle = 'rgba(148, 163, 184, 0.85)';
    octx.fillText(wmText, wmX + 6, wmY + 10.5);

    st.selectedId = prevSelected;
    st.crosshair = prevCrosshair;
    renderCanvas();

    const stamp = `${nowDt.getFullYear()}${String(nowDt.getMonth() + 1).padStart(2, '0')}${String(nowDt.getDate()).padStart(2, '0')}_${String(nowDt.getHours()).padStart(2, '0')}${String(nowDt.getMinutes()).padStart(2, '0')}${String(nowDt.getSeconds()).padStart(2, '0')}`;
    const fileName = `ChartZ_${st.symbol}_${st.tf.toUpperCase()}_${stamp}.png`;
    const dataUrl = outCanvas.toDataURL('image/png');

    const triggerDownload = () => {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    };
    triggerDownload();

    outCanvas.toBlob(blob => {
      openCapturePreviewModal(dataUrl, blob, fileName, triggerDownload);
    }, 'image/png');
  }

  function openCapturePreviewModal(dataUrl, blob, fileName, triggerDownloadFn) {
    let modal = document.getElementById('alu-ct-cap-modal');
    if (modal) modal.remove();

    modal = document.createElement('div');
    modal.id = 'alu-ct-cap-modal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(2,6,23,0.88);display:flex;align-items:center;justify-content:center;padding:14px;font-family:sans-serif;';
    modal.innerHTML = `
      <div style="width:100%;max-width:420px;background:#0f172a;border:1px solid #334155;border-radius:16px;padding:12px;color:#f8fafc;box-shadow:0 20px 44px rgba(0,0,0,0.75);display:flex;flex-direction:column;gap:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div>
            <strong style="font-size:13px;color:#34d399;">📷 Capture Chart Siap</strong>
            <div style="font-size:10px;color:#94a3b8;font-family:monospace;">${fileName}</div>
          </div>
          <button id="alu-cap-close" style="background:#1e293b;color:#fff;border:none;border-radius:8px;padding:5px 10px;font-weight:700;">✕</button>
        </div>

        <div style="border:1px solid #1e293b;border-radius:10px;overflow:hidden;background:#090d16;max-height:55vh;display:flex;align-items:center;justify-content:center;">
          <img src="${dataUrl}" alt="${fileName}" style="width:100%;height:auto;max-height:55vh;object-fit:contain;display:block;">
        </div>

        <div style="display:flex;gap:8px;">
          <button id="alu-cap-dl" style="flex:1;padding:9px;border-radius:9px;border:none;background:#10b981;color:#052e16;font-weight:800;font-size:12px;">⬇ Download PNG</button>
          <button id="alu-cap-share" style="flex:1;padding:9px;border-radius:9px;border:1px solid #38bdf8;background:#1e293b;color:#38bdf8;font-weight:800;font-size:12px;">📤 Share / Kirim</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.onclick = e => { if (e.target === modal) modal.remove(); };
    modal.querySelector('#alu-cap-close').onclick = () => modal.remove();
    modal.querySelector('#alu-cap-dl').onclick = triggerDownloadFn;
    modal.querySelector('#alu-cap-share').onclick = async () => {
      try {
        if (blob && navigator.share) {
          const file = new File([blob], fileName, { type: 'image/png' });
          if (!navigator.canShare || navigator.canShare({ files: [file] })) {
            await navigator.share({
              files: [file],
              title: `${st.symbol} ${st.tf.toUpperCase()} - Chart-Z`,
            });
            return;
          }
        }
      } catch (e) {}
      triggerDownloadFn();
    };
  }

  // ---- Hit Test Geometris Ketat (Hanya Tersentuh Jika Tepat Mengenai Tool) ----
  function distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function distToRay(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    t = Math.max(0, t);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function distToInfiniteLine(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    const t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function hitTestDrawing(x, y, vr) {
    if (st.hideAllDrawings) return null;
    const { w } = getLayoutMetrics();
    const list = getDrawings();
    const LINE_TOL = 10;
    const HANDLE_TOL = 14;

    for (let i = list.length - 1; i >= 0; i--) {
      const d = list[i];
      const isSel = d.id === st.selectedId;

      if (d.type === 'long' || d.type === 'short' || d.type === 'forecast') {
        const x1 = timeToX(d.t1, vr), x2 = timeToX(d.t2, vr);
        const left = Math.min(x1, x2);
        const right = Math.max(x1, x2, left + 95);
        const midX = (left + right) / 2;
        const yEntry = priceToY(d.p1, vr);
        const yTp = priceToY(d.p2, vr);
        const ySl = priceToY(d.sl ?? d.p1, vr);

        if (isSel) {
          if (Math.hypot(x - left, y - yEntry) <= HANDLE_TOL) return { item: d, handle: 'pos_left' };
          if (Math.hypot(x - right, y - yEntry) <= HANDLE_TOL) return { item: d, handle: 'pos_right' };
          if (Math.hypot(x - midX, y - yTp) <= HANDLE_TOL) return { item: d, handle: 'pos_tp' };
          if (Math.hypot(x - midX, y - ySl) <= HANDLE_TOL) return { item: d, handle: 'pos_sl' };
        }

        const minY = Math.min(yEntry, yTp, ySl);
        const maxY = Math.max(yEntry, yTp, ySl);
        const inX = x >= left - 6 && x <= right + 6;
        const inY = y >= minY - 6 && y <= maxY + 6;
        const nearHorizBorder = inX && (
          Math.abs(y - yEntry) <= LINE_TOL ||
          Math.abs(y - yTp) <= LINE_TOL ||
          Math.abs(y - ySl) <= LINE_TOL
        );
        const nearVertBorder = inY && (
          Math.abs(x - left) <= LINE_TOL ||
          Math.abs(x - right) <= LINE_TOL
        );
        const onRightLabel = x >= right - 58 && x <= right + 4 && Math.abs(y - yEntry) <= 13;

        if (nearHorizBorder || nearVertBorder || onRightLabel) return { item: d, handle: 'move' };
        if (isSel && x >= left && x <= right && y >= minY && y <= maxY) return { item: d, handle: 'move' };
      } else if (['brush', 'highlighter', 'path', 'polyline'].includes(d.type)) {
        const pts = Array.isArray(d.points) && d.points.length >= 2
          ? d.points
          : [{ t: d.t1, p: d.p1 }, { t: d.t2, p: d.p2 }];
        for (let k = 0; k < pts.length - 1; k++) {
          const ax = timeToX(pts[k].t, vr), ay = priceToY(pts[k].p, vr);
          const bx = timeToX(pts[k + 1].t, vr), by = priceToY(pts[k + 1].p, vr);
          if (distToSegment(x, y, ax, ay, bx, by) <= LINE_TOL + 3) return { item: d, handle: 'move' };
        }
      } else if (d.type === 'hline') {
        if (x <= w && Math.abs(priceToY(d.p1, vr) - y) <= LINE_TOL) return { item: d, handle: 'move' };
      } else if (d.type === 'hray') {
        const startX = d.t1 != null ? timeToX(d.t1, vr) : 0;
        if (x >= startX - 8 && x <= w && Math.abs(priceToY(d.p1, vr) - y) <= LINE_TOL) return { item: d, handle: 'move' };
      } else if (d.type === 'vline' || d.type === 'cyclical' || d.type === 'anchored_vwap') {
        if (Math.abs(timeToX(d.t1, vr) - x) <= LINE_TOL + 2) return { item: d, handle: 'move' };
      } else if (d.type === 'crossline') {
        const cx = timeToX(d.t1, vr), cy = priceToY(d.p1, vr);
        if (Math.abs(cx - x) <= LINE_TOL || Math.abs(cy - y) <= LINE_TOL) return { item: d, handle: 'move' };
      } else if (['trend', 'ray', 'extline', 'infoline', 'angle', 'arrow', 'arrowmarker', 'curve', 'doublecurve', 'sineline'].includes(d.type)) {
        const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
        const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
        if (Math.hypot(x - x1, y - y1) <= HANDLE_TOL) return { item: d, handle: 'h1' };
        if (Math.hypot(x - x2, y - y2) <= HANDLE_TOL) return { item: d, handle: 'h2' };
        const dist = d.type === 'ray' ? distToRay(x, y, x1, y1, x2, y2)
          : d.type === 'extline' ? distToInfiniteLine(x, y, x1, y1, x2, y2)
          : distToSegment(x, y, x1, y1, x2, y2);
        if (dist <= LINE_TOL) return { item: d, handle: 'move' };
      } else if (['channel', 'disjoint', 'flattop', 'fibchannel', 'pitchfork', 'schiff_pitchfork', 'mod_schiff_pitchfork', 'inside_pitchfork', 'pitchfan'].includes(d.type)) {
        const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
        const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
        if (Math.hypot(x - x1, y - y1) <= HANDLE_TOL) return { item: d, handle: 'h1' };
        if (Math.hypot(x - x2, y - y2) <= HANDLE_TOL) return { item: d, handle: 'h2' };
        if (distToSegment(x, y, x1, y1, x2, y2) <= LINE_TOL + 6) return { item: d, handle: 'move' };
      } else if (['fib', 'fibext', 'fibfan', 'fibtz', 'fibtrendtime', 'fibwedge', 'gannfan'].includes(d.type)) {
        const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
        const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
        if (Math.hypot(x - x1, y - y1) <= HANDLE_TOL) return { item: d, handle: 'h1' };
        if (Math.hypot(x - x2, y - y2) <= HANDLE_TOL) return { item: d, handle: 'h2' };
        const left = Math.min(x1, x2), right = Math.max(x1, x2, left + 85);
        if (x >= left - 4 && x <= right + 4) {
          const fibLevels = Array.isArray(d.fibLevels) && d.fibLevels.length ? d.fibLevels : defaultFibLevels;
          for (const lvObj of fibLevels) {
            if (lvObj.enabled === false) continue;
            const p = d.p1 + (d.p2 - d.p1) * Number(lvObj.ratio);
            if (Math.abs(y - priceToY(p, vr)) <= 8) return { item: d, handle: 'move' };
          }
        }
        if (distToSegment(x, y, x1, y1, x2, y2) <= LINE_TOL) return { item: d, handle: 'move' };
      } else if (['box', 'rotrect', 'gannbox', 'gannbox_fixed', 'gannsquare', 'pricerange', 'daterange', 'datepricerange', 'vp', 'anchored_vp', 'regchannel', 'barpattern', 'ghostfeed'].includes(d.type)) {
        const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
        const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
        if (Math.hypot(x - x1, y - y1) <= HANDLE_TOL) return { item: d, handle: 'h1' };
        if (Math.hypot(x - x2, y - y2) <= HANDLE_TOL) return { item: d, handle: 'h2' };
        const rx = Math.min(x1, x2), ry = Math.min(y1, y2);
        const rw = Math.abs(x2 - x1), rh = Math.abs(y2 - y1);
        const inX = x >= rx - 6 && x <= rx + rw + 6;
        const inY = y >= ry - 6 && y <= ry + rh + 6;
        const onEdge = (inX && (Math.abs(y - ry) <= LINE_TOL || Math.abs(y - (ry + rh)) <= LINE_TOL)) ||
                       (inY && (Math.abs(x - rx) <= LINE_TOL || Math.abs(x - (rx + rw)) <= LINE_TOL));
        if (onEdge) return { item: d, handle: 'move' };
        if (isSel && x >= rx && x <= rx + rw && y >= ry && y <= ry + rh) return { item: d, handle: 'move' };
      } else if (['circle', 'ellipse', 'fibcircle', 'fibspiral', 'fibarc', 'arc', 'sector', 'timecycles'].includes(d.type)) {
        const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
        const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
        if (Math.hypot(x - x1, y - y1) <= HANDLE_TOL) return { item: d, handle: 'h1' };
        if (Math.hypot(x - x2, y - y2) <= HANDLE_TOL) return { item: d, handle: 'h2' };
        const rx = Math.abs(x2 - x1) / 2 || 22;
        const ry = (d.type === 'circle' || d.type === 'fibcircle') ? rx : (Math.abs(y2 - y1) / 2 || 22);
        const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
        const norm = Math.hypot((x - cx) / rx, (y - cy) / ry);
        if (Math.abs(norm - 1) <= 0.25 || (isSel && norm <= 1)) return { item: d, handle: 'move' };
      } else if (['triangle', 'triangle_pat', 'xabcd', 'cypher', 'hns', 'abcd', 'threedrives', 'elliott15', 'elliottabc', 'elliottabcde', 'elliottwxy', 'elliottwxyxz'].includes(d.type)) {
        const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
        const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
        if (Math.hypot(x - x1, y - y1) <= HANDLE_TOL) return { item: d, handle: 'h1' };
        if (Math.hypot(x - x2, y - y2) <= HANDLE_TOL) return { item: d, handle: 'h2' };
        const rx = Math.min(x1, x2), ry = Math.min(y1, y2);
        const rw = Math.abs(x2 - x1), rh = Math.abs(y2 - y1);
        if (x >= rx - 8 && x <= rx + rw + 8 && y >= ry - 8 && y <= ry + rh + 8) return { item: d, handle: 'move' };
      } else {
        const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
        const fSize = Number(d.fontSize) || 11;
        const boxH = fSize + 12;
        const approxW = Math.max(40, ((d.label || d.text || 'Note').length + 4) * (fSize * 0.62));
        if (x >= x1 - 10 && x <= x1 + approxW + 6 && y >= y1 - boxH && y <= y1 + 12) return { item: d, handle: 'move' };
      }
    }
    return null;
  }

  // ---- 1:1 Natural Pointer Events ----
  function bindCanvasEvents() {
    const pointers = new Map();
    let dragging = false;
    let dragMode = null;
    let startX = 0, startY = 0;
    let startOffset = 0, startPricePan = 0, startPriceSpan = 1, startPriceZoom = 1, startBarW = 8.5;
    let pinchStartDist = 0;
    let moveOrig = null;
    let lastTapTime = 0, lastTapZone = '';

    function getPos(ev) {
      const rect = canvas.getBoundingClientRect();
      return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
    }

    canvas.addEventListener('pointerdown', ev => {
      closeAllPopovers();
      const pos = getPos(ev);
      pointers.set(ev.pointerId, pos);
      try { canvas.setPointerCapture(ev.pointerId); } catch (e) {}

      if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        startBarW = st.barWidth;
        dragMode = 'pinch';
        return;
      }

      const { w, totalH, mainH, subH, subs } = getLayoutMetrics();

      // Tap langsung pada label header sub-pane (RSI / STOCH / MACD) -> buka setting indikator
      if (pos.y > mainH && pos.y < totalH && pos.x < w - 10 && subs.length) {
        const subIdx = Math.floor((pos.y - mainH) / subH);
        const relY = (pos.y - mainH) % subH;
        if (subs[subIdx] && relY <= 18) {
          openIndicatorSettingsModal(subs[subIdx].uid);
          return;
        }
      }

      const now = Date.now();
      const zone = pos.x >= w ? 'price' : pos.y >= totalH ? 'time' : 'main';

      if (now - lastTapTime < 280 && lastTapZone === zone) {
        if (zone === 'price') {
          st.priceScaleZoom = 1;
          st.pricePanOffset = 0;
          renderCanvas();
          lastTapTime = 0;
          return;
        } else if (zone === 'time') {
          st.barWidth = 8.5;
          st.rightOffset = 7;
          renderCanvas();
          lastTapTime = 0;
          return;
        }
      }
      lastTapTime = now;
      lastTapZone = zone;

      dragging = true;
      startX = pos.x;
      startY = pos.y;
      st.crosshair = { x: pos.x, y: pos.y };

      if (pos.x >= w) {
        dragMode = 'zoom_price';
        st.activeAxisDrag = 'price';
        startPriceZoom = st.priceScaleZoom;
        renderCanvas();
        return;
      }

      if (pos.y >= totalH) {
        dragMode = 'zoom_time';
        st.activeAxisDrag = 'time';
        startBarW = st.barWidth;
        renderCanvas();
        return;
      }

      const vr = getVisibleRange();
      const rawT = xToTime(pos.x, vr);
      const rawP = yToPrice(pos.y, vr);
      let t = rawT, p = rawP;
      if (st.magnetMode && st.candles.length) {
        const idx = Math.max(0, Math.min(st.candles.length - 1, Math.round(timeToIndexFloat(rawT))));
        const c = st.candles[idx];
        if (c) {
          const cands = [c.o, c.h, c.l, c.c];
          let best = rawP, minDist = Infinity;
          for (const cp of cands) {
            const distPx = Math.abs(priceToY(cp, vr) - pos.y);
            if (distPx < 24 && distPx < minDist) { minDist = distPx; best = cp; }
          }
          p = best;
        }
      }

      const singleTapTools = ['hline', 'hray', 'vline', 'cyclical', 'crossline', 'anchored_vwap'];
      const textPromptTools = [
        'text', 'anchored_text', 'note', 'pricenote', 'pin', 'table_anno',
        'label_anno', 'comment_anno', 'callout', 'signpost', 'flag',
        'image_anno', 'post_anno', 'idea_anno', 'arrowup', 'arrowdown',
        'emoji', 'sticker', 'icon_stamp'
      ];

      if (st.tool === 'cursor') {
        const hit = hitTestDrawing(pos.x, pos.y, vr);
        if (hit) {
          st.selectedId = hit.item.id;
          if (st.lockAllDrawings || hit.item.locked) {
            dragMode = 'pan';
            startOffset = st.rightOffset;
            startPricePan = st.pricePanOffset;
            startPriceSpan = vr.maxP - vr.minP;
          } else {
            dragMode = hit.handle;
            moveOrig = JSON.parse(JSON.stringify(hit.item));
            moveOrig.startT = t;
            moveOrig.startP = p;
          }
          updateSelectionToolbar();
        } else {
          st.selectedId = null;
          dragMode = 'pan';
          startOffset = st.rightOffset;
          startPricePan = st.pricePanOffset;
          startPriceSpan = vr.maxP - vr.minP;
          updateSelectionToolbar();
        }
      } else if (singleTapTools.includes(st.tool)) {
        const item = {
          id: 'd-' + Date.now(),
          type: st.tool,
          t1: t,
          p1: p,
          color: st.color,
          lineWidth: st.lineWidth,
          lineStyle: st.lineStyle,
          fontSize: st.fontSize,
          label: '',
        };
        getDrawings().push(item);
        st.selectedId = item.id;
        if (!st.stayDrawingMode) st.tool = 'cursor';
        updateToolButtons();
        updateSelectionToolbar();
        scheduleSaveDrawings();
        dragging = false;
      } else if (textPromptTools.includes(st.tool)) {
        let txt = '';
        if (VISUAL_PRESETS[st.tool]) {
          const presets = VISUAL_PRESETS[st.tool];
          const picked = prompt(`Pilih ${st.tool} (${presets.join(' ')}):`, presets[0]);
          txt = picked ? picked.trim() : '';
        } else {
          const defaultTxt = st.tool === 'callout' || st.tool === 'pricenote' ? 'Key Level'
            : st.tool === 'arrowup' ? 'Buy' : st.tool === 'arrowdown' ? 'Sell' : 'OB / Liquidity';
          const res = prompt('Masukkan teks / nama catatan:', defaultTxt);
          txt = res ? res.trim() : '';
        }
        if (txt) {
          const item = {
            id: 'd-' + Date.now(),
            type: st.tool,
            t1: t,
            p1: p,
            label: txt,
            text: txt,
            color: st.color,
            lineWidth: st.lineWidth,
            fontSize: st.fontSize,
          };
          getDrawings().push(item);
          st.selectedId = item.id;
          updateSelectionToolbar();
          scheduleSaveDrawings();
        }
        if (!st.stayDrawingMode) st.tool = 'cursor';
        updateToolButtons();
        dragging = false;
      } else {
        dragMode = 'draw';
        const tfMs = TF_MS[st.tf] || 900e3;
        const defaultWidthT = tfMs * 12;
        const pipUnit = getPipUnit();
        const deltaP = pipUnit * 35;
        const isFreehand = ['brush', 'highlighter', 'path', 'polyline'].includes(st.tool);
        st.draft = {
          id: 'd-' + Date.now(),
          type: st.tool,
          t1: t,
          p1: p,
          t2: isFreehand ? t : t + defaultWidthT,
          p2: isFreehand ? p : (st.tool === 'short' ? p - deltaP * 2 : p + deltaP * 2),
          points: isFreehand ? [{ t, p }] : undefined,
          sl: (st.tool === 'long' || st.tool === 'forecast') ? p - deltaP : st.tool === 'short' ? p + deltaP : undefined,
          fibLevels: st.tool.startsWith('fib') ? JSON.parse(JSON.stringify(defaultFibLevels)) : undefined,
          color: st.color,
          lineWidth: st.lineWidth,
          lineStyle: st.lineStyle,
          fontSize: st.fontSize,
          showEndpointPrices: st.showEndpointPrices,
          label: '',
        };
      }
      renderCanvas();
    });

    canvas.addEventListener('pointermove', ev => {
      const pos = getPos(ev);
      if (pointers.has(ev.pointerId)) pointers.set(ev.pointerId, pos);

      if (pointers.size === 2 && pinchStartDist > 0) {
        const pts = Array.from(pointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        st.barWidth = Math.max(2, Math.min(42, startBarW * (dist / pinchStartDist)));
        renderCanvas();
        return;
      }

      st.crosshair = { x: pos.x, y: pos.y };
      if (!dragging) {
        if (isChartTabActive()) renderCanvas();
        return;
      }

      const { w, mainH } = getLayoutMetrics();

      if (dragMode === 'zoom_price') {
        const dy = pos.y - startY;
        const factor = Math.exp(dy * 0.0085);
        st.priceScaleZoom = Math.max(0.15, Math.min(6, startPriceZoom * factor));
        renderCanvas();
        return;
      }

      if (dragMode === 'zoom_time') {
        const dx = pos.x - startX;
        const factor = Math.exp(dx * 0.0085);
        st.barWidth = Math.max(2, Math.min(42, startBarW * factor));
        renderCanvas();
        return;
      }

      if (dragMode === 'pan') {
        const dx = pos.x - startX;
        const dy = pos.y - startY;
        const visibleBars = Math.max(6, w / st.barWidth);
        st.rightOffset = Math.max(
          -visibleBars * 0.4,
          Math.min(st.candles.length + visibleBars * 0.85, startOffset - dx / st.barWidth)
        );
        st.pricePanOffset = startPricePan + (dy / mainH) * startPriceSpan;
        renderCanvas();
        return;
      }

      const vr = getVisibleRange();
      let curT = xToTime(pos.x, vr);
      let curP = yToPrice(pos.y, vr);
      if (st.magnetMode && st.candles.length) {
        const idx = Math.max(0, Math.min(st.candles.length - 1, Math.round(timeToIndexFloat(curT))));
        const c = st.candles[idx];
        if (c) {
          const cands = [c.o, c.h, c.l, c.c];
          let best = curP, minDist = Infinity;
          for (const cp of cands) {
            const distPx = Math.abs(priceToY(cp, vr) - pos.y);
            if (distPx < 24 && distPx < minDist) { minDist = distPx; best = cp; }
          }
          curP = best;
        }
      }

      if (dragMode === 'draw' && st.draft) {
        st.draft.t2 = curT;
        st.draft.p2 = curP;
        if (Array.isArray(st.draft.points)) {
          const lastPt = st.draft.points[st.draft.points.length - 1];
          if (!lastPt || Math.hypot(timeToX(lastPt.t, vr) - pos.x, priceToY(lastPt.p, vr) - pos.y) > 4) {
            st.draft.points.push({ t: curT, p: curP });
          }
        }
        if (st.draft.type === 'long' || st.draft.type === 'short' || st.draft.type === 'forecast') {
          const risk = Math.max(Math.abs(st.draft.p2 - st.draft.p1) * 0.5, getPipUnit() * 10);
          st.draft.sl = st.draft.type === 'short' ? st.draft.p1 + risk : st.draft.p1 - risk;
        }
      } else if (moveOrig) {
        const d = getDrawings().find(item => item.id === moveOrig.id);
        if (d) {
          const dt = curT - moveOrig.startT;
          const dp = curP - moveOrig.startP;

          if (dragMode === 'move') {
            if (d.p1 != null) d.p1 = moveOrig.p1 + dp;
            if (d.p2 != null) d.p2 = moveOrig.p2 + dp;
            if (d.sl != null) d.sl = moveOrig.sl + dp;
            if (d.t1 != null) d.t1 = moveOrig.t1 + dt;
            if (d.t2 != null) d.t2 = moveOrig.t2 + dt;
            if (Array.isArray(moveOrig.points)) {
              d.points = moveOrig.points.map(pt => ({ t: pt.t + dt, p: pt.p + dp }));
            }
          } else if (dragMode === 'h1') {
            d.t1 = curT; d.p1 = curP;
          } else if (dragMode === 'h2') {
            d.t2 = curT; d.p2 = curP;
          } else if (dragMode === 'pos_left') {
            if (moveOrig.t1 <= moveOrig.t2) d.t1 = curT; else d.t2 = curT;
            d.p1 = curP;
          } else if (dragMode === 'pos_right') {
            if (moveOrig.t2 >= moveOrig.t1) d.t2 = curT; else d.t1 = curT;
            d.p1 = curP;
          } else if (dragMode === 'pos_tp') {
            d.p2 = curP;
          } else if (dragMode === 'pos_sl') {
            d.sl = curP;
          }
        }
      }
      renderCanvas();
    });

    function endPointer(ev) {
      pointers.delete(ev.pointerId);
      try { canvas.releasePointerCapture(ev.pointerId); } catch (e) {}
      if (pointers.size < 2) pinchStartDist = 0;

      if (pointers.size === 0) {
        st.activeAxisDrag = null;
        if (dragMode === 'draw' && st.draft) {
          getDrawings().push(st.draft);
          st.selectedId = st.draft.id;
          st.draft = null;
          if (!st.stayDrawingMode) st.tool = 'cursor';
          updateToolButtons();
          updateSelectionToolbar();
          scheduleSaveDrawings();
        } else if (dragMode && dragMode !== 'pan' && dragMode !== 'pinch' && dragMode !== 'zoom_price' && dragMode !== 'zoom_time' && moveOrig) {
          scheduleSaveDrawings();
        }
        dragging = false;
        dragMode = null;
        moveOrig = null;
        renderCanvas();
      }
    }

    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);

    canvas.addEventListener('wheel', ev => {
      ev.preventDefault();
      const factor = ev.deltaY < 0 ? 1.12 : 0.88;
      st.barWidth = Math.max(2, Math.min(42, st.barWidth * factor));
      renderCanvas();
    }, { passive: false });
  }

  // ---- Popover Default Style ----
  function toggleDefaultStylePopover() {
    const existing = document.getElementById('alu-ct-style-pop');
    closeAllPopovers();
    if (existing) return;

    const pop = document.createElement('div');
    pop.id = 'alu-ct-style-pop';
    pop.style.cssText = 'position:absolute;bottom:42px;left:8px;z-index:70;background:#0f172a;border:1px solid #334155;border-radius:14px;padding:11px;display:flex;flex-direction:column;gap:9px;width:270px;box-shadow:0 14px 32px rgba(0,0,0,0.75);font-size:11px;color:#f8fafc;';

    const renderPop = () => {
      pop.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #1e293b;padding-bottom:5px;">
          <strong style="color:#38bdf8;">🎨 Style Default Garis & Huruf</strong>
          <button type="button" id="alu-stp-close" style="background:none;border:none;color:#94a3b8;font-weight:700;">✕</button>
        </div>

        <div>
          <div style="color:#94a3b8;margin-bottom:4px;">Ketebalan Garis (Pixel)</div>
          <div style="display:flex;gap:4px;">
            ${LINE_WIDTH_PRESETS.map(px => `
              <button type="button" data-st-lw="${px}" style="flex:1;padding:5px 0;border-radius:6px;border:1px solid ${st.lineWidth === px ? '#38bdf8' : '#334155'};background:${st.lineWidth === px ? '#38bdf8' : '#090d16'};color:${st.lineWidth === px ? '#090d16' : '#e2e8f0'};font-weight:800;font-size:10px;">${px}px</button>
            `).join('')}
          </div>
        </div>

        <div>
          <div style="color:#94a3b8;margin-bottom:4px;">Jenis Garis</div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:5px;">
            ${[
              { id: 'solid', label: '━━ Solid' },
              { id: 'dashed', label: '╌╌ Putus' },
              { id: 'dotted', label: '···· Titik' },
            ].map(s => `
              <button type="button" data-st-ls="${s.id}" style="padding:5px 4px;border-radius:6px;border:1px solid ${st.lineStyle === s.id ? '#38bdf8' : '#334155'};background:${st.lineStyle === s.id ? '#38bdf8' : '#090d16'};color:${st.lineStyle === s.id ? '#090d16' : '#e2e8f0'};font-weight:800;font-size:10px;">${s.label}</button>
            `).join('')}
          </div>
        </div>

        <div>
          <div style="color:#94a3b8;margin-bottom:4px;">Ukuran Huruf / Teks (Pixel)</div>
          <div style="display:flex;gap:4px;flex-wrap:wrap;">
            ${FONT_SIZE_PRESETS.map(fs => `
              <button type="button" data-st-fs="${fs}" style="padding:4px 7px;border-radius:6px;border:1px solid ${st.fontSize === fs ? '#38bdf8' : '#334155'};background:${st.fontSize === fs ? '#38bdf8' : '#090d16'};color:${st.fontSize === fs ? '#090d16' : '#e2e8f0'};font-weight:800;font-size:10px;">${fs}px</button>
            `).join('')}
          </div>
        </div>

        <div>
          <div style="color:#94a3b8;margin-bottom:4px;">Warna Default</div>
          <div style="display:flex;gap:6px;">
            ${PALETTE.map(c => `<button type="button" data-st-col="${c}" style="width:22px;height:22px;border-radius:50%;border:2px solid ${st.color === c ? '#fff' : '#334155'};background:${c};"></button>`).join('')}
          </div>
        </div>

        <label style="display:flex;align-items:center;gap:6px;color:#cbd5e1;cursor:pointer;padding-top:2px;">
          <input type="checkbox" id="alu-st-endpx" ${st.showEndpointPrices ? 'checked' : ''}>
          <span>Tampilkan titik harga ujung ke ujung garis</span>
        </label>
      `;

      pop.querySelector('#alu-stp-close').onclick = () => pop.remove();
      pop.querySelectorAll('[data-st-lw]').forEach(b => {
        b.onclick = () => {
          st.lineWidth = parseFloat(b.dataset.stLw);
          saveLocalState();
          updateStyleBadgeButton();
          renderPop();
        };
      });
      pop.querySelectorAll('[data-st-ls]').forEach(b => {
        b.onclick = () => {
          st.lineStyle = b.dataset.stLs;
          saveLocalState();
          updateStyleBadgeButton();
          renderPop();
        };
      });
      pop.querySelectorAll('[data-st-fs]').forEach(b => {
        b.onclick = () => {
          st.fontSize = parseInt(b.dataset.stFs, 10);
          saveLocalState();
          updateStyleBadgeButton();
          renderPop();
        };
      });
      pop.querySelectorAll('[data-st-col]').forEach(b => {
        b.onclick = () => {
          st.color = b.dataset.stCol;
          saveLocalState();
          updateStyleBadgeButton();
          renderPop();
        };
      });
      pop.querySelector('#alu-st-endpx').onchange = e => {
        st.showEndpointPrices = e.target.checked;
        saveLocalState();
      };
    };

    renderPop();
    document.getElementById('alu-ct-root').appendChild(pop);
  }

  function updateStyleBadgeButton() {
    const btn = document.getElementById('alu-ct-stylebtn');
    if (!btn) return;
    const sym = st.lineStyle === 'dashed' ? '╌' : st.lineStyle === 'dotted' ? '···' : '━';
    btn.innerHTML = `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${st.color};"></span><span>${st.lineWidth}px ${sym}</span>`;
  }

  // ---- Indicator Settings Modal (MA OHLC Source + RSI Custom OB/OS) ----
  function openIndicatorSettingsModal(uid) {
    const ind = st.activeIndicators.find(x => x.uid === uid);
    if (!ind) {
      const cust = getCustomActiveList().find(x => x.id === uid);
      if (cust) {
        if (cust.isVip && typeof window.__aluOpenVipSettingsModal === 'function') window.__aluOpenVipSettingsModal(cust.id);
        else if (typeof window.__aluOpenCustomIndSettingsModal === 'function') window.__aluOpenCustomIndSettingsModal(cust.id);
      }
      return;
    }

    let modal = document.getElementById('alu-ct-indset-modal');
    if (modal) modal.remove();

    const p = ind.params || {};
    let fieldsHtml = '';

    if (ind.type === 'ma') {
      const curSrc = (p.source || 'close').toLowerCase();
      fieldsHtml = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">Tipe MA</label>
            <select id="alu-iset-method" style="width:100%;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;">
              <option value="EMA" ${(p.method || 'EMA') === 'EMA' ? 'selected' : ''}>EMA (Exponential)</option>
              <option value="SMA" ${p.method === 'SMA' ? 'selected' : ''}>SMA (Simple)</option>
              <option value="WMA" ${p.method === 'WMA' ? 'selected' : ''}>WMA (Weighted)</option>
            </select>
          </div>
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">Period</label>
            <input id="alu-iset-period" type="number" min="1" max="500" value="${p.period || 20}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
        </div>
        <div>
          <label style="color:#38bdf8;font-weight:700;display:block;margin-bottom:4px;">Sumber Harga (Apply To)</label>
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin-bottom:5px;">
            ${['open', 'high', 'low', 'close'].map(s => `
              <button type="button" class="alu-iset-srcbtn" data-src="${s}" style="padding:6px 4px;border-radius:7px;border:1px solid ${curSrc === s ? '#38bdf8' : '#334155'};background:${curSrc === s ? '#38bdf8' : '#090d16'};color:${curSrc === s ? '#090d16' : '#e2e8f0'};font-weight:800;font-size:10.5px;text-transform:capitalize;">${s}</button>
            `).join('')}
          </div>
          <select id="alu-iset-source" style="width:100%;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;">
            ${MA_SOURCES.map(s => `<option value="${s.id}" ${curSrc === s.id ? 'selected' : ''}>${s.label}</option>`).join('')}
          </select>
        </div>
      `;
    } else if (ind.type === 'bb') {
      fieldsHtml = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">Length (Period)</label>
            <input id="alu-iset-period" type="number" min="2" max="300" value="${p.period || 20}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">StdDev Multiplier</label>
            <input id="alu-iset-mult" type="number" step="0.1" min="0.5" max="6" value="${p.mult || 2}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
        </div>
      `;
    } else if (ind.type === 'rsi') {
      fieldsHtml = `
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;">
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">Period</label>
            <input id="alu-iset-period" type="number" min="2" max="100" value="${p.period || 14}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
          <div>
            <label style="color:#f87171;font-weight:700;display:block;margin-bottom:3px;">Overbought</label>
            <input id="alu-iset-ob" type="number" min="1" max="99" value="${p.ob || 70}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #7f1d1d;background:#090d16;color:#fca5a5;font-family:monospace;font-weight:700;">
          </div>
          <div>
            <label style="color:#34d399;font-weight:700;display:block;margin-bottom:3px;">Oversold</label>
            <input id="alu-iset-os" type="number" min="1" max="99" value="${p.os || 30}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #065f46;background:#090d16;color:#6ee7b7;font-family:monospace;font-weight:700;">
          </div>
        </div>
        <div>
          <label style="color:#94a3b8;display:block;margin-bottom:4px;">Preset Cepat OB / OS</label>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:5px;">
            <button type="button" class="alu-rsi-preset" data-ob="70" data-os="30" style="padding:5px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-weight:700;font-size:10px;">70 / 30</button>
            <button type="button" class="alu-rsi-preset" data-ob="80" data-os="20" style="padding:5px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-weight:700;font-size:10px;">80 / 20</button>
            <button type="button" class="alu-rsi-preset" data-ob="75" data-os="25" style="padding:5px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-weight:700;font-size:10px;">75 / 25</button>
          </div>
        </div>
      `;
    } else if (ind.type === 'stoch') {
      fieldsHtml = `
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;">
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">%K Length</label>
            <input id="alu-iset-kp" type="number" min="2" max="100" value="${p.kPeriod || 14}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">Smooth %K</label>
            <input id="alu-iset-sk" type="number" min="1" max="50" value="${p.smoothK || 3}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">%D Length</label>
            <input id="alu-iset-dp" type="number" min="1" max="50" value="${p.dPeriod || 3}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
        </div>
      `;
    } else if (ind.type === 'macd') {
      fieldsHtml = `
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;">
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">Fast</label>
            <input id="alu-iset-fast" type="number" min="2" max="100" value="${p.fast || 12}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">Slow</label>
            <input id="alu-iset-slow" type="number" min="3" max="200" value="${p.slow || 26}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">Signal</label>
            <input id="alu-iset-sig" type="number" min="2" max="100" value="${p.sig || 9}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
        </div>
      `;
    } else if (ind.type === 'vol') {
      fieldsHtml = `
        <div>
          <label style="color:#94a3b8;display:block;margin-bottom:3px;">Tinggi Histogram (% layar)</label>
          <input id="alu-iset-hpct" type="number" min="5" max="45" value="${p.heightPct || 18}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
        </div>
      `;
    }

    modal = document.createElement('div');
    modal.id = 'alu-ct-indset-modal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(2,6,23,0.85);display:flex;align-items:center;justify-content:center;padding:16px;font-family:sans-serif;';
    modal.innerHTML = `
      <div style="width:100%;max-width:345px;background:#0f172a;border:1px solid #334155;border-radius:16px;padding:14px;color:#f8fafc;box-shadow:0 20px 40px rgba(0,0,0,0.65);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;border-bottom:1px solid #1e293b;padding-bottom:8px;">
          <strong style="font-size:13px;color:#38bdf8;">⚙ Setting ${formatIndicatorTitle(ind)}</strong>
          <button id="alu-iset-close" style="background:#1e293b;color:#fff;border:none;border-radius:6px;padding:4px 9px;font-weight:700;">✕</button>
        </div>

        <div style="display:flex;flex-direction:column;gap:10px;font-size:11px;">
          ${fieldsHtml}
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:4px;">Warna Garis Utama</label>
            <div style="display:flex;gap:7px;">
              ${PALETTE.map(c => `<button type="button" class="alu-iset-col" data-c="${c}" style="width:22px;height:22px;border-radius:50%;border:2px solid ${(ind.color || '#38bdf8') === c ? '#fff' : '#334155'};background:${c};"></button>`).join('')}
            </div>
          </div>

          <div style="display:flex;gap:8px;margin-top:4px;">
            <button id="alu-iset-save" style="flex:1;padding:8px;border-radius:8px;border:none;background:#38bdf8;color:#090d16;font-weight:800;font-size:12px;">Terapkan</button>
            <button id="alu-iset-del" style="padding:8px 12px;border-radius:8px;border:1px solid #7f1d1d;background:#450a0a;color:#fca5a5;font-weight:700;font-size:12px;">Hapus</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    if (ind.type === 'ma') {
      const srcSelect = modal.querySelector('#alu-iset-source');
      const syncSrcBtns = val => {
        modal.querySelectorAll('.alu-iset-srcbtn').forEach(b => {
          const act = b.dataset.src === val;
          b.style.borderColor = act ? '#38bdf8' : '#334155';
          b.style.background = act ? '#38bdf8' : '#090d16';
          b.style.color = act ? '#090d16' : '#e2e8f0';
        });
      };
      modal.querySelectorAll('.alu-iset-srcbtn').forEach(btn => {
        btn.onclick = () => {
          srcSelect.value = btn.dataset.src;
          syncSrcBtns(btn.dataset.src);
        };
      });
      srcSelect.onchange = () => syncSrcBtns(srcSelect.value);
    }

    if (ind.type === 'rsi') {
      modal.querySelectorAll('.alu-rsi-preset').forEach(btn => {
        btn.onclick = () => {
          modal.querySelector('#alu-iset-ob').value = btn.dataset.ob;
          modal.querySelector('#alu-iset-os').value = btn.dataset.os;
        };
      });
    }

    let pickedCol = ind.color || '#38bdf8';
    modal.querySelectorAll('.alu-iset-col').forEach(btn => {
      btn.onclick = () => {
        pickedCol = btn.dataset.c;
        modal.querySelectorAll('.alu-iset-col').forEach(b => {
          b.style.borderColor = b.dataset.c === pickedCol ? '#fff' : '#334155';
        });
      };
    });

    modal.querySelector('#alu-iset-close').onclick = () => modal.remove();
    modal.querySelector('#alu-iset-del').onclick = () => {
      removeIndicatorInstance(uid);
      modal.remove();
    };
    modal.querySelector('#alu-iset-save').onclick = () => {
      ind.color = pickedCol;
      if (ind.type === 'ma') {
        ind.params.method = modal.querySelector('#alu-iset-method').value;
        ind.params.period = Math.max(1, parseInt(modal.querySelector('#alu-iset-period').value, 10) || 20);
        ind.params.source = modal.querySelector('#alu-iset-source').value || 'close';
      } else if (ind.type === 'bb') {
        ind.params.period = Math.max(2, parseInt(modal.querySelector('#alu-iset-period').value, 10) || 20);
        ind.params.mult = parseFloat(modal.querySelector('#alu-iset-mult').value) || 2;
      } else if (ind.type === 'rsi') {
        ind.params.period = Math.max(2, parseInt(modal.querySelector('#alu-iset-period').value, 10) || 14);
        ind.params.ob = Math.max(1, Math.min(99, parseInt(modal.querySelector('#alu-iset-ob').value, 10) || 70));
        ind.params.os = Math.max(1, Math.min(99, parseInt(modal.querySelector('#alu-iset-os').value, 10) || 30));
      } else if (ind.type === 'stoch') {
        ind.params.kPeriod = Math.max(2, parseInt(modal.querySelector('#alu-iset-kp').value, 10) || 14);
        ind.params.smoothK = Math.max(1, parseInt(modal.querySelector('#alu-iset-sk').value, 10) || 3);
        ind.params.dPeriod = Math.max(1, parseInt(modal.querySelector('#alu-iset-dp').value, 10) || 3);
      } else if (ind.type === 'macd') {
        ind.params.fast = Math.max(2, parseInt(modal.querySelector('#alu-iset-fast').value, 10) || 12);
        ind.params.slow = Math.max(3, parseInt(modal.querySelector('#alu-iset-slow').value, 10) || 26);
        ind.params.sig = Math.max(2, parseInt(modal.querySelector('#alu-iset-sig').value, 10) || 9);
      } else if (ind.type === 'vol') {
        ind.params.heightPct = Math.max(5, Math.min(45, parseInt(modal.querySelector('#alu-iset-hpct').value, 10) || 18));
      }

      saveLocalState();
      renderIndicatorLegend();
      renderCanvas();
      modal.remove();
    };
  }

  // ---- Edit Tool Modal ----
  function openEditToolModal() {
    if (!st.selectedId) return;
    const d = getDrawings().find(item => item.id === st.selectedId);
    if (!d) return;

    let modal = document.getElementById('alu-ct-edit-modal');
    if (modal) modal.remove();

    const isPos = d.type === 'long' || d.type === 'short' || d.type === 'forecast';
    const isFib = d.type.startsWith('fib');
    const isLineTool = ['trend', 'ray', 'extline', 'infoline', 'angle', 'arrow', 'sineline'].includes(d.type);
    const hasP1 = d.p1 != null;
    const hasP2 = d.p2 != null && !isPos;

    if (isFib && (!Array.isArray(d.fibLevels) || !d.fibLevels.length)) {
      d.fibLevels = JSON.parse(JSON.stringify(defaultFibLevels));
    }

    let pickedWidth = Number(d.lineWidth) || 1.5;
    let pickedStyle = d.lineStyle || (d.dashed ? 'dashed' : 'solid');
    let pickedFontSize = Number(d.fontSize) || 11;
    let pickedColor = d.color || '#38bdf8';

    modal = document.createElement('div');
    modal.id = 'alu-ct-edit-modal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(2,6,23,0.85);display:flex;align-items:center;justify-content:center;padding:14px;font-family:sans-serif;';
    const toolMeta = DRAWING_TOOLS_CATALOG.find(t => t.id === d.type);
    const toolTitle = toolMeta ? toolMeta.name : d.type.toUpperCase();
    modal.innerHTML = `
      <div style="width:100%;max-width:365px;max-height:88vh;overflow-y:auto;background:#1e222d;border:1px solid #363a45;border-radius:16px;padding:14px;color:#f0f3fa;box-shadow:0 20px 40px rgba(0,0,0,0.75);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;border-bottom:1px solid #2a2e39;padding-bottom:8px;">
          <strong style="font-size:14px;color:#f0f3fa;display:inline-flex;align-items:center;gap:6px;">${getTvToolSvg(d.type, 18)} <span>Pengaturan: ${toolTitle}</span></strong>
          <button id="alu-ed-close" style="background:#2a2e39;color:#d1d4dc;border:none;border-radius:6px;padding:4px 9px;font-weight:700;cursor:pointer;">✕</button>
        </div>

        <div style="display:flex;flex-direction:column;gap:9px;font-size:11px;">
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">Nama / Teks Label</label>
            <input id="alu-ed-label" type="text" value="${(d.label || d.text || '').replace(/"/g, '&quot;')}" placeholder="Contoh: OB H1 / Trendline / Setup Buy..."
              style="width:100%;box-sizing:border-box;padding:8px 10px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-size:12px;">
          </div>

          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:4px;">Ketebalan Garis (Pixel)</label>
            <div style="display:flex;gap:4px;">
              ${LINE_WIDTH_PRESETS.map(px => `
                <button type="button" class="alu-ed-lw" data-lw="${px}" style="flex:1;padding:6px 0;border-radius:7px;border:1px solid ${pickedWidth === px ? '#38bdf8' : '#334155'};background:${pickedWidth === px ? '#38bdf8' : '#090d16'};color:${pickedWidth === px ? '#090d16' : '#e2e8f0'};font-weight:800;font-size:10.5px;">${px}px</button>
              `).join('')}
            </div>
          </div>

          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:4px;">Jenis Garis</label>
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:5px;">
              ${[
                { id: 'solid', label: '━━ Solid' },
                { id: 'dashed', label: '╌╌ Putus-putus' },
                { id: 'dotted', label: '···· Titik-titik' },
              ].map(s => `
                <button type="button" class="alu-ed-ls" data-ls="${s.id}" style="padding:6px 4px;border-radius:7px;border:1px solid ${pickedStyle === s.id ? '#38bdf8' : '#334155'};background:${pickedStyle === s.id ? '#38bdf8' : '#090d16'};color:${pickedStyle === s.id ? '#090d16' : '#e2e8f0'};font-weight:800;font-size:10.5px;">${s.label}</button>
              `).join('')}
            </div>
          </div>

          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:4px;">Ukuran Huruf / Teks (Pixel)</label>
            <div style="display:flex;gap:4px;flex-wrap:wrap;">
              ${FONT_SIZE_PRESETS.map(fs => `
                <button type="button" class="alu-ed-fs" data-fs="${fs}" style="flex:1;min-width:36px;padding:5px 0;border-radius:7px;border:1px solid ${pickedFontSize === fs ? '#38bdf8' : '#334155'};background:${pickedFontSize === fs ? '#38bdf8' : '#090d16'};color:${pickedFontSize === fs ? '#090d16' : '#e2e8f0'};font-weight:800;font-size:10.5px;">${fs}px</button>
              `).join('')}
            </div>
          </div>

          ${isPos ? `
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;">
              <div>
                <label style="color:#94a3b8;display:block;margin-bottom:2px;">Entry</label>
                <input id="alu-ed-p1" type="number" step="any" value="${d.p1}" style="width:100%;box-sizing:border-box;padding:6px;border-radius:6px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
              </div>
              <div>
                <label style="color:#34d399;display:block;margin-bottom:2px;">Take Profit</label>
                <input id="alu-ed-p2" type="number" step="any" value="${d.p2}" style="width:100%;box-sizing:border-box;padding:6px;border-radius:6px;border:1px solid #334155;background:#090d16;color:#34d399;font-family:monospace;">
              </div>
              <div>
                <label style="color:#f87171;display:block;margin-bottom:2px;">Stop Loss</label>
                <input id="alu-ed-sl" type="number" step="any" value="${d.sl ?? ''}" style="width:100%;box-sizing:border-box;padding:6px;border-radius:6px;border:1px solid #334155;background:#090d16;color:#f87171;font-family:monospace;">
              </div>
            </div>
          ` : hasP1 ? `
            <div style="display:grid;grid-template-columns:${hasP2 ? '1fr 1fr' : '1fr'};gap:6px;">
              <div>
                <label style="color:#94a3b8;display:block;margin-bottom:2px;">Titik Harga 1 (Ujung Awal)</label>
                <input id="alu-ed-p1" type="number" step="any" value="${d.p1}" style="width:100%;box-sizing:border-box;padding:6px;border-radius:6px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
              </div>
              ${hasP2 ? `
                <div>
                  <label style="color:#94a3b8;display:block;margin-bottom:2px;">Titik Harga 2 (Ujung Akhir)</label>
                  <input id="alu-ed-p2" type="number" step="any" value="${d.p2}" style="width:100%;box-sizing:border-box;padding:6px;border-radius:6px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
                </div>
              ` : ''}
            </div>
          ` : ''}

          ${isLineTool ? `
            <label style="display:flex;align-items:center;gap:6px;color:#38bdf8;font-weight:700;cursor:pointer;">
              <input id="alu-ed-endpx" type="checkbox" ${d.showEndpointPrices !== false ? 'checked' : ''}>
              <span>Tampilkan Titik Harga di Kedua Ujung Garis</span>
            </label>
          ` : ''}

          ${isFib ? `
            <div style="border-top:1px solid #1e293b;padding-top:8px;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;">
                <label style="color:#38bdf8;font-weight:700;">Atur Level Fibonacci (0.50, 0.60, dll.)</label>
              </div>
              <div id="alu-fib-rows" style="display:flex;flex-direction:column;gap:5px;max-height:155px;overflow-y:auto;padding-right:2px;"></div>
              <div style="display:flex;gap:6px;margin-top:6px;">
                <input id="alu-fib-newval" type="number" step="0.001" placeholder="Tambah level (cth: 0.60 / 0.705)"
                  style="flex:1;padding:6px 8px;border-radius:7px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
                <button type="button" id="alu-fib-addbtn" style="padding:6px 10px;border-radius:7px;border:none;background:#1e293b;color:#38bdf8;font-weight:800;">+ Level</button>
              </div>
            </div>
          ` : ''}

          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:4px;">Warna</label>
            <div style="display:flex;gap:7px;">
              ${PALETTE.map(c => `<button type="button" class="alu-ed-col" data-c="${c}" style="width:23px;height:23px;border-radius:50%;border:2px solid ${pickedColor === c ? '#fff' : '#334155'};background:${c};"></button>`).join('')}
            </div>
          </div>

          <div style="display:flex;gap:8px;margin-top:6px;">
            <button id="alu-ed-save" style="flex:1;padding:9px;border-radius:8px;border:none;background:#38bdf8;color:#090d16;font-weight:800;font-size:12px;">Simpan</button>
            <button id="alu-ed-del" style="padding:9px 12px;border-radius:8px;border:1px solid #7f1d1d;background:#450a0a;color:#fca5a5;font-weight:700;font-size:12px;">Hapus</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.querySelectorAll('.alu-ed-lw').forEach(btn => {
      btn.onclick = () => {
        pickedWidth = parseFloat(btn.dataset.lw);
        modal.querySelectorAll('.alu-ed-lw').forEach(b => {
          const act = parseFloat(b.dataset.lw) === pickedWidth;
          b.style.borderColor = act ? '#38bdf8' : '#334155';
          b.style.background = act ? '#38bdf8' : '#090d16';
          b.style.color = act ? '#090d16' : '#e2e8f0';
        });
      };
    });

    modal.querySelectorAll('.alu-ed-ls').forEach(btn => {
      btn.onclick = () => {
        pickedStyle = btn.dataset.ls;
        modal.querySelectorAll('.alu-ed-ls').forEach(b => {
          const act = b.dataset.ls === pickedStyle;
          b.style.borderColor = act ? '#38bdf8' : '#334155';
          b.style.background = act ? '#38bdf8' : '#090d16';
          b.style.color = act ? '#090d16' : '#e2e8f0';
        });
      };
    });

    modal.querySelectorAll('.alu-ed-fs').forEach(btn => {
      btn.onclick = () => {
        pickedFontSize = parseInt(btn.dataset.fs, 10);
        modal.querySelectorAll('.alu-ed-fs').forEach(b => {
          const act = parseInt(b.dataset.fs, 10) === pickedFontSize;
          b.style.borderColor = act ? '#38bdf8' : '#334155';
          b.style.background = act ? '#38bdf8' : '#090d16';
          b.style.color = act ? '#090d16' : '#e2e8f0';
        });
      };
    });

    if (isFib) {
      const renderFibRows = () => {
        const box = modal.querySelector('#alu-fib-rows');
        box.innerHTML = d.fibLevels.map((lv, idx) => `
          <div style="display:flex;align-items:center;gap:6px;background:#090d16;border:1px solid #1e293b;padding:4px 7px;border-radius:7px;">
            <input type="checkbox" data-fib-chk="${idx}" ${lv.enabled !== false ? 'checked' : ''}>
            <input type="number" step="0.001" data-fib-num="${idx}" value="${lv.ratio}"
              style="width:74px;padding:4px 6px;border-radius:5px;border:1px solid #334155;background:#0f172a;color:#fff;font-family:monospace;">
            <input type="color" data-fib-col="${idx}" value="${lv.color || '#38bdf8'}"
              style="width:26px;height:22px;border:none;background:none;padding:0;">
            <button type="button" data-fib-rm="${idx}" style="margin-left:auto;background:none;border:none;color:#f87171;font-weight:700;">✕</button>
          </div>
        `).join('');

        box.querySelectorAll('[data-fib-chk]').forEach(el => {
          el.onchange = () => { d.fibLevels[Number(el.dataset.fibChk)].enabled = el.checked; };
        });
        box.querySelectorAll('[data-fib-num]').forEach(el => {
          el.onchange = () => {
            const v = parseFloat(el.value);
            if (Number.isFinite(v)) d.fibLevels[Number(el.dataset.fibNum)].ratio = v;
          };
        });
        box.querySelectorAll('[data-fib-col]').forEach(el => {
          el.onchange = () => { d.fibLevels[Number(el.dataset.fibCol)].color = el.value; };
        });
        box.querySelectorAll('[data-fib-rm]').forEach(el => {
          el.onclick = () => {
            d.fibLevels.splice(Number(el.dataset.fibRm), 1);
            renderFibRows();
          };
        });
      };
      renderFibRows();

      modal.querySelector('#alu-fib-addbtn').onclick = () => {
        const inp = modal.querySelector('#alu-fib-newval');
        const val = parseFloat(inp.value);
        if (!Number.isFinite(val)) return;
        d.fibLevels.push({ ratio: val, color: '#38bdf8', enabled: true });
        d.fibLevels.sort((a, b) => a.ratio - b.ratio);
        inp.value = '';
        renderFibRows();
      };
    }

    modal.querySelectorAll('.alu-ed-col').forEach(btn => {
      btn.onclick = () => {
        pickedColor = btn.dataset.c;
        modal.querySelectorAll('.alu-ed-col').forEach(b => {
          b.style.borderColor = b.dataset.c === pickedColor ? '#fff' : '#334155';
        });
      };
    });

    modal.querySelector('#alu-ed-close').onclick = () => modal.remove();
    modal.querySelector('#alu-ed-del').onclick = () => {
      st.drawingsBySymbol[st.symbol] = getDrawings().filter(x => x.id !== d.id);
      st.selectedId = null;
      updateSelectionToolbar();
      scheduleSaveDrawings();
      renderCanvas();
      modal.remove();
    };
    modal.querySelector('#alu-ed-save').onclick = () => {
      const lbl = modal.querySelector('#alu-ed-label').value.trim();
      d.label = lbl;
      if (['text', 'callout', 'note', 'pricenote'].includes(d.type)) d.text = lbl || 'Note';
      d.color = pickedColor;
      d.lineWidth = pickedWidth;
      d.lineStyle = pickedStyle;
      d.dashed = pickedStyle !== 'solid';
      d.fontSize = pickedFontSize;

      const endPxEl = modal.querySelector('#alu-ed-endpx');
      if (endPxEl) d.showEndpointPrices = endPxEl.checked;

      const p1El = modal.querySelector('#alu-ed-p1');
      const p2El = modal.querySelector('#alu-ed-p2');
      const slEl = modal.querySelector('#alu-ed-sl');
      if (p1El && Number.isFinite(parseFloat(p1El.value))) d.p1 = parseFloat(p1El.value);
      if (p2El && Number.isFinite(parseFloat(p2El.value))) d.p2 = parseFloat(p2El.value);
      if (slEl && Number.isFinite(parseFloat(slEl.value))) d.sl = parseFloat(slEl.value);

      if (isFib) {
        defaultFibLevels = JSON.parse(JSON.stringify(d.fibLevels));
        try { localStorage.setItem(FIB_DEFAULT_KEY, JSON.stringify(defaultFibLevels)); } catch (e) {}
      }

      scheduleSaveDrawings();
      renderCanvas();
      modal.remove();
    };
  }

  function cloneSelectedTool() {
    if (!st.selectedId) return;
    const orig = getDrawings().find(x => x.id === st.selectedId);
    if (!orig) return;
    const pip = meta().pip || 0.01;
    const tfMs = TF_MS[st.tf] || 900e3;
    const copy = JSON.parse(JSON.stringify(orig));
    copy.id = 'd-' + Date.now();
    if (copy.p1 != null) copy.p1 += pip * 15;
    if (copy.p2 != null) copy.p2 += pip * 15;
    if (copy.sl != null) copy.sl += pip * 15;
    if (copy.t1 != null) copy.t1 += tfMs * 3;
    if (copy.t2 != null) copy.t2 += tfMs * 3;
    getDrawings().push(copy);
    st.selectedId = copy.id;
    scheduleSaveDrawings();
    renderCanvas();
  }

  // ---- Bottom-Sheet Drawer Pilihan Tool Gambar TradingView Style ----
  function handleUtilityTool(id) {
    if (id === 'cursor') {
      st.tool = 'cursor';
    } else if (id === 'magnet') {
      st.magnetMode = !st.magnetMode;
      saveLocalState();
    } else if (id === 'stay_drawing') {
      st.stayDrawingMode = !st.stayDrawingMode;
      saveLocalState();
    } else if (id === 'lock_all') {
      st.lockAllDrawings = !st.lockAllDrawings;
      saveLocalState();
    } else if (id === 'hide_all') {
      st.hideAllDrawings = !st.hideAllDrawings;
      saveLocalState();
      renderCanvas();
    } else if (id === 'clear_all') {
      if (confirm(`Hapus semua gambar di ${st.symbol}?`)) {
        st.drawingsBySymbol[st.symbol] = [];
        st.selectedId = null;
        updateSelectionToolbar();
        scheduleSaveDrawings();
        renderCanvas();
      }
    }
    updateToolButtons();
  }

  function openToolsDrawer() {
    closeAllPopovers();
    let drawer = document.getElementById('alu-ct-tools-drawer');
    if (drawer) drawer.remove();

    drawer = document.createElement('div');
    drawer.id = 'alu-ct-tools-drawer';
    drawer.style.cssText = 'position:fixed;inset:0;z-index:99998;background:rgba(0,0,0,0.62);display:flex;align-items:flex-end;justify-content:center;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;';
    drawer.innerHTML = `
      <div style="width:100%;max-width:560px;height:78vh;max-height:84vh;background:#1e1e1e;border-top:1px solid #2e2e2e;border-radius:20px 20px 0 0;padding:8px 14px 18px;display:flex;flex-direction:column;gap:12px;color:#f0f3fa;box-shadow:0 -16px 40px rgba(0,0,0,0.85);">
        <div style="width:38px;height:4px;background:#4a4a4a;border-radius:99px;margin:2px auto 0;"></div>
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:18px;font-weight:700;letter-spacing:-0.2px;color:#f0f3fa;">Gambar</strong>
          <button id="alu-td-close" style="background:#2a2a2a;color:#b2b5be;border:none;border-radius:8px;padding:5px 10px;font-size:13px;font-weight:700;cursor:pointer;">✕</button>
        </div>

        <div style="position:relative;display:flex;align-items:center;">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#868993" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="position:absolute;left:13px;pointer-events:none;">
            <circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>
          </svg>
          <input id="alu-td-search" type="text" placeholder="Cari"
            style="width:100%;box-sizing:border-box;padding:10px 14px 10px 38px;border-radius:12px;border:none;background:#2a2a2a;color:#f0f3fa;font-size:14px;outline:none;">
        </div>

        <div id="alu-td-cats" style="display:flex;gap:6px;overflow-x:auto;padding-bottom:2px;scrollbar-width:none;"></div>
        <div id="alu-td-grid" style="flex:1;overflow-y:auto;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;align-content:start;padding-bottom:8px;"></div>
      </div>
    `;
    document.body.appendChild(drawer);

    const searchEl = drawer.querySelector('#alu-td-search');
    const catsEl = drawer.querySelector('#alu-td-cats');
    const gridEl = drawer.querySelector('#alu-td-grid');

    const renderDrawerCats = () => {
      catsEl.innerHTML = TOOL_CATEGORIES.map(cat => {
        const active = st.activeToolCat === cat;
        return `
          <button type="button" data-td-cat="${cat}" style="padding:7px 13px;border-radius:10px;border:none;background:${active ? '#2e2e2e' : 'transparent'};color:${active ? '#f0f3fa' : '#868993'};font-size:12.5px;font-weight:${active ? '600' : '500'};white-space:nowrap;cursor:pointer;">
            ${cat}
          </button>
        `;
      }).join('');

      catsEl.querySelectorAll('[data-td-cat]').forEach(btn => {
        btn.onclick = () => {
          st.activeToolCat = btn.dataset.tdCat;
          renderDrawerCats();
          renderDrawerGrid();
        };
      });
    };

    const isUtilActive = (id) => (
      (id === 'cursor' && st.tool === 'cursor') ||
      (id === 'magnet' && st.magnetMode) ||
      (id === 'stay_drawing' && st.stayDrawingMode) ||
      (id === 'lock_all' && st.lockAllDrawings) ||
      (id === 'hide_all' && st.hideAllDrawings)
    );

    const renderDrawerGrid = () => {
      const q = searchEl.value.trim().toLowerCase();
      const filtered = DRAWING_TOOLS_CATALOG.filter(t => {
        if (q) return t.name.toLowerCase().includes(q) || t.cat.toLowerCase().includes(q);
        if (st.activeToolCat === 'Favorit') return favoriteTools.includes(t.id);
        return t.cat === st.activeToolCat;
      });

      if (!filtered.length) {
        gridEl.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:28px 16px;color:#787b86;font-size:12.5px;">Belum ada alat di kategori ini. Ketuk ★ pada alat untuk menambah ke Favorit.</div>`;
        return;
      }

      gridEl.innerHTML = filtered.map(t => {
        const starred = favoriteTools.includes(t.id);
        const isCur = t.isUtility ? isUtilActive(t.id) : st.tool === t.id;
        return `
          <div data-td-pick="${t.id}" data-td-util="${t.isUtility ? '1' : '0'}" style="position:relative;background:${isCur ? 'rgba(41,98,255,0.22)' : '#2a2a2a'};border:1px solid ${isCur ? '#2962ff' : 'transparent'};border-radius:12px;padding:15px 6px 11px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;text-align:center;cursor:pointer;min-height:84px;box-sizing:border-box;">
            ${!t.isUtility ? `<button type="button" data-td-star="${t.id}" style="position:absolute;top:5px;right:6px;background:none;border:none;font-size:14px;line-height:1;color:${starred ? '#f59e0b' : '#50535e'};padding:2px;cursor:pointer;">★</button>` : ''}
            <span style="display:inline-flex;align-items:center;justify-content:center;color:${isCur ? '#5b9cf6' : '#e0e3eb'};">${getTvToolSvg(t.id, 26)}</span>
            <span style="font-size:11px;line-height:1.25;color:#d1d4dc;font-weight:500;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${t.name}</span>
          </div>
        `;
      }).join('');

      gridEl.querySelectorAll('[data-td-star]').forEach(btn => {
        btn.onclick = e => {
          e.stopPropagation();
          const id = btn.dataset.tdStar;
          if (favoriteTools.includes(id)) {
            favoriteTools = favoriteTools.filter(x => x !== id);
          } else {
            favoriteTools.push(id);
          }
          saveFavorites();
          renderDrawerGrid();
        };
      });

      gridEl.querySelectorAll('[data-td-pick]').forEach(card => {
        card.onclick = e => {
          if (e.target && e.target.dataset && e.target.dataset.tdStar) return;
          const id = card.dataset.tdPick;
          if (card.dataset.tdUtil === '1') {
            handleUtilityTool(id);
            renderDrawerGrid();
            if (id === 'cursor' || id === 'clear_all') drawer.remove();
          } else {
            st.tool = id;
            updateToolButtons();
            drawer.remove();
          }
        };
      });
    };

    drawer.onclick = e => { if (e.target === drawer) drawer.remove(); };
    drawer.querySelector('#alu-td-close').onclick = () => drawer.remove();
    searchEl.oninput = renderDrawerGrid;
    renderDrawerCats();
    renderDrawerGrid();
  }

  // ---- UI DOM & 1-Click Installed Indicators Shortcut ----
  function renderFavQuickBar() {
    const box = document.getElementById('alu-ct-favbar');
    if (!box) return;
    box.innerHTML = favoriteTools.map(id => {
      const t = DRAWING_TOOLS_CATALOG.find(x => x.id === id);
      if (!t) return '';
      const active = st.tool === t.id;
      return `
        <button type="button" data-fav-tool="${t.id}" title="${t.name}" style="padding:4px 7px;border-radius:7px;border:1px solid ${active ? '#2962ff' : '#2a2e39'};background:${active ? 'rgba(41,98,255,0.24)' : '#1e222d'};color:${active ? '#5b9cf6' : '#d1d4dc'};font-size:10px;font-weight:600;white-space:nowrap;display:inline-flex;align-items:center;gap:4px;cursor:pointer;">
          <span style="display:inline-flex;">${getTvToolSvg(t.id, 14)}</span>
          <span>${t.name.split(' ')[0]}</span>
        </button>
      `;
    }).join('');

    box.querySelectorAll('[data-fav-tool]').forEach(btn => {
      btn.onclick = () => {
        st.tool = st.tool === btn.dataset.favTool ? 'cursor' : btn.dataset.favTool;
        updateToolButtons();
      };
    });
  }

  function renderIndicatorLegend() {
    const box = document.getElementById('alu-ct-indlegend');
    if (!box) return;
    const customList = getCustomActiveList();
    const count = st.activeIndicators.length + customList.length;

    box.innerHTML = `
      <div style="display:flex;flex-direction:column;align-items:flex-start;gap:4px;">
        <button type="button" id="alu-ind-shortcut-toggle" style="display:inline-flex;align-items:center;gap:5px;background:rgba(15,23,42,0.92);border:1px solid ${st.indDrawerOpen ? '#38bdf8' : '#334155'};border-radius:8px;padding:4px 8px;font-size:10px;font-weight:800;color:#e2e8f0;box-shadow:0 4px 12px rgba(0,0,0,0.45);cursor:pointer;">
          <span style="color:#38bdf8;">📊 Indikator</span>
          <span style="background:#1e293b;color:#38bdf8;padding:1px 5px;border-radius:999px;font-family:monospace;font-size:9.5px;">${count}</span>
          <span style="color:#94a3b8;font-size:9px;">${st.indDrawerOpen ? '▴' : '▾'}</span>
        </button>

        ${st.indDrawerOpen ? `
          <div style="background:rgba(15,23,42,0.96);border:1px solid #334155;border-radius:10px;padding:6px;display:flex;flex-direction:column;gap:4px;min-width:215px;max-width:270px;box-shadow:0 10px 26px rgba(0,0,0,0.7);">
            <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #1e293b;padding-bottom:4px;margin-bottom:1px;">
              <span style="font-size:9.5px;font-weight:800;color:#94a3b8;">TERPASANG (${count})</span>
              <button type="button" id="alu-ind-quick-add" style="background:#38bdf8;color:#090d16;border:none;border-radius:5px;padding:2px 6px;font-size:9.5px;font-weight:800;">+ Tambah</button>
            </div>
            ${count ? (st.activeIndicators.map(ind => {
              const isVis = ind.visible !== false;
              return `
                <div style="display:flex;align-items:center;justify-content:space-between;gap:5px;background:#090d16;border:1px solid #1e293b;border-radius:6px;padding:4px 6px;opacity:${isVis ? '1' : '0.52'};">
                  <span data-iset-open="${ind.uid}" style="cursor:pointer;font-size:9.5px;font-family:monospace;font-weight:700;color:${ind.color || '#38bdf8'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                    ${formatIndicatorTitle(ind)}
                  </span>
                  <div style="display:flex;align-items:center;gap:3px;flex-shrink:0;">
                    <button type="button" data-iset-vis="${ind.uid}" title="Show/Hide" style="background:#1e293b;border:none;border-radius:4px;padding:2px 5px;font-size:9.5px;color:${isVis ? '#cbd5e1' : '#64748b'};">${isVis ? '👁' : '🚫'}</button>
                    <button type="button" data-iset-open="${ind.uid}" title="Setting" style="background:#1e293b;border:none;border-radius:4px;padding:2px 5px;font-size:9.5px;color:#38bdf8;">⚙</button>
                    <button type="button" data-iset-rm="${ind.uid}" title="Hapus" style="background:#450a0a;border:none;border-radius:4px;padding:2px 5px;font-size:9.5px;color:#fca5a5;">✕</button>
                  </div>
                </div>
              `;
            }).join('') + customList.map(ci => `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:5px;background:${ci.isVip ? '#1b1608' : '#171226'};border:1px solid ${ci.isVip ? 'rgba(251,191,36,0.4)' : 'rgba(168,85,247,0.4)'};border-radius:6px;padding:4px 6px;">
                <span data-cset-open="${ci.id}" data-is-vip="${ci.isVip ? '1' : '0'}" style="cursor:pointer;font-size:9.5px;font-family:monospace;font-weight:700;color:${ci.isVip ? '#fde68a' : '#e9d5ff'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                  ${ci.isVip ? '👑' : '✨'} ${ci.name}
                </span>
                <div style="display:flex;align-items:center;gap:3px;flex-shrink:0;">
                  <button type="button" data-cset-open="${ci.id}" data-is-vip="${ci.isVip ? '1' : '0'}" title="Setting" style="background:#1e293b;border:none;border-radius:4px;padding:2px 5px;font-size:9.5px;color:#38bdf8;">⚙</button>
                  <button type="button" data-cset-rm="${ci.id}" data-is-vip="${ci.isVip ? '1' : '0'}" title="Hapus" style="background:#450a0a;border:none;border-radius:4px;padding:2px 5px;font-size:9.5px;color:#fca5a5;">✕</button>
                </div>
              </div>
            `).join('')) : '<div style="font-size:10px;color:#64748b;text-align:center;padding:6px;">Belum ada indikator terpasang</div>'}
          </div>
        ` : ''}
      </div>
    `;

    const toggleBtn = box.querySelector('#alu-ind-shortcut-toggle');
    if (toggleBtn) {
      toggleBtn.onclick = e => {
        e.stopPropagation();
        st.indDrawerOpen = !st.indDrawerOpen;
        renderIndicatorLegend();
      };
    }

    const quickAddBtn = box.querySelector('#alu-ind-quick-add');
    if (quickAddBtn) {
      quickAddBtn.onclick = e => {
        e.stopPropagation();
        toggleIndicatorsPopover();
      };
    }

    box.querySelectorAll('[data-iset-vis]').forEach(el => {
      el.onclick = e => { e.stopPropagation(); toggleIndicatorVisibility(el.dataset.isetVis); };
    });
    box.querySelectorAll('[data-iset-open]').forEach(el => {
      el.onclick = e => { e.stopPropagation(); openIndicatorSettingsModal(el.dataset.isetOpen); };
    });
    box.querySelectorAll('[data-iset-rm]').forEach(el => {
      el.onclick = e => { e.stopPropagation(); removeIndicatorInstance(el.dataset.isetRm); };
    });
    box.querySelectorAll('[data-cset-open]').forEach(el => {
      el.onclick = e => {
        e.stopPropagation();
        if (el.dataset.isVip === '1' && typeof window.__aluOpenVipSettingsModal === 'function') {
          window.__aluOpenVipSettingsModal(el.dataset.csetOpen);
        } else if (typeof window.__aluOpenCustomIndSettingsModal === 'function') {
          window.__aluOpenCustomIndSettingsModal(el.dataset.csetOpen);
        }
      };
    });
    box.querySelectorAll('[data-cset-rm]').forEach(el => {
      el.onclick = e => {
        e.stopPropagation();
        if (el.dataset.isVip === '1' && typeof window.__aluToggleVipIndicator === 'function') {
          window.__aluToggleVipIndicator(el.dataset.csetRm);
        } else if (typeof window.__aluToggleMyIndicator === 'function') {
          window.__aluToggleMyIndicator(el.dataset.csetRm);
        }
        renderIndicatorLegend();
        resizeCanvas();
      };
    });
  }

  function updatePriceHeader() {
    const symEl = document.getElementById('alu-ct-sym');
    const catEl = document.getElementById('alu-ct-cat');
    if (symEl) symEl.textContent = st.symbol;
    if (catEl) catEl.textContent = meta().category || 'BIQUOTE';
  }

  function updateTfButtons() {
    document.querySelectorAll('.alu-ct-tf').forEach(btn => {
      const active = btn.dataset.tf === st.tf;
      btn.style.background = active ? '#38bdf8' : 'rgba(30,41,59,0.85)';
      btn.style.color = active ? '#090d16' : '#cbd5e1';
      btn.style.fontWeight = active ? '800' : '600';
    });
  }

  function updateToolButtons() {
    const curBtn = document.getElementById('alu-ct-cursor-btn');
    if (curBtn) {
      const active = st.tool === 'cursor';
      curBtn.style.background = active ? '#2962ff' : '#1e222d';
      curBtn.style.color = active ? '#ffffff' : '#d1d4dc';
      curBtn.style.borderColor = active ? '#2962ff' : '#2a2e39';
    }
    const penBtn = document.getElementById('alu-ct-pencil-btn');
    if (penBtn) {
      const active = st.tool !== 'cursor';
      penBtn.style.background = active ? '#2962ff' : '#1e222d';
      penBtn.style.color = active ? '#ffffff' : '#d1d4dc';
      penBtn.style.borderColor = active ? '#2962ff' : '#2a2e39';
    }
    const magBtn = document.getElementById('alu-ct-magbtn');
    if (magBtn) {
      magBtn.style.background = st.magnetMode ? 'rgba(41,98,255,0.25)' : '#1e222d';
      magBtn.style.color = st.magnetMode ? '#5b9cf6' : '#868993';
      magBtn.style.borderColor = st.magnetMode ? '#2962ff' : '#2a2e39';
    }
    const stayBtn = document.getElementById('alu-ct-staybtn');
    if (stayBtn) {
      stayBtn.style.background = st.stayDrawingMode ? 'rgba(41,98,255,0.25)' : '#1e222d';
      stayBtn.style.color = st.stayDrawingMode ? '#5b9cf6' : '#868993';
      stayBtn.style.borderColor = st.stayDrawingMode ? '#2962ff' : '#2a2e39';
    }
    renderFavQuickBar();
  }

  function updateSelectionToolbar() {
    const bar = document.getElementById('alu-ct-selbar');
    if (!bar) return;
    bar.style.display = st.selectedId ? 'flex' : 'none';
    const d = st.selectedId ? getDrawings().find(x => x.id === st.selectedId) : null;
    const colDot = document.getElementById('alu-sel-col-dot');
    const lockBtn = document.getElementById('alu-ct-lockbtn');
    if (colDot && d) colDot.style.background = d.color || '#38bdf8';
    if (lockBtn && d) {
      lockBtn.style.color = d.locked ? '#f59e0b' : '#d1d4dc';
      lockBtn.textContent = d.locked ? '🔒' : '🔓';
    }
  }

  function closeAllPopovers() {
    ['alu-ct-ind-pop', 'alu-ct-type-pop', 'alu-ct-style-pop'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.remove();
    });
    if (st.indDrawerOpen) {
      st.indDrawerOpen = false;
      renderIndicatorLegend();
    }
  }

  function toggleChartTypePopover(anchorBtn) {
    const existing = document.getElementById('alu-ct-type-pop');
    closeAllPopovers();
    if (existing) return;

    const pop = document.createElement('div');
    pop.id = 'alu-ct-type-pop';
    pop.style.cssText = 'position:absolute;top:40px;left:95px;z-index:60;background:#0f172a;border:1px solid #334155;border-radius:12px;padding:6px;display:flex;flex-direction:column;gap:4px;min-width:130px;box-shadow:0 12px 28px rgba(0,0,0,0.65);';
    pop.innerHTML = CHART_TYPES.map(t => `
      <button data-ctype="${t.id}" style="text-align:left;padding:7px 10px;border-radius:8px;border:none;background:${st.chartType === t.id ? '#38bdf8' : 'transparent'};color:${st.chartType === t.id ? '#090d16' : '#f1f5f9'};font-size:11px;font-weight:700;cursor:pointer;">
        ${t.label}
      </button>
    `).join('');
    document.getElementById('alu-ct-root').appendChild(pop);

    pop.querySelectorAll('[data-ctype]').forEach(b => {
      b.onclick = () => {
        st.chartType = b.dataset.ctype;
        saveLocalState();
        const lbl = CHART_TYPES.find(x => x.id === st.chartType)?.label || 'Candles';
        if (anchorBtn) anchorBtn.textContent = lbl + ' ▾';
        closeAllPopovers();
        renderCanvas();
      };
    });
  }

  function toggleIndicatorsPopover() {
    const existing = document.getElementById('alu-ct-ind-pop');
    closeAllPopovers();
    if (existing) return;

    const pop = document.createElement('div');
    pop.id = 'alu-ct-ind-pop';
    pop.style.cssText = 'position:absolute;top:40px;left:12px;z-index:60;background:#0f172a;border:1px solid #334155;border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:6px;width:255px;max-height:72vh;overflow-y:auto;box-shadow:0 12px 28px rgba(0,0,0,0.75);';

    let activeIndTab = 'regular';
    const renderPopContent = () => {
      const vipAllowed = isVipTrialAllowed();
      const myInds = typeof window.__aluGetMyIndicators === 'function' ? window.__aluGetMyIndicators() : [];
      const vipList = Array.isArray(window.VIP_INDICATOR_CATALOG) ? window.VIP_INDICATOR_CATALOG : VIP_INDICATOR_CATALOG;
      const activeCustom = getCustomActiveList();

      pop.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;padding-bottom:4px;border-bottom:1px solid #1e293b;">
          <span style="font-size:10px;font-weight:800;color:#38bdf8;">+ PILIH INDIKATOR CHART-Z</span>
          <button type="button" id="alu-indpop-close" style="background:none;border:none;color:#94a3b8;font-weight:700;cursor:pointer;">✕</button>
        </div>

        <!-- 3 Kavling Tab: Regular | VIP | My Indicator -->
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;background:#090d16;padding:3px;border-radius:9px;border:1px solid #1e293b;">
          <button type="button" data-ind-tab="regular" style="padding:5px 2px;border-radius:6px;border:none;font-size:9.5px;font-weight:800;cursor:pointer;background:${activeIndTab === 'regular' ? '#38bdf8' : 'transparent'};color:${activeIndTab === 'regular' ? '#090d16' : '#94a3b8'};">Regular</button>
          <button type="button" data-ind-tab="vip" style="padding:5px 2px;border-radius:6px;border:none;font-size:9.5px;font-weight:800;cursor:pointer;background:${activeIndTab === 'vip' ? '#fbbf24' : 'transparent'};color:${activeIndTab === 'vip' ? '#090d16' : '#fbbf24'};">${vipAllowed ? '👑 VIP' : '🔒 VIP'}</button>
          <button type="button" data-ind-tab="my" style="padding:5px 2px;border-radius:6px;border:none;font-size:9.5px;font-weight:800;cursor:pointer;background:${activeIndTab === 'my' ? '#a855f7' : 'transparent'};color:${activeIndTab === 'my' ? '#ffffff' : '#c084fc'};">✨ My Indi</button>
        </div>

        ${activeIndTab === 'regular' ? `
          <div style="font-size:9px;color:#64748b;">Aktif selama masa akses berlaku.</div>
          <div style="display:flex;flex-direction:column;gap:4px;">
            ${INDICATOR_CATALOG.map(cat => `
              <button type="button" data-add-ind="${cat.type}" style="display:flex;align-items:center;justify-content:space-between;padding:7px 9px;border-radius:8px;border:1px solid #1e293b;background:#090d16;color:#f1f5f9;font-size:11px;font-weight:600;text-align:left;cursor:pointer;">
                <span>${cat.name}</span>
                <span style="color:#38bdf8;font-weight:900;font-size:13px;">+</span>
              </button>
            `).join('')}
          </div>
        ` : activeIndTab === 'vip' ? `
          <div style="display:flex;flex-direction:column;gap:6px;">
            ${!vipAllowed ? `
              <div style="padding:10px;border-radius:9px;background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.4);color:#fca5a5;font-size:10px;line-height:1.45;">
                🔒 <b>Akses Trial 10 Hari Habis</b><br>Indikator VIP hanya bisa dipakai selama 10 hari pertama masa Trial. Upgrade ke VIP untuk membuka kembali.
              </div>
            ` : `
              <div style="padding:6px 8px;border-radius:8px;background:rgba(251,191,36,0.12);border:1px solid rgba(251,191,36,0.35);color:#fde68a;font-size:9.5px;">
                👑 Kavling Indikator VIP ${String(window.__userStatus || '').toLowerCase() === 'trial' ? '(Trial Maks 10 Hari)' : '(Aktif)'}
              </div>
              ${vipList.length ? vipList.map(v => `
                <div style="display:flex;align-items:center;gap:4px;">
                  <button type="button" data-add-vip="${v.id}" style="flex:1;display:flex;align-items:center;justify-content:space-between;padding:7px 9px;border-radius:8px;border:1px solid ${v.active ? '#fbbf24' : '#334155'};background:#090d16;color:#fef3c7;font-size:10.5px;font-weight:700;text-align:left;cursor:pointer;min-width:0;">
                    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">👑 ${v.name}</span>
                    <span style="color:#fbbf24;font-weight:900;font-size:12px;margin-left:6px;">${v.active ? '✓' : '+'}</span>
                  </button>
                  <button type="button" data-cfg-vip="${v.id}" title="Setting" style="padding:7px 8px;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#38bdf8;font-size:11px;font-weight:700;cursor:pointer;">⚙</button>
                </div>
              `).join('') : `
                <div style="padding:12px 8px;border-radius:8px;border:1px dashed #475569;background:#090d16;color:#94a3b8;font-size:10px;text-align:center;line-height:1.4;">
                  Kavling VIP siap digunakan.<br>Indikator Pine Script VIP akan tampil di sini setelah ditambahkan.
                </div>
              `}
            `}
          </div>
        ` : `
          <div style="display:flex;flex-direction:column;gap:6px;">
            <button type="button" id="alu-open-create-my-ind" style="width:100%;padding:8px 10px;border-radius:9px;border:1px solid ${vipAllowed ? '#a855f7' : '#7f1d1d'};background:${vipAllowed ? 'linear-gradient(90deg, rgba(168,85,247,0.28), rgba(56,189,248,0.22))' : 'rgba(69,10,10,0.45)'};color:${vipAllowed ? '#f3e8ff' : '#fca5a5'};font-size:11px;font-weight:800;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;">
              <span>${vipAllowed ? '✨ Create My Indicator' : '🔒 Create My Indicator (Trial 10 Hari Habis)'}</span>
            </button>
            ${myInds.length ? myInds.map(mi => `
              <div style="display:flex;align-items:center;justify-content:space-between;padding:6px 8px;border-radius:8px;border:1px solid ${mi.active ? '#a855f7' : '#1e293b'};background:#090d16;font-size:10.5px;">
                <span style="color:${mi.active ? '#e9d5ff' : '#cbd5e1'};font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:145px;">${mi.name}</span>
                <div style="display:flex;gap:4px;">
                  <button type="button" data-cfg-custom="${mi.id}" title="Setting" style="padding:3px 6px;border-radius:6px;border:1px solid #334155;background:#0f172a;color:#38bdf8;font-size:10px;font-weight:700;cursor:pointer;">⚙</button>
                  <button type="button" data-toggle-my="${mi.id}" style="padding:3px 7px;border-radius:6px;border:none;background:${mi.active ? '#10b981' : '#1e293b'};color:${mi.active ? '#052e16' : '#38bdf8'};font-size:10px;font-weight:800;cursor:pointer;">${mi.active ? 'ON' : '+'}</button>
                  <button type="button" data-del-my="${mi.id}" style="padding:3px 6px;border-radius:6px;border:none;background:#450a0a;color:#fca5a5;font-size:10px;font-weight:700;cursor:pointer;">✕</button>
                </div>
              </div>
            `).join('') : '<div style="font-size:10px;color:#64748b;text-align:center;padding:8px;">Belum ada My Indicator. Klik tombol di atas untuk membuat.</div>'}
          </div>
        `}

        <div style="font-size:10px;font-weight:800;color:#94a3b8;padding-top:4px;border-top:1px solid #1e293b;">
          TERPASANG (${st.activeIndicators.length + activeCustom.length})
        </div>
        <div style="display:flex;flex-direction:column;gap:4px;">
          ${(st.activeIndicators.length || activeCustom.length) ? `
            ${st.activeIndicators.map(ind => `
              <div style="display:flex;align-items:center;justify-content:space-between;padding:5px 8px;border-radius:8px;background:#1e293b;font-size:10.5px;">
                <span style="color:${ind.color || '#38bdf8'};font-weight:700;font-family:monospace;">${formatIndicatorTitle(ind)}</span>
                <div style="display:flex;gap:4px;">
                  <button type="button" data-cfg-ind="${ind.uid}" style="padding:3px 7px;border-radius:6px;border:none;background:#0f172a;color:#38bdf8;font-size:10px;font-weight:700;">⚙</button>
                  <button type="button" data-del-ind="${ind.uid}" style="padding:3px 7px;border-radius:6px;border:none;background:#450a0a;color:#fca5a5;font-size:10px;font-weight:700;">✕</button>
                </div>
              </div>
            `).join('')}
            ${activeCustom.map(ci => `
              <div style="display:flex;align-items:center;justify-content:space-between;padding:5px 8px;border-radius:8px;background:${ci.isVip ? '#231c0d' : '#1e1b2e'};border:1px solid ${ci.isVip ? 'rgba(251,191,36,0.4)' : 'rgba(168,85,247,0.35)'};font-size:10.5px;">
                <span style="color:${ci.isVip ? '#fde68a' : '#e9d5ff'};font-weight:700;font-family:monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:135px;">${ci.isVip ? '👑' : '✨'} ${ci.name}</span>
                <div style="display:flex;gap:4px;">
                  ${ci.isVip ? `<button type="button" data-cfg-vip="${ci.id}" style="padding:3px 7px;border-radius:6px;border:none;background:#0f172a;color:#38bdf8;font-size:10px;font-weight:700;cursor:pointer;">⚙</button>` : `<button type="button" data-cfg-custom="${ci.id}" style="padding:3px 7px;border-radius:6px;border:none;background:#0f172a;color:#38bdf8;font-size:10px;font-weight:700;cursor:pointer;">⚙</button>`}
                  <button type="button" data-rem-custom="${ci.id}" data-is-vip="${ci.isVip ? '1' : '0'}" style="padding:3px 7px;border-radius:6px;border:none;background:#450a0a;color:#fca5a5;font-size:10px;font-weight:700;cursor:pointer;">✕</button>
                </div>
              </div>
            `).join('')}
          ` : '<div style="font-size:10px;color:#64748b;text-align:center;padding:6px;">Belum ada indikator aktif</div>'}
        </div>
      `;

      const closeBtn = pop.querySelector('#alu-indpop-close');
      if (closeBtn) closeBtn.onclick = () => closeAllPopovers();
      pop.querySelectorAll('[data-ind-tab]').forEach(b => {
        b.onclick = () => { activeIndTab = b.dataset.indTab; renderPopContent(); };
      });
      pop.querySelectorAll('[data-add-ind]').forEach(btn => {
        btn.onclick = () => { addIndicatorInstance(btn.dataset.addInd); renderPopContent(); };
      });
      pop.querySelectorAll('[data-cfg-vip]').forEach(btn => {
        btn.onclick = () => {
          const vid = btn.dataset.cfgVip;
          closeAllPopovers();
          if (typeof window.__aluOpenVipSettingsModal === 'function') window.__aluOpenVipSettingsModal(vid);
        };
      });
      pop.querySelectorAll('[data-cfg-custom]').forEach(btn => {
        btn.onclick = () => {
          const cid = btn.dataset.cfgCustom;
          closeAllPopovers();
          if (typeof window.__aluOpenCustomIndSettingsModal === 'function') window.__aluOpenCustomIndSettingsModal(cid);
        };
      });
      pop.querySelectorAll('[data-add-vip]').forEach(btn => {
        btn.onclick = () => {
          if (typeof window.__aluToggleVipIndicator === 'function') {
            window.__aluToggleVipIndicator(btn.dataset.addVip);
            renderPopContent();
          }
        };
      });
      const createMyBtn = pop.querySelector('#alu-open-create-my-ind');
      if (createMyBtn) {
        createMyBtn.onclick = () => {
          closeAllPopovers();
          if (typeof window.__aluOpenCreateIndicatorModal === 'function') {
            window.__aluOpenCreateIndicatorModal();
          }
        };
      }
      pop.querySelectorAll('[data-rem-custom]').forEach(btn => {
        btn.onclick = () => {
          if (btn.dataset.isVip === '1' && typeof window.__aluToggleVipIndicator === 'function') {
            window.__aluToggleVipIndicator(btn.dataset.remCustom);
          } else if (typeof window.__aluToggleMyIndicator === 'function') {
            window.__aluToggleMyIndicator(btn.dataset.remCustom);
          }
          renderPopContent();
          resizeCanvas();
        };
      });
      pop.querySelectorAll('[data-toggle-my]').forEach(btn => {
        btn.onclick = () => {
          if (typeof window.__aluToggleMyIndicator === 'function') {
            window.__aluToggleMyIndicator(btn.dataset.toggleMy);
            renderPopContent();
            resizeCanvas();
          }
        };
      });
      pop.querySelectorAll('[data-del-my]').forEach(btn => {
        btn.onclick = () => {
          if (typeof window.__aluDeleteMyIndicator === 'function') {
            window.__aluDeleteMyIndicator(btn.dataset.delMy);
            renderPopContent();
            resizeCanvas();
          }
        };
      });
      pop.querySelectorAll('[data-cfg-ind]').forEach(btn => {
        btn.onclick = () => { const uid = btn.dataset.cfgInd; closeAllPopovers(); openIndicatorSettingsModal(uid); };
      });
      pop.querySelectorAll('[data-del-ind]').forEach(btn => {
        btn.onclick = () => { removeIndicatorInstance(btn.dataset.delInd); renderPopContent(); };
      });
    };

    renderPopContent();
    document.getElementById('alu-ct-root').appendChild(pop);
  }

  function openSymbolModal() {
    closeAllPopovers();
    let modal = document.getElementById('alu-ct-modal');
    if (modal) { modal.style.display = 'flex'; renderSymbolList('', 'ALL'); return; }

    modal = document.createElement('div');
    modal.id = 'alu-ct-modal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(2,6,23,0.94);display:flex;flex-direction:column;padding:14px;color:#f8fafc;font-family:sans-serif;';
    modal.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <strong style="font-size:15px;color:#38bdf8;">Chart-Z • Pilih Pair Biquote (<span id="alu-ct-count">0</span>)</strong>
        <button id="alu-ct-close" style="background:#1e293b;color:#fff;border:none;border-radius:8px;padding:6px 12px;font-weight:700;">✕</button>
      </div>
      <input id="alu-ct-search" type="text" placeholder="Cari pair (XAUUSD, US30, EURJPY, AAPL, BTCUSD)..."
        style="width:100%;box-sizing:border-box;padding:10px 12px;border-radius:10px;border:1px solid #334155;background:#0f172a;color:#fff;font-size:14px;margin-bottom:8px;outline:none;" />
      <div id="alu-ct-cats" style="display:flex;gap:6px;overflow-x:auto;padding-bottom:8px;margin-bottom:6px;">
        ${['FAV', 'ALL', 'METALS', 'FOREX', 'CRYPTO', 'INDICES', 'COMMODITIES', 'STOCKS']
          .map(c => `<button class="alu-ct-catbtn" data-cat="${c}" style="padding:5px 10px;border-radius:999px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-size:11px;white-space:nowrap;">${c}</button>`).join('')}
      </div>
      <div id="alu-ct-list" style="flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:6px;"></div>
    `;
    document.body.appendChild(modal);

    let activeCat = 'ALL';
    const searchEl = modal.querySelector('#alu-ct-search');
    modal.querySelector('#alu-ct-close').onclick = () => { modal.style.display = 'none'; };
    searchEl.oninput = () => renderSymbolList(searchEl.value, activeCat);
    modal.querySelectorAll('.alu-ct-catbtn').forEach(b => {
      b.onclick = () => { activeCat = b.dataset.cat; renderSymbolList(searchEl.value, activeCat); };
    });
    renderSymbolList('', 'ALL');
  }

  function renderSymbolList(query, cat) {
    const listEl = document.getElementById('alu-ct-list');
    const countEl = document.getElementById('alu-ct-count');
    if (!listEl) return;
    const reg = window.__aluChartMarkets;
    const allKeys = reg ? reg.keys : ['XAUUSD', 'BTCUSD'];
    const favs = new Set(reg ? reg.getFavorites() : []);
    if (countEl) countEl.textContent = allKeys.length;

    const q = String(query || '').trim().toUpperCase();
    const filtered = allKeys.filter(sym => {
      const m = reg ? reg.getMeta(sym) : { category: 'ALL', desc: sym };
      if (cat === 'FAV' && !favs.has(sym)) return false;
      if (cat !== 'ALL' && cat !== 'FAV' && m.category !== cat) return false;
      if (q && !sym.toUpperCase().includes(q) && !(m.desc || '').toUpperCase().includes(q)) return false;
      return true;
    }).slice(0, 150);

    listEl.innerHTML = filtered.map(sym => {
      const m = reg ? reg.getMeta(sym) : { category: '', desc: sym };
      const isFav = favs.has(sym);
      return `
        <div class="alu-ct-row" data-sym="${sym}" style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:#0f172a;border:1px solid ${sym === st.symbol ? '#38bdf8' : '#1e293b'};">
          <div>
            <div style="font-weight:700;font-size:14px;">${sym} <span style="font-size:10px;color:#94a3b8;font-weight:400;">${m.category}</span></div>
            <div style="font-size:11px;color:#64748b;">${m.desc}</div>
          </div>
          <button class="alu-ct-fav" data-fav="${sym}" style="background:none;border:none;font-size:18px;color:${isFav ? '#38bdf8' : '#475569'};padding:4px 8px;">★</button>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.alu-ct-row').forEach(row => {
      row.onclick = ev => {
        if (ev.target && ev.target.dataset && ev.target.dataset.fav) return;
        const sym = row.dataset.sym;
        document.getElementById('alu-ct-modal').style.display = 'none';
        selectSymbol(sym);
      };
    });
    listEl.querySelectorAll('.alu-ct-fav').forEach(btn => {
      btn.onclick = ev => {
        ev.stopPropagation();
        if (reg) reg.toggleFavorite(btn.dataset.fav);
        renderSymbolList(query, cat);
      };
    });
  }

  function resizeCanvas() {
    const root = document.getElementById('alu-ct-root');
    const wrap = document.getElementById('alu-ct-wrap');
    if (!root || !wrap || !canvas || !ctx) return;

    const isFs = document.body.classList.contains('alu-chart-fullscreen');
    if (isFs) {
      root.style.height = 'calc(100dvh - 8px)';
    } else {
      const topPos = Math.max(0, root.getBoundingClientRect().top);
      let bottomNavH = 60;
      document.querySelectorAll('nav, .bottom-nav, #bottom-nav, [class*="nav"]').forEach(n => {
        const r = n.getBoundingClientRect();
        if (r.height >= 42 && r.height <= 90 && r.bottom >= window.innerHeight - 10 && r.width > window.innerWidth * 0.7) {
          bottomNavH = r.height;
        }
      });
      const availH = Math.max(300, Math.floor(window.innerHeight - topPos - bottomNavH - 6));
      root.style.height = `${availH}px`;
    }

    const rect = wrap.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const dpr = window.devicePixelRatio || 1;
      width = rect.width;
      height = rect.height;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderCanvas();
    }
  }

  function mountChartTab() {
    const container = document.getElementById('pane-chart');
    if (!container || container.dataset.mounted) return;
    container.dataset.mounted = '1';

    const curTypeLabel = CHART_TYPES.find(x => x.id === st.chartType)?.label || 'Candles';

    container.innerHTML = `
      <div id="alu-ct-root" style="position:relative;display:flex;flex-direction:column;height:calc(100dvh - 76px);min-height:320px;background:#090d16;color:#f8fafc;font-family:sans-serif;user-select:none;border-radius:14px;overflow:hidden;border:1px solid rgba(255,255,255,0.08);">
        <!-- Header Bar Chart-Z (Bersih tanpa WS & Harga di atas) -->
        <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 7px;background:#0f172a;border-bottom:1px solid #1e293b;gap:4px;flex-wrap:nowrap;">
          <div style="display:flex;align-items:center;gap:4px;overflow-x:auto;flex:1;min-width:0;">
            <button id="alu-ct-picker" style="display:flex;align-items:center;gap:4px;background:#1e293b;color:#fff;border:1px solid #334155;border-radius:7px;padding:4px 7px;font-weight:800;font-size:11px;white-space:nowrap;">
              <span id="alu-ct-sym">${st.symbol}</span>
              <span id="alu-ct-cat" style="font-size:7.5px;padding:1px 4px;border-radius:4px;background:#334155;color:#cbd5e1;">BIQUOTE</span>
              <span>▾</span>
            </button>
            <button id="alu-ct-typebtn" style="background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:7px;padding:4px 6px;font-size:10px;font-weight:700;white-space:nowrap;">
              ${curTypeLabel} ▾
            </button>
            <button id="alu-ct-indbtn" style="background:#1e293b;color:#38bdf8;border:1px solid #334155;border-radius:7px;padding:4px 6px;font-size:10px;font-weight:700;white-space:nowrap;">
              + ƒx
            </button>
            ${TFS.map(tf => `<button class="alu-ct-tf" data-tf="${tf}" style="padding:3.5px 6px;border-radius:6px;border:none;font-size:10px;text-transform:uppercase;">${tf}</button>`).join('')}
          </div>
          <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">
            <button id="alu-ct-capbtn" title="Capture & Download Gambar Chart" style="padding:4px 6px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#34d399;font-size:11px;font-weight:800;">📷</button>
            <button id="alu-ct-reset" title="Auto Fit" style="padding:4px 6px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:10px;font-weight:700;">Auto</button>
            <button id="alu-ct-fsbtn" title="Fullscreen" style="padding:4px 6px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#38bdf8;font-size:11px;font-weight:800;">⛶</button>
          </div>
        </div>

        <!-- Main Canvas Wrap -->
        <div id="alu-ct-wrap" style="flex:1;position:relative;overflow:hidden;">
          <canvas id="alu-ct-canvas" style="display:block;width:100%;height:100%;touch-action:none;"></canvas>

          <!-- 1-Click Installed Indicators Shortcut Pill + Dropdown -->
          <div id="alu-ct-indlegend" style="position:absolute;top:6px;left:6px;z-index:22;"></div>

          <!-- Floating TradingView Selection Bar saat Tool Dipilih -->
          <div id="alu-ct-selbar" style="display:none;position:absolute;top:38px;left:8px;z-index:25;background:#1e222d;border:1px solid #363a45;border-radius:10px;padding:4px 6px;gap:4px;align-items:center;box-shadow:0 8px 24px rgba(0,0,0,0.65);">
            <button id="alu-ct-colcycle" title="Ganti Warna" style="padding:4px 6px;border-radius:6px;border:none;background:#2a2e39;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;">
              <span id="alu-sel-col-dot" style="width:12px;height:12px;border-radius:50%;background:#38bdf8;border:1.5px solid #fff;"></span>
            </button>
            <button id="alu-ct-lwcycle" title="Ketebalan Garis" style="padding:4px 7px;border-radius:6px;border:none;background:#2a2e39;color:#d1d4dc;font-size:10.5px;font-weight:700;cursor:pointer;">≡ px</button>
            <button id="alu-ct-editbtn" title="Pengaturan Tool" style="padding:4px 8px;border-radius:6px;border:none;background:#2962ff;color:#ffffff;font-size:10.5px;font-weight:700;cursor:pointer;">⚙ Setting</button>
            <button id="alu-ct-lockbtn" title="Kunci / Buka Kunci" style="padding:4px 7px;border-radius:6px;border:none;background:#2a2e39;color:#d1d4dc;font-size:11px;cursor:pointer;">🔓</button>
            <button id="alu-ct-clonebtn" title="Gandakan" style="padding:4px 7px;border-radius:6px;border:none;background:#2a2e39;color:#d1d4dc;font-size:10.5px;font-weight:700;cursor:pointer;">⧉</button>
            <button id="alu-ct-del" title="Hapus" style="padding:4px 7px;border-radius:6px;border:none;background:#3a1d24;color:#f87171;font-size:10.5px;font-weight:700;cursor:pointer;">🗑</button>
          </div>
        </div>

        <!-- Toolbar Bawah TradingView Style -->
        <div style="display:flex;align-items:center;gap:5px;padding:5px 7px;background:#131722;border-top:1px solid #2a2e39;overflow-x:auto;scrollbar-width:none;">
          <button id="alu-ct-cursor-btn" title="Kursor / Crosshair" style="padding:5px 7px;border-radius:7px;border:1px solid #2a2e39;background:#1e222d;color:#d1d4dc;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;">${getTvToolSvg('cursor', 16)}</button>
          <button id="alu-ct-pencil-btn" title="Gambar (Alat TradingView)" style="padding:5px 9px;border-radius:7px;border:1px solid #2a2e39;background:#1e222d;color:#d1d4dc;display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:600;white-space:nowrap;cursor:pointer;">
            <svg width="14" height="14" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4l4 4-9.5 9.5H6.5v-4L16 4z"/><path d="M13.5 6.5l4 4"/></svg>
            <span>Gambar</span>
          </button>
          <button id="alu-ct-magbtn" title="Magnet OHLC" style="padding:5px 7px;border-radius:7px;border:1px solid #2a2e39;background:#1e222d;color:#868993;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;">${getTvToolSvg('magnet', 16)}</button>
          <button id="alu-ct-staybtn" title="Tetap Mode Gambar" style="padding:5px 7px;border-radius:7px;border:1px solid #2a2e39;background:#1e222d;color:#868993;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;">${getTvToolSvg('stay_drawing', 16)}</button>
          <button id="alu-ct-stylebtn" title="Style Default Garis & Huruf" style="padding:5px 8px;border-radius:7px;border:1px solid #2a2e39;background:#1e222d;color:#d1d4dc;display:inline-flex;align-items:center;gap:4px;font-size:10px;font-weight:600;white-space:nowrap;cursor:pointer;"></button>
          <div id="alu-ct-favbar" style="display:flex;align-items:center;gap:4px;overflow-x:auto;"></div>
          <button id="alu-ct-clear" title="Hapus Semua Gambar" style="margin-left:auto;padding:5px 7px;border-radius:7px;border:1px solid #2a2e39;background:#1e222d;color:#d1d4dc;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;">${getTvToolSvg('clear_all', 15)}</button>
        </div>
      </div>
    `;

    canvas = document.getElementById('alu-ct-canvas');
    ctx = canvas.getContext('2d');
    new ResizeObserver(resizeCanvas).observe(document.getElementById('alu-ct-wrap'));
    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('orientationchange', () => setTimeout(resizeCanvas, 120));

    // Pantau perpindahan tab untuk auto-hide disclaimer saat Chart-Z aktif
    new MutationObserver(syncChartChromeState).observe(container, { attributes: true, attributeFilter: ['class', 'style'] });
    document.addEventListener('click', () => setTimeout(syncChartChromeState, 30));

    document.getElementById('alu-ct-picker').onclick = openSymbolModal;
    document.getElementById('alu-ct-typebtn').onclick = e => toggleChartTypePopover(e.currentTarget);
    document.getElementById('alu-ct-indbtn').onclick = toggleIndicatorsPopover;
    document.getElementById('alu-ct-capbtn').onclick = captureChartImage;
    document.getElementById('alu-ct-pencil-btn').onclick = openToolsDrawer;
    document.getElementById('alu-ct-stylebtn').onclick = toggleDefaultStylePopover;
    document.getElementById('alu-ct-fsbtn').onclick = () => {
      document.body.classList.toggle('alu-chart-fullscreen');
      resizeCanvas();
    };
    document.getElementById('alu-ct-reset').onclick = () => {
      st.barWidth = 8.5;
      st.rightOffset = 7;
      st.priceScaleZoom = 1;
      st.pricePanOffset = 0;
      renderCanvas();
    };
    document.querySelectorAll('.alu-ct-tf').forEach(b => { b.onclick = () => selectTf(b.dataset.tf); });
    document.getElementById('alu-ct-cursor-btn').onclick = () => {
      st.tool = 'cursor';
      updateToolButtons();
      closeAllPopovers();
    };

    document.getElementById('alu-ct-magbtn').onclick = () => handleUtilityTool('magnet');
    document.getElementById('alu-ct-staybtn').onclick = () => handleUtilityTool('stay_drawing');
    document.getElementById('alu-ct-colcycle').onclick = () => {
      if (!st.selectedId) return;
      const d = getDrawings().find(x => x.id === st.selectedId);
      if (!d) return;
      const curIdx = PALETTE.indexOf(d.color || '#38bdf8');
      d.color = PALETTE[(curIdx + 1) % PALETTE.length];
      updateSelectionToolbar();
      scheduleSaveDrawings();
      renderCanvas();
    };
    document.getElementById('alu-ct-lwcycle').onclick = () => {
      if (!st.selectedId) return;
      const d = getDrawings().find(x => x.id === st.selectedId);
      if (!d) return;
      const curIdx = LINE_WIDTH_PRESETS.indexOf(Number(d.lineWidth) || 1.5);
      d.lineWidth = LINE_WIDTH_PRESETS[(curIdx + 1) % LINE_WIDTH_PRESETS.length];
      scheduleSaveDrawings();
      renderCanvas();
    };
    document.getElementById('alu-ct-lockbtn').onclick = () => {
      if (!st.selectedId) return;
      const d = getDrawings().find(x => x.id === st.selectedId);
      if (!d) return;
      d.locked = !d.locked;
      updateSelectionToolbar();
      scheduleSaveDrawings();
    };
    document.getElementById('alu-ct-editbtn').onclick = openEditToolModal;
    document.getElementById('alu-ct-clonebtn').onclick = cloneSelectedTool;
    document.getElementById('alu-ct-del').onclick = () => {
      if (!st.selectedId) return;
      st.drawingsBySymbol[st.symbol] = getDrawings().filter(x => x.id !== st.selectedId);
      st.selectedId = null;
      updateSelectionToolbar();
      scheduleSaveDrawings();
      renderCanvas();
    };
    document.getElementById('alu-ct-clear').onclick = () => {
      if (!confirm(`Hapus semua coretan di ${st.symbol}?`)) return;
      st.drawingsBySymbol[st.symbol] = [];
      st.selectedId = null;
      updateSelectionToolbar();
      scheduleSaveDrawings();
      renderCanvas();
    };

    setInterval(() => {
      if (isChartTabActive() && st.bid > 0) renderCanvas();
    }, 250);

    bindCanvasEvents();
    renderIndicatorLegend();
    renderFavQuickBar();
    updateStyleBadgeButton();
    updateTfButtons();
    updateToolButtons();
    updatePriceHeader();
    syncChartChromeState();
    loadCandles();
    loadDrawingsFromGitHub();
    connectChartWs();
    // v-fix: penjaga - jika poller harga belum/tidak berjalan, nyalakan lagi (mis. login selesai setelah mount)
    setInterval(() => {
      if (!isChartTabActive()) return;
      if (!fallbackTimer) startFallbackPoll();
      if (!st.candles.length && !loadingCandles) loadCandles();
    }, 5000);
  }

  window.__aluChartTab = {
    mount: mountChartTab,
    redraw: () => { renderIndicatorLegend(); resizeCanvas(); },
    onShow() {
      mountChartTab();
      syncChartChromeState();
      setTimeout(resizeCanvas, 60);
      if (!st.candles.length && !loadingCandles) loadCandles();
    },
    selectSymbol,
    selectTf,
    reloadDrawings: loadDrawingsFromGitHub,
    capture: captureChartImage,
  };

  window.addEventListener('load', () => setTimeout(() => { mountChartTab(); syncChartChromeState(); }, 400));
  setTimeout(() => { mountChartTab(); syncChartChromeState(); }, 900);
})();
