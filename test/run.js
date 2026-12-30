// İdman uygulaması — kapsamlı test seti
const { chromium } = require('playwright');
// Çalıştırma: node test/run.js   (Playwright gerekir; test sunucusunu kendisi başlatır)
const fs = require('fs'), os = require('os'), path = require('path'), { execSync, spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..'), BASE = 'http://localhost:8790/';
const SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'idman-test-'));
const srv = spawn(process.execPath, [path.join(__dirname, 'server.js'), ROOT, '8790'], { stdio: 'ignore' });
process.on('exit', () => srv.kill());
const results = []; let cur = '';
const ok = (cond, msg) => { results.push([cond ? 'GEÇTİ' : 'KALDI', cur, msg]); };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg} (beklenen ${JSON.stringify(b)}, gelen ${JSON.stringify(a)})`);
const mode = m => fetch(BASE + '__mode?m=' + m);
const MON = '2026-12-21T10:00:00';

// Tarihi sabitle (Pazartesi); __adv(ms) ile ileri sar, yenilemede korunur
const clock = start => {
  const R = Date, base = new R(start).getTime();
  const off = () => +(sessionStorage.getItem('__off') || 0);
  window.Date = class extends R { constructor(...a) { super(...(a.length ? a : [base + off()])); } static now() { return base + off(); } };
  window.__adv = ms => sessionStorage.setItem('__off', off() + ms);
};

async function page(ctx, { start = MON, snooze = true } = {}) {
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', e => p.errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) p.errs.push(m.text()); });
  await p.addInitScript(clock, start);
  if (snooze) await p.addInitScript(() => localStorage.setItem('idman:installLater', String(Date.now())));
  return p;
}
const ls = (p, k) => p.evaluate(k => JSON.parse(localStorage.getItem('idman:' + k)), k);
const setsOfCard = (p, i) => p.$$(`.ex[data-i="${i}"] .set-btn`);
async function doAll(p) { const n = await p.$$eval('.ex', e => e.length); for (let i = 0; i < n; i++) for (const b of await setsOfCard(p, i)) if (await b.getAttribute('aria-pressed') !== 'true') await b.click(); }

(async () => {
  await new Promise(r => setTimeout(r, 500)); // sunucu açılsın
  // ---------- 1. Statik kontroller ----------
  cur = 'Statik';
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  scripts.forEach((s, i) => { const f = path.join(SHOTS, `s${i}.js`); fs.writeFileSync(f, s); try { execSync(`node --check ${f}`); ok(true, `script ${i + 1} sözdizimi`); } catch (e) { ok(false, `script ${i + 1} sözdizimi: ${e.message}`); } });
  const used = [...new Set([...html.matchAll(/['"]([^'"]+\.(?:gif|jpg))['"]/g)].map(m => m[1]))];
  const cached = [...new Set([...sw.matchAll(/'\.\/([^']+)'/g)].map(m => m[1]))];
  const missing = used.filter(f => !fs.existsSync(path.join(ROOT, f)));
  ok(!missing.length, `kullanılan ${used.length} görselin hepsi diskte ${missing.join(', ')}`);
  const notCached = used.filter(f => !cached.includes(f));
  ok(!notCached.length, `kullanılan görsellerin hepsi önbellek listesinde ${notCached.join(', ')}`);
  ok(cached.every(f => fs.existsSync(path.join(ROOT, f))), 'önbellek listesindeki her dosya diskte');
  const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  ok(man.icons.every(i => fs.existsSync(path.join(ROOT, i.src))), 'manifest simgeleri diskte');
  const v = html.match(/number: (\d+)/)[1], c = sw.match(/idman-app-v(\d+)/)[1];
  eq(v, c, 'APP_VERSION ile CACHE_NAME eşleşiyor');

  const b = await chromium.launch();

  // ---------- 2. Açılış, görseller, düzen ----------
  cur = 'Açılış';
  {
    const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: 'block' });
    const p = await page(ctx);
    await p.goto(BASE); await p.waitForLoadState('networkidle');
    eq(await p.textContent('#todayPill'), 'Bugün: A Günü', 'pazartesi etiketi');
    eq(await p.getAttribute('.tab[aria-selected="true"]', 'data-id'), 'fbA', 'A günü açık');
    eq(await p.textContent('#statMoves'), '18', 'hareket sayısı');
    for (const id of ['fbA', 'fbB', 'fbC']) {
      await p.click(`.tab[data-id="${id}"]`);
      await p.$$eval('details.alts', d => d.forEach(x => x.open = true));
      await p.$$eval('img', imgs => imgs.forEach(i => i.loading = 'eager'));
      await p.waitForTimeout(800);
      const broken = await p.$$eval('img', imgs => imgs.filter(i => !i.complete || !i.naturalWidth).map(i => i.getAttribute('src')));
      ok(!broken.length, `${id}: tüm görseller yüklendi ${broken.join(', ')}`);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      ok(over <= 0, `${id}: 360 px'de yatay taşma yok (${over})`);
    }
    await p.click('#themeBtn');
    eq(await p.getAttribute('html', 'data-theme'), 'dark', 'koyu tema');
    await p.reload();
    eq(await p.getAttribute('html', 'data-theme'), 'dark', 'koyu tema yenilemede kalıyor');
    await p.screenshot({ path: path.join(SHOTS, 'dark.png') });
    ok(!p.errs.length, 'konsol hatası yok ' + p.errs.join(' | '));
    await ctx.close();
  }

  // ---------- 3. Antrenman akışları ----------
  const fresh = async (opts) => { const ctx = await b.newContext({ serviceWorkers: 'block' }); const p = await page(ctx, opts); await p.goto(BASE); await p.waitForTimeout(300); return [ctx, p]; };
  cur = 'Normal gün';
  {
    const [ctx, p] = await fresh();
    await p.click('#warmDone');
    await p.fill('.ex[data-i="2"] [data-w]', '80');
    await doAll(p);
    eq(await p.textContent('#ringTxt'), '100%', 'halka %100');
    ok((await p.textContent('#progressTxt')).startsWith('Harika'), 'tamamlandı mesajı');
    eq(await ls(p, 'hist:2026-12-21'), { day: 'fbA', walk: false, light: false }, 'takvim kaydı');
    eq(await ls(p, 'last:fbA'), '2026-12-21', 'son tarih');
    await p.fill('.ex[data-i="2"] [data-r]', '15');
    eq((await ls(p, 'prev:fbA:Leg Press')).r, '15', 'son setten sonra yazılan tekrar kayda girdi');
    await p.click('.ex[data-i="0"] .set-btn[data-set="1"]');
    eq(await ls(p, 'hist:2026-12-21'), null, 'bir set geri alınınca takvim kaydı silindi');
    eq(await ls(p, 'last:fbA'), null, 'son tarih eski haline döndü');
    ok(!p.errs.length, 'konsol hatası yok ' + p.errs.join(' | '));
    await ctx.close();
  }
  cur = 'Ertesi hafta önerisi';
  {
    const [ctx, p] = await fresh();
    await p.evaluate(() => { localStorage.setItem('idman:prev:fbA:Leg Press', JSON.stringify({ date: '2026-12-14', w: '47,5', r: '15' })); localStorage.setItem('idman:w:fbA:Leg Press', '"47,5"'); localStorage.setItem('idman:last:fbA', '"2026-12-14"'); });
    await p.reload();
    ok((await p.textContent('.ex[data-i="2"] .prev')).includes('bugün 50 kg deneyin'), 'virgüllü kilo (47,5) → 50 kg önerisi');
    ok((await p.textContent('#progressTxt')).includes('Son: 14 Ara'), 'son tarih gösterimi');
    await p.fill('.ex[data-i="2"] [data-w]', '50,5');
    eq(await ls(p, 'w:fbA:Leg Press'), '50,5', 'virgüllü kilo girilebiliyor');
    await p.click('#lightBtn');
    ok((await p.textContent('.ex[data-i="2"] .meta.light-kg')).includes('40'), 'hafif gün %80 önerisi (50,5 → 40)');
    await doAll(p); await p.click('#resetDay'); await p.click('#resetDay');
    ok((await p.textContent('#progressTxt')).includes('Son: 14 Ara'), 'sıfırlayınca son tarih 14 Ara\'ya döndü');
    ok(!p.errs.length, 'konsol hatası yok ' + p.errs.join(' | '));
    await ctx.close();
  }
  cur = 'Hafif gün / Başlangıç';
  {
    const [ctx, p] = await fresh();
    for (const s of ['1', '2', '3']) await p.click(`.ex[data-i="0"] .set-btn[data-set="${s}"]`);
    await p.click('#lightBtn'); await doAll(p);
    ok((await p.textContent('#progressTxt')).startsWith('Harika'), 'hafif gün ortada açılınca gün tamamlanıyor');
    eq((await ls(p, 'hist:2026-12-21')).light, true, 'takvimde hafif olarak işaretli');
    await p.click('#lightBtn');
    ok(!(await p.textContent('#progressTxt')).startsWith('Harika'), 'hafif kapatılınca gün yeniden eksik');
    await p.click('#beginBtn');
    ok((await p.textContent('#progressTxt')).startsWith('Harika'), 'başlangıç dönemi (2 set) ile gün tamam');
    eq(await ls(p, 'hist:2026-12-21'), { day: 'fbA', walk: false, light: false }, 'başlangıçta hafif sayılmıyor');
    await p.evaluate(() => __adv(22 * 864e5)); await p.reload();
    ok((await p.textContent('#beginBtn small')).includes('3 hafta doldu'), '22 gün sonra uyarı');
    ok(!p.errs.length, 'konsol hatası yok ' + p.errs.join(' | '));
    await ctx.close();
  }
  cur = 'Günlük soru / yürüyüş';
  {
    const [ctx, p] = await fresh();
    await p.click('.chk[data-k="anx"][data-v="2"]');
    ok(!!(await p.$('#chkLight')), 'kaygı yüksek → hafif gün önerisi');
    await p.click('#chkLight');
    eq(await p.getAttribute('#lightBtn', 'aria-pressed'), 'true', 'öneri hafif günü açtı');
    await p.click('.chk[data-k="anx"][data-v="2"]');
    eq((await ls(p, 'check:2026-12-21')).anx, null, 'aynı seçeneğe dokununca kalkıyor');
    await p.click('#walkToday');
    eq(await ls(p, 'hist:2026-12-21'), { walk: true }, 'antrenmansız yürüyüş kaydı');
    ok((await p.textContent('.hist-top')).includes('0 antrenman · 1 yürüyüş'), 'sayaçlar doğru');
    await p.fill('.walk-log [data-walk="km"]', '3,2'); await p.fill('.walk-log [data-walk="min"]', '40');
    eq(await p.textContent('#walkSpeed'), 'ort. 4,8 km/sa · 12:30 dk/km', 'yürüyüş hızı hesaplandı');
    eq(await ls(p, 'hist:2026-12-21'), { walk: true, km: '3,2', min: '40' }, 'km ve dk kaydedildi');
    await p.reload(); await p.waitForTimeout(300);
    eq(await p.inputValue('.walk-log [data-walk="km"]'), '3,2', 'yenilemede km duruyor');
    ok((await p.textContent('.hist-top')).includes('3,2 km'), 'takvimde toplam km');
    await p.click('.ex[data-i="0"] .set-btn[data-set="1"]');
    eq(await p.textContent('#walkSpeed'), 'ort. 4,8 km/sa · 12:30 dk/km', 'set işaretleyince hız satırı korunuyor');
    await p.click('#walkToday');
    eq(await ls(p, 'hist:2026-12-21'), null, 'yürüyüş geri alındı');
    ok(!(await p.$('.walk-log')), 'geri alınca km/dk kutuları kalktı');
    ok(!p.errs.length, 'konsol hatası yok ' + p.errs.join(' | '));
    await ctx.close();
  }
  cur = 'Dinlenme sayacı';
  {
    const [ctx, p] = await fresh();
    await p.click('.ex[data-i="0"] .set-btn[data-set="1"]');
    ok(await p.$eval('#timer', e => e.classList.contains('show')), 'set sonrası sayaç açıldı');
    eq(await p.textContent('#timerTime'), '2:00', 'chest press 2 dk');
    await p.click('#timerPlus'); await p.waitForTimeout(300);
    eq(await p.textContent('#timerTime'), '2:15', '+15');
    await p.click('#timerMinus'); await p.click('#timerMinus'); await p.waitForTimeout(300);
    eq(await p.textContent('#timerTime'), '1:45', '−15 −15');
    await p.reload(); await p.waitForTimeout(300);
    ok(await p.$eval('#timer', e => e.classList.contains('show')), 'yenilemede sayaç sürüyor');
    await p.evaluate(() => __adv(200 * 1000)); await p.waitForTimeout(400);
    eq(await p.textContent('#timerTime'), 'Hazır', 'süre doldu');
    await p.click('#timerPlus'); await p.waitForTimeout(300);
    eq(await p.textContent('#timerTime'), '0:15', 'süre bitince +15 ek dinlenme');
    await p.click('#timerSkip');
    ok(!(await p.$eval('#timer', e => e.classList.contains('show'))), 'Geç kapattı');
    await p.click('.ex[data-i="0"] .set-btn[data-set="2"]');
    await p.evaluate(() => __adv(300 * 1000)); await p.reload(); await p.waitForTimeout(300);
    ok(!(await p.$eval('#timer', e => e.classList.contains('show'))), 'süresi dolmuş sayaç yenilemede açılmıyor');
    ok(!p.errs.length, 'konsol hatası yok ' + p.errs.join(' | '));
    await ctx.close();
  }
  cur = 'Gün değişimi';
  {
    const [ctx, p] = await fresh();
    await p.click('.ex[data-i="0"] .set-btn[data-set="1"]');
    await p.evaluate(() => { __adv(864e5); document.dispatchEvent(new Event('visibilitychange')); });
    await p.waitForTimeout(200);
    eq(await p.textContent('#todayPill'), 'Bugün dinlenme · Sıradaki: Çarşamba (B Günü)', 'salı: dinlenme etiketi');
    eq(await p.getAttribute('.tab[aria-selected="true"]', 'data-id'), 'fbB', 'salı: B açık');
    await p.click('.tab[data-id="fbA"]');
    eq(await p.$$eval('.set-btn[aria-pressed="true"]', e => e.length), 0, 'dünün set işaretleri sıfırlandı');
    await p.evaluate(() => { __adv(5 * 864e5); document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(200);
    eq(await p.textContent('#todayPill'), 'Bugün dinlenme · Sıradaki: Pazartesi (A Günü)', 'pazar: sıradaki pazartesi');
    ok(!p.errs.length, 'konsol hatası yok ' + p.errs.join(' | '));
    await ctx.close();
  }
  cur = 'Sıra (son yapılan gün)';
  {
    const [ctx, p] = await fresh();
    const wake = days => p.evaluate(d => { __adv(d * 864e5); document.dispatchEvent(new Event('visibilitychange')); }, days).then(() => p.waitForTimeout(200));
    const active = () => p.getAttribute('.tab[aria-selected="true"]', 'data-id');
    const lockedTabs = () => p.$$eval('.tab[disabled]', t => t.map(x => x.dataset.id));
    await doAll(p);
    eq(await p.textContent('#todayPill'), 'Bugün: A Günü ✓ · Sıradaki: B Günü', 'A bitince etiket');
    eq(await lockedTabs(), [], 'aynı gün içinde kilit yok');
    await wake(1);
    eq(await active(), 'fbB', 'ertesi gün B açılıyor');
    eq(await lockedTabs(), ['fbA'], 'A kilitli');
    ok((await p.textContent('#todayPill')).includes('Dün antrenman yaptınız'), 'dün antrenman notu');
    await p.click('.tab[data-id="fbA"]', { force: true });
    eq(await active(), 'fbB', 'kilitli sekmeye dokununca değişmiyor');
    await wake(4);
    eq(await active(), 'fbB', 'günler kaçırılınca yine B (program kaymıyor)');
    eq(await p.textContent('#todayPill'), 'Sıradaki antrenman: B Günü', 'kaçırılan günlerden sonra etiket');
    await doAll(p);
    await wake(1);
    eq(await active(), 'fbC', 'B bitince sıradaki C');
    eq(await lockedTabs(), ['fbB'], 'B kilitli');
    await doAll(p);
    await wake(2);
    eq(await active(), 'fbA', 'C bitince başa dön: A');
    eq(await lockedTabs(), ['fbC'], 'C kilitli');
    ok(!p.errs.length, 'konsol hatası yok ' + p.errs.join(' | '));
    await ctx.close();
  }
  cur = 'Yapay zekâ yorumu';
  {
    const ctx = await b.newContext({ acceptDownloads: true, serviceWorkers: 'block' });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE.replace(/\/$/, '') });
    const p = await page(ctx);
    await p.addInitScript(() => { window.AI_TIMEOUT_MS = 1200; });
    const G = 'https://generativelanguage.googleapis.com/v1beta';
    const OKREPLY = { status: 200, body: { candidates: [{ content: { parts: [{ text: 'düşünce', thought: true }, { text: 'Bu dönem: 1 antrenman.' }] } }] } };
    let gen = null, genUrl = null, genKey = null, listCalls = 0, genUrls = [], genReply = OKREPLY, genQueue = [];
    await p.route(G + '/models?*', r => { listCalls++; r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ models: [
      { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-3-flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-3-flash-lite', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-3.5-flash-preview', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-3-pro', supportedGenerationMethods: ['generateContent'] }] }) }); });
    await p.route(G + '/models/*:generateContent', r => { genUrl = r.request().url(); genUrls.push(genUrl.replace(/^.*models\//, '')); genKey = r.request().headers()['x-goog-api-key']; gen = JSON.parse(r.request().postData()); const rep = genQueue.length ? genQueue.shift() : genReply; if (rep.hang) return; r.fulfill({ status: rep.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(rep.body) }); });
    await p.goto(BASE); await p.waitForTimeout(300);
    await p.fill('.ex[data-i="2"] [data-w]', '60'); await p.fill('.ex[data-i="2"] [data-r]', '13');
    await doAll(p);
    await p.click('#walkToday'); await p.fill('.walk-log [data-walk="km"]', '3'); await p.fill('.walk-log [data-walk="min"]', '36');
    await p.click('#ai > summary');
    ok(await p.isVisible('#aiHow') && !(await p.isVisible('#aiLinks')), 'anahtarsız: yönerge görünüyor');
    await p.click('#aiGo');
    let clip = await p.evaluate(() => navigator.clipboard.readText());
    ok(clip.includes('Hastalık, teşhis') && clip.includes('"donem": "son 7 gün"'), 'haftalık: yönerge ve özet panoda');
    ok(await p.isVisible('#aiLinks'), 'kopyalayınca Gemini/Claude/ChatGPT kısayolları çıktı');
    await p.click('#ai [data-period="30"]'); await p.click('#aiGo');
    clip = await p.evaluate(() => navigator.clipboard.readText());
    const sum = JSON.parse(clip.slice(clip.indexOf('{')));
    eq([sum.donem, sum.antrenman_sayisi, sum.hedef_antrenman_sayisi], ['son 30 gün', 1, 13], 'aylık özet');
    eq(sum.yuruyus, { sayi: 1, toplam_km: 3, toplam_dk: 36, ort_hiz_kmsa: 5 }, 'yürüyüş toplamları');
    eq(sum.hareketler.find(h => h.hareket === 'Leg Press').kayitlar, [{ tarih: '2026-12-21', kg: '60', tekrar: '13' }], 'Leg Press kaydı');
    await p.click('#ai .ai-key > summary');
    // model listesi askıda kalırsa: süre sınırında açık mesaj (ayrı bir sayfada, liste yanıtsız)
    {
      const q = await page(ctx); await q.addInitScript(() => { window.AI_TIMEOUT_MS = 1200; localStorage.setItem('idman:aiKey', JSON.stringify('AIzaASKIDA-uzun-anahtar-00001')); });
      await q.route(G + '/models?*', () => {});
      await q.goto(BASE); await q.click('#ai > summary'); await q.click('#aiGo');
      await q.waitForFunction(() => !document.getElementById('aiGo').disabled, null, { timeout: 10000 });
      ok((await q.textContent('#aiOut')).includes('bağlanılamadı'), 'model listesi askıda kalınca açık mesaj');
      await q.close();
    }
    await p.fill('#aiKey', 'yanlis'); await p.click('#aiSaveKey');
    ok((await p.textContent('#aiOut')).includes('çok kısa'), 'anahtara benzemeyen değer reddedildi');
    await p.fill('#aiKey', 'AQ.Ab8RN6-yeni-bicim-anahtar-01'); await p.click('#aiSaveKey');
    ok(await p.isVisible('#aiForget'), 'AIza ile başlamayan anahtar da kabul edildi');
    await p.click('#aiForget');
    await p.fill('#aiKey', 'AIzaDENEME-uzun-anahtar-0001'); await p.click('#aiSaveKey');
    ok(!(await p.isVisible('#aiKeyRow')) && await p.isVisible('#aiForget') && !(await p.isVisible('#aiHow')), 'anahtar kaydedildi');
    await p.click('#aiGo'); await p.waitForTimeout(500);
    ok(genUrl && genUrl.endsWith('/models/gemini-3-flash:generateContent'), 'en yeni kararlı Flash seçildi (lite/preview/pro değil)');
    eq(genKey, 'AIzaDENEME-uzun-anahtar-0001', 'anahtar başlıkta');
    ok(gen.systemInstruction.parts[0].text.includes('Hastalık, teşhis') && gen.contents[0].parts[0].text.includes('son 30 gün'), 'istek biçimi');
    eq((await p.textContent('#aiOut')).replace(/^.*gemini-3-flash/, ''), 'Bu dönem: 1 antrenman.', 'yorum gösterildi (düşünce kısmı gizli, model adı başlıkta)');
    const BUSY = { status: 503, body: { error: { code: 503, message: 'The model is overloaded. Please try again later.', status: 'UNAVAILABLE' } } };
    genUrls = []; genQueue = [BUSY, BUSY];
    await p.click('#aiGo'); await p.waitForFunction(() => !document.getElementById('aiGo').disabled, null, { timeout: 15000 });
    eq(genUrls, ['gemini-3-flash:generateContent', 'gemini-3-flash:generateContent', 'gemini-2.5-flash:generateContent'], 'yoğunlukta bir kez tekrar, sonra yedek modele geçti');
    ok((await p.textContent('#aiOut')).includes('gemini-2.5-flash'), 'yedek modelin yorumu gösterildi');
    genUrls = []; genQueue = [{ status: 429, body: { error: { code: 429, message: 'quota', status: 'RESOURCE_EXHAUSTED' } } }];
    await p.click('#aiGo'); await p.waitForFunction(() => !document.getElementById('aiGo').disabled, null, { timeout: 15000 });
    eq(genUrls, ['gemini-3-flash:generateContent', 'gemini-2.5-flash:generateContent'], 'kota dolunca tekrar beklemeden sıradaki modele geçti');
    eq(gen.generationConfig, { thinkingConfig: { thinkingLevel: 'LOW' } }, 'düşünme seviyesi düşük gönderiliyor');
    genUrls = []; genQueue = [{ hang: true }];
    const t0 = Date.now();
    await p.click('#aiGo'); await p.waitForFunction(() => !document.getElementById('aiGo').disabled, null, { timeout: 15000 });
    eq(genUrls, ['gemini-3-flash:generateContent', 'gemini-2.5-flash:generateContent'], 'askıda kalan istek süre sınırında kesilip yedek modele geçti');
    ok(Date.now() - t0 < 6000 && (await p.textContent('#aiOut')).includes('Bu dönem'), 'askıda kalmadan yorum geldi');
    genUrls = []; genQueue = [{ status: 400, body: { error: { code: 400, message: 'Thinking level is not supported for this model.', status: 'INVALID_ARGUMENT' } } }];
    await p.click('#aiGo'); await p.waitForFunction(() => !document.getElementById('aiGo').disabled, null, { timeout: 15000 });
    ok(genUrls.length === 2 && genUrls[0] === genUrls[1] && gen.generationConfig === undefined, 'düşünme ayarını desteklemeyen model ayarsız yeniden denendi');
    await p.click('#aiGo'); await p.waitForTimeout(400);
    eq(listCalls, 1, 'model listesi bir kez soruldu (önbellek)');
    await p.reload(); await p.waitForTimeout(300);
    ok((await p.textContent('#aiOut')).includes('Bu dönem: 1 antrenman.'), 'son yorum yenilemede duruyor');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#exportData')]);
    const f = path.join(SHOTS, 'yedek3.json'); await dl.saveAs(f);
    const dd = JSON.parse(fs.readFileSync(f, 'utf8')).data;
    ok(!('idman:aiKey' in dd) && !('idman:aiModel' in dd), 'Gemini anahtarı yedeğe girmiyor');
    await p.click('#ai > summary');
    genReply = { status: 429, body: { error: { code: 429, message: 'quota', status: 'RESOURCE_EXHAUSTED' } } };
    await p.click('#aiGo'); await p.waitForFunction(() => !document.getElementById('aiGo').disabled, null, { timeout: 15000 });
    ok((await p.textContent('#aiOut')).includes('kota') && (await p.textContent('#aiOut')).includes('Google: quota'), 'tüm modellerde kota: mesaj ve Google ayrıntısı');
    eq(await ls(p, 'aiKey'), 'AIzaDENEME-uzun-anahtar-0001', 'kotada anahtar silinmedi');
    genReply = { status: 400, body: { error: { code: 400, message: 'API key not valid', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } } };
    genUrls = [];
    await p.click('#aiGo'); await p.waitForFunction(() => !document.getElementById('aiGo').disabled, null, { timeout: 15000 });
    eq(genUrls.length, 1, 'geçersiz anahtarda diğer modeller denenmedi');
    eq(await p.textContent('#aiOut'), 'Gemini anahtarı geçersiz. Anahtarı kontrol edip yeniden girin.', 'geçersiz anahtar mesajı');
    ok(await p.isVisible('#aiHow'), 'geçersiz anahtarda kopyalama yoluna dönüldü');
    ok(!p.errs.length, 'konsol hatası yok ' + p.errs.join(' | '));
    await ctx.close();
  }
  cur = 'Eski veri taşıma';
  {
    const ctx = await b.newContext({ serviceWorkers: 'block' });
    const p = await page(ctx);
    await p.addInitScript(() => { if (!localStorage.getItem('idman:seeded')) { localStorage.setItem('idman:seeded', '1'); localStorage.setItem('idman:w:fbA:0', '"60"'); localStorage.setItem('idman:r:fbA:0', '"12"'); } });
    await p.goto(BASE); await p.waitForTimeout(300);
    eq(await p.inputValue('.ex[data-i="2"] [data-w]'), '60', 'sürüm 18 öncesi kilo Leg Press\'e taşındı');
    ok(!p.errs.length, 'konsol hatası yok ' + p.errs.join(' | '));
    await ctx.close();
  }
  cur = 'Yükleme penceresi';
  {
    const ctx = await b.newContext({ serviceWorkers: 'block' });
    const p = await page(ctx, { snooze: false });
    await p.goto(BASE); await p.waitForTimeout(200);
    const fire = () => p.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => {}; e.userChoice = Promise.resolve({ outcome: 'dismissed' }); window.dispatchEvent(e); });
    await fire();
    ok(await p.$eval('#installPwaModal', e => e.classList.contains('open')), 'yükleme penceresi açıldı');
    await p.click('#cancelPwaBtn');
    await p.reload(); await fire();
    ok(!(await p.$eval('#installPwaModal', e => e.classList.contains('open'))), '"Daha Sonra" sonrası tekrar açılmıyor');
    await ctx.close();
  }
  cur = 'Dışa / içe aktar';
  {
    const ctx = await b.newContext({ acceptDownloads: true, serviceWorkers: 'block' });
    const p = await page(ctx);
    await p.goto(BASE); await p.fill('.ex[data-i="1"] [data-w]', '30'); await p.click('#beginBtn');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#exportData')]);
    const f = path.join(SHOTS, 'yedek.json'); await dl.saveAs(f);
    const data = JSON.parse(fs.readFileSync(f, 'utf8'));
    ok(!('idman:timer' in data.data) && !('idman:installLater' in data.data), 'geçici kayıtlar dışarıda');
    const q = await page(ctx); await q.goto('http://127.0.0.1:8790/');
    await q.setInputFiles('#importFile', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('bozuk') });
    eq(await q.textContent('#dataMsg'), 'Bu dosya bir İdman yedeği değil.', 'bozuk dosya reddedildi');
    await q.setInputFiles('#importFile', f);
    await Promise.all([q.waitForNavigation(), q.click('#importData')]); await q.waitForTimeout(300);
    eq(await q.inputValue('.ex[data-i="1"] [data-w]'), '30', 'kilo taşındı');
    eq(await q.getAttribute('#beginBtn', 'aria-pressed'), 'true', 'ayar taşındı');
    ok(!p.errs.length && !q.errs.length, 'konsol hatası yok ' + p.errs.concat(q.errs).join(' | '));
    await ctx.close();
  }

  // ---------- 4. Çevrimdışı / service worker ----------
  cur = 'Çevrimdışı';
  {
    await mode('ok');
    const ctx = await b.newContext();
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
    await p.addInitScript(() => localStorage.setItem('idman:installLater', String(Date.now())));
    await p.goto(BASE);
    await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {});
    await p.reload(); await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
    // resimlerin arka planda önbelleğe girmesini bekle
    const cacheCount = () => p.evaluate(async () => { const k = (await caches.keys()).find(k => k.startsWith('idman-app-v')); return k ? (await (await caches.open(k)).keys()).length : 0; });
    const expectN = cached.length + 1; // './' kökü de önbellekte
    for (let t = 0; t < 60 && (await cacheCount()) < expectN; t++) await p.waitForTimeout(500);
    const n = await p.evaluate(async () => { const c = await caches.open((await caches.keys())[0]); return (await c.keys()).length; });
    ok(n >= expectN, `önbellekte ${n} / ${expectN} dosya`);
    await ctx.setOffline(true);
    await p.reload(); await p.waitForTimeout(500);
    ok((await p.textContent('h1')).includes('İdman'), 'internet yokken açılıyor');
    for (const id of ['fbA', 'fbB', 'fbC']) {
      await p.click(`.tab[data-id="${id}"]`);
      await p.$$eval('details.alts', d => d.forEach(x => x.open = true)); await p.$$eval('img', i => i.forEach(x => x.loading = 'eager')); await p.waitForTimeout(600);
      const broken = await p.$$eval('img', imgs => imgs.filter(i => !i.naturalWidth).map(i => i.getAttribute('src')));
      ok(!broken.length, `${id}: çevrimdışı görseller ${broken.join(', ')}`);
    }
    // "Güncellemeyi denetle" internet yokken önbelleği silmemeli
    await p.click('#refreshApp'); await p.waitForTimeout(800);
    ok((await p.textContent('#refreshApp')).includes('Bağlantı yok'), 'denetle: bağlantı yok uyarısı');
    ok((await p.evaluate(() => caches.keys())).length > 0, 'denetle: önbellek korundu');
    await ctx.setOffline(false);
    // operatör engeli gibi bağlantı koparılınca
    await mode('reset'); await p.reload(); await p.waitForTimeout(500);
    ok((await p.textContent('h1')).includes('İdman'), 'bağlantı koparılınca (ERR_CONNECTION_RESET) açılıyor');
    // sunucu hata verince
    await mode('500'); await p.reload(); await p.waitForTimeout(500);
    ok((await p.textContent('h1')).includes('İdman'), 'sunucu 500 verince önbellekteki sürüm açılıyor');
    // yeni sürüm yayınlanınca
    await mode('next');
    const before = await p.textContent('#appVersion');
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await p.waitForFunction(b => !document.getElementById('appVersion').textContent.startsWith(b.slice(0, 9)), before, { timeout: 15000 }).catch(() => {});
    await p.waitForTimeout(1000);
    const after = await p.textContent('#appVersion');
    ok(after !== before && /Sürüm \d+/.test(after), `uygulama öne gelince yeni sürüme geçti: "${before.split(' · ')[0]}" → "${after.split(' · ')[0]}"`);
    ok(!p.errs.length, 'konsol hatası yok ' + p.errs.join(' | '));
    await mode('ok');
    await ctx.close();
  }

  await b.close();
  const fail = results.filter(r => r[0] === 'KALDI');
  let last = '';
  for (const [s, g, m] of results) { if (g !== last) { console.log(`\n## ${g}`); last = g; } console.log(`${s === 'GEÇTİ' ? '✔' : '✘'} ${m}`); }
  console.log(`\nToplam ${results.length} kontrol · ${results.length - fail.length} geçti · ${fail.length} kaldı`);
  console.log(`Ekran görüntüleri: ${SHOTS}`);
  process.exit(fail.length ? 1 : 0);
})().catch(e => { console.error('TEST ÇÖKTÜ:', e); process.exit(2); });
