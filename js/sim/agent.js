// An individual: genes, body, needs, ideals, skills, relationships and a mind.
import { DAY, YEAR, ADULT_AGE, TODDLER_AGE, BASE_LIFESPAN, FERTILE_END, BIRTH_COOLDOWN } from './constants.js';
import { gauss, clamp, random } from './rng.js';
import { thinkThought } from './thoughts.js';
import { decide, runAction, decideVisitor } from './behaviors.js';
import { DOMAINS, DOMAIN_IDS, IDEAL_INTEREST } from './knowledge.js';

export const GENES = ['vigor', 'strength', 'intellect', 'fertility', 'longevity', 'stature', 'coldTol', 'constitution', 'sociability', 'curiosity', 'charisma', 'empathy', 'aggression'];
export const GENE_LABELS = {
  vigor: 'Vigour', strength: 'Strength', intellect: 'Intellect', fertility: 'Fertility', longevity: 'Longevity',
  stature: 'Stature', coldTol: 'Cold Tolerance', constitution: 'Constitution', sociability: 'Sociability', curiosity: 'Curiosity',
  charisma: 'Charisma', empathy: 'Empathy', aggression: 'Aggression',
};
export const IDEALS = ['progress', 'community', 'faith', 'wander'];
export const IDEAL_LABELS = {
  progress: ['Tradition', 'Progress'], community: ['Self', 'Community'], faith: ['Reason', 'Faith'], wander: ['Caution', 'Wanderlust'],
};
export const NEEDS = ['food', 'water', 'energy', 'warmth', 'social', 'purpose'];

export const ROLES = ['forager', 'hunter', 'fisher', 'farmer', 'laborer', 'builder', 'scholar', 'maker', 'speaker', 'healer', 'explorer', 'voyager', 'warrior', 'miner', 'herder'];
// Plain functional titles: what someone does, not what history called it.
const TITLES = {
  forager: 'Gatherer', hunter: 'Hunter', fisher: 'Fisher', farmer: 'Grower', laborer: 'Hauler', builder: 'Builder',
  scholar: 'Thinker', maker: 'Maker', speaker: 'Speaker', healer: 'Healer', explorer: 'Explorer', voyager: 'Voyager',
  warrior: 'Warrior', miner: 'Miner', herder: 'Herder',
};
export function roleTitle(role, era, age) {
  if (age < TODDLER_AGE) return 'Infant';
  if (age < ADULT_AGE) return 'Child';
  return TITLES[role] || 'Wanderer';
}

const GOALS = [
  { id: 'family', text: 'Raise a large family', ideal: ['community', 0.5] },
  { id: 'home', text: 'Build a home for my family', ideal: ['progress', -0.3] },
  { id: 'discover', text: 'Make a great discovery', ideal: ['faith', -0.6], gene: 'intellect' },
  { id: 'explore', text: 'See lands no one has seen', ideal: ['wander', 0.8], gene: 'curiosity' },
  { id: 'lead', text: 'Gather people who believe as I do', ideal: ['faith', 0.3], gene: 'charisma' },
  { id: 'heal', text: 'Ease the suffering of others', ideal: ['community', 0.6], gene: 'empathy' },
  { id: 'power', text: 'Be feared and obeyed', ideal: ['community', -0.7], gene: 'aggression' },
  { id: 'master', text: 'Master my craft', ideal: ['community', -0.3], gene: 'strength' },
  { id: 'elder', text: 'Live to see my grandchildren', ideal: ['progress', -0.5] },
  { id: 'stars', text: 'Travel beyond the sky', ideal: ['wander', 0.6], minSpace: 1 },
];

let _id = 1;
export function setNextAgentId(n) { _id = n; }
export function getNextAgentId() { return _id; }

export function randomGenes(spread = 0.08) {
  const g = {};
  for (const k of GENES) g[k] = clamp(0.5 + gauss() * spread, 0.05, 0.95);
  return g;
}

export function inheritGenes(a, b, mutation) {
  const g = {};
  for (const k of GENES) {
    const pick = random() < 0.5 ? a[k] : b[k];
    const mid = (a[k] + b[k]) / 2;
    g[k] = clamp(pick * 0.5 + mid * 0.5 + gauss() * mutation, 0.02, 0.98);
  }
  return g;
}

export class Agent {
  constructor(o = {}) {
    this.id = o.id ?? _id++;
    this.name = o.name ?? '???';
    this.lineage = o.lineage ?? '';
    this.sex = o.sex ?? (random() < 0.5 ? 'F' : 'M');
    this.age = o.age ?? 0;
    this.born = o.born ?? 0;
    this.genes = o.genes ?? randomGenes();
    this.look = o.look ?? { skin: random(), hairHue: random(), hairStyle: Math.floor(random() * 3) };
    this.x = o.x ?? 0; this.y = o.y ?? 0; this.dir = o.dir ?? 0;
    this.moving = false;
    this.needs = o.needs ?? { food: 0.9, water: 0.9, energy: 0.9, warmth: 1, social: 0.8, purpose: 0.7 };
    this.health = o.health ?? 1;
    this.ideals = o.ideals ?? { progress: gauss() * 0.3, community: gauss() * 0.3, faith: gauss() * 0.3, wander: gauss() * 0.3 };
    this.role = o.role ?? 'forager';
    this.skills = o.skills ?? {};
    this.lifeGoal = o.lifeGoal ?? null;
    this.partnerId = o.partnerId ?? 0;
    this.motherId = o.motherId ?? 0;
    this.fatherId = o.fatherId ?? 0;
    this.children = o.children ?? [];
    this.friends = o.friends ?? {};
    this.settlementId = o.settlementId ?? 0;
    this.homeId = o.homeId ?? 0;
    this.pregnant = o.pregnant ?? 0;
    this.pregFather = o.pregFather ?? 0;
    this.lastBirth = o.lastBirth ?? -1e9;
    this.action = o.action ?? null;
    this.carry = o.carry ?? null;           // {type, amount}
    this.thoughts = o.thoughts ?? [];
    this.bubble = o.bubble ?? null;         // {icon, until}
    this.sick = o.sick ?? 0;
    this.lifespan = o.lifespan ?? (BASE_LIFESPAN * (0.75 + this.genes.longevity * 0.5) + gauss() * 4);
    this.griefFor = o.griefFor ?? '';
    this.griefUntil = o.griefUntil ?? 0;
    this.knowledge = o.knowledge ?? 0;      // lifetime contribution
    this.revealed = o.revealed ?? 0;
    this.generation = o.generation ?? 1;
    this.wanderer = o.wanderer ?? false;
    this.factionId = o.factionId ?? 0;
    this.loyalty = o.loyalty ?? 0;
    this.leads = o.leads ?? 0;
    this.inbred = o.inbred ?? 0;
    this.interest = o.interest ?? null;    // domain their curiosity is drawn to
    this.exposure = o.exposure ?? {};      // insight contributed per domain
    this.pain = o.pain ?? {};              // fading memory of suffering, per domain
    this.decideTimer = random() * 5;
    this.thoughtTimer = random() * 120;
    this.revealTimer = random() * 3;
    this.warmTimer = 0;
    this.envTemp = 15;
    this.alive = true;
    // keep anything else a save carried (founder, visitor, unborn child's father, ...)
    for (const k of Object.keys(o)) if (!(k in this) && !k.startsWith('_')) this[k] = o[k];
  }

  get isAdult() { return this.age >= ADULT_AGE; }
  get isChild() { return this.age < ADULT_AGE; }
  get title() { return this._title || this.role; }

  skill(k) { return this.skills[k] || 0; }
  practice(k, dt) {
    const s = this.skills[k] || 0;
    this.skills[k] = Math.min(1, s + dt / (DAY * 6) * (1 - s) * (0.6 + this.genes.intellect * 0.8));
  }

  fertile(sim) {
    if (this.sex !== 'F' || this.pregnant > 0 || !this.isAdult) return false;
    const end = FERTILE_END * (0.85 + this.genes.longevity * 0.3) * (1 + (sim.species.life - 1) * 0.6) + sim.techLifespanBonus() * 0.3;
    if (this.age > end) return false;
    if (sim.time - this.lastBirth < BIRTH_COOLDOWN) return false;
    return true;
  }

  say(icon, dur = 25) { this.bubble = { icon, left: dur }; }

  onWater(sim) { return sim.world.h[sim.world.tileOf(this.x, this.y)] < 3; }

  addThought(sim, text) {
    this.thoughts.unshift({ t: sim.time, text });
    if (this.thoughts.length > 6) this.thoughts.pop();
  }

  chooseLifeGoal(sim) {
    let best = null, bestS = -1e9;
    for (const g of GOALS) {
      if (g.minSpace && sim.fx.space < g.minSpace) continue;
      let s = random() * 0.8;
      if (g.ideal) s += this.ideals[g.ideal[0]] * g.ideal[1];
      if (g.gene) s += (this.genes[g.gene] - 0.5) * 1.5;
      if (s > bestS) { bestS = s; best = g; }
    }
    this.lifeGoal = { id: best.id, text: best.text, done: false };
  }

  // Where this mind's curiosity points right now: pressing pains first, then
  // personal interest, ideals and the creed they follow.
  focusDomain(sim) {
    const f = sim.factions.of(this);
    const gov = sim.factions.get(sim.settlementOf(this)?.factionId);
    let best = null, bestS = -1e9;
    for (const d of DOMAIN_IDS) {
      if (sim.knowledge.levels[d] >= DOMAINS[d].levels.length) continue;
      if (f && f.creed.taboo === d) continue;
      let sc = random() * 0.8 + Math.min(3, (this.pain[d] || 0) / 400);
      if (this.interest === d) sc += 1;
      for (const [k, v] of Object.entries(IDEAL_INTEREST)) {
        const w = this.ideals[k];
        if (v.pos.includes(d)) sc += w * 0.6;
        if (v.neg.includes(d)) sc -= w * 0.4;
      }
      if (gov && gov.creed.taboo === d) sc -= 1.5;
      if (sc > bestS) { bestS = sc; best = d; }
    }
    return best || 'mind';
  }

  chooseInterest() {
    let best = null, bestS = -1e9;
    for (const d of DOMAIN_IDS) {
      let sc = random() + Math.log1p(this.exposure[d] || 0) * 0.5;
      for (const [k, v] of Object.entries(IDEAL_INTEREST)) {
        if (v.pos.includes(d)) sc += this.ideals[k] * 0.8;
        if (v.neg.includes(d)) sc -= this.ideals[k] * 0.5;
      }
      if (sc > bestS) { bestS = sc; best = d; }
    }
    this.interest = best;
  }

  goalProgress(sim) {
    const g = this.lifeGoal;
    if (!g) return 0;
    switch (g.id) {
      case 'family': return Math.min(1, this.children.length / 4);
      case 'home': return this.homeId ? 1 : 0;
      case 'discover': return Math.min(1, this.knowledge / (40 * Math.pow(1.8, sim.era)));
      case 'explore': return Math.min(1, this.revealed / 250);
      case 'lead': { const f = this.leads && sim.factions.get(this.leads); return f ? Math.min(1, f.members / 6) : 0; }
      case 'heal': return Math.min(1, this.skill('heal') * 1.3);
      case 'power': { const f = this.leads && sim.factions.get(this.leads); return f && sim.settlements.some((s) => s.factionId === f.id) ? 1 : 0; }
      case 'master': return Math.max(...Object.values(this.skills), 0);
      case 'elder': return this.children.some((c) => sim.agentById.get(c)?.children.length) ? 1 : 0;
      case 'stars': return g.done ? 1 : 0;
    }
    return 0;
  }

  update(sim, dt) {
    const n = this.needs;
    if (this.visitor) {
      if (sim.time > this.visitorLeaveAt) {
        const others = sim.agents.some((o) => o !== this && o.visitor && o.visitor.from === this.visitor.from);
        if (!others) sim.log(`🚀 The visitors returned to ${sim.contacts.name(this.visitor.from)}.`, 'contact');
        return sim.killAgent(this, 'departed');
      }
      if (this.bubble) { this.bubble.left -= dt; if (this.bubble.left <= 0) this.bubble = null; }
      if (!this.action) decideVisitor(this, sim);
      if (this.action) runAction(this, sim, dt);
      return;
    }
    this.age += dt / YEAR;
    const asleep = this.action && this.action.type === 'sleep' && this.action.phase === 'work';
    const working = this.action && this.action.phase === 'work';
    const sz = 0.8 + this.genes.stature * 0.4;
    const brain = 0.92 + this.genes.intellect * 0.16;
    const childF = this.age < ADULT_AGE ? 0.6 + 0.4 * (this.age / ADULT_AGE) : 1;
    const sp = sim.species;
    // sun-drinkers feed partly on daylight while they are up and about
    const sun = sp.photo && !asleep && !sim.isNight ? 0.45 : 1;

    n.food -= dt / 3000 * sz * brain * childF * (asleep ? 0.55 : 1) * sp.hunger * sun;
    n.water -= dt / 2400 * (asleep ? 0.45 : 1) * (this.envTemp > 24 ? 1.3 : 1) * sp.thirst;
    if (asleep) n.energy += dt / (DAY * 0.28);
    else n.energy -= dt / (DAY * 0.72) * (working ? 1.15 : 1) * sp.sleep;
    n.social -= dt / (DAY * 1.1) * (0.5 + this.genes.sociability);
    n.purpose -= dt / (DAY * 1.6);

    // warmth (recomputed every few seconds)
    this.warmTimer -= dt;
    if (this.warmTimer <= 0) {
      this.warmTimer = 4 + random() * 2;
      this.envTemp = sim.effectiveTemp(this);
    }
    const comfort = 14 - this.genes.coldTol * 16;
    if (this.envTemp < comfort) n.warmth -= (comfort - this.envTemp) / 10 * dt / (DAY * 0.45) * sp.warmth;
    else n.warmth += dt / (DAY * 0.08);

    for (const k of NEEDS) n[k] = n[k] < 0 ? 0 : n[k] > 1 ? 1 : n[k];

    // suffering teaches, and is remembered
    const pain = this.pain;
    if (n.warmth < 0.6) {
      const v = (0.6 - n.warmth) * dt;
      pain.fire = (pain.fire || 0) + v * 0.6; pain.shelter = (pain.shelter || 0) + v * 0.4;
      sim.addInsight(this, 'fire', v * 0.0025); sim.addInsight(this, 'shelter', v * 0.0018);
    }
    // nights spent exposed to wind and rain make people wonder about walls and roofs
    if (asleep && !this.homeId) sim.addInsight(this, 'shelter', dt * 0.00012);
    if (n.food < 0.4) { const v = (0.4 - n.food) * dt; pain.growing = (pain.growing || 0) + v; sim.addInsight(this, 'growing', v * 0.002); }
    if (n.water < 0.3) { pain.water = (pain.water || 0) + (0.3 - n.water) * dt; }
    if (this.sick > 0 || this.health < 0.6) { pain.body = (pain.body || 0) + dt * 0.3; sim.addInsight(this, 'body', dt * 0.0003); }
    const fade = 1 - dt / (DAY * 2);
    for (const k in pain) pain[k] *= fade;

    // health
    let dmg = 0;
    if (n.food <= 0) dmg += 1 / (DAY * 1.2);
    if (n.water <= 0) dmg += 1 / (DAY * 0.7);
    if (n.warmth <= 0) dmg += (1.35 - this.genes.coldTol) / (DAY * 0.9);
    if (this.sick > 0) { dmg += 0.9 / (DAY * 2.5) * (1.3 - this.genes.constitution); this.sick -= dt; }
    if (dmg > 0) this.health -= dmg * dt;
    else if (n.food > 0.25 && n.water > 0.25 && n.warmth > 0.25) this.health = Math.min(1, this.health + dt / (DAY * 0.8) * (0.6 + this.genes.constitution * 0.8) * sim.healMult);
    if (this.health <= 0) {
      const cause = n.food <= 0 ? 'starvation' : n.water <= 0 ? 'thirst' : n.warmth <= 0 ? 'cold' : this.sick > 0 ? 'illness' : 'frailty';
      return sim.killAgent(this, cause);
    }

    // ageing, disease and infant risk (hazards per year)
    const yrs = dt / YEAR;
    if (this.age > this.lifespan) {
      const hz = 0.5 * (1 + (this.age - this.lifespan) / (3 * sp.life));
      if (random() < hz * yrs) return sim.killAgent(this, 'old age');
    }
    if (this.age < 2 && random() < 0.06 * sim.childRisk * (1.4 - this.genes.constitution) * (1 + this.inbred * 5) * yrs) {
      return sim.killAgent(this, 'infant illness');
    }
    if (this.sick <= 0 && random() < 0.18 * sim.diseaseMult * (1.5 - this.genes.constitution) * sim.crowding(this) * (1 + (sim.settlementOf(this)?.pollution || 0)) * yrs) {
      this.sick = DAY * (0.5 + random());
      this.say('🤒', 60);
    }
    if (this.isAdult && random() < 0.0015 * yrs * (this.role === 'hunter' || this.role === 'explorer' ? 2.5 : 1)) {
      return sim.killAgent(this, this.role === 'explorer' ? 'lost at sea' : 'accident');
    }

    // pregnancy
    if (this.pregnant > 0) {
      this.pregnant -= dt;
      if (this.pregnant <= 0) { this.pregnant = 0; sim.birth(this); }
    }

    if (this.bubble) { this.bubble.left -= dt; if (this.bubble.left <= 0) this.bubble = null; }

    // minds wander: ideals drift with temperament and hardship
    this.driftT = (this.driftT || 0) + dt;
    if (this.driftT > DAY * 0.5 && this.isAdult) {
      this.driftT = 0;
      const id = this.ideals, g = this.genes;
      for (const k of IDEALS) id[k] += gauss() * 0.07;
      id.wander += (g.curiosity - 0.5) * 0.04;
      id.progress += (g.curiosity - 0.5) * 0.03;
      id.community += (g.empathy - g.aggression) * 0.04;
      for (const k in sp.ideals) id[k] += sp.ideals[k] * 0.03;
      if (n.food < 0.3) id.community += g.empathy > 0.5 ? 0.04 : -0.05;
      if (this.health < 0.5) id.faith += id.faith >= 0 ? 0.04 : -0.02;
      for (const k of IDEALS) id[k] = clamp(id[k], -1, 1);
    }

    // thoughts
    this.thoughtTimer -= dt;
    if (this.thoughtTimer <= 0) {
      this.thoughtTimer = 140 + random() * 220;
      this.addThought(sim, thinkThought(this, sim));
    }

    // purpose from goal
    if (this.lifeGoal && !this.lifeGoal.done && this.goalProgress(sim) >= 1) {
      this.lifeGoal.done = true;
      n.purpose = 1;
      this.say('🌟', 60);
      sim.onGoalAchieved(this);
    }

    // exploration reveal
    this.revealTimer -= dt;
    if (this.revealTimer <= 0) {
      this.revealTimer = 3;
      const r = this.role === 'explorer' ? 4.5 * sim.exploreMult : this.isChild ? 1.8 : 2.6;
      this.revealed += sim.world.reveal(this.x, this.y, r, sim);
    }

    // decisions
    this.decideTimer -= dt;
    if (!this.action) decide(this, sim);
    else if (this.decideTimer <= 0) {
      this.decideTimer = 8 + random() * 6;
      // interrupt low-priority activities for urgent needs
      const a = this.action;
      if (!a.urgent && (n.water < 0.18 || n.food < 0.18 || n.warmth < 0.2 || (n.energy < 0.08 && a.type !== 'sleep'))) {
        this.action = null;
        decide(this, sim);
      }
    }
    if (this.action) runAction(this, sim, dt);
  }

  serialize() {
    const o = {};
    const skip = new Set(['decideTimer', 'warmTimer', 'revealTimer', 'moving', 'alive', 'action', 'bubble']);
    if (!this.pregnant) for (const k of ['pregFather', 'pregFatherGenes', 'pregFatherLook', 'pregFatherIdeals', 'pregFatherLineage', 'pregFatherGen', 'pregFatherInbred', 'pregRelated']) skip.add(k);
    for (const k of Object.keys(this)) {
      if (k.startsWith('_') || skip.has(k)) continue;
      o[k] = k === 'thoughts' ? this.thoughts.slice(0, 3) : this[k];
    }
    return roundDeep(o);
  }
}

// Keep saves small: three decimals is plenty for any value in the sim.
export function roundDeep(v) {
  if (typeof v === 'number') return Number.isInteger(v) ? v : Math.round(v * 1000) / 1000;
  if (Array.isArray(v)) return v.map(roundDeep);
  if (v && typeof v === 'object') { const o = {}; for (const k in v) if (k[0] !== '_') o[k] = roundDeep(v[k]); return o; }
  return v;
}
