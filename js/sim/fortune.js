// Fortune: the world does things to people. Every few days, somewhere, nature
// strikes or gives — storms, floods, wildfires, sickness, earthquakes, blight,
// predators and bitter cold; or bumper harvests, stranded whales, migrating
// herds, fallen sky-metal, strange lights in the sky, new plants and calm
// golden seasons. Nothing here is aimed at anyone: what happens depends on
// where a settlement is and what it has. Hardship still teaches, as it always
// has here, and gifts give a people room to breathe.
import { DAY } from './constants.js';
import { RES, BIOME } from './world.js';
import { random, clamp } from './rng.js';

const R = random;
// how long between events in a world, in days
const GAP = [2.5, 9];

function near(sim, s, r, pred) {
  const w = sim.world, out = [];
  for (let y = s.y - r; y <= s.y + r; y++) for (let x = s.x - r; x <= s.x + r; x++) {
    if (!w.inBounds(x, y)) continue;
    const i = w.idx(x, y);
    if (pred(i)) out.push(i);
  }
  return out;
}
const people = (sim, s) => (sim.members.get(s.id) || []).filter((a) => a.alive && !a.visitor);
const builtOf = (sim, s, pred = () => true) => sim.buildings.filter((b) => b.settlementId === s.id && b.built && !b.upgrading && pred(b));
const pickN = (arr, n) => { const a = arr.slice(), out = []; while (a.length && out.length < n) out.push(a.splice(Math.floor(R() * a.length), 1)[0]); return out; };
// a building knocked about: it stands again once someone rebuilds it (materials are not lost)
function damage(sim, b, how = 0.45) { b.built = false; b.progress = how; b.damaged = true; b.funded = true; if (b.type === 'farm') b.growth = 0; }
function feel(sim, list, text, ideal, dv) {
  for (const a of list) {
    a.addThought(sim, text);
    if (ideal) a.ideals[ideal] = clamp(a.ideals[ideal] + dv, -1, 1);
  }
}
function teach(sim, list, domain, amt) { for (const a of list.slice(0, 6)) sim.addInsight(a, domain, amt); }

// Each entry: when it can happen (and how likely), and what it does. Returns the chronicle line.
const FORTUNES = [
  // ---- hardships
  { id: 'storm', kind: 'disaster', weight: () => 1, run(sim, s, P) {
    const hit = pickN(builtOf(sim, s, (b) => b.type !== 'campfire'), 1 + Math.floor(R() * 3));
    hit.forEach((b) => damage(sim, b));
    for (const a of pickN(P, 2)) a.health = Math.max(0.2, a.health - 0.25);
    feel(sim, P, 'The wind screamed all night. I thought the sky would tear.', 'faith', 0.04);
    teach(sim, P, 'shelter', 6);
    return `🌪️ A great storm tore through ${s.name}${hit.length ? `, wrecking ${hit.length === 1 ? 'a ' + sim.buildingName(hit[0]).toLowerCase() : hit.length + ' buildings'}` : ''}.`;
  } },
  { id: 'flood', kind: 'disaster', weight: (sim, s) => (near(sim, s, 3, (i) => sim.world.coast[i]).length ? 0.8 : 0), run(sim, s, P) {
    const farms = builtOf(sim, s, (b) => b.type === 'farm');
    farms.forEach((b) => { b.growth = 0; });
    const lost = Math.round(s.stock.food * 0.4); s.stock.food -= lost;
    feel(sim, P, 'The sea came into our homes. It took the food.', null);
    teach(sim, P, 'water', 6);
    return `🌊 The sea rose and flooded ${s.name}${farms.length ? ', drowning the fields' : ''}${lost > 2 ? ` and spoiling ${lost} food` : ''}.`;
  } },
  { id: 'wildfire', kind: 'disaster', weight: (sim, s) => (near(sim, s, 6, (i) => sim.world.res[i] === RES.TREE || sim.world.res[i] === RES.PINE).length >= 6 ? 0.8 : 0), run(sim, s, P) {
    const w = sim.world;
    const trees = pickN(near(sim, s, 6, (i) => w.res[i] === RES.TREE || w.res[i] === RES.PINE), 6 + Math.floor(R() * 10));
    for (const i of trees) { w.res[i] = RES.NONE; w.resAmt[i] = 0; w.dirty.add(i); }
    const burnt = R() < 0.5 ? pickN(builtOf(sim, s, (b) => b.type !== 'campfire'), 1) : [];
    burnt.forEach((b) => damage(sim, b, 0.2));
    const unknown = sim.lv('fire') === 0;
    feel(sim, P, unknown ? 'The trees were eaten by a living light. It was hot, and it moved.' : 'The forest burned for days.', null);
    teach(sim, P, 'fire', unknown ? 14 : 5);
    sim.events.push({ type: 'pyre', x: s.x + 0.5, y: s.y + 0.5 });
    return `🔥 Wildfire swept the woods around ${s.name}, burning ${trees.length} trees${burnt.length ? ' and a ' + sim.buildingName(burnt[0]).toLowerCase() : ''}.${unknown ? ' No one there had ever seen fire before.' : ''}`;
  } },
  { id: 'plague', kind: 'disaster', weight: (sim, s, P) => (P.length >= 6 ? 0.6 : 0), run(sim, s, P) {
    const sick = pickN(P, Math.max(1, Math.floor(P.length * (0.2 + R() * 0.2))));
    for (const a of sick) { a.sick = Math.max(a.sick, DAY * (0.4 + R() * 0.6)); a.say('🤒', 60); }
    feel(sim, P, 'A sickness is moving from home to home.', 'faith', 0.05);
    teach(sim, sick, 'body', 8);
    return `🦠 A sickness spread through ${s.name}; ${sick.length} fell ill.`;
  } },
  { id: 'quake', kind: 'disaster', weight: (sim, s) => (near(sim, s, 5, (i) => sim.world.biome[i] === BIOME.HILLS || sim.world.biome[i] === BIOME.MOUNTAIN).length ? 0.35 : 0.05), run(sim, s, P) {
    const hit = pickN(builtOf(sim, s, (b) => b.type !== 'farm' && b.type !== 'campfire'), 2 + Math.floor(R() * 3));
    hit.forEach((b) => damage(sim, b, 0.3));
    feel(sim, P, 'The ground itself shook. Nothing is solid.', 'faith', 0.06);
    teach(sim, P, 'shelter', 8);
    return `🫨 The earth shook beneath ${s.name}${hit.length ? `; ${hit.length} ${hit.length === 1 ? 'building' : 'buildings'} cracked and fell` : ''}.`;
  } },
  { id: 'blight', kind: 'disaster', weight: (sim, s) => (builtOf(sim, s, (b) => b.type === 'farm').length ? 0.6 : 0), run(sim, s, P) {
    const farms = builtOf(sim, s, (b) => b.type === 'farm');
    farms.forEach((b) => { b.growth = 0; });
    s.stock.food = Math.round(s.stock.food * 0.8);
    feel(sim, P, 'The crops turned black and soft in a single night.', null);
    teach(sim, P, 'growing', 8);
    return `🥀 A blight withered every field of ${s.name}.`;
  } },
  { id: 'predators', kind: 'disaster', weight: (sim, s, P) => (sim.lv('tools') < 4 ? 0.6 : 0.15), run(sim, s, P) {
    const lost = Math.round(s.stock.food * 0.15); s.stock.food -= lost;
    const hurt = pickN(P.filter((a) => a.isAdult), 1)[0];
    if (hurt) { hurt.health = Math.max(0.15, hurt.health - 0.45); hurt.say('🩸', 60); hurt.addThought(sim, 'Teeth in the dark. I barely got away.'); }
    feel(sim, P, 'Something hunts us at night.', null);
    teach(sim, P, 'tools', 6);
    return `🐺 Predators raided ${s.name} in the night${hurt ? `; ${hurt.name} was badly hurt` : ''}.`;
  } },
  { id: 'cold', kind: 'disaster', weight: (sim) => (sim.season === 3 || sim.season === 2 ? 0.7 : 0.1), run(sim, s, P) {
    for (const a of P) a.needs.warmth = Math.min(a.needs.warmth, 0.25 + R() * 0.2);
    feel(sim, P, 'The cold came down like a weight.', null);
    teach(sim, P, 'fire', 5); teach(sim, P, 'shelter', 4);
    return `❄️ A bitter cold snap gripped ${s.name}.`;
  } },
  // ---- gifts
  { id: 'harvest', kind: 'gift', weight: (sim, s) => (builtOf(sim, s, (b) => b.type === 'farm').length ? 1 : 0.4), run(sim, s, P) {
    const gain = Math.round(6 + P.length * 2.5); s.stock.food += gain;
    for (const b of builtOf(sim, s, (b) => b.type === 'farm')) b.growth = Math.max(b.growth || 0, 0.9);
    feel(sim, P, 'There is more food than we can carry!', 'community', 0.03);
    return `🌾 A season of plenty: ${s.name} gathered ${gain} more food than anyone expected.`;
  } },
  { id: 'whale', kind: 'gift', weight: (sim, s) => (near(sim, s, 3, (i) => sim.world.coast[i]).length ? 0.7 : 0), run(sim, s, P) {
    const gain = Math.round(10 + P.length * 3); s.stock.food += gain;
    feel(sim, P, 'A giant of the sea lay on our beach. It fed us all.', 'faith', 0.03);
    teach(sim, P, 'water', 5);
    return `🐋 A great sea creature washed up near ${s.name}, feeding everyone for days.`;
  } },
  { id: 'herd', kind: 'gift', weight: () => 0.7, run(sim, s, P) {
    const lm = sim.world.land[sim.world.idx(s.x, s.y)];
    let n = 0;
    for (let k = 0; k < 4 + Math.floor(R() * 4); k++) if (sim.spawnAnimalOn(lm, s.x + 0.5, s.y + 0.5)) n++;
    feel(sim, P, 'New beasts came over the hills.', 'wander', 0.03);
    teach(sim, P, 'growing', 4);
    return n ? `🦌 A herd of ${n} wild animals wandered in near ${s.name}.` : null;
  } },
  { id: 'skymetal', kind: 'gift', weight: () => 0.35, run(sim, s, P) {
    s.stock.ore = (s.stock.ore || 0) + 12 + Math.floor(R() * 12);
    s.stock.stone = (s.stock.stone || 0) + 10;
    feel(sim, P, 'A burning stone fell from the sky. It is heavy and strange.', 'faith', 0.06);
    teach(sim, P, 'sky', 8); teach(sim, P, 'fire', 4);
    return `☄️ A burning stone fell from the sky near ${s.name}. Inside it was strange, heavy metal.`;
  } },
  { id: 'lights', kind: 'gift', weight: () => 0.6, run(sim, s, P) {
    const all = sim.agents.filter((a) => !a.visitor);
    feel(sim, all, R() < 0.5 ? 'The sun went dark in the middle of the day, then came back.' : 'Ribbons of coloured light danced across the night sky.', 'faith', 0.05);
    teach(sim, all, 'sky', 10);
    return `🌌 Everyone stopped to stare at the sky: something wondrous happened there.`;
  } },
  { id: 'seeds', kind: 'gift', weight: () => 0.5, run(sim, s, P) {
    s.stock.food += 4;
    feel(sim, P, 'We found a plant no one has seen before. It tastes sweet.', 'progress', 0.03);
    teach(sim, P, 'growing', 10);
    return `🌱 Foragers of ${s.name} found a new kind of plant, sweet and easy to grow.`;
  } },
  { id: 'calm', kind: 'gift', weight: () => 0.6, run(sim, s, P) {
    for (const a of P) { a.health = Math.min(1, a.health + 0.3); a.sick = Math.min(a.sick, 0); a.needs.purpose = Math.min(1, a.needs.purpose + 0.3); a.needs.social = 1; }
    feel(sim, P, 'Such gentle days. Everyone is smiling.', 'community', 0.03);
    return `☀️ A gentle, golden spell settled over ${s.name}. The sick recovered and spirits rose.`;
  } },
  { id: 'cave', kind: 'gift', weight: (sim, s) => (near(sim, s, 5, (i) => sim.world.biome[i] === BIOME.HILLS || sim.world.biome[i] === BIOME.MOUNTAIN).length ? 0.5 : 0), run(sim, s, P) {
    s.stock.stone = (s.stock.stone || 0) + 20;
    s.stock.ore = (s.stock.ore || 0) + 6;
    feel(sim, P, 'There is a cave full of glittering stone in the hills.', 'wander', 0.03);
    teach(sim, P, 'tools', 6);
    return `💎 Explorers from ${s.name} found a cave rich with stone and glittering ore.`;
  } },
];

export function updateFortune(sim) {
  if (sim.extinct || !sim.settlements.length || !sim.agents.length) return;
  if (!sim.nextFortune) { sim.nextFortune = sim.time + DAY * (GAP[0] + R() * (GAP[1] - GAP[0])); return; }
  if (sim.time < sim.nextFortune) return;
  sim.nextFortune = sim.time + DAY * (GAP[0] + R() * (GAP[1] - GAP[0]));
  // where: settlements weighted by how many live there
  const opts = sim.settlements.map((s) => ({ s, P: people(sim, s) })).filter((o) => o.P.length);
  if (!opts.length) return;
  let tot = opts.reduce((t, o) => t + o.P.length, 0), r = R() * tot, at = opts[0];
  for (const o of opts) { r -= o.P.length; if (r <= 0) { at = o; break; } }
  // what: small peoples are spared the worst of it, so a bad roll cannot end a world
  const harsh = at.P.length < 5 ? 0.35 : 0.5;
  const kind = R() < harsh ? 'disaster' : 'gift';
  const cand = FORTUNES.filter((f) => f.kind === kind).map((f) => ({ f, w: f.weight(sim, at.s, at.P) })).filter((x) => x.w > 0);
  if (!cand.length) return;
  tot = cand.reduce((t, x) => t + x.w, 0); r = R() * tot;
  let pick = cand[0].f;
  for (const x of cand) { r -= x.w; if (r <= 0) { pick = x.f; break; } }
  const text = pick.run(sim, at.s, at.P);
  if (text) {
    sim.log(text, pick.kind);
    sim.stats[pick.kind === 'gift' ? 'gifts' : 'disasters'] = (sim.stats[pick.kind === 'gift' ? 'gifts' : 'disasters'] || 0) + 1;
  }
}
