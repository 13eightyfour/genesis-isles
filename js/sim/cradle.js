// The Cradle: one solar system shared by everyone who opens the page.
//
// Each visitor's people live on one of its habitable worlds. Whether they ever
// learn that others exist depends only on what they work out for themselves:
//   • with lenses they may see lights on another world's night side,
//   • once they carry voices on the current they may hear others' signals,
//   • once they can reach neighbouring worlds they send crews,
//   • colonists from different worlds may meet on shared planets or stars.
// What happens when peoples meet comes from both sides' ideals and the creeds
// of whoever rules them — welcome, wariness, hostility or plunder.
// Messages travel between browsers through the network layer (js/net); this
// module only decides what happens.
import { DAY, ADULT_AGE } from './constants.js';
import { DOMAINS, DOMAIN_IDS, discoveryCost } from './knowledge.js';
import { mulberry32, clamp } from './rng.js';

export const UNIVERSE_SEED = 20261130;
export const CRADLE_WORLDS = 8;
const R = Math.random;

export function cradleWorld(i) {
  const r = mulberry32(UNIVERSE_SEED + i * 977);
  return {
    index: i,
    seed: Math.floor(r() * 1e9),
    orbit: 0.32 + i * 0.16,
    tempOffset: Math.round((4 - i * 1.2 + (r() - 0.5) * 2) * 10) / 10, // inner worlds warmer
  };
}

export class Contacts {
  constructor(sim, data) {
    this.sim = sim;
    this.known = data?.known || {};        // world index → what we know of it
    this.processed = data?.processed || [];
    this.timer = 0;
  }
  serialize() { return { known: this.known, processed: this.processed.slice(-200) }; }

  name(j) { return j === this.sim.planet ? 'our world' : this.sim.lang.named('world' + j, 2, 2); }
  rec(j) { return (this.known[j] ||= { stage: 0, lastVisit: -1e9, lastSignal: -1e9 }); }
  capital() { return this.sim.settlements.find((s) => s.capital) || this.sim.settlements[0]; }
  ruling() { const c = this.capital(); return c && this.sim.factions.get(c.factionId); }
  stance() { const f = this.ruling(); return f ? f.creed.stance : 'neutral'; }

  update(dt) {
    this.timer += dt;
    if (this.timer < DAY * 0.2) return;
    this.timer = 0;
    const sim = this.sim;
    if (sim.extinct || !sim.neighbors) return;
    for (const [jj, s] of Object.entries(sim.neighbors)) {
      const j = +jj;
      if (j === sim.planet || !s || s.extinct) continue;
      this.consider(j, s);
    }
  }

  consider(j, s) {
    const sim = this.sim, L = sim.knowledge.levels;
    const k = this.rec(j);
    const lit = (s.tier || 0) >= 5 || (s.levels?.fire || 0) >= 5;
    const theyFly = (s.space || 0) >= 1;
    // sightings
    const orbitalEyes = L.sky >= 6 && (s.pop || 0) > 0;
    if (k.stage < 1 && ((L.sky >= 3 && lit) || (L.sky >= 1 && theyFly) || orbitalEyes) && R() < 0.3) {
      k.stage = 1;
      const who = this.watcher();
      const what = lit ? 'faint lights scattered across the night side of' : theyFly ? 'a new wandering star circling' : 'thin threads of smoke rising from';
      sim.log(`🔭 ${who ? who.name : 'A watcher'} saw ${what} ${this.name(j)}. Someone else is out there.`, 'contact');
      for (const a of sim.agents) {
        a.ideals.wander = clamp(a.ideals.wander + 0.05, -1, 1);
        a.ideals.faith = clamp(a.ideals.faith + (a.ideals.faith >= 0 ? 0.05 : -0.03), -1, 1);
      }
      if (who) who.addThought(sim, `Lights on ${this.name(j)}. We are not alone.`);
    }
    // voices on the current
    if (L.mind >= 5 && (s.levels?.mind || 0) >= 5 && sim.time - k.lastSignal > DAY * 2) {
      k.lastSignal = sim.time;
      if (k.stage < 2) {
        k.stage = 2;
        k.theirName = s.civName;
        sim.log(`📻 A voice from ${this.name(j)}! After long listening, the patterns become words: they call themselves ${s.civName}.`, 'contact');
      }
      if (!this.refuses()) this.send(j, 'signal', {});
      this.learnFrom(s.levels, 0.08);
    }
    // crewed visits
    const pad = sim.buildings.find((b) => b.built && (b.type === 'spaceport' || b.type === 'launchpad'));
    const gov = this.ruling();
    if (sim.fx.space >= 3 && k.stage >= 1 && pad && sim.time - k.lastVisit > DAY * (k.met ? 14 : 4) && !(gov && gov.creed.taboo === 'sky') && R() < (k.met ? 0.2 : 0.35)) {
      k.lastVisit = sim.time;
      const crew = sim.agents.filter((a) => a.isAdult && !a.visitor && a.age < 50)
        .sort((a, b) => (b.role === 'voyager') - (a.role === 'voyager') || b.genes.vigor - a.genes.vigor).slice(0, 3 + Math.floor(R() * 3));
      if (!crew.length) return;
      sim.events.push({ type: 'launch', kind: 'colony', x: pad.x, y: pad.y });
      if (!k.met) sim.log(`🚀 ${crew[0].name} led a crew of ${crew.length} toward ${this.name(j)}.`, 'contact');
      this.send(j, 'visit', { crew: crew.map((a) => a.name), stance: this.stance(), levels: { ...L }, tier: sim.era, color: gov?.color || '#cfd8ff' });
    }
    // meetings on shared ground
    if (!k.met) {
      const mine = sim.space.bodies.filter((b) => b.shared && b.colonized).map((b) => b.id);
      const common = mine.find((id) => (s.bodies || []).includes(id));
      if (common) { this.meet(j, s, `among the domes on ${sim.space.bodies.find((b) => b.id === common).name}`); return; }
      const myStars = new Set(sim.space.stars.filter((st) => st.colonized && st.id !== sim.space.home).map((st) => st.id));
      const star = (s.stars || []).find((id) => myStars.has(id));
      if (star !== undefined) this.meet(j, s, `beneath the sun of ${sim.space.stars[star].name}`);
    }
  }

  watcher() {
    const sim = this.sim;
    let best = null, bv = -1;
    for (const a of sim.agents) { const v = (a.exposure?.sky || 0) + (a.role === 'scholar' ? 5 : 0); if (a.isAdult && v > bv) { bv = v; best = a; } }
    return best;
  }

  refuses() {
    const f = this.ruling();
    return !!(f && (f.creed.taboo === 'sky' || (f.creed.stance === 'zealous' && R() < 0.5)));
  }

  meet(j, s, where) {
    const k = this.rec(j);
    k.stage = 3; k.met = true; k.theirName = s.civName;
    this.sim.log(`🤝 ${this.sim.civName} and ${s.civName} of ${this.name(j)} came face to face ${where}.`, 'contact');
    this.learnFrom(s.levels, 0.3);
    this.send(j, 'meet', { where });
  }

  learnFrom(levels, frac) {
    if (!levels) return;
    const K = this.sim.knowledge;
    for (const d of DOMAIN_IDS) {
      const gap = (levels[d] || 0) - K.levels[d];
      if (gap > 0 && K.levels[d] < DOMAINS[d].levels.length) K.insight[d] += discoveryCost(K.known, K.levels[d] + 1) * frac * Math.min(gap, 3);
    }
  }

  send(to, kind, payload) {
    const sim = this.sim;
    sim.outbox.push({ to, from: sim.planet, kind, civName: sim.civName, species: sim.species.id, year: sim.year + 1, payload });
    if (sim.outbox.length > 50) sim.outbox.shift();
  }

  // ------------------------------------------------------ incoming messages
  receive(msg) {
    const sim = this.sim;
    if (!msg || msg.to !== sim.planet || msg.from === sim.planet) return;
    if (msg.id && this.processed.includes(msg.id)) return;
    if (msg.id) this.processed.push(msg.id);
    if (sim.extinct) return;
    const j = msg.from, k = this.rec(j);
    switch (msg.kind) {
      case 'signal':
        if (k.stage < 2) {
          if (sim.knowledge.levels.mind >= 5) { k.stage = 2; k.theirName = msg.civName; sim.log(`📻 Patterned signals pour in from ${this.name(j)}. They call themselves ${msg.civName}.`, 'contact'); }
          else if (!k.heardNoise) { k.heardNoise = true; sim.addInsight(null, 'sky', 1); }
        }
        break;
      case 'meet':
        if (!k.met) { k.stage = 3; k.met = true; k.theirName = msg.civName; sim.log(`🤝 Strangers calling themselves ${msg.civName} met our people ${msg.payload?.where || 'far from home'}.`, 'contact'); }
        break;
      case 'visit': this.hostVisit(msg); break;
      case 'reply': this.visitResult(msg); break;
    }
  }

  hostVisit(msg) {
    const sim = this.sim, p = msg.payload || {};
    const j = msg.from, k = this.rec(j);
    const home = this.capital();
    if (!home) return;
    const gap = (p.tier || 0) - sim.era;
    const sky = gap >= 4;
    const visitors = this.spawnVisitors(msg, home);
    const gov = this.ruling();
    let outcome;
    if (p.stance === 'predatory') outcome = 'raid';
    else if (gov && (gov.creed.stance === 'predatory' || (gov.creed.stance === 'zealous' && R() < 0.6))) outcome = 'hostile';
    else if (sim.avgIdeals.wander < -0.3 && R() < 0.5) outcome = 'wary';
    else outcome = 'welcome';
    const first = !k.hosted;
    k.hosted = (k.hosted || 0) + 1;
    const from = first ? (sky ? 'Beings in a craft of fire descended from the sky' : `Visitors from ${this.name(j)}, calling themselves ${msg.civName},`) : `Another crew of ${msg.civName} came down from ${this.name(j)}`;
    const share = (first ? 1 : 0.3) * (sky ? 0.15 : 0.4);
    k.stage = 3; k.met = true; k.theirName = msg.civName;
    if (outcome === 'raid') {
      for (const r of ['food', 'goods', 'ore']) home.stock[r] *= 0.65;
      const victims = sim.agents.filter((a) => a.settlementId === home.id && a.isAdult && !a.visitor).sort(() => R() - 0.5).slice(0, 1 + Math.floor(R() * 2));
      sim.log(`⚔️ ${from} and plundered ${home.name}.`, 'contact');
      for (const v of victims) { sim.log(`🩸 ${v.name} was killed by the raiders from ${this.name(j)}.`, 'conflict'); sim.killAgent(v, 'violence'); }
      for (const a of sim.agents) a.ideals.community = clamp(a.ideals.community + 0.05, -1, 1);
      for (const v of visitors) v.visitorLeaveAt = sim.time + DAY * 0.08;
    } else if (outcome === 'hostile') {
      sim.log(`🛡️ ${from}, but the ${gov.name} drove them away.`, 'contact');
      for (const v of visitors) v.visitorLeaveAt = sim.time + DAY * 0.05;
    } else if (outcome === 'wary') {
      sim.log(`👀 ${from}. ${home.name} watched them from a distance and would not share its fire.`, 'contact');
      this.learnFrom(p.levels, share * 0.25);
    } else {
      sim.log(first ? `🎁 ${from} and were welcomed in ${home.name}. Stories, tools and ideas changed hands.` : `🎁 ${from} and were welcomed again in ${home.name}.`, 'contact');
      this.learnFrom(p.levels, share);
    }
    if (sky && first && outcome !== 'hostile') {
      for (const a of sim.agents) { if (a.visitor) continue; a.ideals.faith = clamp(a.ideals.faith + 0.15, -1, 1); a.ideals.wander = clamp(a.ideals.wander + 0.1, -1, 1); a.addThought(sim, 'The sky-people walked among us. What were they?'); }
      const prophet = sim.agents.filter((a) => a.isAdult && !a.leads && !a.visitor && a.age > 17).sort((a, b) => b.genes.charisma - a.genes.charisma)[0];
      if (prophet && prophet.genes.charisma > 0.5 && sim.agents.length >= 6 && R() < 0.6) {
        prophet.ideals.faith = clamp(prophet.ideals.faith + 0.3, -1, 1);
        sim.factions.found(prophet);
        const f = sim.factions.of(prophet);
        if (f) f.creed.tenets.unshift(outcome === 'raid' ? 'The sky-people are demons. We must be ready when they return.' : 'The sky-people walked among us. They will return.');
      }
    }
    this.send(j, 'reply', { outcome, levels: { ...sim.knowledge.levels }, tier: sim.era, crew: p.crew });
  }

  spawnVisitors(msg, home) {
    const sim = this.sim, p = msg.payload || {};
    const out = [];
    for (const name of (p.crew || []).slice(0, 5)) {
      const a = sim.makeVisitor(name, home, msg.civName, p.color || '#cfd8ff', msg.from, msg.species);
      if (a) out.push(a);
    }
    return out;
  }

  visitResult(msg) {
    const sim = this.sim, p = msg.payload || {};
    const j = msg.from, k = this.rec(j);
    k.stage = 3; k.met = true; k.theirName = msg.civName;
    const who = (p.crew || [])[0] || 'Our crew';
    const where = this.name(j);
    const first = !k.visited;
    k.visited = (k.visited || 0) + 1;
    if (p.outcome === 'welcome') {
      if (first) sim.log(`🎁 ${who}'s crew returned from ${where}: ${msg.civName} welcomed them and shared what they know.`, 'contact');
      this.learnFrom(p.levels, first ? 0.4 : 0.1);
    } else if (p.outcome === 'wary') {
      if (first) sim.log(`👀 ${who}'s crew returned from ${where}. ${msg.civName} kept their distance.`, 'contact');
    } else if (p.outcome === 'hostile') {
      sim.log(`🛡️ ${who}'s crew was driven off ${where} by ${msg.civName}.`, 'contact');
      const lost = sim.agents.find((a) => a.name === who && a.isAdult);
      if (lost && R() < 0.5) { sim.log(`🩸 ${lost.name} did not come home.`, 'conflict'); sim.killAgent(lost, 'violence'); }
    } else if (p.outcome === 'raid') {
      const c = this.capital();
      if (c) { c.stock.goods += 40; c.stock.ore += 20; }
      sim.log(`💰 ${who}'s crew returned from ${where} laden with plunder taken from ${msg.civName}.`, 'contact');
    }
  }

  // what we tell the rest of the Cradle about ourselves
  summary() {
    const sim = this.sim;
    const f = this.ruling();
    return {
      civName: sim.civName, worldNo: sim.worldNo || 1, tier: sim.era, eraName: sim.eraName, year: sim.year + 1,
      pop: sim.agents.filter((a) => !a.visitor).length, levels: { ...sim.knowledge.levels }, space: sim.fx.space,
      stance: this.stance(), color: f?.color || null, extinct: !!sim.extinct,
      bodies: sim.space.bodies.filter((b) => b.shared && b.colonized).map((b) => b.id),
      stars: sim.space.stars.filter((s) => s.colonized && s.id !== sim.space.home).map((s) => s.id).slice(0, 200),
    };
  }
}

export { ADULT_AGE };
