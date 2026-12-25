// The arithmetic a strong player does in their head. It never decides anything:
// it hands the opponent's mind three honest numbers, and the read does the rest.
//   ahead  - chance to win against any two cards
//   value  - chance to win if the player holds something they'd be happy to bet
//   bluff  - chance to win if the player holds little or nothing
import { score } from './poker.mjs';

const live = (dead) => { const d = new Set(dead); const o = []; for (let c = 0; c < 52; c++) if (!d.has(c)) o.push(c); return o; };
const pick = (a, n) => { for (let i = 0; i < n; i++) { const j = i + Math.floor(Math.random() * (a.length - i)); [a[i], a[j]] = [a[j], a[i]]; } };

// Rough preflop strength 0..1 (pairs, high cards, suitedness, connection).
export function preflop([a, b]) {
  const hi = Math.max(a >> 2, b >> 2); const lo = Math.min(a >> 2, b >> 2); const suited = (a & 3) === (b & 3);
  if (hi === lo) return Math.min(1, 0.52 + hi * 0.041);
  const gap = hi - lo; return Math.min(0.97, 0.06 + hi * 0.034 + lo * 0.024 + (suited ? 0.06 : 0) + (gap === 1 ? 0.05 : gap === 2 ? 0.025 : 0));
}

// How good a holding looks right now, as a share of random hands it beats (0..1). Draws get some credit.
export function strength(hole, board, n = 220) {
  if (board.length < 3) return percentilePre(preflop(hole));
  const deck = live([...hole, ...board]); const mine = score([...hole, ...board]); let w = 0;
  for (let i = 0; i < n; i++) { pick(deck, 2); const s = score([deck[0], deck[1], ...board]); w += mine > s ? 1 : mine === s ? 0.5 : 0; }
  return w / n;
}
let preTable = null;
function percentilePre(v) {
  if (!preTable) { preTable = []; for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) preTable.push(preflop([a, b])); preTable.sort((x, y) => x - y); }
  let lo = 0; let hi = preTable.length; while (lo < hi) { const m = (lo + hi) >> 1; if (preTable[m] < v) lo = m + 1; else hi = m; } return lo / preTable.length;
}

export function odds(hole, board, samples = 1500) {
  const deck = live([...hole, ...board]); const need = 5 - board.length; const pool = [];
  for (let i = 0; i < samples; i++) {
    pick(deck, 2 + need); const opp = [deck[0], deck[1]]; const now = board.length < 3 ? preflop(opp) : score([...opp, ...board]);
    const full = [...board, ...deck.slice(2, 2 + need)]; const a = score([...hole, ...full]); const b = score([...opp, ...full]);
    pool.push([now, a > b ? 1 : a === b ? 0.5 : 0]);
  }
  pool.sort((x, y) => y[0] - x[0]); const mean = (a) => a.reduce((s, x) => s + x[1], 0) / a.length;
  const r = (x) => Math.round(x * 100) / 100;
  return { ahead: r(mean(pool)), value: r(mean(pool.slice(0, Math.round(samples * 0.28)))), bluff: r(mean(pool.slice(Math.round(samples * 0.55)))) };
}
