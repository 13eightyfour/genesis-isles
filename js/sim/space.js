// The wider universe: one spiral galaxy shared by everyone (the same seed for all
// visitors), slowly discovered, probed and colonised. Each people names its stars
// in its own language. The home star is the Cradle, whose system everyone shares.
import { DAY } from './constants.js';
import { mulberry32, gauss, random } from './rng.js';
import { UNIVERSE_SEED } from './cradle.js';

const STAR_TYPES = [
  { cls: 'M', color: 0xff9a6b, w: 0.45, hab: 0.25 },
  { cls: 'K', color: 0xffc58a, w: 0.25, hab: 0.55 },
  { cls: 'G', color: 0xfff1b8, w: 0.15, hab: 0.8 },
  { cls: 'F', color: 0xf6f8ff, w: 0.09, hab: 0.5 },
  { cls: 'A', color: 0xbcd4ff, w: 0.045, hab: 0.25 },
  { cls: 'B', color: 0x9fb8ff, w: 0.015, hab: 0.08 },
];

export class Universe {
  constructor(seed, lang) {
    this.seed = UNIVERSE_SEED;
    this.lang = lang;
    void seed;
    this.stars = [];
    this.ships = [];
    this.home = 0;
    this.bodies = [];
    this.satellites = 0;
    this.crewLaunched = 0;
    this.lastCrew = -1e9;
    this.lastSat = -1e9;
    this.lastProbe = -1e9;
    this.lastColonyShip = -1e9;
    this.timer = 0;
    this.generate();
  }

  generate() {
    const r = mulberry32(UNIVERSE_SEED * 7 + 13);
    const N = 240;
    for (let k = 0; k < N; k++) {
      const arm = k % 3;
      const t = Math.pow(r(), 0.75) * 5.2;
      const rad = 6 + t * 13 + gauss(r) * 3;
      const ang = t * 0.9 + arm * (Math.PI * 2 / 3) + gauss(r) * 0.22;
      const y = gauss(r) * 1.6 * Math.max(0.2, 1 - rad / 80);
      let w = r(), type = STAR_TYPES[0];
      for (const st of STAR_TYPES) { if (w < st.w) { type = st; break; } w -= st.w; }
      this.stars.push({
        id: k, name: this.lang.named('star' + k, 2, 3), x: Math.cos(ang) * rad, y, z: Math.sin(ang) * rad,
        cls: type.cls, color: type.color, size: 0.6 + r() * 0.8,
        planets: 1 + Math.floor(r() * 7), habitable: Math.min(1, type.hab * (0.4 + r() * 0.9)),
        discovered: false, visited: false, colonized: false, pop: 0, colonizedAt: 0, lastShip: 0,
      });
    }
    // home: a yellow star in the outer arms
    let best = 0, bestS = -1e9;
    for (const s of this.stars) {
      const rad = Math.hypot(s.x, s.z);
      const sc = -Math.abs(rad - 48) + (s.cls === 'G' ? 8 : 0);
      if (sc > bestS) { bestS = sc; best = s.id; }
    }
    this.home = best;
    const h = this.stars[best];
    h.discovered = h.visited = h.colonized = true;
    h.name = 'Home';
    h.habitable = 1;
    // other bodies of the Cradle reachable from home: our own moon and orbital ring,
    // plus empty planets that every people in the system may try to settle.
    const L = this.lang;
    this.bodies = [
      { id: 'moon', name: L.named('moon', 2, 2) + ' (our moon)', kind: 'moon', shared: false, colonized: false, pop: 0, cap: 1500, tech: 3 },
      { id: 's0', name: L.named('bodys0', 2, 2) + ' (rust world)', kind: 'planet', shared: true, colonized: false, pop: 0, cap: 6000, tech: 3 },
      { id: 'ring', name: 'Orbital Ring', kind: 'habitat', shared: false, colonized: false, pop: 0, cap: 9000, tech: 4 },
      { id: 's1', name: L.named('bodys1', 2, 2) + ' (ice world)', kind: 'planet', shared: true, colonized: false, pop: 0, cap: 3000, tech: 4 },
      { id: 's2', name: L.named('bodys2', 2, 2) + ' (gas giant moon)', kind: 'moon', shared: true, colonized: false, pop: 0, cap: 4000, tech: 5 },
    ];
  }

  dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); }

  get colonies() {
    return this.bodies.filter((b) => b.colonized).length + this.stars.filter((s) => s.colonized && s.id !== this.home).length;
  }
  get population() {
    let p = 0;
    for (const b of this.bodies) p += b.pop;
    for (const s of this.stars) if (s.id !== this.home) p += s.pop;
    return Math.floor(p);
  }
  get visitedCount() { return this.stars.filter((s) => s.visited).length; }
  get discoveredCount() { return this.stars.filter((s) => s.discovered).length; }

  discoverNearest(n) {
    const h = this.stars[this.home];
    const sorted = this.stars.slice().sort((a, b) => this.dist(a, h) - this.dist(b, h));
    let newly = 0;
    for (let i = 0; i < Math.min(n, sorted.length); i++) if (!sorted[i].discovered) { sorted[i].discovered = true; newly++; }
    return newly;
  }

  wantsCrew(sim) {
    return sim.fx.space >= 2 && sim.time - this.lastCrew > DAY * 0.4;
  }

  addCrew(sim, agent) {
    this.crewLaunched++;
    this.lastCrew = sim.time;
    // crew settle the best available home-system body
    const target = this.bodies.find((b) => b.tech <= sim.fx.space && (!b.colonized || b.pop < b.cap));
    if (target) {
      if (!target.colonized) {
        target.colonized = true;
        sim.log(`🌙 ${agent.name} and their crew founded a colony on ${target.name}.`, 'space');
      }
      target.pop += 6;
    }
    if (this.crewLaunched === 1) sim.log(`🚀 ${agent.name} became the first of ${sim.civName} to leave the world.`, 'space');
  }

  update(sim, dt) {
    this.timer += dt;
    if (this.timer < 20) return;
    const step = this.timer;
    this.timer = 0;
    const days = step / DAY;
    const fx = sim.fx;

    // telescopes reveal the sky
    const want = [0, 14, 45, 100, 240][Math.min(4, fx.stars)];
    if (this.discoveredCount < want) {
      const n = this.discoverNearest(want);
      if (n > 0 && fx.stars === 1) sim.log(`🔭 Star-gazers have charted ${want} nearby stars.`, 'space');
    }

    const pad = sim.buildings.find((b) => b.built && (b.type === 'launchpad' || b.type === 'spaceport'));
    // satellites
    if (fx.space >= 1 && pad && sim.time - this.lastSat > DAY * 1.2 && this.satellites < 40) {
      this.lastSat = sim.time;
      this.satellites++;
      sim.events.push({ type: 'launch', kind: 'satellite', x: pad.x, y: pad.y });
      if (this.satellites === 1) sim.log('🛰️ The first satellite reached orbit. The world looks back at itself.', 'space');
    }
    // home-system colony growth
    for (const b of this.bodies) {
      if (!b.colonized) continue;
      const cap = b.cap * (fx.space >= 7 ? 2 : 1);
      b.pop += b.pop * 0.12 * days * (1 - b.pop / cap);
    }
    // probes
    if (fx.space >= 5 && pad && sim.time - this.lastProbe > DAY * 0.5) {
      const h = this.stars[this.home];
      const cand = this.stars.filter((s) => s.discovered && !s.visited && !this.ships.some((sh) => sh.to === s.id));
      if (cand.length) {
        cand.sort((a, b) => this.dist(a, h) - this.dist(b, h));
        const t = cand[Math.floor(random() * Math.min(4, cand.length))];
        this.launchShip(sim, 'probe', this.home, t.id);
        sim.events.push({ type: 'launch', kind: 'probe', x: pad.x, y: pad.y });
        this.lastProbe = sim.time;
      }
    }
    // colony ships
    if (fx.space >= 6) {
      const sources = this.stars.filter((s) => s.colonized && (s.id === this.home || (fx.space >= 7 && s.pop > 1500)));
      for (const src of sources) {
        const interval = src.id === this.home ? DAY * 1.0 : DAY * 2.5;
        if (sim.time - src.lastShip < interval) continue;
        if (src.id === this.home && !pad) continue;
        const cand = this.stars.filter((s) => s.discovered && !s.colonized && s.habitable > 0.2 && !this.ships.some((sh) => sh.to === s.id && sh.kind === 'colony'));
        if (!cand.length) break;
        cand.sort((a, b) => (this.dist(a, src) - a.habitable * 6) - (this.dist(b, src) - b.habitable * 6));
        const t = cand[0];
        src.lastShip = sim.time;
        this.launchShip(sim, 'colony', src.id, t.id);
        if (src.id === this.home) sim.events.push({ type: 'launch', kind: 'colony', x: pad.x, y: pad.y });
      }
    }
    // undiscovered stars become known near colonies with warp
    if (fx.space >= 5) {
      for (const s of this.stars) if (!s.discovered && this.stars.some((c) => c.colonized && this.dist(c, s) < 14)) s.discovered = true;
    }
    // ship arrivals
    const speed = 5 + (fx.space - 5) * 2; // units per day
    for (const sh of this.ships) sh.progress += (days * speed) / sh.dist;
    const arrived = this.ships.filter((s) => s.progress >= 1);
    this.ships = this.ships.filter((s) => s.progress < 1);
    for (const sh of arrived) {
      const t = this.stars[sh.to];
      t.visited = true;
      if (sh.kind === 'colony' && !t.colonized) {
        t.colonized = true;
        t.from = sh.from;
        t.pop = 120;
        t.colonizedAt = sim.time;
        t.lastShip = sim.time;
        const c = this.stars.filter((s) => s.colonized).length - 1;
        if (c <= 5 || c % 10 === 0) sim.log(`✨ Colonists reached ${t.name}. ${c} star system${c > 1 ? 's' : ''} now carry our people.`, 'space');
      } else if (sh.kind === 'probe') {
        if (this.visitedCount % 10 === 0) sim.log(`📡 Probes have now surveyed ${this.visitedCount} star systems.`, 'space');
      }
    }
    // colony growth + knowledge
    let kp = 0;
    for (const s of this.stars) {
      if (!s.colonized || s.id === this.home) continue;
      const cap = 2000 + s.habitable * s.planets * 4000 * (fx.space >= 7 ? 2 : 1);
      s.pop += s.pop * 0.15 * days * (1 - s.pop / cap);
      kp += s.pop;
    }
    for (const b of this.bodies) kp += b.pop;
    if (kp > 0) sim.addKnowledge(null, kp * 0.00004 * step);

    if (!sim.galaxyDone && this.stars.every((s) => s.colonized || s.habitable <= 0.2)) {
      sim.galaxyDone = true;
      sim.log(`🌌 Every habitable world within reach now carries ${sim.civName}. The journey that began with two beings beside the sea has filled the galaxy.`, 'era');
    }
  }

  launchShip(sim, kind, from, to) {
    const a = this.stars[from], b = this.stars[to];
    this.ships.push({ kind, from, to, progress: 0, dist: Math.max(1, this.dist(a, b)) });
  }

  serialize() {
    return {
      stars: this.stars.map((s) => ({ d: s.discovered ? 1 : 0, v: s.visited ? 1 : 0, c: s.colonized ? 1 : 0, p: Math.round(s.pop), ca: s.colonizedAt, ls: s.lastShip, f: s.from })),
      ships: this.ships, bodies: this.bodies, satellites: this.satellites, crewLaunched: this.crewLaunched,
      lastCrew: this.lastCrew, lastSat: this.lastSat, lastProbe: this.lastProbe,
    };
  }

  static deserialize(seed, lang, o) {
    const u = new Universe(seed, lang);
    if (!o) return u;
    o.stars.forEach((s, i) => {
      const st = u.stars[i];
      if (!st) return;
      st.discovered = !!s.d; st.visited = !!s.v; st.colonized = !!s.c; st.pop = s.p; st.colonizedAt = s.ca; st.lastShip = s.ls || 0; st.from = s.f;
    });
    Object.assign(u, { ships: o.ships, bodies: o.bodies, satellites: o.satellites, crewLaunched: o.crewLaunched, lastCrew: o.lastCrew, lastSat: o.lastSat, lastProbe: o.lastProbe });
    return u;
  }
}
