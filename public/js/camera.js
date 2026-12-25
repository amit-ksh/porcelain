export class Camera {
  constructor() { this.video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, autoplay: true }); this.fps = 0; }
  async open() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 30 }, facingMode: 'user' } });
    const track = this.stream.getVideoTracks()[0]; track.addEventListener('ended', () => this.onlost?.()); this.video.srcObject = this.stream; await this.video.play().catch(() => {});
    this.worker ??= await new Promise((ok) => { const w = new Worker('js/eye-worker.js'); w.onmessage = ({ data }) => { if (data.open) ok(w); if (data.fps != null) { this.fps = data.fps; this.kind = data.kind; this.stats = data.st; } }; w.postMessage({ t: 'open', url: `ws://${location.host}/eye` }); });
    if ('MediaStreamTrackProcessor' in window) { const { readable } = new MediaStreamTrackProcessor({ track, maxBufferSize: 2 }); this.worker.postMessage({ t: 'stream', stream: readable }, [readable]); } else { const go = async () => { if (!this.stream) return; const b = await createImageBitmap(this.video).catch(() => null); if (b) this.worker.postMessage({ t: 'frame', frame: b }, [b]); this.video.requestVideoFrameCallback(go); }; this.video.requestVideoFrameCallback(go); }
    this.worker.postMessage({ t: 'on', v: true });
  }
  close() { this.worker?.postMessage({ t: 'on', v: false }); this.worker?.terminate(); this.worker = null; this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; this.video.srcObject = null; }
}
