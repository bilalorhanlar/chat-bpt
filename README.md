# Bizim Yerimiz

Bilal ve kız arkadaşına ait, şifreli özel bir site: birlikte oyun oynanan,
listeler tutulan ve anıların durduğu bir yer.

## Ne var içinde

**Oyunlar** — dördü de skorları veritabanına yazıyor.

| Oyun | Mod | Notlar |
|---|---|---|
| Tavla | online + aynı cihaz | 3B zar, mars/hamars, tur süresi göstergesi |
| Satranç | online + aynı cihaz | 5+0 saat, ekleme yok, süresi biten kaybeder |
| İsim Şehir | online + aynı cihaz | 5 tur, karşılıklı onayla puanlama |
| Hafıza | tek kişilik | kendi fotoğraflarımızla eşleştirme, rekor tutar |

**Diğer** — 4 liste (bu yıl / evlenince / gidilecekler / izlenecekler), özel gün
sayaçları, günün sorusu, zaman kapsülü mektuplar, galeri, şampiyona tablosu.

## Kurulum

```bash
npm install
cp .env.example .env      # DATABASE_URL, AUTH_SECRET, APP_PIN doldur
npm run db:migrate        # tabloları kur
npm run db:seed           # iki kullanıcı + PIN + başlangıç sayaçları
npm run dev               # http://localhost:3000
```

`AUTH_SECRET` en az 24 karakter rastgele olmalı:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

## Komutlar

| Komut | İş |
|---|---|
| `npm run dev` | Next + Socket.IO tek süreçte (geliştirme) |
| `npm run build` | Prisma istemcisi + üretim derlemesi |
| `npm start` | Üretim sunucusu |
| `npm test` | Oyun motorlarının testleri |
| `npm run typecheck` | TypeScript denetimi |
| `npm run db:studio` | Veritabanını tarayıcıda gez |
| `npm run photos` | Fotoğrafları baştan işle (aşağıya bak) |

## Mimari — neden böyle

**Tek servis.** Next.js ve Socket.IO aynı Node sürecinde çalışıyor
(`server/index.ts`). Railway kalıcı bir container verdiği için gerçek WebSocket
doğrudan burada barınıyor; Vercel'in serverless modeli bunu tutamadığından
ayrıca Pusher/Ably gerekirdi.

**Kurallar tek yerde.** Oyun kuralları yalnızca sunucu eylemlerinde
(`src/app/oyunlar/**/actions.ts`) çalışıyor. Soket katmanı hiç kural bilmiyor,
sadece yeni durumu odaya yayınlıyor (`src/lib/realtime.ts`). Aynı mantığı iki
yerde tutsaydık kaçınılmaz olarak ayrışırdı.

**Oyun motorları saf.** `src/games/*` altındaki modüller DOM'a, ağa ve
rastgeleliğe dokunmuyor; zar dışarıdan veriliyor. Bu sayede hem sunucuda
doğrulama hem tarayıcıda anında geri bildirim için aynı kod çalışıyor ve
testleri kolay.

**Tarih işleri.** Sunucu `Europe/Istanbul` saatinde çalışıyor
(`server/index.ts` `TZ`'yi ayarlıyor). Prisma `@db.Date` sütunlarını UTC gece
yarısı olarak veriyor; yerel getiricilerle okumak günü kaydırdığı için tüm
tarih-yalnız dönüşümler `src/lib/date-only.ts` üzerinden gidiyor.

**Canlı saatler istemcide çizilmiyor mu?** Çiziliyor, ama karar sunucunun:
satrançta süre bitişini sunucu ilan ediyor, yoksa sekmesini kapatan hiç
kaybetmezdi.

## Fotoğraflar

Kaynak ekran görüntüleri `photo/` içinde. `npm run photos` iki adım çalıştırır:

1. `scripts/photos/01-trim.py` — siyah bantları kırpar, elle belirlenmiş 6
   dönüş düzeltmesini uygular, telefon arayüzü kalan kareyi temizler, kopyayı
   atar. Düzeltmeler script'in içinde sabit olarak duruyor, yani tekrar
   üretilebilir.
2. `scripts/photos/02-optimize.ts` — 4:5 iz varyantı ve doğal oranlı büyük
   varyantı AVIF + WebP olarak üretir, `src/data/photos.ts` manifestini yazar.

Yeni fotoğraf eklerken `photo/` klasörüne atıp `npm run photos` çalıştırmak
yeterli; dönük olan varsa `01-trim.py` içindeki `ROTATIONS` tablosuna sırasını
yazın.

3B zar modeli (`public/3d/dice.glb`) depoda hazır duruyor. Yeniden üretmek
gerekirse `obj2gltf` bağımlılık olarak eklenmeden çalıştırılabilir:

```bash
npx obj2gltf -i 3d/dice.obj -o public/3d/dice.glb
npx @gltf-transform/cli simplify public/3d/dice.glb public/3d/dice.glb --error 0.0004
npx @gltf-transform/cli quantize public/3d/dice.glb public/3d/dice.glb
```

Bağımlılık olarak tutulmuyordu çünkü `obj2gltf`, `cesium`'u (≈50 MB, Node 22+
isteyen) sürüklüyor ve dağıtım kurulumunu gereksiz yere şişiriyordu.

## Dağıtım (Railway)

`railway.json` hazır. Servise şu değişkenler gerekiyor:

- `DATABASE_URL` — Railway Postgres eklentisinden
- `AUTH_SECRET` — rastgele, üretimde geliştirmedekinden farklı
- `APP_PIN` — ilk tohumlama için 4 rakam

`preDeployCommand` önce `prisma migrate deploy` çalıştırıyor, sonra sunucu
açılıyor. İlk dağıtımdan sonra bir kez `npm run db:seed` gerekiyor.

### Bellek (fatura) neden önemli

Railway RAM'i GB-dakika üzerinden ücretlendiriyor; iki kişilik bir sitede
faturanın neredeyse tamamı boşta duran belleğe gidiyor. Bu yüzden:

- **Tek süreç.** `npm start` ve `tsx` her biri ayrı bir Node süreci açıp
  sadece bekliyordu (~25–45 MB'ı boşa). Sunucu artık derleme anında esbuild
  ile `dist/server.mjs`'e paketleniyor ve `startCommand` onu doğrudan `node`
  ile açıyor — `npm start` üzerinden değil.
- **Heap sınırı.** `--max-old-space-size=128` V8'i daha erken toplamaya
  zorluyor; sınırsızken boşta bile şişiyor. Sınırı düşürmeden önce yük
  altında ölçün, aşılırsa süreç çöker.
- **Küçük bağlantı havuzu.** `src/lib/db.ts` adrese `connection_limit=3`
  ekliyor; her Postgres bağlantısı Postgres servisinde ayrı bir süreç.
- `NODE_ENV=production` verilmezse sunucu geliştirme modunda açılır ve
  1 GB'ı bulur.

### Bağımlılıklar neden böyle bölünmüş

Railway kurulumu `npm ci`'yi dev bağımlılıkları atlayarak çalıştırabiliyor.
Bu yüzden **derleme ve çalışma için gereken her şey `dependencies` içinde**:

- `esbuild` — `npm run build:server` özel sunucuyu `dist/`'e paketliyor
- `tsx` — `db:seed` ve geliştirme sunucusu bununla çalışıyor
- `typescript`, `@types/*` — `next build` tip denetimi yapıyor
- `tailwindcss`, `@tailwindcss/postcss` — stiller derleme anında üretiliyor

`devDependencies` yalnızca gerçekten yerelde kalanları taşıyor: `eslint`,
`eslint-config-next` ve fotoğraf boru hattının kullandığı `sharp`.

Node sürümü `engines` ve `.nvmrc` ile 22'ye sabitlendi — Railway'in varsayılanı
18 ve Next 16 en az 20.9 istiyor.
