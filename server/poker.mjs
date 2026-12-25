// Heads-up no-limit hold'em: cards, hand ranking, betting rules. Pure, no I/O.
// Cards are 0..51: rank = c >> 2 (0 = deuce … 12 = ace), suit = c & 3.
import { randomInt } from 'node:crypto';

export const RANKS = '23456789TJQKA';
export const SUITS = 'shdc';
export const name = (c) => RANKS[c >> 2] + SUITS[c & 3];
export const parse = (s) => RANKS.indexOf(s[0]) * 4 + SUITS.indexOf(s[1]);
export const names = (cs) => cs.map(name).join(' ');

export function shuffledDeck() {
  const d = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) { const j = randomInt(i + 1); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}

// ---------------------------------------------------------------- hand ranking
const straightHigh = (mask) => {
  for (let h = 12; h >= 4; h--) if (((mask >> (h - 4)) & 31) === 31) return h;
  return (mask & 0b1000000001111) === 0b1000000001111 ? 3 : -1; // the wheel
};
const counts = new Uint8Array(13); const suitCount = new Uint8Array(4); const suitMask = new Uint16Array(4);

// Best five of 5–7 cards as one comparable integer: category * 13^5 + kickers.
export function score(cards) {
  counts.fill(0); suitCount.fill(0); suitMask.fill(0); let mask = 0;
  for (const c of cards) { const r = c >> 2; const s = c & 3; counts[r]++; suitCount[s]++; suitMask[s] |= 1 << r; mask |= 1 << r; }
  let flush = -1; for (let s = 0; s < 4; s++) if (suitCount[s] >= 5) flush = s;
  if (flush >= 0) { const h = straightHigh(suitMask[flush]); if (h >= 0) return pack(8, [h]); }
  let quad = -1; let t1 = -1; let t2 = -1; let p1 = -1; let p2 = -1;
  for (let r = 12; r >= 0; r--) {
    const n = counts[r];
    if (n === 4) { if (quad < 0) quad = r; } else if (n === 3) { if (t1 < 0) t1 = r; else if (t2 < 0) t2 = r; } else if (n === 2) { if (p1 < 0) p1 = r; else if (p2 < 0) p2 = r; }
  }
  if (quad >= 0) return pack(7, [quad, ...top(mask & ~(1 << quad), 1)]);
  if (t1 >= 0 && (t2 >= 0 || p1 >= 0)) return pack(6, [t1, Math.max(t2, p1)]);
  if (flush >= 0) return pack(5, top(suitMask[flush], 5));
  const st = straightHigh(mask); if (st >= 0) return pack(4, [st]);
  if (t1 >= 0) return pack(3, [t1, ...top(mask & ~(1 << t1), 2)]);
  if (p2 >= 0) return pack(2, [p1, p2, ...top(mask & ~(1 << p1) & ~(1 << p2), 1)]);
  if (p1 >= 0) return pack(1, [p1, ...top(mask & ~(1 << p1), 3)]);
  return pack(0, top(mask, 5));
}
const pack = (cat, ks) => { let v = cat; for (let i = 0; i < 5; i++) v = v * 13 + (ks[i] ?? 0); return v; };
const top = (mask, n) => { const o = []; for (let r = 12; r >= 0 && o.length < n; r--) if (mask & (1 << r)) o.push(r); return o; };

const WORD = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace'];
const plural = (r) => (r === 4 ? 'sixes' : `${WORD[r]}s`);
export function describe(cards) {
  if (cards.length < 5) { const [a, b] = cards.map((c) => c >> 2).sort((x, y) => y - x); return a === b ? `pair of ${plural(a)}` : `${WORD[a]}-${WORD[b]}${(cards[0] & 3) === (cards[1] & 3) ? ' suited' : ''}`; }
  let v = score(cards); const k = []; for (let i = 0; i < 5; i++) { k.unshift(v % 13); v = Math.floor(v / 13); }
  return [`${WORD[k[0]]} high`, `pair of ${plural(k[0])}`, `two pair, ${plural(k[0])} and ${plural(k[1])}`, `three ${plural(k[0])}`, `${WORD[k[0]]}-high straight`,
    `${WORD[k[0]]}-high flush`, `full house, ${plural(k[0])} full of ${plural(k[1])}`, `four ${plural(k[0])}`, k[0] === 12 ? 'royal flush' : `${WORD[k[0]]}-high straight flush`][v];
}

// --------------------------------------------------------------- one deal
export const STREETS = ['preflop', 'flop', 'turn', 'river'];
export class Hand {
  // button posts the small blind and acts first before the flop, last after it.
  constructor({ deck, button, stacks, sb, bb }) {
    Object.assign(this, { deck, button, bb, stacks: [...stacks], street: 0, board: [], bets: [0, 0], put: [0, 0], minRaise: bb, acted: [false, false], over: false, result: null, log: [] });
    this.hole = [[deck[0], deck[2]], [deck[1], deck[3]]];
    this.post(button, sb); this.post(1 - button, bb);
    this.toAct = button;
    if (this.stacks[button] === 0 && this.bets[button] <= this.bets[1 - button]) this.toAct = 1 - button;
    if (this.closed()) this.finishStreet();
  }
  post(p, n) { const x = Math.min(n, this.stacks[p]); this.stacks[p] -= x; this.bets[p] += x; this.put[p] += x; return x; }
  get pot() { return this.put[0] + this.put[1]; }
  legal(p) {
    const o = 1 - p; const toCall = Math.min(Math.max(0, this.bets[o] - this.bets[p]), this.stacks[p]);
    const cap = Math.min(this.bets[p] + this.stacks[p], this.bets[o] + this.stacks[o]); // the shorter stack sets the limit
    const minTo = Math.min(Math.max(this.bets[o], this.bets[p]) + this.minRaise, cap);
    const canRaise = cap > Math.max(this.bets[o], this.bets[p]);
    return { toCall, canCheck: toCall === 0, canRaise, minTo, maxTo: cap };
  }
  act(p, type, to = 0) {
    if (this.over || p !== this.toAct) throw new Error('not your turn');
    const l = this.legal(p); const o = 1 - p; let amount = 0;
    if (type === 'fold') { if (l.canCheck) type = 'check'; else { this.log.push({ p, street: this.street, type, amount: 0 }); return this.end(o, 'fold'); } }
    if (type === 'check' && !l.canCheck) throw new Error('cannot check');
    if (type === 'call' && l.canCheck) type = 'check';
    if (type === 'raise') {
      if (!l.canRaise) type = l.canCheck ? 'check' : 'call';
      else {
        to = Math.round(Math.min(l.maxTo, Math.max(l.minTo, to || 0)));
        const first = this.bets[0] === 0 && this.bets[1] === 0; const size = to - Math.max(...this.bets);
        this.minRaise = Math.max(this.minRaise, size); amount = this.post(p, to - this.bets[p]); type = first ? 'bet' : 'raise'; this.acted[o] = false;
      }
    }
    if (type === 'call') amount = this.post(p, l.toCall);
    this.acted[p] = true; this.log.push({ p, street: this.street, type, amount, to: this.bets[p], allIn: this.stacks[p] === 0 });
    if (this.closed()) this.finishStreet(); else this.toAct = o;
    return { type, amount, to: this.bets[p], allIn: this.stacks[p] === 0 };
  }
  closed() {
    const [a, b] = this.bets; const broke = (p) => this.stacks[p] === 0;
    if (broke(0) && broke(1)) return true;
    if (broke(0) && b >= a) return true;
    if (broke(1) && a >= b) return true;
    return this.acted[0] && this.acted[1] && a === b;
  }
  // Betting is done on this street. The caller deals the next one with next().
  finishStreet() { this.toAct = -1; this.streetDone = true; if (this.street === 3) this.showdown(); }
  get runout() { return !this.over && (this.stacks[0] === 0 || this.stacks[1] === 0); }
  next() {
    if (this.over || !this.streetDone) return null;
    this.street++; this.streetDone = false; this.bets = [0, 0]; this.acted = [false, false]; this.minRaise = this.bb;
    const from = [0, 4, 7, 8][this.street]; const n = this.street === 1 ? 3 : 1; const dealt = this.deck.slice(from, from + n); this.board.push(...dealt);
    if (this.runout) { this.toAct = -1; this.streetDone = true; if (this.street === 3) this.showdown(); } else this.toAct = 1 - this.button;
    return dealt;
  }
  refund() { const d = this.put[0] - this.put[1]; const p = d > 0 ? 0 : 1; const x = Math.abs(d); this.put[p] -= x; this.stacks[p] += x; }
  end(winner, how) {
    this.refund(); const pot = this.pot;
    if (winner === -1) { const half = Math.floor(pot / 2); this.stacks[0] += half; this.stacks[1] += pot - half; } else this.stacks[winner] += pot;
    this.over = true; this.toAct = -1; this.result = { winner, how, pot }; return this.result;
  }
  showdown() {
    const [a, b] = [0, 1].map((p) => score([...this.hole[p], ...this.board]));
    this.end(a > b ? 0 : b > a ? 1 : -1, 'showdown');
  }
}
