# İdman · Sakin Kuvvet — çalışma notları (Claude Code için)

- **Ne:** Kişisel antrenman takip uygulaması (PWA): günlere bölünmüş program, set işaretleme, dinlenme sayacı, geçmiş.
- **Yapı:** Tek dosya uygulama: `index.html` (stil ve kod içinde), yanında `sw.js` ve `manifest.json`. Tek sunucu parçası `api/weekly.mjs` (Vercel fonksiyonu, haftalık değerlendirme; `@anthropic-ai/sdk`). Gizli değerler yalnızca Vercel ortam değişkenlerinde: `ANTHROPIC_API_KEY`, `ACCESS_CODE`; depoya asla yazılmaz. Hareket görselleri (51 adet `.gif` / `.jpg`) depo kökünde durur. Derleme adımı yok.
- **Program:** `index.html` içindeki `DAYS` dizisi antrenman günlerini ve hareketleri tanımlar. İlke: sakin ve güvenli başlangıç programı; yere inilen hareket, baş üstü itiş, tükenişe giden set yok; arayüz dili sakin, korkutucu değil.
- **Sürüm:** `index.html`'deki `APP_VERSION` (`number`, `date`) ile `sw.js`'deki `CACHE_NAME` (`idman-app-v<numara>`) **birlikte** artırılır; yoksa telefondaki kurulum eski dosyaları göstermeye devam eder.
- **Yeni görsel:** `sw.js`'deki önbellek listesinde dosyalar tek tek yazılı. Yeni görsel eklersen listeye de ekle.
- **Veri:** `localStorage`, `idman:` önekiyle (`store.get` / `store.set`). Kilo/tekrar hareket adına bağlı (`w:`, `r:`, `prev:` + `<gün>:<hareket adı>`; hafif günde `wl:` / `rl:`), hareket geçmişi `xlog:` (haftalık değerlendirme kullanır), takvim `hist:<tarih>` (sıradaki gün ve kilit buradan hesaplanır), günlük `done:`, `light:`, `warm:`, `check:`; kalıcı `beginner`, `theme`, `weeklyCode` (yedeğe girmez), `weeklyNote`. Hareket adını değiştirmek o hareketin kayıtlarını koparır. Veri adrese bağlı: altbilgideki Dışa/İçe aktar ile taşınır.
- **Çalıştırma:** Herhangi bir statik sunucu yeter (ör. `npx serve .`).
- **Test:** `node test/run.js` (Playwright gerekir). Akışları, sayacı, gün değişimini, dışa/içe aktarmayı, çevrimdışı açılışı, bağlantı kopmasını, sunucu hatasını ve sürüm güncellemesini dener. Değişiklikten sonra çalıştır.
- **Yayın:** `main` → Vercel ve GitHub Pages (Pages depo ayarından açılmalı). **Depo herkese açık:** koda, yorumlara, commit mesajlarına kişisel / sağlık bilgisi yazma.
- **Dil:** Kullanıcıyla Türkçe konuş; arayüz Türkçe.
