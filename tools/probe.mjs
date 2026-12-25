// Dev: run a recorded clip through SmartSpectra in real time and print what comes back.
//   node tools/probe.mjs clip.mp4 640x360 60 FACE_LANDMARKS,PULSE_RATE
import { spawn } from 'node:child_process';
import sdkPkg from '@smartspectra/node-sdk';
import msg from '@smartspectra/node-sdk/messages';
process.loadEnvFile('.env');
const { SmartSpectraSDK, PixelFormat, MetricType: MT, ValidationCode, SmartSpectraErrorCode: EC } = sdkPkg;
const [file, size = '640x360', secs = '60', names] = process.argv.slice(2);
const [W, H] = size.split('x').map(Number); const N = W * H * 1.5;
const set = names ? names.split(',').map((n) => MT[n]) : [11, 12, 13, 14, 15, 16, 17, 0, 2, 10];
const name = (o, v) => Object.keys(o).find((k) => o[k] === v);
const sdk = new SmartSpectraSDK({ apiKey: process.env.PRESAGE_API_KEY, requestedMetrics: set, enableTelemetry: false });
const t0 = Date.now(); const at = () => ((Date.now() - t0) / 1000).toFixed(1); const n = {}; const last = {}; const first = {}; let hint = -1;
const note = (k, a, v) => { if (a?.length) { n[k] = (n[k] || 0) + a.length; last[k] = v(a.at(-1)); first[k] ??= at(); } };
sdk.on('metrics', (b) => {
  const m = msg.decodeMetrics(b); const c = (x) => [+(x.value ?? 0).toFixed(3), Math.round(x.confidence ?? -1), !!x.stable];
  note('lm', m.face?.landmarks, (x) => x.value.length + ' ' + JSON.stringify(x.value[1])); note('blink', m.face?.blinking, (x) => !!x.detected); note('talk', m.face?.talking, (x) => !!x.detected);
  note('ex', m.face?.expression, (x) => Object.fromEntries(x.scores.map((s) => [s.type, +s.confidence.toFixed(1)])));
  note('pulse', m.cardio?.pulseRate, c); note('apt', m.cardio?.arterialPressureTrace, c); note('hrv', m.cardio?.hrv, (x) => [x.rmssd, x.sdnn, x.baevsky, x.confidence]);
  note('br', m.breathing?.rate, c); note('chest', m.breathing?.upperTrace, c); note('eda', m.eda?.trace, c);
});
sdk.on('validationStatus', (c, _t, h) => { if (c !== hint) { hint = c; console.log(at(), 'HINT', name(ValidationCode, c), h); } });
sdk.on('error', (c, m) => console.log(at(), 'ERROR', name(EC, c), m));
sdk.useCustomInput(); sdk.start(); console.log(at(), 'started');
const ff = spawn('ffmpeg', ['-v', 'error', '-re', '-t', secs, '-i', file, '-vf', `fps=30,scale=${W}:${H}`, '-f', 'rawvideo', '-pix_fmt', 'nv12', '-']);
let q = Buffer.alloc(0); let i = 0;
ff.stdout.on('data', (d) => { q = Buffer.concat([q, d]); while (q.length >= N) { try { sdk.sendFrame(q.subarray(0, N), W, H, W, PixelFormat.kNV12, Math.round(++i * 33333.3)); } catch (e) { console.log(e.message); } q = q.subarray(N); } });
const iv = setInterval(() => { console.log(at(), 'frames', i, JSON.stringify(n), JSON.stringify(last)); }, 10000);
ff.on('close', async () => { clearInterval(iv); console.log('FIRST', JSON.stringify(first)); await sdk.stopAsync(); await sdk.destroy(); const u = process.cpuUsage(); console.log('cpu s', (u.user + u.system) / 1e6, 'wall', at()); process.exit(0); });
