// Emergent knowledge. There is no fixed tech tree and no borrowed history.
//
// Knowledge lives in nine broad "domains" of how the world works. People gain
// insight into a domain by living: shivering in the cold teaches heat, picking
// berries teaches plants, sailing teaches the sea, sickness teaches the body,
// and thinkers dig wherever their own curiosity leads. When enough insight has
// pooled in a domain, someone has a breakthrough and names it in their own
// language. Which domains advance first depends entirely on what this
// particular people lives through, what they care about, and what their
// leaders forbid.
//
// The only fixed structure is physical plausibility: a breakthrough may need a
// minimum understanding of another domain (you cannot pour metal without
// mastering heat). The glosses below describe *what* is understood, never
// whose history it resembles.
import { TECH_COST_BASE, TECH_COST_GROWTH } from './constants.js';

export const DOMAINS = {
  fire: {
    label: 'Heat & Energy', icon: '🔥', color: '#ff8a3d',
    levels: [
      { gloss: 'keeping a captured flame alive', fx: { unlock: ['campfire'], cook: 1.25, warmth: 2 } },
      { gloss: 'baking clay hard in the embers', fx: { unlock: ['granary'], spoil: 0.55 }, req: { fire: 1 } },
      { gloss: 'coaxing liquid metal from glowing rock', fx: { ore: true, unlock: ['forge', 'mine'] }, req: { tools: 2, shelter: 2 } },
      { gloss: 'harnessing the push of boiling water', fx: { gather: 1.3, build: 1.2, unlock: ['factory'] }, req: { tools: 4, mind: 3 } },
      { gloss: 'leading invisible current through wires', fx: { research: 1.2, unlock: ['powerplant'] }, req: { tools: 5, mind: 4 } },
      { gloss: 'forcing the smallest particles to fuse', fx: { build: 1.4, research: 1.15 }, req: { mind: 6, sky: 5 } },
    ],
  },
  tools: {
    label: 'Making & Materials', icon: '🛠️', color: '#b38b6d',
    levels: [
      { gloss: 'flaking sharp edges from stone', fx: { gather: 1.3, roles: ['hunter'] } },
      { gloss: 'binding handles, cords and baskets', fx: { carry: 1.3, roles: ['maker'], unlock: ['workshop'] }, req: { tools: 1 } },
      { gloss: 'pouring metal into moulds', fx: { gather: 1.3, food: 1.1 }, req: { fire: 3 } },
      { gloss: 'turning wheels and meshing gears', fx: { speed: 1.15, carry: 1.4 }, req: { tools: 3, mind: 2 } },
      { gloss: 'machines that shape other machines', fx: { gather: 1.3, build: 1.3, synth: true }, req: { fire: 4 } },
      { gloss: 'machines that guide themselves', fx: { build: 1.4, gather: 1.3 }, req: { mind: 6 } },
    ],
  },
  shelter: {
    label: 'Building', icon: '🏠', color: '#d9a55b',
    levels: [
      { gloss: 'weaving branches into shelters', fx: { unlock: ['home'], style: 0 } },
      { gloss: 'stacking stone and packed earth', fx: { style: 1 }, req: { tools: 1 } },
      { gloss: 'spanning gaps with beams and arches', fx: { style: 2, build: 1.2 }, req: { tools: 3, mind: 3 } },
      { gloss: 'raising houses several floors high', fx: { style: 3 }, req: { tools: 4 } },
      { gloss: 'walls of fired brick and iron frames', fx: { style: 4, build: 1.15 }, req: { fire: 4 } },
      { gloss: 'towers of metal and glass', fx: { style: 5, build: 1.2 }, req: { tools: 5, fire: 5 } },
      { gloss: 'self-sustaining city-buildings', fx: { style: 6 }, req: { tools: 6, sky: 8 } },
    ],
  },
  growing: {
    label: 'Growing & Herding', icon: '🌾', color: '#8bc34a',
    levels: [
      { gloss: 'knowing which plants feed and which poison', fx: { forage: 1.3 } },
      { gloss: 'planting seeds on purpose', fx: { unlock: ['farm'], roles: ['farmer'] }, req: { growing: 1 } },
      { gloss: 'taming beasts to live beside us', fx: { unlock: ['pen'] }, req: { growing: 2 } },
      { gloss: 'turning the soil and channelling water', fx: { food: 1.3, wells: true }, req: { tools: 3 } },
      { gloss: 'machines that sow and reap', fx: { food: 1.4 }, req: { tools: 5 } },
      { gloss: 'redesigning crops from within', fx: { food: 1.3 }, req: { body: 6 } },
    ],
  },
  water: {
    label: 'Sea & Voyaging', icon: '🌊', color: '#29a8e0',
    levels: [
      { gloss: 'reading where the fish gather', fx: { roles: ['fisher'] } },
      { gloss: 'lashing logs into floating craft', fx: { sail: 1, unlock: ['dock'], roles: ['explorer'] }, req: { tools: 1 } },
      { gloss: 'catching the wind with woven sails', fx: { sail: 2 }, req: { tools: 2 } },
      { gloss: 'steering by the stars', fx: { sail: 3, explore: 1.4 }, req: { sky: 2 } },
      { gloss: 'hulls driven by engines', fx: { sail: 4, explore: 1.3 }, req: { fire: 4 } },
    ],
  },
  mind: {
    label: 'Language & Thought', icon: '💬', color: '#9c7bd4',
    levels: [
      { gloss: 'shared words for shared things', fx: { research: 1.15, social: 1.3, language: true } },
      { gloss: 'marks that hold words', fx: { research: 1.4, unlock: ['library'] }, req: { tools: 1 } },
      { gloss: 'counting, measuring and proving', fx: { research: 1.25 }, req: { mind: 2 } },
      { gloss: 'copying words by the thousand', fx: { research: 1.3, unlock: ['university'] }, req: { tools: 4 } },
      { gloss: 'voices carried on the current', fx: { research: 1.15, social: 1.2 }, req: { fire: 5 } },
      { gloss: 'machines that calculate', fx: { research: 1.4, unlock: ['lab'] }, req: { tools: 5, fire: 5 } },
      { gloss: 'every mind linked together', fx: { research: 1.25, social: 1.3 }, req: { mind: 6 } },
      { gloss: 'minds that were built, not born', fx: { research: 1.4 }, req: { body: 6 } },
    ],
  },
  body: {
    label: 'Healing', icon: '🌿', color: '#4cc79a',
    levels: [
      { gloss: 'herbs that soothe and heal', fx: { roles: ['healer'], disease: 0.85 } },
      { gloss: 'setting bones and binding wounds', fx: { lifespan: 3, heal: 1.2 }, req: { tools: 1 } },
      { gloss: 'understanding unseen sickness', fx: { disease: 0.6 }, req: { mind: 3, tools: 4 } },
      { gloss: 'teaching the body to resist disease', fx: { disease: 0.5, childSafety: 0.45, lifespan: 6 }, req: { body: 3 } },
      { gloss: 'remedies distilled from living things', fx: { disease: 0.5, lifespan: 6, heal: 1.3 }, req: { fire: 4 } },
      { gloss: 'rewriting the code of life', fx: { lifespan: 10, geneTherapy: true }, req: { mind: 6 } },
    ],
  },
  sky: {
    label: 'Sky & Beyond', icon: '✨', color: '#f2c94c',
    levels: [
      { gloss: 'naming the patterns in the stars', fx: { stars: 1 } },
      { gloss: 'tracking the turning of the year', fx: { food: 1.1 }, req: { mind: 2 } },
      { gloss: 'lenses that bring the far near', fx: { stars: 2 }, req: { tools: 4 } },
      { gloss: 'rising into the air on wings', fx: { explore: 2, speed: 1.15 }, req: { fire: 4, tools: 5 } },
      { gloss: 'fire pointed upward, controlled', fx: { unlock: ['launchpad'] }, req: { fire: 5, mind: 6 } },
      { gloss: 'watchers placed in orbit', fx: { stars: 3, space: 1 } },
      { gloss: 'carrying people beyond the sky', fx: { space: 2, roles: ['voyager'], unlock: ['spaceport'] } },
      { gloss: 'footholds on neighbouring worlds', fx: { space: 3 } },
      { gloss: 'cities hung in the void', fx: { space: 4 }, req: { fire: 6 } },
      { gloss: 'folding the space between stars', fx: { space: 5, stars: 4 }, req: { mind: 8 } },
      { gloss: 'arks that carry whole peoples', fx: { space: 6 } },
      { gloss: 'breathing life into dead worlds', fx: { space: 7 }, req: { growing: 6 } },
      { gloss: 'a web of minds across the stars', fx: { space: 8, research: 1.2 }, req: { mind: 7 } },
    ],
  },
  society: {
    label: 'Community & Belief', icon: '🤝', color: '#e57373',
    levels: [
      { gloss: 'rites for births and deaths', fx: { purpose: 1.1 } },
      { gloss: 'places where people gather to listen', fx: { unlock: ['shrine'] }, req: { mind: 1 } },
      { gloss: 'councils that settle disputes', fx: { conflict: 0.6, purpose: 1.1 }, req: { mind: 2 } },
      { gloss: 'exchanging goods between peoples', fx: { unlock: ['market'], share: true }, req: { mind: 2 } },
      { gloss: 'agreed codes of conduct', fx: { conflict: 0.5, social: 1.1 }, req: { mind: 3 } },
      { gloss: 'great halls open to all', fx: { unlock: ['temple'], purpose: 1.2 }, req: { shelter: 3 } },
    ],
  },
};

export const DOMAIN_IDS = Object.keys(DOMAINS);
export const TOTAL_LEVELS = DOMAIN_IDS.reduce((t, d) => t + DOMAINS[d].levels.length, 0);
export const MAX_TIER = 13;

// Overall advancement → internal tier 0..13 (drives costs, building eligibility, name length)
export function tierFor(totalKnown) {
  return Math.min(MAX_TIER, Math.floor(totalKnown / (TOTAL_LEVELS / MAX_TIER)));
}

export function discoveryCost(totalKnown, level) {
  const t = totalKnown / (TOTAL_LEVELS / MAX_TIER);
  return Math.round(TECH_COST_BASE * Math.pow(TECH_COST_GROWTH, t) * (0.75 + 0.07 * level));
}

// Unmet requirement for the next level of a domain, or null.
export function unmetReq(levels, domain) {
  const next = DOMAINS[domain].levels[levels[domain]];
  if (!next || !next.req) return null;
  for (const [d, l] of Object.entries(next.req)) if ((levels[d] || 0) < l) return d;
  return null;
}

// How ideals steer curiosity toward domains.
export const IDEAL_INTEREST = {
  progress: { pos: ['tools', 'mind', 'fire'], neg: ['growing', 'shelter', 'society'] },
  community: { pos: ['body', 'society', 'growing'], neg: ['tools', 'water'] },
  faith: { pos: ['society', 'sky'], neg: ['mind', 'body', 'fire'] },
  wander: { pos: ['water', 'sky'], neg: ['shelter', 'growing'] },
};

// Home styles (names are plain descriptions of form)
export const HOME_STYLES = [
  { name: 'Woven Hut', capacity: 4, cost: { wood: 12 }, time: 140 },
  { name: 'Stone Dwelling', capacity: 6, cost: { wood: 12, stone: 10 }, time: 200 },
  { name: 'Beamed House', capacity: 8, cost: { wood: 12, stone: 20 }, time: 260 },
  { name: 'Tall House', capacity: 10, cost: { wood: 14, stone: 24, goods: 4 }, time: 300 },
  { name: 'Brick Terrace', capacity: 14, cost: { wood: 10, stone: 30, goods: 8 }, time: 320 },
  { name: 'Tower Block', capacity: 24, cost: { stone: 45, ore: 10, goods: 15 }, time: 380 },
  { name: 'Arcology', capacity: 40, cost: { stone: 55, ore: 22, goods: 30 }, time: 420 },
];
