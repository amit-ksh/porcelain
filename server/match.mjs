// One evening at the table: deals, paces, watches, reasons, remembers.
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { Hand, shuffledDeck, describe, names, name, STREETS } from './poker.mjs';
import { odds, strength } from './odds.mjs';
import * as mind from './mind.mjs';
import { voice } from './voice.mjs';

const BLINDS = [[10, 20], [15, 30], [25, 50], [40, 80], [60, 120], [100, 200]]; const PER_LEVEL = 5; const YOU = 0; const HIM = 1;
export const START = 500;
const STARE_MS = 5500;

export class Match {
  constructor({ send, reader, sees, speed = 1 }) {
    Object.assign(this, { send, reader, sees, speed, stacks: [START, START], n: 0, button: randomInt(2), candles: 2, dark: null, alive: true, waiting: null, temper: 0 });
    this.book = { tells: {}, notes: [], said: [], right: 0, wrong: 0 }; this.stats = { tells: {}, fooled: 0, bluffs: 0, composure: [], best: null };
  }
  sleep(ms) { return new Promise((r) => { this.timer = setTimeout(r, ms * this.speed); }).then(() => { if (!this.alive) throw new Error('closed'); }); }
  close() { this.alive = false; clearTimeout(this.timer); this.waiting?.reject(new Error('closed')); }
  wait(...types) { return new Promise((resolve, reject) => { this.waiting = { types, resolve, reject }; }); }
  input(m) {
    if (m.t === 'snuff') return this.snuff();
    if (this.waiting?.types.includes(m.t)) { const w = this.waiting; this.waiting = null; w.resolve(m); }
  }
  // ---- candles: one street in which he cannot see you
  snuff() { if (this.candles < 1 || this.dark || !this.sees() || !this.hand || this.hand.over) return; this.candles--; this.dark = { from: this.reader.now }; this.send({ t: 'candle', left: this.candles, dark: true }); }
  relight() {
    if (!this.dark) return; const { from } = this.dark; this.dark = null; const r = this.reader; // whatever happened in the dark stays there
    r.marks = r.marks.filter((m) => m.t < from); r.tells = r.tells.filter((x) => x.t < from); this.send({ t: 'candle', left: this.candles, dark: false });
  }
  visible() { return this.sees() && !this.dark; }
  report() { return this.visible() ? this.reader.report() : null; }
  mark(label) { this.reader.mark(label); this.events.push([this.clock(), label]); }
  clock() { return (Date.now() - this.t0) / 1000; }

  async run() {
    try {
      while (this.stacks[0] > 0 && this.stacks[1] > 0) await this.playHand();
      const won = this.stacks[YOU] > 0; const common = Object.values(this.stats.tells).sort((a, b) => b.n - a.n).slice(0, 4).map((x) => `${x.label} (${x.n}x)`).join(', ');
      this.send({ t: 'ending', won }); const bye = await mind.farewell({ hands: this.n, won, common }, this.book); const c = this.stats.composure; const clip = await voice.say(bye.line, won ? 'rattled' : 'calm');
      this.send({ t: 'over', won, ...bye, clip, hands: this.n, notes: this.book.notes.slice(-8), tells: Object.values(this.stats.tells).sort((a, b) => b.n - a.n).slice(0, 6), fooled: this.stats.fooled, bluffs: this.stats.bluffs, best: this.stats.best, right: this.book.right, wrong: this.book.wrong, composure: c.length ? Math.round(c.reduce((a, b) => a + b, 0) / c.length) : null });
    } catch (e) { if (this.alive) { console.error('[match]', e); this.send({ t: 'fault', message: 'The table hit a problem. Start a new game.' }); } }
  }

  async playHand() {
    const [sb, bb] = BLINDS[Math.min(BLINDS.length - 1, Math.floor(this.n / PER_LEVEL))]; this.n++; this.button = 1 - this.button; const deck = shuffledDeck(); const salt = randomBytes(8).toString('hex');
    const seal = createHash('sha256').update(`${salt}:${deck.join(',')}`).digest('hex'); this.t0 = Date.now(); this.events = []; this.decisions = []; this.handTells = []; this.low = 100; this.stared = 0; this.lastSaid = '';
    const before = [...this.stacks]; const h = this.hand = new Hand({ deck, button: this.button, stacks: this.stacks, sb, bb }); this.reader.newHand();
    this.send({ t: 'hand', n: this.n, button: this.button, sb, bb, next: PER_LEVEL - ((this.n - 1) % PER_LEVEL), seal, stacks: h.stacks, bets: h.bets, pot: h.pot, start: START });
    await this.sleep(900); this.send({ t: 'hole', cards: h.hole[YOU].map(name), made: describe(h.hole[YOU]) }); this.mark('their two cards arrived'); await this.sleep(1500);
    let shown = false;
    while (!h.over) {
      if (h.streetDone) {
        if (h.stacks[0] === 0 || h.stacks[1] === 0) { if (!shown) { shown = true; await this.sleep(700); this.reveal(h); await this.sleep(1800); } else await this.sleep(1500); } else await this.sleep(800);
        this.relight(); const cards = h.next(); this.send({ t: 'board', street: STREETS[h.street], cards: cards.map(name), pot: h.pot, made: describe([...h.hole[YOU], ...h.board]) });
        await this.sleep(500 + cards.length * 260); this.mark(`${STREETS[h.street]} card${cards.length > 1 ? 's' : ''}: ${names(cards)}`); await this.sleep(h.runout ? 900 : 700); continue;
      }
      await (h.toAct === YOU ? this.player(h) : this.ambrose(h));
    }
    await this.settle(h, before, shown, { deck, salt, seal });
  }

  async player(h) {
    const l = h.legal(YOU); this.send({ t: 'turn', ...l, pot: h.pot, bet: h.bets[YOU], bb: h.bb }); const m = await this.wait('act');
    let a; try { a = h.act(YOU, ['fold', 'check', 'call', 'raise'].includes(m.type) ? m.type : 'check', Number(m.to) || 0); } catch { return; }
    this.lastPlayer = a; const what = { fold: 'folded', check: 'checked', call: `called ${a.amount}`, bet: `bet ${a.amount}`, raise: `raised to ${a.to}` }[a.type] + (a.allIn ? ', all in' : '');
    this.mark(`they ${what}`); this.send({ t: 'acted', who: YOU, ...a, stacks: h.stacks, bets: h.bets, pot: h.pot }); await this.sleep(500);
  }

  situation(h) {
    const board = h.board; const l = h.legal(HIM); const say = (x) => `${x.p === HIM ? 'you' : 'player'} ${{ check: 'checked', call: `called ${x.amount}`, bet: `bet ${x.amount}`, raise: `raised to ${x.to}`, fold: 'folded' }[x.type]}`;
    const history = STREETS.map((s, i) => { const a = h.log.filter((x) => x.street === i).map(say); return a.length ? `${s}: ${a.join(', ')}` : ''; }).filter(Boolean).join('. '); const a = this.lastPlayer;
    return { hole: h.hole[HIM], board, made: describe([...h.hole[HIM], ...board]), street: STREETS[h.street], pot: h.pot, stack: h.stacks[HIM], theirStack: h.stacks[YOU], sb: Math.floor(h.bb / 2), bb: h.bb, button: h.button === HIM, history, ...l,
      odds: odds(h.hole[HIM], board), mix: randomInt(100), last: a ? `${a.type} ${a.amount || ''}${a.allIn ? ' (all in)' : ''}`.trim() : 'posted a blind', tells: this.reader.tells, temper: this.temper > 1.4 ? 'Rattled. They have got under your skin, and you want it back too badly. You act on impulse more than you should.' : this.temper > 0.7 ? 'Irritated. You are a touch more stubborn than usual.' : this.temper < -0.9 ? 'Comfortable, perhaps too comfortable.' : '' };
  }

  async ambrose(h) {
    const began = Date.now(); const s = this.situation(h); this.send({ t: 'think', on: true }); let line = ''; let asked = 0; const a = this.lastPlayer; const pressed = s.toCall > 0 && ['bet', 'raise'].includes(a?.type);
    const heavy = s.toCall >= (s.pot - s.toCall) * 0.45 || h.street >= 2 || a?.allIn;
    if (pressed && this.visible() && this.reader.base && this.stared < 2 && (heavy ? Math.random() < 0.9 : Math.random() < 0.3)) {
      this.stared++; line = await mind.probe(s, this.report(), this.book); this.book.said.push(line); this.lastSaid = line; const clip = await voice.say(line, 'cold', 2600); if (!this.alive) throw new Error('closed'); if (this.visible()) { const ms = Math.max(STARE_MS, (clip?.sec || 0) * 1000 + 4000); this.mark('you questioned them'); this.send({ t: 'stare', on: true, ms: ms * this.speed, line, clip }); await this.sleep(ms); this.send({ t: 'stare', on: false }); s.tells = this.reader.tells; asked = Date.now(); }
    }
    const rep = this.report(); const d = await mind.decide(s, rep, this.book, line); if (!this.alive) throw new Error('closed');
    if (!s.toCall && d.action === 'check' && Math.random() < 0.6) d.line = ''; const speaking = voice.say(d.line, d.mood); // he finds the words while he is still thinking
    // Hard choices take longer. Real reasoning time counts towards the pause.
    const gap = Math.abs((d.weak * s.odds.bluff + (100 - d.weak) * s.odds.value) / 100 - s.toCall / (s.pot + s.toCall || 1)); const pause = (h.street === 0 && !pressed ? 1100 : 1500) + (s.toCall ? Math.max(0, 0.3 - gap) * 5000 : 0) + randomInt(500) + (d.action === 'raise' ? 500 : 0) - (line ? 900 : 0);
    const left = pause - (Date.now() - (asked || began)); if (left > 0) await this.sleep(left); const clip = await speaking; if (!this.alive) throw new Error('closed');
    const mine = strength(h.hole[YOU], h.board); const act = h.act(HIM, d.action, d.to); if (d.line) { this.book.said.push(d.line); this.lastSaid = d.line; }
    this.decisions.push({ at: this.clock(), street: STREETS[h.street] || 'river', weak: d.weak, sure: d.sure, tell: d.tell, thought: d.thought, reasoning: d.reasoning, action: act.type || 'fold', amount: act.amount || 0, to: act.to || 0, ms: d.ms, source: d.source, blind: !rep?.visible, asked: line, truth: mine, facing: s.toCall > 0, sent: rep });
    this.send({ t: 'think', on: false }); this.send({ t: 'acted', who: HIM, type: act.type || 'fold', amount: act.amount || 0, to: act.to || 0, allIn: !!act.allIn, stacks: h.stacks, bets: h.bets, pot: h.pot, line: d.line, mood: d.mood, gesture: d.gesture, clip });
    this.send({ t: 'xray', weak: d.weak, sure: d.sure, tell: d.tell, thought: d.thought, reasoning: d.reasoning, ms: d.ms, source: d.source, saw: rep }); await this.sleep(d.line ? Math.max(1300, Math.min(2600, (clip?.sec || 0) * 850)) : 600);
  }

  reveal(h) { this.send({ t: 'reveal', cards: h.hole[HIM].map(name), his: describe([...h.hole[HIM], ...h.board]), yours: describe([...h.hole[YOU], ...h.board]) }); }
  noteTell(t) {
    this.low = Math.min(this.low, this.reader.composure); const hidden = !this.visible(); const h = this.hand; if (!h || h.over) return; const x = { ...t, at: (t.t - this.t0) / 1000, hidden, truth: strength(h.hole[YOU], h.board, 120) }; this.handTells.push(x);
    if (!hidden) { const s = (this.stats.tells[t.id] ||= { id: t.id, label: t.label.replace(/ [+\d].*$/, ''), n: 0 }); s.n++; } this.send({ t: 'tell', id: t.id, label: t.label, hidden });
  }
  // What he may write down: only signals he saw, and only once your cards are face up.
  learn() {
    for (const x of this.handTells) if (!x.hidden && (x.truth >= 0.62 || x.truth <= 0.48)) { const b = (this.book.tells[x.id] ||= { label: x.label.replace(/ [+\d].*$/, ''), strong: 0, weak: 0 }); b[x.truth >= 0.62 ? 'strong' : 'weak']++; }
    const d = this.decisions.filter((q) => q.facing).at(-1) || this.decisions.at(-1); if (d && Math.abs(d.weak - 50) >= 10 && (d.truth >= 0.62 || d.truth <= 0.48)) this.book[(d.weak > 50) === (d.truth <= 0.48) ? 'right' : 'wrong']++;
  }

  async settle(h, before, already, proof) {
    const { winner, how, pot } = h.result; const delta = h.stacks[YOU] - before[YOU]; await this.sleep(how === 'showdown' ? 900 : 500); if (how === 'showdown' && !already) { this.reveal(h); await this.sleep(1500); }
    this.stacks = [...h.stacks]; const handTells = this.handTells.map((x) => ({ ...x })); const showdown = how === 'showdown';
    this.send({ t: 'pot', winner, how, pot, delta, stacks: h.stacks, yours: describe([...h.hole[YOU], ...h.board]), his: describe([...h.hole[HIM], ...h.board]) });
    this.temper = this.temper * 0.75 + (delta > 0 ? Math.min(1, delta / 200) : -Math.min(0.6, -delta / 300)); if (this.sees()) this.stats.composure.push(this.low);
    const last = this.decisions.filter((q) => q.facing).at(-1) || this.decisions.at(-1); const wrong = !!last && ((last.weak >= 60 && last.truth >= 0.66) || (last.weak <= 40 && last.truth <= 0.42)); const fooled = wrong && delta > 0; const mine = strength(h.hole[YOU], h.board);
    const bluffed = !showdown && winner === YOU && mine < 0.5 && ['bet', 'raise'].includes(this.lastPlayer?.type); if (bluffed) this.stats.bluffs++;
    if (fooled || bluffed) { this.stats.fooled++; if (!this.stats.best || pot > this.stats.best.pot) this.stats.best = { pot, weak: last?.weak ?? 50, had: describe([...h.hole[YOU], ...h.board]), bluffed, hand: this.n }; }
    if (showdown) this.learn(); if (wrong && showdown) this.temper += 0.35;
    const summary = winner === -1 ? `You split a pot of ${pot}.` : `${winner === HIM ? 'You won' : 'The player won'} a pot of ${pot}${showdown ? ' at showdown' : winner === HIM ? ' because they folded' : ' because you folded'}. You held ${names(h.hole[HIM])}, board ${names(h.board) || 'never came'}.`;
    const seen = this.handTells.filter((x) => !x.hidden); const ctx = { summary, shown: showdown ? h.hole[YOU] : null, shownMade: showdown ? describe([...h.hole[YOU], ...h.board]) : '', read: last ? `${last.weak}% likely weak, because of ${last.tell}` : '', tells: seen.map((x) => `${x.label}${x.after ? ` (after ${x.after})` : ''}`).slice(-7).join('; '), stack: h.stacks[HIM], theirStack: h.stacks[YOU], won: winner === HIM };
    const big = showdown || pot >= h.bb * 4; let after = null; if (big) { after = await mind.aftermath(ctx, this.book); await this.speak(after); }
    const t0 = this.t0; const series = this.reader.ch.pulse.filter((p) => p[0] >= t0 && p[2] >= 40).map((p) => [Math.round((p[0] - t0) / 100) / 10, Math.round(p[1])]); await this.sleep(700);
    this.send({ t: 'debrief', n: this.n, winner, how, pot, delta, hole: { you: h.hole[YOU].map(name), him: h.hole[HIM].map(name) }, board: h.board.map(name), yours: describe([...h.hole[YOU], ...h.board]), his: describe([...h.hole[HIM], ...h.board]), pulse: series, rest: this.reader.base?.hr ? Math.round(this.reader.base.hr) : null, events: this.events, tells: handTells.map(({ at, id, label, hidden }) => ({ at, id, label, hidden })), decisions: this.decisions.map(({ truth, ...d }) => ({ ...d, held: truth >= 0.66 ? 'strong' : truth <= 0.45 ? 'weak' : 'middling' })), fooled: fooled || bluffed, bluffed, note: after?.note || '', canShow: !showdown && winner === YOU, last: this.stacks.some((s) => s === 0), proof, seconds: Math.round(this.clock()) });
    for (;;) {
      const m = await this.wait('next', 'show'); if (m.t === 'next') break; if (showdown || winner !== YOU || this.shownOnce === this.n) continue; this.shownOnce = this.n; this.learn(); if (bluffed || wrong) this.temper += 0.6;
      const r = await mind.aftermath({ ...ctx, summary: `${summary} Then they chose to turn their cards over to let you see.`, shown: h.hole[YOU], shownMade: describe([...h.hole[YOU], ...h.board]) }, this.book); await this.speak(r); this.send({ t: 'noted', note: r.note });
    }
    this.relight();
  }
  async speak(r) { const clip = await voice.say(r.line, r.mood); if (!this.alive) throw new Error('closed'); if (r.note) this.book.notes.push(r.note); if (r.line) { this.book.said.push(r.line); this.lastSaid = r.line; } this.send({ t: 'say', line: r.line, mood: r.mood, gesture: r.gesture, clip }); }
}
