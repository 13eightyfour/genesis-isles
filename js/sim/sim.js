// The Simulation: owns the world, everyone living on it, their settlements and
// factions, the knowledge they work out for themselves, the chronicle of what
// happened, and the universe beyond.
import { DAY, YEAR, MAX_AGENTS, ADULT_AGE, PREGNANCY, WANDERERS, RESEARCH_SCALE, TIME_SCALE } from './constants.js';
import { World, RES, BIOME } from './world.js';
import { Agent, GENES, IDEALS, randomGenes, inheritGenes, setNextAgentId, getNextAgentId, roleTitle, roundDeep } from './agent.js';
import { DOMAINS, DOMAIN_IDS, HOME_STYLES, tierFor, discoveryCost, unmetReq } from './knowledge.js';
import { BUILDINGS, BUILD_ORDER } from './buildings.js';
import { Universe } from './space.js';
import { Factions } from './factions.js';
import { Contacts, cradleWorld } from './cradle.js';
import { Society } from './society.js';
import { speciesFor } from './species.js';
import { updateFortune } from './fortune.js';
import { Language, makeCivName } from './names.js';
import { gauss, clamp, random, getRandomState, setRandomState, hypot } from './rng.js';

const R = random;
const CELL = 8;

export class Simulation {
  // opts.planet: which world of the shared Cradle system this people lives on.
  static newGame(seed = Math.floor(Math.random() * 1e9), opts = {}) {
    const s = new Simulation();
    s.init(seed, opts);
    return s;
  }

  baseState(seed, langSeed = seed) {
    this.seed = seed;
    this.langSeed = langSeed;
    this.lang = new Language(langSeed);
    this.outbox = [];
    this.neighbors = {};
    this.time = 0;
    this.agents = [];
    this.agentById = new Map();
    this.buildings = [];
    this.buildingById = new Map();
    this.settlements = [];
    this.settlementById = new Map();
    this.animals = [];
    this.animalById = new Map();
    this.graves = [];
    this.nextBuildingId = 1;
    this.nextAnimalId = 1;
    this.nextSettlementId = 1;
    const zero = () => Object.fromEntries(DOMAIN_IDS.map((d) => [d, 0]));
    this.knowledge = { levels: zero(), insight: zero(), total: 0, known: 0, discoveries: [], contrib: Object.fromEntries(DOMAIN_IDS.map((d) => [d, {}])) };
    this.ages = [];
    this.chronicle = [];
    this.stats = { births: 0, deaths: 0, causes: {}, meals: 0, harvests: 0, peak: 2, maxGeneration: 1, wanderers: 0, emigrated: 0, raids: 0, schisms: 0 };
    this.history = [];
    this.daily = [];
    this.events = [];
    this.milestones = {};
    this.firstBuilt = {};
    this.era = 0;
    this.galaxyDone = false;
    this.extinct = false;
    this.wanderers = WANDERERS;
    this.timers = { sample: 0, year: -1, wander: 0, ideals: 0, animals: 0, membership: 0, disc: 0 };
    this.members = new Map();
    this.avgIdeals = { progress: 0, community: 0, faith: 0, wander: 0 };
    this.kpWindow = [];
    this.kpRate = 0;
    this.grid = [];
    this.campfires = [];
  }

  init(seed, opts = {}) {
    const worldNo = opts.worldNo || 1;
    const cw = opts.planet !== undefined && opts.planet !== null ? cradleWorld(opts.planet) : null;
    if (cw) seed = cw.seed;
    // the land belongs to the planet; every new people grows its own tongue
    this.baseState(seed, opts.langSeed ?? (seed + 1 + Math.floor(Math.random() * 1e6)));
    if (opts.wanderers !== undefined) this.wanderers = opts.wanderers;
    this.worldNo = worldNo;
    this.planet = cw ? cw.index : 0;
    this.species = speciesFor(this.planet, worldNo);
    // seed this world's dice; everything from here on is repeatable
    setRandomState(opts.rngSeed ?? (Math.floor(Math.random() * 4294967296) | 0));
    setNextAgentId(1);
    this.authoritative = true;
    this.world = new World(seed, this.lang).generate();
    this.world.tempOffset = cw ? cw.tempOffset : 0;
    this.civName = makeCivName(this.lang);
    this.space = new Universe(seed, this.lang);
    this.factions = new Factions(this);
    this.contacts = new Contacts(this);
    this.society = new Society(this);
    this.time = DAY * 0.3;
    this.recomputeEffects();
    const start = this.world.findStart();
    const s = this.addSettlement(start.x, start.y);
    s.stock.food = 6;
    const mk = (sex) => new Agent({
      name: this.lang.personName(0), lineage: this.lang.lineage(), sex, age: 17 + R() * 4, genes: randomGenes(0.09),
      x: start.x + 0.5 + (R() - 0.5) * 2, y: start.y + 0.5 + (R() - 0.5) * 2, settlementId: s.id, role: 'forager', generation: 1,
    });
    const a = mk('F'), b = mk('M');
    a.founder = b.founder = true;
    this.addAgent(a); this.addAgent(b);
    a.chooseLifeGoal(this); b.chooseLifeGoal(this);
    a.chooseInterest(); b.chooseInterest();
    this.world.reveal(start.x + 0.5, start.y + 0.5, 9, null);
    const lm = this.world.land[this.world.idx(start.x, start.y)];
    if (lm >= 0) this.world.landmasses[lm].discovered = true;
    this.homeLandmass = lm;
    this.spawnAnimals();
    this.ages.push({ tier: 0, name: 'The Awakening', t: this.time });
    this.log(`🌅 Two beings, ${a.name} and ${b.name}, awaken on the shore of ${this.world.landmasses[lm]?.name || 'a nameless island'}. They have no words, no tools, no fire — only each other.`, 'era');
    a.addThought(this, 'Where... what is this place? The water is so loud.');
    b.addThought(this, 'Another one like me. I am not alone.');
    this.rngState = getRandomState();
    this.nextAgentId = getNextAgentId();
    this.anchorWall = Date.now();
    this.anchorSim = this.time;
  }

  // ------------------------------------------------------------- time
  get day() { return Math.floor(this.time / DAY); }
  get year() { return Math.floor(this.time / YEAR); }
  get season() { return Math.floor((this.time % YEAR) / DAY); }
  get tod() { return (this.time % DAY) / DAY; }
  get isNight() { const t = this.tod; return t < 0.22 || t > 0.83; }
  // the hour as this species lives it: night-dwellers keep the opposite clock
  get ltod() { const t = this.tod; return this.species?.nocturnal ? (t + 0.5) % 1 : t; }
  get restTime() { const t = this.ltod; return t < 0.22 || t > 0.83; }
  get population() { return this.agents.length; }
  get eraName() { return this.ages[this.ages.length - 1]?.name || 'The Awakening'; }
  lv(d) { return this.knowledge.levels[d] || 0; }

  // ------------------------------------------------------------- effects
  recomputeEffects() {
    const fx = { research: 1, gather: 1, forage: 1, speed: 1, carry: 1, warmth: 0, cook: 1, spoil: 1, food: 1, build: 1, purpose: 1, social: 1,
      disease: 1, childSafety: 1, heal: 1, conflict: 1, lifespan: 0, sail: 0, explore: 1, stars: 0, space: 0, style: -1,
      unlock: new Set(), roles: new Set(['forager', 'laborer', 'builder', 'scholar']), wells: false, ore: false, share: false, geneTherapy: false, synth: false, language: false };
    const mult = ['research', 'gather', 'forage', 'speed', 'carry', 'cook', 'spoil', 'food', 'build', 'purpose', 'social', 'disease', 'childSafety', 'heal', 'conflict', 'explore'];
    for (const d of DOMAIN_IDS) {
      const L = this.knowledge.levels[d];
      for (let i = 0; i < L; i++) {
        const e = DOMAINS[d].levels[i].fx;
        for (const k of mult) if (e[k] !== undefined) fx[k] *= e[k];
        if (e.warmth) fx.warmth += e.warmth;
        if (e.lifespan) fx.lifespan += e.lifespan;
        for (const k of ['sail', 'stars', 'space', 'style']) if (e[k] !== undefined) fx[k] = Math.max(fx[k], e[k]);
        if (e.unlock) e.unlock.forEach((u) => fx.unlock.add(u));
        if (e.roles) e.roles.forEach((u) => fx.roles.add(u));
        for (const k of ['wells', 'ore', 'share', 'geneTherapy', 'synth', 'language']) if (e[k]) fx[k] = true;
      }
    }
    fx.fisher = fx.roles.has('fisher');
    this.fx = fx;
    this.researchMult = fx.research * RESEARCH_SCALE;
    this.gatherMult = fx.gather;
    this.speedMult = fx.speed;
    this.buildMult = fx.build;
    this.foodMult = fx.food;
    this.cookMult = fx.cook;
    this.socialMult = fx.social;
    this.purposeMult = fx.purpose;
    this.diseaseMult = fx.disease;
    this.childRisk = fx.childSafety;
    this.healMult = fx.heal;
    this.sailLevel = fx.sail;
    this.sailSpeed = 1 + fx.sail * 0.45;
    this.exploreMult = fx.explore;
    this.era = tierFor(this.knowledge.known);
  }
  techLifespanBonus() { return this.fx.lifespan; }

  // ------------------------------------------------------------- knowledge
  addInsight(a, domain, amt) {
    if (amt <= 0 || this.extinct) return;
    amt *= this.researchMult * (this.species.learn[domain] ?? 1);
    if (a) {
      const f = a.factionId && this.factions.get(a.factionId);
      if (f && f.creed.taboo === domain) return;
      const s = this.settlementById.get(a.settlementId);
      const gov = s && s.factionId && this.factions.get(s.factionId);
      if (gov && gov.creed.taboo === domain) amt *= 0.3;
      if (a.maverick) amt *= 3;
      else if (f && f.maverick) amt *= 1.3;
      a.knowledge += amt;
      a.exposure[domain] = (a.exposure[domain] || 0) + amt;
      const c = this.knowledge.contrib[domain];
      c[a.id] = (c[a.id] || 0) + amt;
    }
    this.knowledge.insight[domain] += amt;
    this.knowledge.total += amt;
  }
  // knowledge without a person attached (colonies, labs) flows to the least-developed open domain
  addKnowledge(a, amt) {
    let best = 'mind', bl = 1e9;
    for (const d of DOMAIN_IDS) {
      const L = this.knowledge.levels[d];
      if (L >= DOMAINS[d].levels.length) continue;
      if (L < bl) { bl = L; best = d; }
    }
    this.addInsight(a, best, amt / this.researchMult);
  }

  checkDiscoveries() {
    const K = this.knowledge;
    for (const d of DOMAIN_IDS) {
      const L = K.levels[d];
      if (L >= DOMAINS[d].levels.length) {
        // a finished field: curiosity overflows into the others
        if (K.insight[d] > 1) { const v = K.insight[d]; K.insight[d] = 0; K.total -= v; this.addKnowledge(null, v); }
        continue;
      }
      const cost = discoveryCost(K.known, L + 1);
      if (K.insight[d] < cost) continue;
      const u = unmetReq(K.levels, d);
      if (u) {
        // stuck: the understanding leaks toward what is missing
        const over = K.insight[d] - cost * 0.98;
        K.insight[d] -= over;
        K.insight[u] += over * 0.7;
        continue;
      }
      K.insight[d] -= cost;
      this.discover(d);
    }
  }

  // A spark: something happens in the world that floods a people with sudden
  // understanding of the given fields, one breakthrough per entry (repeat a field
  // to go further), and breaks any creed that forbade them. Applied once per id,
  // and only ever by the server at the world owner's request.
  spark(id, domains) {
    const key = 'spark-' + id;
    if (this.milestones[key] || this.extinct) return false;
    this.milestones[key] = true;
    const K = this.knowledge;
    const s = this.settlements.find((x) => x.capital) || this.settlements[0];
    const place = s ? s.name : 'their shore';
    const set = new Set(domains);
    const story = [];
    if (set.has('fire')) story.push(`a storm split a great tree beside ${place} and it burned for days`);
    if (set.has('water')) story.push('a fallen trunk drifted out to sea with a child clinging to it, and floated safely home');
    if (set.has('sky')) story.push('a falling star crossed the whole sky');
    if (set.has('maverick')) this.makeMaverick();
    if (!story.length && set.has('maverick')) return true;
    if (!story.length) story.push('something happened that no one could explain');
    this.log(`⚡ ${story.join(', and ').replace(/^./, (c) => c.toUpperCase())}. ${this.civName} would never look at the world the same way again.`, 'era');
    // creeds that forbade these fields crack
    for (const f of this.factions.active()) {
      if (!f.creed.taboo || !set.has(f.creed.taboo)) continue;
      const was = DOMAINS[f.creed.taboo].label.toLowerCase();
      f.creed.taboo = null;
      f.creed.tenets = f.creed.tenets.filter((t) => !t.startsWith('Forbidden:'));
      const leader = this.agentById.get(f.leaderId);
      this.log(`🕊️ The ${f.name} no longer forbid the study of ${was}.${leader ? ` ${leader.name} says what they saw was a sign, not a warning.` : ''}`, 'faction');
      for (const a of this.agents) if (a.factionId === f.id) { a.ideals.wander = clamp(a.ideals.wander + 0.3, -1, 1); a.addThought(this, 'We were wrong to fear it.'); }
    }
    // the ones who saw it most clearly get the credit
    const minds = this.agents.filter((a) => a.isAdult && !a.visitor).sort((a, b) => (b.genes.curiosity + b.genes.intellect) - (a.genes.curiosity + a.genes.intellect));
    let n = 0;
    for (const d of domains) {
      if (!DOMAINS[d]) continue;
      const L = K.levels[d];
      if (L >= DOMAINS[d].levels.length || unmetReq(K.levels, d)) continue;
      const need = discoveryCost(K.known, L + 1) - K.insight[d] + 0.01;
      const who = minds.length ? minds[n++ % minds.length] : null;
      if (need > 0) this.addInsight(who, d, need / (this.researchMult * (this.species.learn[d] ?? 1)));
      if (K.insight[d] < discoveryCost(K.known, L + 1)) K.insight[d] = discoveryCost(K.known, L + 1);
      this.checkDiscoveries();
    }
    return true;
  }

  // A maverick: one mind that runs far ahead of its people. Restless, brilliant,
  // sure of itself and impatient with tradition, it gathers the curious and
  // breaks away to build its own future.
  makeMaverick() {
    const score = (a) => a.genes.curiosity + a.genes.intellect + a.genes.charisma * 0.5 + a.ideals.progress * 0.3;
    const m = this.agents.filter((a) => !a.visitor && a.isAdult && a.age < 36 && !a.leads && !a.maverick).sort((a, b) => score(b) - score(a))[0];
    if (!m) return null;
    Object.assign(m.genes, { intellect: 0.97, curiosity: 0.97, charisma: 0.88, sociability: 0.32, empathy: 0.45, aggression: 0.5, vigor: Math.max(m.genes.vigor, 0.7) });
    Object.assign(m.ideals, { progress: 1, faith: -0.9, wander: 0.8, community: -0.2 });
    m.maverick = true;
    m.lifeGoal = { id: 'discover', text: 'Build what no one has dared to imagine', done: false };
    m.chooseInterest();
    const home = this.settlementOf(m);
    this.log(`💡 ${m.name} of ${home.name} began to see what no one else could: machines, journeys, whole new kinds of understanding. Most thought ${m.name} had lost their mind.`, 'era');
    m.addThought(this, 'Why does no one else see it? It is all so obvious.');
    m.say('💡', 80);
    // the restless and the curious gather round
    this.factions.found(m);
    const f = this.factions.of(m);
    if (!f) return m;
    f.maverick = true;
    m.role = 'scholar'; m._title = 'Visionary';
    const pull = (a) => a.genes.curiosity + a.ideals.progress * 0.5 + a.ideals.wander * 0.3 + (m.friends[a.id] || 0) * 0.5;
    const pool = this.agents.filter((a) => a !== m && !a.visitor && !a.leads && a.isAdult && a.settlementId === m.settlementId).sort((a, b) => pull(b) - pull(a));
    for (const a of pool.slice(0, Math.max(3, Math.round(pool.length * 0.35)))) { this.factions.join(a, f, 0.7); a.ideals.progress = clamp(a.ideals.progress + 0.25, -1, 1); }
    const partner = this.agentById.get(m.partnerId);
    if (partner && partner.factionId !== f.id && !partner.leads) this.factions.join(partner, f, 0.6);
    this.computeMembership();
    this.schism(home, f);
    if (m.settlementId === home.id) this.log(`💡 The ${f.name} could find nowhere to go, and stayed in ${home.name} — for now.`, 'faction');
    return m;
  }

  discover(d) {
    const K = this.knowledge;
    const prevTier = this.era;
    const level = K.levels[d];
    const def = DOMAINS[d].levels[level];
    K.levels[d]++;
    K.known++;
    const name = this.lang.named(`disc-${d}-${level}`, 2, 3);
    let topId = 0, top = 0;
    for (const [id, v] of Object.entries(K.contrib[d])) if (v > top && this.agentById.get(+id)) { top = v; topId = +id; }
    K.contrib[d] = {};
    const who = this.agentById.get(topId);
    const rec = { domain: d, level: level + 1, name, gloss: def.gloss, t: this.time, by: who?.name || '', byId: topId };
    K.discoveries.push(rec);
    if (def.fx.lifespan) for (const a of this.agents) a.lifespan += def.fx.lifespan * 0.6;
    this.recomputeEffects();
    this.log(`${DOMAINS[d].icon} ${who ? who.name + ' worked out' : 'They worked out'} ${def.gloss}. They call it “${name}”.`, 'tech');
    for (const a of this.agents) a.ideals.progress = clamp(a.ideals.progress + 0.004, -1, 1);
    if (who) {
      who.addThought(this, `I understand it now. ${name}!`);
      who.say('💡', 60);
      who.needs.purpose = 1;
      if (who.lifeGoal?.id === 'discover') who.lifeGoal.done = true;
    }
    this.events.push({ type: 'tech', domain: d });
    if (d === 'fire' && level === 0) {
      for (const s of this.settlements) {
        if (this.buildings.some((b) => b.type === 'campfire' && b.settlementId === s.id)) continue;
        const spot = this.findSite(s, 'campfire');
        if (spot >= 0) { const b = this.addBuilding('campfire', spot % this.world.size, Math.floor(spot / this.world.size), s); b.funded = true; this.completeBuilding(b); }
      }
    }
    if (this.era > prevTier) {
      const age = { tier: this.era, name: `The Age of ${name}`, t: this.time, from: def.gloss };
      this.ages.push(age);
      this.log(`✨ A new age begins: ${age.name}. Life will not be the same.`, 'era');
      this.events.push({ type: 'era', era: this.era });
    }
  }

  // ------------------------------------------------------------- entities
  addAgent(a) {
    this.agents.push(a);
    this.agentById.set(a.id, a);
    // some kinds of being simply live longer than others (applied once per life)
    if (!a.spl && !a.visitor) { a.lifespan *= this.species.life; a.spl = 1; }
    a._title = a.maverick ? 'Visionary' : a.leads ? 'Speaker' : roleTitle(a.role, this.era, a.age);
    return a;
  }

  addSettlement(x, y) {
    const s = {
      id: this.nextSettlementId++, name: this.lang.place(), x, y, landmass: this.world.land[this.world.idx(x, y)],
      stock: { food: 0, wood: 0, stone: 0, ore: 0, goods: 0 }, founded: this.time, capital: this.settlements.length === 0, factionId: 0,
      roleT: R() * 60, planT: R() * 60, homeT: R() * 30, econT: 0, migT: DAY * 0.5, raidedAt: -1e9,
    };
    this.settlements.push(s);
    this.settlementById.set(s.id, s);
    return s;
  }

  settlementOf(a) { return this.settlementById.get(a.settlementId) || this.settlements[0]; }

  addBuilding(type, x, y, s, style = 0) {
    const def = BUILDINGS[type];
    const b = {
      id: this.nextBuildingId++, type, x, y, settlementId: s.id, built: false, progress: 0, funded: false,
      workers: 0, tenders: 0, growth: 0, style, upgrading: false, created: this.time,
    };
    if (type === 'home') { const hs = HOME_STYLES[style]; b.cost = { ...hs.cost }; b.time = hs.time; }
    else { b.cost = { ...def.cost }; b.time = def.time; }
    if (type === 'dock') b.rot = this.shoreFacing(x, y);
    this.buildings.push(b);
    this.buildingById.set(b.id, b);
    const i = this.world.idx(x, y);
    this.world.building[i] = b.id;
    if (this.world.res[i] !== RES.NONE) { this.world.res[i] = RES.NONE; this.world.resAmt[i] = 0; }
    this.world.dirty.add(i);
    return b;
  }

  buildingName(b) { return b.type === 'home' ? HOME_STYLES[b.style].name : BUILDINGS[b.type].name; }
  needsWork(b) { return !b.built || b.upgrading; }

  shoreFacing(x, y) {
    for (const [dx, dy, r] of [[1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2], [0, 1, 0], [0, -1, Math.PI]]) {
      if (!this.world.isLand(x + dx, y + dy)) return r;
    }
    return 0;
  }

  spawnAnimals() {
    for (const lm of this.world.landmasses) {
      if (lm.size < 25) continue;
      const n = Math.floor(lm.size / 30);
      for (let k = 0; k < n; k++) this.spawnAnimalOn(lm.id);
    }
  }
  spawnAnimalOn(lmId, nearX, nearY) {
    const w = this.world, S = w.size;
    for (let t = 0; t < 60; t++) {
      let x, y;
      if (nearX !== undefined) { x = Math.floor(nearX + (R() - 0.5) * 6); y = Math.floor(nearY + (R() - 0.5) * 6); }
      else { const lm = w.landmasses[lmId]; x = Math.floor(lm.cx + (R() - 0.5) * Math.sqrt(lm.size) * 1.6); y = Math.floor(lm.cy + (R() - 0.5) * Math.sqrt(lm.size) * 1.6); }
      if (!w.inBounds(x, y)) continue;
      const i = y * S + x;
      if (w.land[i] !== lmId || w.building[i]) continue;
      const b = w.biome[i];
      const kind = b === BIOME.TUNDRA || b === BIOME.HILLS || b === BIOME.MOUNTAIN || b === BIOME.SNOW ? 'goat' : b === BIOME.FOREST ? 'boar' : (R() < 0.5 ? 'deer' : 'boar');
      const an = { id: this.nextAnimalId++, kind, x: x + 0.5, y: y + 0.5, tx: x + 0.5, ty: y + 0.5, dir: 0, lm: lmId, t: 0, moving: false };
      this.animals.push(an);
      this.animalById.set(an.id, an);
      return an;
    }
    return null;
  }
  removeAnimal(an) {
    this.animalById.delete(an.id);
    const i = this.animals.indexOf(an);
    if (i >= 0) this.animals.splice(i, 1);
  }

  // ------------------------------------------------------------- spatial
  rebuildGrid() {
    const n = Math.ceil(this.world.size / CELL);
    if (this.grid.length !== n * n) this.grid = Array.from({ length: n * n }, () => []);
    for (const c of this.grid) c.length = 0;
    for (const a of this.agents) {
      const cx = clamp(Math.floor(a.x / CELL), 0, n - 1), cy = clamp(Math.floor(a.y / CELL), 0, n - 1);
      this.grid[cy * n + cx].push(a);
    }
    this.campfires = this.buildings.filter((b) => b.type === 'campfire' && b.built);
  }
  forNearby(x, y, r, fn) {
    const n = Math.ceil(this.world.size / CELL);
    const x0 = clamp(Math.floor((x - r) / CELL), 0, n - 1), x1 = clamp(Math.floor((x + r) / CELL), 0, n - 1);
    const y0 = clamp(Math.floor((y - r) / CELL), 0, n - 1), y1 = clamp(Math.floor((y + r) / CELL), 0, n - 1);
    const r2 = r * r;
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      for (const o of this.grid[cy * n + cx]) {
        const dx = o.x - x, dy = o.y - y;
        if (dx * dx + dy * dy <= r2) fn(o);
      }
    }
  }
  nearestAgent(a, r, pred) {
    let best = null, bd = 1e9;
    this.forNearby(a.x, a.y, r, (o) => {
      if (o === a || !o.alive) return;
      const d = (o.x - a.x) ** 2 + (o.y - a.y) ** 2;
      if (d < bd && (!pred || pred(o))) { bd = d; best = o; }
    });
    return best;
  }
  nearestAnimal(a, r) {
    let best = null, bd = r * r;
    const lm = this.world.land[this.world.tileOf(a.x, a.y)];
    for (const an of this.animals) {
      if (an.lm !== lm) continue;
      const d = (an.x - a.x) ** 2 + (an.y - a.y) ** 2;
      if (d < bd) { bd = d; best = an; }
    }
    return best;
  }
  nearestBuilding(a, type) {
    let best = null, bd = 1e9;
    for (const b of this.buildings) {
      if (b.type !== type || !b.built) continue;
      const d = (b.x + 0.5 - a.x) ** 2 + (b.y + 0.5 - a.y) ** 2 + (b.settlementId === a.settlementId ? 0 : 200);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  nearestBuildingOf(s, types, a) {
    let best = null, bd = 1e9;
    for (const b of this.buildings) {
      if (!b.built || b.settlementId !== s.id || !types.includes(b.type)) continue;
      const d = (b.x + 0.5 - a.x) ** 2 + (b.y + 0.5 - a.y) ** 2 + types.indexOf(b.type) * 40;
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  nearestWarmth(a) {
    const home = a.homeId && this.buildingById.get(a.homeId);
    let best = home && home.built ? home : null;
    let bd = best ? (best.x + 0.5 - a.x) ** 2 + (best.y + 0.5 - a.y) ** 2 : 1e9;
    for (const f of this.campfires) {
      const d = (f.x + 0.5 - a.x) ** 2 + (f.y + 0.5 - a.y) ** 2;
      if (d < bd) { bd = d; best = f; }
    }
    return bd < 900 ? best : null;
  }
  stockPoint(s, a) {
    let bx = s.x, by = s.y, bd = (s.x + 0.5 - a.x) ** 2 + (s.y + 0.5 - a.y) ** 2;
    for (const b of this.buildings) {
      if (!b.built || b.settlementId !== s.id || (b.type !== 'granary' && b.type !== 'market')) continue;
      const d = (b.x + 0.5 - a.x) ** 2 + (b.y + 0.5 - a.y) ** 2;
      if (d < bd) { bd = d; bx = b.x; by = b.y; }
    }
    const ang = R() * Math.PI * 2;
    return [bx + 0.5 + Math.cos(ang) * 0.75, by + 0.5 + Math.sin(ang) * 0.75];
  }
  bestResearchSite(s, a) {
    if (!s) return null;
    return this.nearestBuildingOf(s, ['lab', 'university', 'library', 'temple', 'shrine', 'campfire'], a);
  }
  researchRate(a, bid) {
    const b = bid && this.buildingById.get(bid);
    const bonus = b && BUILDINGS[b.type].research ? BUILDINGS[b.type].research : 1;
    const elder = a.age > a.lifespan * 0.8 ? 1.25 : 1;
    return 0.0016 * (0.5 + a.genes.intellect) * (0.8 + a.skill('research') * 0.6) * bonus * elder * (0.7 + a.needs.purpose * 0.4);
  }
  carryCap(a) { return 3 * (0.8 + a.genes.strength * 0.4) * this.fx.carry; }
  storageCap(s) {
    let cap = 60;
    for (const b of this.buildings) {
      if (b.settlementId !== s.id || !b.built) continue;
      if (b.type === 'granary' || b.type === 'market') cap += BUILDINGS[b.type].storage;
      if (b.type === 'home') cap += 8;
    }
    return cap;
  }
  deposit(s, type, amt) {
    s.stock[type] = (s.stock[type] || 0) + amt;
    if (type === 'food') s.stock.food = Math.min(s.stock.food, this.storageCap(s));
  }
  housing(s) {
    let cap = 0;
    for (const b of this.buildings) if (b.type === 'home' && b.built && b.settlementId === s.id) cap += HOME_STYLES[b.style].capacity;
    return cap;
  }
  crowding(a) {
    if (!this.fx.unlock.has('home')) return 1;
    const s = this.settlementOf(a);
    const m = this.members.get(s.id);
    const pop = m ? m.length : 1;
    return clamp(pop / Math.max(4, this.housing(s)), 0.7, 2);
  }
  canGrow(s) {
    if (!s || this.agents.length >= MAX_AGENTS) return false;
    const m = this.members.get(s.id);
    const pop = m ? m.length : 0;
    if (this.fx.unlock.has('home') && this.housing(s) < pop + 1) return false;
    if (s.stock.food < pop * 0.6 && pop > 4) return false;
    return true;
  }
  effectiveTemp(a) {
    const w = this.world;
    const i = w.tileOf(a.x, a.y);
    let t = w.temperature(i, this.season, this.tod) + this.fx.warmth;
    for (const f of this.campfires) {
      const d = (f.x + 0.5 - a.x) ** 2 + (f.y + 0.5 - a.y) ** 2;
      if (d < 7) { t += 13; break; }
    }
    const home = a.homeId && this.buildingById.get(a.homeId);
    if (home && home.built && (home.x + 0.5 - a.x) ** 2 + (home.y + 0.5 - a.y) ** 2 < 1.2) t += 14 + home.style * 2;
    if (a.action && (a.action.type === 'sleep' || a.action.type === 'warm') && a.action.phase === 'work') {
      let others = 0;
      this.forNearby(a.x, a.y, 1.3, (o) => { if (o !== a && o.action && (o.action.type === 'sleep' || o.action.type === 'warm')) others++; });
      t += Math.min(9, others * 4);
    }
    if (w.res[i] === RES.TREE || w.res[i] === RES.PINE) t += 2;
    // bodies make heat when they move and work
    if (a.moving || (a.action && a.action.phase === 'work' && a.action.type !== 'sleep' && a.action.type !== 'sit' && a.action.type !== 'ponder')) t += 5;
    return t;
  }
  isParentChild(a, b) {
    return (a.motherId && a.motherId === b.id) || (a.fatherId && a.fatherId === b.id) || (b.motherId && b.motherId === a.id) || (b.fatherId && b.fatherId === a.id);
  }
  isSibling(a, b) {
    return (a.motherId && a.motherId === b.motherId) || (a.fatherId && a.fatherId === b.fatherId);
  }
  isKin(a, b) { return this.isParentChild(a, b) || this.isSibling(a, b); }

  // ------------------------------------------------------------- life events
  bond(a, b) {
    a.partnerId = b.id; b.partnerId = a.id;
    a.friends[b.id] = 1; b.friends[a.id] = 1;
    a.say('💞', 30); b.say('💞', 30);
    a.addThought(this, `${b.name} and I will share our lives.`);
    b.addThought(this, `I have chosen ${a.name}, and ${a.name} has chosen me.`);
    if (b.homeId && !a.homeId) a.homeId = b.homeId;
    else if (a.homeId && !b.homeId) b.homeId = a.homeId;
    if (this.agents.length < 40) this.log(`💞 ${a.name} and ${b.name} became partners.`, 'life');
  }
  conceive(f, m) {
    f.pregnant = PREGNANCY;
    f.pregFather = m.id;
    f.pregFatherGenes = { ...m.genes };
    f.pregFatherLook = { ...m.look };
    f.pregFatherIdeals = { ...m.ideals };
    f.pregFatherLineage = m.lineage;
    f.pregFatherGen = m.generation;
    f.pregFatherInbred = m.inbred;
    f.pregRelated = this.isSibling(f, m) ? 0.25 : 0;
    f.say('🤰', 40);
    m.say('😊', 20);
  }
  birth(mother) {
    const fg = mother.pregFatherGenes || mother.genes;
    const mutation = 0.03 + (this.agents.length < 30 ? 0.015 : 0);
    const sp = this.species;
    const twins = R() < sp.litter ? (R() < sp.litter * 0.5 ? 3 : 2) : 1;
    for (let t = 0; t < twins; t++) {
      if (this.agents.length >= MAX_AGENTS) break;
      const genes = inheritGenes(mother.genes, fg, mutation);
      // each species' bodies drift their own way, generation by generation
      for (const k in sp.genes) genes[k] = clamp(genes[k] + sp.genes[k] * 0.12, 0.02, 0.98);
      const inbred = clamp((mother.pregRelated || 0) + ((mother.inbred || 0) + (mother.pregFatherInbred || 0)) / 4, 0, 0.6);
      if (inbred > 0) { genes.constitution = clamp(genes.constitution - inbred * 0.35, 0.02, 0.98); genes.fertility = clamp(genes.fertility - inbred * 0.2, 0.02, 0.98); }
      const fl = mother.pregFatherLook || mother.look;
      const look = {
        skin: clamp((mother.look.skin + fl.skin) / 2 + gauss() * 0.06, 0, 1),
        hairHue: clamp((R() < 0.5 ? mother.look.hairHue : fl.hairHue) + gauss() * 0.06, 0, 1),
        hairStyle: Math.floor(R() * 3),
      };
      const fi = mother.pregFatherIdeals || mother.ideals;
      const s = this.settlementOf(mother);
      const ideals = {};
      for (const k of IDEALS) ideals[k] = clamp((mother.ideals[k] + fi[k]) / 2 * 0.5 + this.avgIdeals[k] * 0.15 + (sp.ideals[k] || 0) * 0.4 + gauss() * 0.32, -1, 1);
      const child = new Agent({
        name: this.lang.personName(this.era), lineage: R() < 0.5 ? mother.lineage : (mother.pregFatherLineage || mother.lineage),
        sex: R() < 0.5 ? 'F' : 'M', age: 0, born: this.time, genes, look, ideals, inbred,
        x: mother.x + (R() - 0.5) * 0.3, y: mother.y + (R() - 0.5) * 0.3,
        motherId: mother.id, fatherId: mother.pregFather, settlementId: s.id, homeId: mother.homeId,
        generation: Math.max(mother.generation, mother.pregFatherGen || 1) + 1,
        needs: { food: 0.9, water: 0.9, energy: 0.9, warmth: 1, social: 1, purpose: 0.8 }, role: 'forager',
      });
      child.lifespan += this.fx.lifespan + (this.fx.geneTherapy ? 4 : 0);
      this.addAgent(child);
      mother.children.push(child.id);
      const father = this.agentById.get(mother.pregFather);
      if (father) { father.children.push(child.id); father.addThought(this, `My child ${child.name} is born!`); father.say('👶', 30); }
      mother.addThought(this, `${child.name}... my little one.`);
      mother.say('👶', 30);
      this.stats.births++;
      this.stats.maxGeneration = Math.max(this.stats.maxGeneration, child.generation);
      this.events.push({ type: 'birth', x: child.x, y: child.y });
      if (this.stats.births === 1) this.log(`👶 ${child.name}, the first child ever born, arrives to ${mother.name}${father ? ' and ' + father.name : ''}.`, 'life');
      else if (this.agents.length < 16) this.log(`👶 ${child.name} was born to ${mother.name}${father ? ' and ' + father.name : ''}.`, 'life');
    }
    mother.lastBirth = this.time;
    this.checkPopMilestone();
  }
  checkPopMilestone() {
    const p = this.agents.length;
    this.stats.peak = Math.max(this.stats.peak, p);
    for (const m of [5, 10, 25, 50, 100, 200, 300, 400, 500]) {
      if (p >= m && !this.milestones['pop' + m]) {
        this.milestones['pop' + m] = true;
        this.log(`👥 ${this.civName} now number ${m}.`, 'milestone');
      }
    }
  }
  killAgent(a, cause) {
    if (!a.alive) return;
    a.alive = false;
    if (a.action && a.action.bid) {
      const b = this.buildingById.get(a.action.bid);
      if (b) { if (a.action.type === 'farm' && b.tenders > 0) b.tenders--; if (a.action.type === 'build' && b.workers > 0) b.workers--; }
    }
    a.action = null;
    const i = this.agents.indexOf(a);
    if (i >= 0) this.agents.splice(i, 1);
    this.agentById.delete(a.id);
    const emigrated = cause === 'emigrated' || cause === 'departed';
    if (!emigrated) {
      this.stats.deaths++;
      this.stats.causes[cause] = (this.stats.causes[cause] || 0) + 1;
      this.society.funeral(a, cause);
      this.events.push({ type: 'death', x: a.x, y: a.y });
    }
    const mourn = (o, days) => {
      o.griefFor = a.name; o.griefUntil = this.time + DAY * days;
      // loss pushes people toward meaning — or away from it
      o.ideals.faith = clamp(o.ideals.faith + (o.ideals.faith >= 0 ? 0.04 : -0.03), -1, 1);
      this.addInsight(o, 'society', 0.15);
    };
    const p = this.agentById.get(a.partnerId);
    if (p) {
      p.partnerId = 0;
      if (!emigrated) { mourn(p, 3); p.addThought(this, `${a.name} is gone. The nights are colder now.`); p.say('😢', 60); }
    }
    for (const cid of a.children) {
      const c = this.agentById.get(cid);
      if (c && !emigrated) { mourn(c, 2); c.addThought(this, `I miss ${a.name}.`); }
    }
    for (const fid of Object.keys(a.friends)) { const f = this.agentById.get(+fid); if (f) delete f.friends[a.id]; }
    if (!emigrated) {
      const notable = a.founder || a.leads || this.agents.length < 25 || (a.lifeGoal && a.lifeGoal.done && R() < 0.15) || a.knowledge > 150 * Math.pow(1.7, this.era);
      if (notable) {
        const age = Math.floor(a.age);
        const what = cause === 'old age' ? `died peacefully of old age at ${age}` : `died of ${cause} at the age of ${age}`;
        const f = a.leads && this.factions.get(a.leads);
        this.log(`🕯️ ${a.name}${a.founder ? ', one of the first two,' : ''}${f ? `, voice of the ${f.name},` : ''} ${what}.`, 'death');
      }
    }
    if (this.agents.length === 0 && !this.extinct) {
      this.extinct = true;
      this.extinctAt = this.time;
      this.log(`💀 The last of ${this.civName} has died. The island is silent once more.`, 'era');
    }
  }
  // crew from another world of the Cradle, here for a short while
  makeVisitor(name, home, civName, color, fromPlanet, species) {
    const w = this.world;
    let x = home.x + 0.5, y = home.y + 0.5;
    for (let k = 0; k < 20; k++) {
      const tx = home.x + (R() - 0.5) * 8, ty = home.y + (R() - 0.5) * 8;
      if (w.isLand(Math.floor(tx), Math.floor(ty))) { x = tx; y = ty; break; }
    }
    const a = new Agent({
      name, lineage: civName, sex: R() < 0.5 ? 'F' : 'M', age: 25 + R() * 15, genes: randomGenes(0.1), x, y,
      settlementId: home.id, role: 'voyager', generation: 1,
    });
    a.visitor = { civName, color, from: fromPlanet, species: species || speciesFor(fromPlanet, 1).id };
    a.visitorLeaveAt = this.time + DAY * 0.5;
    a.lifeGoal = { id: 'stars', text: 'Meet the people of another world', done: true };
    this.addAgent(a);
    a._title = 'Visitor';
    a.addThought(this, a.visitor.species === this.species.id ? 'So this is the world they call home. They are so like us.' : 'So this is the world they call home. How strange their bodies are!');
    return a;
  }

  launchCrew(a) {
    if (!this.space.wantsCrew(this)) return;
    this.space.addCrew(this, a);
    if (a.lifeGoal && a.lifeGoal.id === 'stars') a.lifeGoal.done = true;
    const pad = this.buildings.find((b) => b.built && (b.type === 'spaceport' || b.type === 'launchpad'));
    if (pad) this.events.push({ type: 'launch', kind: 'crew', x: pad.x, y: pad.y });
    this.stats.emigrated++;
    this.killAgent(a, 'emigrated');
  }
  onDiscoverLandmass(lm) {
    if (lm === this.homeLandmass) return;
    const L = this.world.landmasses[lm];
    if (L.size < 4) return;
    this.log(L.size >= 400 ? `🧭 A vast land was sighted across the sea, bigger than anything they knew. It will be called ${L.name}.` : `🧭 A new land was sighted. It will be called ${L.name}.`, 'explore');
    this.events.push({ type: 'discover', lm });
  }
  onGoalAchieved(a) {
    if (this.agents.length < 30 || R() < 0.08) this.log(`🌟 ${a.name} fulfilled a lifelong dream: ${a.lifeGoal.text.toLowerCase()}.`, 'life');
  }

  log(text, type = 'info') {
    this.chronicle.push({ t: this.time, text, type });
    if (this.chronicle.length > 700) this.chronicle.splice(0, this.chronicle.length - 700);
  }

  // ------------------------------------------------------------- main step
  // Run fn with this world's own dice and ID counter (several worlds can share a process).
  withContext(fn) {
    const pr = getRandomState(), pid = getNextAgentId();
    setRandomState(this.rngState);
    setNextAgentId(this.nextAgentId);
    try { return fn(); } finally {
      this.rngState = getRandomState();
      this.nextAgentId = getNextAgentId();
      setRandomState(pr);
      setNextAgentId(pid);
    }
  }

  // sim time this world should have reached at a given wall-clock moment
  targetTime(wallMs) { return this.anchorSim + (wallMs - this.anchorWall) / 1000 * TIME_SCALE; }

  // cheap fingerprint of the world's state, used to confirm two copies agree
  checksum() {
    let h = 2166136261 >>> 0;
    const mix = (v) => { h = Math.imul(h ^ (v | 0), 16777619) >>> 0; };
    mix(this.time); mix(this.agents.length); mix(this.buildings.length); mix(Math.round(this.knowledge.total * 100));
    for (const a of this.agents) { mix(a.id); mix(Math.round(a.x * 100)); mix(Math.round(a.y * 100)); mix(Math.round(a.needs.food * 1000)); }
    for (const an of this.animals) { mix(an.id); mix(Math.round(an.x * 100)); }
    return h;
  }

  step(dt) { return this.withContext(() => this._step(dt)); }

  _step(dt) {
    for (const a of this.agents) { a._px = a.x; a._py = a.y; }
    for (const an of this.animals) { an._px = an.x; an._py = an.y; }
    if (this.extinct) { this.time += dt; return; }
    this.time += dt;
    this.world.regrow(dt, this.season);
    this.rebuildGrid();
    const list = this.agents.slice();
    for (const a of list) if (a.alive) a.update(this, dt);
    this.updateAnimals(dt);

    this.timers.membership -= dt;
    if (this.timers.membership <= 0) { this.timers.membership = 10; this.computeMembership(); }
    for (const s of this.settlements.slice()) this.updateSettlement(s, dt);
    this.factions.update(dt);
    this.society.update(dt);
    updateFortune(this);
    if (this.authoritative) this.contacts.update(dt);

    this.timers.disc -= dt;
    if (this.timers.disc <= 0) { this.timers.disc = 5; this.checkDiscoveries(); }
    this.space.update(this, dt);

    if (this.wanderers) {
      this.timers.wander += dt;
      if (this.timers.wander > DAY * 0.25) {
        this.timers.wander = 0;
        const unpaired = this.agents.filter((a) => a.isAdult && !a.partnerId && a.age < 45).length;
        const p = this.era < 3 && this.agents.length < 24 ? (unpaired > 0 ? 0.035 : 0.012) : 0;
        if (this.agents.length > 0 && R() < p) this.spawnWanderer();
      }
    }
    this.timers.ideals -= dt;
    if (this.timers.ideals <= 0) {
      this.timers.ideals = 120;
      const avg = { progress: 0, community: 0, faith: 0, wander: 0 };
      for (const a of this.agents) { for (const k of IDEALS) avg[k] += a.ideals[k]; a._title = a.maverick ? 'Visionary' : a.leads ? 'Speaker' : roleTitle(a.role, this.era, a.age); }
      const n = Math.max(1, this.agents.length);
      for (const k of IDEALS) avg[k] /= n;
      this.avgIdeals = avg;
    }
    this.sample(dt);
  }

  computeMembership() {
    this.members.clear();
    for (const s of this.settlements) this.members.set(s.id, []);
    for (const a of this.agents) {
      if (a.visitor) continue;
      let m = this.members.get(a.settlementId);
      if (!m) { a.settlementId = this.settlements[0].id; m = this.members.get(a.settlementId); }
      m.push(a);
    }
  }

  updateAnimals(dt) {
    const w = this.world;
    for (const an of this.animals) {
      an.t -= dt;
      let fleeX = 0, fleeY = 0, scared = false;
      this.forNearby(an.x, an.y, 2.2, (o) => { fleeX += an.x - o.x; fleeY += an.y - o.y; scared = true; });
      if (scared && an.t < 50) {
        const d = hypot(fleeX, fleeY) || 1;
        an.tx = an.x + fleeX / d * 3; an.ty = an.y + fleeY / d * 3; an.t = 60; an.fast = true;
      } else if (an.t <= 0) {
        an.tx = an.x + (R() - 0.5) * 8; an.ty = an.y + (R() - 0.5) * 8; an.t = 30 + R() * 60; an.fast = false;
      }
      const dx = an.tx - an.x, dy = an.ty - an.y, d = hypot(dx, dy);
      if (d > 0.1) {
        let rem = Math.min(d, (an.fast ? 1.05 : 0.35) * dt);
        while (rem > 0) {
          const s = Math.min(0.45, rem); rem -= s;
          const nx = an.x + dx / d * s, ny = an.y + dy / d * s;
          const ti = w.tileOf(nx, ny);
          if (w.land[ti] !== an.lm || w.building[ti]) { an.tx = an.x; an.ty = an.y; an.t = Math.min(an.t, 3); break; }
          an.x = nx; an.y = ny;
        }
        an.dir = Math.atan2(dx, dy);
        an.moving = true;
      } else an.moving = false;
    }
    this.timers.animals += dt;
    if (this.timers.animals > DAY * 0.25) {
      this.timers.animals = 0;
      const counts = {};
      for (const an of this.animals) counts[an.lm] = (counts[an.lm] || 0) + 1;
      for (const lm of w.landmasses) {
        if (lm.size < 25) continue;
        const cap = Math.floor(lm.size / 30);
        const c = counts[lm.id] || 0;
        if (c < cap && c >= 2 && R() < 0.5) {
          const parent = this.animals.find((a) => a.lm === lm.id);
          if (parent) this.spawnAnimalOn(lm.id, parent.x, parent.y);
        } else if (c < 2 && R() < 0.05) this.spawnAnimalOn(lm.id);
      }
    }
  }

  spawnWanderer() {
    const w = this.world;
    const s = this.settlements[0];
    const lm = w.land[w.idx(s.x, s.y)];
    let spot = -1;
    for (let k = 0; k < 200; k++) {
      const i = Math.floor(R() * w.size * w.size);
      if (w.land[i] === lm && w.coast[i] && hypot((i % w.size) - s.x, Math.floor(i / w.size) - s.y) > 8) { spot = i; break; }
    }
    if (spot < 0) return;
    const unF = this.agents.filter((a) => a.isAdult && !a.partnerId && a.sex === 'F').length;
    const unM = this.agents.filter((a) => a.isAdult && !a.partnerId && a.sex === 'M').length;
    const sex = unF > unM ? 'M' : unM > unF ? 'F' : (R() < 0.5 ? 'F' : 'M');
    const a = new Agent({
      name: this.lang.personName(this.era), lineage: this.lang.lineage(), sex, age: 15 + R() * 10, genes: randomGenes(0.1),
      x: (spot % w.size) + 0.5, y: Math.floor(spot / w.size) + 0.5, settlementId: s.id, wanderer: true, generation: 1,
    });
    this.addAgent(a);
    a.chooseLifeGoal(this);
    a.chooseInterest();
    a.addThought(this, 'Smoke on the wind... others! I am not the only one.');
    this.stats.wanderers++;
    this.log(`🌫️ A wanderer named ${a.name} emerged from the mists and joined the band.`, 'life');
    this.checkPopMilestone();
  }

  // ------------------------------------------------------------- settlements
  updateSettlement(s, dt) {
    const members = this.members.get(s.id) || [];
    s.roleT -= dt; s.planT -= dt; s.homeT -= dt; s.econT -= dt; s.migT -= dt;
    if (s.roleT <= 0) { s.roleT = 150 + R() * 60; this.assignRoles(s, members); }
    if (s.planT <= 0) { s.planT = 90 + R() * 40; this.planConstruction(s, members); }
    if (s.homeT <= 0) { s.homeT = 60; this.assignHomes(s, members); }
    if (s.econT <= 0) {
      const step = 60 - s.econT; s.econT = 60;
      const days = step / DAY;
      s.stock.food *= 1 - 0.04 * this.fx.spoil * days;
      s.stock.food = Math.min(s.stock.food, this.storageCap(s));
      const power = this.buildings.some((p) => p.type === 'powerplant' && p.built) ? 2 : 1;
      const ind = s.policy?.industry === 'expand' ? 1.5 : s.policy?.industry === 'restrict' ? 0.5 : 1;
      let smoke = 0;
      for (const b of this.buildings) {
        if (!b.built || b.settlementId !== s.id) continue;
        if (b.type === 'pen') {
          // tended herds breed and give wool and hides as well as food
          const tended = this.time - (b.lastTended || -1e9) < DAY * 0.5;
          this.deposit(s, 'food', (tended ? 9 : 5) * this.foodMult * days);
          if (tended) this.deposit(s, 'goods', 2 * days);
        }
        if (b.type === 'mine') { s.stock.stone += 1.5 * days; if (this.fx.ore) s.stock.ore += 0.8 * days; smoke += 0.006; }
        if (b.type === 'factory') {
          this.deposit(s, 'goods', 8 * power * days * ind);
          s.stock.ore += 2 * days * ind;
          if (this.fx.synth) { s.stock.wood += 12 * power * days * ind; s.stock.stone += 12 * power * days * ind; s.stock.ore += 5 * power * days * ind; }
          smoke += 0.045 * ind;
        }
        if (b.type === 'powerplant') smoke += 0.03 * (this.lv('fire') >= 6 ? 0.1 : 1);
        if (b.type === 'forge') smoke += 0.01;
        if (b.type === 'lab') this.addKnowledge(null, 2 * days);
      }
      // smoke builds up; cleaner knowledge and time wash it away
      const clean = 0.03 * (1 + (this.lv('fire') >= 6 ? 3 : 0) + (this.lv('tools') >= 6 ? 2 : 0) + (this.lv('growing') >= 6 ? 1 : 0));
      s.pollution = clamp((s.pollution || 0) + (smoke - clean) * days, 0, 1);
      if (s.pollution > 0.3) for (const a of members) { a.ideals.progress -= 0.002 * s.pollution; a.ideals.community += 0.002 * s.pollution; }
      // planting groves (or not)
      if (s.policy?.forest === 'plant' && R() < 0.5) {
        const w = this.world, S = w.size;
        for (let k = 0; k < 3; k++) {
          const x = s.x + Math.floor((R() - 0.5) * 16), y = s.y + Math.floor((R() - 0.5) * 16);
          if (!w.inBounds(x, y)) continue;
          const i = y * S + x;
          if (w.isLandI(i) && w.res[i] === RES.NONE && !w.building[i] && (w.biome[i] === BIOME.GRASS || w.biome[i] === BIOME.FOREST) && hypot(x - s.x, y - s.y) > 4) {
            w.res[i] = RES.TREE; w.resAmt[i] = 1; w.dirty.add(i); break;
          }
        }
      }
      const gov = this.factions.get(s.factionId);
      if ((this.fx.share && this.buildings.some((b) => b.type === 'market' && b.built && b.settlementId === s.id)) || (gov && gov.creed.stance === 'benevolent')) this.shareStock(s, gov && gov.creed.stance === 'benevolent');
      if (members.length === 0 && this.settlements.length > 1 && this.time - s.founded > DAY * 2) this.abandonSettlement(s);
    }
    if (s.migT <= 0) { s.migT = DAY * (0.4 + R() * 0.3); this.considerMigration(s, members); }
  }

  shareStock(s, charity) {
    const ms = (this.members.get(s.id) || []).length;
    if (!ms) return;
    for (const o of this.settlements) {
      if (o === s) continue;
      const mo = (this.members.get(o.id) || []).length;
      if (!mo) continue;
      if (!charity && hypot(o.x - s.x, o.y - s.y) > 60) continue;
      for (const k of charity ? ['food'] : ['food', 'wood', 'stone', 'ore', 'goods']) {
        const pc1 = s.stock[k] / ms, pc2 = o.stock[k] / mo;
        if (pc1 > pc2 * 1.5 && pc1 > 1) { const t = (s.stock[k] - pc2 * ms) * 0.08; s.stock[k] -= t; o.stock[k] += t; }
      }
    }
  }

  abandonSettlement(s) {
    for (const b of this.buildings) if (b.settlementId === s.id) b.settlementId = this.settlements[0].id;
    this.settlements = this.settlements.filter((x) => x !== s);
    this.settlementById.delete(s.id);
    this.log(`🏚️ ${s.name} was abandoned.`, 'info');
  }

  aptitude(a, role) {
    const g = a.genes, id = a.ideals;
    const elder = a.age > a.lifespan * 0.82;
    let v = 0;
    switch (role) {
      case 'forager': v = g.vigor * 0.5 + a.skill('forage'); break;
      case 'hunter': v = g.strength * 0.5 + g.vigor * 0.5 + g.aggression * 0.4 + a.skill('hunt') - (elder ? 1 : 0); break;
      case 'fisher': v = g.constitution * 0.6 + a.skill('fish'); break;
      case 'farmer': v = g.strength * 0.4 + g.constitution * 0.4 + a.skill('farm') - id.progress * 0.2; break;
      case 'laborer': v = g.strength * 0.9 + a.skill('labor') - (elder ? 0.6 : 0); break;
      case 'builder': v = g.strength * 0.6 + g.intellect * 0.3 + a.skill('build') - (elder ? 0.5 : 0); break;
      case 'scholar': v = g.intellect * 1.4 + g.curiosity * 0.6 + id.progress * 0.2 + a.skill('research') * 1.2 + (elder ? 0.5 : 0); break;
      case 'maker': v = g.intellect * 0.5 + g.strength * 0.5 + a.skill('craft'); break;
      case 'healer': v = g.intellect * 0.6 + g.empathy * 0.9 + id.community * 0.3 + a.skill('heal'); break;
      case 'explorer': v = g.curiosity * 1.2 + g.vigor * 0.5 + id.wander * 0.9 + a.skill('explore') - (elder ? 1.2 : 0); break;
      case 'voyager': v = g.vigor * 0.8 + g.intellect * 0.8 + id.wander * 0.6 - (a.age > 45 ? 1.5 : 0); break;
      case 'warrior': v = g.aggression * 1.1 + g.strength * 0.8 + g.vigor * 0.3 - g.empathy * 0.5 + a.skill('fight') - (elder ? 1.5 : 0); break;
      case 'miner': v = g.strength * 0.8 + g.constitution * 0.6 + a.skill('labor') - (elder ? 0.8 : 0); break;
      case 'herder': v = g.empathy * 0.7 + g.constitution * 0.4 + a.skill('herd'); break;
    }
    const goal = a.lifeGoal && a.lifeGoal.id;
    if ((goal === 'discover' && role === 'scholar') || (goal === 'explore' && role === 'explorer') || (goal === 'heal' && role === 'healer') ||
      (goal === 'home' && role === 'builder') || (goal === 'stars' && role === 'voyager') || (goal === 'master' && role === a.role)) v += 0.8;
    if (a.role === role) v += 0.5;
    return v + R() * 0.15;
  }

  assignRoles(s, members) {
    for (const a of members) if (!a.isAdult) a._title = roleTitle(a.role, this.era, a.age);
    // leaders speak; everyone else is organised by need, aptitude and the creed in charge
    const adults = members.filter((a) => a.isAdult && !a.leads && !(a.action && (a.action.type === 'migrate' || a.action.type === 'raid')));
    for (const a of members) if (a.leads) { a.role = a.maverick ? 'scholar' : 'speaker'; a._title = a.maverick ? 'Visionary' : 'Speaker'; }
    const N = adults.length;
    if (!N) return;
    const pop = members.length;
    const fpc = s.stock.food / Math.max(1, pop);
    const avail = this.fx.roles;
    const gov = this.factions.get(s.factionId);
    const ci = gov ? gov.creed.ideals : this.avgIdeals;
    const sites = this.buildings.filter((b) => b.settlementId === s.id && this.needsWork(b));
    const ready = sites.filter((b) => b.funded).length + Math.min(2, sites.filter((b) => !b.funded).length);
    const frac = {};
    let foodF = clamp(0.5 + (3 - fpc) * 0.07, 0.25, 0.8);
    if (this.era >= 8) foodF *= 0.8;
    frac.builder = ready ? clamp(ready * 0.08, 0.06, 0.25) : (avail.has('builder') && this.fx.unlock.has('home') ? 0.04 : 0);
    frac.laborer = 0.12 + (this.lv('shelter') >= 2 ? 0.04 : 0);
    frac.scholar = clamp(0.07 + 0.12 * (ci.progress + 0.2) + (this.era >= 7 ? 0.05 : 0) + (fpc > 5 ? 0.05 : 0), 0.03, 0.35);
    if (avail.has('maker')) frac.maker = 0.05;
    if (avail.has('healer')) frac.healer = 0.03 + (gov && gov.creed.stance === 'benevolent' ? 0.04 : 0);
    const seaTaboo = gov && gov.creed.taboo === 'water';
    if (!seaTaboo && (this.world.exploredFrac === undefined || this.world.exploredFrac < 0.95)) frac.explorer = clamp((this.sailLevel ? 0.05 : 0.03) + ci.wander * 0.04, 0, 0.12);
    if (avail.has('voyager') && !(gov && gov.creed.taboo === 'sky')) frac.voyager = 0.04;
    // war, mining and herding
    const atWar = this.society.warsOf(s.id).length > 0;
    const hawk = gov && (gov.creed.stance === 'predatory' || gov.creed.stance === 'zealous');
    frac.warrior = atWar ? (s.policy?.conscript ? 0.3 : 0.14) : hawk ? 0.05 : (this.society.activeWars().length ? 0.02 : 0);
    const mines = this.buildings.filter((b) => b.type === 'mine' && b.built && b.settlementId === s.id).length;
    if (mines) frac.miner = Math.min(0.15, mines * 2 / N);
    const pens = this.buildings.filter((b) => b.type === 'pen' && b.built && b.settlementId === s.id).length;
    if (pens) frac.herder = Math.min(0.1, pens / N);
    let other = Object.values(frac).reduce((x, y) => x + y, 0);
    if (other > 1 - foodF) { const k = (1 - foodF) / other; for (const r in frac) frac[r] *= k; }
    const counts = {};
    for (const r in frac) counts[r] = Math.floor(frac[r] * N + R() * 0.99);
    let assigned = Object.values(counts).reduce((x, y) => x + y, 0);
    if (N >= 2 && counts.scholar === 0 && fpc > 1.5) { counts.scholar = 1; assigned++; }
    while (assigned > N - 1 && N > 0) {
      const r = Object.keys(counts).filter((k) => counts[k] > 0).sort((x, y) => counts[y] - counts[x])[0];
      if (!r) break;
      counts[r]--; assigned--;
    }
    let foodN = N - assigned;
    const farms = this.buildings.filter((b) => b.type === 'farm' && b.built && b.settlementId === s.id).length;
    counts.farmer = avail.has('farmer') ? Math.min(Math.ceil(farms * 1.5), Math.ceil(foodN * 0.85)) : 0;
    foodN -= counts.farmer;
    counts.fisher = avail.has('fisher') ? Math.round(foodN * 0.35) : 0;
    foodN -= counts.fisher;
    const prey = this.animals.filter((an) => an.lm === s.landmass).length;
    const huntBias = gov && gov.creed.stance === 'predatory' ? 0.5 : 0.35;
    counts.hunter = avail.has('hunter') ? Math.min(Math.round(foodN * huntBias), Math.floor(prey / 3)) : 0;
    foodN -= counts.hunter;
    counts.forager = Math.max(0, foodN);

    const pool = new Set(adults);
    const order = ['warrior', 'voyager', 'explorer', 'healer', 'scholar', 'maker', 'miner', 'herder', 'builder', 'farmer', 'hunter', 'fisher', 'laborer', 'forager'];
    for (const role of order) {
      let need = counts[role] || 0;
      if (!need) continue;
      const ranked = [...pool].map((a) => [this.aptitude(a, role), a]).sort((x, y) => y[0] - x[0]);
      for (const [, a] of ranked) {
        if (need <= 0) break;
        if (a.role !== role) { a.role = role; a._title = roleTitle(role, this.era, a.age); }
        pool.delete(a); need--;
      }
    }
    for (const a of pool) { a.role = 'forager'; a._title = roleTitle('forager', this.era, a.age); }
    for (const a of adults) {
      if (!a.lifeGoal) a.chooseLifeGoal(this);
      if (!a.interest || R() < 0.05) a.chooseInterest();
      // coming of age: a child may take up a parent's cause
      if (!a.factionId && a.age < ADULT_AGE + 1) {
        const mom = this.agentById.get(a.motherId);
        const f = mom && this.factions.of(mom);
        if (f && f.alive && R() < 0.6) { a.factionId = f.id; a.loyalty = 0.3; }
      }
    }
  }

  assignHomes(s, members) {
    if (!this.fx.unlock.has('home')) return;
    const homes = this.buildings.filter((b) => b.type === 'home' && b.built && b.settlementId === s.id);
    const occ = new Map(homes.map((h) => [h.id, 0]));
    for (const a of members) {
      if (a.homeId && occ.has(a.homeId)) occ.set(a.homeId, occ.get(a.homeId) + 1);
      else a.homeId = 0;
    }
    const cap = (h) => HOME_STYLES[h.style].capacity;
    const order = members.filter((a) => !a.homeId).sort((x, y) => (y.isAdult ? 1 : 0) - (x.isAdult ? 1 : 0));
    for (const a of order) {
      const p = this.agentById.get(a.partnerId);
      const mom = this.agentById.get(a.motherId);
      let target = null;
      if (p && p.homeId && occ.has(p.homeId) && occ.get(p.homeId) < cap(this.buildingById.get(p.homeId))) target = p.homeId;
      else if (!a.isAdult && mom && mom.homeId && occ.has(mom.homeId) && occ.get(mom.homeId) < cap(this.buildingById.get(mom.homeId)) + 1) target = mom.homeId;
      else { const h = homes.find((h) => occ.get(h.id) < cap(h)); if (h) target = h.id; }
      if (target) {
        a.homeId = target;
        occ.set(target, occ.get(target) + 1);
        if (a.isAdult && a.lifeGoal?.id === 'home') a.addThought(this, 'We have a home now. A real home.');
      }
    }
  }

  planConstruction(s, members) {
    const pop = members.length;
    if (!pop) return;
    const mine = this.buildings.filter((b) => b.settlementId === s.id);
    const sites = mine.filter((b) => this.needsWork(b)).length;
    if (sites >= 1 + Math.floor(pop / 10)) return;
    const count = (t) => mine.filter((b) => b.type === t).length;
    const place = (type, style = 0) => {
      const spot = this.findSite(s, type);
      if (spot < 0) return false;
      const S = this.world.size;
      this.addBuilding(type, spot % S, Math.floor(spot / S), s, style);
      return true;
    };
    const U = this.fx.unlock;
    if (U.has('campfire') && count('campfire') === 0) { if (place('campfire')) return; }
    if (U.has('home')) {
      const housing = mine.filter((b) => b.type === 'home').reduce((t, b) => t + HOME_STYLES[b.style].capacity, 0);
      if (housing < pop + 3 + pop * 0.08) { if (place('home', Math.max(0, this.fx.style))) return; }
    }
    if (U.has('farm')) {
      const fpc = s.stock.food / pop;
      const want = Math.ceil(pop * (fpc < 3 ? 0.14 : 0.09));
      if (count('farm') < want && count('farm') < 40) { if (place('farm')) return; }
    }
    const gov = this.factions.get(s.factionId);
    for (const type of BUILD_ORDER) {
      if (type === 'campfire') continue;
      const def = BUILDINGS[type];
      if (!U.has(type) || pop < def.minPop) continue;
      if (def.capital && !s.capital) continue;
      if (gov && gov.creed.taboo === 'sky' && (type === 'launchpad' || type === 'spaceport')) continue;
      if (gov && gov.creed.taboo === 'water' && type === 'dock') continue;
      const desired = def.perPop ? Math.max(1, Math.floor(pop / def.perPop)) : 1;
      if (count(type) < desired) { if (place(type)) return; }
    }
    if (this.fx.style > 0 && !(gov && gov.creed.ideals.progress < -0.5)) {
      const up = mine.filter((b) => b.upgrading).length;
      if (up < 1 + Math.floor(pop / 40)) {
        const old = mine.filter((b) => b.type === 'home' && b.built && !b.upgrading && b.style < this.fx.style).sort((x, y) => x.style - y.style)[0];
        if (old) {
          const hs = HOME_STYLES[this.fx.style];
          old.upgrading = true; old.targetStyle = this.fx.style; old.progress = 0; old.funded = false;
          old.cost = { ...hs.cost }; old.time = hs.time;
        }
      }
    }
  }

  findSite(s, type) {
    const w = this.world, S = w.size;
    const def = BUILDINGS[type];
    const pop = (this.members.get(s.id) || []).length;
    let [r0, r1] = def.ring || [2, 12];
    r1 += Math.floor(pop / 20);
    if (type === 'farm' || type === 'pen' || type === 'mine') r0 += Math.floor(pop / 14);
    const cands = [];
    for (let y = Math.max(0, s.y - r1); y <= Math.min(S - 1, s.y + r1); y++) {
      for (let x = Math.max(0, s.x - r1); x <= Math.min(S - 1, s.x + r1); x++) {
        const d = hypot(x - s.x, y - s.y);
        if (d < r0 || d > r1) continue;
        const i = y * S + x;
        if (!w.isLandI(i) || w.land[i] !== s.landmass || w.building[i] || !w.explored[i]) continue;
        if (w.h[i] >= 9) continue;
        const res = w.res[i];
        if (res === RES.ROCK || res === RES.ORE) continue;
        if (def.flat && (w.biome[i] === BIOME.MOUNTAIN || w.biome[i] === BIOME.SNOW || w.biome[i] === BIOME.HILLS)) continue;
        if (def.shore ? !w.coast[i] : (type !== 'farm' && w.coast[i] && R() < 0.7)) continue;
        if (type === 'campfire' && x === s.x && y === s.y) { cands.push([-10, i]); continue; }
        if (def.hilly && !(w.h[i] >= 6 || w.biome[i] === BIOME.HILLS || w.biome[i] === BIOME.MOUNTAIN)) continue;
        let crowded = false;
        // growing towns pack their homes and halls shoulder to shoulder
        const dense = (type === 'home' && pop > 30) || pop > 70;
        if (!dense) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (!w.inBounds(x + dx, y + dy)) continue;
          const bid = w.building[(y + dy) * S + x + dx];
          if (!bid) continue;
          const nb = this.buildingById.get(bid);
          if (!(type === 'farm' && nb && nb.type === 'farm')) { crowded = true; break; }
        }
        if (crowded) continue;
        const score = d + (res !== RES.NONE ? 2.5 : 0) + R() * 2.2 + Math.abs(w.h[i] - w.h[s.y * S + s.x]) * 0.6;
        cands.push([score, i]);
      }
    }
    if (!cands.length) return -1;
    cands.sort((a, b) => a[0] - b[0]);
    return cands[0][1];
  }

  resourceNeed(s) {
    const m = this.members.get(s.id);
    const pop = m ? m.length : 1;
    const need = { wood: 0, stone: 0, ore: 0 };
    for (const b of this.buildings) {
      if (b.settlementId !== s.id || !this.needsWork(b) || b.funded || !b.cost) continue;
      for (const k in b.cost) if (need[k] !== undefined) need[k] += b.cost[k];
    }
    const targets = {
      wood: (25 + pop * 1.2 + need.wood + (this.fx.roles.has('maker') ? 10 : 0)) * (s.policy?.forest === 'clear' ? 1.6 : 1),
      stone: (this.lv('shelter') >= 2 || this.lv('society') >= 2 || need.stone ? 12 + pop * 0.8 : 0) + need.stone,
      ore: this.fx.ore ? 6 + pop * 0.4 + need.ore : 0,
    };
    return Object.keys(targets).filter((k) => targets[k] > 0 && s.stock[k] < targets[k])
      .sort((a, b) => s.stock[a] / targets[a] - s.stock[b] / targets[b]);
  }

  tryFund(b, s) {
    for (const k in b.cost) if ((s.stock[k] || 0) < b.cost[k]) return false;
    for (const k in b.cost) s.stock[k] -= b.cost[k];
    b.funded = true;
    return true;
  }
  missingFor(b, s) {
    for (const k in b.cost) if ((s.stock[k] || 0) < b.cost[k]) return k === 'goods' ? 'wood' : k;
    return null;
  }

  completeBuilding(b) {
    b.progress = 1;
    b.workers = 0;
    const s = this.settlementById.get(b.settlementId);
    if (b.upgrading) {
      b.upgrading = false;
      b.style = b.targetStyle;
      this.events.push({ type: 'built', id: b.id });
      return;
    }
    b.built = true;
    this.events.push({ type: 'built', id: b.id });
    const key = b.type === 'home' ? 'home' + b.style : b.type;
    if (!this.firstBuilt[key]) {
      this.firstBuilt[key] = true;
      const msgs = {
        campfire: `🔥 A fire now burns at the heart of ${s?.name}. Nights will never be as dark again.`,
        home0: `🛖 The first shelter was raised in ${s?.name}.`,
        farm: `🌾 The first field was sown near ${s?.name}.`,
        launchpad: `🚀 A launch pad rises over ${s?.name}. The sky is no longer the limit.`,
      };
      this.log(msgs[key] || `🏛️ The first ${this.buildingName(b).toLowerCase()} was completed in ${s?.name}.`, 'build');
    }
  }

  // ------------------------------------------------------------- new settlements
  findSettlementSite(s, needSail) {
    const w = this.world, S = w.size;
    let best = -1, bestS = -1e9;
    for (let k = 0; k < 1200; k++) {
      const i = Math.floor(R() * S * S);
      if (!w.isLandI(i) || !w.explored[i] || w.building[i] || w.res[i] !== RES.NONE) continue;
      const b = w.biome[i];
      if (b !== BIOME.GRASS && b !== BIOME.BEACH && b !== BIOME.FOREST && b !== BIOME.TUNDRA && b !== BIOME.DESERT) continue;
      const lm = w.landmasses[w.land[i]];
      if (lm.size < 35) continue;
      if (lm.id !== s.landmass && (this.sailLevel < 1 || needSail === false)) continue;
      const x = i % S, y = Math.floor(i / S);
      if (this.settlements.some((o) => hypot(o.x - x, o.y - y) < 15)) continue;
      const d = hypot(x - s.x, y - s.y);
      let food = 0, riches = 0;
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        if (w.inBounds(x + dx, y + dy)) { const j = (y + dy) * S + x + dx; if (w.res[j] === RES.BUSH) food += 1; if (w.res[j] === RES.TREE || w.res[j] === RES.PINE) food += 0.3; if (w.res[j] === RES.ORE) riches += 1; if (w.res[j] === RES.ROCK) riches += 0.4; }
      }
      // good seafarers think nothing of a long crossing to a big, rich land
      const far = lm.id !== s.landmass ? 1 + this.sailLevel * 0.7 : 1;
      const sc = food + riches * 0.5 + Math.log(lm.size) * 0.8 - d * 0.08 / far + (b === BIOME.GRASS ? 2 : 0) + R() * 2;
      if (sc > bestS) { bestS = sc; best = i; }
    }
    return best;
  }

  relocate(group, s, ns, label) {
    const w = this.world;
    const crossSea = ns.landmass !== s.landmass;
    for (const a of group) {
      a.settlementId = ns.id;
      a.homeId = 0;
      a.action = { type: 'migrate', tx: ns.x + 0.5 + (R() - 0.5) * 2, ty: ns.y + 0.5 + (R() - 0.5) * 2, time: 2, phase: 'move', elapsed: 0, sail: true, urgent: true, label, icon: crossSea ? '⛵' : '🎒' };
      a.say(crossSea ? '⛵' : '🎒', 60);
    }
    void w;
    return crossSea;
  }

  considerMigration(s, members) {
    const pop = members.length;
    if (pop < 28 || this.settlements.length >= 30) return;
    const pressure = (this.fx.unlock.has('home') && this.housing(s) < pop + 2) || s.stock.food / pop < 2 || pop > 70 + this.lv('shelter') * 55;
    if (!pressure && R() > 0.25) return;
    const gov = this.factions.get(s.factionId);
    const best = this.findSettlementSite(s, gov && gov.creed.taboo === 'water' ? false : undefined);
    if (best < 0) return;
    const S = this.world.size;
    const couples = members.filter((a) => a.isAdult && a.partnerId && a.sex === 'F' && a.age < 40)
      .map((a) => [a.ideals.wander + (this.agentById.get(a.partnerId)?.ideals.wander || 0) + R() * 0.6, a])
      .sort((p, q) => q[0] - p[0]).slice(0, 3 + Math.floor(R() * 2)).map((p) => p[1]);
    if (couples.length < 2) return;
    const ns = this.addSettlement(best % S, Math.floor(best / S));
    const group = new Set();
    for (const f of couples) {
      group.add(f);
      const m = this.agentById.get(f.partnerId);
      if (m) group.add(m);
      for (const cid of f.children) { const c = this.agentById.get(cid); if (c && c.isChild) group.add(c); }
    }
    const cross = this.relocate(group, s, ns, `Journeying to found ${ns.name}`);
    for (const k of ['food', 'wood', 'stone']) { const t = s.stock[k] * 0.2; s.stock[k] -= t; ns.stock[k] += t; }
    ns.stock.food += 10;
    const where = cross ? `across the sea to ${this.world.landmasses[ns.landmass].name}` : 'to new lands';
    this.log(`🎒 ${group.size} settlers left ${s.name} ${where} and founded ${ns.name}.`, 'explore');
    this.computeMembership();
  }

  // A faction breaks away and founds its own settlement.
  schism(s, f) {
    if (this.settlements.length >= 34) return;
    const best = this.findSettlementSite(s, f.creed.taboo === 'water' ? false : undefined);
    if (best < 0) return;
    const S = this.world.size;
    const members = (this.members.get(s.id) || []);
    const group = new Set();
    for (const a of members) {
      if (a.factionId !== f.id) continue;
      group.add(a);
      for (const cid of a.children) { const c = this.agentById.get(cid); if (c && c.isChild && c.settlementId === s.id) group.add(c); }
      const p = this.agentById.get(a.partnerId);
      if (p && !p.factionId && p.settlementId === s.id && R() < 0.6) group.add(p);
    }
    if (group.size < 4) return;
    const ns = this.addSettlement(best % S, Math.floor(best / S));
    ns.factionId = f.id;
    f.settlementId = ns.id;
    this.relocate(group, s, ns, `Following the ${f.name} to ${ns.name}`);
    const share = group.size / Math.max(1, members.length);
    for (const k of ['food', 'wood', 'stone', 'ore', 'goods']) { const t = s.stock[k] * share * 0.8; s.stock[k] -= t; ns.stock[k] += t; }
    this.stats.schisms++;
    this.factions.addTension(s.id, ns.id, f.creed.stance === 'predatory' || f.creed.stance === 'zealous' ? 1.5 : 0.5);
    this.log(`🔥 Schism! ${f.leaderName} led ${group.size} followers of the ${f.name} out of ${s.name}. They founded ${ns.name}, where “${f.creed.tenets[0]}”`, 'faction');
    this.computeMembership();
  }

  // ------------------------------------------------------------- stats
  sample(dt) {
    this.timers.sample += dt;
    this.kpWindow.push([this.time, this.knowledge.total]);
    while (this.kpWindow.length > 2 && this.time - this.kpWindow[0][0] > DAY) this.kpWindow.shift();
    if (this.timers.sample >= DAY / 4) {
      this.timers.sample = 0;
      const k0 = this.kpWindow[0];
      const span = (this.time - k0[0]) / DAY;
      this.kpRate = span > 0.05 ? (this.knowledge.total - k0[1]) / span : 0;
      this.daily.push({ t: this.time, pop: this.agents.length, space: this.space.population, kp: Math.round(this.kpRate), f: this.factions.active().length });
      if (this.daily.length > 2000) this.daily = this.daily.filter((_, i) => i % 2 === 0);
      this.world.exploredFrac = this.world.exploredFraction();
    }
    const y = this.year;
    if (y !== this.timers.year) {
      this.timers.year = y;
      const n = Math.max(1, this.agents.length);
      const genes = {};
      for (const g of GENES) genes[g] = Math.round(this.agents.reduce((t, a) => t + a.genes[g], 0) / n * 1000) / 1000;
      this.history.push({ year: y, pop: this.agents.length, era: this.era, known: this.knowledge.known, genes, ideals: { ...this.avgIdeals }, space: this.space.population });
    }
  }

  // ------------------------------------------------------------- save/load
  serialize() {
    return {
      v: 4, rngState: this.rngState, anchorWall: this.anchorWall, anchorSim: this.anchorSim, seed: this.seed, langSeed: this.langSeed, planet: this.planet, contacts: this.contacts.serialize(), society: this.society.serialize(), outbox: this.outbox, time: this.time, civName: this.civName, savedAt: Date.now(), wanderers: this.wanderers,
      world: this.world.serialize(),
      agents: this.agents.map((a) => a.serialize()),
      settlements: roundDeep(this.settlements),
      knowledge: roundDeep({ ...this.knowledge, contrib: this.prunedContrib() }), ages: this.ages, factions: roundDeep(this.factions.serialize()),
      chronicle: this.chronicle, stats: this.stats, history: roundDeep(this.history), daily: roundDeep(this.daily),
      buildings: roundDeep(this.buildings), animals: roundDeep(this.animals), graves: roundDeep(this.graves),
      milestones: this.milestones, firstBuilt: this.firstBuilt, galaxyDone: this.galaxyDone, extinct: this.extinct, extinctAt: this.extinctAt, worldNo: this.worldNo, nextFortune: this.nextFortune || 0,
      space: this.space.serialize(), homeLandmass: this.homeLandmass,
      ids: { b: this.nextBuildingId, an: this.nextAnimalId, s: this.nextSettlementId, a: this.nextAgentId },
    };
  }

  prunedContrib() {
    const out = {};
    for (const [d, m] of Object.entries(this.knowledge.contrib)) {
      out[d] = Object.fromEntries(Object.entries(m).filter(([id]) => this.agentById.has(+id)).sort((a, b) => b[1] - a[1]).slice(0, 15));
    }
    return out;
  }

  static deserialize(o) {
    if (o.v !== 4) throw new Error('Old save format');
    const sim = new Simulation();
    sim.baseState(o.seed, o.langSeed ?? o.seed);
    sim.rngState = o.rngState;
    sim.nextAgentId = o.ids.a;
    sim.anchorWall = o.anchorWall;
    sim.anchorSim = o.anchorSim;
    sim.authoritative = true;
    sim.withContext(() => Simulation.fill(sim, o));
    return sim;
  }

  // When the world grew around its home islands, everything on the map moves to match.
  static shiftSave(o, d) {
    const mv = (p) => { if (p && typeof p.x === 'number') { p.x += d; p.y += d; } };
    for (const a of o.agents) mv(a);
    for (const an of o.animals) { mv(an); if (typeof an.tx === 'number') { an.tx += d; an.ty += d; } }
    for (const b of o.buildings) mv(b);
    for (const g of o.graves || []) mv(g);
    for (const st of o.settlements) { mv(st); for (const k of ['cemetery', 'cemeteryLow', 'pyre', 'platform']) mv(st[k]); }
  }

  static fill(sim, o) {
    sim.planet = o.planet ?? 0;
    sim.outbox = o.outbox || [];
    sim.time = o.time;
    sim.civName = o.civName;
    sim.wanderers = o.wanderers;
    sim.world = World.deserialize(o.world, sim.lang);
    if (sim.world.grewFrom) Simulation.shiftSave(o, (sim.world.size - sim.world.grewFrom) >> 1);
    sim.space = Universe.deserialize(o.seed, sim.lang, o.space);
    sim.knowledge = o.knowledge;
    sim.ages = o.ages;
    sim.factions = new Factions(sim, o.factions);
    sim.contacts = new Contacts(sim, o.contacts);
    sim.society = new Society(sim, o.society);
    sim.world.tempOffset = o.planet !== undefined ? cradleWorld(o.planet).tempOffset : 0;
    sim.chronicle = o.chronicle || [];
    sim.stats = { ...sim.stats, ...o.stats };
    sim.history = o.history || [];
    sim.daily = o.daily || [];
    sim.milestones = o.milestones || {};
    sim.firstBuilt = o.firstBuilt || {};
    sim.galaxyDone = o.galaxyDone;
    sim.extinct = o.extinct;
    sim.extinctAt = o.extinctAt || o.time;
    sim.homeLandmass = o.homeLandmass;
    sim.worldNo = o.worldNo || 1;
    sim.nextFortune = o.nextFortune || 0;
    sim.species = speciesFor(sim.planet, sim.worldNo);
    sim.recomputeEffects();
    for (const s of o.settlements) { sim.settlements.push(s); sim.settlementById.set(s.id, s); }
    for (const b of o.buildings) {
      b.workers = 0; b.tenders = 0;
      sim.buildings.push(b); sim.buildingById.set(b.id, b);
      sim.world.building[sim.world.idx(b.x, b.y)] = b.id;
    }
    for (const an of o.animals) { sim.animals.push(an); sim.animalById.set(an.id, an); }
    sim.graves = o.graves || [];
    // burial grounds are not built on
    for (const st of sim.settlements) for (const k of ['cemetery', 'cemeteryLow', 'pyre']) if (st[k]) sim.society.markPlot(st, st[k]);
    for (const ao of o.agents) { ao.action = null; sim.addAgent(new Agent(ao)); }
    sim.nextBuildingId = o.ids.b; sim.nextAnimalId = o.ids.an; sim.nextSettlementId = o.ids.s;
    sim.computeMembership();
  }
}
