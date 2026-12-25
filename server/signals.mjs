// From raw SmartSpectra samples to poker tells.
//
// Everything is judged against YOUR resting baseline, never against an "average
// person". Nothing here is stored: samples older than two minutes are dropped,
// and the whole object goes away with the session.
export const EXPR = { 1: 'anger', 2: 'contempt', 3: 'disgust', 4: 'fear', 5: 'happiness', 6: 'neutral', 7: 'sadness', 8: 'surprise' };

// id -> [what the player sees, how much composure it costs, seconds before it can fire again]
export const TELLS = {
  pulse_up: ['Pulse jumped', 16, 12], breath_hold: ['Held your breath', 12, 12], breath_fast: ['Breathing quickened', 9, 25], skin: ['Skin response rose', 7, 20],
  smile: ['A smile got out', 18, 6], contempt: ['A smirk', 9, 8], disgust: ['A grimace', 11, 8], fear: ['A flash of fear', 14, 8], anger: ['A flash of anger', 9, 10], sadness: ['Your face fell', 10, 10], surprise: ['Eyebrows gave you away', 12, 8],
  blink_burst: ['Rapid blinking', 9, 12], stare: ['Stopped blinking', 7, 20], freeze: ['Froze solid', 8, 20], fidget: ['Shifted in your seat', 7, 10],
  lip_press: ['Pressed your lips', 8, 10], look_away: ['Looked away', 6, 9], talk: ['Spoke', 5, 12],
};
const KEEP_MS = 120000;
const mean = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const std = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
const r1 = (x) => Math.round(x * 10) / 10;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Scale-free shape features from the 478 landmark points ([x, y] pixels).
export function faceShape(p) {
  const w = dist(p[33], p[263]); if (!(w > 8)) return null; // outer eye corners
  const mid = [(p[33][0] + p[263][0]) / 2, (p[33][1] + p[263][1]) / 2];
  const iris = (i, a, b) => (p[i] ? (p[i][0] - p[a][0]) / ((p[b][0] - p[a][0]) || 1) : 0.5);
  return {
    x: mid[0] / w, y: mid[1] / w, w,
    yaw: (p[1][0] - mid[0]) / w, pitch: (p[1][1] - mid[1]) / w,
    lips: dist(p[0], p[17]) / w, mouth: dist(p[61], p[291]) / w,
    gaze: (iris(468, 33, 133) + iris(473, 362, 263)) / 2,
  };
}

export class Reader {
  constructor() {
    this.ch = { pulse: [], apt: [], br: [], chest: [], eda: [], hrv: [], ex: [], blink: [], talk: [], face: [] };
    this.base = null; this.tells = []; this.marks = []; this.cool = {}; this.composure = 100; this.cal = null; this.now = 0; this.blinkOn = false; this.runs = {}; this.beats = []; this.trackedFrom = 0;
  }
  // ---- samples in. t is wall-clock ms, on the same clock as the capture times.
  push(kind, t, v, conf = 100) {
    const a = this.ch[kind]; if (!a || (a.length && t <= a.at(-1)[0])) return; a.push([t, v, conf]); this.now = Math.max(this.now, t);
    while (a.length && a[0][0] < t - KEEP_MS) a.shift();
    if (kind === 'apt') this.beat();
  }
  landmarks(t, points) { const f = faceShape(points); if (f) this.push('face', t, f); return f; }
  blink(t, on) { if (on && !this.blinkOn) this.push('blink', t, 1); this.blinkOn = on; if (!this.trackedFrom) this.trackedFrom = t; this.now = Math.max(this.now, t); }
  // One heartbeat = one crest of the relative pressure waveform.
  beat() {
    const a = this.ch.apt; const n = a.length; if (n < 5) return; const [p2, p1, c, n1] = [a[n - 4][1], a[n - 3][1], a[n - 2][1], a[n - 1][1]]; const t = a[n - 2][0];
    if (c > 0.35 && c >= p1 && p1 >= p2 && c > n1 && a[n - 2][2] >= 30 && t - (this.beats.at(-1) || 0) > 400) { this.beats.push(t); if (this.beats.length > 40) this.beats.shift(); this.onBeat?.(t); }
  }
  recent(kind, ms, until = this.now) { return this.ch[kind].filter((s) => s[0] > until - ms && s[0] <= until); }
  pulse() { const p = this.ch.pulse.at(-1); return p && p[2] >= 40 && this.now - p[0] < 9000 ? { v: p[1], c: p[2] } : null; }
  // Presage trusts 5 to 40 breaths a minute, from someone who is not talking.
  breath() { const b = this.ch.br.at(-1); if (this.recent('talk', 8000).filter((s) => s[1]).length > 45) return null; return b && b[2] >= 45 && b[1] >= 5 && b[1] <= 40 && this.now - b[0] < 20000 ? b[1] : null; }
  seen() { return this.now - (this.ch.face.at(-1)?.[0] ?? 0) < 2500; }
  motion(ms) { const f = this.recent('face', ms); if (f.length < 8) return null; let s = 0; for (let i = 1; i < f.length; i++) s += Math.hypot(f[i][1].x - f[i - 1][1].x, f[i][1].y - f[i - 1][1].y); return (s / (f.at(-1)[0] - f[0][0])) * 1000; }
  chestAmp(ms) { const c = this.recent('chest', ms).map((s) => s[1]); return c.length > ms / 80 ? std(c) : null; }

  // ---- your resting self
  startCalibration(t = this.now) { this.cal = { t }; this.base = null; this.tells = []; this.composure = 100; }
  calibrationReady() { return this.cal && this.recent('face', this.now - this.cal.t).length > 120; }
  finishCalibration() {
    const span = Math.max(1, this.now - this.cal.t); const f = this.recent('face', span).map((s) => s[1]); const ex = this.recent('ex', span).map((s) => s[1]); if (f.length < 20) return false;
    const chan = (k) => { const v = f.map((x) => x[k]); return [median(v), Math.max(0.01, std(v))]; };
    const motions = []; const chest = []; const until = this.now; for (let t = this.cal.t + 3000; t <= until; t += 1000) { this.now = t; const m = this.motion(3000); if (m) motions.push(m); const c = this.chestAmp(3000); if (c) chest.push(c); } this.now = until;
    this.base = {
      hr: null, br: null, hrv: null, ex: Object.fromEntries(Object.keys(EXPR).map((k) => [k, mean(ex.map((e) => e[k] || 0))])),
      blink: Math.max(8, this.recent('blink', span).length / (span / 60000)), motion: Math.max(0.02, median(motions) || 0.05), chest: Math.max(0.05, median(chest) || 0.4),
      eda: null, yaw: chan('yaw'), pitch: chan('pitch'), lips: chan('lips'), gaze: chan('gaze'),
    };
    this.settle(); this.cal = null; return true;
  }
  // Slow vitals may not be ready when the face is, so they settle when they arrive
  // and then drift gently: a person who is simply excited all night has a new normal.
  settle() {
    const b = this.base; if (!b) return; const p = this.recent('pulse', 45000).filter((s) => s[2] >= 40).map((s) => s[1]);
    if (b.hr == null) { if (p.length >= 5) b.hr = median(p); } else if (p.length && this.composure > 70) b.hr += (median(p) - b.hr) * 0.0012;
    if (b.br == null) { const r = this.breath(); if (r) b.br = r; }
    if (b.hrv == null) { const h = this.ch.hrv.at(-1); if (h && h[2] >= 50) b.hrv = h[1]; }
    const e = this.recent('eda', 30000).map((s) => s[1]); if (e.length > 200) { const m = median(e); b.eda = b.eda ? [b.eda[0] + (m - b.eda[0]) * 0.002, b.eda[1]] : [m, Math.max(0.012, std(e))]; }
  }

  // ---- moments: "the flop landed", "you bet". Reactions are measured from these.
  mark(label, t = this.now) { this.marks.push({ label, t, hr: this.pulse()?.v ?? null }); if (this.marks.length > 14) this.marks.shift(); }
  newHand() { this.marks = []; this.tells = []; this.composure = Math.min(100, this.composure + 40); }

  hold(key, on, ms) { if (!on) { this.runs[key] = 0; return false; } this.runs[key] ||= this.now; return this.now - this.runs[key] >= ms; }
  fire(id, strength, detail = '') {
    if (this.now < (this.cool[id] || 0)) return; const [label, cost, rest] = TELLS[id]; this.cool[id] = this.now + rest * 1000; strength = Math.max(0.3, Math.min(1, strength));
    const near = [...this.marks].reverse().find((m) => this.now - m.t < 12000);
    const tell = { id, label: label + (detail ? ` ${detail}` : ''), t: this.now, strength: r1(strength), after: near?.label || null, late: near ? r1((this.now - near.t) / 1000) : null };
    this.tells.push(tell); if (this.tells.length > 60) this.tells.shift(); this.composure = Math.max(0, this.composure - cost * strength); this.onTell?.(tell);
  }
  // Called about five times a second.
  tick(now = this.now) {
    const dt = Math.min(1, (now - (this.last || now)) / 1000); this.last = now; this.now = Math.max(this.now, now); this.composure = Math.min(100, this.composure + dt * 1.6);
    const b = this.base; if (!b || !this.seen()) { this.runs = {}; return; }
    this.settle(); const talking = this.recent('talk', 1200).filter((s) => s[1]).length > 12;
    // heart
    const p = this.pulse(); if (p && b.hr) { const ref = this.recent('pulse', 14000).slice(0, 4).map((s) => s[1]); const rise = p.v - Math.max(b.hr, Math.min(median(ref) ?? p.v, b.hr + 14)); if (this.hold('hr', rise >= 6, 900)) this.fire('pulse_up', rise / 14, `+${Math.round(p.v - b.hr)}`); }
    // breath and skin
    const c = this.chestAmp(4500); if (c != null && !talking && this.hold('breath', c < b.chest * 0.22, 1200)) this.fire('breath_hold', 0.8);
    const br = this.breath(); if (br && b.br && this.hold('br', br > b.br * 1.35 + 1.5, 1500)) this.fire('breath_fast', (br / b.br - 1), `${Math.round(br)}/min`);
    if (b.eda) { const e = mean(this.recent('eda', 1500).map((s) => s[1])); if (this.hold('eda', e > b.eda[0] + 4 * b.eda[1], 1500)) this.fire('skin', (e - b.eda[0]) / (9 * b.eda[1])); }
    // expression: only what rises above your resting face counts. Speech bends the mouth, so be strict while talking.
    const ex = this.recent('ex', 450).map((s) => s[1]);
    if (ex.length >= 3) for (const [k, id, need] of [[5, 'smile', 28], [2, 'contempt', 40], [3, 'disgust', 38], [4, 'fear', 28], [1, 'anger', 38], [7, 'sadness', 38], [8, 'surprise', 38]]) {
      const up = Math.min(...ex.map((e) => e[k] || 0)) - b.ex[k]; if (this.hold(id, up > need + (talking && k !== 5 ? 25 : 0), 250)) this.fire(id, up / 80);
    }
    // eyes
    const bl = this.recent('blink', 5000).length; if (bl >= 4 && bl * 12 > b.blink * 2.2) this.fire('blink_burst', bl / 8);
    const lastBlink = this.ch.blink.at(-1)?.[0] ?? this.trackedFrom; if (now - lastBlink > Math.max(11000, (60000 / b.blink) * 3)) this.fire('stare', 0.6);
    const f = this.recent('face', 500).map((s) => s[1]); if (f.length < 4) return; const avg = (k) => mean(f.map((x) => x[k]));
    const away = Math.abs(avg('gaze') - b.gaze[0]) > 0.13 || Math.abs(avg('yaw') - b.yaw[0]) > 0.17; if (this.hold('away', away, 700)) this.fire('look_away', 0.7);
    // body and mouth
    const m = this.motion(2500); if (m != null) { if (this.hold('freeze', m < b.motion * 0.34, 3500)) this.fire('freeze', 0.6); if (this.hold('fidget', m > b.motion * 4 + 0.1, 500)) this.fire('fidget', m / (b.motion * 10)); }
    if (this.hold('lips', !talking && avg('lips') < b.lips[0] * 0.76, 600)) this.fire('lip_press', 0.7);
    if (this.hold('talk', talking, 700)) this.fire('talk', 0.5);
  }

  // ---- how one moment landed: change in pulse, and what leaked within ten seconds
  reaction(mark) {
    const after = this.ch.pulse.filter((s) => s[0] > mark.t + 1500 && s[0] < mark.t + 12000 && s[2] >= 40).map((s) => s[1]);
    const from = mark.hr ?? this.base?.hr; const d = after.length && from ? Math.max(...after) - from : null;
    return { moment: mark.label, pulse_change: d == null ? 'unknown' : (d > 0 ? '+' : '') + Math.round(d), tells: this.tells.filter((x) => x.t >= mark.t && x.t < mark.t + 10000).map((x) => x.label) };
  }
  // Exactly what the opponent gets to see. Plain numbers with the player's own normal beside them.
  report() {
    const b = this.base; if (!b) return null; if (!this.seen()) return { visible: false, note: 'Their face is out of view.' };
    const p = this.pulse(); const ex = this.recent('ex', 6000).map((s) => s[1]); const m = this.motion(5000); const f = this.recent('face', 3000).map((s) => s[1]); const br = this.breath(); const hrv = this.ch.hrv.at(-1); const eda = this.recent('eda', 3000).map((s) => s[1]); const missing = [];
    const face = Object.entries(EXPR).filter(([k]) => k !== '6').map(([k, n]) => [n, Math.round(mean(ex.map((e) => e[k] || 0)) - b.ex[k]), Math.round(Math.max(0, ...ex.map((e) => e[k] || 0)) - b.ex[k])]).filter(([, avg, peak]) => avg > 8 || peak > 25).sort((x, y) => y[2] - x[2]).slice(0, 3).map(([n, avg, peak]) => `${n} +${Math.max(0, avg)} avg, +${peak} peak`);
    const o = { visible: true, composure: Math.round(this.composure) };
    if (p) o.pulse = { bpm: Math.round(p.v), resting: b.hr ? Math.round(b.hr) : 'still learning', change: b.hr ? Math.round(p.v - b.hr) : 'unknown', confidence: Math.round(p.c) }; else missing.push('pulse');
    if (hrv && hrv[2] >= 50 && b.hrv) o.heart_variability_ms = { now: Math.round(hrv[1]), resting: Math.round(b.hrv) };
    if (br) o.breathing = { per_min: Math.round(br), resting: b.br ? Math.round(b.br) : 'still learning' }; else missing.push('breathing rate');
    const ca = this.chestAmp(5000); if (ca != null) o.breath_depth_vs_rest = r1(ca / b.chest);
    if (b.eda && eda.length) o.skin_response_sigma = r1((mean(eda) - b.eda[0]) / b.eda[1]);
    o.face = face.length ? face : 'at rest'; o.blinks_per_min = { now: this.recent('blink', 20000).length * 3, resting: Math.round(b.blink) };
    if (m != null) o.head_movement_vs_rest = r1(m / b.motion); if (f.length) o.eyes = Math.abs(mean(f.map((x) => x.gaze)) - b.gaze[0]) > 0.1 ? 'looking off to the side' : 'steady ahead';
    o.speaking = this.recent('talk', 3000).filter((s) => s[1]).length > 20; o.moments = this.marks.slice(-6).map((k) => this.reaction(k)); if (missing.length) o.no_reading_for = missing; return o;
  }
  live() { const p = this.pulse(); return { hr: p ? Math.round(p.v) : null, hc: p ? Math.round(p.c) : 0, hb: this.base?.hr ? Math.round(this.base.hr) : null, br: this.breath() ? Math.round(this.breath()) : null, chest: r1(this.ch.chest.at(-1)?.[1] ?? 0), c: Math.round(this.composure), seen: this.seen() }; }
}
