// 101 Okey — temel kurallar, sabitler ve taş modeli.
// Renk indeksleri: 0=Kırmızı, 1=Sarı, 2=Mavi, 3=Siyah.

// Renkler kullanıcının setine kalibre edildi (cal foto'larından): kırmızı,
// turuncu, turkuaz, siyah. (Sıra/indeks korunur: 0,1,2,3.)
export const COLORS = [
  { key: 'red',    tr: 'Kırmızı', hex: '#d12c21' },
  { key: 'orange', tr: 'Turuncu', hex: '#d1743a' },
  { key: 'teal',   tr: 'Turkuaz', hex: '#2bb3bd' },
  { key: 'black',  tr: 'Siyah',   hex: '#2c2c2c' },
];

export const NUM_COLORS = 4;
export const MIN_NUM = 1;
export const MAX_NUM = 13;
export const N_TYPES = NUM_COLORS * MAX_NUM; // 52 normal taş tipi

// Klasik 101 Okey varsayılan kuralları (kullanıcı onayladı):
//  - 1 yalnızca en altta (1-2-3 geçerli, 12-13-1 GEÇERSİZ) -> allowWrap=false
//  - 1 her zaman 1 puan
export const DEFAULT_CONFIG = {
  minOpen: 101,        // el açma puan eşiği
  allowWrap: false,    // köşe dönme (12-13-1) kapalı
  maxJokerPerMeld: 1,  // bir perde en fazla joker (masaya göre ayarlanır)
  minRun: 3,           // en kısa seri
  groupSizes: [3, 4],  // grup/küme boyutları
  pairsToOpen: 5,      // çiftten açma için gereken çift
};

// (n,c) -> 0..51 tip indeksi
export function idx(n, c) { return (n - 1) * NUM_COLORS + c; }
export function numOf(i) { return Math.floor(i / NUM_COLORS) + 1; }
export function colorOf(i) { return i % NUM_COLORS; }

// Gösterge taşından o turun "okey" (gösterge+1, aynı renk) tipini bulur.
// Gösterge 13 ise okey 1 olur (döngü). Gösterge yoksa null.
export function okeyTypeFrom(gosterge) {
  if (!gosterge) return null;
  const n = gosterge.n === MAX_NUM ? MIN_NUM : gosterge.n + 1;
  return { n, c: gosterge.c, type: idx(n, gosterge.c) };
}

export function tileLabel(c, n) {
  return `${COLORS[c].tr} ${n}`;
}
