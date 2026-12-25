// Webcam frames -> loopback socket, off the main thread. Each frame is read, sent
// to 127.0.0.1 and dropped. Nothing is recorded.
const W = 960; const H = 540; const HEAD = 20; const NV12 = 4; const RGBA = 2;
let ws; let on = false; let kind = ''; let st = { in: 0, full: 0, fast: 0, ms: 0 }; let last = 0; let count = 0; let planes = new Uint8Array(0); const nv = new Uint8Array(HEAD + W * H * 1.5); let cx; let rgba;
const clock = () => performance.timeOrigin + performance.now();
const send = (buf, t, f) => { kind = f === NV12 ? 'nv12' : 'rgba'; const h = new DataView(buf.buffer); h.setFloat64(0, t, true); h.setUint32(8, W, true); h.setUint32(12, H, true); h.setUint32(16, f, true); ws.send(buf); count++; };
async function push(frame) {
  const t = clock(); st.in++;
  try {
    if (!on || ws?.readyState !== 1) return; if (ws.bufferedAmount > 3e6) { st.full++; return; } if (t - last < 15) { st.fast++; return; } last = t; const [fw, fh] = [frame.displayWidth || frame.width, frame.displayHeight || frame.height];
    if (frame.copyTo && fw === W && fh === H && /^(I420|NV12)$/.test(frame.format || '')) {
      const n = frame.allocationSize(); if (planes.length < n) planes = new Uint8Array(n); const L = await frame.copyTo(planes); const out = nv.subarray(HEAD); for (let y = 0; y < H; y++) out.set(planes.subarray(L[0].offset + y * L[0].stride, L[0].offset + y * L[0].stride + W), y * W); let o = W * H;
      if (frame.format === 'NV12') for (let y = 0; y < H / 2; y++) { const s = L[1].offset + y * L[1].stride; out.set(planes.subarray(s, s + W), o); o += W; } else for (let y = 0; y < H / 2; y++) { let u = L[1].offset + y * L[1].stride; let v = L[2].offset + y * L[2].stride; for (let x = 0; x < W / 2; x++) { out[o++] = planes[u++]; out[o++] = planes[v++]; } } st.ms += clock() - t; return send(nv, t, NV12);
    }
    cx ??= new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true, alpha: false }); rgba ??= new Uint8Array(HEAD + W * H * 4); const s = Math.max(W / fw, H / fh); cx.drawImage(frame, (W - fw * s) / 2, (H - fh * s) / 2, fw * s, fh * s); rgba.set(cx.getImageData(0, 0, W, H).data, HEAD); send(rgba, t, RGBA);
  } finally { frame.close(); }
}
setInterval(() => { if (on) postMessage({ fps: count, kind, st }); count = 0; st = { in: 0, full: 0, fast: 0, ms: 0 }; }, 1000);
onmessage = async ({ data: m }) => {
  if (m.t === 'open') { ws = new WebSocket(m.url); ws.binaryType = 'arraybuffer'; ws.onopen = () => postMessage({ open: true }); }
  if (m.t === 'on') on = m.v; if (m.t === 'frame') push(m.frame).catch(() => {});
  if (m.t === 'stream') { const r = m.stream.getReader(); for (;;) { const { value, done } = await r.read(); if (done) return; await push(value).catch(() => {}); } }
};
