// Sabotag server: static files + a tiny WebSocket relay for multiplayer rooms. No dependencies.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = process.env.PORT || 3000;
// Serve ./public (any capitalisation) if it has index.html; otherwise fall back to a root-level index.html.
const pubName = (fs.readdirSync(__dirname).find(n => n.toLowerCase() === 'public') || 'public');
const PUB = path.join(__dirname, pubName), HAS_PUB = fs.existsSync(path.join(PUB, 'index.html'));
const DIR = HAS_PUB ? PUB : __dirname;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' };

const server = http.createServer((req, res) => {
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
});

// ---------- minimal WebSocket (RFC 6455) ----------
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11', MAX_ROOM = 6;
const rooms = new Map(), clients = new Set();
let nextId = 1;

function frame(buf, opc) {
  const n = buf.length;
  const head = n < 126 ? Buffer.from([0x80 | opc, n])
    : n < 65536 ? Buffer.from([0x80 | opc, 126, n >> 8, n & 255])
    : (() => { const h = Buffer.alloc(10); h[0] = 0x80 | opc; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); return h; })();
  return Buffer.concat([head, buf]);
}
function raw(c, buf, opc) { if (!c.sock.destroyed && c.sock.writable) c.sock.write(frame(buf, opc)); }
function tx(c, obj) { raw(c, Buffer.from(JSON.stringify(obj)), 1); }

function onData(c, d) {
  c.buf = Buffer.concat([c.buf, d]);
  if (c.buf.length > 1e6) return c.sock.destroy();
  for (;;) {
    const b = c.buf;
    if (b.length < 2) return;
    const opc = b[0] & 15, masked = (b[1] & 128) !== 0;
    let len = b[1] & 127, off = 2;
    if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
    if (len > 65536) return c.sock.destroy();
    const mk = off; if (masked) off += 4;
    if (b.length < off + len) return;
    const pay = Buffer.from(b.subarray(off, off + len));
    if (masked) for (let i = 0; i < len; i++) pay[i] ^= b[mk + (i & 3)];
    c.buf = b.subarray(off + len);
    if (opc === 8) { c.sock.end(); return; }
    if (opc === 9) { raw(c, pay, 10); continue; }
    if (opc === 1 || opc === 0) onMsg(c, pay.toString('utf8'));
  }
}

// ---------- rooms ----------
function newCode() {
  let code;
  do { code = Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.random() * 24 | 0]).join(''); } while (rooms.has(code));
  return code;
}
function onMsg(c, txt) {
  let m; try { m = JSON.parse(txt); } catch (_) { return; }
  if (m.t === 'create' && !c.room) {
    const code = newCode(), r = { code, host: c.id, m: new Map([[c.id, c]]), locked: false };
    rooms.set(code, r); c.room = r;
    tx(c, { t: 'room', code, id: c.id, host: true, peers: [] });
  } else if (m.t === 'join' && !c.room) {
    const r = rooms.get(String(m.code || '').toUpperCase());
    if (!r) return tx(c, { t: 'err', m: 'No room with that code.' });
    if (r.locked) return tx(c, { t: 'err', m: 'That game has already started.' });
    if (r.m.size >= MAX_ROOM) return tx(c, { t: 'err', m: 'That room is full.' });
    const peers = [...r.m.keys()];
    r.m.set(c.id, c); c.room = r;
    tx(c, { t: 'room', code: r.code, id: c.id, host: false, peers });
    for (const o of r.m.values()) if (o !== c) tx(o, { t: 'peer', id: c.id });
  } else if (m.t === 'lock' && c.room && c.room.host === c.id) {
    c.room.locked = !!m.v;
  } else if (m.t === 'm' && c.room) {
    const out = { t: 'm', f: c.id, d: m.d };
    for (const o of c.room.m.values()) if (o !== c && (!m.to || o.id === m.to)) tx(o, out);
  }
}
function drop(c) {
  clients.delete(c);
  const r = c.room; if (!r) return;
  c.room = null; r.m.delete(c.id);
  if (r.host === c.id) { for (const o of r.m.values()) { tx(o, { t: 'closed' }); o.room = null; } rooms.delete(r.code); }
  else { for (const o of r.m.values()) tx(o, { t: 'left', id: c.id }); if (!r.m.size) rooms.delete(r.code); }
}

server.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key'];
  if (!key || String(req.headers.upgrade).toLowerCase() !== 'websocket') return sock.destroy();
  const acc = crypto.createHash('sha1').update(key + GUID).digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + acc + '\r\n\r\n');
  sock.setNoDelay(true);
  const c = { sock, id: 'p' + nextId++, room: null, buf: Buffer.alloc(0) };
  clients.add(c);
  sock.on('data', d => onData(c, d));
  sock.on('close', () => drop(c));
  sock.on('error', () => sock.destroy());
});
setInterval(() => { for (const c of clients) raw(c, Buffer.alloc(0), 9); }, 25000); // keep-alive ping

server.listen(PORT, () => console.log('Sabotag running on port ' + PORT));
