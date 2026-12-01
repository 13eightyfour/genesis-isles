// Species. Every world of the Cradle grows a different kind of being — not just
// a different colour of the same creature, but a different body, biology,
// rhythm of life and temperament. That changes what each people finds easy or
// frightening, and so the paths their civilisations take.
//
// A species is fixed for a people (derived from its world and how many peoples
// that world has seen), so it needs no saving and every viewer agrees on it.

//   size       body scale (also scales their buildings)
//   speed      how fast they get about
//   hunger/thirst/sleep  how quickly those needs grow
//   warmth     how much cold bothers them (0 = not at all, >1 = cold-blooded)
//   life       lifespan multiplier;  fertility: conception chance;  litter: extra babies per birth
//   learn      how readily each field of knowledge comes to them
//   ideals     the temperament the species leans toward
//   genes      which way evolution tends to push them
//   swim       at home in the shallows (how they look and move);  nocturnal: lives by night
//   photo      feeds partly on sunlight
export const SPECIES = {
  sprout: {
    name: 'sproutlings', blurb: 'small round folk with big eyes', body: 'sprout',
    size: 1, speed: 1, hunger: 1, thirst: 1, sleep: 1, warmth: 1, life: 1, fertility: 1, litter: 0.03,
    learn: {}, ideals: {}, genes: {},
  },
  blob: {
    name: 'blobfolk', blurb: 'wobbling, translucent jelly-beings', body: 'blob',
    size: 0.85, speed: 0.9, hunger: 0.8, thirst: 1.8, sleep: 0.9, warmth: 0.5, life: 0.85, fertility: 1.25, litter: 0.25,
    learn: { water: 1.4, body: 1.3, fire: 0.6 }, ideals: { community: 0.35 }, genes: { sociability: 0.15, empathy: 0.08 },
  },
  wader: {
    name: 'waders', blurb: 'tall, long-necked, long-legged stalkers', body: 'wader',
    size: 1.35, speed: 1.15, hunger: 1, thirst: 1.1, sleep: 1, warmth: 1.1, life: 1.1, fertility: 1, litter: 0.04,
    learn: { water: 1.5, sky: 1.3, growing: 1.1 }, ideals: { wander: 0.3, faith: 0.1 }, genes: { curiosity: 0.1, vigor: 0.1 },
  },
  fungal: {
    name: 'mushroom folk', blurb: 'slow, capped shufflers who wake at dusk', body: 'fungal', nocturnal: true,
    size: 0.8, speed: 0.75, hunger: 0.6, thirst: 1.25, sleep: 0.8, warmth: 0.6, life: 1.4, fertility: 1.1, litter: 0.15,
    learn: { growing: 1.6, body: 1.35, fire: 0.45, sky: 0.8 }, ideals: { progress: -0.3, community: 0.25 }, genes: { constitution: 0.12, aggression: -0.08 },
  },
  insect: {
    name: 'insectfolk', blurb: 'six-legged, hive-hearted scuttlers', body: 'insect',
    size: 0.75, speed: 1.25, hunger: 1.15, thirst: 0.8, sleep: 0.8, warmth: 1.2, life: 0.8, fertility: 1.4, litter: 0.4,
    learn: { society: 1.45, tools: 1.3, shelter: 1.2, sky: 0.8 }, ideals: { community: 0.5, progress: 0.1, wander: -0.1 }, genes: { sociability: 0.1, empathy: -0.08, strength: 0.08 },
  },
  octopoid: {
    name: 'tentacled folk', blurb: 'many-armed, clever creatures of the shallows', body: 'octopoid', swim: true, nocturnal: true,
    size: 1, speed: 0.85, hunger: 1, thirst: 2, sleep: 0.9, warmth: 0.7, life: 1, fertility: 1, litter: 0.2,
    learn: { water: 1.8, mind: 1.4, tools: 1.2, fire: 0.7 }, ideals: { faith: -0.3, wander: 0.2 }, genes: { intellect: 0.12, curiosity: 0.1 },
  },
  bird: {
    name: 'birdfolk', blurb: 'round, feathered hoppers who long for the sky', body: 'bird',
    size: 0.9, speed: 1.1, hunger: 1.3, thirst: 1, sleep: 1, warmth: 0.8, life: 0.95, fertility: 1.1, litter: 0.15,
    learn: { sky: 2, mind: 1.2, water: 0.8 }, ideals: { wander: 0.4, faith: 0.2 }, genes: { vigor: 0.1, charisma: 0.08 },
  },
  golem: {
    name: 'stoneborn', blurb: 'huge, slow, patient beings of living rock', body: 'golem',
    size: 1.55, speed: 0.65, hunger: 0.4, thirst: 0.3, sleep: 0.5, warmth: 0.15, life: 2.2, fertility: 0.65, litter: 0,
    learn: { tools: 1.7, fire: 1.4, shelter: 1.5, body: 0.5, growing: 0.7 }, ideals: { progress: -0.4, community: 0.1 }, genes: { strength: 0.2, aggression: -0.05, sociability: -0.1 },
  },
  sylvan: {
    name: 'tree folk', blurb: 'swaying, leaf-crowned beings who drink the sun', body: 'sylvan', photo: true,
    size: 1.25, speed: 0.75, hunger: 0.5, thirst: 1.2, sleep: 1, warmth: 0.75, life: 1.8, fertility: 0.85, litter: 0.05,
    learn: { growing: 1.8, society: 1.2, body: 1.2, fire: 0.4, tools: 0.8 }, ideals: { progress: -0.3, community: 0.3, faith: 0.3 }, genes: { empathy: 0.12, aggression: -0.1 },
  },
  floater: {
    name: 'floaters', blurb: 'drifting, balloon-bodied dreamers trailing tendrils', body: 'floater', swim: true,
    size: 1.1, speed: 0.9, hunger: 0.7, thirst: 1.3, sleep: 0.8, warmth: 0.9, life: 1.1, fertility: 1, litter: 0.05,
    learn: { sky: 1.8, mind: 1.3, tools: 0.7, shelter: 0.8 }, ideals: { wander: 0.5, faith: 0.2 }, genes: { curiosity: 0.15, strength: -0.15 },
  },
  serpent: {
    name: 'serpentfolk', blurb: 'proud, coiling, cold-blooded schemers', body: 'serpent',
    size: 1.1, speed: 1.05, hunger: 1.2, thirst: 0.8, sleep: 1.1, warmth: 1.7, life: 1.15, fertility: 0.9, litter: 0.3,
    learn: { body: 1.5, mind: 1.25, fire: 1.3, growing: 0.8 }, ideals: { community: -0.4, faith: 0.2 }, genes: { aggression: 0.15, charisma: 0.1 },
  },
  beast: {
    name: 'beastfolk', blurb: 'shaggy four-legged folk who rear up to work', body: 'beast',
    size: 1.15, speed: 1.2, hunger: 1.3, thirst: 1, sleep: 1, warmth: 0.45, life: 0.95, fertility: 1.15, litter: 0.3,
    learn: { growing: 1.25, society: 1.2, mind: 0.9 }, ideals: { community: 0.2, wander: 0.1 }, genes: { strength: 0.1, coldTol: 0.15 },
  },
};
export const SPECIES_IDS = Object.keys(SPECIES);

// The order species are dealt out across the Cradle: worlds 0-7 take the first
// eight, and each time a world's people die out its next people is dealt five on,
// so a reborn world never repeats its neighbours.
const ORDER = ['octopoid', 'bird', 'golem', 'insect', 'fungal', 'blob', 'serpent', 'floater', 'wader', 'beast', 'sylvan', 'sprout'];

export function speciesFor(planet = 0, worldNo = 1) {
  const id = ORDER[((planet | 0) + ((worldNo | 0) - 1) * 5) % ORDER.length];
  return { id, ...SPECIES[id] };
}

// Plain words for what makes a species itself (for viewers).
const FIELD = { fire: 'fire', tools: 'tools', shelter: 'building', growing: 'growing things', water: 'water', mind: 'thought', body: 'healing', sky: 'the sky', society: 'living together' };
export function speciesTraits(sp) {
  const t = [];
  if (sp.size >= 1.3) t.push('very large'); else if (sp.size <= 0.8) t.push('small');
  if (sp.speed >= 1.15) t.push('quick on their feet'); else if (sp.speed <= 0.8) t.push('slow-moving');
  if (sp.life >= 1.6) t.push('very long-lived'); else if (sp.life >= 1.2) t.push('long-lived'); else if (sp.life <= 0.9) t.push('short-lived');
  if (sp.litter >= 0.2) t.push('often born in litters');
  if (sp.fertility <= 0.8) t.push('slow to have children');
  if (sp.warmth <= 0.5) t.push('barely feel the cold'); else if (sp.warmth >= 1.4) t.push('cold-blooded — they suffer in the cold');
  if (sp.hunger <= 0.6) t.push('need little food'); else if (sp.hunger >= 1.25) t.push('always hungry');
  if (sp.thirst >= 1.6) t.push('must stay near water');
  if (sp.nocturnal) t.push('live by night');
  if (sp.photo) t.push('feed partly on sunlight');
  const learn = Object.entries(sp.learn || {});
  const easy = learn.filter(([, v]) => v >= 1.3).map(([k]) => FIELD[k]), hard = learn.filter(([, v]) => v <= 0.7).map(([k]) => FIELD[k]);
  if (easy.length) t.push('quick to understand ' + easy.join(' and '));
  if (hard.length) t.push('slow to grasp ' + hard.join(' and '));
  if (!t.length) t.push('adaptable, with no strong leanings');
  return t;
}
