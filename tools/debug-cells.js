// Bir kalibrasyon sayfasının bir satırındaki taşların normalize bitmap'lerini dök.
//   node tools/debug-cells.js samples/cal-teal.jpg [row]
import { readFileSync, writeFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { creamMask, connectedComponents, normalizedInk, TPL_W, TPL_H, DEFAULT_VISION } from '../src/vision.js';

const file = process.argv[2] || 'samples/cal-teal.jpg';
const row = Number(process.argv[3] || 0);
const cfg = DEFAULT_VISION;
const img = jpeg.decode(readFileSync(file), { formatAsRGBA: true, maxMemoryUsageInMB: 1024 });
const mask = creamMask(img, cfg);
const { comps } = connectedComponents(mask, img.width, img.height);
comps.sort((a, b) => b.area - a.area);
const blk = comps[0];
const COLS = 13, ROWS = 2;
const cw = blk.w / COLS, ch = blk.h / ROWS;

const SC = 6, pad = 8, cellW = TPL_W * SC + pad, cellH = TPL_H * SC + pad;
const sheet = { width: cellW * COLS, height: cellH, data: new Uint8ClampedArray(cellW * COLS * cellH * 4).fill(255) };
for (let c = 0; c < COLS; c++) {
  const box = { x: Math.round(blk.minX + c * cw), y: Math.round(blk.minY + row * ch), w: Math.round(cw), h: Math.round(ch) };
  const q = normalizedInk(img, box);
  const ox = c * cellW + pad / 2, oy = pad / 2;
  if (!q) continue;
  for (let y = 0; y < TPL_H; y++) for (let x = 0; x < TPL_W; x++) {
    const v = Math.round(255 * (1 - q.bmp[y * TPL_W + x]));
    for (let sy = 0; sy < SC; sy++) for (let sx = 0; sx < SC; sx++) {
      const px = ox + x * SC + sx, py = oy + y * SC + sy, i = ((py * sheet.width + px) | 0) * 4;
      sheet.data[i] = v; sheet.data[i + 1] = v; sheet.data[i + 2] = v; sheet.data[i + 3] = 255;
    }
  }
}
writeFileSync('samples/_cells-row.jpg', jpeg.encode(sheet, 90).data);
console.log('-> samples/_cells-row.jpg  blok:', blk.minX, blk.minY, blk.w, blk.h);
