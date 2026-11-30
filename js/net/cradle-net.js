// Connects a browser to the shared, server-run Cradle (Firebase Realtime
// Database REST API). The server (server/tick.js) owns and advances every
// world; a browser can only claim an empty world, create its founding state,
// and download saved worlds to watch.
//
// Layout under /cradle:
//   worlds/<i>   { claim: {owner, at}, civName, tier, year, ... }   (summary written by the server)
//   state/<i>    gzip+base64 of the saved world
//   stamp/<i>    { t, sum, worldNo, at }  sim time + fingerprint of the saved world
//   meta         { lastTick }
import { CRADLE_DB_URL } from '../config.js';
import { CRADLE_WORLDS } from '../sim/cradle.js';

const TS = { '.sv': 'timestamp' };

async function gzipB64(text) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  const buf = new Uint8Array(await new Response(stream).arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return btoa(s);
}
async function unGzipB64(b64) {
  const bin = atob(b64);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

export class CradleNet {
  constructor() {
    this.url = (localStorage.getItem('civsim-db') || CRADLE_DB_URL || '').replace(/\/+$/, '');
    this.enabled = !!this.url && typeof DecompressionStream !== 'undefined';
    this.clientId = localStorage.getItem('civsim-client') || (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
    localStorage.setItem('civsim-client', this.clientId);
    this.status = this.enabled ? 'connecting' : 'alone';
    this.worlds = {};
    this.meta = null;
  }

  async req(method, path, body) {
    const r = await fetch(`${this.url}/cradle/${path}.json`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!r.ok) { const e = new Error(`${method} ${path}: ${r.status}`); e.status = r.status; throw e; }
    return r.json();
  }

  async refresh() {
    this.worlds = (await this.req('GET', 'worlds')) || {};
    this.meta = await this.req('GET', 'meta');
    this.status = 'online';
    return this.worlds;
  }

  myWorld() {
    for (const [i, w] of Object.entries(this.worlds)) if (w?.claim?.owner === this.clientId) return +i;
    return null;
  }

  // claim an empty world; returns its index or null if every world is taken
  async claim() {
    const free = [];
    for (let i = 0; i < CRADLE_WORLDS; i++) if (!this.worlds[i]?.claim) free.push(i);
    free.sort(() => Math.random() - 0.5);
    for (const i of free) {
      try {
        await this.req('PUT', `worlds/${i}/claim`, { owner: this.clientId, at: TS });
        const c = await this.req('GET', `worlds/${i}/claim`);
        if (c && c.owner === this.clientId) { (this.worlds[i] ||= {}).claim = c; return i; }
      } catch (e) { if (e.status !== 401 && e.status !== 403) throw e; }
    }
    return null;
  }

  async getStamp(i) { return this.req('GET', `stamp/${i}`); }

  async loadState(i) {
    const [stamp, str] = await Promise.all([this.getStamp(i), this.req('GET', `state/${i}`)]);
    if (!str) return null;
    return { stamp, obj: JSON.parse(await unGzipB64(str)) };
  }

  // the founding moment of a newly claimed world
  async createState(i, sim) {
    await this.req('PUT', `state/${i}`, await gzipB64(JSON.stringify(sim.serialize())));
    await this.writeStamp(i, sim);
  }
  async writeStamp(i, sim) {
    await this.req('PUT', `stamp/${i}`, { t: sim.time, sum: sim.checksum(), worldNo: sim.worldNo || 1, at: TS });
  }

  // worlds that exist and can be watched
  watchable() {
    return Object.entries(this.worlds).filter(([, w]) => w && w.civName && w.lastTick).map(([i, w]) => ({ i: +i, w }));
  }
  // every claimed world is a people, even before the server's first turn for it
  othersCount(own) {
    return Object.entries(this.worlds).filter(([i, w]) => w && w.claim && +i !== own && !w.extinct).length;
  }
}
