// Test sunucusu: depoyu sunar; /__mode ile davranış değişir.
// ok: normal · 500: sayfa isteklerine 500 · reset: bağlantıyı kopar (operatör engeli gibi) · next: bir sonraki sürümü sun
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = process.argv[2], PORT = +process.argv[3] || 8790;
let mode = 'ok';
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.gif': 'image/gif', '.jpg': 'image/jpeg', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml' };
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/__mode') { mode = u.searchParams.get('m'); res.end(mode); return; }
  if (mode === 'reset') { req.socket.destroy(); return; }
  let p = decodeURIComponent(u.pathname); if (p.endsWith('/')) p += 'index.html';
  const isPage = p.endsWith('.html');
  if (mode === '500' && isPage) { res.writeHead(500, { 'Content-Type': 'text/html' }); res.end('<h1>Sunucu hatası</h1>'); return; }
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('yok'); return; }
  let body = fs.readFileSync(f);
  if (mode === 'next' && (p.endsWith('sw.js') || isPage)) {
    body = body.toString().replace(/idman-app-v(\d+)/, (m, n) => 'idman-app-v' + (+n + 1)).replace(/number: (\d+),/, (m, n) => `number: ${+n + 1},`);
  }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  res.end(body);
}).listen(PORT, () => console.log('hazır', PORT));
