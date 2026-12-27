// The webcam. The picture goes to a worker, which passes each frame to the local server.
const NEED = 25; // SmartSpectra stops measuring below 25 frames a second
export class Camera {
  constructor() { this.video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, autoplay: true }); this.fps = 0; this.raw = 0; addEventListener('pagehide', () => this.unlock()); }
  async open() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, facingMode: 'user' } });
    const track = this.track = this.stream.getVideoTracks()[0]; this.held = null; this.dim = 0; this.told = 0; track.addEventListener('ended', () => this.onlost?.()); this.video.srcObject = this.stream; await this.video.play().catch(() => {});
    this.worker ??= await new Promise((ok) => { const w = new Worker('js/eye-worker.js'); w.onmessage = ({ data }) => { if (data.open) ok(w); if (data.fps != null) { this.fps = data.fps; this.kind = data.kind; this.stats = data.st; this.raw = data.st.in; this.pace(); } }; w.postMessage({ t: 'open', url: `ws://${location.host}/eye` }); });
    if ('MediaStreamTrackProcessor' in window) { const { readable } = new MediaStreamTrackProcessor({ track, maxBufferSize: 2 }); this.worker.postMessage({ t: 'stream', stream: readable }, [readable]); } else { const go = async () => { if (!this.stream) return; const b = await createImageBitmap(this.video).catch(() => null); if (b) this.worker.postMessage({ t: 'frame', frame: b }, [b]); this.video.requestVideoFrameCallback(go); }; this.video.requestVideoFrameCallback(go); }
    this.worker.postMessage({ t: 'on', v: true });
  }
  // In dim light a webcam holds each picture open longer and slows down, often to 15 or 20 a
  // second. Once a second: if the camera itself is slow, cap the exposure at 1/32 s. The picture
  // gets a little darker and the pace comes back.
  pace() {
    this.dim = this.raw && this.raw < NEED + 2 ? this.dim + 1 : 0; if (this.dim === 3 && !this.held) this.hold(); else if (this.locked && this.dim === 9) { this.unlock(); this.held = 'tried, no faster'; }
    if (++this.told === 2 || this.told % 10 === 0) this.report();
  }
  async hold() {
    const c = this.track?.getCapabilities?.() || {}; const e = c.exposureTime; this.held = 'not offered by this camera'; if (!c.exposureMode?.includes('manual') || !e) return this.report();
    const time = Math.max(e.min, Math.min(e.max, 312.5)); const was = Math.round(this.track.getSettings().exposureTime || 0);
    try { await this.track.applyConstraints({ advanced: [{ exposureMode: 'manual', exposureTime: time }] }); this.locked = true; this.held = `${was} -> ${Math.round(this.track.getSettings().exposureTime || time)}`; } catch (x) { this.held = `refused: ${x.name}`; } this.report();
  }
  report() { const s = this.track?.getSettings?.() || {}; this.onreport?.({ camera: `${s.width}x${s.height}`, sent: this.kind, gives: this.raw, fed: this.fps, exposure: this.held || 'auto' }); }
  // Webcams remember their settings, so give the exposure back before letting go.
  unlock() { if (!this.locked) return null; this.locked = false; return this.track.applyConstraints({ advanced: [{ exposureMode: 'continuous' }] }).catch(() => {}); }
  close() { this.worker?.postMessage({ t: 'on', v: false }); this.worker?.terminate(); this.worker = null; const s = this.stream; this.stream = null; this.video.srcObject = null; this.raw = 0; const stop = () => s?.getTracks().forEach((t) => t.stop()); const u = this.unlock(); if (u) u.finally(stop); else stop(); }
}
