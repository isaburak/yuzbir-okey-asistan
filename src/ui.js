// Arayüz bileşenleri: taş/isteka çizimi, palet, sonuç gösterimi.
import { COLORS, MAX_NUM } from './rules.js';

const COLOR_CLASS = ['n-red', 'n-yellow', 'n-blue', 'n-black'];
const KIND_TR = { run: 'Seri', group: 'Grup', pair: 'Çift' };

export function el(tag, props = {}, children = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined) e.setAttribute(k, v);
  }
  for (const c of [].concat(children)) if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  return e;
}

// Normal taş
export function tileEl(c, n, { sm = false, removable = false, onRemove = null } = {}) {
  const t = el('div', { class: `tile${sm ? ' sm' : ''}${removable ? ' removable' : ''}` },
    [el('span', { class: COLOR_CLASS[c], text: String(n) })]);
  if (removable && onRemove) t.addEventListener('click', onRemove);
  return t;
}

// Joker (sahte okey / okey) — temsil ettiği taşı gösterir
export function jokerEl(repr, { sm = false, removable = false, onRemove = null } = {}) {
  const inner = [el('span', { class: 'star', text: '★' })];
  if (repr) inner.push(el('span', { class: COLOR_CLASS[repr.c], text: String(repr.n) }));
  else inner.push(el('span', { class: 'n-black', text: '?' }));
  const t = el('div', { class: `tile joker${sm ? ' sm' : ''}${removable ? ' removable' : ''}` }, inner);
  if (removable && onRemove) t.addEventListener('click', onRemove);
  return t;
}

// Eldeki taşları diz (tıkla -> çıkar)
export function renderHand(container, hand, onRemove) {
  container.replaceChildren();
  if (!hand.length) { container.appendChild(el('span', { class: 'muted', text: 'Henüz taş yok.' })); return; }
  const order = hand.map((t, i) => ({ t, i }));
  order.sort((a, b) => {
    if (a.t.joker !== b.t.joker) return a.t.joker ? 1 : -1;
    if (a.t.joker) return 0;
    return (a.t.n - b.t.n) || (a.t.c - b.t.c);
  });
  for (const { t, i } of order) {
    const node = t.joker
      ? jokerEl(null, { removable: true, onRemove: () => onRemove(i) })
      : tileEl(t.c, t.n, { removable: true, onRemove: () => onRemove(i) });
    container.appendChild(node);
  }
}

// Palet: renk düğmeleri + sahte okey
export function renderPalette(container, getColor, setColor, addJoker) {
  container.replaceChildren();
  COLORS.forEach((col, c) => {
    container.appendChild(el('button', {
      class: `color-btn${getColor() === c ? ' active' : ''}`, 'data-c': c, text: col.tr[0],
      title: col.tr,
      onclick: () => { setColor(c); [...container.children].forEach((b) => b.classList.toggle('active', Number(b.dataset.c) === c)); },
    }));
  });
  container.appendChild(el('div', { class: 'spacer' }));
  container.appendChild(el('button', { class: 'btn', text: '★ Sahte Okey', onclick: addJoker }));
}

export function renderNumGrid(container, onPick) {
  container.replaceChildren();
  for (let n = 1; n <= MAX_NUM; n++) {
    container.appendChild(el('button', { class: 'num-btn', text: String(n), onclick: () => onPick(n) }));
  }
}

function cellEl(cell, sm) {
  return cell.joker ? jokerEl(cell.repr, { sm }) : tileEl(cell.c, cell.n, { sm });
}

function meldEl(meld) {
  const tiles = el('div', { class: 'meld' }, meld.cells.map((c) => cellEl(c, true)));
  const tag = el('div', { class: 'tag', text: `${KIND_TR[meld.kind]} · ${meld.value}` });
  return el('div', { class: 'meld-wrap' }, [tiles, tag]);
}

// İstaka üzerinde diziliş: melder + (varsa) kalan taşlar
export function rackEl(melds, leftover) {
  const rack = el('div', { class: 'rack' });
  if (!melds || !melds.length) rack.appendChild(el('span', { class: 'leftover-label', text: 'Per (dizi) oluşmadı.' }));
  for (const m of melds || []) rack.appendChild(meldEl(m));
  if (leftover && (leftover.tiles.length || leftover.wilds)) {
    rack.appendChild(el('div', { class: 'leftover-sep' }));
    rack.appendChild(el('div', { class: 'leftover-label', text: `İstakada kalan (${leftover.tiles.length + leftover.wilds})` }));
    const lo = el('div', { class: 'meld', style: 'background:transparent;border-style:dashed' });
    const sorted = leftover.tiles.slice().sort((a, b) => (a.n - b.n) || (a.c - b.c));
    for (const t of sorted) lo.appendChild(tileEl(t.c, t.n, { sm: true }));
    for (let i = 0; i < leftover.wilds; i++) lo.appendChild(jokerEl(null, { sm: true }));
    rack.appendChild(lo);
  }
  return rack;
}

function stat(k, v) { return el('div', { class: 'stat' }, [el('div', { class: 'k', text: k }), el('div', { class: 'v', text: String(v) })]); }
function badge(cls, text) { return el('span', { class: `badge ${cls}`, text }); }

// Mod sonucunu çiz
export function renderResult(container, result, mode) {
  container.replaceChildren();
  const m = result.modes[mode];
  const summary = el('div', { class: 'summary' });

  if (mode === 'open') {
    if (m.canOpen) {
      summary.appendChild(stat('Açılış puanı', m.value));
      summary.appendChild(stat('İnen taş', m.tilesUsed));
      summary.appendChild(stat('İstakada kalan', (m.leftover.tiles.length + m.leftover.wilds)));
      summary.appendChild(badge('ok', '✓ Açılır (≥101)'));
    } else {
      summary.appendChild(stat('En fazla puan', m.value));
      summary.appendChild(badge('no', `✗ Açılamaz · 101'e ${m.deficit} eksik`));
    }
    container.appendChild(summary);
    container.appendChild(rackEl(m.melds, m.leftover));
    container.appendChild(el('div', { class: 'hint', text: 'Hedef: en az 101 puanla açılıp istakada en az taş bırakmak.' }));
    return;
  }

  if (mode === 'pairs') {
    if (!m) { container.appendChild(el('span', { class: 'muted', text: 'Çift bulunamadı.' })); return; }
    summary.appendChild(stat('Çift', m.pairs));
    summary.appendChild(stat('Taş', m.tilesUsed));
    summary.appendChild(m.canOpenPairs ? badge('ok', '✓ Çiftten açılır (≥5)') : badge('warn', `Açmaya ${Math.max(0, 5 - m.pairs)} çift kaldı`));
    container.appendChild(summary);
    container.appendChild(rackEl(m.melds, m.leftover));
    return;
  }

  // score / tiles
  summary.appendChild(stat('Puan', m.value));
  summary.appendChild(stat('Kullanılan taş', m.tilesUsed));
  summary.appendChild(stat('Kalan', (m.leftover.tiles.length + m.leftover.wilds)));
  if (m.usedOkeyAsWild) summary.appendChild(badge('warn', `${m.usedOkeyAsWild} okey joker olarak`));
  container.appendChild(summary);
  container.appendChild(rackEl(m.melds, m.leftover));
}
