# İdman · Sakin Kuvvet — çalışma notları (Claude Code için)

- **Ne:** Kişisel antrenman takip uygulaması (PWA): günlere bölünmüş program, set işaretleme, dinlenme sayacı, geçmiş.
- **Yapı:** Tek dosya uygulama: `index.html` (stil ve kod içinde), yanında `sw.js` ve `manifest.json`. Hareket görselleri (51 adet `.gif` / `.jpg`) depo kökünde durur. Derleme adımı yok. Sunucu yok: "Yapay zekâ yorumu" kartı ya özeti panoya kopyalar (kullanıcı kendi yapay zekâ uygulamasına yapıştırır) ya da telefona girilmiş Gemini anahtarıyla doğrudan `generativelanguage.googleapis.com`'a gider; model, anahtarın listesinden en yeni kararlı `gemini-X-flash` olarak seçilir.
- **Program:** `index.html` içindeki `DAYS` dizisi antrenman günlerini ve hareketleri tanımlar. İlke: sakin ve güvenli başlangıç programı; yere inilen hareket, baş üstü itiş, tükenişe giden set yok; arayüz dili sakin, korkutucu değil.
- **Sürüm:** `index.html`'deki `APP_VERSION` (`number`, `date`) ile `sw.js`'deki `CACHE_NAME` (`idman-app-v<numara>`) **birlikte** artırılır; yoksa telefondaki kurulum eski dosyaları göstermeye devam eder.
- **Yeni görsel:** `sw.js`'deki önbellek listesinde dosyalar tek tek yazılı. Yeni görsel eklersen listeye de ekle.
- **Veri:** `localStorage`, `idman:` önekiyle (`store.get` / `store.set`). Kilo/tekrar hareket adına bağlı (`w:`, `r:`, `prev:` + `<gün>:<hareket adı>`; hafif günde `wl:` / `rl:`), tarihli hareket geçmişi `xlog:`, takvim `hist:<tarih>` (sıradaki gün ve kilit buradan hesaplanır), günlük `done:`, `light:`, `warm:`, `check:`; kalıcı `beginner`, `theme`, `aiKey` / `aiModel` (yedeğe girmez), `ai:last`. Hareket adını değiştirmek o hareketin kayıtlarını koparır. Veri adrese bağlı: altbilgideki Dışa/İçe aktar ile taşınır.
- **Çalıştırma:** Herhangi bir statik sunucu yeter (ör. `npx serve .`).
- **Test:** `node test/run.js` (Playwright gerekir). Akışları, sayacı, gün değişimini, dışa/içe aktarmayı, çevrimdışı açılışı, bağlantı kopmasını, sunucu hatasını ve sürüm güncellemesini dener. Değişiklikten sonra çalıştır.
- **Yayın:** `main` → Vercel ve GitHub Pages (Pages depo ayarından açılmalı). **Depo herkese açık:** koda, yorumlara, commit mesajlarına kişisel / sağlık bilgisi yazma.
- **Dil:** Kullanıcıyla Türkçe konuş; arayüz Türkçe.
