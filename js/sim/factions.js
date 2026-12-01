// Independent minds → factions.
//
// Anyone charismatic with strong convictions can begin to speak, and people who
// feel the same may follow. A creed is built from the leader's own ideals and
// temperament: empathetic leaders preach sharing and healing, aggressive ones
// preach that the strong should take. Factions can grow, recruit through
// friendships, set taboos on whole fields of knowledge, take over a settlement,
// break away to found their own, raid their neighbours, or fade when their
// leader dies. None of it is scripted.
import { DAY, ADULT_AGE } from './constants.js';
import { DOMAINS } from './knowledge.js';
import { clamp, random, hypot } from './rng.js';

const R = random;
const AXES = ['progress', 'community', 'faith', 'wander'];
const NOUNS = ['Circle', 'Path', 'Kin', 'Flame', 'Way', 'Voice', 'Hand', 'Covenant', 'Tide', 'Root', 'Dawn', 'Watch'];
const COLORS = ['#e05a5a', '#5a8de0', '#e0b84a', '#7bc95a', '#b35ae0', '#e07fbf', '#4ac9c0', '#e0864a', '#8c8ce0', '#c9c94a', '#5ae08c', '#e04a8c'];

const TENETS = {
  progress: ['What is new is good. We must always seek a better way.', 'The ways of the first ones must never change.'],
  community: ['No one eats while another starves.', 'Each must earn their own share, and keep it.'],
  faith: ['Unseen powers shape the world, and we must listen to them.', 'Only what can be seen and tested is true.'],
  wander: ['Our destiny lies beyond the horizon.', 'This land is all we need. To leave it is betrayal.'],
};
const STANCE_TENETS = {
  benevolent: 'Heal the sick, feed the hungry, shelter the lost.',
  predatory: 'The strong deserve what the weak cannot hold.',
  zealous: 'Those who doubt must be made to believe.',
  neutral: 'Stand together, and endure.',
};

export function dist(a, b) {
  let d = 0;
  for (const k of AXES) d += (a[k] - b[k]) ** 2;
  return Math.sqrt(d);
}

export function makeCreed(leader) {
  const id = leader.ideals, g = leader.genes;
  const ideals = {};
  for (const k of AXES) ideals[k] = clamp(id[k] * 1.25, -1, 1);
  const axes = AXES.slice().sort((x, y) => Math.abs(id[y]) - Math.abs(id[x]));
  const tenets = axes.slice(0, 2).filter((k) => Math.abs(id[k]) > 0.15).map((k) => TENETS[k][id[k] >= 0 ? 0 : 1]);
  const temper = g.empathy - g.aggression + id.community * 0.25;
  let stance = 'neutral';
  if (Math.abs(id.faith) > 0.5 && g.aggression > 0.52 && id.faith > 0) stance = 'zealous';
  else if (temper > 0.1) stance = 'benevolent';
  else if (temper < -0.1) stance = 'predatory';
  tenets.push(STANCE_TENETS[stance]);
  let taboo = null;
  if (id.wander < -0.55) taboo = 'water';
  else if (id.faith > 0.5 && id.progress < -0.2) taboo = R() < 0.5 ? 'sky' : 'body';
  else if (id.progress < -0.6) taboo = 'tools';
  if (taboo) tenets.push(`Forbidden: ${DOMAINS[taboo].levels[0].gloss.replace(/^./, (c) => c.toUpperCase())} and all that follows from it.`);
  return { ideals, tenets, taboo, stance };
}

export class Factions {
  constructor(sim, data) {
    this.sim = sim;
    this.list = data?.list || [];
    this.nextId = data?.nextId || 1;
    this.tension = data?.tension || {};   // "a-b" → 0..
    this.timers = { emerge: R() * 600, schism: R() * 1000, loyalty: 0, raid: R() * 1000 };
  }
  serialize() { return { list: this.list, nextId: this.nextId, tension: this.tension }; }
  get(id) { return id ? this.list.find((f) => f.id === id) : null; }
  of(a) { return this.get(a.factionId); }
  active() { return this.list.filter((f) => f.alive); }

  update(dt) {
    const t = this.timers;
    t.emerge -= dt; t.schism -= dt; t.loyalty -= dt; t.raid -= dt;
    if (t.loyalty <= 0) { t.loyalty = 60; this.updateLoyalty(60); }
    if (t.emerge <= 0) { t.emerge = DAY * 0.2; this.emerge(); }
    if (t.schism <= 0) { t.schism = DAY * 0.35; this.politics(); }
    if (t.raid <= 0) { t.raid = DAY * (0.3 + R() * 0.3); this.considerRaids(); }
  }

  // ---------------------------------------------------- birth of a movement
  emerge() {
    const sim = this.sim;
    const pop = sim.agents.length;
    if (pop < 8) return;
    const active = this.active();
    if (active.length >= Math.max(1, Math.floor(pop / 22)) || active.length >= 10) return;
    for (const a of sim.agents) {
      if (!a.isAdult || a.visitor || a.age < 17 || a.age > a.lifespan * 0.9 || a.leads) continue;
      if (a.genes.charisma < 0.55) continue;
      const conviction = Math.max(...AXES.map((k) => Math.abs(a.ideals[k])));
      if (conviction < 0.35) continue;
      const own = this.of(a);
      const ref = own ? own.creed.ideals : sim.avgIdeals;
      const discontent = dist(a.ideals, ref);
      const p = 0.05 * (a.genes.charisma - 0.55) * 10 * conviction * (0.4 + discontent) * (a.needs.purpose < 0.5 ? 1.5 : 1);
      if (R() < p) { this.found(a); return; }
    }
  }

  found(leader) {
    const sim = this.sim;
    const creed = makeCreed(leader);
    const f = {
      id: this.nextId++, name: `${sim.lang.named('faction' + this.nextId, 2, 2)} ${NOUNS[Math.floor(R() * NOUNS.length)]}`,
      leaderId: leader.id, leaderName: leader.name, founderName: leader.name, color: COLORS[(this.nextId - 2) % COLORS.length], creed,
      founded: sim.time, alive: true, members: 1, peak: 1, settlementId: leader.settlementId, governs: [], leaders: [leader.name],
    };
    this.list.push(f);
    const prev = this.of(leader);
    leader.factionId = f.id; leader.loyalty = 1; leader.leads = f.id;
    leader.role = 'speaker'; leader._title = 'Speaker';
    leader.addThought(sim, `I see it clearly now: ${creed.tenets[0].toLowerCase()}`);
    leader.say('📣', 60);
    const split = prev ? ` breaking with the ${prev.name}` : '';
    sim.log(`📣 ${leader.name} began to preach${split}: “${creed.tenets[0]}” Followers call themselves the ${f.name}.`, 'faction');
    if (creed.stance === 'predatory') sim.log(`⚠️ The ${f.name} teach that ${creed.tenets[creed.tenets.length - (creed.taboo ? 2 : 1)].toLowerCase()}`, 'faction');
    if (creed.taboo) sim.log(`🚫 The ${f.name} forbid all study of ${DOMAINS[creed.taboo].label.toLowerCase()}.`, 'faction');
  }

  // ---------------------------------------------------- spreading the word
  preach(speaker, dt) {
    const sim = this.sim;
    const f = this.of(speaker);
    if (!f || f.leaderId !== speaker.id) return;
    sim.forNearby(speaker.x, speaker.y, 5, (o) => {
      if (o === speaker || o.age < ADULT_AGE || o.visitor) return;
      if (o.factionId === f.id) {
        o.loyalty = Math.min(1, o.loyalty + 0.04);
        for (const k of AXES) o.ideals[k] += (f.creed.ideals[k] - o.ideals[k]) * 0.015;
        o.needs.purpose = Math.min(1, o.needs.purpose + 0.05);
        return;
      }
      if (o.leads) return;
      const d = dist(o.ideals, f.creed.ideals);
      let pull = speaker.genes.charisma * Math.max(0, 1 - d / 1.8) * 0.6;
      if (o.needs.purpose < 0.4) pull += 0.12;
      if (f.creed.stance === 'benevolent' && (o.needs.food < 0.4 || o.health < 0.6)) pull += 0.15;
      if (f.creed.stance === 'zealous') pull += 0.08;
      const resist = o.factionId ? o.loyalty * 0.8 : 0;
      if (R() < 0.12 * (pull - resist)) this.join(o, f);
    });
    void dt;
  }

  join(a, f, loyalty = 0.4) {
    const prev = this.of(a);
    a.factionId = f.id;
    a.loyalty = loyalty;
    a.say('✊', 20);
    const leader = this.sim.agentById.get(f.leaderId);
    a.addThought(this.sim, leader ? `${leader.name} speaks the truth. I am one of the ${f.name} now.` : `I have joined the ${f.name}.`);
    if (prev && prev.id !== f.id && prev.leaderId === a.id) a.leads = 0;
  }

  // called after two people talk
  chat(a, b) {
    for (const [x, y] of [[a, b], [b, a]]) {
      const f = this.of(x);
      if (!f || x.loyalty < 0.5 || y.factionId === f.id || y.leads || y.age < ADULT_AGE || y.visitor || x.visitor) continue;
      const d = dist(y.ideals, f.creed.ideals);
      const resist = y.factionId ? y.loyalty : 0;
      if (R() < 0.04 * Math.max(0, 1 - d / 1.6) - resist * 0.03) this.join(y, f, 0.25);
    }
    // creed clashes
    const fa = this.of(a), fb = this.of(b);
    if (fa && fb && fa !== fb && dist(fa.creed.ideals, fb.creed.ideals) > 1.0) {
      const heat = (a.genes.aggression + b.genes.aggression) / 2;
      if (R() < 0.15 * heat * this.sim.fx.conflict) {
        a.needs.social -= 0.2; b.needs.social -= 0.2;
        a.addThought(this.sim, `${b.name} and the ${fb.name} are fools.`);
        b.addThought(this.sim, `${a.name} will not listen. The ${fa.name} are blind.`);
        a.say('💢', 20); b.say('💢', 20);
        this.addTension(a.settlementId, b.settlementId, 0.02);
        if (R() < 0.12 * heat) {
          const loser = a.genes.strength + R() * 0.5 > b.genes.strength + R() * 0.5 ? b : a;
          loser.health -= 0.25 + R() * 0.25;
          this.sim.log(`👊 A quarrel between ${a.name} (${fa.name}) and ${b.name} (${fb.name}) turned violent.`, 'conflict');
          if (loser.health <= 0) this.sim.killAgent(loser, 'violence');
        }
      }
    }
  }

  updateLoyalty() {
    const sim = this.sim;
    const counts = {};
    for (const a of sim.agents) {
      if (!a.factionId) continue;
      const f = this.of(a);
      if (!f || !f.alive) { a.factionId = 0; a.loyalty = 0; a.leads = 0; continue; }
      counts[f.id] = (counts[f.id] || 0) + 1;
      if (a.leads) continue;
      // a maverick's followers follow the person more than the creed, and being near them is catching
      const mav = f.maverick;
      const d = dist(a.ideals, f.creed.ideals) * (mav ? 0.35 : 1);
      a.loyalty -= 0.003 + d * 0.004;
      const leader = sim.agentById.get(f.leaderId);
      if (leader && hypot(leader.x - a.x, leader.y - a.y) < (mav ? 14 : 8)) {
        a.loyalty += 0.006;
        if (mav) for (const k of AXES) a.ideals[k] += (f.creed.ideals[k] - a.ideals[k]) * 0.01;
      }
      a.loyalty = clamp(a.loyalty, 0, 1);
      if (a.loyalty < 0.05) { a.factionId = 0; a.addThought(sim, `I no longer believe what the ${f.name} believe.`); }
    }
    for (const f of this.active()) {
      f.members = counts[f.id] || 0;
      f.peak = Math.max(f.peak, f.members);
      const leader = sim.agentById.get(f.leaderId);
      if (!leader) this.succession(f);
      else if (f.members < 2 && sim.time - f.founded > DAY * 2) this.dissolve(f, 'dwindled to nothing');
    }
  }

  succession(f) {
    const sim = this.sim;
    const cands = sim.agents.filter((a) => a.factionId === f.id && a.isAdult && !a.leads);
    if (cands.length < 3) { this.dissolve(f, `faded after the death of ${f.leaderName}`); return; }
    cands.sort((a, b) => (b.genes.charisma * b.loyalty) - (a.genes.charisma * a.loyalty));
    const n = cands[0];
    f.leaderId = n.id; f.leaderName = n.name; f.leaders.push(n.name);
    n.leads = f.id; n.loyalty = 1; n.role = 'speaker'; n._title = 'Speaker';
    // a new voice reshapes the creed a little
    for (const k of AXES) f.creed.ideals[k] = clamp(f.creed.ideals[k] * 0.7 + n.ideals[k] * 0.3, -1, 1);
    n.addThought(sim, `They look to me now. I must not fail them.`);
    if (f.members >= 5) sim.log(`🕊️ ${n.name} now leads the ${f.name}.`, 'faction');
  }

  dissolve(f, why) {
    f.alive = false;
    f.ended = this.sim.time;
    for (const a of this.sim.agents) if (a.factionId === f.id) { a.factionId = 0; a.loyalty = 0; if (a.leads === f.id) a.leads = 0; }
    for (const s of this.sim.settlements) if (s.factionId === f.id) s.factionId = 0;
    if (f.peak >= 4) this.sim.log(`🍂 The ${f.name} ${why}.`, 'faction');
  }

  // ---------------------------------------------------- takeovers & schisms
  politics() {
    const sim = this.sim;
    for (const s of sim.settlements) {
      const adults = (sim.members.get(s.id) || []).filter((a) => a.isAdult);
      if (!adults.length) continue;
      const by = {};
      for (const a of adults) if (a.factionId) by[a.factionId] = (by[a.factionId] || 0) + 1;
      let top = 0, topN = 0;
      for (const [id, n] of Object.entries(by)) if (n > topN) { topN = n; top = +id; }
      const share = topN / adults.length;
      const ruling = this.get(s.factionId);
      if (ruling && (!ruling.alive || (by[ruling.id] || 0) / adults.length < 0.3)) {
        if (ruling.alive) sim.log(`🏛️ The ${ruling.name} lost their hold over ${s.name}.`, 'faction');
        s.factionId = 0;
      }
      if (top && share >= 0.5 && s.factionId !== top) {
        const f = this.get(top);
        s.factionId = top;
        sim.log(`🏛️ The ${f.name} now hold sway over ${s.name}. ${f.leaderName} speaks for the settlement.`, 'faction');
        continue;
      }
      // schism: a large dissenting faction leaves
      if (!top || s.factionId === top || topN < 6 || share < 0.25) continue;
      const f = this.get(top);
      const others = adults.filter((a) => a.factionId !== top);
      const avg = { progress: 0, community: 0, faith: 0, wander: 0 };
      for (const a of others) for (const k of AXES) avg[k] += a.ideals[k] / Math.max(1, others.length);
      const gap = dist(f.creed.ideals, avg);
      const tension = gap + (f.creed.stance === 'zealous' || f.creed.stance === 'predatory' ? 0.4 : 0) + (f.creed.taboo ? 0.2 : 0);
      if (tension > 0.7 && R() < 0.5) sim.schism(s, f);
    }
  }

  addTension(a, b, v) {
    if (!a || !b || a === b) return;
    const k = a < b ? `${a}-${b}` : `${b}-${a}`;
    this.tension[k] = clamp((this.tension[k] || 0) + v, 0, 5);
  }
  getTension(a, b) { const k = a < b ? `${a}-${b}` : `${b}-${a}`; return this.tension[k] || 0; }

  // ---------------------------------------------------- raids
  considerRaids() {
    const sim = this.sim;
    for (const k of Object.keys(this.tension)) this.tension[k] *= 0.9;
    for (const s of sim.settlements) {
      const f = this.get(s.factionId);
      if (!f || !f.alive || f.creed.stance !== 'predatory') continue;
      if (sim.time - (s.lastRaid || -1e9) < DAY * 3) continue;
      const leader = sim.agentById.get(f.leaderId);
      const members = (sim.members.get(s.id) || []);
      const fpc = s.stock.food / Math.max(1, members.length);
      const p = (fpc < 1.5 ? 0.3 : 0.06) * sim.fx.conflict * (members.length < 10 ? 0.3 : 1) * (leader ? 0.5 + leader.genes.aggression : 1);
      if (R() > p) continue;
      let target = null, best = -1e9;
      for (const o of sim.settlements) {
        if (o === s || o.factionId === f.id) continue;
        if (o.landmass !== s.landmass && sim.sailLevel < 1) continue;
        const d = hypot(o.x - s.x, o.y - s.y);
        if (d > 50) continue;
        const sc = o.stock.food * 0.05 + o.stock.goods * 0.1 - d * 0.1 + this.getTension(s.id, o.id) * 2;
        if (sc > best) { best = sc; target = o; }
      }
      if (!target) continue;
      const raiders = members.filter((a) => a.isAdult && a.factionId === f.id && !a.leads && a.age < 50)
        .sort((a, b) => (b.genes.aggression + b.genes.strength) - (a.genes.aggression + a.genes.strength))
        .slice(0, 2 + Math.floor(R() * 4));
      if (raiders.length < 2) continue;
      s.lastRaid = sim.time;
      for (const a of raiders) {
        a.action = { type: 'raid', tx: target.x + 0.5 + (R() - 0.5) * 2, ty: target.y + 0.5 + (R() - 0.5) * 2, time: 15, phase: 'move', elapsed: 0,
          sail: target.landmass !== s.landmass, urgent: true, targetSettlement: target.id, icon: '⚔️', label: `Raiding ${target.name}` };
        a.say('⚔️', 60);
      }
      this.addTension(s.id, target.id, 1);
      sim.log(`⚔️ ${raiders.length} raiders of the ${f.name} set out from ${s.name} to plunder ${target.name}.`, 'conflict');
    }
  }

  resolveRaid(raider, target) {
    const sim = this.sim;
    const home = sim.settlementOf(raider);
    const defender = sim.nearestAgent(raider, 7, (o) => o.settlementId === target.id && o.isAdult && !(o.action && o.action.type === 'sleep'));
    let won = true;
    if (defender) {
      const atk = raider.genes.strength * 0.6 + raider.genes.aggression * 0.5 + R() * 0.6;
      const def = defender.genes.strength * 0.6 + defender.genes.aggression * 0.3 + defender.genes.empathy * 0.1 + R() * 0.6 + 0.1;
      const loser = atk >= def ? defender : raider;
      won = loser === defender;
      loser.health -= 0.3 + R() * 0.4;
      loser.say('🤕', 30);
      defender.addThought(sim, won ? `${raider.name} struck me down and took our food.` : `I drove off ${raider.name}. They will not come back so easily.`);
      defender.ideals.community = clamp(defender.ideals.community + 0.05, -1, 1);
      if (loser.health <= 0) {
        sim.log(`🩸 ${loser.name} of ${loser === raider ? home.name : target.name} was killed in the raid on ${target.name}.`, 'conflict');
        sim.killAgent(loser, 'violence');
      }
    }
    if (won && raider.alive) {
      const kind = target.stock.goods > 4 && R() < 0.4 ? 'goods' : 'food';
      const amt = Math.min(target.stock[kind], sim.carryCap(raider) * 2);
      target.stock[kind] -= amt;
      if (amt > 0) { raider.carry = { type: kind, amount: amt }; raider.say('💰', 30); }
    }
    this.addTension(home.id, target.id, 0.3);
  }
}
