import { Stage } from './stage.js';
import { Camera } from './camera.js';
import * as snd from './audio.js';
import { debriefHTML, overHTML, esc } from './pages.js';

const $ = (s, r = document) => r.querySelector(s); const app = $('#app'); const stage = window.stage = new Stage($('#room')); const cam = window.cam = new Camera(); const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const S = window.state = { key: {}, seeing: false, turn: null, live: {}, muted: localStorage.muted === '1', xray: false, stacks: [500, 500], broke: 0, hint: '', beats: [], tells: [] };
let ws; const send = window.dbg = (o) => ws?.readyState === 1 && ws.send(JSON.stringify(o)); const on = (window.dbgOn = {}); const say = (t) => { $('#live').textContent = t; };
const view = (v, html) => { document.body.dataset.view = v; app.innerHTML = html; };

function connect() {
  return new Promise((ok) => {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/table`); ws.binaryType = 'arraybuffer';
    ws.onmessage = ({ data }) => { if (typeof data !== 'string') { stage.setFace(new Float32Array(data)); S.faceAt = performance.now(); return; } const m = JSON.parse(data); if (m.t === 'hello') { S.key = m; ok(); } on[m.t]?.(m); };
    ws.onclose = () => { if (S.taken) return; cam.close(); if (S.key.online) return view('title', card('The table is closed', 'You were away for a while, or the connection dropped. Sit down again for a new game.', '<button class="main" data-go="reload">New game</button>')); view('title', card('The table is closed', 'The local server stopped. Start it again with <code>npm start</code>, then reload this page.', '<button class="main" data-go="reload">Reload</button>')); };
  });
}
const card = (h, p, b) => `<section class="sheet narrow"><h2>${h}</h2><p>${p}</p><div class="row">${b}</div></section>`;
on.voice = (m) => { S.key.voice = m; const e = $('#vstate'); if (e) e.textContent = voiceNote(); };
const voiceNote = () => { const v = S.key.voice || {}; return { loading: `His own voice is loading (${v.progress || 0}%). Until then the browser speaks for him.`, ready: 'Neural speech, made on this computer.', failed: 'The neural voice could not load, so the browser speaks for him.', off: 'The browser speaks for him.' }[v.state] || ''; };
on.taken = () => { S.taken = true; cam.close(); view('title', card('The game moved', 'Porcelain is open in another tab.', '<button class="main" data-go="reload">Play here instead</button>')); };
on.fault = (m) => view('title', card('Something broke', esc(m.message), '<button class="main" data-go="reload">Start again</button>'));

// ---------------------------------------------------------------- the way in
cam.onreport = (r) => send({ t: 'camera', ...r });
cam.onlost = () => { cam.close(); send({ t: 'unwatch' }); S.seeing = false; stage.setBusy(false); toast('The camera was disconnected. Ambrose can no longer see you.', 6000); };
function title() {
  document.body.classList.remove('finale');
  S.xray = false; stage.inset = 0; document.body.style.setProperty('--inset', '0px'); stage.resize(); stage.setBusy(false);
  stage.view = 'title'; stage.mend(); stage.selfBox = null;
  if (S.key.online) return view('title', `<main class="title"><h1>Porcelain</h1><p class="lede">Heads-up poker against a man in a porcelain mask.</p><p>At this online table Ambrose can’t see you. He plays the cards and your betting. On your own computer, he also reads your face and pulse through your webcam.</p><div class="row"><button class="main" data-go="unseen">Play now</button><a class="quiet" href="https://github.com/amit-ksh/porcelain#play-it" target="_blank" rel="noopener">Play with your pulse</a></div><p class="fine">No camera, no sign-up. Fireworks AI receives the cards and the betting, and nothing that identifies you.</p></main>`);
  view('title', `<main class="title"><h1>Porcelain</h1><p class="lede">Heads-up poker against a man who can see your pulse.</p><p>Ambrose watches your real face and heartbeat through your webcam, and plays accordingly. Take all of his chips without giving yourself away.</p><div class="row"><button class="main" data-go="consent">Sit down</button><button class="quiet" data-go="unseen">Play without a camera</button></div>${S.key.presage ? '' : '<p class="warn">No Presage key found, so he cannot see you yet. Add PRESAGE_API_KEY to .env and restart.</p>'}${S.key.fireworks ? '' : '<p class="warn">No Fireworks key found, so he plays on simple instinct. Add FIREWORKS_API_KEY to .env and restart.</p>'}</main>`);
}
function consent() {
  view('consent', `<section class="sheet"><h2>Before he looks at you</h2><p>This game reads your body. Here is all of it, in plain words.</p><dl class="terms">
  <div><dt>Your camera</dt><dd>Video goes to the small server on this computer, is measured frame by frame, and is dropped. It is never saved and never leaves this machine. The microphone stays off.</dd></div>
  <div><dt>What is measured</dt><dd>Pulse, pulse rhythm, breathing, skin response, expression, blinks, talking and head movement, using Presage SmartSpectra. Presage is contacted to check the API key.</dd></div>
  <div><dt>What Fireworks AI receives</dt><dd>Text only: numbers such as “pulse 88, resting 72”, the tells you leaked, and the state of the table. Ambrose reasons from these. No video, no name.</dd></div>
  <div><dt>Afterwards</dt><dd>The game keeps nothing. Close the tab and his notes about you are gone. Fireworks handles what it receives under its own privacy policy.</dd></div></dl>
  <label class="tick"><input type="checkbox" id="tele"> Also send Presage anonymous-style performance reports (off by default; no video or readings, but linked to the API key)</label>
  <p class="fine">Only for people who agree to be on camera. This is a game, not a medical device.</p><div class="row"><button class="main" data-go="agree">Agree and turn on the camera</button><button class="quiet" data-go="unseen">Play without a camera</button></div></section>`);
  $('#tele').parentElement.lastChild.textContent = ' Also send Presage performance reports. Off unless you tick it. No video or readings, but they can be linked to the API key.';
}
const HINTS = { kNoFaceFound: 'I can’t find your face. Come into the light.', kMultipleFacesFound: 'One player at a time. Someone else is in the picture.', kFaceNotCentered: 'Move to the middle.', kTooDark: 'More light on your face, please.', kTooBright: 'Too bright. Turn away from the lamp or window.', kChestNotVisible: 'Sit back until your shoulders and chest are in the picture.', kCameraTuning: 'Your camera is settling. One moment.', kFrameRateTooLow: 'Your camera has slowed down. Put a light in front of you.', kExcessiveMotion: 'Hold still.', kFaceTooClose: 'Sit back a little.', kFaceTooFar: 'Come closer.', kFaceTooHigh: 'Your face is too high. Tilt the camera up.', kFaceTooLow: 'Your face is too low. Tilt the camera down.', kFaceNotForward: 'Look straight ahead.' };
on.hint = (m) => { S.hint = m.code === 'kOk' ? '' : HINTS[m.code] || m.text; S.code = m.code; if (document.body.dataset.view === 'play') { const seen = performance.now() - (S.faceAt || 0) < 2500; toast(seen ? '' : S.hint); } };
on.eye = (m) => { if (m.again && cam.stream) { stage.setBusy(true); S.seeing = true; } else { S.seeing = m.on; stage.setBusy(m.on); } if (m.on) { S.metrics = m.metrics; return; } if (m.kind === 'kSustainedLowFrameRate' && document.body.dataset.view === 'cast' && ++S.slow >= 2) { const n = cam.raw; send({ t: 'unwatch' }); S.seeing = false; stage.setBusy(false); return trouble(n && n < 25 ? `Your camera gives ${n} pictures a second, and he needs at least 25. Put a lamp or a window in front of you, not behind you, and try again.` : 'This computer is too busy to read your face. Close other programs, or pause a screen recording, and try again.'); } if (m.again) { toast('Your camera stumbled. Looking again.'); return; } S.eyeError = m; const text = { nokey: 'No Presage key in .env.', kAuthenticationFailed: 'Presage did not accept the API key.', kCreditExhausted: 'The Presage account is out of credits.', kNetworkError: 'Presage could not be reached. Check your connection.', kMetricNotAuthorized: m.message }[m.kind] || m.message; if (document.body.dataset.view === 'cast') trouble(text); else toast(`${text} Ambrose can no longer see you.`); };
const trouble = (t) => { S.casting = 0; cam.close(); view('title', card('He cannot see you', esc(t), '<button class="main" data-go="agree">Try again</button><button class="quiet" data-go="unseen">Play without a camera</button>')); };

async function cast(mode = 'full') {
  const run = S.casting = Date.now(); S.eyeError = null; S.slow = 0; if (!cam.stream) try { await cam.open(); } catch (e) { return trouble(e.name === 'NotAllowedError' ? 'Camera access was blocked. Allow it from the icon in the address bar, then try again.' : 'No working camera was found, or another program is using it.'); }
  stage.view = 'cast'; stage.fill = 0; stage.dots.visible = true; S.live = {}; S.faceAt = 0;
  view('cast', `<section class="cast"><div class="mould" id="mould"></div><div class="caststeps"><h2>Sit for your mask</h2><p id="castmsg" class="big">Finding you.</p><div class="bar"><i id="castbar"></i></div><p class="fine">It learns your resting face, breath and pulse, so that only your own changes count against you.</p><div class="preview" id="preview"></div><div id="castalt"></div></div></section>`);
  $('#preview').append(cam.video); stage.selfBox = $('#mould'); send({ t: 'watch', mode, telemetry: S.telemetry }); let start = 0; const NEED = 22; let chest = 0; let begun = Date.now();
  while (S.casting === run) {
    await pause(150); if (S.casting !== run) return; const msg = $('#castmsg'); if (!msg) return; const face = S.faceAt && performance.now() - S.faceAt < 700; if (S.code === 'kChestNotVisible') chest += 0.15; if (chest > 7 && mode === 'full' && !$('#castalt').innerHTML) $('#castalt').innerHTML = '<button class="quiet" data-go="faceonly">My camera can’t see my chest. Use my face only.</button>';
    if (!face) { if (start && performance.now() - S.faceAt > 2500) { start = 0; } if (!start) stage.fill = 0; msg.textContent = S.hint || (Date.now() - begun > 14000 ? 'Still looking. Check that nothing covers the camera.' : 'Finding you.'); $('#castbar').style.width = 0; continue; }
    if (!start) { start = performance.now(); send({ t: 'calibrate' }); snd.card(); } const sec = (performance.now() - start) / 1000; const pulse = S.live.hr; const share = Math.min(1, sec / NEED); stage.fill = share; $('#castbar').style.width = `${share * 100}%`;
    msg.textContent = S.hint || (share < 1 ? (pulse ? `There you are. Pulse ${pulse}. Rest your face.` : 'Look ahead, breathe normally, rest your face.') : 'Listening for your pulse.');
    if (share >= 1 && S.live.ready && (pulse || mode === 'face' || sec > NEED + 14)) { send({ t: 'calibrated' }); const r = await new Promise((k) => { on.cast = k; }); if (!r.ok) { start = 0; continue; } S.casting = 0; stage.fill = 1; stage.dots.visible = false; snd.bell(); return brief(r.hr || pulse); }
  }
}
function brief(hr) {
  view('cast', `<section class="cast"><div class="mould" id="mould"></div><div class="caststeps"><h2>That is your mask</h2><p class="big">${hr ? `At rest your heart beats ${hr} times a minute. He knows that now.` : 'He has learned your resting face. Your pulse will join in when the camera finds it.'}</p>
  <ul class="aims"><li><b>Win all 500 of his chips.</b> Ordinary no-limit hold’em, one against one.</li><li><b>Hide.</b> Every smile, flinch, held breath or jump in your pulse cracks your mask, and he sees it.</li><li><b>Or lie.</b> He keeps a notebook on what your tells have meant. Teach him the wrong lesson.</li><li><b>Two candles.</b> Snuff one and he can’t see you until the next card.</li></ul><div class="row"><button class="main" data-go="play">Deal</button><button class="quiet" data-go="recast">Sit again</button></div></div></section>`);
  stage.selfBox = $('#mould');
}

// ---------------------------------------------------------------- the table
function play() {
  stage.view = 'play'; stage.mend(); stage.setCandles(S.seeing ? 2 : 0, false); stage.dark = false; S.stacks = [500, 500]; S.tells = []; S.broke = 0; S.sim = null; snd.wake();
  view('play', `<header class="top"><div><span class="mark">Porcelain</span><span id="blinds"></span></div><nav><button id="bx" data-go="xray" aria-pressed="false" title="See what he sees (X)">His view</button><button data-go="mute" id="bm" title="Sound (M)">${S.muted ? 'Sound off' : 'Sound on'}</button><button data-go="menu" title="Rules and options (Esc)">Menu</button></nav></header>
  <div id="speech" class="speech"><p></p><i></i></div>
  <div class="tags"><span id="t-himStack"></span><span id="t-youStack"></span><span id="t-himBet"></span><span id="t-youBet"></span><span id="t-pot"></span></div>
  <aside class="you ${S.seeing ? '' : 'blind'}"><div class="mask" id="mask"></div><div class="vitals">${S.seeing ? '<div class="pulse"><b id="hr">…</b><small id="hrr">finding your pulse</small></div><canvas id="ecg" width="300" height="70"></canvas>' : '<p class="fine">No camera. He plays the cards and the betting only.</p>'}<ol id="tells"></ol></div></aside>
  <p id="made" class="made"></p><div id="toast" class="toast"></div>
  <section id="act" class="act" aria-label="Your move"></section><aside id="xray" class="xray" hidden></aside><div id="over"></div>`);
  stage.selfBox = S.seeing ? $('#mask') : null; acts(); send({ t: 'play' });
}
on.hand = (m) => {
  stage.view = 'play'; document.body.classList.remove('after'); S.h = m; S.tells = []; S.turn = null; $('#over').innerHTML = ''; stage.clearCards(); stage.setChips({ stacks: m.stacks, bets: m.bets, pot: m.pot }); S.stacks = m.stacks; S.bets = m.bets; S.pot = m.pot; stage.youWant *= 0.3; $('#tells').innerHTML = ''; $('#made').textContent = ''; acts(); snd.card(); snd.card(0.1);
  $('#blinds').innerHTML = `Hand ${m.n}<i></i>Blinds ${m.sb}/${m.bb}<i></i>${m.button === 0 ? 'You have the button' : 'He has the button'}`; if (m.n > 1 && m.next === 5) toast(`Blinds go up to ${m.sb}/${m.bb}.`, 4000); breaks();
};
const breaks = () => { stage.him.wantBroken = Math.max(0, Math.min(1, (500 - S.stacks[1]) / 500)) * 0.92; };
on.hole = (m) => { stage.dealHole(m.cards); for (let i = 0; i < 4; i++) snd.card(i * 0.17); setTimeout(() => { if ($('#made')) $('#made').textContent = m.made; }, 1100); say(`Your cards: ${m.made}`); };
on.board = (m) => { stage.board(m.cards); m.cards.forEach((_, i) => snd.card(0.1 + i * 0.2)); S.pot = m.pot; S.bets = [0, 0]; stage.setChips({ stacks: S.stacks, bets: [0, 0], pot: m.pot }); setTimeout(() => { if ($('#made')) $('#made').textContent = m.made; }, 900 + m.cards.length * 200); say(`${m.street}: ${m.cards.join(' ')}. You have ${m.made}`); };
on.turn = (m) => { S.turn = m; S.to = m.minTo; acts(); };
on.acted = (m) => {
  S.stacks = m.stacks; S.bets = m.bets; S.pot = m.pot; stage.setChips(m); if (m.type === 'check') snd.knock(); if (['bet', 'raise', 'call'].includes(m.type)) snd.chips(m.amount); if (m.type === 'fold') { stage.muck(m.who ? 'him' : 'you'); snd.card(); }
  if (m.who === 1) { stage.gesture(m.gesture, m.mood); const what = { fold: 'Ambrose folds', check: 'Ambrose checks', call: `Ambrose calls ${m.amount}`, bet: `Ambrose bets ${m.amount}`, raise: `Ambrose raises to ${m.to}` }[m.type] + (m.allIn ? ', all in' : ''); speech(m.line, m.mood, what, 0, m.clip); say(`${what}. ${m.line || ''}`); }
};
on.think = (m) => { stage.him.think = m.on; if (m.on) { $('#act').dataset.wait = '1'; } };
on.stare = (m) => {
  stage.him.stare = m.on; document.body.classList.toggle('stare', m.on); if (m.on) { snd.stareIn(); speech(m.line, 'cold', '', m.ms, m.clip); say(`Ambrose is watching you. ${m.line}`); } else speech('');
};
on.say = (m) => { if (m.line) { if ($('#speech')) speech(m.line, m.mood, '', 0, m.clip); else snd.play(m.clip) || snd.speak(m.line); } stage.gesture(m.gesture, m.mood); };
on.reveal = (m) => { stage.reveal(m.cards); snd.card(); snd.card(0.2); };
on.pot = (m) => { stage.winPot(m.winner, m.stacks); S.stacks = m.stacks; S.bets = [0, 0]; S.pot = 0; snd.chips(m.pot); const old = stage.him.wantBroken || 0; breaks(); if (stage.him.wantBroken > old + 0.03) setTimeout(() => snd.crack(0.8), 500); S.turn = null; acts(); };
on.candle = (m) => { stage.setCandles(m.left, m.dark); S.candles = m.left; S.dark = m.dark; if (m.dark) { snd.snuff(); toast('Dark. He can’t see you until the next card.', 4500); } else snd.card(); acts(); };
on.tell = (m) => {
  if (!$('#tells')) return; if (!m.hidden) { stage.youWant = Math.min(1, stage.youWant + 0.13); snd.crack(0.45); } const li = document.createElement('li'); li.className = m.hidden ? 'hid' : ''; li.textContent = m.label; const em = document.createElement('em'); em.textContent = m.hidden ? 'in the dark' : 'he saw'; li.append(em); $('#tells').prepend(li); while ($('#tells').children.length > 3) $('#tells').lastChild.remove(); say(`${m.label}, ${em.textContent}`);
};
on.live = (m) => { S.live = m; const hr = $('#hr'); if (!hr) return; hr.textContent = m.hr ?? '…'; const d = m.hr && m.hb ? m.hr - m.hb : 0; $('#hrr').textContent = !m.seen ? 'he has lost you' : m.hr ? (m.hb ? `resting ${m.hb}${d >= 3 ? `, up ${d}` : d <= -3 ? `, down ${-d}` : ''}` : 'learning your rest') : 'finding your pulse'; $('.you').classList.toggle('hot', d >= 6); if (m.c > 85) stage.youWant = Math.max(0, stage.youWant - 0.004); };
on.beat = () => { stage.beatAt = stage.time; S.beats.push(performance.now()); if (S.beats.length > 12) S.beats.shift(); if (document.body.dataset.view === 'play' || document.body.dataset.view === 'cast') snd.heart(stage.him.stare ? 1 : S.live.hb && S.live.hr - S.live.hb >= 6 ? 0.5 : 0.18); };
on.xray = (m) => { S.x = m; xray(); };
on.debrief = (m) => { stage.view = 'after'; document.body.classList.add('after'); S.d = m; S.turn = null; stage.him.think = false; $('#act').innerHTML = ''; $('#over').innerHTML = debriefHTML(m, S.seeing); if (m.fooled) stage.gesture('shake_head', 'rattled'); $('#over [data-go=next]')?.focus({ preventScroll: true }); };
on.noted = (m) => { const b = $('#over [data-go=show]'); if (b) b.outerHTML = `<span class="fine">${m.note ? `He writes: “${esc(m.note)}”` : 'He nods.'}</span>`; };
on.ending = async (m) => { document.body.classList.remove('after'); $('#over').innerHTML = ''; $('#act').innerHTML = ''; stage.view = 'end'; document.body.classList.add('finale'); if (m.won) { stage.him.wantBroken = 1; snd.crack(1); await pause(1800); stage.breakHim(); snd.smash(); } else { stage.youWant = 1; snd.crack(1); await pause(1800); stage.breakSelf(); snd.smash(); } };
on.over = async (m) => { await pause(m.won ? 2600 : 2400); speech(m.line, m.won ? 'rattled' : 'calm', '', 0, m.clip); cam.close(); send({ t: 'unwatch' }); S.seeing = false; stage.setBusy(false); await pause(1500); stage.selfBox = null; view('end', overHTML(m)); snd.bell(m.won); };

let fade; const speechFade = (ms) => { clearTimeout(fade); fade = setTimeout(() => $('#speech')?.classList.remove('on'), ms); };
function speech(line, mood = 'calm', act = '', ms = 0, clip = null) {
  const el = $('#speech'); if (!el) return; if (!line && !act) { el.classList.remove('on'); return; } el.className = `speech on${ms ? ' ask' : ''}`; el.innerHTML = `${act ? `<b>${esc(act)}</b>` : ''}<p>${line ? esc(line) : ''}</p>${ms ? `<i style="animation-duration:${ms}ms"></i><small>He is watching. Hold your face.</small>` : ''}`; if (line) { stage.him.speak = (!S.muted && snd.play(clip)) || snd.speak(line, mood); } if (!ms) speechFade(Math.max(4200, (line || '').length * 95));
}
let tt; function toast(t, ms = 3500) { const e = $('#toast'); if (!e) return; clearTimeout(tt); e.textContent = t; e.classList.toggle('on', !!t); if (t) tt = setTimeout(() => e.classList.remove('on'), ms); }

function acts() {
  const el = $('#act'); if (!el) return; const t = S.turn; const canSnuff = S.seeing && !S.dark && (S.candles ?? 2) > 0 && S.h; const candle = S.seeing ? `<button class="candle" data-go="snuff" ${canSnuff && t ? '' : 'disabled'} title="He can’t see you until the next card (S)">${S.dark ? 'He can’t see you' : `Snuff a candle <span>${S.candles ?? 2} left</span>`}</button>` : ''; delete el.dataset.wait;
  if (!t) { el.innerHTML = `${candle}<p class="wait"></p>`; return; } const can = t.canRaise; const only = t.minTo >= t.maxTo; const verb = t.toCall || t.bet ? 'Raise to' : 'Bet';
  el.innerHTML = `${candle}${can && !only ? `<div class="size"><div class="presets">${[['Half pot', 0.5], ['Pot', 1], ['All in', 9]].map(([n, f]) => `<button data-size="${f}">${n}</button>`).join('')}</div><input id="amt" type="range" min="${t.minTo}" max="${t.maxTo}" value="${S.to}" step="1" aria-label="Bet size"></div>` : ''}<div class="moves">${t.canCheck ? '' : '<button data-act="fold">Fold</button>'}<button data-act="${t.canCheck ? 'check' : 'call'}" class="mid">${t.canCheck ? 'Check' : `Call <b>${t.toCall}</b>`}</button>${can ? `<button data-act="raise" class="main">${only ? 'All in' : verb} <b id="to">${only ? t.maxTo : S.to}</b></button>` : ''}</div>`;
}
const setTo = (v) => { const t = S.turn; if (!t) return; S.to = Math.round(Math.max(t.minTo, Math.min(t.maxTo, v))); if ($('#amt')) { $('#amt').value = S.to; $('#amt').style.setProperty('--p', `${((S.to - t.minTo) / Math.max(1, t.maxTo - t.minTo)) * 100}%`); } if ($('#to')) $('#to').textContent = S.to; };
const act = (type) => { if (!S.turn) return; const t = S.turn; if (type === 'fold' && t.canCheck) type = 'check'; if (type === 'raise' && !t.canRaise) return; S.turn = null; send({ t: 'act', type, to: t.minTo >= t.maxTo ? t.maxTo : S.to }); acts(); speechFade(200); };
const xray = () => {
  const el = $('#xray'); if (!el) return; el.hidden = !S.xray; const inset = S.xray && innerWidth > 1000 ? 370 : 0; if (inset !== (stage.inset || 0)) { stage.inset = inset; document.body.style.setProperty('--inset', `${inset}px`); stage.resize(); } $('#bx').setAttribute('aria-pressed', S.xray); if (!S.xray) return; const x = S.x; const r = x?.saw;
  el.innerHTML = `<h3>His view</h3><p class="fine">Spoils the game. Good for demos.</p>${x ? `<p class="read">${x.weak}% sure you are weak<small>trusts it ${x.sure}%</small></p><p class="q">“${esc(x.thought)}”</p><h4>What the camera told him</h4><pre>${esc(r ? JSON.stringify(r, (k, v) => (k === 'moments' ? undefined : v), 1).replace(/[{}"]/g, '').replace(/,\n/g, '\n').trim() : 'Nothing. He is playing blind.')}</pre>${r?.moments?.length ? `<h4>How each moment landed</h4><ul>${r.moments.map((k) => `<li>${esc(k.moment)}<em>pulse ${k.pulse_change}${k.tells.length ? `, ${esc(k.tells.join(', ').toLowerCase())}` : ''}</em></li>`).join('')}</ul>` : ''}<h4>His reasoning${x.ms ? `, ${(x.ms / 1000).toFixed(1)}s on Fireworks` : ''}</h4><div class="why">${esc(x.reasoning || 'No written reasoning for this one.')}</div>` : '<p>Waiting for his first decision.</p>'}`;
};
const MENU = `<section class="sheet menu" role="dialog" aria-label="Menu"><h2>Menu</h2><h3>Hands, best first</h3><p>Straight flush, four of a kind, full house, flush, straight, three of a kind, two pair, a pair, high card.</p><h3>How a hand goes</h3><p>You each get two cards. Five shared cards arrive in three steps: three, one, one. Bet, check or fold at each step. Best five cards win, or the other player folding.</p><h3>Fair play</h3><p>The deck is shuffled and sealed with a fingerprint before each hand, and opened afterwards so you can check it. Ambrose is never told your cards until they are face up.</p><h3>His voice</h3><div class="voices">${[['M5', 'Low, slow'], ['M2', 'Deepest'], ['M3', 'Even'], ['M4', 'Lighter'], ['M1', 'Youngest'], ['browser', 'Browser']].map(([id, n]) => `<button data-voice="${id}">${n}</button>`).join('')}</div><p class="fine" id="vstate"></p><h3>Keys</h3><p><kbd>F</kbd> fold, <kbd>C</kbd> check or call, <kbd>R</kbd> bet or raise, <kbd>←</kbd> <kbd>→</kbd> size, <kbd>S</kbd> snuff a candle, <kbd>Space</kbd> next hand, <kbd>X</kbd> his view, <kbd>M</kbd> sound</p><div class="row"><button class="main" data-go="resume">Back to the table</button><button class="quiet" data-go="quit">Leave the game</button></div></section>`;

const $$voices = (v) => document.querySelectorAll('[data-voice]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.voice === v));
async function verify(b) { const { deck, salt, seal } = S.d.proof; const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${deck.join(',')}`)); const x = [...new Uint8Array(h)].map((v) => v.toString(16).padStart(2, '0')).join(''); b.textContent = x === seal && seal === S.h.seal ? 'Checked: the deck matches the seal from before the deal' : 'The seal does not match'; }
const go = {
  consent, reload: () => location.reload(), title, agree() { S.telemetry = $('#tele')?.checked ?? S.telemetry ?? false; snd.wake(); cast(); }, faceonly: () => cast('face'), recast: () => cast(), unseen() { snd.wake(); S.casting = 0; cam.close(); send({ t: 'unwatch' }); S.seeing = false; play(); }, play,
  snuff: () => S.turn && send({ t: 'snuff' }), next: () => { if (S.d) { S.d = null; $('#over').innerHTML = ''; snd.hush(); send({ t: 'next' }); } }, show: (b) => { b.disabled = true; stage.cards.you.forEach((c, i) => stage.release(c) || stage.move(c, stage.cards.board[0]?.position.clone().set((i - 0.5) * 1.06, 0.06, 1.5) ?? c.position, [-Math.PI / 2, 0, 0], 0.6)); send({ t: 'show' }); }, verify,
  xray() { S.xray = !S.xray; xray(); }, mute() { S.muted = !S.muted; localStorage.muted = S.muted ? '1' : '0'; snd.mute(S.muted); if (S.muted) snd.hush(); const b = $('#bm'); if (b) b.textContent = S.muted ? 'Sound off' : 'Sound on'; },
  menu() { if ($('.menu')) return go.resume(); $('#over').insertAdjacentHTML('beforeend', MENU); $('#vstate').textContent = voiceNote(); const v = localStorage.voice || S.key.voice?.pick; $$voices(v); $('.menu .main').focus(); }, resume: () => $('.menu')?.remove(), quit() { document.body.classList.remove('after'); send({ t: 'leave' }); send({ t: 'unwatch' }); cam.close(); S.seeing = false; S.d = null; snd.hush(); stage.clearCards(); stage.him.stare = false; document.body.classList.remove('stare'); stage.setCandles(2, false); title(); }, again() { S.seeing = false; stage.setCandles(2, false); stage.mend(); stage.clearCards(); title(); },
};
document.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || b.disabled) return; if (b.dataset.act) act(b.dataset.act); else if (b.dataset.voice) { localStorage.voice = b.dataset.voice; $$voices(b.dataset.voice); send({ t: 'voice', pick: b.dataset.voice, test: true }); } else if (b.dataset.size) { const t = S.turn; const f = +b.dataset.size; setTo(f > 5 ? t.maxTo : t.bet + t.toCall + (t.pot + t.toCall) * f); } else if (b.dataset.go) go[b.dataset.go]?.(b); });
document.addEventListener('input', (e) => { if (e.target.id === 'amt') setTo(+e.target.value); });
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || document.body.dataset.view !== 'play') return; const k = e.key.toLowerCase(); if (k === 'escape') return go.menu(); if ($('.menu')) return; if (k === 'x') return go.xray(); if (k === 'm') return go.mute();
  if (S.d && (k === ' ' || k === 'enter')) { if (e.target.closest?.('summary, button:not([data-go=next])')) return; e.preventDefault(); return go.next(); } if (!S.turn) return; const st = Math.max(5, S.h.bb / 2); if (k === 'f') act('fold'); if (k === 'c') act('check' && S.turn.canCheck ? 'check' : 'call'); if (k === 'r') act('raise'); if (k === 's') go.snuff(); if (k.startsWith('arrow') && e.target.id !== 'amt') { e.preventDefault(); setTo(S.to + (k === 'arrowright' || k === 'arrowup' ? st : -st)); }
});

// ---------------------------------------------------------------- every frame
let tk = 0; stage.onFrame = () => {
  stage.him.loud = snd.loudness();
  if (document.body.dataset.view !== 'play') return; if (++tk % 2) return; const vals = { himStack: S.stacks?.[1], youStack: S.stacks?.[0], himBet: S.bets?.[1], youBet: S.bets?.[0], pot: S.pot ? S.pot - (S.bets?.[0] || 0) - (S.bets?.[1] || 0) : 0 };
  for (const k in vals) { const e = $(`#t-${k}`); if (!e) return; const v = vals[k]; const show = v > 0 && !stage.him.stare; e.style.opacity = show ? 1 : 0; if (show) { const [x, y] = stage.spot(k); e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,0)`; const t = k === 'pot' ? `Pot ${v}` : String(v); if (e.textContent !== t) e.textContent = t; } }
  const c = $('#ecg'); if (c && tk % 4 === 0) { const x = c.getContext('2d'); x.clearRect(0, 0, 300, 70); x.beginPath(); const now = performance.now(); for (let i = 0; i <= 300; i += 2) { const t = now - (300 - i) * 13; let y = 48; for (const b of S.beats) { const d = (t - b) / 1000; if (d > -0.05 && d < 0.5) y -= 34 * Math.exp(-(((d - 0.03) / 0.028) ** 2)) - 13 * Math.exp(-(((d - 0.09) / 0.03) ** 2)) + 9 * Math.exp(-(((d - 0.24) / 0.06) ** 2)); } x[i ? 'lineTo' : 'moveTo'](i, y); } x.strokeStyle = $('.you').classList.contains('hot') ? '#d98f3a' : '#a9b8ee'; x.lineWidth = 2; x.stroke(); }
};
snd.mute(S.muted); await stage.init(); await connect(); if (localStorage.voice) send({ t: 'voice', pick: localStorage.voice }); title();
