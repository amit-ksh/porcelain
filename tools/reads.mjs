// Does the body change his mind? Same cards, same bet, three situations. Uses real Fireworks calls.
//   node tools/reads.mjs [runs]      The readings are written by hand, so this tests Ambrose, not the camera.
import { existsSync } from 'node:fs';
if (existsSync('.env')) process.loadEnvFile('.env');
const { decide } = await import('../server/mind.mjs'); const { odds } = await import('../server/odds.mjs'); const { describe } = await import('../server/poker.mjs');
const runs = Number(process.argv[2] || 12); const card = (s) => '23456789TJQKA'.indexOf(s[0]) * 4 + 'cdhs'.indexOf(s[1]);
const hole = ['9s', '7h'].map(card); const board = ['Kc', '7d', '2s', '5h', 'Jc'].map(card); const o = odds(hole, board);
const s = (i) => ({ hole, board, made: describe([...hole, ...board]), street: 'river', pot: 210, stack: 410, theirStack: 320, sb: 10, bb: 20, button: true, history: 'preflop: player called 10, you checked. flop: player checked, you bet 20, player called 20. river: player bet 90', toCall: 90, minTo: 180, maxTo: 410, canCheck: false, canRaise: true, odds: o, mix: (i * 37) % 100, last: 'bet 90', tells: {}, temper: '' });
const calm = { visible: true, composure: 100, pulse: { bpm: 73, resting: 73, change: 0, confidence: 90 }, breathing: { per_min: 14, resting: 14 }, breath_depth_vs_rest: 1, face: 'at rest', blinks_per_min: { now: 18, resting: 18 }, head_movement_vs_rest: 1, eyes: 'steady ahead', speaking: false, moments: [{ moment: 'they bet 90', pulse_change: 0, tells: [] }] };
const tense = { visible: true, composure: 62, pulse: { bpm: 85, resting: 73, change: 12, confidence: 90 }, breathing: { per_min: 14, resting: 14 }, breath_depth_vs_rest: 0.2, face: 'at rest', blinks_per_min: { now: 3, resting: 18 }, head_movement_vs_rest: 0.2, eyes: 'steady ahead', speaking: false, moments: [{ moment: 'they bet 90', pulse_change: 12, tells: ['Held your breath', 'Froze solid'] }] };
const blank = () => ({ tells: {}, notes: [], said: [], right: 0, wrong: 0 });
const taught = () => ({ ...blank(), wrong: 3, tells: { breath_hold: { label: 'Held your breath', strong: 4, weak: 0 }, freeze: { label: 'Froze solid', strong: 4, weak: 0 } }, notes: ['Goes rigid and stops breathing with a real hand.'] });
const cases = { 'calm': [calm, blank], 'tense': [tense, blank], 'tense, after four strong showdowns': [tense, taught] };
const jobs = Object.entries(cases).flatMap(([k, [body, book]]) => Array.from({ length: runs }, (_, i) => async () => { const d = await decide(s(i), body, book()); return { k, ...d }; })); const out = [];
await Promise.all(Array.from({ length: 6 }, async () => { while (jobs.length) out.push(await jobs.shift()()); }));
for (const k of Object.keys(cases)) { const r = out.filter((x) => x.k === k); const w = r.map((x) => x.weak).sort((a, b) => a - b); const n = {}; r.forEach((x) => { n[x.action] = (n[x.action] || 0) + 1; }); console.log(k.padEnd(36), 'thinks you are weak: median', w[w.length >> 1] + '%', `(${w[0]} to ${w.at(-1)})`, JSON.stringify(n), [...new Set(r.map((x) => x.source || x.by || x.via))].join()); }
