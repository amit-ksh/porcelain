// Talks to the voice process. Every request can fail or run late: the page then
// falls back to the browser's own speech engine, and the game never waits long.
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
export const VOICES = ['M1', 'M2', 'M3', 'M4', 'M5'];
const PACE = { rattled: 1.1, irritated: 1.06, amused: 1.0, cold: 0.9, suspicious: 0.95, pleased: 1.0 };
export const voice = {
  state: 'off', progress: 0, pick: VOICES.includes(process.env.AMBROSE_VOICE) ? process.env.AMBROSE_VOICE : 'M5', n: 0, jobs: new Map(), cache: new Map(), onstate: null,
  start() {
    if (process.env.AMBROSE_VOICE === 'browser') return; this.state = 'loading'; const w = this.worker = fork(fileURLToPath(new URL('./voice-worker.mjs', import.meta.url)), { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    w.on('message', (m) => { if (m.progress != null) this.progress = m.progress; else if (m.ready) { this.state = 'ready'; console.log('[voice] Ambrose can speak'); } else if (m.failed) { this.state = 'failed'; console.warn('[voice] using the browser voice instead:', m.failed); } else { if (process.env.PORCELAIN_DEBUG) console.log('[voice]', m.error || `made ${m.sec.toFixed(1)}s in ${m.ms}ms`, this.jobs.has(m.id) ? '' : 'LATE'); const j = this.jobs.get(m.id); this.jobs.delete(m.id); return j?.(m.error ? null : { pcm: m.pcm, rate: m.rate, sec: m.sec }); } this.onstate?.(); });
    w.on('exit', () => { if (this.state !== 'failed') this.state = 'off'; for (const j of this.jobs.values()) j(null); this.jobs.clear(); this.onstate?.(); }); w.on('error', () => {});
  },
  info() { return { state: this.state, progress: this.progress, pick: this.pick }; },
  say(text, mood = 'calm', wait = 3500) {
    if (this.state !== 'ready' || !text || this.pick === 'browser') return Promise.resolve(null); const key = `${this.pick}|${mood}|${text}`; if (this.cache.has(key)) return Promise.resolve(this.cache.get(key)); const id = ++this.n;
    return new Promise((ok) => { const t = setTimeout(() => { this.jobs.delete(id); ok(null); }, wait); this.jobs.set(id, (r) => { clearTimeout(t); if (r) { this.cache.set(key, r); if (this.cache.size > 12) this.cache.delete(this.cache.keys().next().value); } ok(r); }); this.worker.send({ id, text, voice: this.pick, speed: PACE[mood] ?? 0.96 }); });
  },
  stop() { this.worker?.kill(); },
};
