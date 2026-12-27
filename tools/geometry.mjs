// Dev: does SmartSpectra get the same picture the player sees? Real webcams rarely offer
// 960x540, so run it with a clip of another size: node tools/geometry.mjs cam720.mjpeg
import { quietBrowser } from './quiet.mjs';
const { b, p } = await quietBrowser({ cam: process.argv[2] || 'cam720.mjpeg', viewport: { width: 1280, height: 720 } });
await p.goto(`http://localhost:${process.env.PORT || 4646}/`); await p.waitForSelector('[data-go=consent]'); await p.click('[data-go=consent]'); await p.click('[data-go=agree]'); await p.waitForFunction(() => cam.stream);
console.log('frame', JSON.stringify(await p.evaluate(async () => {
  const r = new MediaStreamTrackProcessor({ track: cam.stream.getVideoTracks()[0].clone() }).readable.getReader(); const { value: f } = await r.read(); const v = f.visibleRect;
  const o = { format: f.format, shown: [f.displayWidth, f.displayHeight], pixels: [v.width, v.height] }; f.close(); r.cancel(); return o;
})));
await p.evaluate(() => { window.now = {}; for (const [t, k] of [['hint', 'code'], ['live', 'hr']]) { const was = dbgOn[t]; dbgOn[t] = (m) => { if (m[k]) now[k] = m[k]; was?.(m); }; } });
const secs = {}; const fps = []; let pulse = 'none'; const t0 = Date.now(); const run = Number(process.argv[3] || 34);
while (Date.now() - t0 < run * 1000) { await p.waitForTimeout(500); const s = await p.evaluate(() => ({ ...now, fps: cam.fps, kind: cam.kind, st: cam.stats })); secs[s.code] = (secs[s.code] || 0) + 0.5; fps.push(s.fps); if (s.hr && pulse === 'none') pulse = `${s.hr} after ${((Date.now() - t0) / 1000) | 0}s`; secs.sent = s.kind; if (s.st && (Date.now() - t0) % 4000 < 500) console.log(`  ${((Date.now() - t0) / 1000) | 0}s camera ${s.st.in}, sent ${s.fps}, dropped: busy ${s.st.full}, too close ${s.st.fast}; ${(s.st.ms / Math.max(1, s.fps)).toFixed(1)} ms each`); }
console.log('seconds per hint', JSON.stringify(secs), '| fps', Math.min(...fps.slice(6)), 'to', Math.max(...fps), '| pulse', pulse); await b.close();
