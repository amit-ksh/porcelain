// Webcam frames -> loopback socket, off the main thread. Each frame is read, sent
// to 127.0.0.1 and dropped. Nothing is recorded.
const HEAD = 20; const NV12 = 4; const RGBA = 2; const MAXW = 960;
let ws; let on = false; let kind = ''; let st = { in: 0, full: 0, fast: 0, ms: 0 }; let last = 0; let count = 0; let planes = new Uint8Array(0); let nv = new Uint8Array(0); let cx; let rgba;
const clock = () => performance.timeOrigin + performance.now();
const send = (buf, t, f, w, h) => { kind = `${w}x${h} ${f === NV12 ? 'nv12' : 'rgba'}`; const d = new DataView(buf.buffer); d.setFloat64(0, t, true); d.setUint32(8, w, true); d.setUint32(12, h, true); d.setUint32(16, f, true); ws.send(buf); count++; };
// 960 wide is enough for every signal. 1280x720 held an ordinary laptop to 20 frames a second, and the SDK needs 25.
const fit = (w, h) => { const k = Math.min(1, MAXW / w); return [Math.round(w * k) & ~1, Math.round(h * k) & ~1]; };
// One colour plane of the whole picture, from `planes` into `nv`, smoothed between neighbours.
const maps = new Map(); const steps = (from, to) => { const key = from * 1e5 + to; let m = maps.get(key); if (!m) { const at = new Int32Array(to); const mix = new Int32Array(to); for (let i = 0; i < to; i++) { const p = Math.max(0, Math.min(from - 1, (i + 0.5) * from / to - 0.5)); at[i] = Math.min(from - 2, Math.floor(p)); mix[i] = Math.round((p - at[i]) * 256); } maps.set(key, m = { at, mix }); } return m; };
function shrink(off, stride, step, sw, sh, o, ostep, dw, dh) {
  if (sw === dw && sh === dh && step === 1 && ostep === 1) { for (let y = 0; y < dh; y++) nv.set(planes.subarray(off + y * stride, off + y * stride + dw), o + y * dw); return; }
  const X = steps(sw, dw); const Yy = steps(sh, dh); const src = planes; const dst = nv;
  for (let y = 0; y < dh; y++) { const r = off + Yy.at[y] * stride; const b = Yy.mix[y]; const a = 256 - b; for (let x = 0; x < dw; x++) { const p = r + X.at[x] * step; const q = p + stride; const f = X.mix[x]; const e = 256 - f; dst[o] = ((src[p] * e + src[p + step] * f) * a + (src[q] * e + src[q + step] * f) * b + 32768) >> 16; o += ostep; } }
}
// When the picture was taken, not when this thread got round to it: two frames handled in a
// burst were still 33 ms apart, and the pulse is measured from these times.
let shift = Infinity; const taken = (frame, now) => { if (!frame.timestamp) return now; const ms = frame.timestamp / 1000; shift = Math.min(shift, now - ms); if (now - ms - shift > 400) shift = now - ms; return ms + shift; };
async function push(frame) {
  const t0 = clock(); const t = taken(frame, t0); st.in++;
  try {
    if (!on || ws?.readyState !== 1) return; if (ws.bufferedAmount > 7e6) { st.full++; return; } // about 0.3 s of video
    if (t - last < 12) { st.fast++; return; } last = t;
    // Ask Chrome for 960x540 from a 1280x720 webcam and it only relabels the frame: displayWidth
    // says 960, the pixels are still 1280 wide. visibleRect is what copyTo() really copies.
    const v = frame.visibleRect; const vw = v ? v.width & ~1 : 0; const vh = v ? v.height & ~1 : 0;
    if (frame.copyTo && vw && /^(I420|NV12)$/.test(frame.format || '')) {
      const n = frame.allocationSize(); if (planes.length < n) planes = new Uint8Array(n); const [Y, U, V] = await frame.copyTo(planes); const [w, h] = fit(vw, vh); if (nv.length !== HEAD + w * h * 1.5) nv = new Uint8Array(HEAD + w * h * 1.5);
      const uv = HEAD + w * h; shrink(Y.offset, Y.stride, 1, vw, vh, HEAD, 1, w, h);
      if (V) { shrink(U.offset, U.stride, 1, vw / 2, vh / 2, uv, 2, w / 2, h / 2); shrink(V.offset, V.stride, 1, vw / 2, vh / 2, uv + 1, 2, w / 2, h / 2); } else { shrink(U.offset, U.stride, 2, vw / 2, vh / 2, uv, 2, w / 2, h / 2); shrink(U.offset + 1, U.stride, 2, vw / 2, vh / 2, uv + 1, 2, w / 2, h / 2); }
      st.ms += clock() - t0; return send(nv, t, NV12, w, h);
    }
    const fw = frame.displayWidth || frame.width; const fh = frame.displayHeight || frame.height; const [W, H] = fit(fw, fh);
    if (cx?.canvas.width !== W || cx.canvas.height !== H) { cx = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true, alpha: false }); rgba = new Uint8Array(HEAD + W * H * 4); }
    cx.drawImage(frame, 0, 0, W, H); rgba.set(cx.getImageData(0, 0, W, H).data, HEAD); send(rgba, t, RGBA, W, H);
  } finally { frame.close(); }
}
setInterval(() => { if (on) postMessage({ fps: count, kind, st }); count = 0; st = { in: 0, full: 0, fast: 0, ms: 0 }; }, 1000);
onmessage = async ({ data: m }) => {
  if (m.t === 'open') { ws = new WebSocket(m.url); ws.binaryType = 'arraybuffer'; ws.onopen = () => postMessage({ open: true }); }
  if (m.t === 'on') on = m.v; if (m.t === 'frame') push(m.frame).catch(() => {});
  if (m.t === 'stream') { const r = m.stream.getReader(); for (;;) { const { value, done } = await r.read(); if (done) return; await push(value).catch(() => {}); } }
};
