// 101 Okey çözücüsü — istakadaki taşlardan en iyi dizilimi hesaplar.
//
// Yöntem: "en küçük taşı önce işle" prensibiyle memoize edilen kesin (exact)
// dinamik programlama. Her durum için bv[k] = "tam olarak k taş yerleştiren
// dizilimlerin elde edebileceği MAKSİMUM puan" dizisini döndürür.
// Tek bu dizi üç modu birden besler:
//   - En yüksek puan : max_k bv[k]
//   - En çok taş      : bv[k] tanımlı en büyük k
//   - Açılış (>=101)  : bv[k] >= minOpen olan en büyük k  (=> en az taş bırakır)
// Çift modu ayrı bir DP (yalnız çiftlerden) ile çözülür.
//
// Joker (sahte okey + gösterge ile belirlenen okey taşları) eksik taş yerine
// kullanılır; okey taşları "gerçek değeriyle ya da joker olarak" dallandırılır.

import {
  COLORS, NUM_COLORS, MIN_NUM, MAX_NUM, N_TYPES,
  DEFAULT_CONFIG, idx, numOf, colorOf, okeyTypeFrom,
} from './rules.js';

const NEG = -Infinity;

// ---- küçük yardımcılar -------------------------------------------------

function sum(counts) { let s = 0; for (let i = 0; i < counts.length; i++) s += counts[i]; return s; }

function smallest(counts) {
  for (let i = 0; i < counts.length; i++) if (counts[i] > 0) return i;
  return -1;
}

function keyOf(counts, wilds) {
  // counts değerleri 0..2 -> tek karakter; 52 karakter + joker sayısı
  let s = '';
  for (let i = 0; i < counts.length; i++) s += counts[i];
  return s + '|' + wilds;
}

// extra[] dizisinden tam k elemanlı altkümeleri üretir
function forEachSubset(extra, k, cb) {
  const n = extra.length;
  if (k === 0) { cb([]); return; }
  const combo = [];
  (function rec(start) {
    if (combo.length === k) { cb(combo.slice()); return; }
    for (let i = start; i < n; i++) {
      combo.push(extra[i]);
      rec(i + 1);
      combo.pop();
    }
  })(0);
}

// ---- meld (per) nesnesi kurucuları ------------------------------------

function mkGroup(n0, realColors, w) {
  const real = realColors.map((c) => idx(n0, c));
  const missing = [];
  for (let c = 0; c < NUM_COLORS; c++) if (!realColors.includes(c)) missing.push(c);
  const wildColors = missing.slice(0, w);
  const cells = [];
  for (const c of realColors) cells.push({ c, n: n0, joker: false });
  for (const c of wildColors) cells.push({ joker: true, repr: { c, n: n0 } });
  // gösterim için renk sırasına diz
  cells.sort((a, b) => (a.joker ? a.repr.c : a.c) - (b.joker ? b.repr.c : b.c));
  return { kind: 'group', size: realColors.length + w, value: n0 * (realColors.length + w), wilds: w, real, cells };
}

function mkRun(c0, positions, wposSet) {
  const real = [];
  const cells = [];
  let value = 0;
  for (const p of positions) {
    value += p;
    if (wposSet.has(p)) cells.push({ joker: true, repr: { c: c0, n: p } });
    else { real.push(idx(p, c0)); cells.push({ c: c0, n: p, joker: false }); }
  }
  return { kind: 'run', size: positions.length, value, wilds: wposSet.size, real, cells };
}

function mkPair(c0, n0, w) {
  const real = w === 0 ? [idx(n0, c0), idx(n0, c0)] : [idx(n0, c0)];
  const cells = [{ c: c0, n: n0, joker: false }];
  if (w === 0) cells.push({ c: c0, n: n0, joker: false });
  else cells.push({ joker: true, repr: { c: c0, n: n0 } });
  return { kind: 'pair', size: 2, value: 2 * n0, wilds: w, real, cells };
}

// ---- meld üreteci: yalnız EN KÜÇÜK taşı (s) içeren geçerli melder -------

function makeGen(config, pairsMode) {
  return function genMelds(counts, wilds, s) {
    const out = [];
    const n0 = numOf(s), c0 = colorOf(s);
    const K = config.maxJokerPerMeld;

    if (pairsMode) {
      if (counts[s] >= 2) out.push(mkPair(c0, n0, 0));
      if (wilds >= 1 && K >= 1) out.push(mkPair(c0, n0, 1));
      return out;
    }

    // GRUPLAR (aynı sayı n0, farklı renk) — c0 dahil
    const others = [];
    for (let c = 0; c < NUM_COLORS; c++) if (c !== c0 && counts[idx(n0, c)] > 0) others.push(c);
    const oN = others.length;
    for (let mask = 0; mask < (1 << oN); mask++) {
      const realColors = [c0];
      for (let b = 0; b < oN; b++) if (mask & (1 << b)) realColors.push(others[b]);
      const R = realColors.length;
      for (let w = 0; w <= K && w <= wilds; w++) {
        const total = R + w;
        if (total > NUM_COLORS) continue;
        if (!config.groupSizes.includes(total)) continue;
        out.push(mkGroup(n0, realColors, w));
      }
    }

    // SERİLER (aynı renk c0, ardışık; klasik 101: köşe dönme yok).
    // s en küçük taş olduğundan n0 altında HİÇBİR renkte gerçek taş yoktur;
    // dolayısıyla seri n0'ın altına yalnız JOKER ile uzayabilir. lo (alt uç)
    // n0-K..n0 arasında, hi (üst uç) n0..13 arasında gezilir.
    for (let lo = Math.max(MIN_NUM, n0 - K); lo <= n0; lo++) {
      const belowWild = n0 - lo; // lo..n0-1 konumlarının tamamı joker
      if (belowWild > K || belowWild > wilds) continue;
      const belowPos = [];
      for (let p = lo; p <= n0 - 1; p++) belowPos.push(p);
      for (let hi = n0; hi <= MAX_NUM; hi++) {
        const len = hi - lo + 1;
        if (len < config.minRun) continue;
        const positions = [];
        for (let p = lo; p <= hi; p++) positions.push(p);
        const aboveGaps = [], aboveAvail = [];
        for (let p = n0 + 1; p <= hi; p++) {
          if (counts[idx(p, c0)] === 0) aboveGaps.push(p); else aboveAvail.push(p);
        }
        const forced = belowWild + aboveGaps.length;
        if (forced > K || forced > wilds) continue;
        const budget = K - forced;
        for (let add = 0; add <= budget && add <= aboveAvail.length; add++) {
          if (forced + add > wilds) break;
          forEachSubset(aboveAvail, add, (subset) => {
            const wpos = new Set([...belowPos, ...aboveGaps, ...subset]);
            out.push(mkRun(c0, positions, wpos));
          });
        }
      }
    }

    return out;
  };
}

// ---- çekirdek DP -------------------------------------------------------

function makeSolver(config, pairsMode) {
  const memo = new Map();
  const genMelds = makeGen(config, pairsMode);

  function f(counts, wilds) {
    const key = keyOf(counts, wilds);
    const hit = memo.get(key);
    if (hit) return hit;

    const total = sum(counts) + wilds;
    const res = new Array(total + 1).fill(NEG);
    res[0] = 0;

    const s = smallest(counts);
    if (s < 0) { memo.set(key, res); return res; } // gerçek taş kalmadı

    // Dal A: en küçük taşı kullanma (istakada bırak)
    const cA = counts.slice(); cA[s]--;
    const bvA = f(cA, wilds);
    for (let i = 0; i < bvA.length; i++) if (bvA[i] > res[i]) res[i] = bvA[i];

    // Dal B: en küçük taşı bir perde kullan
    const melds = genMelds(counts, wilds, s);
    for (const m of melds) {
      const cM = counts.slice();
      for (const ri of m.real) cM[ri]--;
      const wM = wilds - m.wilds;
      if (wM < 0) continue;
      const bvM = f(cM, wM);
      for (let i = 0; i < bvM.length; i++) {
        if (bvM[i] === NEG) continue;
        const j = i + m.size;
        const v = bvM[i] + m.value;
        if (v > res[j]) res[j] = v;
      }
    }

    memo.set(key, res);
    return res;
  }

  function reconstruct(counts0, wilds0, targetK) {
    let counts = counts0.slice(), wilds = wilds0, k = targetK;
    const melds = [];
    let guard = 0;
    while (k > 0 && guard++ < 1000) {
      const bv = f(counts, wilds);
      const target = k < bv.length ? bv[k] : NEG;
      const s = smallest(counts);
      if (s < 0) break;
      // önce "bırak" dalı bu hedefi sağlıyor mu?
      const cA = counts.slice(); cA[s]--;
      const bvA = f(cA, wilds);
      if ((k < bvA.length ? bvA[k] : NEG) === target) { counts = cA; continue; }
      // değilse en küçük taşı kullanan bir meld bul
      let matched = false;
      for (const m of genMelds(counts, wilds, s)) {
        const cM = counts.slice();
        for (const ri of m.real) cM[ri]--;
        const wM = wilds - m.wilds;
        if (wM < 0) continue;
        const kk = k - m.size;
        if (kk < 0) continue;
        const bvM = f(cM, wM);
        const got = kk < bvM.length ? bvM[kk] : NEG;
        if (got !== NEG && got + m.value === target) {
          melds.push(m); counts = cM; wilds = wM; k = kk; matched = true; break;
        }
      }
      if (!matched) break;
    }
    return { melds, leftoverCounts: counts, leftoverWilds: wilds };
  }

  return { f, genMelds, reconstruct, memo };
}

// ---- mod seçimleri -----------------------------------------------------

function maxValueK(bv) {
  let best = NEG, bestK = 0;
  for (let k = 0; k < bv.length; k++) if (bv[k] > best) { best = bv[k]; bestK = k; }
  return { k: bestK, value: best };
}
function maxTilesK(bv) {
  for (let k = bv.length - 1; k >= 0; k--) if (bv[k] !== NEG) return { k, value: bv[k] };
  return { k: 0, value: 0 };
}
function openK(bv, minOpen) {
  for (let k = bv.length - 1; k >= 0; k--) if (bv[k] !== NEG && bv[k] >= minOpen) return { k, value: bv[k] };
  return null;
}

function leftoverTiles(counts, wilds) {
  const tiles = [];
  for (let i = 0; i < counts.length; i++) for (let r = 0; r < counts[i]; r++) tiles.push({ c: colorOf(i), n: numOf(i) });
  return { tiles, wilds };
}

// ---- giriş normalleştirme ---------------------------------------------

// tiles: [{c,n}] normal taşlar; {joker:true} sahte okey.
// gosterge: {c,n} | null
function buildCounts(tiles) {
  const counts = new Array(N_TYPES).fill(0);
  let fakeWild = 0;
  for (const t of tiles) {
    if (t.joker) { fakeWild++; continue; }
    counts[idx(t.n, t.c)] = Math.min(2, counts[idx(t.n, t.c)] + 1);
  }
  return { counts, fakeWild };
}

// ---- ana giriş noktası -------------------------------------------------

export function analyze(tiles, gosterge = null, config = DEFAULT_CONFIG) {
  const { counts, fakeWild } = buildCounts(tiles);
  const okey = okeyTypeFrom(gosterge);
  const okeyType = okey ? okey.type : -1;
  const okeyInHand = okeyType >= 0 ? counts[okeyType] : 0;

  // Okey taşlarını "gerçek değer" / "joker" olarak dallandır (0..okeyInHand).
  const branches = [];
  for (let x = 0; x <= okeyInHand; x++) {
    const c = counts.slice();
    if (okeyType >= 0) c[okeyType] -= x;
    branches.push({ counts: c, wilds: fakeWild + x, x });
  }

  // Normal modlar (seri+grup)
  let bestScore = null, bestTiles = null, bestOpen = null;
  for (const br of branches) {
    const solver = makeSolver(config, false);
    const bv = solver.f(br.counts, br.wilds);

    const sc = maxValueK(bv);
    if (!bestScore || sc.value > bestScore.value || (sc.value === bestScore.value && sc.k > bestScore.k)) {
      const rec = solver.reconstruct(br.counts, br.wilds, sc.k);
      bestScore = { value: sc.value, k: sc.k, rec, br };
    }
    const tl = maxTilesK(bv);
    if (!bestTiles || tl.k > bestTiles.k || (tl.k === bestTiles.k && tl.value > bestTiles.value)) {
      const rec = solver.reconstruct(br.counts, br.wilds, tl.k);
      bestTiles = { value: tl.value, k: tl.k, rec, br };
    }
    const op = openK(bv, config.minOpen);
    if (op) {
      if (!bestOpen || op.k > bestOpen.k || (op.k === bestOpen.k && op.value > bestOpen.value)) {
        const rec = solver.reconstruct(br.counts, br.wilds, op.k);
        bestOpen = { value: op.value, k: op.k, rec, br };
      }
    } else if (!bestOpen) {
      // açılamıyorsa en yüksek puanı bağlam olarak sakla
      const sc2 = maxValueK(bv);
      if (!bestScore || sc2.value >= 0) { /* bestScore zaten hesaplandı */ }
    }
  }

  // Çift modu (yalnız çiftler)
  let bestPairs = null;
  for (const br of branches) {
    const solver = makeSolver(config, true);
    const bv = solver.f(br.counts, br.wilds);
    const tl = maxTilesK(bv); // çiftlerde k her zaman çift sayı
    const pairs = Math.floor(tl.k / 2);
    if (!bestPairs || pairs > bestPairs.pairs || (pairs === bestPairs.pairs && tl.value > bestPairs.value)) {
      const rec = solver.reconstruct(br.counts, br.wilds, tl.k);
      bestPairs = { pairs, value: tl.value, k: tl.k, rec, br };
    }
  }

  const mkModeResult = (best) => {
    if (!best) return null;
    const lo = leftoverTiles(best.rec.leftoverCounts, best.rec.leftoverWilds);
    return {
      value: best.value,
      tilesUsed: best.k,
      melds: best.rec.melds,
      leftover: lo,
      usedOkeyAsWild: best.br.x,
    };
  };

  // açılış sonucu (canOpen + deficit)
  let openResult;
  if (bestOpen) {
    openResult = { canOpen: true, ...mkModeResult(bestOpen), deficit: 0 };
  } else {
    const maxVal = bestScore ? bestScore.value : 0;
    openResult = { canOpen: false, value: maxVal, deficit: Math.max(0, config.minOpen - maxVal), melds: [], leftover: null };
  }

  return {
    okeyInfo: okey ? { ...okey, okeyInHand, fakeWild } : { okeyInHand: 0, fakeWild },
    modes: {
      score: mkModeResult(bestScore),
      tiles: mkModeResult(bestTiles),
      open: openResult,
      pairs: bestPairs ? { ...mkModeResult(bestPairs), pairs: bestPairs.pairs, canOpenPairs: bestPairs.pairs >= config.pairsToOpen } : null,
    },
  };
}

// Test/araç erişimi için iç fonksiyonları da dışa aç
export const _internal = { makeSolver, buildCounts, maxValueK, maxTilesK, openK };
