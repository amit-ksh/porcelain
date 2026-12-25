// Dev: walk the game in real Chrome and save screenshots to captures/.
//   node tools/shots.mjs [WxH] [cam] [hands]     "cam" feeds captures/cam.mjpeg as the webcam through the real SDK
import { quietBrowser } from './quiet.mjs';
const [w, h] = (process.argv[2] || '1440x810').split('x').map(Number); const cam = process.argv[3] === 'cam'; const hands = Number(process.argv[4] || 1); const tag = `${cam ? 'c' : 'n'}${w}`;
const { b, p } = await quietBrowser({ cam, viewport: { width: w, height: h } }); const errs = []; p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(m.text().slice(0, 300)); }); p.on('pageerror', (e) => errs.push(`PAGE ${e.stack.slice(0, 500)}`)); let n = 0;
const shot = (k) => process.env.NOSHOT ? Promise.resolve(console.log('  at', k)) : p.screenshot({ path: `captures/${tag}-${String(++n).padStart(2, '0')}-${k}.png` }).then(() => console.log('shot', k)).catch((e) => console.log('no shot', k, e.message.slice(0, 80)));
await p.goto(`http://localhost:${process.env.PORT || 4646}/`); await p.waitForSelector('[data-go=consent]', { timeout: 30000 }).catch(() => {}); await p.waitForTimeout(3000); await shot('title'); if (errs.length) console.log(errs);
if (cam) { await p.click('[data-go=consent]'); await p.waitForTimeout(400); await shot('consent'); await p.click('[data-go=agree]'); await p.waitForTimeout(16000); await shot('cast'); await p.waitForSelector('[data-go=play]', { timeout: 60000 }).catch(() => {}); await p.waitForTimeout(600); await shot('brief'); await p.click('[data-go=play]'); } else await p.click('[data-go=unseen]');
const seen = new Set(); let done = 0; const t0 = Date.now(); let turns = 0;
while (Date.now() - t0 < 240000 && done < hands) {
  const s = await p.evaluate(() => ({ turn: !!state.turn, stare: stage.him.stare, d: !!state.d, over: document.body.dataset.view === 'end', board: stage.cards.board.length, call: state.turn?.toCall, tells: document.querySelectorAll('#tells li').length }));
  const once = async (k, wait = 0) => { if (seen.has(k)) return; seen.add(k); await p.waitForTimeout(wait); await shot(k); };
  if (s.over) { await once('end', 1000); break; } if (s.stare) await once('stare', 2600); if (s.tells) await once('tell', 200);
  if (s.d) { await once('debrief', 700); if (done + 1 >= hands) break; done++; await p.keyboard.press(' '); await p.waitForTimeout(500); continue; }
  if (s.turn) { await once(`turn${s.board}`, 1500); turns++; if (turns === 2) { await p.keyboard.press('x'); await p.waitForTimeout(300); await shot('xray'); await p.keyboard.press('x'); } await p.keyboard.press(s.board >= 3 && !s.call ? 'r' : 'c'); await p.waitForTimeout(500); }
  await p.waitForTimeout(120);
}
console.log(JSON.stringify(await p.evaluate(() => ({ ms: +(stage.slow * 1000).toFixed(1), q: +stage.quality.toFixed(2), calls: stage.renderer.info.render.calls, live: state.live, metrics: state.metrics, fps: 0 }))), 'errors:', errs.length ? [...new Set(errs)].slice(0, 6) : 'none'); await b.close();
