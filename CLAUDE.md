# İdman · Sakin Kuvvet — çalışma notları (Claude Code için)

- **Ne:** Kişisel antrenman takip uygulaması (PWA): günlere bölünmüş program, set işaretleme, dinlenme sayacı, geçmiş.
- **Yapı:** Tek dosya uygulama: `index.html` (stil ve kod içinde), yanında `sw.js` ve `manifest.json`. Hareket görselleri (47 adet `.gif` / `.jpg`) depo kökünde durur. Derleme adımı yok.
- **Program:** `index.html` içindeki `DAYS` dizisi antrenman günlerini ve hareketleri tanımlar.
- **Sürüm:** `index.html`'deki `APP_VERSION` (`number`, `date`) ile `sw.js`'deki `CACHE_NAME` (`idman-app-v<numara>`) **birlikte** artırılır; yoksa telefondaki kurulum eski dosyaları göstermeye devam eder.
- **Yeni görsel:** `sw.js`'deki önbellek listesinde dosyalar tek tek yazılı. Yeni görsel eklersen listeye de ekle.
- **Veri:** `localStorage`, `idman:` önekiyle (`store.get` / `store.set`): `idman:done:<gün>`, `idman:theme` vb.
- **Çalıştırma:** Herhangi bir statik sunucu yeter (ör. `npx serve .`).
- **Dil:** Kullanıcıyla Türkçe konuş; arayüz Türkçe.
