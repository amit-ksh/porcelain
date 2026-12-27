// Ambrose's mind. Every action he takes is reasoned by a Fireworks model from the
// table and the player's live SmartSpectra signals. The code around it only checks
// that the move is legal, and steps in if the network fails.
//
// He is never told the player's cards. They are not in any prompt until a showdown
// has turned them face up.
import { names } from './poker.mjs';

const BASE = process.env.FIREWORKS_BASE_URL || 'https://api.fireworks.ai/inference/v1';
const THINK = () => process.env.FIREWORKS_MODEL || 'accounts/fireworks/routers/deepseek-v4p1-flash-1214-ultrafast';
const TALK = () => process.env.FIREWORKS_TALK_MODEL || 'accounts/fireworks/routers/deepseek-v4p1-flash-1214-ultrafast';
export const hasKey = () => !!(process.env.FIREWORKS_API_KEY || '').trim();

export const GESTURES = ['stare', 'lean_in', 'lean_back', 'tilt_head', 'tap_fingers', 'look_at_cards', 'look_at_chips', 'nod', 'shake_head', 'chuckle', 'sigh'];
export const MOODS = ['calm', 'amused', 'curious', 'suspicious', 'irritated', 'rattled', 'cold', 'pleased'];

// The hosted table puts a daily limit here. At home there is none.
export const gate = { allow: async () => true };

async function ask({ model, system, user, effort, max, ms, temperature = 0.7 }) {
  if (!(await gate.allow())) throw new Error('daily limit reached');
  const t0 = Date.now(); const res = await fetch(`${BASE}/chat/completions`, {
    method: 'POST', signal: AbortSignal.timeout(ms), headers: { authorization: `Bearer ${process.env.FIREWORKS_API_KEY.trim()}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model, temperature, max_tokens: max, reasoning_effort: effort, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
  });
  if (!res.ok) throw new Error(`Fireworks ${res.status}: ${(await res.text()).slice(0, 160)}`);
  const m = (await res.json()).choices?.[0]; const text = m?.message?.content || ''; const a = text.indexOf('{'); const b = text.lastIndexOf('}'); if (a < 0 || b < a) throw new Error(`no answer (${m?.finish_reason})`);
  return { ...JSON.parse(text.slice(a, b + 1)), reasoning: m.message.reasoning_content || '', ms: Date.now() - t0 };
}

const WHO = `You are Ambrose, who has played heads-up no-limit hold'em for thirty years behind a white porcelain Pierrot mask. You take the game seriously and you read people for a living. You are courteous, dry, observant, a little vain, and human: you get curious, pleased, annoyed, and now and then rattled when someone fools you. You speak in short, plain, natural sentences, the way a person talks across a table. Never use poker slang or jargon (no "donk", "barrel", "villain", "c-bet", "value"). Never sound like an assistant, never explain poker theory aloud, no pet names, no emoji, no stage directions. You do not know the player's name or gender: privately call them "they", aloud say "you". Never write he, him, his, she, her, "a man" or "a woman" about the player.`;

const HOW = `HOW YOU DECIDE
You win by working out which of two worlds you are in: the player has a hand they like (VALUE), or they do not (WEAK). The table maths gives your winning chance in each world. The player's body tells you which world is likelier. Put them together, compare with the price, then act.

READING THE BODY (all numbers are against this person's own resting level)
- A pulse rise, faster breath or skin response means arousal. It comes with big hands AND big bluffs. On its own it says "this matters to them", not which. Look at when it began: a jump as cards landed suggests the cards helped or hurt; a jump only after they bet, or when you questioned them, leans to a bluff.
- Held breath, freezing, pressed lips, a blinking stop or a forced steady stare lean to a bluff. Loose movement, normal breathing and a smile that slips out lean to a real hand.
- Fear, disgust or sadness as cards land lean to a miss.
- Very calm after a big bet leans slightly to strength, or to a disciplined player.
- Expression readings are noisy, especially while they talk. Several signals together matter; one does not. If signals are missing, say so to yourself and lean on the betting.
- YOUR NOTEBOOK beats all of the general advice above. If this person's pulse has jumped with strong hands before, trust that. Remember they may be acting to mislead you, and that a tell which has already fooled you deserves suspicion.

PLAYING WELL
- Bet and raise your good hands for value; do not slow-play every time. Bluff sometimes, mostly when the body in front of you says they are weak. Fold when beaten. Never fold when checking is free.
- Heads-up ranges are wide: before the flop most hands are playable, and folding the button is for the worst third only.
- Do not let hands drift by: if you have been checked to twice, bet at least half the time.
- Use the mixing number to vary close decisions so you cannot be predicted.
- Sensible sizes: 40% to 100% of the pot, raises to about 2.5x to 3x. All-in only when it makes sense.`;

export function situation(s) {
  const need = s.toCall ? Math.round((s.toCall / (s.pot + s.toCall)) * 100) : 0;
  return `YOUR CARDS: ${names(s.hole)} (${s.made})
BOARD: ${s.board.length ? names(s.board) : 'none yet'} (${s.street})
POT ${s.pot}. Your stack ${s.stack}. Player's stack ${s.theirStack}. Blinds ${s.sb}/${s.bb}. You are ${s.button ? 'on the button' : 'in the big blind'}.
THIS HAND SO FAR: ${s.history || 'nothing yet'}
${s.toCall ? `TO CALL: ${s.toCall}. You need to win ${need}% of the time to break even on a call.` : 'You can check for free.'}
LEGAL: ${[s.toCall ? 'fold' : 'check', s.toCall ? 'call' : null, s.canRaise ? `raise (total bet this street "to" between ${s.minTo} and ${s.maxTo})` : null].filter(Boolean).join(', ')}
TABLE MATHS: you win ${pc(s.odds.ahead)} against any two cards, ${pc(s.odds.value)} if they have a hand they like, ${pc(s.odds.bluff)} if they are weak.
MIXING NUMBER: ${s.mix} of 100${s.temper ? `\nYOUR STATE OF MIND: ${s.temper}` : ''}`;
}
const pc = (x) => `${Math.round(x * 100)}%`;
const body = (r) => (r ? JSON.stringify(r) : 'You cannot see them at all right now: the candle is out, or there is no camera. Decide from the betting alone, and do not mention their body.');
export const notebook = (b) => {
  const lines = Object.entries(b.tells).filter(([, v]) => v.strong + v.weak > 0).sort((a, c) => c[1].strong + c[1].weak - a[1].strong - a[1].weak).slice(0, 8).map(([, v]) => `- ${v.label}: with a real hand ${v.strong}x, when weak ${v.weak}x`);
  return `${lines.length ? `Seen at showdowns:\n${lines.join('\n')}` : 'No showdowns yet, so nothing proven about this person.'}${b.notes.length ? `\nYour own notes:\n${b.notes.slice(-7).map((n) => `- ${n}`).join('\n')}` : ''}\nYou have read them right ${b.right}x and wrong ${b.wrong}x.`;
};

// ---------------------------------------------------------------- the decision
export async function decide(s, report, book, probe) {
  const user = `${situation(s)}

THE PLAYER'S BODY, LIVE FROM THE CAMERA:
${body(report)}
${probe ? `\nYou just looked at them and said: "${probe}". The last moment above, "you questioned them", is how they took it.` : ''}
YOUR NOTEBOOK ON THIS PERSON
${notebook(book)}

LATELY YOU SAID (do not repeat yourself): ${book.said.slice(-6).map((x) => `"${x}"`).join(' ') || 'nothing'}

Think it through briefly, weighing the signals against the betting. Then reply with only this JSON:
{"weak": 0-100 how likely it is that they are weak, "sure": 0-100 how much you trust this read, "tell": "the one signal or bet that moved you most, max 9 words", "thought": "your private thought, first person, max 32 words, naming what you saw. Call the player \"they\", never he or she", "action": "fold|check|call|raise", "to": number or 0, "line": "what you say aloud as you act, max 14 words. Leave it empty for routine checks and calls; silence is powerful. You may mention something you noticed in them, or needle them. Never reveal your cards or your true read. You may lie.", "mood": "${MOODS.join('|')}", "gesture": "${GESTURES.join('|')}"}`;
  const system = `${WHO}\n\n${HOW}`;
  if (hasKey()) {
    try { return clean(await ask({ model: THINK(), system, user, effort: 'low', max: 2600, ms: 9000 }), s, 'fireworks'); } catch (e) { console.warn('[mind] reasoning failed, asking again quickly:', e.message); }
    try { return clean(await ask({ model: TALK(), system, user, effort: 'none', max: 400, ms: 5000 }), s, 'fireworks-quick'); } catch (e) { console.warn('[mind] falling back to instinct:', e.message); }
  }
  return clean(instinct(s, report, book), s, 'instinct');
}

const num = (x, d, a = 0, b = 100) => (Number.isFinite(+x) ? Math.max(a, Math.min(b, Math.round(+x))) : d);
const say = (x, words) => { const t = String(x ?? '').replace(/[“”"*]/g, '').replace(/\ba (wo)?man\b/g, 'someone').replace(/\s+/g, ' ').trim(); return t.split(' ').slice(0, words).join(' '); };
export function clean(a, s, source) {
  let action = String(a.action || '').toLowerCase().trim(); if (action === 'bet' || action === 'all-in' || action === 'allin') { if (action !== 'bet') a.to = s.maxTo; action = 'raise'; }
  if (!['fold', 'check', 'call', 'raise'].includes(action)) action = s.toCall ? 'fold' : 'check';
  if (action === 'raise' && !s.canRaise) action = s.toCall ? 'call' : 'check';
  if (s.toCall === 0 && (action === 'fold' || action === 'call')) action = 'check'; if (s.toCall > 0 && action === 'check') action = 'fold';
  // Slips of the pen only: nobody folds a hand that wins even against their good ones.
  let corrected = false; if (action === 'fold' && s.odds.value > s.toCall / (s.pot + s.toCall) + 0.12) { action = 'call'; corrected = true; }
  const to = action === 'raise' ? num(a.to, Math.round(s.minTo + s.pot * 0.6), s.minTo, s.maxTo) : 0;
  return { action, to, weak: num(a.weak, 50), sure: num(a.sure, 30), tell: say(a.tell, 14), thought: say(a.thought, 45), line: say(a.line, 20), mood: MOODS.includes(a.mood) ? a.mood : 'calm', gesture: GESTURES.includes(a.gesture) ? a.gesture : 'look_at_cards', reasoning: String(a.reasoning || '').slice(0, 6000), ms: a.ms || 0, source, corrected };
}

// ---------------------------------------------------------------- talk
const talk = async (user, fallback, max = 160) => { if (!hasKey()) return fallback; try { return { ...fallback, ...(await ask({ model: TALK(), system: WHO, user, effort: 'none', max, ms: 3500, temperature: 0.9 })) }; } catch (e) { console.warn('[mind] talk failed:', e.message); return fallback; } };

const PROBES = ['Tell me something. Do you like your hand?', 'That was quick. Were you waiting for me?', 'Look at me a moment.', 'You want me to call. Or you want me to think so.', 'How long have you been holding that breath?', 'Would you show me, if I folded?'];
// Said before he decides, to see what it does to the player.
export async function probe(s, report, book) {
  const r = await talk(`The player just made this move: ${s.last}. Pot ${s.pot}, board ${s.board.length ? names(s.board) : 'none yet'}.
What you can see of them: ${body(report)}
Lately you said: ${book.said.slice(-6).map((x) => `"${x}"`).join(' ') || 'nothing'}
Before deciding, you will watch their face for five seconds. Say one short thing to provoke a reaction: a question, an observation about something you can actually see in the data above, or a small lie. Max 13 words. Fresh, specific, unsettling but polite. Do not reveal your cards.
Reply with only {"line": "..."}`, { line: PROBES[Math.floor(Math.random() * PROBES.length)] }, 60);
  return say(r.line, 18);
}

// After a hand: how he takes it, and what he writes down about you.
export async function aftermath(h, book) {
  const r = await talk(`The hand is over. ${h.summary}
${h.shown ? `At showdown the player turned over ${names(h.shown)} (${h.shownMade}).` : 'The player\'s cards were never shown, so you do not know what they had.'}
Your last read: ${h.read || 'none'}
Their signals during the hand: ${h.tells || 'nothing you could see'}
Your chips are now ${h.stack}, theirs ${h.theirStack}.
Lately you said: ${book.said.slice(-5).map((x) => `"${x}"`).join(' ') || 'nothing'}
React like a person would, then make a private note about this player for next time. The note must link a signal or habit to what they really had, if you found out. Call them "they". Name hands exactly as described above. If you learned nothing, leave it empty.
Reply with only {"line": "said aloud, max 14 words", "note": "max 16 words or empty", "mood": "${MOODS.join('|')}", "gesture": "${GESTURES.join('|')}"}`,
  { line: h.won ? 'Thank you.' : 'Well played.', note: '', mood: h.won ? 'pleased' : 'irritated', gesture: h.won ? 'nod' : 'sigh' }, 140);
  return { line: say(r.line, 20), note: say(r.note, 24), mood: MOODS.includes(r.mood) ? r.mood : 'calm', gesture: GESTURES.includes(r.gesture) ? r.gesture : 'nod' };
}

// The last page of the notebook, written when the match ends.
export async function farewell(m, book) {
  const r = await talk(`The match is over after ${m.hands} hands. ${m.won ? 'You lost everything and your mask has shattered.' : 'You took all of their chips.'}
${notebook(book)}
Most common signals from them tonight: ${m.common || 'very little; they were hard to see'}
Write to the player directly. Reply with only {"line": "your parting words aloud, max 16 words", "portrait": "a frank, warm two-sentence portrait of how they play and what gives them away, max 45 words", "advice": "one practical thing that would make them harder to read, max 18 words"}`,
  { line: m.won ? 'You kept your face. I did not keep mine.' : 'Come back when your heart is quieter.', portrait: 'You play a braver game than your face does.', advice: 'Breathe out slowly before you bet, every time.' }, 220);
  return { line: say(r.line, 24), portrait: say(r.portrait, 60), advice: say(r.advice, 26) };
}

// ---------------------------------------------------------------- no network
// A plain stand-in so the table never freezes. Same inputs, simple arithmetic.
const LEAN = { breath_hold: 10, freeze: 8, lip_press: 7, stare: 6, fear: 14, disgust: 9, sadness: 9, blink_burst: 6, look_away: 5, smile: -16, contempt: -6, pulse_up: 3, skin: 2 };
export function instinct(s, report, book) {
  let weak = s.toCall ? 44 : 56; let why = 'the betting';
  if (report?.visible) for (const t of s.tells || []) { const k = book.tells[t.id]; const n = k ? k.strong + k.weak : 0; const learned = n ? ((k.weak - k.strong) / (n + 1)) * 22 : 0; const d = (LEAN[t.id] || 0) * (n ? 0.4 : 1) + learned; if (Math.abs(d) > 6) why = t.label; weak += d; }
  weak = Math.max(8, Math.min(92, weak)); const win = (s.odds.bluff * weak + s.odds.value * (100 - weak)) / 100; const need = s.toCall / (s.pot + s.toCall || 1); let action; let to = 0; const pot = (f) => s.toCall + s.pot * f;
  if (win > 0.68 || (win > 0.55 && s.mix < 45)) { action = 'raise'; to = (s.maxTo ? Math.min(s.maxTo, s.minTo + pot(0.4)) : 0); } else if (s.toCall === 0) { action = weak > 62 && s.mix < 40 ? 'raise' : 'check'; to = s.minTo + s.pot * 0.3; } else action = win > need + 0.03 ? 'call' : 'fold';
  return { weak, sure: 40, tell: why, thought: `I make it ${Math.round(weak)}% that they are weak, going by ${why}.`, action, to, line: '', mood: 'calm', gesture: 'look_at_cards' };
}
