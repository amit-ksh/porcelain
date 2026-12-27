// The hosted table, on Cloudflare. There is no camera here: the SmartSpectra SDK is native
// software and runs on the player's own computer, so online Ambrose plays the cards and the
// betting only. Each visitor gets a private table in its own Durable Object.
import { DurableObject } from 'cloudflare:workers';
import { AsyncLocalStorage } from 'node:async_hooks';
import { Match } from '../server/match.mjs';
import { Reader } from '../server/signals.mjs';
import { gate, hasKey } from '../server/mind.mjs';

const PER_DAY = 2000; const PER_VISITOR = 200; // AI calls. Past either limit he plays on simple rules.
const IDLE_MS = 10 * 60 * 1000; const OPEN = new Set(['play', 'leave', 'voice', 'act', 'next', 'show', 'snuff']);
const visitor = new AsyncLocalStorage();
gate.allow = async () => { const v = visitor.getStore(); if (!v) return false; try { return await v.meter.take(v.who); } catch (e) { console.warn('[meter]', e.message); return false; } };

// Counts today's AI calls. It holds a one-way code for each visitor, wiped every day, never an address.
export class Meter extends DurableObject {
  async take(who) {
    const day = new Date().toISOString().slice(0, 10); if ((await this.ctx.storage.get('day')) !== day) { await this.ctx.storage.deleteAll(); await this.ctx.storage.put({ day, salt: crypto.randomUUID() }); }
    const salt = await this.ctx.storage.get('salt'); const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}|${who}`)); const key = `v:${[...new Uint8Array(h)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('')}`;
    const all = (await this.ctx.storage.get('all')) || 0; const mine = (await this.ctx.storage.get(key)) || 0; if (all >= PER_DAY || mine >= PER_VISITOR) return false;
    await this.ctx.storage.put({ all: all + 1, [key]: mine + 1 }); return true;
  }
}

export class Table extends DurableObject {
  constructor(ctx, env) { super(ctx, env); if (env.FIREWORKS_API_KEY) process.env.FIREWORKS_API_KEY = env.FIREWORKS_API_KEY; }
  async fetch(req) {
    const { 0: client, 1: ws } = new WebSocketPair(); ws.accept(); const send = (o) => { try { ws.send(JSON.stringify(o)); } catch { /* gone */ } };
    const store = { who: req.headers.get('cf-connecting-ip') || 'unknown', meter: this.env.METER.get(this.env.METER.idFromName('all')) }; let match = null; let idle;
    const stop = () => { clearTimeout(idle); match?.close(); match = null; }; const awake = () => { clearTimeout(idle); idle = setTimeout(() => { stop(); try { ws.close(1000, 'idle'); } catch { /* gone */ } }, IDLE_MS); };
    ws.addEventListener('message', ({ data }) => {
      if (typeof data !== 'string' || data.length > 500) return; let m; try { m = JSON.parse(data); } catch { return; } if (!OPEN.has(m?.t)) return; awake();
      if (m.t === 'play') { match?.close(); match = new Match({ send, reader: new Reader(), sees: () => false }); visitor.run(store, () => match.run()); } else if (m.t === 'leave') { match?.close(); match = null; }
      else if (m.t === 'voice') { if (m.test) send({ t: 'say', line: 'Good evening. Shall we play?', mood: 'calm', gesture: 'nod' }); } else match?.input(m);
    });
    ws.addEventListener('close', stop); ws.addEventListener('error', stop); awake(); send({ t: 'hello', online: true, presage: false, fireworks: hasKey(), voice: { state: 'off', pick: 'browser' } });
    return new Response(null, { status: 101, webSocket: client });
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url); if (url.pathname !== '/table') return env.ASSETS.fetch(req);
    if (req.headers.get('upgrade') !== 'websocket') return new Response('This address is for the game itself.', { status: 426 });
    let from = ''; try { from = new URL(req.headers.get('origin')).host; } catch { /* none */ } if (from !== url.host) return new Response('Not allowed', { status: 403 });
    return env.TABLE.get(env.TABLE.newUniqueId()).fetch(req);
  },
};
