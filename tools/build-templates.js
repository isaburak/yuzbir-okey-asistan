// Temiz "kalibrasyon sayfası"ndan (8 satır × 13 sütun taş ızgarası) rakam
// şablonları çıkarır. Bitişik taşlar için GEOMETRİK bölme: ana bloğun sınırını
// bul, 8×13 hücreye böl, her hücrede yerel rakam okuması yap.
//   node tools/build-templates.js samples/rummikub-tiles.jpg [rows] [cols]
import { readFileSync, writeFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { creamMask, connectedComponents, normalizedInk, matchDigit, drawRect, TPL_W, TPL_H, DEFAULT_VISION } from '../src/vision.js';

const file = process.argv[2] || 'samples/rummikub-tiles.jpg';
const ROWS = Number(process.argv[3] || 8);
const COLS = Number(process.argv[4] || 13);
const img = jpeg.decode(readFileSync(file), { formatAsRGBA: true, maxMemoryUsageInMB: 1024 });
const cfg = DEFAULT_VISION;

// ana blok = en büyük bağlı bileşen (tüm ızgara taşları bitişik -> tek blob)
const mask = creamMask(img, cfg);
const { comps } = connectedComponents(mask, img.width, img.height);
comps.sort((a, b) => b.area - a.area);
const blk = comps[0];
console.log(`ana blok: x=${blk.minX} y=${blk.minY} w=${blk.w} h=${blk.h}`);

const cw = blk.w / COLS, ch = blk.h / ROWS;
const size = TPL_W * TPL_H;
const acc = {}; const samples = [];
const overlay = { width: img.width, height: img.height, data: Uint8ClampedArray.from(img.data) };

for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
  const box = { x: Math.round(blk.minX + c * cw), y: Math.round(blk.minY + r * ch), w: Math.round(cw), h: Math.round(ch) };
  const n = c + 1;
  const q = normalizedInk(img, box);
  drawRect(overlay, box, [0, 200, 255], 2);
  if (!q) continue;
  samples.push({ n, q });
  if (!acc[n]) acc[n] = { sum: new Float64Array(size), aspect: 0, count: 0 };
  for (let i = 0; i < size; i++) acc[n].sum[i] += q.bmp[i];
  acc[n].aspect += q.aspect; acc[n].count++;
}
writeFileSync('samples/_grid-cells.jpg', jpeg.encode(overlay, 85).data);

const templates = [];
for (let n = 1; n <= COLS; n++) {
  if (!acc[n] || !acc[n].count) { console.log(`UYARI: ${n} için örnek yok`); continue; }
  templates.push({ label: n, bmp: Array.from(acc[n].sum, (v) => v / acc[n].count), aspect: acc[n].aspect / acc[n].count });
}

let ok = 0; const conf = [];
for (const s of samples) { const m = matchDigit(s.q, templates); if (m.label === s.n) ok++; else conf.push(`${s.n}->${m.label}`); }
console.log(`şablon: ${templates.length}/${COLS}, öz-doğruluk: ${ok}/${samples.length}`);
if (conf.length) console.log('karışanlar:', conf.join(' '));

writeFileSync('src/digit-templates.json', JSON.stringify({ W: TPL_W, H: TPL_H, templates }));
console.log('-> src/digit-templates.json  (overlay: samples/_grid-cells.jpg)');

// şablonları görselleştir (teşhis)
const SC = 5, pad = 6;
const cellW = TPL_W * SC + pad, cellH = TPL_H * SC + pad + 12;
const sheetW = cellW * templates.length, sheetH = cellH;
const sheet = { width: sheetW, height: sheetH, data: new Uint8ClampedArray(sheetW * sheetH * 4).fill(255) };
templates.forEach((t, idx) => {
  const ox = idx * cellW + pad / 2, oy = pad / 2;
  for (let y = 0; y < TPL_H; y++) for (let x = 0; x < TPL_W; x++) {
    const v = Math.round(255 * (1 - t.bmp[y * TPL_W + x]));
    for (let sy = 0; sy < SC; sy++) for (let sx = 0; sx < SC; sx++) {
      const px = ox + x * SC + sx, py = oy + y * SC + sy, i = ((py * sheetW + px) | 0) * 4;
      sheet.data[i] = v; sheet.data[i + 1] = v; sheet.data[i + 2] = v; sheet.data[i + 3] = 255;
    }
  }
});
writeFileSync('samples/_templates.jpg', jpeg.encode(sheet, 90).data);
console.log('-> samples/_templates.jpg');
