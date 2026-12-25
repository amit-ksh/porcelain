import test from 'node:test';
import assert from 'node:assert/strict';
import { Reader } from '../server/signals.mjs';
// A synthetic sitter: 30 fps face, breathing chest, steady pulse. Overrides bend one thing at a time.
function face(t, o = {}) { const p = Array.from({ length: 478 }, () => [480, 270]); const j = (o.jitter ?? 0.25) * Math.sin(t / 90); const x = 480 + j; const y = 200 + j; p[33] = [x - 45, y]; p[133] = [x - 18, y]; p[362] = [x + 18, y]; p[263] = [x + 45, y]; const g = o.gaze ?? 0.5; p[468] = [x - 45 + 27 * g, y]; p[473] = [x + 18 + 27 * g, y]; p[1] = [x, y + 40]; p[0] = [x, y + 70]; p[17] = [x, y + 70 + (o.lips ?? 26)]; p[61] = [x - 25, y + 82]; p[291] = [x + 25, y + 82]; return p; }
function sit(r, from, sec, o = {}) {
  for (let i = 0; i < sec * 30; i++) { const t = from + i * 33.34; r.landmarks(t, face(t, o)); r.push('chest', t, (o.breath ?? 1) * Math.sin(t / 640)); r.push('eda', t, 0.002 * Math.sin(t / 700) + (o.eda ?? 0)); r.push('talk', t, o.talk ? 1 : 0); r.blink(t, o.blink === false ? false : (t % (o.blinkEvery ?? 4000)) < 120);
    if (i % 2 === 0) r.push('ex', t, { 1: 2, 2: 3, 3: 2, 4: 1, 5: o.happy ?? 3, 6: 85, 7: 2, 8: 2 }); if (i % 30 === 0) r.push('pulse', t, o.hr ?? 70, o.conf ?? 80); if (i % 6 === 0) r.tick(t); } return from + sec * 1000;
}
const seated = () => { const r = new Reader(); r.startCalibration(1e6); let t = sit(r, 1e6, 24); assert.ok(r.calibrationReady()); assert.ok(r.finishCalibration()); t = sit(r, t, 20); return [r, t]; };
const ids = (r) => r.tells.map((x) => x.id);
test('a resting person gives nothing away', () => { const [r] = seated(); assert.deepEqual(ids(r), []); assert.equal(Math.round(r.base.hr), 70); assert.equal(r.report().face, 'at rest'); });
test('a pulse jump is caught, and tied to the moment that caused it', () => { const [r, t] = seated(); r.mark('flop cards: Ah Kd 2c', t); sit(r, t, 6, { hr: 82 }); assert.ok(ids(r).includes('pulse_up')); const x = r.tells.find((k) => k.id === 'pulse_up'); assert.match(x.label, /\+1[12]/); assert.equal(x.after, 'flop cards: Ah Kd 2c'); const m = r.report().moments.at(-1); assert.equal(m.pulse_change, '+12'); });
test('low-confidence pulse is never used', () => { const [r, t] = seated(); sit(r, t, 14, { hr: 120, conf: 20 }); assert.ok(!ids(r).includes('pulse_up')); assert.ok(r.report().no_reading_for.includes('pulse')); });
test('a smile, a held breath, a glance away, pressed lips', () => { for (const [o, id] of [[{ happy: 60 }, 'smile'], [{ breath: 0.05 }, 'breath_hold'], [{ gaze: 0.85 }, 'look_away'], [{ lips: 15 }, 'lip_press'], [{ talk: true }, 'talk']]) { const [r, t] = seated(); let low = 100; r.onTell = () => { low = Math.min(low, r.composure); }; sit(r, t, 7, o); assert.ok(ids(r).includes(id), `${id}: got ${ids(r)}`); assert.ok(low < 100); } });
test('losing the face is not a tell', () => { const [r, t] = seated(); for (let i = 0; i < 60; i++) r.tick(t + 3000 + i * 200); assert.deepEqual(ids(r), []); assert.equal(r.report().visible, false); });
test('heartbeats are found in the pressure wave', () => { const r = new Reader(); let n = 0; r.onBeat = () => n++; for (let i = 0; i < 300; i++) r.push('apt', 1000 + i * 33.34, Math.sin((i * 33.34 * 2 * Math.PI) / 800), 80); assert.ok(n >= 11 && n <= 13, `${n}`); });
test('old samples are forgotten', () => { const [r, t] = seated(); sit(r, t, 130); assert.ok(r.now - r.ch.face[0][0] <= 120500); });
test('breathing is ignored while talking or outside the trusted range', () => { const [r, t] = seated(); r.push('br', t, 14, 90); assert.equal(r.breath(), 14); r.push('br', t + 10, 66, 90); assert.equal(r.breath(), null); r.push('br', t + 20, 15, 90); sit(r, t + 40, 4, { talk: true }); assert.equal(r.breath(), null); });
