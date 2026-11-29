// Minimal static server for Sabotag. No dependencies.
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = process.env.PORT || 3000;
// Serve ./public (any capitalisation) if it has index.html; otherwise fall back to a root-level index.html (only that one file).
// Find the folder case-insensitively (so "Public" and "public" both work on Linux hosts).
const pubName = (fs.readdirSync(__dirname).find(n => n.toLowerCase() === 'public') || 'public');
const PUB = path.join(__dirname, pubName), HAS_PUB = fs.existsSync(path.join(PUB, 'index.html'));
const DIR = HAS_PUB ? PUB : __dirname;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' };
http.createServer((req, res) => {
  if (req.url === '/health') { res.writeHead(200); return res.end('ok'); }
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  if (!HAS_PUB && p !== '/index.html') { res.writeHead(404); return res.end('Not found'); }
  const file = path.normalize(path.join(DIR, p));
  if (!file.startsWith(DIR)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}).listen(PORT, () => console.log('Sabotag running on port ' + PORT));
