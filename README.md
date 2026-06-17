# 101 Okey Asistanı

İstakadaki taşlara göre **en iyi 101 Okey dizilimini** hesaplayan bir web/PWA uygulaması.
Taşlar (ileride) kameradan tanınır, renk ve sayıya göre işlenir; seçilen moda göre en uygun
dizilim **dijital isteka** üzerinde gösterilir.

## Dizilim modları
- **Açılış ≥101** — en az 101 puanla açılıp **istakada en az taş bırakan** dizilim (en çok taş indirir).
- **En yüksek puan** — kullanılan taşların puan toplamını en yükseğe çıkaran dizilim.
- **En çok taş** — en fazla taşı perlere sokan dizilim.
- **Çift** — çiftlerden (aynı renk+sayı iki taş) oluşan dizilim; ≥5 çift ile açılır.

## Uygulanan kurallar (klasik 101 — kullanıcı onaylı)
- 106 taş: 1–13 × 4 renk × 2 kopya (104) + 2 sahte okey.
- **Seri**: aynı renk ardışık, min 3. **Grup**: aynı sayı farklı renk, 3–4 taş (renk tekrar yok).
- **1 yalnızca en altta** (1-2-3 geçerli, 12-13-1 GEÇERSİZ) → 1 her zaman 1 puan. Köşe dönme kapalı.
- Taş puanı = üzerindeki sayı. **Joker**, temsil ettiği taşın değeri kadar puan sayılır.
- **Okey** = gösterge ile aynı renk, bir büyük (gösterge 13 ise okey 1). Okey taşları "gerçek değer ya da joker"
  olarak değerlendirilir; sahte okey her zaman joker.
- `maxJokerPerMeld` (per başına joker) varsayılan **1** — `src/rules.js`'te ayarlanabilir.

Kaynak/varyasyon notları ve kararlar `src/rules.js` `DEFAULT_CONFIG` içinde toplanır.

## Çözücü (solver)
`src/solver.js` — bağımsız (dependency'siz), kesin (exact) dinamik programlama.
"En küçük taşı önce işle" prensibiyle memoize edilir; tek bir `bv[k]` dizisi ("k taş yerleştiren
dizilimlerin maksimum puanı") üç modu birden besler. Okey taşları üst döngüde dallandırılır.
21 taş + jokerler ~3 ms'de çözülür; offline çalışır.

## Geliştirme / çalıştırma
```bash
npm test                 # çözücü doğrulama testleri (12 test)
node tools/validate.js 3000   # bağımsız brute-force ile çapraz doğrulama
npm run serve            # http://localhost:8080 (masaüstü test)
```

### Telefonda kamera için
Kamera (`getUserMedia`) **HTTPS** veya `localhost` gerektirir. Telefonda test için statik barındırma
(GitHub Pages / Netlify / Vercel) önerilir — hepsi HTTPS sağlar. Uygulama tamamen statik dosyalardan oluşur.

## Dosya yapısı
```
index.html              uygulama kabuğu
manifest.webmanifest    PWA manifesti
sw.js                   servis çalışanı (offline)
icon.svg                simge
src/rules.js            sabitler + kural konfigürasyonu
src/solver.js           dizilim çözücüsü (çekirdek)
src/ui.js               taş/isteka çizimi, palet, sonuç
src/recognition.js      kamera bağlantısı (tanıma 2. aşama)
src/app.js              durum + olay bağlama
test/solver.test.js     testler
tools/validate.js       brute-force çapraz doğrulayıcı
tools/serve.js          statik sunucu (dev)
```

## Birincil kullanım: manuel giriş
Renk seç → sayıya dokun ile taşları hızlıca gir; gösterge için görsel seçici. Dizilim anında
seçtiğin moda göre dijital istekada gösterilir. Renkler kullanıcının setine kalibre edildi.

## Kamera (deneysel)
`📷 Kamera` / `🖼️ Foto` ile bir fotoğraf taranabilir. **Renk** tanıma kullanıcının setine kalibre
ve iyi çalışır; **rakam** tanıma taslaktır (kavisli istaka + bitişik taşlar + ♥ + kenar gölgeleri
klasik CV'yi zorlar) — sonucu istekada dokunup düzeltirsin. Kalibrasyon: `node tools/calibrate.js`
(samples/cal-*.jpg'den `src/calibration.json` + `src/digit-templates.json`).

## Yol haritası
- [x] **1. Aşama** — çözücü (3 mod + çift), dijital isteka, manuel giriş, görsel gösterge, PWA.
- [x] **Renk kalibrasyonu** — kullanıcının setine göre (kırmızı/turuncu/turkuaz/siyah).
- [~] **Kameradan rakam tanıma** — deneysel/taslak; güvenilir değil. Gelecek: renge-dayalı mürekkep
      tespiti veya küçük ML modeli (etiketli veri ile).
- [ ] **Dağıtım** — telefonda kamera için HTTPS barındırma (GitHub Pages / Netlify).
