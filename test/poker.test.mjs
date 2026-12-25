import test from 'node:test';
import assert from 'node:assert/strict';
import { Hand, score, parse, describe, shuffledDeck } from '../server/poker.mjs';
import { odds, strength } from '../server/odds.mjs';
const C = (s) => s.split(' ').map(parse);
test('hands rank in the right order', () => {
  const order = ['As Kd 9h 5c 3s 2d 7h', 'As Ad 9h 5c 3s 2d 7h', 'As Ad 9h 9c 3s 2d 7h', 'As Ad Ah 5c 3s 2d 7h', 'As 2d 3h 4c 5s Kd Kh', '6s 2d 3h 4c 5s Kd Kh', 'As Ks 9s 5s 3s 2d 7h', 'As Ad Ah 5c 5s 2d 7h', 'As Ad Ah Ac 5s 2d 7h', '5s 6s 7s 8s 9s Ad Ah', 'As Ks Qs Js Ts 2d 7h'];
  const s = order.map((h) => score(C(h))); for (let i = 1; i < s.length; i++) assert.ok(s[i] > s[i - 1], order[i]);
  assert.equal(describe(C(order[2])), 'two pair, aces and nines'); assert.equal(describe(C(order[10])), 'royal flush'); assert.equal(describe(C('6s 6d')), 'pair of sixes');
  assert.equal(score(C('As Kd Qh Jc 9s 2d 3h')), score(C('Ad Kh Qs Jd 9c 4d 3s')));
  assert.equal(describe(C('Ks Kd Kh Qc Qs Qd 2h')), 'full house, kings full of queens');
});
test('button posts small blind, acts first preflop, last after', () => {
  const h = new Hand({ deck: shuffledDeck(), button: 0, stacks: [500, 500], sb: 10, bb: 20 });
  assert.deepEqual(h.bets, [10, 20]); assert.equal(h.toAct, 0); h.act(0, 'call'); assert.equal(h.toAct, 1); h.act(1, 'check'); assert.ok(h.streetDone);
  assert.equal(h.next().length, 3); assert.equal(h.toAct, 1);
});
test('min raise, re-raise and capped all-in', () => {
  const h = new Hand({ deck: shuffledDeck(), button: 0, stacks: [1000, 300], sb: 10, bb: 20 });
  assert.equal(h.legal(0).minTo, 40); assert.equal(h.legal(0).maxTo, 300); h.act(0, 'raise', 60); assert.equal(h.legal(1).minTo, 100);
  h.act(1, 'raise', 9999); assert.equal(h.stacks[1], 0); assert.equal(h.legal(0).toCall, 240); assert.equal(h.legal(0).canRaise, false);
  h.act(0, 'call'); while (!h.over) h.next(); assert.equal(h.stacks[0] + h.stacks[1], 1300); assert.equal(h.board.length, 5);
});
test('chips are conserved over thousands of random hands', () => {
  let stacks = [500, 500]; let button = 0;
  for (let i = 0; i < 6000; i++) {
    if (!stacks[0] || !stacks[1]) stacks = [1 + (i * 37) % 999, 0].map((x, k) => (k ? 1000 - ((1 + (i * 37) % 999)) : x));
    const h = new Hand({ deck: shuffledDeck(), button, stacks, sb: 10, bb: 20 }); let guard = 0;
    while (!h.over) { assert.ok(++guard < 200); if (h.streetDone) { h.next(); continue; } const l = h.legal(h.toAct); const r = Math.random(); h.act(h.toAct, r < 0.12 ? 'fold' : r < 0.65 ? 'call' : 'raise', l.minTo + Math.random() ** 3 * (l.maxTo - l.minTo)); }
    assert.equal(h.stacks[0] + h.stacks[1], 1000); assert.ok(h.stacks.every((s) => s >= 0)); stacks = h.stacks; button = 1 - button;
  }
});
test('odds are sane and quick', () => {
  const t = performance.now(); const aa = odds(C('As Ad'), []); assert.ok(aa.ahead > 0.8); const o = odds(C('7s 2d'), C('Ah Kd Qc')); assert.ok(o.ahead < 0.25 && o.value < o.bluff);
  assert.ok(performance.now() - t < 400); assert.ok(strength(C('As Ad'), C('Ah Kd 2c')) > 0.97); assert.ok(strength(C('As Ks'), []) > 0.9);
});
