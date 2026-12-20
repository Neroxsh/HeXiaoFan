// Temporary local development preview. No API, directory listing or access to project files.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const base = path.resolve(__dirname, '..');
const mime = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', png: 'image/png', jpg: 'image/jpeg', mp4: 'video/mp4', gif: 'image/gif' };
const outputs = new Set('try.html app.html index.html campus.png comparison.png market.png tuantuan.png motion.mp4 transition.gif fantuan.gif'.split(' ').map((p) => '/preview/' + p));
let last = Date.now();
const server = http.createServer((req, res) => {
  const name = req.url.split('?')[0];
  const allowed = outputs.has(name) || /^\/preview\/screens\/[\w-]+\.png$/.test(name) ||
    /^\/apps\/miniprogram\/assets\/[\w-]+\.(png|jpg)$/.test(name);
  if (!allowed || !['GET', 'HEAD'].includes(req.method) || req.headers.host !== '127.0.0.1:' + server.address().port) return res.writeHead(404).end();
  const file = path.join(base, name);
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat?.isFile()) return res.writeHead(404).end();
  last = Date.now();
  res.writeHead(200, {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Frame-Options': 'SAMEORIGIN',
    'Content-Type': mime[path.extname(file).slice(1)],
    'Content-Length': stat.size,
  });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
});
server.listen(Number(process.argv[2] || 0), '127.0.0.1', () => {
  console.log('http://127.0.0.1:' + server.address().port + '/preview/index.html');
});
setInterval(() => {
  if (Date.now() - last > 30 * 60 * 1000) server.close();
}, 60000).unref();
