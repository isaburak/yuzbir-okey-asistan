// Çözücü doğrulama testleri — `npm test` veya `node test/solver.test.js`
import assert from 'node:assert/strict';
import { analyze } from '../src/solver.js';

const R = 0, Y = 1, B = 2, K = 3; // Kırmızı, Sarı, Mavi, Siyah
const t = (c, n) => ({ c, n });
const J = () => ({ joker: true });

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`  ok  ${name}`); }
  catch (e) { console.error(`FAIL  ${name}\n      ${e.message}`); process.exitCode = 1; }
}

console.log('101 Okey çözücü testleri\n');

test('grup (aynı sayı farklı renk): 3 taş, 15 puan', () => {
  const r = analyze([t(R, 5), t(B, 5), t(K, 5)]);
  assert.equal(r.modes.tiles.tilesUsed, 3);
  assert.equal(r.modes.tiles.value, 15);
  assert.equal(r.modes.score.value, 15);
});

test('seri (aynı renk ardışık): 3 taş, 18 puan', () => {
  const r = analyze([t(R, 5), t(R, 6), t(R, 7)]);
  assert.equal(r.modes.tiles.tilesUsed, 3);
  assert.equal(r.modes.tiles.value, 18);
});

test('grup + joker (sahte okey): 5,5,joker = 3 taş 15 puan', () => {
  const r = analyze([t(R, 5), t(B, 5), J()]);
  assert.equal(r.modes.tiles.tilesUsed, 3);
  assert.equal(r.modes.tiles.value, 15);
  const m = r.modes.tiles.melds[0];
  assert.equal(m.wilds, 1);
});

test('seri + joker: r5,(joker=6),r7 = 3 taş 18 puan', () => {
  const r = analyze([t(R, 5), t(R, 7), J()]);
  assert.equal(r.modes.tiles.tilesUsed, 3);
  assert.equal(r.modes.tiles.value, 18);
});

test('açılamayan el: canOpen=false, deficit doğru', () => {
  const r = analyze([t(R, 5), t(B, 5), t(K, 5)]);
  assert.equal(r.modes.open.canOpen, false);
  assert.equal(r.modes.open.deficit, 101 - 15);
});

test('çift modu: iki çift, seri/grup yok', () => {
  const r = analyze([t(R, 7), t(R, 7), t(B, 3), t(B, 3)]);
  assert.equal(r.modes.pairs.pairs, 2);
  assert.equal(r.modes.tiles.tilesUsed, 0); // aynı renk -> grup/seri olmaz
});

test('çiftten açma: 5 çift -> canOpenPairs=true', () => {
  const r = analyze([
    t(R, 2), t(R, 2), t(Y, 4), t(Y, 4), t(B, 6), t(B, 6),
    t(K, 8), t(K, 8), t(R, 10), t(R, 10),
  ]);
  assert.equal(r.modes.pairs.pairs, 5);
  assert.equal(r.modes.pairs.canOpenPairs, true);
});

test('açılış (>=101): 3 yüksek grup -> 9 taş, 108 puan, açılır', () => {
  const hand = [
    t(R, 13), t(B, 13), t(K, 13),
    t(R, 12), t(B, 12), t(K, 12),
    t(R, 11), t(B, 11), t(K, 11),
  ];
  const r = analyze(hand);
  assert.equal(r.modes.open.canOpen, true);
  assert.equal(r.modes.open.tilesUsed, 9);
  assert.equal(r.modes.open.value, 108);
});

test('açılış en az taş bırakır: 101 sınırını aşan tüm taşları indirir', () => {
  const hand = [
    t(R, 13), t(B, 13), t(K, 13), // 39
    t(R, 12), t(B, 12), t(K, 12), // 36
    t(R, 11), t(B, 11), t(K, 11), // 33  (toplam 108)
    t(Y, 1), t(Y, 2), t(Y, 3),    // +6 ek seri
  ];
  const r = analyze(hand);
  assert.equal(r.modes.open.canOpen, true);
  assert.equal(r.modes.open.tilesUsed, 12); // hepsini indirir, istakada 0 kalır
  assert.equal(r.modes.open.leftover.tiles.length, 0);
});

test('okey dallandırma: gösterge r5 -> okey r6, joker olarak kullanılır', () => {
  const hand = [t(R, 6), t(B, 9), t(Y, 9)]; // r6 = okey
  const r = analyze(hand, { c: R, n: 5 });
  assert.equal(r.modes.tiles.tilesUsed, 3); // 9-grup: b9,y9,(okey r6)
  assert.equal(r.modes.tiles.value, 27);
  assert.equal(r.modes.tiles.usedOkeyAsWild, 1);
});

test('gösterge yoksa r6 normal taştır -> 9 grubu kurulamaz', () => {
  const hand = [t(R, 6), t(B, 9), t(Y, 9)];
  const r = analyze(hand, null);
  assert.equal(r.modes.tiles.tilesUsed, 0);
});

test('performans: 21 taş + 2 joker hızlı çözülür (<1500ms)', () => {
  const hand = [
    t(R, 1), t(R, 2), t(R, 3), t(R, 4), t(R, 5),
    t(B, 5), t(K, 5), t(Y, 5),
    t(Y, 7), t(Y, 8), t(Y, 9), t(Y, 10),
    t(B, 11), t(K, 11), t(R, 11),
    t(K, 2), t(K, 3), t(B, 12), t(B, 13),
    J(), J(),
  ];
  const start = Date.now();
  const r = analyze(hand, { c: B, n: 6 }); // okey = b7
  const ms = Date.now() - start;
  console.log(`      (süre: ${ms}ms, en çok taş: ${r.modes.tiles.tilesUsed}, açılış: ${r.modes.open.canOpen ? r.modes.open.value + ' puan / ' + r.modes.open.tilesUsed + ' taş' : 'yok'})`);
  assert.ok(ms < 1500, `çok yavaş: ${ms}ms`);
  assert.ok(r.modes.tiles.tilesUsed >= 12);
});

console.log(`\n${passed} test geçti.`);
