// Dev: stream a clip through SmartSpectra and save decoded signals as JSONL (for replaying in tests).
//   node tools/record.mjs clip.mp4 out.jsonl [secs] [startSec]
import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import sdkPkg from '@smartspectra/node-sdk';
import msg from '@smartspectra/node-sdk/messages';
process.loadEnvFile('.env');
const { SmartSpectraSDK, PixelFormat } = sdkPkg;
const [file, outFile, secs = '75', ss = '0'] = process.argv.slice(2); const W = 960; const H = 540; const N = W * H * 1.5;
const out = createWriteStream(outFile); const seen = {};
const sdk = new SmartSpectraSDK({ apiKey: process.env.PRESAGE_API_KEY, requestedMetrics: [11, 12, 13, 14, 15, 16, 17, 0, 2, 10], enableTelemetry: false });
let i = 0; const fresh = (k, a) => (a || []).filter((s) => { const t = Number(s.timestamp); if (t <= (seen[k] || 0)) return false; seen[k] = t; return true; }).map((s) => ({ ...s, timestamp: Number(s.timestamp) / 1000 }));
sdk.on('metrics', (b) => {
  const m = msg.decodeMetrics(b); const o = { at: Math.round(i * 33.333) };
  const put = (k, a, f) => { const r = fresh(k, a).map(f); if (r.length) o[k] = r; }; const v = (s) => [s.timestamp, +(s.value ?? 0).toFixed(4), Math.round(s.confidence ?? 0)];
  put('lm', m.face?.landmarks, (s) => [s.timestamp, s.value.map((p) => [Math.round(p.x), Math.round(p.y)])]); put('blink', m.face?.blinking, (s) => [s.timestamp, +!!s.detected]); put('talk', m.face?.talking, (s) => [s.timestamp, +!!s.detected]);
  put('ex', m.face?.expression, (s) => [s.timestamp, s.scores.map((x) => [x.type, +x.confidence.toFixed(1)])]);
  put('pulse', m.cardio?.pulseRate, v); put('apt', m.cardio?.arterialPressureTrace, v); put('br', m.breathing?.rate, v); put('chest', m.breathing?.upperTrace, v); put('eda', m.eda?.trace, v);
  put('hrv', m.cardio?.hrv, (s) => [s.timestamp, s.rmssd, s.confidence]); out.write(JSON.stringify(o) + '\n');
});
sdk.useCustomInput(); sdk.start();
const ff = spawn('ffmpeg', ['-v', 'error', '-re', '-ss', ss, '-t', secs, '-i', file, '-vf', `fps=30,scale=${W}:${H}`, '-f', 'rawvideo', '-pix_fmt', 'nv12', '-']);
let q = Buffer.alloc(0); ff.stdout.on('data', (d) => { q = Buffer.concat([q, d]); while (q.length >= N) { sdk.sendFrame(q.subarray(0, N), W, H, W, PixelFormat.kNV12, Math.round(++i * 33333.3)); q = q.subarray(N); } });
ff.on('close', async () => { await sdk.stopAsync(); await sdk.destroy(); out.end(() => process.exit(0)); });
