// Bağımsız brute-force ile çapraz doğrulama.
// Referans çözücü, çekirdek DP'den FARKLI bir üretimle (her meldi doğrudan,
// "en küçük taş" kısıtı olmadan üretip) aynı bv[k] dizisini hesaplar.
// İkisi yüzlerce rastgele elde aynı sonucu verirse DP doğrulanmış olur.

import {
  NUM_COLORS, MAX_NUM, N_TYPES, DEFAULT_CONFIG, idx, numOf, colorOf,
} from '../src/rules.js';
import { _internal } from '../src/solver.js';

const NEG = -Infinity;
const cfg = { ...DEFAULT_CONFIG, maxJokerPerMeld: Number(process.argv[3] || DEFAULT_CONFIG.maxJokerPerMeld) };

// --- referans: tüm geçerli melder (kanonik kısıt YOK) ---
function allMelds(counts, wilds, pairsMode) {
  const out = [];
  const K = cfg.maxJokerPerMeld;
  if (pairsMode) {
    for (let i = 0; i < N_TYPES; i++) {
      const n = numOf(i), c = colorOf(i);
      if (counts[i] >= 2) out.push({ size: 2, value: 2 * n, wilds: 0, real: [i, i] });
      if (counts[i] >= 1 && wilds >= 1 && K >= 1) out.push({ size: 2, value: 2 * n, wilds: 1, real: [i] });
    }
    return out;
  }
  // gruplar: her sayı, mevcut renklerin her altkümesi + joker
  for (let n = 1; n <= MAX_NUM; n++) {
    const present = [];
    for (let c = 0; c < NUM_COLORS; c++) if (counts[idx(n, c)] > 0) present.push(c);
    const P = present.length;
    for (let mask = 1; mask < (1 << P); mask++) {
      const cols = [];
      for (let b = 0; b < P; b++) if (mask & (1 << b)) cols.push(present[b]);
      const R = cols.length;
      for (let w = 0; w <= K && w <= wilds; w++) {
        const total = R + w;
        if (total < 3 || total > 4) continue;
        out.push({ size: total, value: n * total, wilds: w, real: cols.map((c) => idx(n, c)) });
      }
    }
  }
  // seriler: her renk, her başlangıç, her uzunluk, her joker yerleşimi
  for (let c = 0; c < NUM_COLORS; c++) {
    for (let s = 1; s <= MAX_NUM; s++) {
      for (let len = 3; s + len - 1 <= MAX_NUM; len++) {
        const positions = [];
        for (let p = s; p <= s + len - 1; p++) positions.push(p);
        // joker konumlarının altkümeleri (boyut <= K)
        const enumWild = (chosenWild) => {
          const missingForced = positions.filter((p) => counts[idx(p, c)] === 0 && !chosenWild.includes(p));
          if (missingForced.length > 0) return; // kapsanmamış boşluk
          const wpos = chosenWild;
          if (wpos.length > K || wpos.length > wilds) return;
          const real = positions.filter((p) => !wpos.includes(p)).map((p) => idx(p, c));
          if (real.length === 0) return; // en az 1 gerçek taş
          // gerçek konumlarda taş olmalı
          for (const p of positions) if (!wpos.includes(p) && counts[idx(p, c)] === 0) return;
          out.push({ size: len, value: positions.reduce((a, b) => a + b, 0), wilds: wpos.length, real });
        };
        // joker konumu olarak: zorunlu boşluklar + isteğe bağlı ekler, boyut<=K
        const gaps = positions.filter((p) => counts[idx(p, c)] === 0);
        if (gaps.length > K) continue;
        const avail = positions.filter((p) => counts[idx(p, c)] > 0);
        const budget = K - gaps.length;
        const addSubsets = (arr, kk, cb) => {
          const combo = [];
          (function rec(start) {
            if (combo.length === kk) { cb(combo.slice()); return; }
            for (let i = start; i < arr.length; i++) { combo.push(arr[i]); rec(i + 1); combo.pop(); }
          })(0);
        };
        for (let add = 0; add <= budget && add <= avail.length; add++) {
          if (gaps.length + add > wilds) break;
          addSubsets(avail, add, (sub) => enumWild([...gaps, ...sub]));
        }
      }
    }
  }
  return out;
}

function keyOf(counts, wilds) { let s = ''; for (let i = 0; i < counts.length; i++) s += counts[i]; return s + '|' + wilds; }

function bruteBV(counts, wilds, pairsMode, memo) {
  const key = keyOf(counts, wilds);
  const hit = memo.get(key); if (hit) return hit;
  let total = wilds; for (let i = 0; i < counts.length; i++) total += counts[i];
  const res = new Array(total + 1).fill(NEG); res[0] = 0;
  for (const m of allMelds(counts, wilds, pairsMode)) {
    const cM = counts.slice(); for (const ri of m.real) cM[ri]--;
    const ok = cM.every((x) => x >= 0); if (!ok) continue;
    const child = bruteBV(cM, wilds - m.wilds, pairsMode, memo);
    for (let i = 0; i < child.length; i++) {
      if (child[i] === NEG) continue;
      const j = i + m.size; const v = child[i] + m.value;
      if (v > res[j]) res[j] = v;
    }
  }
  memo.set(key, res);
  return res;
}

function randomHand(size) {
  const counts = new Array(N_TYPES).fill(0);
  let placed = 0;
  while (placed < size) {
    const i = Math.floor(Math.random() * N_TYPES);
    if (counts[i] < 2) { counts[i]++; placed++; }
  }
  const wilds = Math.floor(Math.random() * 4); // 0..3
  return { counts, wilds };
}

function cmpBV(a, b) {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const av = i < a.length ? a[i] : NEG;
    const bv = i < b.length ? b[i] : NEG;
    if (av !== bv) return `k=${i}: DP=${av} brute=${bv}`;
  }
  return null;
}

const TRIALS = Number(process.argv[2] || 800);
let mismatches = 0, checked = 0;
for (let trial = 0; trial < TRIALS; trial++) {
  const size = 4 + Math.floor(Math.random() * 9); // 4..12 taş
  const { counts, wilds } = randomHand(size);
  for (const pairsMode of [false, true]) {
    const solver = _internal.makeSolver(cfg, pairsMode);
    const dp = solver.f(counts, wilds);
    const brute = bruteBV(counts, wilds, pairsMode, new Map());
    const diff = cmpBV(dp, brute);
    checked++;
    if (diff) {
      mismatches++;
      if (mismatches <= 5) {
        console.error(`UYUŞMAZLIK (pairs=${pairsMode}, wilds=${wilds}): ${diff}`);
        console.error('  el:', counts.map((x, i) => x ? `${x}x${i}` : '').filter(Boolean).join(' '));
      }
    }
  }
}
console.log(`${checked} senaryo kontrol edildi, ${mismatches} uyuşmazlık.`);
process.exitCode = mismatches ? 1 : 0;
