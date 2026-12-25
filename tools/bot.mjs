// Dev: a careless player with no camera, to run whole matches against the real server.
import WebSocket from 'ws';
const ws = new WebSocket(`ws://127.0.0.1:${process.env.PORT || 4646}/table`, { origin: 'http://localhost' }); const max = Number(process.argv[2] || 3); let n = 0;
ws.on('open', () => ws.send('{"t":"play"}'));
ws.on('message', (d, bin) => { if (bin) return; const m = JSON.parse(d); const { t } = m; if (['live', 'think', 'xray'].includes(t)) return; if (t !== 'debrief') console.log(JSON.stringify(m).slice(0, 330)); else { console.log('DEBRIEF', m.delta, m.fooled ? 'FOOLED' : '', m.note, m.decisions.map((x) => `[${x.street} ${x.weak}% ${x.action} ${x.ms}ms ${x.source}] ${x.thought}`).join(' | ')); }
  if (t === 'turn') { const r = Math.random(); setTimeout(() => ws.send(JSON.stringify({ t: 'act', type: r < 0.1 && m.toCall ? 'fold' : r < 0.65 ? 'call' : 'raise', to: m.minTo + Math.random() * m.pot })), 100); }
  if (t === 'debrief') { if (m.canShow) ws.send('{"t":"show"}'); setTimeout(() => { if (++n >= max) process.exit(0); ws.send('{"t":"next"}'); }, 1800); } if (t === 'over' || t === 'fault') process.exit(0); });
