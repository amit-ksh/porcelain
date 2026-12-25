import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
delete process.env.FIREWORKS_API_KEY;
const { Match } = await import('../server/match.mjs'); const { Reader } = await import('../server/signals.mjs'); const { clean, situation, decide } = await import('../server/mind.mjs'); const { parse } = await import('../server/poker.mjs');
const S = { hole: [parse('As'), parse('Ad')], board: [], made: 'pair of aces', street: 'preflop', pot: 30, stack: 480, theirStack: 490, toCall: 10, canRaise: true, minTo: 40, maxTo: 500, odds: { ahead: 0.85, value: 0.8, bluff: 0.88 }, mix: 50 };
test('model answers are forced into legal moves', () => {
  assert.equal(clean({ action: 'check' }, { ...S, odds: { ahead: 0.2, value: 0.1, bluff: 0.3 } }, 'x').action, 'fold'); assert.equal(clean({ action: 'fold' }, { ...S, toCall: 0 }, 'x').action, 'check'); assert.equal(clean({ action: 'raise', to: 99999 }, S, 'x').to, 500); assert.equal(clean({ action: 'bet', to: 'lots' }, S, 'x').action, 'raise'); assert.equal(clean({ action: 'raise', to: 100 }, { ...S, canRaise: false }, 'x').action, 'call');
  const c = clean({ action: 'fold' }, S, 'x'); assert.equal(c.action, 'call'); assert.ok(c.corrected); assert.equal(clean({}, S, 'x').mood, 'calm');
});
test('without a network he still plays', async () => { const d = await decide(S, null, { tells: {}, notes: [], said: [], right: 0, wrong: 0 }, ''); assert.equal(d.source, 'instinct'); assert.ok(['call', 'raise'].includes(d.action)); });
test('whole matches finish, chips add up, seals hold, and he never sees hidden cards', { timeout: 60000 }, async () => {
  for (let g = 0; g < 6; g++) {
    let seal; let over; const real = Math.random; await new Promise((done, fail) => {
      const m = new Match({ reader: new Reader(), sees: () => false, speed: 0, send: (o) => {
        if (o.t === 'hand') { seal = o.seal; const text = situation({ ...S, history: '' }); assert.ok(!/player's cards/i.test(text)); } if (o.stacks && o.t === 'pot') assert.equal(o.stacks[0] + o.stacks[1], 1000);
        if (o.t === 'turn') { const l = m.situation.call({ ...m, reader: m.reader, lastPlayer: null }, m.hand); assert.ok(!JSON.stringify([l.hole, l.board]).includes(JSON.stringify(m.hand.hole[0]))); setImmediate(() => m.input({ t: 'act', type: real() < 0.1 ? 'fold' : real() < 0.5 ? 'call' : 'raise', to: o.minTo + real() * 200 })); }
        if (o.t === 'debrief') { const { deck, salt } = o.proof; assert.equal(createHash('sha256').update(`${salt}:${deck.join(',')}`).digest('hex'), seal); assert.deepEqual([...deck].sort((a, b) => a - b), Array.from({ length: 52 }, (_, i) => i)); if (o.canShow) setImmediate(() => m.input({ t: 'show' })); setImmediate(() => setImmediate(() => m.input({ t: 'next' }))); const iv = setInterval(() => { if (m.waiting?.types.includes('next')) m.input({ t: 'next' }); else clearInterval(iv); }, 2); }
        if (o.t === 'over') { over = o; done(); } if (o.t === 'fault') fail(new Error('fault')); } }); m.run();
    }); assert.ok(over.hands > 0); assert.equal(typeof over.portrait, 'string');
  }
});
