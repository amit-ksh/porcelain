// The SmartSpectra session. There is no plain-browser SDK, so the page streams raw
// webcam frames over a loopback socket and this process measures them ON THIS
// COMPUTER. A frame lives in memory for one sendFrame() call and is never saved.
import sdkPkg from '@smartspectra/node-sdk';
import messages from '@smartspectra/node-sdk/messages';

const { SmartSpectraSDK, PixelFormat, MetricType: M, ValidationCode, SmartSpectraErrorCode: E } = sdkPkg;
export const sdkVersion = SmartSpectraSDK.version;
export const hasKey = () => !!(process.env.PRESAGE_API_KEY || '').trim();

const FACE = [M.FACE_LANDMARKS, M.BLINKING, M.TALKING, M.EXPRESSIONS];
// Everything runs in one session, at 960x540 or more: at 640x360 the SDK could not
// confirm the chest and held back every vital. If a key lacks a metric, step down.
const SETS = {
  full: [
    [...FACE, M.PULSE_RATE, M.ARTERIAL_PRESSURE_TRACE, M.HRV, M.CHEST_BREATHING, M.BREATHING_RATE, M.EDA_TRACE],
    [...FACE, M.PULSE_RATE, M.ARTERIAL_PRESSURE_TRACE, M.CHEST_BREATHING, M.BREATHING_RATE], [...FACE, M.PULSE_RATE], FACE],
  face: [FACE], // for players whose camera cannot see their chest
};
const nameOf = (o, v) => Object.keys(o).find((k) => o[k] === v) || String(v);
const RETRY = new Set([E.kSustainedLowFrameRate, E.kTimestampGap, E.kNonMonotonicTimestamp, E.kProcessingFailed, E.kNetworkError]);

export class Eye {
  constructor(on) { this.on = on; this.sdk = null; this.mode = 'full'; this.queue = Promise.resolve(); this.want = false; this.seen = {}; this.lastTs = 0; this.frames = 0; this.k = 1; } // k: face points are passed on as if every picture were 960 wide
  // Native SDK state is process-global, so starts and stops run strictly in turn.
  start(mode = 'full', telemetry = false) { this.mode = mode; this.telemetry = telemetry; this.want = true; return (this.queue = this.queue.then(() => this.#start()).catch((e) => this.on.error?.('kServer', e.message))); }
  stop() { this.want = false; return (this.queue = this.queue.then(() => this.#stop())); }
  async #stop() { const s = this.sdk; this.sdk = null; if (s) { await s.stopAsync().catch(() => {}); await s.destroy().catch(() => {}); } }
  async #start() {
    await this.#stop(); if (!this.want) return; if (!hasKey()) return this.on.error?.('nokey', 'No PRESAGE_API_KEY in .env');
    for (const set of SETS[this.mode] || SETS.full) {
      const sdk = new SmartSpectraSDK({ apiKey: process.env.PRESAGE_API_KEY.trim(), requestedMetrics: set, enableTelemetry: this.telemetry === true }); this.seen = {}; this.lastTs = 0; this.hint = -1;
      sdk.on('metrics', (b) => { if (this.sdk === sdk) this.#metrics(b); });
      sdk.on('validationStatus', (code, _t, text) => { if (this.sdk === sdk && code !== this.hint) { this.hint = code; this.on.hint?.(nameOf(ValidationCode, code), text); } });
      sdk.on('error', (code, message) => {
        if (this.sdk !== sdk) return; const name = nameOf(E, code); console.warn('[presage]', name, message); const again = RETRY.has(code) && this.want; this.on.error?.(name, message, again);
        if (again) setTimeout(() => { if (this.sdk === sdk && this.want) this.start(this.mode, this.telemetry); }, 1200);
      });
      sdk.useCustomInput();
      try { sdk.start(); this.sdk = sdk; const metrics = set.map((v) => nameOf(M, v)); console.log('[presage] measuring', metrics.join(', ')); return this.on.started?.(metrics); } catch (e) {
        await sdk.destroy().catch(() => {}); if (e.code !== E.kMetricNotAuthorized && e.code !== E.kConfigurationFailed) return this.on.error?.(nameOf(E, e.code), e.message);
      }
    }
    this.on.error?.('kMetricNotAuthorized', 'This API key cannot read the signals the game needs.');
  }
  // Packet: f64 capture time (epoch ms) | u32 width | u32 height | u32 pixel format | pixels
  frame(buf) {
    if (!this.sdk || buf.length < 20) return; const ts = Math.round(buf.readDoubleLE(0) * 1000); const w = buf.readUInt32LE(8); const h = buf.readUInt32LE(12); const f = buf.readUInt32LE(16);
    const size = { [PixelFormat.kNV12]: w * h * 1.5, [PixelFormat.kRGBA]: w * h * 4 }[f]; if (ts <= this.lastTs || w > 1920 || h > 1080 || !size || buf.length !== 20 + size) return;
    // start() blocks for a couple of seconds, so old frames pile up behind it. The SDK
    // refuses everything after a 2 s jump, so skip stale frames and restart after a real gap
    // (a hidden tab, a sleeping laptop).
    if (Date.now() * 1000 - ts > 500000) return; if (this.lastTs && ts - this.lastTs > 1800000) { this.lastTs = ts; if (!this.restarting) { this.restarting = true; this.on.error?.('gap', 'Lost sight of you for a moment.', true); this.start(this.mode, this.telemetry).finally(() => { this.restarting = false; }); } return; }
    this.lastTs = ts; this.k = 960 / w; try { this.sdk.sendFrame(buf.subarray(20), w, h, f === PixelFormat.kNV12 ? w : w * 4, f, ts); this.frames++; const s = Math.floor(ts / 1e6); if (s !== this.second) { this.fps = this.inSecond; this.second = s; this.inSecond = 0; if (process.env.PORCELAIN_DEBUG) console.log('[eye] fps', this.fps, nameOf(PixelFormat, f)); } this.inSecond++; } catch { /* stopping, or a dropped frame */ }
  }
  #fresh(key, arr, f) { for (const s of arr || []) { const t = Number(s.timestamp || 0); if (t > (this.seen[key] || 0)) { this.seen[key] = t; f(t / 1000, s); } } }
  #metrics(buf) {
    let m; try { m = messages.decodeMetrics(buf); } catch { return; } const d = this.on.data; const v = (k) => (t, s) => d(k, t, s.value ?? 0, s.confidence ?? 100);
    this.#fresh('lm', m.face?.landmarks, (t, s) => d('landmarks', t, (s.value || []).map((p) => [(p.x ?? 0) * this.k, (p.y ?? 0) * this.k])));
    this.#fresh('blink', m.face?.blinking, (t, s) => d('blink', t, !!s.detected)); this.#fresh('talk', m.face?.talking, (t, s) => d('talk', t, s.detected ? 1 : 0));
    this.#fresh('ex', m.face?.expression, (t, s) => d('ex', t, Object.fromEntries((s.scores || []).map((x) => [x.type ?? 0, x.confidence ?? 0]))));
    this.#fresh('pulse', m.cardio?.pulseRate, v('pulse')); this.#fresh('apt', m.cardio?.arterialPressureTrace, v('apt')); this.#fresh('hrv', m.cardio?.hrv, (t, s) => d('hrv', t, s.rmssd ?? 0, s.confidence ?? 0));
    this.#fresh('br', m.breathing?.rate, v('br')); this.#fresh('chest', m.breathing?.upperTrace, v('chest')); this.#fresh('eda', m.eda?.trace, v('eda'));
  }
}
