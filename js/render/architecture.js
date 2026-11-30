// Architecture as culture. Every people grows its own building style, seeded
// from its language, and every splinter group that founds its own settlement
// bends that style toward its creed. Homes are generated from this "DNA" at
// each level of development, and civic buildings take their materials from
// the age in which they were built.
//
// Everything here is derived from data the simulation already has, so every
// viewer sees the same buildings, and none of it affects the simulation.
import * as THREE from 'three';
import { colored, M, G } from './toon.js';
import { mulberry32 } from '../sim/rng.js';

const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const hsl = (h, s, l) => new THREE.Color().setHSL(((h % 1) + 1) % 1, s, l).getHex();

export const BASE_COLORS = {
  wood: 0x9b6a3c, dark: 0x6e4526, thatch: 0xe0b75a, stone: 0xc4bdb0, dstone: 0x8f877c, red: 0xd2553f, blue: 0x4f7bc4, cream: 0xf3e6c8,
  white: 0xf5f5f0, metal: 0x9aa5b1, glass: 0x8fd3f0, glow: 0xffd77a, brick: 0xb55a3c, soil: 0x8a5a33, green: 0x5cb85c, gold: 0xf2c94c, slate: 0x55606e,
};

// ------------------------------------------------------------------ DNA
function baseDNA(seed) {
  const r = mulberry32(seed * 2654435761 >>> 0);
  const hue = r();
  const roofHue = hue + pick(r, [0.5, 0.08, -0.08, 0.33, 0.6]);
  return {
    seed,
    walls: pick(r, ['round', 'square', 'square', 'hex', 'oct']),
    earlyRoof: pick(r, ['cone', 'cone', 'dome', 'gable', 'mushroom']),
    roof: pick(r, ['gable', 'pyramid', 'cone', 'dome', 'onion', 'mushroom', 'gable']),
    top: pick(r, ['flat', 'dome', 'spire', 'pyramid', 'antenna']),
    windows: pick(r, ['square', 'round', 'arched']),
    ornament: pick(r, ['none', 'banner', 'orb', 'weathervane', 'chimneys', 'lantern', 'flowerbox']),
    stilts: r() < 0.22,
    crop: pick(r, ['grain', 'leafy', 'tall', 'pumpkin', 'bulb', 'mushroom']),
    cropHue: r(),
    machine: pick(r, ['wheels', 'walker', 'hover']),
    w: 0.9 + r() * 0.2,
    h: 0.85 + r() * 0.35,
    roofH: 0.75 + r() * 0.7,
    overhang: 1.05 + r() * 0.3,
    colors: {
      ...BASE_COLORS,
      cream: hsl(hue, 0.35 + r() * 0.25, 0.8 + r() * 0.08),
      stone: hsl(hue + 0.05, 0.22 + r() * 0.16, 0.74),
      dstone: hsl(hue + 0.05, 0.18, 0.52),
      brick: hsl(hue + 0.02, 0.45, 0.48),
      red: hsl(roofHue, 0.62 + r() * 0.2, 0.52 + r() * 0.08),
      blue: hsl(roofHue + 0.1, 0.45, 0.5),
      slate: hsl(roofHue, 0.18, 0.38),
      thatch: hsl(0.11 + (roofHue % 1) * 0.06 - 0.03, 0.55, 0.62),
      wood: hsl(0.07 + r() * 0.04, 0.42, 0.42),
      dark: hsl(0.07 + r() * 0.03, 0.38, 0.28),
      gold: hsl(hue + 0.15 + r() * 0.1, 0.75, 0.62),
      glow: hsl(pick(r, [0.13, 0.12, 0.5, 0.88, 0.3, 0.16]), 0.9, 0.72),
    },
  };
}

// a breakaway faction keeps its parents' roots but bends the style to its creed
function factionDNA(dna, f) {
  const d = { ...dna, colors: { ...dna.colors }, key: dna.key };
  const ci = f.creed.ideals, st = f.creed.stance;
  const fc = new THREE.Color(f.color);
  d.colors.red = new THREE.Color(d.colors.red).lerp(fc, 0.75).getHex();
  d.colors.gold = fc.clone().offsetHSL(0, 0, 0.12).getHex();
  if (ci.faith > 0.35) { d.roof = ci.faith > 0.6 ? 'onion' : 'spire'; d.earlyRoof = 'onion'; d.top = 'spire'; d.ornament = 'orb'; }
  else if (ci.faith < -0.35) { d.roof = 'pyramid'; d.earlyRoof = 'gable'; d.top = 'flat'; d.ornament = 'weathervane'; d.windows = 'square'; }
  if (ci.progress < -0.4) { d.earlyRoof = 'cone'; d.roof = d.roof === 'onion' ? 'onion' : 'cone'; d.walls = 'round'; }
  else if (ci.progress > 0.4) { d.top = d.top === 'spire' ? 'spire' : 'dome'; d.windows = 'round'; }
  if (ci.wander > 0.4) { d.ornament = 'banner'; d.stilts = true; }
  if (ci.community > 0.4) d.w *= 1.12;
  if (st === 'predatory') { d.ornament = 'horns'; d.colors.cream = new THREE.Color(d.colors.cream).multiplyScalar(0.78).getHex(); }
  if (st === 'benevolent') { d.ornament = d.ornament === 'orb' ? 'orb' : 'flowerbox'; d.colors.cream = new THREE.Color(d.colors.cream).lerp(new THREE.Color(0xffffff), 0.35).getHex(); }
  if (st === 'zealous') { d.top = 'spire'; d.roof = 'spire'; d.earlyRoof = d.earlyRoof === 'dome' ? 'cone' : d.earlyRoof; }
  // their fields and machines differ too
  if (ci.faith > 0.5) d.crop = 'mushroom';
  else if (ci.progress < -0.4) d.crop = 'grain';
  else if (ci.progress > 0.4) d.crop = d.crop === 'grain' ? 'tall' : d.crop;
  d.cropHue = (dna.cropHue + 0.25 + (f.id % 5) * 0.11) % 1;
  if (ci.wander > 0.4) d.machine = 'hover';
  else if (st === 'predatory') d.machine = 'walker';
  d.key = `${dna.key}|f${f.id}`;
  return d;
}

const cache = new Map();
export function archFor(sim, settlement) {
  const civSeed = (sim.langSeed ?? sim.seed) | 0;
  const baseKey = `c${civSeed}`;
  let dna = cache.get(baseKey);
  if (!dna) { dna = baseDNA(civSeed); dna.key = baseKey; cache.set(baseKey, dna); }
  if (!settlement) return dna;
  // a settlement founded by a faction's schism builds in that faction's style
  const founder = sim.factions.list.find((f) => f.settlementId === settlement.id && settlement.founded >= f.founded && !settlement.capital);
  let d = dna;
  if (founder) {
    const k = `${baseKey}|f${founder.id}`;
    d = cache.get(k);
    if (!d) { d = factionDNA(dna, founder); cache.set(k, d); }
  }
  return d;
}

// the age a building was raised in (from the people's own list of ages)
export function ageAt(sim, t) {
  let tier = 0;
  for (const a of sim.ages) if (a.t <= t) tier = a.tier;
  return tier;
}

// civic buildings take the materials of their age
export function civicColors(dna, tier) {
  const c = { ...dna.colors };
  const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
  if (tier < 3) { c.stone = mix(c.stone, c.wood, 0.45); c.cream = mix(c.cream, 0xc9a77a, 0.4); c.white = mix(c.white, c.wood, 0.35); c.slate = c.thatch; }
  else if (tier >= 11) { c.cream = mix(c.cream, 0xffffff, 0.6); c.stone = mix(c.stone, 0xeef4ff, 0.6); c.slate = mix(c.slate, 0x7fd8ff, 0.5); c.brick = mix(c.brick, 0xdfe8f0, 0.6); }
  else if (tier >= 9) { c.stone = mix(c.stone, 0xd8dde3, 0.5); c.brick = mix(c.brick, 0xb8c0c8, 0.4); c.slate = mix(c.slate, c.glass, 0.35); }
  else if (tier >= 7) { c.cream = mix(c.cream, c.brick, 0.25); }
  return c;
}

export function describe(dna) {
  const roof = { cone: 'conical', pyramid: 'pyramid', gable: 'gabled', dome: 'domed', onion: 'onion-domed', mushroom: 'mushroom-capped', spire: 'spired', flat: 'flat' };
  return `${dna.walls === 'square' ? 'square' : dna.walls === 'round' ? 'round' : dna.walls === 'hex' ? 'six-sided' : 'eight-sided'} walls, ${roof[dna.roof]} roofs${dna.stilts ? ', raised on stilts' : ''}`;
}

// ------------------------------------------------------------------ homes
function roofParts(shape, r, h, y, color, segs, accent) {
  const out = [];
  switch (shape) {
    case 'cone': out.push(colored(G.cone(r, h, segs === 4 ? 4 : Math.max(segs, 10)), color, M(0, y + h / 2, 0, 0, segs === 4 ? Math.PI / 4 : 0, 0))); break;
    case 'pyramid': out.push(colored(G.cone(r * 1.0, h * 0.8, 4), color, M(0, y + h * 0.4, 0, 0, Math.PI / 4, 0))); break;
    case 'gable': {
      const rr = r / 0.866, sy = h / (1.5 * rr);
      const m = M(0, y + 0.5 * rr * sy, 0).multiply(M(0, 0, 0, 0, 0, 0, 1, sy, 1)).multiply(M(0, 0, 0, -Math.PI / 2, 0, 0));
      out.push(colored(new THREE.CylinderGeometry(rr * 0.82, rr * 0.82, r * 1.9, 3, 1), color, m));
      break;
    }
    case 'dome': out.push(colored(new THREE.SphereGeometry(r * 0.92, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), color, M(0, y, 0, 0, 0, 0, 1, h / r * 0.9, 1))); break;
    case 'onion': out.push(colored(G.lathe([[0.001, 0], [0.75, 0.05], [0.95, 0.35], [0.7, 0.7], [0.25, 0.95], [0.02, 1.25]], 14), color, M(0, y, 0, 0, 0, 0, r, h * 0.9, r))); break;
    case 'mushroom':
      out.push(colored(new THREE.SphereGeometry(r * 1.15, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), color, M(0, y - 0.02, 0, 0, 0, 0, 1, h / r * 0.7, 1)));
      for (let k = 0; k < 5; k++) out.push(colored(G.sphere(r * 0.13, 6, 4), 0xfff8ea, M(Math.cos(k * 1.3) * r * 0.65, y + h * 0.42, Math.sin(k * 1.3) * r * 0.65, 0, 0, 0, 1, 0.45, 1)));
      break;
    case 'spire':
      out.push(colored(G.cone(r, h * 0.55, Math.max(segs, 8)), color, M(0, y + h * 0.27, 0)));
      out.push(colored(G.cone(r * 0.3, h * 1.3, 8), color, M(0, y + h * 0.5 + h * 0.65, 0)));
      out.push(colored(G.sphere(r * 0.08, 6, 4), accent, M(0, y + h * 1.85, 0)));
      break;
    case 'flat': default:
      out.push(colored(G.box(r * 1.9, 0.05, r * 1.9), color, M(0, y + 0.025, 0)));
      out.push(colored(G.box(r * 1.95, 0.06, 0.04), color, M(0, y + 0.06, r * 0.95)), colored(G.box(r * 1.95, 0.06, 0.04), color, M(0, y + 0.06, -r * 0.95)));
  }
  return out;
}

function windowParts(shape, x, y, z, ry, color) {
  const out = [];
  if (shape === 'round') out.push(colored(G.cyl(0.042, 0.042, 0.02, 10), color, M(x, y, z, Math.PI / 2, ry, 0)));
  else if (shape === 'arched') {
    out.push(colored(G.box(0.07, 0.07, 0.02), color, M(x, y - 0.01, z, 0, ry, 0)));
    out.push(colored(G.cyl(0.035, 0.035, 0.02, 10), color, M(x, y + 0.025, z, Math.PI / 2, ry, 0)));
  } else out.push(colored(G.box(0.075, 0.085, 0.02), color, M(x, y, z, 0, ry, 0)));
  return out;
}

const LEVEL = [
  // floors, storey height, footprint, wall material
  { floors: 1, sh: 0.28, r: 0.3, wall: 'mud' },
  { floors: 1, sh: 0.34, r: 0.31, wall: 'stone' },
  { floors: 1, sh: 0.4, r: 0.33, wall: 'cream' },
  { floors: 2, sh: 0.33, r: 0.3, wall: 'cream' },
  { floors: 3, sh: 0.28, r: 0.34, wall: 'brick' },
  { floors: 7, sh: 0.26, r: 0.3, wall: 'stone' },
  { floors: 5, sh: 0.3, r: 0.4, wall: 'white' },
];

export function homeParts(level, dna) {
  const b = [], g = [];
  const C = dna.colors;
  const L = LEVEL[Math.min(level, 6)];
  const r = L.r * dna.w;
  const sh = L.sh * dna.h;
  const segs = dna.walls === 'round' ? 14 : dna.walls === 'hex' ? 6 : dna.walls === 'oct' ? 8 : 4;
  const wallCol = { mud: new THREE.Color(C.wood).lerp(new THREE.Color(C.cream), 0.45).getHex(), stone: C.stone, cream: C.cream, brick: C.brick, white: 0xf4f6fa }[L.wall];
  const base = dna.stilts && level <= 2 ? 0.14 : 0;
  if (base) {
    for (const [x, z] of [[r * 0.7, r * 0.7], [-r * 0.7, r * 0.7], [r * 0.7, -r * 0.7], [-r * 0.7, -r * 0.7]]) b.push(colored(G.cyl(0.025, 0.03, base, 5), C.dark, M(x, base / 2, z)));
    b.push(colored(G.box(r * 2.1, 0.03, r * 2.1), C.wood, M(0, base, 0)));
    b.push(colored(G.box(0.1, 0.02, 0.22), C.wood, M(0, base * 0.5, r * 1.1, -0.6)));
  }
  const H = L.floors * sh;
  // walls
  const wallGeo = segs === 4 ? G.box(r * 1.8, H, r * 1.8) : G.cyl(r, r * 1.04, H, segs);
  b.push(colored(wallGeo, wallCol, M(0, base + H / 2, 0, 0, segs === 6 || segs === 8 ? Math.PI / segs : 0, 0)));
  // floor trim
  for (let f = 1; f < L.floors; f++) {
    const y = base + f * sh;
    b.push(colored(segs === 4 ? G.box(r * 1.86, 0.025, r * 1.86) : G.cyl(r * 1.06, r * 1.06, 0.025, segs), level >= 5 ? C.slate : C.dark, M(0, y, 0)));
  }
  if (level === 2) for (const s of [1, -1]) b.push(colored(G.box(0.03, H, 0.03), C.dark, M(s * r * 0.9, base + H / 2, r * 0.9)));
  // door (creature-sized)
  const front = segs === 4 ? r * 0.9 : r * 0.98;
  b.push(colored(G.box(0.13, 0.24, 0.03), C.dark, M(0, base + 0.12, front + 0.005)));
  if (dna.windows === 'arched') b.push(colored(G.cyl(0.065, 0.065, 0.03, 10), C.dark, M(0, base + 0.24, front + 0.005, Math.PI / 2)));
  // windows on every floor, around the walls
  const perRing = level >= 5 ? 6 : level >= 3 ? 4 : 2;
  for (let f = 0; f < L.floors; f++) {
    const y = base + f * sh + sh * (f === 0 ? 0.62 : 0.5);
    for (let k = 0; k < perRing; k++) {
      const ang = (k / perRing) * Math.PI * 2 + (f === 0 ? Math.PI / perRing + 0.6 : 0);
      if (f === 0 && Math.abs(Math.sin(ang / 2)) < 0.25) continue; // keep the door clear
      const rr = segs === 4 ? r * 0.91 : r * 1.0;
      let x = Math.sin(ang) * rr, z = Math.cos(ang) * rr;
      if (segs === 4) { const m = Math.max(Math.abs(Math.sin(ang)), Math.abs(Math.cos(ang))); x /= m; z /= m; x *= 0.99; z *= 0.99; }
      g.push(...windowParts(dna.windows, x, y, z, ang, C.glow));
      if (dna.ornament === 'flowerbox' && f === 0 && level <= 4) b.push(colored(G.box(0.1, 0.03, 0.04), 0x4cb050, M(x * 1.04, y - 0.07, z * 1.04, 0, ang, 0)), colored(G.sphere(0.018, 5, 4), 0xff8fb8, M(x * 1.05, y - 0.05, z * 1.05)));
    }
  }
  // roof
  const top = base + H;
  const roofShape = level <= 1 ? dna.earlyRoof : level >= 5 ? dna.top : dna.roof;
  const roofCol = level === 0 ? C.thatch : level === 1 ? new THREE.Color(C.thatch).lerp(new THREE.Color(C.red), 0.78).getHex() : C.red;
  const rh = (level >= 5 ? 0.3 : 0.32) * dna.roofH * (level === 0 ? 1.1 : 1);
  const rr = r * dna.overhang * (roofShape === 'flat' ? 1 : 1.12);
  if (roofShape === 'antenna') {
    b.push(...roofParts('flat', r, 0.05, top, C.slate, segs, C.gold));
    b.push(colored(G.cyl(0.008, 0.008, 0.4, 4), C.metal, M(r * 0.3, top + 0.25, 0)));
    g.push(colored(G.sphere(0.025, 6, 4), 0xff5a5a, M(r * 0.3, top + 0.46, 0)));
  } else b.push(...roofParts(roofShape, rr, rh, top, roofCol, segs, C.gold));
  // ornaments
  const peak = top + (roofShape === 'flat' || roofShape === 'antenna' ? 0.08 : rh * (roofShape === 'spire' ? 1.9 : roofShape === 'onion' ? 1.1 : 0.95));
  switch (level >= 6 ? 'orb' : dna.ornament) {
    case 'banner': b.push(colored(G.cyl(0.007, 0.007, 0.26, 4), C.dark, M(0, peak + 0.11, 0)), colored(G.box(0.1, 0.06, 0.008), C.gold, M(0.05, peak + 0.2, 0))); break;
    case 'orb': g.push(colored(G.sphere(0.04, 8, 6), C.glow, M(0, peak + 0.05, 0))); break;
    case 'weathervane': b.push(colored(G.cyl(0.005, 0.005, 0.16, 4), C.metal, M(0, peak + 0.06, 0)), colored(G.cone(0.025, 0.08, 4), C.gold, M(0, peak + 0.15, 0, 0, 0, Math.PI / 2))); break;
    case 'horns': for (const s of [1, -1]) b.push(colored(G.cone(0.035, 0.14, 6), 0xf4ead2, M(s * r * 0.55, peak - rh * 0.25, 0, 0, 0, s * -0.6))); break;
    case 'chimneys': if (level >= 1 && level <= 4) b.push(colored(G.box(0.08, 0.22, 0.08), C.dstone, M(r * 0.45, top + rh * 0.45, -r * 0.2))); break;
    case 'lantern': g.push(colored(G.box(0.05, 0.07, 0.05), C.glow, M(0.12, base + 0.22, front + 0.05))); break;
  }
  if (level >= 6) g.push(colored(G.torus(r * 1.05, 0.02, 5, 24), C.glow, M(0, base + 0.05, 0, Math.PI / 2, 0, 0)));
  return { b, g, height: peak + 0.1 };
}

// ------------------------------------------------------------------ fields
// crop plants for one field, built at full size; the renderer scales them by growth
export function cropParts(dna) {
  const out = [];
  const ripe = new THREE.Color().setHSL(dna.cropHue, 0.65, 0.58).getHex();
  const leaf = new THREE.Color().setHSL(0.27 + dna.cropHue * 0.1, 0.5, 0.42).getHex();
  for (let row = 0; row < 4; row++) for (let k = 0; k < 5; k++) {
    const x = -0.36 + k * 0.18, z = -0.33 + row * 0.22, j = ((row * 5 + k) * 0.618) % 1;
    switch (dna.crop) {
      case 'grain':
        for (let s = 0; s < 3; s++) {
          out.push(colored(G.cyl(0.006, 0.008, 0.16, 4), leaf, M(x + (s - 1) * 0.025, 0.08, z, 0, 0, (s - 1) * 0.15)));
          out.push(colored(G.sphere(0.02, 5, 4), ripe, M(x + (s - 1) * 0.035, 0.17, z, 0, 0, 0, 0.7, 1.8, 0.7)));
        }
        break;
      case 'leafy':
        out.push(colored(G.ico(0.055, 1), leaf, M(x, 0.045, z, 0, 0, 0, 1, 0.75, 1)));
        out.push(colored(G.ico(0.04, 1), ripe, M(x, 0.06, z, 0, j * 3, 0, 1, 0.8, 1)));
        break;
      case 'tall':
        out.push(colored(G.cyl(0.01, 0.014, 0.3, 5), leaf, M(x, 0.15, z)));
        out.push(colored(G.box(0.12, 0.012, 0.03), leaf, M(x, 0.14, z, 0, j * 3, 0.4)));
        out.push(colored(G.sphere(0.022, 6, 4), ripe, M(x + 0.02, 0.2, z, 0, 0, 0, 1, 2.2, 1)));
        out.push(colored(G.cone(0.012, 0.06, 4), 0xf2e2a0, M(x, 0.33, z)));
        break;
      case 'pumpkin':
        if (k % 2 === 0) out.push(colored(G.sphere(0.06, 8, 6), ripe, M(x, 0.045, z, 0, 0, 0, 1, 0.75, 1)), colored(G.cyl(0.006, 0.006, 0.03, 4), leaf, M(x, 0.1, z)));
        out.push(colored(G.box(0.16, 0.01, 0.04), leaf, M(x, 0.01, z + 0.03, 0, j * 2, 0)));
        break;
      case 'bulb':
        out.push(colored(G.sphere(0.035, 6, 5), ripe, M(x, 0.02, z)));
        for (let s = 0; s < 3; s++) out.push(colored(G.box(0.012, 0.11, 0.02), leaf, M(x, 0.08, z, 0, s * 2.1, 0.3)));
        break;
      case 'mushroom':
        out.push(colored(G.cyl(0.012, 0.016, 0.08, 6), 0xf2ead8, M(x, 0.04, z)));
        out.push(colored(new THREE.SphereGeometry(0.05, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), ripe, M(x, 0.075, z, 0, 0, 0, 1, 0.75, 1)));
        break;
    }
  }
  // split into foliage (grows from sprouting) and fruit (swells as it ripens)
  const lc = new THREE.Color(leaf), leaves = [], fruit = [];
  for (const part of out) {
    const c = part.attributes.color.array;
    (Math.abs(c[0] - lc.r) + Math.abs(c[1] - lc.g) + Math.abs(c[2] - lc.b) < 0.01 ? leaves : fruit).push(part);
  }
  return { leaves, fruit };
}

// a field's fixtures: soil and furrows, then irrigation, scarecrows, sprinklers
export function farmParts(level, dna) {
  const C = dna.colors, b = [], g = [];
  b.push(colored(G.box(0.94, 0.05, 0.94), C.soil, M(0, 0.025, 0)));
  for (let k = 0; k < 4; k++) b.push(colored(G.box(0.86, 0.02, 0.07), 0x6b4426, M(0, 0.055, -0.33 + k * 0.22)));
  if (level >= 4) for (let k = 0; k < 3; k++) g.push(colored(G.box(0.86, 0.012, 0.03), 0x5fc8ef, M(0, 0.056, -0.22 + k * 0.22)));
  if (level >= 6) {
    for (const x of [-0.42, 0, 0.42]) b.push(colored(G.torus(0.42, 0.012, 4, 16, Math.PI), 0xe8f2f8, M(x, 0.05, 0, 0, Math.PI / 2, 0)));
    g.push(colored(G.box(0.9, 0.01, 0.9), 0x9ff7c8, M(0, 0.06, 0)));
  } else if (level >= 5) {
    b.push(colored(G.cyl(0.012, 0.012, 0.3, 5), C.metal, M(0.43, 0.15, 0.43)), colored(G.cyl(0.04, 0.04, 0.02, 8), C.metal, M(0.43, 0.3, 0.43)));
  } else {
    // scarecrow in the people's own colours
    b.push(colored(G.cyl(0.01, 0.01, 0.32, 4), C.dark, M(0.4, 0.16, 0.42)), colored(G.cyl(0.008, 0.008, 0.2, 4), C.dark, M(0.4, 0.24, 0.42, 0, 0, Math.PI / 2)));
    b.push(colored(G.sphere(0.045, 8, 6), 0xf2e2a0, M(0.4, 0.34, 0.42)), colored(G.box(0.1, 0.1, 0.04), C.red, M(0.4, 0.22, 0.42)));
    b.push(colored(G.cone(0.06, 0.07, 8), C.gold, M(0.4, 0.4, 0.42)));
  }
  return { b, g };
}
