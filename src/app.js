// Uygulama bağlantısı: durum + olaylar + yeniden hesaplama.
import { analyze } from './solver.js';
import { DEFAULT_CONFIG, COLORS, okeyTypeFrom, tileLabel } from './rules.js';
import {
  el, renderHand, renderPalette, renderNumGrid, renderResult, tileEl,
} from './ui.js';
import { startCamera, stopCamera, captureFrame, recognizeTiles, imageFileToCanvas } from './recognition.js';

const MODES = [
  { key: 'open', tr: 'Açılış ≥101' },
  { key: 'score', tr: 'En yüksek puan' },
  { key: 'tiles', tr: 'En çok taş' },
  { key: 'pairs', tr: 'Çift' },
];

const state = {
  hand: [],
  gosterge: null,
  mode: 'open',
  pickColor: 0,
  config: { ...DEFAULT_CONFIG },
};

const $ = (id) => document.getElementById(id);

function recompute() {
  $('handCount').textContent = `(${state.hand.length} taş)`;
  renderHand($('handRack'), state.hand, removeTile);
  const result = analyze(state.hand, state.gosterge, state.config);
  renderResult($('result'), result, state.mode);
  renderOkeyHint();
}

function addTile(c, n) { state.hand.push({ c, n }); recompute(); }
function addJoker() { state.hand.push({ joker: true }); recompute(); }
function removeTile(i) { state.hand.splice(i, 1); recompute(); }

function renderTabs() {
  const tabs = $('tabs');
  tabs.replaceChildren();
  for (const m of MODES) {
    tabs.appendChild(el('div', {
      class: `tab${state.mode === m.key ? ' active' : ''}`, text: m.tr,
      onclick: () => { state.mode = m.key; renderTabs(); recompute(); },
    }));
  }
}

function renderGostergeView() {
  const v = $('gostergeView');
  v.replaceChildren();
  if (state.gosterge) v.appendChild(tileEl(state.gosterge.c, state.gosterge.n, { sm: true }));
  else v.appendChild(el('span', { class: 'muted', text: 'Yok' }));
}

function renderOkeyHint() {
  const okey = okeyTypeFrom(state.gosterge);
  $('okeyHint').textContent = okey
    ? `Okey (joker): ${tileLabel(okey.c, okey.n)} — bu taşlar ve sahte okey joker sayılır.`
    : 'Gösterge seçilmezse yalnız sahte okey joker sayılır.';
}

// --- gösterge seçimi (görsel: renk + sayı) ---
let gpColor = 0;
function renderGostergePicker() {
  const p = $('gostergePicker');
  p.replaceChildren();
  const colors = el('div', { class: 'row' });
  COLORS.forEach((col, c) => colors.appendChild(el('button', {
    class: `color-btn${gpColor === c ? ' active' : ''}`, 'data-c': c, text: col.tr[0], title: col.tr,
    onclick: () => { gpColor = c; [...colors.children].forEach((b) => b.classList.toggle('active', Number(b.dataset.c) === c)); },
  })));
  const grid = el('div', { class: 'num-grid' });
  for (let n = 1; n <= 13; n++) grid.appendChild(el('button', {
    class: 'num-btn', text: String(n),
    onclick: () => { state.gosterge = { c: gpColor, n }; p.hidden = true; renderGostergeView(); recompute(); },
  }));
  p.appendChild(colors); p.appendChild(grid);
}
function toggleGostergePicker() {
  const p = $('gostergePicker');
  if (p.hidden) { renderGostergePicker(); p.hidden = false; } else { p.hidden = true; }
}

// --- kamera ---
async function openCamera() {
  const panel = $('camPanel');
  panel.classList.add('open');
  $('camHint').textContent = '';
  try {
    await startCamera($('cam'));
  } catch (e) {
    $('camHint').textContent = 'Kameraya erişilemedi: ' + e.message + ' (HTTPS veya localhost gerekir).';
  }
}
function closeCamera() { stopCamera(); $('camPanel').classList.remove('open'); }

async function capture() {
  try {
    const canvas = captureFrame($('cam'));
    const tiles = await recognizeTiles(canvas, state.gosterge);
    applyRecognized(tiles);
  } catch (e) {
    $('camHint').textContent = e.message;
  }
}

async function loadPhoto(file) {
  if (!file) return;
  try {
    const canvas = await imageFileToCanvas(file);
    const tiles = await recognizeTiles(canvas, state.gosterge);
    applyRecognized(tiles);
    $('camHint').textContent = `Tanındı: ${tiles.length} taş. Yanlışları dokunup düzeltebilirsin.`;
    $('camPanel').classList.add('open');
  } catch (e) {
    $('camHint').textContent = 'Tanıma hatası: ' + e.message;
    $('camPanel').classList.add('open');
  }
}

function applyRecognized(tiles) {
  if (Array.isArray(tiles)) { state.hand = tiles; recompute(); }
}

function sampleHand() {
  const t = (c, n) => ({ c, n });
  // ~21 taşlık örnek el
  state.hand = [
    t(0, 1), t(0, 2), t(0, 3), t(0, 4), t(0, 5),
    t(2, 5), t(3, 5), t(1, 5),
    t(1, 7), t(1, 8), t(1, 9), t(1, 10),
    t(2, 11), t(3, 11), t(0, 11),
    t(3, 2), t(3, 3), t(2, 12), t(2, 13),
    { joker: true }, { joker: true },
  ];
  state.gosterge = { c: 2, n: 6 }; // okey = Mavi 7
  renderGostergeView();
  recompute();
}

function init() {
  renderPalette($('palette'), () => state.pickColor, (c) => { state.pickColor = c; }, addJoker);
  renderNumGrid($('numGrid'), (n) => addTile(state.pickColor, n));
  renderTabs();
  renderGostergeView();

  $('setGosterge').addEventListener('click', toggleGostergePicker);
  $('clearGosterge').addEventListener('click', () => { state.gosterge = null; $('gostergePicker').hidden = true; renderGostergeView(); recompute(); });
  $('clearHand').addEventListener('click', () => { state.hand = []; recompute(); });
  $('sampleBtn').addEventListener('click', sampleHand);
  $('camBtn').addEventListener('click', openCamera);
  $('camClose').addEventListener('click', closeCamera);
  $('captureBtn').addEventListener('click', capture);
  $('photoBtn').addEventListener('click', () => $('photoInput').click());
  $('photoInput').addEventListener('change', (e) => loadPhoto(e.target.files[0]));

  recompute();
}

document.addEventListener('DOMContentLoaded', init);
