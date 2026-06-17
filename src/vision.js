// Klasik görüntü işleme — DOM'dan bağımsız. Görüntü = {data:RGBA, width, height}
// (tarayıcıda canvas ImageData, Node'da jpeg-js çıktısı; aynı biçim).
//
// Akış: krem-taş maskesi -> bağlı bileşenler -> taş kareleme (bitişikleri böl)
//       -> her taşın rengi (mürekkep piksellerinin hue'su).
// Rakam tanıma (şablon eşleştirme) ayrı: templates.js / matchDigit.

export const DEFAULT_VISION = {
  // krem taş (adaptif maske): düşük doygunluk + mutlak parlaklık tabanı + yerel
  creamS: 0.28,       // doygunluk bunun üstündeyse taş değil (ahşap/keçe)
  absV: 0.50,         // mutlak parlaklık tabanı (koyu zemini/keçeyi eler)
  creamRel: 0.85,     // yerel ortalamanın bu oranından parlaksa taş
  adaptiveWinFrac: 0.05, // yerel ortalama penceresi (min boyutun oranı)
  // mürekkep (rakam) pikseli: taş içindeki krem'e göre belirgin koyu/doygun
  inkVdrop: 0.62,   // piksel V < creamV_local * inkVdrop ise mürekkep adayı
  inkS: 0.30,       // ya da S yüksekse (renkli rakam) mürekkep
  minTileAreaFrac: 0.0006, // görüntü alanına oranla en küçük taş
  aspect: 0.72,     // tek taş genişlik/yükseklik oranı (bölme için)
  rowGapFrac: 0.5,  // satır gruplaması: medyan yüksekliğin oranı
  // renk hue aralıkları (derece) — KALİBRE EDİLEBİLİR (kullanıcı setine göre)
  hue: { red: [[330, 360], [0, 18]], yellow: [[19, 70]], blue: [[150, 260]] },
  blackMaxS: 0.30,  // mürekkep doygunluğu bunun altındaysa siyah
  blackMaxV: 0.45,  // ya da çok koyuysa siyah
  // rakam okuma bölgesi (taşa oranla). Sayı üsttedir; altta krem boşlukla
  // ayrılmış ♥/soket dairesi gelir. Geniş bölge alıp EN ÜST kümeyi izole ederiz.
  digit: { top: 0.04, bottom: 0.70, side: 0.10 },
};

export function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d !== 0) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return { h, s: mx === 0 ? 0 : d / mx, v: mx };
}

// 1 = krem (taş) pikseli — adaptif: düşük doygunluk + mutlak parlaklık tabanı
// + yerel ortalamaya göre yüksek (ışık gradyanına dayanıklı).
export function creamMask(img, cfg = DEFAULT_VISION) {
  const { data, width: w, height: h } = img;
  const n = w * h;
  const V = new Float32Array(n), S = new Float32Array(n);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const hsv = rgbToHsv(data[i], data[i + 1], data[i + 2]);
    V[p] = hsv.v; S[p] = hsv.s;
  }
  // V'nin integral görüntüsü -> hızlı yerel ortalama
  const W1 = w + 1;
  const II = new Float64Array(W1 * (h + 1));
  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    for (let x = 0; x < w; x++) { rowSum += V[y * w + x]; II[(y + 1) * W1 + (x + 1)] = II[y * W1 + (x + 1)] + rowSum; }
  }
  const r = Math.max(6, Math.round(Math.min(w, h) * (cfg.adaptiveWinFrac ?? 0.05)));
  const mask = new Uint8Array(n);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (S[p] > cfg.creamS || V[p] < (cfg.absV ?? 0.30)) continue;
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const area = (x1 - x0) * (y1 - y0);
      const sum = II[y1 * W1 + x1] - II[y0 * W1 + x1] - II[y1 * W1 + x0] + II[y0 * W1 + x0];
      const localMean = sum / area;
      if (V[p] >= localMean * (cfg.creamRel ?? 0.85)) mask[p] = 1;
    }
  }
  return mask;
}

// Bağlı bileşenler (4-komşuluk), bounding box + alan
export function connectedComponents(mask, w, h) {
  const labels = new Int32Array(w * h).fill(0);
  const comps = [];
  const stack = new Int32Array(w * h);
  let cur = 0;
  for (let p = 0; p < mask.length; p++) {
    if (!mask[p] || labels[p]) continue;
    cur++;
    let sp = 0; stack[sp++] = p; labels[p] = cur;
    let minX = w, minY = h, maxX = 0, maxY = 0, area = 0;
    while (sp > 0) {
      const q = stack[--sp];
      const x = q % w, y = (q / w) | 0;
      area++;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (x > 0 && mask[q - 1] && !labels[q - 1]) { labels[q - 1] = cur; stack[sp++] = q - 1; }
      if (x < w - 1 && mask[q + 1] && !labels[q + 1]) { labels[q + 1] = cur; stack[sp++] = q + 1; }
      if (y > 0 && mask[q - w] && !labels[q - w]) { labels[q - w] = cur; stack[sp++] = q - w; }
      if (y < h - 1 && mask[q + w] && !labels[q + w]) { labels[q + w] = cur; stack[sp++] = q + w; }
    }
    comps.push({ minX, minY, maxX, maxY, area, w: maxX - minX + 1, h: maxY - minY + 1 });
  }
  return { labels, comps };
}

// Maskeyi aşındır (erode) — bitişik taşlar arasındaki ince köprüleri kırar
export function erode(mask, w, h, iters = 1) {
  let cur = mask;
  for (let it = 0; it < iters; it++) {
    const out = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (cur[p] && cur[p - 1] && cur[p + 1] && cur[p - w] && cur[p + w]) out[p] = 1;
    }
    cur = out;
  }
  return cur;
}

function median(arr) {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  return s[s.length >> 1];
}

// Taşları karele: bileşenleri filtrele, geniş blobları taşlara böl, satırlara grupla
export function segmentTiles(img, cfg = DEFAULT_VISION) {
  const { width: w, height: h } = img;
  let mask = creamMask(img, cfg);
  const er = cfg.erode || 0;
  const work = er > 0 ? erode(mask, w, h, er) : mask;
  const { comps } = connectedComponents(work, w, h);
  if (er > 0) for (const c of comps) { // aşındırılmış kutuları geri büyüt
    c.minX = Math.max(0, c.minX - er); c.minY = Math.max(0, c.minY - er);
    c.maxX = Math.min(w - 1, c.maxX + er); c.maxY = Math.min(h - 1, c.maxY + er);
    c.w = c.maxX - c.minX + 1; c.h = c.maxY - c.minY + 1;
  }
  const minArea = cfg.minTileAreaFrac * w * h;
  const big = comps.filter((c) => c.area > minArea);
  if (!big.length) return { tiles: [], mask, medianH: 0 };

  // Tek taş yüksekliği: tüm blokların medyanı, sonra (çoklu-satır kaynaşmaları
  // ayıklamak için) bu medyanın 1.5 katından küçüklerin medyanı.
  const h1 = median(big.map((c) => c.h));
  const singleH = median(big.map((c) => c.h).filter((x) => x < h1 * 1.5)) || h1;
  const singleW = Math.max(6, Math.round(singleH * cfg.aspect));

  // Her bloğu satır × sütun ızgarasına böl (bitişik perler ve alt/üst sıralar).
  const tiles = [];
  for (const c of big) {
    const fill = c.area / (c.w * c.h);
    if (fill < (er > 0 ? 0.30 : 0.45)) continue;
    const nRows = Math.max(1, Math.round(c.h / singleH));
    const nCols = Math.max(1, Math.round(c.w / singleW));
    const th = c.h / nRows, tw = c.w / nCols;
    for (let r = 0; r < nRows; r++) for (let k = 0; k < nCols; k++) {
      tiles.push({ x: Math.round(c.minX + k * tw), y: Math.round(c.minY + r * th), w: Math.round(tw), h: Math.round(th) });
    }
  }
  const medH = singleH;

  // satırlara grupla (y'ye göre)
  tiles.sort((a, b) => a.y - b.y);
  const rows = [];
  for (const t of tiles) {
    let row = rows.find((r) => Math.abs(r.cy - (t.y + t.h / 2)) < medH * cfg.rowGapFrac);
    if (!row) { row = { cy: t.y + t.h / 2, items: [] }; rows.push(row); }
    row.items.push(t);
    row.cy = row.items.reduce((s, q) => s + q.y + q.h / 2, 0) / row.items.length;
  }
  rows.sort((a, b) => a.cy - b.cy);
  const ordered = [];
  for (const r of rows) { r.items.sort((a, b) => a.x - b.x); for (const t of r.items) ordered.push(t); }

  return { tiles: ordered, mask, medianH: medH, rows: rows.length };
}

// Bir taşın içindeki mürekkep (rakam) piksellerini topla
function inkPixels(img, box, cfg) {
  const { data, width: w } = img;
  // taş kenarından içeri gir (kenar gölgeleri/komşu taşlar dışarıda kalsın)
  const padX = Math.round(box.w * 0.18), padY = Math.round(box.h * 0.12);
  const x0 = box.x + padX, x1 = box.x + box.w - padX;
  const y0 = box.y + padY, y1 = box.y + box.h - padY;
  // önce krem parlaklığını ölç (yerel referans)
  let sumV = 0, cnt = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * w + x) * 4; const { v } = rgbToHsv(data[i], data[i + 1], data[i + 2]);
    sumV += v; cnt++;
  }
  const creamV = cnt ? sumV / cnt : 1;
  const ink = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * w + x) * 4;
    const hsv = rgbToHsv(data[i], data[i + 1], data[i + 2]);
    if (hsv.v < creamV * cfg.inkVdrop || hsv.s > cfg.inkS) ink.push({ x, y, ...hsv });
  }
  return { ink, x0, y0, x1, y1 };
}

function hueIn(h, ranges) { return ranges.some(([a, b]) => h >= a && h <= b); }

// Taş rengini sınıflandır: 'red'|'yellow'|'blue'|'black' veya null
export function tileColor(img, box, cfg = DEFAULT_VISION) {
  const { ink } = inkPixels(img, box, cfg);
  if (ink.length < 6) return null;
  // siyah mı? (mürekkebin çoğu düşük doygunluk)
  let black = 0, sumH = 0, sumS = 0, hueCnt = 0;
  // hue ortalaması için dairesel ortalama
  let sx = 0, sy = 0;
  for (const p of ink) {
    if (p.s < cfg.blackMaxS || p.v < cfg.blackMaxV) black++;
    else { const r = p.h * Math.PI / 180; sx += Math.cos(r); sy += Math.sin(r); sumS += p.s; hueCnt++; }
  }
  if (black > ink.length * 0.6 || hueCnt < ink.length * 0.25) return 'black';
  let mh = Math.atan2(sy / hueCnt, sx / hueCnt) * 180 / Math.PI; if (mh < 0) mh += 360;
  if (hueIn(mh, cfg.hue.red)) return 'red';
  if (hueIn(mh, cfg.hue.yellow)) return 'yellow';
  if (hueIn(mh, cfg.hue.blue)) return 'blue';
  return 'black';
}

// --- rakam tanıma: normalize edilmiş mürekkep bitmap'i + şablon eşleştirme ---

export const TPL_W = 18, TPL_H = 24;

// Otsu eşiği (0..255) — iki sınıfı (krem / mürekkep) ayıran optimum eşik
function otsu(hist, total) {
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, maxVar = -1, thr = 128;
  for (let i = 0; i < 256; i++) {
    wB += hist[i]; if (!wB) continue;
    const wF = total - wB; if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > maxVar) { maxVar = v; thr = i; }
  }
  return thr;
}

// Taşın rakam bölgesinden (üst kısım; alttaki soket/kalp hariç) mürekkep maskesi
// çıkar — hücreye özel Otsu ile (ışıktan bağımsız).
function extractInk(img, box, cfg) {
  const { data, width: w } = img;
  const dr = cfg.digit;
  const x0 = box.x + Math.round(box.w * dr.side), x1 = box.x + box.w - Math.round(box.w * dr.side);
  const y0 = box.y + Math.round(box.h * dr.top), y1 = box.y + Math.round(box.h * dr.bottom);
  const bw = x1 - x0, bh = y1 - y0;
  if (bw < 4 || bh < 4) return null;
  const score = new Float32Array(bw * bh);
  const hist = new Int32Array(256);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const i = ((y0 + y) * w + (x0 + x)) * 4;
    const hsv = rgbToHsv(data[i], data[i + 1], data[i + 2]);
    const sc = Math.min(1, (1 - hsv.v) + hsv.s * 0.9);
    score[y * bw + x] = sc;
    hist[Math.min(255, (sc * 255) | 0)]++;
  }
  const t = otsu(hist, bw * bh) / 255;
  const ink = new Uint8Array(bw * bh);
  const rowCount = new Int32Array(bh);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    if (score[y * bw + x] > t) { ink[y * bw + x] = 1; rowCount[y]++; }
  }
  // EN ÜST gerçek rakam kümesini izole et: ince üst-kenar gölgelerini atlayıp
  // ilk KALICI (yeterince yüksek) mürekkep kümesinin başını bul.
  const minRowInk = Math.max(1, bw * 0.04);
  const minRun = Math.max(3, Math.round(bh * 0.10));
  let r0 = -1, runStart = -1, run = 0;
  for (let y = 0; y < bh; y++) {
    if (rowCount[y] >= minRowInk) { if (runStart < 0) runStart = y; if (++run >= minRun) { r0 = runStart; break; } }
    else { runStart = -1; run = 0; }
  }
  if (r0 < 0) { for (let y = 0; y < bh; y++) if (rowCount[y] >= minRowInk) { r0 = y; break; } }
  if (r0 < 0) return null;
  const gap = Math.max(2, Math.round(bh * 0.05));
  let r1 = r0, empty = 0;
  for (let y = r0; y < bh; y++) {
    if (rowCount[y] >= minRowInk) { r1 = y; empty = 0; }
    else if (++empty >= gap) break;
  }
  // bant dışını sil; bant içi bbox + toplam
  let minx = bw, maxx = -1, total = 0;
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    if (y < r0 || y > r1) { ink[y * bw + x] = 0; continue; }
    if (ink[y * bw + x]) { total++; if (x < minx) minx = x; if (x > maxx) maxx = x; }
  }
  if (maxx < minx) return null;
  return { ink, bw, bh, x0, y0, minx, miny: r0, maxx, maxy: r1, total };
}

// Taşın içindeki rakamı W×H normalize edilmiş "mürekkep yoğunluğu" bitmap'ine çevir
export function normalizedInk(img, box, W = TPL_W, H = TPL_H, cfg = DEFAULT_VISION) {
  const r = extractInk(img, box, cfg);
  if (!r || r.total < 4) return null;
  const { ink, bw, minx, miny, maxx, maxy, total, bh } = r;
  const iw = maxx - minx + 1, ih = maxy - miny + 1;
  // EN-BOY ORANINI KORUYARAK W×H'ye yerleştir (gerip şişirme yok) -> tek/çift
  // haneli rakamlar ayırt edilebilir kalır.
  const scale = Math.min(W / iw, H / ih);
  const rw = iw * scale, rh = ih * scale;
  const ox = (W - rw) / 2, oy = (H - rh) / 2;
  const bmp = new Float32Array(W * H);
  for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) {
    const fx = (tx + 0.5 - ox) / scale, fy = (ty + 0.5 - oy) / scale;
    if (fx < 0 || fy < 0 || fx >= iw || fy >= ih) continue;
    bmp[ty * W + tx] = ink[((miny + (fy | 0)) * bw) + (minx + (fx | 0))];
  }
  return { bmp: Array.from(bmp), W, H, aspect: iw / ih, inkFrac: total / (bw * bh) };
}

// Mürekkebin ortalama rengi (dairesel hue ortalaması + doygunluk) — renk kalibrasyonu/sınıflama
export function inkStats(img, box, cfg = DEFAULT_VISION) {
  const r = extractInk(img, box, cfg);
  if (!r || r.total < 4) return null;
  const { data, width: w } = img;
  let sx = 0, sy = 0, satSum = 0, n = 0;
  for (let y = 0; y < r.bh; y++) for (let x = 0; x < r.bw; x++) {
    if (!r.ink[y * r.bw + x]) continue;
    const i = ((r.y0 + y) * w + (r.x0 + x)) * 4;
    const hsv = rgbToHsv(data[i], data[i + 1], data[i + 2]);
    const rad = hsv.h * Math.PI / 180; sx += Math.cos(rad); sy += Math.sin(rad); satSum += hsv.s; n++;
  }
  let hue = Math.atan2(sy / n, sx / n) * 180 / Math.PI; if (hue < 0) hue += 360;
  return { hue, sat: satSum / n, frac: r.total / (r.bw * r.bh) };
}

// Bir yatay şerit (tek sıra taş) içinde SAYILARI bul. Taşlar bitişik olsa da
// sayılar arası krem boşluk vardır -> mürekkebin x-projeksiyonu net kümeler verir.
// Çift haneliler küçük iç boşlukla birlikte tek küme kalır. Döner: [{x,y,w,h}].
export function findNumbers(img, band, cfg = DEFAULT_VISION) {
  const { data, width: w } = img;
  const x0 = band.x | 0, y0 = band.y | 0, bw = band.w | 0, bh = band.h | 0;
  const zoneH = Math.max(4, Math.round(bh * (cfg.numberZoneFrac || 0.55))); // sayılar üstte
  const hist = new Int32Array(256);
  const score = new Float32Array(bw * zoneH);
  for (let y = 0; y < zoneH; y++) for (let x = 0; x < bw; x++) {
    const i = ((y0 + y) * w + (x0 + x)) * 4;
    const hsv = rgbToHsv(data[i], data[i + 1], data[i + 2]);
    const sc = Math.min(1, (1 - hsv.v) + hsv.s * 0.9);
    score[y * bw + x] = sc; hist[Math.min(255, (sc * 255) | 0)]++;
  }
  const t = otsu(hist, bw * zoneH) / 255;
  const ink = new Uint8Array(bw * zoneH);
  const colInk = new Int32Array(bw);
  for (let y = 0; y < zoneH; y++) for (let x = 0; x < bw; x++) {
    if (score[y * bw + x] > t) { ink[y * bw + x] = 1; colInk[x]++; }
  }
  const minCol = Math.max(1, Math.round(zoneH * 0.05));
  // çift haneliyi (10-13) birleştir, komşu taşları ayır: iç-boşluk < minGap < taş-boşluğu
  const minGap = Math.max(3, Math.round((cfg.numberMinGapFrac || 0.03) * bw));
  const boxes = [];
  let cs = -1, lastOn = -1;
  const close = () => {
    let ymin = zoneH, ymax = -1, xmin = lastOn, xmax = cs;
    for (let y = 0; y < zoneH; y++) for (let x = cs; x <= lastOn; x++) if (ink[y * bw + x]) {
      if (y < ymin) ymin = y; if (y > ymax) ymax = y; if (x < xmin) xmin = x; if (x > xmax) xmax = x;
    }
    if (ymax >= ymin && (xmax - xmin) >= 2) boxes.push({ x: x0 + xmin, y: y0 + ymin, w: xmax - xmin + 1, h: ymax - ymin + 1 });
  };
  for (let x = 0; x <= bw; x++) {
    const on = x < bw && colInk[x] >= minCol;
    if (on) { if (cs < 0) cs = x; lastOn = x; }
    else if (cs >= 0 && (x - lastOn) > minGap) { close(); cs = -1; }
  }
  if (cs >= 0) close();
  return boxes;
}

// Önceden kırpılmış (sayıya tam oturan) bir kutuyu normalize et
export function normalizeTightBox(img, box, cfg = DEFAULT_VISION) {
  return normalizedInk(img, box, TPL_W, TPL_H, { ...cfg, digit: { top: 0, bottom: 1, side: 0 } });
}

// Kalibre edilmiş renklerle sınıflandır (calib: {blackSatMax, blackIndex, colors:[{index,hue,isBlack}]})
export function classifyColor(hue, sat, calib) {
  if (sat < calib.blackSatMax) return calib.blackIndex;
  let best = calib.blackIndex, bd = 1e9;
  for (const c of calib.colors) {
    if (c.isBlack) continue;
    let d = Math.abs(hue - c.hue); if (d > 180) d = 360 - d;
    if (d < bd) { bd = d; best = c.index; }
  }
  return best;
}

// En iyi eşleşen rakamı bul (şablonlar: [{label, bmp[], aspect}])
export function matchDigit(q, templates, aspectW = 4) {
  if (!q) return { label: null, score: Infinity, margin: 0 };
  let best = null, bestD = Infinity, second = Infinity;
  for (const t of templates) {
    let d = 0; const a = q.bmp, b = t.bmp;
    for (let i = 0; i < a.length; i++) { const e = a[i] - b[i]; d += e * e; }
    d = d / a.length + aspectW * Math.abs(q.aspect - t.aspect);
    if (d < bestD) { second = bestD; bestD = d; best = t; }
    else if (d < second) second = d;
  }
  return { label: best ? best.label : null, score: bestD, margin: second - bestD };
}

// --- görselleştirme (debug) — RGBA dizisine kutu çiz ---
export function drawRect(img, box, rgb, thick = 2) {
  const { data, width: w, height: h } = img;
  const put = (x, y) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const i = (y * w + x) * 4; data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2]; data[i + 3] = 255; };
  for (let t = 0; t < thick; t++) {
    for (let x = box.x; x < box.x + box.w; x++) { put(x, box.y + t); put(x, box.y + box.h - 1 - t); }
    for (let y = box.y; y < box.y + box.h; y++) { put(box.x + t, y); put(box.x + box.w - 1 - t, y); }
  }
}

export const COLOR_RGB = { red: [214, 43, 58], yellow: [232, 162, 0], blue: [31, 111, 178], black: [40, 40, 40], null: [160, 160, 160] };
