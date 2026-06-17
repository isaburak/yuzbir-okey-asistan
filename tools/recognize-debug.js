// Segmentasyon + renk hata ayıklama: bir örnek görüntüyü işle, kutuları çiz,
// _debug-*.jpg yaz ve tespit edilen taşları satır satır bas.
//   node tools/recognize-debug.js samples/rummikub-racks.jpg
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import jpeg from 'jpeg-js';
import { segmentTiles, tileColor, drawRect, COLOR_RGB, DEFAULT_VISION, creamMask } from '../src/vision.js';

const file = process.argv[2] || 'samples/rummikub-racks.jpg';
const raw = readFileSync(file);
const img = jpeg.decode(raw, { formatAsRGBA: true, maxMemoryUsageInMB: 1024 });

const cfg = { ...DEFAULT_VISION, erode: Number(process.argv[3] || 0) };

// maske dökümü
const mask = creamMask(img, cfg);
const mimg = { width: img.width, height: img.height, data: new Uint8ClampedArray(img.width * img.height * 4) };
for (let p = 0; p < mask.length; p++) { const v = mask[p] ? 255 : 0; mimg.data[p * 4] = v; mimg.data[p * 4 + 1] = v; mimg.data[p * 4 + 2] = v; mimg.data[p * 4 + 3] = 255; }
writeFileSync(join(dirname(file), '_mask-' + basename(file)), jpeg.encode(mimg, 85).data);

const { tiles, medianH, rows } = segmentTiles(img, cfg);
console.log(`${file}: ${img.width}x${img.height}, medyan taş yüksekliği=${medianH}, satır=${rows}, taş=${tiles.length}`);

let line = [];
let lastY = tiles.length ? tiles[0].y : 0;
for (const t of tiles) {
  if (Math.abs(t.y - lastY) > medianH * 0.5) { console.log('  ' + line.join(' ')); line = []; lastY = t.y; }
  const col = tileColor(img, t, cfg);
  drawRect(img, t, COLOR_RGB[col] || COLOR_RGB.null, 3);
  line.push((col || '??').padEnd(6));
}
if (line.length) console.log('  ' + line.join(' '));

const out = join(dirname(file), '_debug-' + basename(file));
writeFileSync(out, jpeg.encode(img, 85).data);
console.log('overlay -> ' + out);
