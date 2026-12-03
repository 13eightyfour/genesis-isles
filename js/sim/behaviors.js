// Decision making (utility-ish priorities) and action execution for agents.
import { DAY, ADULT_AGE, TODDLER_AGE } from './constants.js';
import { RES, ROAD } from './world.js';
import { clamp, random, hypot } from './rng.js';
import { DOMAINS } from './knowledge.js';

const R = random;
const FOOD_RES = (r) => r === RES.BUSH;
const WOOD_RES = (r) => r === RES.TREE || r === RES.PINE || r === RES.PALM;

// ---------------------------------------------------------------- helpers
function tilePos(sim, i, a, offset = 0.42) {
  const S = sim.world.size;
  const cx = (i % S) + 0.5, cy = Math.floor(i / S) + 0.5;
  if (!a) return [cx, cy];
  let dx = a.x - cx, dy = a.y - cy;
  const d = hypot(dx, dy) || 1;
  return [cx + (dx / d) * offset, cy + (dy / d) * offset];
}
function near(sim, x, y, spread = 0.7) {
  return [x + 0.5 + (R() - 0.5) * spread * 2, y + 0.5 + (R() - 0.5) * spread * 2];
}
function act(type, tx, ty, time, extra = {}) {
  return { type, tx, ty, time, phase: 'move', elapsed: 0, stuck: 0, ...extra };
}
function sameLand(sim, a, i) {
  const w = sim.world;
  const here = w.land[w.tileOf(a.x, a.y)];
  return here < 0 || w.land[i] === here;
}
function workRate(a, skill) {
  return (0.7 + a.genes.strength * 0.6) * (0.75 + a.skill(skill) * 0.5);
}

// ---------------------------------------------------------------- decide
// visitors from other worlds wander, look around and talk to locals
export function decideVisitor(a, sim) {
  const r = R();
  let plan = null;
  if (r < 0.45) {
    const t = sim.nearestAgent(a, 12, (o) => !o.visitor && o.isAdult && !(o.action && (o.action.urgent || o.action.type === 'sleep')));
    if (t) plan = act('chat', t.x, t.y, 24, { targetId: t.id, icon: '👽', label: 'Talking with ' + t.name });
  }
  if (!plan) {
    const s = sim.settlementOf(a);
    const cx = s ? s.x + 0.5 : a.x, cy = s ? s.y + 0.5 : a.y;
    const ang = R() * Math.PI * 2, d = 1 + R() * 6;
    const tx = cx + Math.cos(ang) * d, ty = cy + Math.sin(ang) * d;
    plan = sim.world.isLand(Math.floor(tx), Math.floor(ty)) ? act('wander', tx, ty, 8, { label: 'Looking around in wonder', icon: '✨' }) : act('idle', a.x, a.y, 15, { label: 'Watching the locals' });
  }
  set(a, plan);
}

export function decide(a, sim) {
  const n = a.needs;
  // a battle interrupted still leaves its mark
  if (a.doomed) {
    if (a.doomed === 'killed') { a.doomed = null; return sim.killAgent(a, 'war'); }
    a.doomed = null; a.health = Math.max(0.05, a.health - 0.55);
  }
  const night = sim.restTime;
  let plan = null;

  if (a.onWater(sim)) {
    // only the act of sailing keeps you on water; head back to land
    plan = planReturn(a, sim);
    if (plan) return set(a, plan);
  }
  if (n.water < 0.32) plan = planDrink(a, sim);
  if (!plan && n.food < 0.38) plan = planEat(a, sim);
  if (!plan && n.warmth < 0.3) plan = planWarm(a, sim);
  if (!plan && (n.energy < 0.12 || (night && n.energy < 0.8) || (a.sick > 0 && R() < 0.5))) plan = planSleep(a, sim);
  if (!plan) {
    const s = sim.settlementOf(a);
    if (s && s.activeFestival && R() < 0.85) plan = planCelebrate(a, sim, s);
  }
  if (!plan && a.isChild) plan = planChild(a, sim);
  if (!plan && a.isAdult) {
    if (a.partnerId && sim.ltod > 0.6 && R() < 0.5) plan = planMate(a, sim);
    if (!plan && !a.partnerId && R() < 0.12) plan = planCourt(a, sim);
    if (!plan && n.social < 0.32 && R() < 0.6) plan = planSocial(a, sim);
    if (!plan && n.food < 0.6 && R() < 0.5) plan = planEat(a, sim, true);
    if (!plan && !night && sim.ltod > 0.24 && sim.ltod < 0.78) plan = planWork(a, sim);
  }
  if (!plan) plan = planLeisure(a, sim);
  set(a, plan);
}

function set(a, plan) {
  a.action = plan;
  a.decideTimer = 8 + R() * 6;
  if (plan && plan.icon) a.say(plan.icon, Math.min(40, plan.time || 20));
}

// ---------------------------------------------------------------- plans
function planReturn(a, sim) {
  const w = sim.world;
  const s = sim.settlementOf(a);
  if (s) { const [x, y] = near(sim, s.x, s.y, 1.5); return act('travel', x, y, 1, { sail: true, urgent: true, label: 'Sailing home' }); }
  const i = w.findNearest(a.x, a.y, 40, (k) => w.isLandI(k));
  if (i < 0) return null;
  const [x, y] = tilePos(sim, i);
  return act('travel', x, y, 1, { sail: true, urgent: true, label: 'Heading for land' });
}

function planDrink(a, sim) {
  const w = sim.world;
  const s = sim.settlementOf(a);
  if (sim.fx.wells && s && hypot(a.x - s.x, a.y - s.y) < 18) {
    const [x, y] = near(sim, s.x, s.y, 1.4);
    return act('drink', x, y, 8, { urgent: true, icon: '💧', label: 'Drinking at the well' });
  }
  const i = w.findNearest(a.x, a.y, 34, (k) => w.coast[k] && sameLand(sim, a, k));
  if (i < 0) return act('drink', a.x, a.y, 8, { urgent: true, label: 'Drinking' });
  // stand at the water's edge
  const S = w.size, x = i % S, y = (i / S) | 0;
  let wx = x + 0.5, wy = y + 0.5;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (!w.isLand(x + dx, y + dy)) { wx += dx * 0.38; wy += dy * 0.38; break; }
  }
  return act('drink', wx, wy, 10, { urgent: true, icon: '💧', label: 'Drinking from the sea-spring' });
}

function planEat(a, sim, casual = false) {
  if (a.carry && a.carry.type === 'food' && a.carry.amount > 0) {
    return act('eat', a.x, a.y, 6, { fromCarry: true, urgent: !casual, icon: '🍖', label: 'Eating' });
  }
  const s = sim.settlementOf(a);
  const pop = s ? (sim.members.get(s.id) || []).length : 0;
  const barred = s && s.policy && s.policy.food === 'hoard' && a.factionId !== s.hoardFaction && s.stock.food < pop * 1.5;
  if (s && s.stock.food >= 1 && !barred) {
    const [x, y] = sim.stockPoint(s, a);
    return act('eat', x, y, 10, { urgent: !casual, icon: '🍖', label: 'Eating a meal' });
  }
  if (barred && !casual && a.thoughts[0]?.text !== 'The stores are locked to people like me.') a.addThought(sim, 'The stores are locked to people like me.');
  if (casual) return null;
  const w = sim.world;
  const i = w.findNearest(a.x, a.y, 30, (k) => FOOD_RES(w.res[k]) && w.resAmt[k] >= 1 && w.explored[k] && sameLand(sim, a, k));
  if (i >= 0) {
    const [x, y] = tilePos(sim, i, a);
    return act('gather', x, y, gatherTime(a, sim, 'forage'), { tile: i, eatNow: true, urgent: true, icon: '🫐', label: 'Foraging for a meal' });
  }
  if (sim.fx.fisher) { const f = planFish(a, sim); if (f) { f.eatNow = true; f.urgent = true; return f; } }
  return planExplore(a, sim, true);
}

function planWarm(a, sim) {
  const b = sim.nearestWarmth(a);
  if (!b) {
    // no fire yet: huddle with someone, or shelter among trees
    const other = sim.nearestAgent(a, 30, (o) => !o.onWater(sim));
    if (other) return act('warm', other.x + (R() - 0.5) * 0.5, other.y + (R() - 0.5) * 0.5, 160, { urgent: true, icon: '🥶', label: 'Huddling with ' + other.name + ' for warmth' });
    const w = sim.world;
    const i = w.findNearest(a.x, a.y, 15, (k) => (w.res[k] === RES.TREE || w.res[k] === RES.PINE) && sameLand(sim, a, k));
    if (i >= 0) { const [x, y] = tilePos(sim, i, a, 0.2); return act('warm', x, y, 160, { urgent: true, icon: '🥶', label: 'Sheltering under the trees' }); }
    return null;
  }
  const [x, y] = near(sim, b.x, b.y, b.type === 'campfire' ? 1.1 : 0.4);
  return act('warm', x, y, 160, { urgent: true, icon: '🔥', label: 'Warming up' });
}

function planSleep(a, sim) {
  const home = a.homeId && sim.buildingById.get(a.homeId);
  let x, y;
  if (home && home.built) [x, y] = near(sim, home.x, home.y, 0.3);
  else {
    const fire = sim.nearestBuilding(a, 'campfire');
    const s = sim.settlementOf(a);
    const sleeper = !fire && sim.nearestAgent(a, 25, (o) => o.action && o.action.type === 'sleep');
    if (fire) [x, y] = near(sim, fire.x, fire.y, 1.4);
    else if (sleeper) [x, y] = [sleeper.x + (R() - 0.5) * 0.6, sleeper.y + (R() - 0.5) * 0.6];
    else if (s) [x, y] = near(sim, s.x, s.y, 0.4);
    else [x, y] = [a.x, a.y];
  }
  return act('sleep', x, y, DAY * 0.55, { urgent: a.needs.energy < 0.12, icon: '💤', label: 'Sleeping' });
}

function planChild(a, sim) {
  const mom = sim.agentById.get(a.motherId) || sim.agentById.get(a.fatherId);
  if (a.age < TODDLER_AGE && mom) {
    return act('follow', mom.x, mom.y, 30, { targetId: mom.id, label: 'Toddling after ' + mom.name });
  }
  const s = sim.settlementOf(a);
  const r = R();
  if (r < 0.3 && sim.fx.language) {
    const teacher = sim.nearestAgent(a, 15, (o) => o.isAdult && (o.role === 'scholar' || o.id === a.motherId || o.id === a.fatherId) && o.action && o.action.phase === 'work');
    if (teacher) return act('learn', teacher.x + (R() - 0.5), teacher.y + (R() - 0.5), 60, { targetId: teacher.id, icon: '📖', label: 'Learning from ' + teacher.name });
  }
  if (r < 0.6) {
    const friend = sim.nearestAgent(a, 12, (o) => o.isChild && o.age >= TODDLER_AGE);
    if (friend) return act('play', friend.x, friend.y, 40, { targetId: friend.id, icon: '⚽', label: 'Playing with ' + friend.name });
  }
  const cx = s ? s.x : a.x, cy = s ? s.y : a.y;
  const ang = R() * Math.PI * 2, d = 1 + R() * 5;
  const tx = cx + 0.5 + Math.cos(ang) * d, ty = cy + 0.5 + Math.sin(ang) * d;
  if (!sim.world.isLand(Math.floor(tx), Math.floor(ty))) return act('idle', a.x, a.y, 15, { label: 'Daydreaming' });
  return act('wander', tx, ty, 10, { label: 'Exploring the village' });
}

function planMate(a, sim) {
  const p = sim.agentById.get(a.partnerId);
  if (!p || !p.isAdult) return null;
  const female = a.sex === 'F' ? a : p.sex === 'F' ? p : null;
  if (!female || !female.fertile(sim)) return null;
  if (!sim.canGrow(sim.settlementOf(a))) return null;
  return act('mate', p.x, p.y, 20, { targetId: p.id, label: 'Spending time with ' + p.name });
}

function planCourt(a, sim) {
  if (a.age > 50) return null;
  const s = sim.settlementOf(a);
  let best = null, bestS = -1e9;
  // siblings are only considered when nobody else exists to choose from
  const strangers = sim.agents.some((o) => o !== a && !o.visitor && !o.partnerId && o.isAdult && o.sex !== a.sex && o.age <= 50 && !sim.isKin(a, o));
  for (const o of sim.agents) {
    if (o === a || o.visitor || o.partnerId || !o.isAdult || o.sex === a.sex || o.age > 50) continue;
    if (Math.abs(o.age - a.age) > 16) continue;
    if (sim.isParentChild(a, o) || (strangers && sim.isSibling(a, o))) continue;
    const d = hypot(o.x - a.x, o.y - a.y);
    if (d > 40 && o.settlementId !== a.settlementId) continue;
    let sc = (a.friends[o.id] || 0) * 2 - d * 0.03 + R() * 0.6;
    for (const k of ['progress', 'community', 'faith', 'wander']) sc -= Math.abs(a.ideals[k] - o.ideals[k]) * 0.3;
    if (o.settlementId === a.settlementId) sc += 0.4;
    if (sc > bestS) { bestS = sc; best = o; }
  }
  void s;
  if (!best) return null;
  return act('court', best.x, best.y, 25, { targetId: best.id, icon: '💗', label: 'Courting ' + best.name });
}

function planSocial(a, sim) {
  let target = null;
  const ids = Object.keys(a.friends).sort((x, y) => a.friends[y] - a.friends[x]);
  for (const id of ids.slice(0, 3)) {
    const f = sim.agentById.get(+id);
    if (f && hypot(f.x - a.x, f.y - a.y) < 25 && !(f.action && f.action.urgent)) { target = f; break; }
  }
  if (!target) target = sim.nearestAgent(a, 14, (o) => o.isAdult && !(o.action && (o.action.urgent || o.action.type === 'sleep')));
  if (!target) return null;
  return act('chat', target.x, target.y, 24, { targetId: target.id, icon: '💬', label: 'Chatting with ' + target.name });
}

function gatherTime(a, sim, skill) {
  return 24 / (sim.gatherMult * workRate(a, skill));
}

function planGather(a, sim, kind) {
  const w = sim.world;
  let pred;
  if (kind === 'food') pred = (k) => FOOD_RES(w.res[k]) && w.resAmt[k] >= 1;
  else if (kind === 'wood') pred = (k) => WOOD_RES(w.res[k]) && w.resAmt[k] >= 1.5;
  else if (kind === 'stone') pred = (k) => w.res[k] === RES.ROCK && w.resAmt[k] >= 2;
  else if (kind === 'ore') pred = (k) => w.res[k] === RES.ORE && w.resAmt[k] >= 2;
  const i = w.findNearest(a.x, a.y, 32, (k) => pred(k) && w.explored[k] && sameLand(sim, a, k) && !w.building[k]);
  if (i < 0) return null;
  const [x, y] = tilePos(sim, i, a);
  const skill = kind === 'food' ? 'forage' : 'labor';
  const icon = kind === 'food' ? '🫐' : kind === 'wood' ? '🪓' : '⛏️';
  const label = kind === 'food' ? 'Picking berries' : kind === 'wood' ? 'Chopping wood' : kind === 'stone' ? 'Quarrying stone' : 'Mining ore';
  return act('gather', x, y, gatherTime(a, sim, skill) * (kind === 'stone' || kind === 'ore' ? 1.3 : 1), { tile: i, kind, icon, label });
}

function planFish(a, sim) {
  const w = sim.world, S = w.size;
  const i = w.findNearest(a.x, a.y, 30, (k) => {
    if (!w.coast[k] || !sameLand(sim, a, k)) return false;
    const x = k % S, y = (k / S) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (w.inBounds(nx, ny) && !w.isLand(nx, ny) && w.fish[ny * S + nx] >= 1) return true;
    }
    return false;
  });
  if (i < 0) return null;
  const x = i % S, y = (i / S) | 0;
  let water = -1, wx = x + 0.5, wy = y + 0.5;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx, ny = y + dy;
    if (w.inBounds(nx, ny) && !w.isLand(nx, ny) && w.fish[ny * S + nx] >= 1) { water = ny * S + nx; wx += dx * 0.4; wy += dy * 0.4; break; }
  }
  return act('fish', wx, wy, 40 / (sim.gatherMult * (0.75 + a.skill('fish') * 0.5)), { tile: water, icon: '🎣', label: 'Fishing' });
}

function planHunt(a, sim) {
  const prey = sim.nearestAnimal(a, 30);
  if (!prey) return null;
  return act('hunt', prey.x, prey.y, 5, { targetId: prey.id, chase: 0, icon: '🏹', label: 'Hunting a ' + prey.kind });
}

function planFarm(a, sim) {
  const s = sim.settlementOf(a);
  if (!s) return null;
  let best = null, bestS = -1e9;
  for (const b of sim.buildings) {
    if (b.type !== 'farm' || !b.built || b.settlementId !== s.id) continue;
    const sc = -b.tenders * 3 - hypot(b.x - a.x, b.y - a.y) * 0.05 + (1 - b.growth);
    if (sc > bestS) { bestS = sc; best = b; }
  }
  if (!best) return null;
  best.tenders++;
  const [x, y] = near(sim, best.x, best.y, 0.35);
  return act('farm', x, y, 110, { bid: best.id, icon: '🌾', label: 'Tending the fields' });
}

function planBuild(a, sim) {
  const s = sim.settlementOf(a);
  if (!s) return null;
  let site = null, bestD = 1e9;
  for (const b of sim.buildings) {
    if (!sim.needsWork(b) || b.settlementId !== s.id) continue;
    const d = hypot(b.x - a.x, b.y - a.y) + b.workers * 6 + (b.funded ? 0 : 3);
    if (d < bestD) { bestD = d; site = b; }
  }
  if (!site) return null;
  if (!site.funded) {
    if (!sim.tryFund(site, s)) {
      // fetch what is missing
      const miss = sim.missingFor(site, s);
      if (miss) return planGather(a, sim, miss);
      return null;
    }
  }
  site.workers++;
  const [x, y] = near(sim, site.x, site.y, 0.6);
  return act('build', x, y, 150, { bid: site.id, icon: '🔨', label: site.upgrade ? 'Renovating a home' : 'Building a ' + sim.buildingName(site).toLowerCase() });
}

function planResearch(a, sim) {
  const s = sim.settlementOf(a);
  const b = sim.bestResearchSite(s, a);
  let x, y;
  if (b) [x, y] = near(sim, b.x, b.y, 0.7);
  else if (s) [x, y] = near(sim, s.x, s.y, 2);
  else [x, y] = [a.x, a.y];
  const domain = a.focusDomain(sim);
  return act('research', x, y, 260, { bid: b ? b.id : 0, domain, icon: '💡', label: `Studying ${DOMAINS[domain].label.toLowerCase()}` });
}

function planCraft(a, sim) {
  const s = sim.settlementOf(a);
  if (!s || s.stock.wood < 3 || s.stock.stone < 1) return null;
  const b = sim.nearestBuildingOf(s, ['factory', 'forge', 'workshop'], a);
  const [x, y] = b ? near(sim, b.x, b.y, 0.6) : near(sim, s.x, s.y, 2);
  return act('craft', x, y, 120, { bid: b ? b.id : 0, icon: '🛠️', label: 'Crafting tools' });
}

function planPreach(a, sim) {
  const s = sim.settlementOf(a);
  const b = s && sim.nearestBuildingOf(s, ['temple', 'shrine', 'campfire'], a);
  const f = sim.factions.of(a);
  let x, y;
  if (b) [x, y] = near(sim, b.x, b.y, 0.9);
  else if (s) [x, y] = near(sim, s.x, s.y, 2);
  else [x, y] = [a.x, a.y];
  return act('preach', x, y, 200, { bid: b ? b.id : 0, icon: '📣', label: f ? `Preaching the creed of the ${f.name}` : 'Speaking to anyone who will listen' });
}

function planHeal(a, sim) {
  const p = sim.nearestAgent(a, 30, (o) => o.settlementId === a.settlementId && (o.sick > 0 || o.health < 0.6));
  if (!p) return null;
  return act('heal', p.x, p.y, 30, { targetId: p.id, icon: '🩹', label: 'Tending to ' + p.name });
}

function planExplore(a, sim, desperate = false) {
  const w = sim.world, S = w.size;
  const canSail = sim.sailLevel > 0 && a.isAdult && (a.role === 'explorer' || desperate === 'sail');
  let best = -1, bestS = -1e9;
  // better boats reach further, and seafarers are drawn past the horizon
  const R0 = canSail ? 50 + sim.sailLevel * 25 : 30;
  for (let k = 0; k < 90; k++) {
    const ang = R() * Math.PI * 2, d = 4 + R() * R0;
    const x = Math.floor(a.x + Math.cos(ang) * d), y = Math.floor(a.y + Math.sin(ang) * d);
    if (!w.inBounds(x, y)) continue;
    const i = y * S + x;
    if (w.explored[i]) continue;
    const land = w.isLandI(i);
    if (!land && !canSail) continue;
    if (land && !canSail && !sameLand(sim, a, i)) continue;
    const sc = -d * (canSail ? 0.05 / (1 + sim.sailLevel) : 0.05) + (land ? 1 : 0) + R();
    if (sc > bestS) { bestS = sc; best = i; }
  }
  if (best < 0) {
    if (desperate) {
      const ang = R() * Math.PI * 2;
      const tx = a.x + Math.cos(ang) * 6, ty = a.y + Math.sin(ang) * 6;
      if (w.isLand(Math.floor(tx), Math.floor(ty))) return act('wander', tx, ty, 5, { label: 'Searching for food' });
    }
    return null;
  }
  const [x, y] = tilePos(sim, best);
  return act('explore', x, y, 8, { sail: canSail, icon: canSail ? '⛵' : '🧭', label: canSail ? 'Sailing into the unknown' : 'Exploring' });
}

function planLaunch(a, sim) {
  const pad = sim.buildings.find((b) => b.built && (b.type === 'spaceport' || b.type === 'launchpad'));
  void a;
  if (!pad || !sim.space.wantsCrew(sim)) return null;
  const [x, y] = near(sim, pad.x, pad.y, 0.5);
  return act('launch', x, y, 60, { bid: pad.id, icon: '🚀', label: 'Preparing for launch' });
}

function planCelebrate(a, sim, s) {
  const f = sim.society.festivalOf(s);
  if (!f) return null;
  const fire = sim.nearestBuilding(a, 'campfire');
  const cx = fire && fire.settlementId === s.id ? fire.x : s.x, cy = fire && fire.settlementId === s.id ? fire.y : s.y;
  const ang = R() * Math.PI * 2, d = 0.8 + R() * 1.8;
  const tx = cx + 0.5 + Math.cos(ang) * d, ty = cy + 0.5 + Math.sin(ang) * d;
  if (!sim.world.isLand(Math.floor(tx), Math.floor(ty))) return null;
  return act('celebrate', tx, ty, 60 + R() * 60, { icon: f.icon, label: `Celebrating the ${f.name}` });
}

function planWarrior(a, sim) {
  const s = sim.settlementOf(a);
  if (!s) return null;
  const wars = sim.society.warsOf(s.id);
  if (wars.length) {
    // stand watch on the side facing the enemy
    const foe = sim.settlementById.get(sim.society.enemyOf(wars[0], s.id));
    if (foe) {
      const d = hypot(foe.x - s.x, foe.y - s.y) || 1;
      const tx = s.x + 0.5 + (foe.x - s.x) / d * 4 + (R() - 0.5) * 2, ty = s.y + 0.5 + (foe.y - s.y) / d * 4 + (R() - 0.5) * 2;
      if (sim.world.isLand(Math.floor(tx), Math.floor(ty)) && sameLand(sim, a, sim.world.tileOf(tx, ty))) return act('guard', tx, ty, 150, { icon: '🛡️', label: `Standing watch against ${foe.name}` });
    }
  }
  const [x, y] = near(sim, s.x, s.y, 2.5);
  return act('drill', x, y, 120, { icon: '🥋', label: 'Training to fight' });
}

function planMine(a, sim) {
  const s = sim.settlementOf(a);
  const b = s && sim.nearestBuildingOf(s, ['mine'], a);
  if (!b) return null;
  const [x, y] = near(sim, b.x, b.y, 0.5);
  return act('mine', x, y, 110, { bid: b.id, icon: '⛏️', label: 'Working the mine' });
}

function planHerd(a, sim) {
  const s = sim.settlementOf(a);
  const b = s && sim.nearestBuildingOf(s, ['pen'], a);
  if (!b) return null;
  const [x, y] = near(sim, b.x, b.y, 0.55);
  return act('herd', x, y, 100, { bid: b.id, icon: '🐑', label: 'Tending the herd' });
}

function planLabor(a, sim) {
  const s = sim.settlementOf(a);
  if (!s) return null;
  const want = sim.resourceNeed(s);
  for (const kind of want) {
    const p = planGather(a, sim, kind);
    if (p) return p;
  }
  return null;
}

function planWork(a, sim) {
  let p = null;
  // in a small band everyone pitches in on construction
  const m = sim.members.get(a.settlementId);
  if (m && m.length < 10 && a.role !== 'builder' && R() < 0.3) { p = planBuild(a, sim); if (p) return p; }
  switch (a.role) {
    case 'forager': p = planGather(a, sim, 'food'); break;
    case 'hunter': p = planHunt(a, sim) || planGather(a, sim, 'food'); break;
    case 'fisher': p = planFish(a, sim) || planGather(a, sim, 'food'); break;
    case 'farmer': p = planFarm(a, sim) || planGather(a, sim, 'food'); break;
    case 'laborer': p = planLabor(a, sim); break;
    case 'builder': p = planBuild(a, sim) || planLabor(a, sim); break;
    case 'scholar': p = planResearch(a, sim); break;
    case 'maker': p = planCraft(a, sim) || planLabor(a, sim); break;
    case 'speaker': p = planPreach(a, sim); break;
    case 'healer': p = planHeal(a, sim) || planResearch(a, sim); break;
    case 'explorer': p = planExplore(a, sim) || planResearch(a, sim); break;
    case 'voyager': p = planLaunch(a, sim) || planResearch(a, sim); break;
    case 'warrior': p = planWarrior(a, sim); break;
    case 'miner': p = planMine(a, sim) || planLabor(a, sim); break;
    case 'herder': p = planHerd(a, sim) || planGather(a, sim, 'food'); break;
  }
  return p || planGather(a, sim, 'food') || planResearch(a, sim);
}

function planLeisure(a, sim) {
  const s = sim.settlementOf(a);
  const r = R();
  const night = sim.isNight;
  const fire = sim.nearestBuilding(a, 'campfire');
  if ((night || r < 0.3) && fire) {
    const [x, y] = near(sim, fire.x, fire.y, 1.3);
    return act('sit', x, y, 90 + R() * 90, { label: 'Sitting by the fire', icon: night ? '✨' : '' });
  }
  if (r < 0.5 && a.isAdult) {
    const p = planSocial(a, sim);
    if (p) return p;
  }
  if (r < 0.7) {
    return act('ponder', a.x, a.y, 60 + R() * 60, { label: 'Lost in thought', icon: '💭' });
  }
  const cx = s ? s.x + 0.5 : a.x, cy = s ? s.y + 0.5 : a.y;
  const ang = R() * Math.PI * 2, d = 2 + R() * 7;
  const tx = cx + Math.cos(ang) * d, ty = cy + Math.sin(ang) * d;
  if (!sim.world.isLand(Math.floor(tx), Math.floor(ty))) return act('idle', a.x, a.y, 20, { label: 'Gazing at the sea' });
  return act('wander', tx, ty, 10, { label: 'Taking a stroll' });
}

// ---------------------------------------------------------------- movement
function passable(sim, x, y, sail) {
  const w = sim.world;
  const ix = Math.floor(x), iy = Math.floor(y);
  if (!w.inBounds(ix, iy)) return false;
  return sail || w.h[iy * w.size + ix] >= 3;
}

function moveToward(a, sim, tx0, ty0, dt, sail) {
  const w = sim.world;
  const ac = a.action;
  // follow a computed path if we have one
  let tx = tx0, ty = ty0;
  if (ac.path && ac.path.length) {
    [tx, ty] = ac.path[0];
    if (hypot(tx - a.x, ty - a.y) < 0.35) { ac.path.shift(); if (ac.path.length) [tx, ty] = ac.path[0]; else { tx = tx0; ty = ty0; } }
  }
  let dx = tx - a.x, dy = ty - a.y;
  let dist = hypot(dx, dy);
  if (dist < 0.12) { a.moving = false; return 'arrived'; }
  const onWater = w.h[w.tileOf(a.x, a.y)] < 3;
  let speed = (0.75 + a.genes.vigor * 0.5) * sim.speedMult * sim.species.speed;
  if (w.traffic[w.tileOf(a.x, a.y)] >= ROAD) speed *= 1.25; // well-trodden paths become roads
  if (a.age < ADULT_AGE) speed *= 0.65 + 0.35 * a.age / ADULT_AGE;
  if (a.age > a.lifespan * 0.85) speed *= 0.75;
  if (a.sick > 0) speed *= 0.6;
  if (onWater) speed = 1.3 * sim.sailSpeed;
  let remaining = Math.min(dist, speed * dt);
  a.moving = true;
  const act = a.action;
  while (remaining > 1e-4) {
    const step = Math.min(0.45, remaining);
    remaining -= step;
    dx = tx - a.x; dy = ty - a.y; dist = hypot(dx, dy);
    if (dist < 1e-4) break;
    let ux = dx / dist, uy = dy / dist;
    const s = Math.min(step, dist);
    let nx = a.x + ux * s, ny = a.y + uy * s;
    if (!passable(sim, nx, ny, sail)) {
      // try rotating around the obstacle, preferring the last successful side
      const side = act.side || (R() < 0.5 ? 1 : -1);
      let ok = false;
      for (const ang of [0.6, 1.2, 1.7, 2.3]) {
        for (const sd of [side, -side]) {
          const c = Math.cos(ang * sd), sn = Math.sin(ang * sd);
          const rx = ux * c - uy * sn, ry = ux * sn + uy * c;
          const px = a.x + rx * s, py = a.y + ry * s;
          if (passable(sim, px, py, sail)) { nx = px; ny = py; ux = rx; uy = ry; act.side = sd; ok = true; break; }
        }
        if (ok) break;
      }
      if (!ok) {
        act.stuck = (act.stuck || 0) + 1;
        if (act.stuck > 6 && !act.pathTried) {
          act.pathTried = true;
          const p = w.findPath(a.x, a.y, tx0, ty0, sail, 12000);
          if (p) { act.path = p; act.path.push([tx0, ty0]); act.stuck = 0; act.travel = 0; break; }
          a.moving = false; return 'stuck';
        }
        if (act.stuck > 25) { a.moving = false; return 'stuck'; }
        break;
      }
    }
    a.dir = Math.atan2(ux, uy);
    a.x = nx; a.y = ny;
    if (R() < 0.03) w.tread(w.tileOf(nx, ny));
  }
  act.travel = (act.travel || 0) + dt;
  // no progress (circling a bay)? plan a real route
  const dGoal = hypot(tx0 - a.x, ty0 - a.y);
  if (act.bestD === undefined || dGoal < act.bestD - 0.3) { act.bestD = dGoal; act.noProg = 0; }
  else act.noProg = (act.noProg || 0) + dt;
  if (act.noProg > 10 && !(act.path && act.path.length)) {
    if (act.pathTried) { a.moving = false; return 'stuck'; }
    act.pathTried = true;
    const p = w.findPath(a.x, a.y, tx0, ty0, sail, 12000);
    if (!p) { a.moving = false; return 'stuck'; }
    act.path = p; act.path.push([tx0, ty0]); act.noProg = 0; act.bestD = undefined;
  }
  if (act.travel > 500 && !act.sail) { a.moving = false; return 'stuck'; }
  return hypot(tx0 - a.x, ty0 - a.y) < 0.12 && !(act.path && act.path.length) ? 'arrived' : 'moving';
}

// ---------------------------------------------------------------- execution
const MEAL = 0.42;

export function runAction(a, sim, dt) {
  const ac = a.action;
  // targets that move
  if (ac.targetId && (ac.type === 'follow' || ac.type === 'chat' || ac.type === 'court' || ac.type === 'mate' || ac.type === 'heal' || ac.type === 'play' || ac.type === 'learn')) {
    const t = sim.agentById.get(ac.targetId);
    if (!t) { a.action = null; return; }
    if (ac.phase === 'move') {
      const off = ac.type === 'follow' ? 0.6 : 0.55;
      const ang = (a.id % 7) / 7 * Math.PI * 2;
      ac.tx = t.x + Math.cos(ang) * off; ac.ty = t.y + Math.sin(ang) * off;
    }
  }
  if (ac.type === 'hunt') {
    const prey = sim.animalById.get(ac.targetId);
    if (!prey) { a.action = null; return; }
    ac.tx = prey.x; ac.ty = prey.y;
    ac.chase = (ac.chase || 0) + dt;
    if (ac.chase > 180) { a.action = null; return; }
    if (ac.phase === 'move' && hypot(prey.x - a.x, prey.y - a.y) < 0.9) { ac.phase = 'work'; ac.tx = a.x; ac.ty = a.y; }
  }

  if (ac.phase === 'move') {
    // a people who can sail takes a boat when the way lies across water (so no one is stranded on another island)
    if (ac.sail === undefined && sim.sailLevel > 0) {
      const w = sim.world, here = w.land[w.tileOf(a.x, a.y)], there = w.land[w.tileOf(ac.tx, ac.ty)];
      ac.sail = here >= 0 && there >= 0 && here !== there;
    }
    const r = moveToward(a, sim, ac.tx, ac.ty, dt, !!ac.sail);
    if (r === 'stuck') { abort(a, sim); return; }
    if (r === 'arrived' || (ac.type === 'follow' && hypot(ac.tx - a.x, ac.ty - a.y) < 0.4)) {
      ac.phase = 'work';
      start(a, sim, ac);
    }
    return;
  }
  // work phase
  a.moving = false;
  ac.elapsed += dt;
  tick(a, sim, ac, dt);
  if (a.action !== ac) return;
  if (ac.elapsed >= ac.time) {
    a.action = null;
    finish(a, sim, ac);
  }
}

function abort(a, sim) {
  const ac = a.action;
  release(sim, ac);
  a.action = null;
}

function release(sim, ac) {
  if (!ac || !ac.bid) return;
  const b = sim.buildingById.get(ac.bid);
  if (!b) return;
  if (ac.type === 'farm' && b.tenders > 0) b.tenders--;
  if (ac.type === 'build' && b.workers > 0) b.workers--;
}

function start(a, sim, ac) {
  switch (ac.type) {
    case 'chat': {
      const t = sim.agentById.get(ac.targetId);
      if (t && (!t.action || (!t.action.urgent && t.action.type !== 'sleep' && t.action.type !== 'chat'))) {
        release(sim, t.action);
        t.action = { type: 'chat', tx: t.x, ty: t.y, time: ac.time, phase: 'work', elapsed: 0, targetId: a.id, passive: true, label: 'Chatting with ' + a.name };
        t.say('💬', 20);
        a.dir = Math.atan2(t.x - a.x, t.y - a.y);
        t.dir = Math.atan2(a.x - t.x, a.y - t.y);
      } else if (!t) a.action = null;
      break;
    }
    case 'court': {
      const t = sim.agentById.get(ac.targetId);
      if (t) { t.say('💗', 20); a.dir = Math.atan2(t.x - a.x, t.y - a.y); }
      break;
    }
    case 'mate': {
      const t = sim.agentById.get(ac.targetId);
      if (t) t.say('❤️', 20);
      break;
    }
    case 'raid': {
      const target = sim.settlementById.get(ac.targetSettlement);
      if (target) { target.raidedAt = sim.time; sim.stats.raids++; sim.factions.resolveRaid(a, target); }
      break;
    }
  }
}

function tick(a, sim, ac, dt) {
  const n = a.needs;
  switch (ac.type) {
    case 'sleep':
      if ((n.energy >= 0.98 && !sim.restTime) || (n.energy >= 1 && ac.elapsed > 600) || (ac.elapsed > 300 && n.water < 0.12) || (n.food < 0.12 && ac.elapsed > 300)) ac.elapsed = ac.time;
      break;
    case 'warm':
      if (n.warmth > 0.9) ac.elapsed = ac.time;
      if (sim.campfires.length) sim.addInsight(a, 'fire', dt * 0.0002);
      break;
    case 'research': {
      const rate = sim.researchRate(a, ac.bid);
      sim.addInsight(a, ac.domain || 'mind', rate * dt);
      a.practice('research', dt);
      n.purpose += dt / (DAY * 0.15) * (a.ideals.faith < 0 ? 1.2 : 0.8);
      break;
    }
    case 'ponder':
    case 'sit':
      sim.addInsight(a, sim.isNight ? 'sky' : ac.type === 'sit' ? (R() < 0.5 ? 'society' : 'mind') : (ac.domain || (ac.domain = a.focusDomain(sim))),
        0.00035 * (0.4 + a.genes.curiosity + a.genes.intellect) * dt * (ac.type === 'sit' && sim.fx.language ? 1.4 : 1));
      if (ac.type === 'sit') n.social += dt / (DAY * 0.25) * 0.4;
      break;
    case 'build': {
      const b = sim.buildingById.get(ac.bid);
      if (!b || !sim.needsWork(b)) { ac.elapsed = ac.time; break; }
      b.progress += dt * sim.buildMult * workRate(a, 'build') / b.time;
      sim.addInsight(a, 'shelter', dt * 0.0004);
      a.practice('build', dt);
      n.purpose += dt / (DAY * 0.2);
      if (b.progress >= 1) { sim.completeBuilding(b); ac.elapsed = ac.time; }
      break;
    }
    case 'farm': {
      const b = sim.buildingById.get(ac.bid);
      if (!b) { ac.elapsed = ac.time; break; }
      const sf = [1, 1.25, 0.9, 0.12][sim.season];
      b.growth += dt / (DAY * 0.16) * sf * (0.75 + a.skill('farm') * 0.5) * (1 - 0.5 * (sim.settlementOf(a)?.pollution || 0));
      sim.addInsight(a, 'growing', dt * 0.0004);
      a.practice('farm', dt);
      n.purpose += dt / (DAY * 0.25);
      if (b.growth >= 1) {
        b.growth = 0;
        const s = sim.settlementOf(a);
        const y = 11 * sim.foodMult * (0.8 + a.skill('farm') * 0.4);
        if (s) sim.deposit(s, 'food', y);
        a.say('🌾', 20);
        sim.stats.harvests++;
      }
      break;
    }
    case 'preach': {
      ac.pulse = (ac.pulse || 0) + dt;
      a.practice('preach', dt);
      if (ac.pulse > 10) {
        ac.pulse = 0;
        sim.factions.preach(a, 10);
        sim.addInsight(a, 'society', 0.01);
      }
      n.purpose += dt / (DAY * 0.15);
      break;
    }
    case 'learn': {
      const t = sim.agentById.get(ac.targetId);
      if (t) for (const k of Object.keys(t.skills)) if ((t.skills[k] || 0) > a.skill(k)) a.skills[k] = a.skill(k) + dt / (DAY * 8);
      break;
    }
    case 'hunt': {
      if (ac.elapsed >= ac.time) {
        const prey = sim.animalById.get(ac.targetId);
        if (prey) {
          sim.removeAnimal(prey);
          const amt = 6 * (0.8 + a.skill('hunt') * 0.4);
          a.carry = { type: 'food', amount: amt };
          a.practice('hunt', DAY * 0.05);
          sim.addInsight(a, 'tools', 0.04);
          a.say('🍖', 20);
        }
      }
      break;
    }
    case 'chat': {
      const t = sim.agentById.get(ac.targetId);
      if (!t || hypot(t.x - a.x, t.y - a.y) > 2.5) ac.elapsed = ac.time;
      break;
    }
    case 'migrate':
      break;
  }
  if (n.purpose > 1) n.purpose = 1;
  if (n.social > 1) n.social = 1;
}

function finish(a, sim, ac) {
  const n = a.needs;
  release(sim, ac);
  switch (ac.type) {
    case 'eat': {
      let units = 0;
      const s0 = sim.settlementOf(a);
      const want = Math.min(s0 && s0.policy && s0.policy.food === 'ration' ? 1 : 2, Math.ceil((1 - n.food) / (MEAL * sim.cookMult)));
      if (ac.fromCarry && a.carry && a.carry.type === 'food') {
        units = Math.min(want, a.carry.amount);
        a.carry.amount -= units;
        if (a.carry.amount <= 0.01) a.carry = null;
      } else {
        const s = sim.settlementOf(a);
        if (s) { units = Math.min(want, s.stock.food); s.stock.food -= units; }
      }
      n.food = Math.min(1, n.food + units * MEAL * sim.cookMult);
      if (units > 0) sim.stats.meals += units;
      break;
    }
    case 'drink': n.water = 1; sim.addInsight(a, 'water', 0.008); break;
    case 'gather': {
      const w = sim.world;
      const kind = ac.kind || 'food';
      const cap = sim.carryCap(a);
      let got = w.take(ac.tile, kind === 'wood' ? Math.min(cap, w.resAmt[ac.tile]) : cap);
      if (got <= 0) break;
      if (kind === 'food') { got *= sim.fx.forage; sim.addInsight(a, 'growing', 0.02); }
      else if (kind === 'ore') { sim.addInsight(a, 'fire', 0.015); sim.addInsight(a, 'tools', 0.01); }
      else sim.addInsight(a, 'tools', 0.02);
      a.practice(kind === 'food' ? 'forage' : 'labor', DAY * 0.02);
      a.carry = { type: kind, amount: got };
      if (ac.eatNow && kind === 'food') {
        const units = Math.min(got, 2);
        n.food = Math.min(1, n.food + units * MEAL);
        a.carry.amount -= units;
        if (a.carry.amount <= 0.01) { a.carry = null; break; }
      }
      deliverNext(a, sim);
      break;
    }
    case 'fish': {
      const w = sim.world;
      if (ac.tile >= 0 && w.fish[ac.tile] >= 1) {
        const got = Math.min(w.fish[ac.tile], 2.5 * (0.8 + a.skill('fish') * 0.4) * Math.sqrt(sim.gatherMult));
        w.fish[ac.tile] -= got;
        a.practice('fish', DAY * 0.03);
        sim.addInsight(a, 'water', 0.05);
        a.carry = { type: 'food', amount: got };
        if (ac.eatNow) { const u = Math.min(got, 2); n.food = Math.min(1, n.food + u * MEAL); a.carry.amount -= u; if (a.carry.amount <= 0.01) { a.carry = null; break; } }
        a.say('🐟', 15);
        deliverNext(a, sim);
      }
      break;
    }
    case 'hunt':
      if (a.carry) deliverNext(a, sim);
      break;
    case 'deliver': {
      const s = sim.settlementOf(a);
      if (s && a.carry) sim.deposit(s, a.carry.type, a.carry.amount);
      a.carry = null;
      n.purpose += 0.05;
      break;
    }
    case 'craft': {
      const s = sim.settlementOf(a);
      if (s && s.stock.wood >= 3 && s.stock.stone >= 1) {
        s.stock.wood -= 3; s.stock.stone -= 1;
        const bonus = ac.bid && sim.buildingById.get(ac.bid)?.type === 'factory' ? 3 : 1;
        sim.deposit(s, 'goods', 2 * bonus * (0.8 + a.skill('craft') * 0.5));
        a.practice('craft', DAY * 0.04);
        sim.addInsight(a, 'tools', 0.06);
        n.purpose += 0.15;
      }
      break;
    }
    case 'heal': {
      const p = sim.agentById.get(ac.targetId);
      if (p) {
        p.health = Math.min(1, p.health + 0.35);
        p.sick = Math.max(0, p.sick - DAY * 0.6);
        p.say('💖', 15);
        a.practice('heal', DAY * 0.05);
        sim.addInsight(a, 'body', 0.08);
        n.purpose += 0.2;
      }
      break;
    }
    case 'chat': {
      const t = sim.agentById.get(ac.targetId);
      n.social = Math.min(1, n.social + 0.45 * sim.socialMult);
      if (t) {
        a.friends[t.id] = Math.min(1, (a.friends[t.id] || 0) + 0.12);
        trimFriends(a);
        if (!ac.passive) {
          t.needs.social = Math.min(1, t.needs.social + 0.45 * sim.socialMult);
          t.friends[a.id] = Math.min(1, (t.friends[a.id] || 0) + 0.12);
          trimFriends(t);
          for (const k of ['progress', 'community', 'faith', 'wander']) {
            const m = (a.ideals[k] + t.ideals[k]) / 2;
            a.ideals[k] += (m - a.ideals[k]) * 0.02;
            t.ideals[k] += (m - t.ideals[k]) * 0.02;
          }
          sim.addInsight(a, 'mind', 0.05);
          sim.addInsight(a, 'society', 0.02);
          sim.factions.chat(a, t);
          if (R() < 0.15) a.addThought(sim, `${t.name} and I talked about ${pickTopic(sim)}.`);
        }
      }
      break;
    }
    case 'court': {
      const t = sim.agentById.get(ac.targetId);
      if (t && !t.partnerId && !a.partnerId && hypot(t.x - a.x, t.y - a.y) < 2.5) {
        const like = (a.friends[t.id] || 0) + 0.5 + R() * 0.5;
        if (like > 0.6) sim.bond(a, t);
        else a.friends[t.id] = Math.min(1, (a.friends[t.id] || 0) + 0.15);
      }
      break;
    }
    case 'mate': {
      const p = sim.agentById.get(ac.targetId);
      if (p && hypot(p.x - a.x, p.y - a.y) < 2.5) {
        const f = a.sex === 'F' ? a : p, m = a.sex === 'F' ? p : a;
        if (f.fertile(sim) && R() < (0.22 + 0.4 * Math.sqrt(f.genes.fertility * m.genes.fertility)) * sim.species.fertility) sim.conceive(f, m);
        n.social = 1; p.needs.social = 1;
      }
      break;
    }
    case 'explore': {
      n.purpose += 0.15;
      sim.addInsight(a, 'water', 0.05);
      if (sim.isNight) sim.addInsight(a, 'sky', 0.03);
      a.practice('explore', DAY * 0.02);
      break;
    }
    case 'launch': sim.launchCrew(a); break;
    case 'skirmish':
      if (a.doomed === 'killed') { a.doomed = null; sim.killAgent(a, 'war'); return; }
      if (a.doomed === 'wounded') { a.doomed = null; a.health = Math.max(0.05, a.health - 0.55); a.say('🤕', 40); a.addThought(sim, 'I survived the battle, barely.'); }
      else { a.addThought(sim, 'We fought. I am still standing.'); a.practice('fight', DAY * 0.1); }
      break;
    case 'drill': a.practice('fight', DAY * 0.03); n.purpose += 0.05; break;
    case 'mourn':
      n.social = Math.min(1, n.social + 0.3);
      a.griefFor = ac.dead; a.griefUntil = Math.max(a.griefUntil || 0, sim.time + DAY * 1.5);
      sim.addInsight(a, 'society', 0.04);
      a.ideals.community = clamp(a.ideals.community + 0.01, -1, 1);
      if (ac.presides) a.addThought(sim, `I spoke for ${ac.dead} today. I hope I found the right words.`);
      else if (R() < 0.5) a.addThought(sim, `Goodbye, ${ac.dead}.`);
      break;
    case 'guard': n.purpose += 0.05; break;
    case 'mine': {
      const s = sim.settlementOf(a);
      if (s) { sim.deposit(s, 'stone', 3 * sim.gatherMult); if (sim.fx.ore) sim.deposit(s, 'ore', 1.5 * sim.gatherMult); }
      sim.addInsight(a, 'tools', 0.03); sim.addInsight(a, 'fire', 0.01);
      a.practice('labor', DAY * 0.03);
      break;
    }
    case 'herd': {
      const b = sim.buildingById.get(ac.bid);
      if (b) b.lastTended = sim.time;
      sim.addInsight(a, 'growing', 0.03);
      a.practice('herd', DAY * 0.03);
      n.purpose += 0.08;
      break;
    }
    case 'celebrate':
      n.social = Math.min(1, n.social + 0.5); n.purpose = Math.min(1, n.purpose + 0.25);
      sim.addInsight(a, 'society', 0.02);
      if (R() < 0.1) a.addThought(sim, `What a celebration! ${sim.settlementOf(a)?.activeFestival || ''}`.trim());
      break;
    case 'raid': if (a.carry) deliverNext(a, sim); break;
    case 'play': n.social = Math.min(1, n.social + 0.4); n.purpose += 0.1; break;
    case 'follow': n.social = Math.min(1, n.social + 0.2); break;
  }
  if (n.purpose > 1) n.purpose = 1;
}

function deliverNext(a, sim) {
  const s = sim.settlementOf(a);
  if (!s) return;
  const [x, y] = sim.stockPoint(s, a);
  a.action = act('deliver', x, y, 3, { label: 'Carrying ' + a.carry.type + ' home', sail: a.onWater(sim) });
}

function trimFriends(a) {
  const ids = Object.keys(a.friends);
  if (ids.length <= 8) return;
  ids.sort((x, y) => a.friends[x] - a.friends[y]);
  delete a.friends[ids[0]];
}

function pickTopic(sim) {
  const t = ['the weather', 'food', 'the stars', 'the children', 'the far islands', 'a strange dream', 'what happens after death', 'the sea'];
  const last = sim.knowledge.discoveries[sim.knowledge.discoveries.length - 1];
  if (last) t.push(last.name);
  const f = sim.factions.active()[0];
  if (f) t.push(`the ${f.name}`);
  return t[Math.floor(R() * t.length)];
}

export const _test = { moveToward, planWork, planExplore };
