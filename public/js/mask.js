// Two porcelain masks from one face: Ambrose's, and yours. Both use the 468-point
// face topology that SmartSpectra reports, so your mask can move with your face.
import * as THREE from 'three';

const EYES = [[33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7], [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249]];
const LIP_TOP = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291]; const LIP_LOW = [291, 375, 321, 405, 314, 17, 84, 181, 91, 146, 61]; const LIP_IN = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308]; const LIP_IN_LOW = [308, 324, 318, 402, 317, 14, 87, 178, 88, 95, 78];
const BROWS = [[70, 63, 105, 66, 107], [300, 293, 334, 296, 336]];
let raw = null;
export async function loadFace() { raw ??= await (await fetch('assets/face.json')).json(); return raw; }

// Loop subdivision, kept as weights over the original points so a moving face can use it every frame.
function subdivide(tris, W) {
  const E = new Map(); const key = (a, b) => (a < b ? a * 1e5 + b : b * 1e5 + a); const nb = W.map(() => new Set());
  for (const [a, b, c] of tris) for (const [p, q, o] of [[a, b, c], [b, c, a], [c, a, b]]) { const k = key(p, q); if (!E.has(k)) E.set(k, { p, q, o: [] }); E.get(k).o.push(o); nb[p].add(q); nb[q].add(p); }
  const add = (m, src, w) => { for (const [i, x] of src) m.set(i, (m.get(i) || 0) + x * w); }; const rim = W.map(() => []); for (const e of E.values()) if (e.o.length === 1) { rim[e.p].push(e.q); rim[e.q].push(e.p); }
  const out = W.map((w, v) => { const m = new Map(); if (rim[v].length) { add(m, w, 0.75); for (const r of rim[v].slice(0, 2)) add(m, W[r], 0.125); return m; } const n = nb[v].size; const b = n === 3 ? 3 / 16 : 3 / (8 * n); add(m, w, 1 - n * b); for (const r of nb[v]) add(m, W[r], b); return m; });
  for (const e of E.values()) { e.i = out.length; const m = new Map(); if (e.o.length === 1) { add(m, W[e.p], 0.5); add(m, W[e.q], 0.5); } else { add(m, W[e.p], 0.375); add(m, W[e.q], 0.375); add(m, W[e.o[0]], 0.125); add(m, W[e.o[1]], 0.125); } out.push(m); }
  const t2 = []; for (const [a, b, c] of tris) { const x = E.get(key(a, b)).i; const y = E.get(key(b, c)).i; const z = E.get(key(c, a)).i; t2.push([a, x, z], [b, y, x], [c, z, y], [x, y, z]); } return [t2, out];
}
export function buildTopology(levels) {
  const holes = EYES.map((e) => new Set(e)); let tris = []; for (let i = 0; i < raw.f.length; i += 3) { const t = raw.f.slice(i, i + 3); if (!holes.some((h) => t.every((v) => h.has(v)))) tris.push(t); }
  let W = Array.from({ length: 468 }, (_, i) => new Map([[i, 1]])); for (let l = 0; l < levels; l++) [tris, W] = subdivide(tris, W);
  // Loose rim edges get a turned-back lip, so the shell looks thick.
  const count = new Map(); for (const [a, b, c] of tris) for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = p < q ? `${p},${q}` : `${q},${p}`; count.set(k, count.has(k) ? null : [p, q]); }
  const flat = W.map((m) => ({ i: Uint16Array.from(m.keys()), w: Float32Array.from(m.values()) }));
  return { tris, flat, rim: [...count.values()].filter(Boolean) };
}
export class Shell {
  constructor(levels, material, thick = 0.55) {
    this.t = buildTopology(levels); const n = this.t.flat.length; const rimV = [...new Set(this.t.rim.flat())]; this.rimV = rimV; const back = new Map(rimV.map((v, i) => [v, n + rimV.length + i])); const front = new Map(rimV.map((v, i) => [v, n + i])); this.n = n; this.thick = thick;
    this.pos = new Float32Array((n + rimV.length * 2) * 3); const uv = new Float32Array((n + rimV.length * 2) * 2);
    const put = (arr, size, src) => { for (let i = 0; i < n; i++) { const { i: ix, w } = this.t.flat[i]; for (let k = 0; k < size; k++) { let s = 0; for (let j = 0; j < ix.length; j++) s += src[ix[j] * size + k] * w[j]; arr[i * size + k] = s; } } }; this.put = put;
    put(uv, 2, raw.uv); rimV.forEach((v, i) => { for (const o of [n + i, n + rimV.length + i]) { uv[o * 2] = uv[v * 2]; uv[o * 2 + 1] = uv[v * 2 + 1]; } });
    const idx = this.t.tris.flat(); for (const [a, b] of this.t.rim) idx.push(front.get(b), front.get(a), back.get(a), front.get(b), back.get(a), back.get(b));
    const g = this.geometry = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); this.shape(raw.v); this.mesh = new THREE.Mesh(g, material);
  }
  shape(v) {
    this.put(this.pos, 3, v); const m = this.rimV.length; this.rimV.forEach((r, i) => { const [x, y, z] = [this.pos[r * 3], this.pos[r * 3 + 1], this.pos[r * 3 + 2]]; const a = (this.n + i) * 3; const b = (this.n + m + i) * 3; this.pos[a] = x; this.pos[a + 1] = y; this.pos[a + 2] = z; this.pos[b] = x * 0.985; this.pos[b + 1] = y * 0.985; this.pos[b + 2] = z - this.thick; });
    this.geometry.attributes.position.needsUpdate = true; this.geometry.computeVertexNormals(); this.geometry.computeBoundingSphere();
  }
}
export const canonical = () => raw.v;
// How far each point drops when he opens his mouth: lower lip and chin most, cheeks barely.
let jaw = null;
export function JAW() {
  if (jaw) return jaw; jaw = []; const v = raw.v; const line = v[13 * 3 + 1] - 0.12; const low = new Set([...LIP_LOW, ...LIP_IN_LOW]); const top = new Set([...LIP_TOP, ...LIP_IN]); const S = (x) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
  for (let i = 0; i < 468; i++) { const [x, y] = [v[i * 3], v[i * 3 + 1]]; if (top.has(i) && !low.has(i)) continue; const side = S(1.25 - Math.abs(x) / (low.has(i) ? 2.6 : 5.2)); const w = low.has(i) ? side : y < line - 0.15 ? side * S((line - y) / 1.1) : 0; if (w > 0.02) jaw.push([i, w]); } return jaw;
}

// ------------------------------------------------------------------- the glaze
const SIZE = 1024; const at = (i) => [raw.uv[i * 2] * SIZE, (1 - raw.uv[i * 2 + 1]) * SIZE];
const curve = (c, pts) => { c.beginPath(); c.moveTo(...pts[0]); for (let i = 1; i < pts.length - 1; i++) { const m = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2]; c.quadraticCurveTo(...pts[i], ...m); } c.lineTo(...pts.at(-1)); };
const rng = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const COBALT = '#1d3a8f';

export class Glaze {
  constructor({ who, seed = 7, base = '#efece5' }) {
    this.who = who; this.seed = seed; this.base = base; this.make = () => { const c = document.createElement('canvas'); c.width = c.height = SIZE; return c; }; this.paintCanvas = this.make(); this.mapCanvas = this.make(); this.goldCanvas = this.make();
    this.map = new THREE.CanvasTexture(this.mapCanvas); this.map.colorSpace = THREE.SRGBColorSpace; this.map.anisotropy = 4; this.gold = new THREE.CanvasTexture(this.goldCanvas); this.gold.colorSpace = THREE.SRGBColorSpace; this.gold.generateMipmaps = false; this.gold.minFilter = THREE.LinearFilter;
    this.material = new THREE.MeshPhysicalMaterial({ map: this.map, roughness: 0.3, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12, emissive: 0xffffff, emissiveMap: this.gold, emissiveIntensity: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.7 });
    this.paint(); this.grow(); this.show(0);
  }
  paint() {
    const c = this.paintCanvas.getContext('2d'); const r = rng(this.seed); c.fillStyle = this.base; c.fillRect(0, 0, SIZE, SIZE);
    for (const [i, rad, col] of [[50, 120, 'rgba(196,120,100,.16)'], [280, 120, 'rgba(196,120,100,.16)'], [1, 70, 'rgba(196,130,105,.08)'], [152, 130, 'rgba(120,130,160,.12)'], [10, 150, 'rgba(120,130,160,.10)']]) { const [x, y] = at(i); const g = c.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, SIZE, SIZE); }
    // fine crazing in the glaze
    c.lineWidth = 0.7; c.strokeStyle = 'rgba(70,80,110,.13)'; for (let i = 0; i < 260; i++) { let x = r() * SIZE; let y = r() * SIZE; let a = r() * 6.28; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 5; k++) { a += (r() - 0.5) * 1.6; x += Math.cos(a) * 14; y += Math.sin(a) * 14; c.lineTo(x, y); } c.stroke(); }
    c.lineCap = 'round'; c.lineJoin = 'round'; const him = this.who === 'ambrose';
    // cobalt shadow round the eyes, thin painted brows, small painted mouth
    for (const e of EYES) { c.strokeStyle = him ? 'rgba(20,36,96,.92)' : 'rgba(29,58,143,.55)'; c.lineWidth = him ? 11 : 6; curve(c, [...e, e[0]].map(at)); c.stroke(); }
    BROWS.forEach((b, s) => { const p = b.map(at); const lift = him ? (s ? -52 : -34) : -14; const q = p.map(([x, y], i) => [x, y + lift - Math.sin((i / 4) * Math.PI) * (him ? 26 : 6)]); c.strokeStyle = COBALT; c.lineWidth = him ? 9 : 5; curve(c, q); c.stroke(); });
    const lips = him ? '#8e2f2a' : 'rgba(150,62,52,.75)'; c.fillStyle = lips; const k = him ? 0.74 : 0.96; const [mx, my] = [(at(13)[0] + at(14)[0]) / 2, (at(13)[1] + at(14)[1]) / 2]; const s = (i) => { const [x, y] = at(i); return [mx + (x - mx) * k, my + (y - my) * (him ? 0.9 : 1)]; };
    c.beginPath(); [...LIP_TOP, ...LIP_LOW].forEach((i, n) => c[n ? 'lineTo' : 'moveTo'](...s(i))); c.closePath(); c.fill(); c.strokeStyle = 'rgba(40,10,12,.85)'; c.lineWidth = him ? 4 : 3; if (him) { c.fillStyle = '#160507'; c.beginPath(); [...LIP_IN, ...LIP_IN_LOW].forEach((i, n) => c[n ? 'lineTo' : 'moveTo'](...s(i))); c.closePath(); c.fill(); } curve(c, LIP_IN.map(s)); c.stroke(); if (!him) { curve(c, LIP_IN_LOW.map(s)); c.stroke(); }
    if (him) { // one tear, and a line of Delft scrollwork over the brow
      const [tx, ty] = at(117); c.fillStyle = COBALT; c.beginPath(); c.moveTo(tx, ty + 8); c.bezierCurveTo(tx + 22, ty + 48, tx + 16, ty + 70, tx, ty + 70); c.bezierCurveTo(tx - 16, ty + 70, tx - 22, ty + 48, tx, ty + 8); c.fill(); c.fillStyle = 'rgba(255,255,255,.75)'; c.beginPath(); c.ellipse(tx - 5, ty + 54, 3, 7, 0.4, 0, 7); c.fill();
      const [cx, cy] = at(151); c.strokeStyle = COBALT; c.fillStyle = COBALT; c.lineWidth = 3.2;
      for (const d of [-1, 1]) { for (let i = 0; i < 3; i++) { const x = cx + d * (26 + i * 44); const y = cy - 26 + i * i * 6; const q = 17 - i * 3; c.beginPath(); c.arc(x, y, q, d > 0 ? Math.PI : 0, d > 0 ? Math.PI * 2.6 : -Math.PI * 1.6, d < 0); c.stroke(); c.beginPath(); c.ellipse(x + d * 20, y - 13, 10, 4, d * -0.6, 0, 7); c.fill(); } }
      for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; c.beginPath(); c.ellipse(cx + Math.cos(a) * 11, cy - 30 + Math.sin(a) * 11, 8, 4, a, 0, 7); c.fill(); }
    } else { const [cx, cy] = at(9); c.fillStyle = COBALT; for (let i = 0; i < 3; i++) { c.beginPath(); c.ellipse(cx, cy - 26 - i * 17, 5 - i, 7 - i, 0, 0, 7); c.fill(); } }
  }
  // Branching cracks that always grow in the same order, from the edges inwards.
  grow() {
    const r = rng(this.seed * 97 + 11); this.cracks = []; const from = this.who === 'ambrose' ? [[103, 0.95], [284, 2.3], [132, -0.2], [365, 3.5], [10, 1.6], [50, 0.8]] : [[284, 2.2], [67, 1.1], [361, 3.3], [136, -0.6], [151, 1.9], [207, 0.3], [425, 2.9]];
    const run = (x, y, a, len, w, depth) => { const pts = [[x, y]]; for (let d = 0; d < len;) { const s = 9 + r() * 20; a += (r() - 0.5) * 1.05; x += Math.cos(a) * s; y += Math.sin(a) * s; d += s; pts.push([x, y]); if (depth < 2 && r() < 0.17) this.later.push(() => run(x, y, a + (r() < 0.5 ? 1 : -1) * (0.5 + r() * 0.7), len * 0.45, w * 0.6, depth + 1)); } this.cracks.push({ pts, w }); };
    for (const [i, a] of from) { this.later = []; const [x, y] = at(i); run(x, y, a, 330, 4.2, 0); while (this.later.length) this.later.shift()(); }
    this.total = this.cracks.reduce((s, c) => s + c.pts.length, 0);
  }
  // amount 0..1: how broken it is. healed: gold (mended) rather than raw.
  show(amount, glow = 1) {
    const key = `${amount.toFixed(3)}|${glow}`; if (key === this.key) return; this.key = key; const m = this.mapCanvas.getContext('2d'); const g = this.goldCanvas.getContext('2d'); m.drawImage(this.paintCanvas, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, SIZE, SIZE); let left = Math.round(amount * this.total);
    for (const { pts, w } of this.cracks) { if (left < 2) break; const p = pts.slice(0, left); left -= pts.length; for (const c of [m, g]) { c.lineJoin = 'round'; c.lineCap = 'round'; } m.strokeStyle = 'rgba(34,22,14,.9)'; m.lineWidth = w + 3.4; const line = (c) => { c.beginPath(); p.forEach((q, i) => c[i ? 'lineTo' : 'moveTo'](...q)); c.stroke(); }; line(m); m.strokeStyle = '#c8973f'; m.lineWidth = w; line(m); if (glow > 0) { g.strokeStyle = `rgba(214,140,44,${0.8 * glow})`; g.lineWidth = w; line(g); } }
    this.map.needsUpdate = true; this.gold.needsUpdate = true;
  }
}

// Break a shell into falling pieces. Returns a step(dt) function.
export function shatter(shell, parent, seed = 3) {
  const r = rng(seed); const g = shell.geometry; const p = g.attributes.position.array; const uv = g.attributes.uv.array; const ix = g.index.array; const seeds = Array.from({ length: 34 }, () => [(r() - 0.5) * 15, (r() - 0.5) * 17 - 0.5]); const bins = seeds.map(() => []);
  for (let i = 0; i < ix.length; i += 3) { const x = (p[ix[i] * 3] + p[ix[i + 1] * 3] + p[ix[i + 2] * 3]) / 3; const y = (p[ix[i] * 3 + 1] + p[ix[i + 1] * 3 + 1] + p[ix[i + 2] * 3 + 1]) / 3; let b = 0; let bd = 1e9; seeds.forEach(([sx, sy], k) => { const d = (sx - x) ** 2 + (sy - y) ** 2; if (d < bd) { bd = d; b = k; } }); bins[b].push(ix[i], ix[i + 1], ix[i + 2]); }
  const N = g.attributes.normal.array; const parts = [];
  bins.forEach((b) => { if (!b.length) return; const c = [0, 1, 2].map((k) => b.reduce((s, v) => s + p[v * 3 + k], 0) / b.length); const q = new THREE.BufferGeometry(); const P = []; const U = []; const M = []; for (const v of b) { P.push(p[v * 3] - c[0], p[v * 3 + 1] - c[1], p[v * 3 + 2] - c[2]); U.push(uv[v * 2], uv[v * 2 + 1]); M.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]); }
    q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); q.setAttribute('normal', new THREE.Float32BufferAttribute(M, 3)); const m = new THREE.Mesh(q, shell.mesh.material); m.position.set(...c); parent.add(m); parts.push({ m, v: [c[0] * (0.5 + r()), 3 + r() * 6 + c[1] * 0.4, 5 + r() * 9], w: [r() - 0.5, r() - 0.5, r() - 0.5].map((x) => x * 7), wait: Math.hypot(c[0] - 3, c[1] - 4) * 0.045 }); });
  shell.mesh.visible = false;
  return { parts, step(dt) { for (const s of parts) { if ((s.wait -= dt) > 0) continue; s.v[1] -= 26 * dt; s.m.position.x += s.v[0] * dt; s.m.position.y += s.v[1] * dt; s.m.position.z += s.v[2] * dt; s.m.rotation.x += s.w[0] * dt; s.m.rotation.y += s.w[1] * dt; s.m.rotation.z += s.w[2] * dt; } }, undo() { parts.forEach((s) => { parent.remove(s.m); s.m.geometry.dispose(); }); shell.mesh.visible = true; } };
}
