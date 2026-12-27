// Porcelain: local server. Serves the page, measures the player, runs the table.
import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
if (existsSync(path.join(ROOT, '.env'))) process.loadEnvFile(path.join(ROOT, '.env'));
const { Eye, hasKey: presageKey, sdkVersion } = await import('./presage.mjs'); const { Reader } = await import('./signals.mjs'); const { Match } = await import('./match.mjs'); const { hasKey: fireworksKey } = await import('./mind.mjs'); const { voice, VOICES } = await import('./voice.mjs');
const PORT = Number(process.env.PORT || 4646); const HOST = '127.0.0.1'; // loopback only: camera frames never cross the network

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.obj': 'text/plain' };
const MOUNTS = [['/three/', path.join(ROOT, 'node_modules/three')], ['/', path.join(ROOT, 'public')]];
const CSP = "default-src 'self'; script-src 'self' 'sha256-IMPORTMAP'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
const { createHash } = await import('node:crypto'); const inline = existsSync(path.join(ROOT, 'public/index.html')) ? (await readFile(path.join(ROOT, 'public/index.html'), 'utf8')).match(/<script type="importmap">([\s\S]*?)<\/script>/)?.[1] : ''; const csp = CSP.replace('IMPORTMAP', createHash('sha256').update(inline || '').digest('base64'));
const server = http.createServer(async (req, res) => {
  try {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname); const file0 = p === '/' ? '/index.html' : p; const [prefix, dir] = MOUNTS.find(([m]) => file0.startsWith(m)); const file = path.resolve(dir, `.${path.sep}${file0.slice(prefix.length)}`);
    if (!file.startsWith(path.resolve(dir) + path.sep)) { res.writeHead(403); return res.end(); }
    const body = await readFile(file); res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache', 'permissions-policy': 'camera=(self), microphone=()', 'content-security-policy': csp, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' }); res.end(body);
  } catch { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('Not found'); }
});

const local = (o) => { try { return ['localhost', '127.0.0.1'].includes(new URL(o).hostname); } catch { return false; } };
const opts = { noServer: true, maxPayload: 9e6, perMessageDeflate: false }; const table = new WebSocketServer(opts); const eyes = new WebSocketServer(opts);
server.on('upgrade', (req, sock, head) => { const wss = { '/table': table, '/eye': eyes }[req.url]; if (!wss || !local(req.headers.origin)) return sock.destroy(); wss.handleUpgrade(req, sock, head, (ws) => wss.emit('connection', ws)); });

voice.start(); voice.onstate = () => seat?.send({ t: 'voice', ...voice.info() });
let seat = null; // one player at a time: the SDK's native state is process-wide
class Seat {
  constructor(ws) {
    this.ws = ws; this.reader = new Reader(); this.match = null; this.watching = false; const r = this.reader;
    r.onTell = (t) => this.match?.noteTell(t); r.onBeat = (t) => this.send({ t: 'beat', at: t });
    this.eye = new Eye({
      data: (k, t, v, c) => { if (k === 'landmarks') { r.landmarks(t, v); this.points(v); } else if (k === 'blink') r.blink(t, v); else r.push(k, t, v, c); },
      hint: (code, text) => this.send({ t: 'hint', code, text }), started: (metrics) => { this.watching = true; this.send({ t: 'eye', on: true, metrics }); }, error: (kind, message, again) => { if (!again) this.watching = false; this.send({ t: 'eye', on: false, kind, message, again: !!again }); },
    });
    this.iv = setInterval(() => { if (!this.watching) return; r.tick(Date.now()); if (++this.k % 2) this.send({ t: 'live', ...r.live(), ready: !!r.calibrationReady() }); }, 200); this.k = 0;
    this.send({ t: 'hello', presage: presageKey(), fireworks: fireworksKey(), sdk: sdkVersion, voice: voice.info() });
  }
  send(o) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  points(p) { if (this.ws.readyState !== 1 || this.ws.bufferedAmount > 2e5) return; const a = new Float32Array(p.length * 2); p.forEach(([x, y], i) => { a[i * 2] = x; a[i * 2 + 1] = y; }); this.ws.send(a); }
  message(m) {
    if (m.t === 'watch') this.eye.start(m.mode === 'face' ? 'face' : 'full', m.telemetry === true);
    else if (m.t === 'unwatch') { this.watching = false; this.eye.stop(); } else if (m.t === 'calibrate') this.reader.startCalibration(Date.now());
    else if (m.t === 'calibrated') { const ok = !!this.reader.cal && this.reader.finishCalibration(); this.send({ t: 'cast', ok, hr: this.reader.base?.hr ? Math.round(this.reader.base.hr) : null }); }
    else if (m.t === 'camera') console.log('[camera]', JSON.stringify(m).slice(12, 300)); // sizes, pace and exposure only
    else if (m.t === 'voice') { if (VOICES.includes(m.pick) || m.pick === 'browser') voice.pick = m.pick; if (m.test) voice.say('Good evening. Shall we play?').then((clip) => this.send({ t: 'say', line: 'Good evening. Shall we play?', mood: 'calm', gesture: 'nod', clip })); }
    else if (m.t === 'play') { this.match?.close(); this.match = new Match({ voice, send: (o) => this.send(o), reader: this.reader, sees: () => this.watching && !!this.reader.base }); this.match.run(); } else if (m.t === 'leave') { this.match?.close(); this.match = null; } else this.match?.input(m);
  }
  async close() { clearInterval(this.iv); this.match?.close(); this.watching = false; await this.eye.stop(); }
}
table.on('connection', async (ws) => {
  const old = seat; const me = seat = new Seat(ws); if (old) { old.send({ t: 'taken' }); await old.close(); }
  ws.on('message', (d, bin) => { if (bin || seat !== me) return; try { me.message(JSON.parse(d)); } catch (e) { console.warn('[table]', e.message); } }); ws.on('close', () => { me.close(); if (seat === me) seat = null; }); ws.on('error', () => {});
});
eyes.on('connection', (ws) => { ws.on('message', (d, bin) => { if (bin) seat?.eye.frame(d); }); ws.on('error', () => {}); });

server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is busy. Set PORT=4747 in .env, or close the other program.` : e); process.exit(1); });
server.listen(PORT, HOST, () => { console.log(`\n  Porcelain is open at  http://localhost:${PORT}\n`); if (!presageKey()) console.log('  No PRESAGE_API_KEY in .env: Ambrose will play without seeing you.'); if (!fireworksKey()) console.log('  No FIREWORKS_API_KEY in .env: Ambrose will play on simple instinct.'); });
let closing = false; const bye = async () => { if (closing) return; closing = true; voice.stop(); await Promise.race([seat?.close(), new Promise((r) => setTimeout(r, 4000))]); process.exit(0); }; process.on('SIGINT', bye); process.on('SIGTERM', bye);
