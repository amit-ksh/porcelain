// Cards, chips and cloth: every texture is drawn here, none are loaded.
import * as THREE from 'three';
export const INK = '#141a2c'; export const COBALT = '#1d3a8f'; export const IRON = '#a5352b'; const PAPER = '#f3f0e9';
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const texture = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

export function suit(c, s, x, y, r) { // s: s h d c. r: half height
  c.save(); c.translate(x, y); c.scale(r, r); c.beginPath();
  if (s === 'h') { c.moveTo(0, 0.95); c.bezierCurveTo(-0.35, 0.5, -1, 0.15, -0.95, -0.42); c.bezierCurveTo(-0.9, -1, -0.15, -1.05, 0, -0.45); c.bezierCurveTo(0.15, -1.05, 0.9, -1, 0.95, -0.42); c.bezierCurveTo(1, 0.15, 0.35, 0.5, 0, 0.95); }
  if (s === 'd') { c.moveTo(0, -1); c.quadraticCurveTo(0.28, -0.38, 0.74, 0); c.quadraticCurveTo(0.28, 0.38, 0, 1); c.quadraticCurveTo(-0.28, 0.38, -0.74, 0); c.quadraticCurveTo(-0.28, -0.38, 0, -1); }
  if (s === 's') { c.moveTo(0, -1); c.bezierCurveTo(0.35, -0.5, 1, -0.2, 0.94, 0.34); c.bezierCurveTo(0.88, 0.8, 0.25, 0.8, 0.09, 0.4); c.quadraticCurveTo(0.1, 0.8, 0.36, 1); c.lineTo(-0.36, 1); c.quadraticCurveTo(-0.1, 0.8, -0.09, 0.4); c.bezierCurveTo(-0.25, 0.8, -0.88, 0.8, -0.94, 0.34); c.bezierCurveTo(-1, -0.2, -0.35, -0.5, 0, -1); }
  if (s === 'c') { c.arc(0, -0.5, 0.45, 0, 7); c.moveTo(-0.05, 0.22); c.arc(-0.5, 0.22, 0.45, 0, 7); c.moveTo(0.95, 0.22); c.arc(0.5, 0.22, 0.45, 0, 7); c.moveTo(0.08, 0); c.quadraticCurveTo(0.08, 0.75, 0.36, 1); c.lineTo(-0.36, 1); c.quadraticCurveTo(-0.08, 0.75, -0.08, 0); }
  c.fill(); c.restore();
}
const rosette = (c, x, y, r, n = 8) => { for (let i = 0; i < n; i++) { const a = (i / n) * 6.283; c.beginPath(); c.ellipse(x + Math.cos(a) * r * 0.58, y + Math.sin(a) * r * 0.58, r * 0.4, r * 0.15, a, 0, 7); c.fill(); } c.beginPath(); c.arc(x, y, r * 0.15, 0, 7); c.fill(); };
const W = 320; const H = 448; const round = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };

export function cardFace(id) {
  const [cv, c] = canvas(W, H); const [r, s] = id; const red = s === 'h' || s === 'd'; const col = red ? IRON : INK; const label = r === 'T' ? '10' : r;
  c.fillStyle = PAPER; round(c, 0, 0, W, H, 26); c.fill(); c.strokeStyle = 'rgba(29,58,143,.22)'; c.lineWidth = 2; round(c, 9, 9, W - 18, H - 18, 19); c.stroke(); c.fillStyle = col;
  const corner = () => { c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.font = `700 ${label === '10' ? 88 : 104}px BodoniT`; c.fillText(label, 64, 104, 96); suit(c, s, 64, 146, 25); };
  corner(); c.save(); c.translate(W, H); c.rotate(Math.PI); corner(); c.restore();
  if ('JQK'.includes(r)) { c.save(); c.strokeStyle = COBALT; c.lineWidth = 2.5; round(c, 112, 62, 138, 324, 60); c.save(); c.clip(); c.fillStyle = 'rgba(29,58,143,.08)'; c.fillRect(0, 0, W, H); c.fillStyle = 'rgba(29,58,143,.55)'; rosette(c, 181, 100, 30); rosette(c, 181, 348, 30); c.restore(); c.stroke(); c.fillStyle = col; c.font = '600 176px BodoniTI'; c.textAlign = 'center'; c.fillText(r, 176, 282); c.restore(); } else if (r === 'A') { c.fillStyle = 'rgba(29,58,143,.13)'; rosette(c, 178, 230, 112, 16); c.fillStyle = col; suit(c, s, 178, 230, 62); } else suit(c, s, 178, 232, 74);
  return texture(cv);
}
export function cardBack() {
  const [cv, c] = canvas(W, H); c.fillStyle = PAPER; round(c, 0, 0, W, H, 26); c.fill(); c.fillStyle = COBALT; round(c, 15, 15, W - 30, H - 30, 16); c.fill(); c.save(); c.clip(); c.fillStyle = 'rgba(243,240,233,.8)';
  for (let y = 0; y < 9; y++) for (let x = 0; x < 7; x++) { rosette(c, 32 + x * 43 + (y % 2) * 21.5, 34 + y * 48, 17, 6); c.beginPath(); c.arc(53 + x * 43 + (y % 2) * 21.5, 34 + y * 48, 2.4, 0, 7); c.fill(); } c.restore();
  c.fillStyle = PAPER; c.beginPath(); c.ellipse(W / 2, H / 2, 58, 74, 0, 0, 7); c.fill(); c.fillStyle = COBALT; for (const d of [-1, 1]) { c.beginPath(); c.ellipse(W / 2 + d * 21, H / 2 - 12, 13, 7, d * 0.16, 0, 7); c.fill(); } c.lineWidth = 3; c.strokeStyle = COBALT; c.beginPath(); c.moveTo(W / 2 - 13, H / 2 + 34); c.quadraticCurveTo(W / 2, H / 2 + 39, W / 2 + 13, H / 2 + 34); c.stroke(); return texture(cv);
}
export function cardGeometry(w, h) { // rounded slab with separate front and back
  const r = w * 0.08; const s = new THREE.Shape(); const [x, y] = [w / 2, h / 2]; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  const g = new THREE.ShapeGeometry(s, 5); const p = g.attributes.position; const uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5); return g;
}

export const DENOMS = [[100, INK, '#c8973f'], [25, COBALT, PAPER], [5, PAPER, COBALT], [1, IRON, PAPER]];
export function chipMaterials([v, body, trim]) {
  const [cv, c] = canvas(256, 256); c.fillStyle = body; c.fillRect(0, 0, 256, 256); c.fillStyle = trim; for (let i = 0; i < 8; i++) { c.save(); c.translate(128, 128); c.rotate((i / 8) * 6.283); c.fillRect(-13, -128, 26, 30); c.restore(); } c.strokeStyle = trim; c.lineWidth = 4; for (const r of [92, 58]) { c.beginPath(); c.arc(128, 128, r, 0, 7); c.stroke(); } for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; c.beginPath(); c.ellipse(128 + Math.cos(a) * 75, 128 + Math.sin(a) * 75, 9, 4, a, 0, 7); c.fill(); } c.font = `700 ${v > 99 ? 50 : 62}px BodoniT`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(v, 128, 134);
  const [ev, e] = canvas(256, 16); e.fillStyle = body; e.fillRect(0, 0, 256, 16); e.fillStyle = trim; for (let i = 0; i < 8; i++) e.fillRect(i * 32 + 10, 0, 12, 16); e.fillStyle = 'rgba(0,0,0,.35)'; e.fillRect(0, 0, 256, 1.5); e.fillRect(0, 14.5, 256, 1.5);
  const top = new THREE.MeshStandardMaterial({ map: texture(cv), roughness: 0.28, envMapIntensity: 0.6 }); return [new THREE.MeshStandardMaterial({ map: texture(ev), roughness: 0.32, envMapIntensity: 0.6 }), top, top];
}
export function feltTexture() { // cobalt velvet with a painted Delft border
  const [cv, c] = canvas(1536, 1024); c.fillStyle = '#16275f'; c.fillRect(0, 0, 1536, 1024); const id = c.getImageData(0, 0, 1536, 1024); const d = id.data; for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 15; d[i] += n * 0.6; d[i + 1] += n * 0.7; d[i + 2] += n; } c.putImageData(id, 0, 0);
  c.strokeStyle = 'rgba(214,222,244,.42)'; c.fillStyle = 'rgba(214,222,244,.36)'; const ring = (k, w) => { c.lineWidth = w; c.beginPath(); c.ellipse(768, 512, 768 * k, 512 * k, 0, 0, 7); c.stroke(); }; ring(0.86, 2.5); ring(0.76, 1.5);
  for (let i = 0; i < 44; i++) { const a = (i / 44) * 6.283; rosette(c, 768 + Math.cos(a) * 768 * 0.81, 512 + Math.sin(a) * 512 * 0.81, i % 2 ? 9 : 17, i % 2 ? 4 : 8); } return texture(cv);
}
export const glowTexture = () => { const [cv, c] = canvas(128, 128); const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,214,150,1)'); g.addColorStop(0.2, 'rgba(255,170,80,.42)'); g.addColorStop(1, 'rgba(255,140,50,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); return texture(cv); };
export function curtainTexture() {
  const [cv, c] = canvas(1536, 512); const id = c.createImageData(1536, 512); const d = id.data; const f = (x) => Math.sin(x * 2.3) * 0.5 + Math.sin(x * 5.1 + 1) * 0.24 + Math.sin(x * 0.7) * 0.35 + Math.sin(x * 11.7 + 2) * 0.07;
  for (let i = 0; i < 1536; i++) { const x = (i / 1536 - 0.5) * 36; const slope = f(x + 0.03) - f(x - 0.03); const lit = Math.max(0, 0.42 - slope * 5.2) * (0.55 + 0.45 * f(x)); const rim = Math.max(0, slope * 5 - 0.18) * 0.5; const wide = Math.exp(-((x / 13) ** 2)); for (let j = 0; j < 512; j++) { const y = j / 512; const fall = (0.25 + 0.75 * Math.exp(-(((y - 0.52) / 0.3) ** 2))) * (0.35 + 0.65 * wide); const n = (Math.random() - 0.5) * 2.2; const k = (j * 1536 + i) * 4; d[k] = 6 + (lit * 40 + rim * 30) * fall + n; d[k + 1] = 8 + (lit * 54 + rim * 44) * fall + n; d[k + 2] = 18 + (lit * 118 + rim * 96) * fall + n; d[k + 3] = 255; } } c.putImageData(id, 0, 0); return texture(cv);
}
