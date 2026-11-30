// Talks to the shared database (Firebase Realtime Database REST API) so that
// separate browsers share one solar system. It only carries news: each world
// publishes a summary of its people and receives messages addressed to it.
// All decisions about what that news means are made by the simulation.
//
// Layout under /cradle:
//   worlds/<i>         { claim: {owner, at}, civName, tier, year, levels, ..., lastSeen }
//   events/<i>/<id>    messages addressed to world i (signals, visits, replies...)
import { CRADLE_DB_URL } from '../config.js';
import { CRADLE_WORLDS } from '../sim/cradle.js';

const STALE_MS = 1000 * 60 * 60 * 24 * 30;   // a world unopened for 30 days may be given to someone new
const TS = { '.sv': 'timestamp' };

export class CradleNet {
  constructor() {
    this.url = (localStorage.getItem('civsim-db') || CRADLE_DB_URL || '').replace(/\/+$/, '');
    this.enabled = !!this.url;
    this.clientId = localStorage.getItem('civsim-client') || (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
    localStorage.setItem('civsim-client', this.clientId);
    this.status = this.enabled ? 'connecting' : 'alone';
    this.worlds = {};
    this.lastSync = 0;
  }

  async req(method, path, body) {
    const r = await fetch(`${this.url}/cradle/${path}.json`, {
      method, body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!r.ok) throw new Error(`${method} ${path}: ${r.status}`);
    return r.json();
  }

  // Find this browser a world of its own in the Cradle.
  async claimWorld() {
    const fallback = { planet: Math.floor(Math.random() * CRADLE_WORLDS), online: false };
    if (!this.enabled) return fallback;
    try {
      const worlds = (await this.req('GET', 'worlds')) || {};
      const now = Date.now();
      const free = [], stale = [];
      for (let i = 0; i < CRADLE_WORLDS; i++) {
        const w = worlds[i];
        if (!w || !w.claim) free.push(i);
        else if (w.claim.owner === this.clientId) return { planet: i, online: true };
        else if (now - (w.lastSeen || w.claim.at || 0) > STALE_MS || w.extinct) stale.push([w.lastSeen || 0, i]);
      }
      stale.sort((a, b) => a[0] - b[0]);
      const order = [...free.sort(() => Math.random() - 0.5), ...stale.map((s) => s[1])];
      for (const i of order.slice(0, 4)) {
        await this.req('PUT', `worlds/${i}`, { claim: { owner: this.clientId, at: TS } });
        await new Promise((r) => setTimeout(r, 1200));
        const c = await this.req('GET', `worlds/${i}/claim`);
        if (c && c.owner === this.clientId) { await this.req('DELETE', `events/${i}`); this.status = 'online'; return { planet: i, online: true }; }
      }
      // every world is taken and in use: watch alone on a random one
      this.status = 'full';
      return fallback;
    } catch (e) {
      console.warn('Cradle unreachable', e);
      this.status = 'offline';
      return fallback;
    }
  }

  // Exchange news. Returns incoming messages for the simulation to handle.
  async sync(sim) {
    if (!this.enabled || this.busy) return [];
    this.busy = true;
    try {
      const worlds = (await this.req('GET', 'worlds')) || {};
      const mine = worlds[sim.planet];
      if (mine && mine.claim && mine.claim.owner !== this.clientId) {
        // our world was given to someone else while we were away for a long time
        this.status = 'displaced';
        sim.neighbors = {};
        return [];
      }
      if (!mine || !mine.claim) await this.req('PATCH', `worlds/${sim.planet}`, { claim: { owner: this.clientId, at: TS } });
      this.worlds = worlds;
      const now = Date.now();
      const nb = {};
      for (const [i, w] of Object.entries(worlds)) {
        if (+i === sim.planet || !w || !w.civName) continue;
        if (now - (w.lastSeen || 0) > STALE_MS * 3) continue;
        nb[i] = w;
      }
      sim.neighbors = nb;
      for (const m of sim.outbox.splice(0)) await this.req('POST', `events/${m.to}`, { ...m, sent: TS });
      const inbox = (await this.req('GET', `events/${sim.planet}`)) || {};
      const msgs = Object.entries(inbox).map(([id, m]) => ({ ...m, id })).sort((a, b) => (a.sent || 0) - (b.sent || 0));
      for (const m of msgs) await this.req('DELETE', `events/${sim.planet}/${m.id}`);
      await this.req('PATCH', `worlds/${sim.planet}`, { ...sim.contacts.summary(), lastSeen: TS });
      this.status = 'online';
      this.lastSync = now;
      return msgs;
    } catch (e) {
      console.warn('Cradle sync failed', e);
      this.status = 'offline';
      return [];
    } finally {
      this.busy = false;
    }
  }

  othersCount() {
    return Object.values(this.worlds).filter((w) => w && w.civName && w.claim?.owner !== this.clientId && !w.extinct).length;
  }
}
