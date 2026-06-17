// Kullanıcının kendi setiyle RENK kalibrasyonu (güvenilir) + en-iyi-çaba rakam
// şablonları. 4 tek-renk sayfasını (2 satır × 13) geometrik bölüp her taşın
// mürekkep rengini ölçer; siyahı en düşük doygunlukla belirler.
// Çıktı: src/calibration.json (+ src/digit-templates.json best-effort).
//   node tools/calibrate.js
import { readFileSync, writeFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { creamMask, connectedComponents, normalizedInk, inkStats, matchDigit, classifyColor, drawRect, TPL_W, TPL_H, DEFAULT_VISION } from '../src/vision.js';

const cfg = DEFAULT_VISION;
const size = TPL_W * TPL_H;
const dec = (f) => jpeg.decode(readFileSync(f), { formatAsRGBA: true, maxMemoryUsageInMB: 1024 });

const COLORS = [
  { index: 0, name: 'Kırmızı', file: 'samples/cal-red.jpg' },
  { index: 1, name: 'Turuncu', file: 'samples/cal-orange.jpg' },
  { index: 2, name: 'Turkuaz', file: 'samples/cal-teal.jpg' },
  { index: 3, name: 'Siyah', file: 'samples/cal-black.jpg' },
];
const ROWS = 2, COLS = 13;

function tileRegion(img) {
  const mask = creamMask(img, cfg);
  const { comps } = connectedComponents(mask, img.width, img.height);
  if (!comps.length) return null;
  comps.sort((a, b) => b.area - a.area);
  const c = comps[0];
  return { minX: c.minX, minY: c.minY, w: c.w, h: c.h };
}

function hsvToHex(h, s, v) {
  const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0]; else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x]; else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c]; else [r, g, b] = [c, 0, x];
  const hx = (n) => Math.round((n + m) * 255).toString(16).padStart(2, '0');
  return '#' + hx(r) + hx(g) + hx(b);
}

const acc = {};
const samples = [];
const csamples = [];
const colorInfo = [];
function addTemplate(label, q) {
  if (!acc[label]) acc[label] = { sum: new Float64Array(size), aspect: 0, count: 0 };
  for (let i = 0; i < size; i++) acc[label].sum[i] += q.bmp[i];
  acc[label].aspect += q.aspect; acc[label].count++;
}

for (const col of COLORS) {
  const img = dec(col.file);
  const reg = tileRegion(img);
  const cw = reg.w / COLS, ch = reg.h / ROWS;
  const overlay = { width: img.width, height: img.height, data: Uint8ClampedArray.from(img.data) };
  let sx = 0, sy = 0, satSum = 0, cnt = 0;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const box = { x: Math.round(reg.minX + c * cw), y: Math.round(reg.minY + r * ch), w: Math.round(cw), h: Math.round(ch) };
    drawRect(overlay, box, [0, 200, 255], 2);
    const n = c + 1;
    const q = normalizedInk(img, box);
    if (q) { addTemplate(n, q); samples.push({ n, q }); }
    const st = inkStats(img, box);
    if (st) { const rad = st.hue * Math.PI / 180; sx += Math.cos(rad); sy += Math.sin(rad); satSum += st.sat; cnt++; csamples.push({ hue: st.hue, sat: st.sat, index: col.index }); }
  }
  writeFileSync(`samples/_cal-${col.name}.jpg`, jpeg.encode(overlay, 85).data);
  let hue = Math.atan2(sy / cnt, sx / cnt) * 180 / Math.PI; if (hue < 0) hue += 360;
  const sat = satSum / cnt;
  colorInfo.push({ index: col.index, name: col.name, hue: +hue.toFixed(1), sat: +sat.toFixed(3), hex: hsvToHex(hue, Math.min(0.85, sat + 0.25), 0.82) });
  console.log(`${col.name}: hue=${hue.toFixed(1)}° sat=${sat.toFixed(3)}`);
}

// joker (1 sıra × 2 geometrik)
{
  const img = dec('samples/cal-joker.jpg');
  const reg = tileRegion(img);
  const cw = reg.w / 2;
  for (let c = 0; c < 2; c++) {
    const box = { x: Math.round(reg.minX + c * cw), y: reg.minY, w: Math.round(cw), h: reg.h };
    const q = normalizedInk(img, box); if (q) addTemplate('J', q);
  }
}

colorInfo.sort((a, b) => a.sat - b.sat);
const black = colorInfo[0]; black.isBlack = true; black.hex = '#2c2c2c';
const blackSatMax = +((black.sat + colorInfo[1].sat) / 2).toFixed(3);
colorInfo.sort((a, b) => a.index - b.index);
const calib = { absV: cfg.absV, blackIndex: black.index, blackSatMax, colors: colorInfo };

const templates = [];
for (const label of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 'J']) {
  if (!acc[label] || !acc[label].count) continue;
  templates.push({ label, bmp: Array.from(acc[label].sum, (v) => v / acc[label].count), aspect: acc[label].aspect / acc[label].count });
}

let dok = 0; for (const s of samples) if (matchDigit(s.q, templates).label === s.n) dok++;
let cok = 0; for (const s of csamples) if (classifyColor(s.hue, s.sat, calib) === s.index) cok++;
console.log(`\nrenkler:`, colorInfo.map((c) => `${c.name}=${c.hue}°/${c.sat}${c.isBlack ? '(siyah)' : ''} ${c.hex}`).join('  '));
console.log(`renk öz-doğruluk: ${cok}/${csamples.length}  |  rakam öz-doğruluk: ${dok}/${samples.length} (en-iyi-çaba)`);

writeFileSync('src/digit-templates.json', JSON.stringify({ W: TPL_W, H: TPL_H, templates }));
writeFileSync('src/calibration.json', JSON.stringify(calib, null, 2));
console.log('-> src/calibration.json, src/digit-templates.json');
