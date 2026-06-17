// Kamera + foto tanıma (tarayıcı tarafı). vision.js boru hattını kullanır.
// Canlı önizleme, kare/foto yakalama ve taş tanıma burada.
import { segmentTiles, tileColor, normalizedInk, inkStats, matchDigit, classifyColor, DEFAULT_VISION } from './vision.js';

let stream = null;
let TEMPLATES = null;
let CALIB = null;

const COLOR_IDX = { red: 0, yellow: 1, blue: 2, black: 3 };

export async function startCamera(videoEl) {
  stopCamera();
  stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false,
  });
  videoEl.srcObject = stream;
  await videoEl.play();
  return stream;
}

export function stopCamera() {
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
}

export function captureFrame(videoEl) {
  const w = videoEl.videoWidth || 1280, h = videoEl.videoHeight || 720;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  canvas.getContext('2d').drawImage(videoEl, 0, 0, w, h);
  return canvas;
}

// Bir <input type=file> görüntüsünü canvas'a çiz
export function imageFileToCanvas(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      // çok büyük fotoğrafları küçült (hız)
      const maxW = 1400;
      const scale = img.width > maxW ? maxW / img.width : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(img.src);
      resolve(canvas);
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

async function loadJSON(url) { try { return await (await fetch(url)).json(); } catch { return null; } }
async function loadTemplates() { if (!TEMPLATES) { const j = await loadJSON('./src/digit-templates.json'); TEMPLATES = j ? j.templates : []; } return TEMPLATES; }
async function loadCalib() { if (CALIB === null) { CALIB = await loadJSON('./src/calibration.json') || false; } return CALIB; }

// Canvas'tan taşları tanı -> [{c,n} | {joker:true}] (taslak; kullanıcı düzeltir)
export async function recognizeTiles(canvas, gosterge = null, cfg = DEFAULT_VISION) {
  const ctx = canvas.getContext('2d');
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const img = { data: imgData.data, width: canvas.width, height: canvas.height };
  const tpl = await loadTemplates();
  const calib = await loadCalib();
  if (calib && calib.absV) cfg = { ...cfg, absV: calib.absV };
  const { tiles } = segmentTiles(img, cfg);
  const out = [];
  for (const t of tiles) {
    const q = normalizedInk(img, t, undefined, undefined, cfg);
    if (!q || q.inkFrac < 0.02) { out.push({ joker: true }); continue; }
    // renk: kalibre edilmiş sınıflandırma (yoksa eski hue eşikleri)
    let c;
    const st = inkStats(img, t, cfg);
    if (calib && st) c = classifyColor(st.hue, st.sat, calib);
    else c = COLOR_IDX[tileColor(img, t, cfg) || 'black'];
    const m = tpl.length ? matchDigit(q, tpl) : { label: null };
    if (!m.label || m.label === 'J') { out.push({ joker: true }); continue; }
    out.push({ c, n: m.label });
  }
  return out;
}
