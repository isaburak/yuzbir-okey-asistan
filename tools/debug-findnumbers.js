// findNumbers'ı belirli bir yatay şeritte test et (rehberli yakalama çekirdeği).
//   node tools/debug-findnumbers.js samples/cal-teal.jpg <y0frac> <hfrac>
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import jpeg from 'jpeg-js';
import { creamMask, connectedComponents, findNumbers, normalizeTightBox, matchDigit, inkStats, classifyColor, drawRect, DEFAULT_VISION } from '../src/vision.js';

const file = process.argv[2] || 'samples/cal-teal.jpg';
const y0f = Number(process.argv[3] ?? 0.04);
const hf = Number(process.argv[4] ?? 0.30);
const img = jpeg.decode(readFileSync(file), { formatAsRGBA: true, maxMemoryUsageInMB: 1024 });
const cfg = { ...DEFAULT_VISION, numberZoneFrac: 1.0 };
const mask = creamMask(img, cfg);
const { comps } = connectedComponents(mask, img.width, img.height);
comps.sort((a, b) => b.area - a.area);
const r = comps[0];
const band = { x: r.minX, y: Math.round(r.minY + y0f * r.h), w: r.w, h: Math.round(hf * r.h) };
const boxes = findNumbers(img, band, cfg).sort((a, b) => a.x - b.x);
console.log(`${file}: blok(${r.minX},${r.minY},${r.w},${r.h}) şerit(y=${band.y},h=${band.h}) -> ${boxes.length} sayı`);

let calib = null; try { calib = JSON.parse(readFileSync('src/calibration.json')); } catch {}
let tpl = null; try { tpl = JSON.parse(readFileSync('src/digit-templates.json')).templates; } catch {}
const overlay = { width: img.width, height: img.height, data: Uint8ClampedArray.from(img.data) };
const out = [];
for (const b of boxes) {
  drawRect(overlay, b, [255, 60, 60], 3);
  const q = normalizeTightBox(img, b);
  const st = inkStats(img, b, { ...cfg, digit: { top: 0, bottom: 1, side: 0 } });
  const dig = q && tpl ? matchDigit(q, tpl).label : '?';
  const col = st && calib ? calib.colors[classifyColor(st.hue, st.sat, calib)].name : '?';
  out.push(`${col[0]}${dig}`);
}
console.log('  ', out.join(' '));
writeFileSync(join(dirname(file), '_fn-' + basename(file)), jpeg.encode(overlay, 85).data);
