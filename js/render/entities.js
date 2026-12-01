// People and wildlife.
//
// Every world of the Cradle grows its own kind of being (see sim/species.js),
// and each kind has its own body plan, way of moving and habits: round hoppers,
// stilt-legged waders, mushroom folk, six-legged insectfolk, tentacled
// shallows-dwellers, birdfolk, walking stone, tree folk, drifting balloons,
// coiling serpents, shaggy beasts and wobbling jelly.
//
// Within a species each person's body is still read from their genes, so as the
// gene pool drifts the whole people visibly changes: stature → size,
// intellect → head and eyes, vigour → leg length, and some kinds grow horns,
// crests, tails, ruffs or a third eye from aggression, charisma, constitution,
// cold tolerance and intellect. Their role adds a hat and a tool. All of this
// is drawing only — it never touches the simulation.
import * as THREE from 'three';
import { MAX_AGENTS, ADULT_AGE } from '../sim/constants.js';
import { SPECIES } from '../sim/species.js';
import { toon, outlineMaterial, colored, merge, M, G, OUTLINE_COLOR, RAMP } from './toon.js';
import { topY, WATER_Y } from './terrain.js';
import { archFor } from './architecture.js';

export const ROLE_COLORS = {
  forager: 0x6bbf59, hunter: 0x9c6b3c, fisher: 0x3aa6b9, farmer: 0xd9b44a, laborer: 0xe08a3c, builder: 0xd0563b,
  scholar: 0x8e6cc9, maker: 0x6c7fa0, speaker: 0xf2f2f2, healer: 0xe88fb0, explorer: 0x3d5a9e, voyager: 0xeeeeee,
  warrior: 0xa83a3a, miner: 0x7a6a5a, herder: 0xb9a36a,
};
const ROLE_GEAR = {
  forager: [null, 'basket'], farmer: ['straw', null], hunter: ['feather', 'spear'], fisher: ['beanie', 'rod'],
  laborer: ['hard', null], builder: ['hard', 'hammer'], scholar: ['mortar', 'book'], maker: ['goggles', 'wrench'],
  healer: ['leaves', null], explorer: ['feather', 'lantern'], speaker: [null, 'staff'], voyager: [null, null],
};

// Body plans. Sizes are multipliers on the gene-driven base body.
//   gait: how they get about      pace: how fast their limbs cycle
//   fused: the face sits on the body (no separate head)
//   arm: what they hold tools with      sleep: how they rest
//   orn: which gene-driven ornaments this kind can grow
const LOOKS = {
  sprout: { legs: 'genes', gait: 'walk', pace: 1, orn: ['three', 'ears', 'horns', 'fluff', 'tail', 'crest', 'blush'], sprig: true,
    pal: { h: null, s: [0.5, 0.7], l: [0.62, 0.74] } },
  blob: { legs: 0, gait: 'wobble', pace: 0.55, jelly: true, fused: true, bwM: 1.45, bhM: 1.9, hrM: 0.9, arm: 'pseudo', sleep: 'flat', orn: ['three', 'blush'],
    pal: { h: [0.28, 0.58], s: [0.55, 0.8], l: [0.58, 0.7] } },
  wader: { legs: 2, legH: 0.3, legStyle: 'thin', gait: 'stride', pace: 0.6, bwM: 0.8, bhM: 0.62, zs: 1.55, hrM: 0.6, neck: 0.26, beak: 0.17, arm: 'wing', orn: ['crest'],
    pal: { h: [0.9, 1.1], s: [0.45, 0.7], l: [0.7, 0.82] } },
  fungal: { legs: 0, gait: 'waddle', pace: 0.7, bwM: 0.78, bhM: 1.2, hrM: 0.78, cap: true, arm: 'stub', spores: true, orn: ['blush'],
    pal: { h: [0.07, 0.13], s: [0.2, 0.35], l: [0.8, 0.88] } },
  insect: { legs: 6, legH: 0.08, legStyle: 'insect', gait: 'scuttle', pace: 1.7, bwM: 0.78, bhM: 0.75, hrM: 0.85, eyes: 'compound', abdomen: true, mandibles: true, antenna: true, wings: true, arm: 'thin', orn: ['horns'],
    pal: { h: null, s: [0.45, 0.7], l: [0.32, 0.44] } },
  octopoid: { legs: 0, gait: 'undulate', pace: 0.6, bwM: 1.05, bhM: 0.5, hrM: 1.5, mantle: true, tentacles: 6, arm: 'tentacle', orn: ['three'],
    pal: { h: [0.76, 1.0], s: [0.5, 0.72], l: [0.56, 0.68] } },
  bird: { legs: 2, legH: 0.085, legStyle: 'bird', gait: 'hop', pace: 0.8, bwM: 1.25, bhM: 1.0, hrM: 0.88, beak: 0.075, arm: 'wing', tailFan: true, eyes: 'bead', orn: ['crest', 'fluff', 'blush'],
    pal: { h: null, s: [0.7, 0.88], l: [0.55, 0.66] } },
  golem: { legs: 2, legH: 0.075, legStyle: 'thick', gait: 'stomp', pace: 0.45, box: true, bwM: 1.4, bhM: 1.15, hrM: 0.72, arm: 'fist', eyes: 'glow', crystals: true, sleep: 'crouch', orn: ['horns'],
    pal: { h: [0.04, 0.16], s: [0.05, 0.16], l: [0.5, 0.64] } },
  sylvan: { legs: 'roots', gait: 'sway', pace: 0.5, trunk: true, fused: true, bwM: 0.85, bhM: 1.65, hrM: 0.8, crown: true, arm: 'branch', eyes: 'knot', sleep: 'stand', orn: [],
    pal: { h: [0.06, 0.1], s: [0.32, 0.45], l: [0.36, 0.46] } },
  floater: { legs: 0, gait: 'float', pace: 0.4, jelly: true, fused: true, bwM: 1.5, bhM: 2.5, hrM: 0.8, tendrils: 7, arm: 'tendril', lift: 0.3, sleep: 'sink', orn: ['three', 'blush'],
    pal: { h: null, s: [0.45, 0.62], l: [0.76, 0.86] } },
  serpent: { legs: 0, gait: 'slither', pace: 0.6, bwM: 0.72, bhM: 0.95, hrM: 0.95, coils: 9, hood: true, tongue: true, arm: 'stub', eyes: 'slit', orn: ['horns', 'crest'],
    pal: { h: [0.22, 0.52], s: [0.5, 0.72], l: [0.44, 0.56] } },
  beast: { legs: 2, legH: 0.12, gait: 'trot', pace: 1.1, bwM: 1.05, bhM: 0.8, zs: 1.7, hrM: 1.0, snout: true, ears: 'long', mane: true, bushy: true, frontLegs: true, rears: true, arm: 'paw', orn: ['horns', 'fluff'],
    pal: { h: [0.04, 0.12], s: [0.4, 0.62], l: [0.45, 0.62] } },
};
export function lookOf(id) { return LOOKS[id] || LOOKS.sprout; }

const _w = new THREE.Matrix4(), _b = new THREE.Matrix4(), _l = new THREE.Matrix4(), _c1 = new THREE.Matrix4(), _c2 = new THREE.Matrix4(), _t = new THREE.Matrix4();
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _c3 = new THREE.Color();
const _sph = new THREE.Sphere();
const UP = new THREE.Vector3(0, 1, 0), ZAX = new THREE.Vector3(0, 0, 1);
const WHITE = new THREE.Color(0xffffff), GREY = new THREE.Color(0xd8d8d8), SICK = new THREE.Color(0x9acd6a);
const BEAK = new THREE.Color(0xf2a83a), TONGUE = new THREE.Color(0xe0405a), BARK = new THREE.Color(0x5a3f2a);
const LEAVES = [[0x8fdc6a, 0xffb3d1], [0x4cae4f, 0x3f9a45], [0xe8892f, 0xd4532f], [0xc9d9cf, 0xf2f6f8]]; // by season

function L(out, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _v.set(x, y, z);
  _s.set(sx, sy, sz);
  return out.compose(_v, _q, _s);
}
const _eY = new THREE.Euler(0, 0, 0, 'YXZ');
// like L, but tilts first and then turns: handy for limbs that splay outward
function LY(out, x, y, z, yaw, tilt, sx, sy, sz) {
  _eY.set(tilt, yaw, 0);
  _q.setFromEuler(_eY);
  _v.set(x, y, z);
  _s.set(sx, sy, sz);
  return out.compose(_v, _q, _s);
}
const inRange = (r, t) => r[0] + (r[1] - r[0]) * t;
// arm thickness and length (and depth, for wings) by kind of limb
const ARM_SIZE = { stub: [0.032, 0.058], pseudo: [0.045, 0.055], wing: [0.022, 0.1, 0.065], thin: [0.012, 0.07], tentacle: [0.022, 0.1], fist: [0.045, 0.08], branch: [0.016, 0.11], tendril: [0.011, 0.12], paw: [0.032, 0.06] };

// stable per-person look, from species and genes (never changes for a person)
function phenotype(a, sid) {
  const P = lookOf(sid);
  const g = a.genes, k = a.look;
  const loco = g.vigor + g.strength * 0.5;
  const legs = P.legs === 'genes' ? (loco > 0.78 ? 4 : loco < 0.68 ? 0 : 2) : P.legs;
  const can = new Set(P.orn);
  const p = {
    P, sid, legs,
    legH: P.legs === 'genes' ? (legs === 2 ? 0.1 : legs === 4 ? 0.075 : 0) : P.legs === 'roots' ? 0.03 : (P.legH || 0) * (0.85 + g.vigor * 0.3),
    bw: (0.1 + g.stature * 0.05 + g.constitution * 0.03) * (P.bwM || 1),
    bh: (0.17 + g.stature * 0.08) * (P.bhM || 1),
    hr: (0.125 + g.intellect * 0.05) * (P.hrM || 1),
    eye: 0.026 + g.intellect * 0.014,
    three: can.has('three') && g.intellect > 0.53,
    ears: P.ears || (can.has('ears') ? (g.curiosity > 0.52 ? 'antenna' : g.curiosity < 0.45 ? 'round' : 'long') : null),
    earLen: 0.07 + g.sociability * 0.09,
    horns: can.has('horns') && g.aggression > 0.53 ? 0.045 + (g.aggression - 0.53) * 0.5 : 0,
    fluff: P.mane || (can.has('fluff') && g.coldTol > 0.6),
    tail: P.bushy ? 1.5 : can.has('tail') && g.constitution + g.vigor > 1.02 ? Math.min(1.6, 0.7 + (g.constitution + g.vigor - 1.02) * 5) : 0,
    curly: g.empathy > g.aggression,
    crest: can.has('crest') && g.charisma > 0.55,
    blush: can.has('blush') && g.empathy > 0.47,
    arm: 0.8 + g.strength * 0.45,
    phase: (a.id * 0.618) % 1,
  };
  // colour genes vary only a little within a people, so they are amplified:
  // families look alike, but lineages drift into their own hues — within the
  // range their kind comes in
  const t = ((k.skin * 2.6 + k.hairHue * 0.7 + g.coldTol * 0.6) % 1 + 1) % 1;
  const pal = P.pal;
  const hue = pal.h ? ((inRange(pal.h, t) % 1) + 1) % 1 : t;
  p.body = new THREE.Color().setHSL(hue, inRange(pal.s, g.charisma), inRange(pal.l, g.constitution));
  p.belly = p.body.clone().lerp(WHITE, 0.45);
  p.dark = p.body.clone().multiplyScalar(0.72);
  p.accent = new THREE.Color().setHSL((hue + 0.45 + k.hairHue * 0.4) % 1, 0.65, 0.6);
  p.feathers = [0, 0.33, 0.66].map((o) => new THREE.Color().setHSL((k.hairHue + o) % 1, 0.7, 0.62));
  if (P.cap) { p.cap = new THREE.Color().setHSL([0.0, 0.78, 0.6, 0.08][Math.floor(k.hairHue * 4) % 4] + g.charisma * 0.04, 0.7, 0.5); p.spot = new THREE.Color(0xfff6e8); }
  if (P.box) { p.accent.setHSL((k.hairHue * 1.7) % 1, 0.85, 0.62); p.dark = p.body.clone().multiplyScalar(0.8); }
  if (P.trunk) p.dark = BARK.clone().lerp(p.body, 0.3);
  if (P.legStyle === 'bird' || P.legStyle === 'thin') p.dark = BEAK.clone().lerp(p.body, 0.25);
  if (P.legStyle === 'insect') { p.dark = p.body.clone().multiplyScalar(0.5); p.accent.setHSL((hue + 0.12) % 1, 0.85, 0.58); }
  if (P.mantle) p.accent.setHSL((hue + 0.08) % 1, 0.6, 0.78);
  if (sid === 'serpent') p.belly = new THREE.Color().setHSL(0.13, 0.55, 0.78);
  return p;
}

export class Entities {
  constructor(scene, sim) {
    this.scene = scene;
    this.sim = sim;
    this.S = sim.world.size;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.parts = [];
    const cap = MAX_AGENTS + 60;
    const mk = (geo, mat, n = cap, shadow = false) => {
      const m = new THREE.InstancedMesh(geo, mat, n);
      m.count = 0; m.frustumCulled = false; m.castShadow = shadow; m._n = 0;
      this.group.add(m); this.parts.push(m);
      return m;
    };
    const unit = () => new THREE.SphereGeometry(1, 16, 12);
    const pivotDown = (geo) => { geo.translate(0, -1, 0); return geo; };      // pivot at the top
    const pivotUp = (geo, h = 0.5) => { geo.translate(0, h, 0); return geo; }; // pivot at the base
    const tm = toon(0xffffff);

    // body
    this.body = mk(unit(), tm, cap, true);
    this.belly = mk(unit(), tm);
    this.tunic = mk(new THREE.CylinderGeometry(1, 1, 1, 18), tm);
    this.head = mk(unit(), tm, cap, true);
    this.bodyOut = mk(unit(), outlineMaterial(0.09));
    this.headOut = mk(unit(), outlineMaterial(0.09));
    this.skirt = mk(unit(), tm);
    this.leg = mk(pivotUp(new THREE.CylinderGeometry(1, 0.85, 1, 8), -0.5), tm, cap * 6);
    this.foot = mk(unit(), tm, cap * 6);
    this.arm = mk(pivotDown(new THREE.SphereGeometry(1, 10, 8)), tm, cap * 2);
    // face
    this.eyeW = mk(unit(), new THREE.MeshBasicMaterial({ color: 0xffffff }), cap * 3);
    this.pupil = mk(unit(), new THREE.MeshBasicMaterial({ color: 0x241a30 }), cap * 3);
    this.glint = mk(new THREE.SphereGeometry(1, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }), cap * 3);
    this.blush = mk(unit(), new THREE.MeshBasicMaterial({ color: 0xff8fa8 }), cap * 2);
    // ornaments
    this.earRound = mk(unit(), tm, cap * 2);
    this.earLong = mk(pivotUp(new THREE.ConeGeometry(1, 1, 10)), tm, cap * 2);
    this.stalk = mk(pivotUp(new THREE.CylinderGeometry(1, 1, 1, 5)), tm, cap * 2);
    this.bobble = mk(unit(), tm, cap * 2);
    this.horn = mk(pivotUp(new THREE.ConeGeometry(1, 1, 8)), toon(0xf4ead2), cap * 2);
    this.feather = mk(pivotUp(new THREE.SphereGeometry(1, 8, 6), 1), tm, cap * 3);
    this.ruff = mk(new THREE.TorusGeometry(1, 0.42, 7, 16), tm);
    this.sash = mk(new THREE.TorusGeometry(1, 0.16, 5, 18), tm);
    // gear (built at real size; scaled with the head)
    const vc = toon(0xffffff, { vertexColors: true });
    const gear = (parts) => mk(merge(parts), vc);
    this.hats = {
      straw: gear([colored(G.cyl(0.19, 0.19, 0.014, 18), 0xe8c35a, M(0, 0.005, 0)), colored(G.cyl(0.085, 0.1, 0.07, 14), 0xe8c35a, M(0, 0.04, 0)), colored(G.cyl(0.101, 0.101, 0.018, 14), 0xd2553f, M(0, 0.02, 0))]),
      hard: gear([colored(new THREE.SphereGeometry(0.125, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0xf2c12e, M(0, 0, 0)), colored(G.cyl(0.14, 0.14, 0.012, 16), 0xf2c12e, M(0, 0.004, 0.02)), colored(G.box(0.02, 0.03, 0.2), 0xe0a812, M(0, 0.11, 0))]),
      feather: gear([colored(G.cyl(0.09, 0.115, 0.06, 12), 0x3f8f4a, M(0, 0.03, 0, -0.15)), colored(new THREE.SphereGeometry(0.025, 8, 6), 0xd94f4f, M(0.07, 0.1, -0.03, 0.4, 0, -0.5, 0.7, 2.6, 0.4))]),
      beanie: gear([colored(new THREE.SphereGeometry(0.12, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0x3aa6b9, M(0, -0.01, 0)), colored(G.sphere(0.035, 8, 6), 0xf5efe0, M(0, 0.12, 0))]),
      mortar: gear([colored(G.cyl(0.09, 0.09, 0.05, 12), 0x2d2440, M(0, 0.02, 0)), colored(G.box(0.22, 0.014, 0.22), 0x2d2440, M(0, 0.05, 0, 0, Math.PI / 4, 0)), colored(G.cyl(0.004, 0.004, 0.08, 4), 0xf2c94c, M(0.08, 0.02, 0.08)), colored(G.sphere(0.012, 6, 4), 0xf2c94c, M(0.08, -0.02, 0.08))]),
      goggles: gear([colored(G.torus(0.12, 0.012, 5, 18), 0x5a4a3a, M(0, -0.03, 0, Math.PI / 2 - 0.25)), colored(G.cyl(0.03, 0.03, 0.02, 10), 0x8fd3f0, M(0.04, -0.01, 0.115, Math.PI / 2 - 0.3)), colored(G.cyl(0.03, 0.03, 0.02, 10), 0x8fd3f0, M(-0.04, -0.01, 0.115, Math.PI / 2 - 0.3))]),
      leaves: gear([colored(G.torus(0.105, 0.012, 5, 16), 0x4cb050, M(0, -0.01, 0, Math.PI / 2)), ...[0, 1, 2, 3, 4].map((i) => colored(G.sphere(0.03, 6, 4), i % 2 ? 0x7bd36a : 0x4cb050, M(Math.cos(i * 1.26) * 0.105, 0.01, Math.sin(i * 1.26) * 0.105, 0, 0, 0, 1, 0.5, 1.6)))]),
      crown: gear([colored(G.cyl(0.085, 0.09, 0.05, 10, 1), 0xf2c94c, M(0, 0.02, 0)), ...[0, 1, 2, 3, 4].map((i) => colored(G.cone(0.02, 0.05, 4), 0xf2c94c, M(Math.cos(i * 1.26) * 0.08, 0.065, Math.sin(i * 1.26) * 0.08))), colored(G.sphere(0.016, 6, 4), 0xe05a8a, M(0, 0.025, 0.09))]),
      flower: gear([...[0, 1, 2, 3, 4].map((i) => colored(G.sphere(0.026, 6, 4), 0xffb3d1, M(0.07 + Math.cos(i * 1.26) * 0.03, 0.02, 0.03 + Math.sin(i * 1.26) * 0.03, 0, 0, 0, 1, 0.5, 1))), colored(G.sphere(0.02, 6, 4), 0xffe066, M(0.07, 0.03, 0.03))]),
    };
    this.items = {
      basket: gear([colored(G.cyl(0.06, 0.045, 0.06, 10), 0xc08a4a, M(0, -0.05, 0.02)), colored(G.torus(0.05, 0.008, 4, 10), 0x9b6a3c, M(0, -0.01, 0.02)), colored(G.sphere(0.02, 6, 4), 0xd94f4f, M(0.02, -0.02, 0.03)), colored(G.sphere(0.02, 6, 4), 0x7b5cd6, M(-0.015, -0.02, 0.01))]),
      spear: gear([colored(G.cyl(0.008, 0.008, 0.4, 5), 0x8a5a33, M(0, 0.05, 0.03)), colored(G.cone(0.02, 0.06, 5), 0xc9c9d6, M(0, 0.28, 0.03))]),
      rod: gear([colored(G.cyl(0.006, 0.008, 0.4, 5), 0x8a5a33, M(0, 0.1, 0.12, 0.9)), colored(G.cyl(0.002, 0.002, 0.25, 3), 0xf5f5f0, M(0, 0.12, 0.33))]),
      hoe: gear([colored(G.cyl(0.007, 0.007, 0.3, 5), 0x8a5a33, M(0, 0.06, 0.03)), colored(G.box(0.06, 0.012, 0.05), 0x8a8f99, M(0, 0.2, 0.06))]),
      seeds: gear([colored(G.sphere(0.04, 8, 6), 0xd9c08a, M(0, -0.04, 0.03, 0, 0, 0, 1, 1.1, 0.9)), colored(G.cyl(0.015, 0.025, 0.02, 6), 0xb59a66, M(0, 0.0, 0.03))]),
      can: gear([colored(G.cyl(0.035, 0.04, 0.06, 10), 0x5fa8d9, M(0, -0.05, 0.04)), colored(G.cyl(0.006, 0.01, 0.08, 5), 0x5fa8d9, M(0, -0.04, 0.1, 1.0)), colored(G.torus(0.025, 0.006, 4, 8), 0x4a8fbf, M(0, -0.01, 0.0))]),
      sickle: gear([colored(G.cyl(0.007, 0.007, 0.09, 5), 0x8a5a33, M(0, 0.0, 0.03)), colored(G.torus(0.04, 0.007, 4, 10, Math.PI), 0xc9c9d6, M(0.02, 0.06, 0.03))]),
      slate: gear([colored(G.box(0.08, 0.1, 0.01), 0x2d2440, M(0, -0.03, 0.05, -0.5)), colored(G.box(0.07, 0.085, 0.012), 0x7ff0ff, M(0, -0.03, 0.052, -0.5))]),
    };
    // tools change with what a people knows about materials: stone → metal → powered
    for (const [tier, head, handle] of [['s', 0x9a948c, 0x8a5a33], ['m', 0xc9ced8, 0x6e4526], ['p', 0x6ff0ff, 0x444b55]]) {
      this.items['hammer_' + tier] = gear([colored(G.cyl(0.008, 0.008, 0.16, 5), handle, M(0, 0.04, 0.03)), colored(G.box(0.07, 0.035, 0.035), head, M(0, 0.12, 0.03))]);
      this.items['axe_' + tier] = gear([colored(G.cyl(0.008, 0.008, 0.2, 5), handle, M(0, 0.05, 0.03)), colored(G.box(0.012, 0.06, 0.06), head, M(0, 0.13, 0.06))]);
      this.items['pick_' + tier] = gear([colored(G.cyl(0.008, 0.008, 0.2, 5), handle, M(0, 0.05, 0.03)), colored(G.cone(0.014, 0.12, 5), head, M(0, 0.14, 0.08, Math.PI / 2)), colored(G.cone(0.014, 0.08, 5), head, M(0, 0.14, -0.01, -Math.PI / 2))]);
    }
    // farm machines, one family per people (tinted by their palette)
    this.machines = {
      wheels: gear([colored(G.box(0.2, 0.09, 0.3), 0xffffff, M(0, 0.1, 0)), colored(G.box(0.12, 0.07, 0.1), 0xffffff, M(0, 0.18, -0.06)), colored(G.cyl(0.012, 0.012, 0.1, 5), 0x555555, M(0.06, 0.2, 0.1)),
        ...[[0.11, 0.1, 0.06], [-0.11, 0.1, 0.06], [0.11, -0.1, 0.045], [-0.11, -0.1, 0.045]].map(([x, z, r]) => colored(G.cyl(r, r, 0.04, 10), 0x2d2a33, M(x, r, z, 0, 0, Math.PI / 2)))]),
      walker: gear([colored(G.sphere(0.13, 10, 8), 0xffffff, M(0, 0.2, 0, 0, 0, 0, 1, 0.6, 1.2)), colored(G.sphere(0.04, 6, 4), 0x7ff0ff, M(0, 0.22, 0.15)),
        ...[[0.09, 0.1], [-0.09, 0.1], [0.09, -0.1], [-0.09, -0.1]].map(([x, z]) => colored(G.cyl(0.012, 0.018, 0.16, 5), 0x555a66, M(x * 1.2, 0.08, z * 1.2, z > 0 ? 0.3 : -0.3, 0, x > 0 ? -0.25 : 0.25)))]),
      hover: gear([colored(G.cyl(0.16, 0.12, 0.06, 14), 0xffffff, M(0, 0.16, 0)), colored(G.sphere(0.07, 10, 6), 0xbfefff, M(0, 0.2, -0.02, 0, 0, 0, 1, 0.6, 1)), colored(G.torus(0.14, 0.012, 4, 16), 0x7ff0ff, M(0, 0.12, 0, Math.PI / 2))]),
      drone: gear([colored(G.box(0.1, 0.04, 0.1), 0xffffff, M(0, 0, 0)), ...[[0.08, 0.08], [-0.08, 0.08], [0.08, -0.08], [-0.08, -0.08]].map(([x, z]) => colored(G.cyl(0.045, 0.045, 0.006, 10), 0xbfefff, M(x, 0.03, z))), colored(G.cyl(0.004, 0.004, 0.06, 4), 0x555555, M(0, -0.04, 0))]),
    };
    for (const m of Object.values(this.machines)) m.castShadow = true;
    // war gear: spears by material, shields in the colour of whoever they fight for
    for (const [tier, head] of [['s', 0x9a948c], ['m', 0xc9ced8], ['p', 0x6ff0ff]]) this.items['spear_' + tier] = gear([colored(G.cyl(0.008, 0.008, 0.42, 5), 0x6e4526, M(0, 0.08, 0.03)), colored(G.cone(0.022, 0.07, 5), head, M(0, 0.32, 0.03))]);
    this.shield = mk(new THREE.CylinderGeometry(1, 1, 0.15, 12), tm, cap);
    this.shieldBoss = mk(unit(), toon(0xd8d0c0), cap);
    this.helmet = mk(new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), toon(0xb8bec8), cap);
    this.scarf = mk(new THREE.TorusGeometry(1, 0.45, 6, 14), tm, cap);
    this.cart = gear([colored(G.box(0.16, 0.08, 0.18), 0xffffff, M(0, 0.1, 0)), colored(G.box(0.17, 0.02, 0.19), 0xffffff, M(0, 0.15, 0)),
      colored(G.cyl(0.05, 0.05, 0.02, 10), 0x4a3a2a, M(0.09, 0.05, 0, 0, 0, Math.PI / 2)), colored(G.cyl(0.05, 0.05, 0.02, 10), 0x4a3a2a, M(-0.09, 0.05, 0, 0, 0, Math.PI / 2)),
      colored(G.cyl(0.005, 0.005, 0.16, 4), 0x6e4526, M(0.05, 0.1, 0.16, 0.9)), colored(G.cyl(0.005, 0.005, 0.16, 4), 0x6e4526, M(-0.05, 0.1, 0.16, 0.9))]);
    this.drop = mk(new THREE.SphereGeometry(1, 6, 4), new THREE.MeshBasicMaterial({ color: 0x8fd3ff }), cap * 3);
    // body parts that only some kinds of being have
    this.hit = mk(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));  // for picking
    this.seg = mk(unit(), tm, cap * 18);                                     // tentacles, coils, necks, tendrils, abdomens, snouts
    this.cone = mk(pivotUp(new THREE.ConeGeometry(1, 1, 8)), tm, cap * 6);   // beaks, mandibles, roots
    this.boxBody = mk(new THREE.BoxGeometry(1, 1, 1), tm, cap * 2, true);
    this.boxHead = mk(new THREE.BoxGeometry(1, 1, 1), tm, cap, true);
    this.boxOut = mk(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: OUTLINE_COLOR, side: THREE.BackSide }), cap * 2);
    this.trunk = mk(new THREE.CylinderGeometry(0.78, 1, 1, 10), tm, cap, true);
    this.trunkOut = mk(new THREE.CylinderGeometry(0.78, 1, 1, 10), outlineMaterial(0.08), cap);
    this.jelly = mk(unit(), new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: RAMP, transparent: true, opacity: 0.6, depthWrite: false }), cap);
    this.nucleus = mk(unit(), tm, cap);
    const dome = () => new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    this.cap = mk(dome(), tm, cap, true);
    this.capOut = mk(dome(), outlineMaterial(0.07), cap);
    this.leaf = mk(new THREE.IcosahedronGeometry(1, 0), tm, cap * 10, true);
    this.rock = mk(new THREE.DodecahedronGeometry(1, 0), tm, cap * 5);
    this.crystal = mk(pivotUp(new THREE.ConeGeometry(1, 1, 5)), new THREE.MeshBasicMaterial({ color: 0xffffff }), cap * 4);
    this.glow = mk(unit(), new THREE.MeshBasicMaterial({ color: 0xffffff }), cap * 3);
    this.wingT = mk(unit(), new THREE.MeshBasicMaterial({ color: 0xe6f8ff, transparent: true, opacity: 0.45, depthWrite: false }), cap * 2);
    this.spore = mk(new THREE.SphereGeometry(1, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }), cap * 3);
    this.band = mk(new THREE.TorusGeometry(1, 0.13, 5, 18), tm, cap);
    this._items_done = {
      book: gear([colored(G.box(0.07, 0.09, 0.025), 0x8e3f5a, M(0, -0.03, 0.04)), colored(G.box(0.062, 0.082, 0.026), 0xf5efe0, M(0.006, -0.03, 0.04))]),
      wrench: gear([colored(G.box(0.014, 0.12, 0.01), 0x9aa5b1, M(0, 0.03, 0.03)), colored(G.torus(0.02, 0.007, 4, 8), 0x9aa5b1, M(0, 0.1, 0.03))]),
      staff: gear([colored(G.cyl(0.008, 0.01, 0.42, 5), 0x6e4526, M(0, 0.1, 0.03)), colored(G.sphere(0.03, 8, 6), 0x9ff7ff, M(0, 0.33, 0.03))]),
      lantern: gear([colored(G.cyl(0.003, 0.003, 0.05, 3), 0x444444, M(0, -0.03, 0.04)), colored(G.cyl(0.025, 0.025, 0.05, 6), 0xffd77a, M(0, -0.08, 0.04)), colored(G.cone(0.03, 0.02, 6), 0x444444, M(0, -0.045, 0.04))]),
      cane: gear([colored(G.cyl(0.007, 0.007, 0.2, 5), 0x9b6a3c, M(0, -0.08, 0.04)), colored(G.torus(0.02, 0.007, 4, 8, Math.PI), 0x9b6a3c, M(0.02, 0.02, 0.04))]),
    };
    Object.assign(this.items, this._items_done);
    this.bubble = mk(unit(), new THREE.MeshToonMaterial({ color: 0xbfefff, transparent: true, opacity: 0.35, depthWrite: false }));
    this.badge = mk(new THREE.OctahedronGeometry(0.06, 0), toon(0xffffff, { emissive: 0x333333 }));
    this.carry = mk(G.box(0.12, 0.12, 0.12), tm);
    this.shadow = mk(new THREE.CircleGeometry(1, 16), new THREE.MeshBasicMaterial({ color: 0x1a2a10, transparent: true, opacity: 0.22, depthWrite: false }));
    this.boat = mk(merge([colored(G.box(0.26, 0.1, 0.62), 0x8a5a33, M(0, 0.05, 0)), colored(G.box(0.2, 0.04, 0.5), 0xb5874f, M(0, 0.1, 0)),
      colored(G.cyl(0.015, 0.015, 0.55, 5), 0x6e4526, M(0, 0.38, 0.05)), colored(G.box(0.02, 0.3, 0.26), 0xf5efe0, M(0, 0.42, 0.12))]), vc, 300);
    this.hit.userData.pick = 'agent';
    this.index = [];
    this.smoothY = new Map();
    this.pheno = new Map();
    this.frustum = new THREE.Frustum();
    this.projM = new THREE.Matrix4();

    // wildlife: round and friendly
    const animal = (body, head, extra = []) => merge([colored(G.sphere(0.13, 12, 8), body, M(0, 0.17, 0, 0, 0, 0, 1, 0.85, 1.35)),
      colored(G.sphere(0.085, 10, 8), head, M(0, 0.24, 0.17)), colored(G.sphere(0.018, 6, 4), 0x241a30, M(0.04, 0.26, 0.24)), colored(G.sphere(0.018, 6, 4), 0x241a30, M(-0.04, 0.26, 0.24)),
      ...[[-0.06, -0.09], [0.06, -0.09], [-0.06, 0.09], [0.06, 0.09]].map(([x, z]) => colored(G.cyl(0.025, 0.022, 0.09, 6), 0x4a3426, M(x, 0.045, z))), ...extra]);
    this.animalMeshes = {
      boar: mk(animal(0x9a6b4f, 0x8a5a40, [colored(G.sphere(0.03, 6, 4), 0xf0b0b0, M(0, 0.22, 0.25)), colored(G.cone(0.012, 0.04, 4), 0xf2ead8, M(0.03, 0.21, 0.24, 1.2)), colored(G.cone(0.012, 0.04, 4), 0xf2ead8, M(-0.03, 0.21, 0.24, 1.2))]), vc, 300, true),
      deer: mk(animal(0xd59a5f, 0xc58a4f, [colored(G.cyl(0.008, 0.008, 0.12, 4), 0x6a4a30, M(0.04, 0.35, 0.16, 0, 0, 0.35)), colored(G.cyl(0.008, 0.008, 0.12, 4), 0x6a4a30, M(-0.04, 0.35, 0.16, 0, 0, -0.35)), colored(G.sphere(0.02, 6, 4), 0xffffff, M(0, 0.2, -0.17))]), vc, 300, true),
      goat: mk(animal(0xf2eee6, 0xe2dccf, [colored(G.cone(0.02, 0.09, 5), 0x8a8076, M(0.035, 0.33, 0.15, -0.6)), colored(G.cone(0.02, 0.09, 5), 0x8a8076, M(-0.035, 0.33, 0.15, -0.6)), colored(G.sphere(0.02, 6, 4), 0xd8d0c0, M(0, 0.17, 0.25, 0, 0, 0, 1, 1.6, 1))]), vc, 300, true),
    };

    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.29, 24), new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.9, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    this.group.add(this.ring);
    this.colorMode = 'role';
  }

  groundY(x, y) {
    const w = this.sim.world;
    const i = w.tileOf(x, y);
    return w.h[i] >= 3 ? topY(w.h[i]) : WATER_Y;
  }

  put(mesh, parent, local, color) {
    if (mesh._n >= mesh.instanceMatrix.count) return;
    _w.multiplyMatrices(parent, local);
    mesh.setMatrixAt(mesh._n, _w);
    if (color) mesh.setColorAt(mesh._n, color);
    mesh._n++;
  }

  update(dt, time, selectedId, alpha = 1, camera = null, detail = true) {
    const sim = this.sim, agents = sim.agents, S = this.S;
    for (const m of this.parts) m._n = 0;
    // a people's technology shapes its tools and fields
    const lvT = sim.lv('tools'), lvG = sim.lv('growing');
    const toolTier = lvT >= 5 ? 'p' : lvT >= 3 ? 'm' : 's';
    const mech = lvG >= 5 ? (lvT >= 6 ? 'drone' : 'ride') : null;
    const dnaCache = new Map();
    const dnaOf = (sid) => { let d = dnaCache.get(sid); if (!d) { d = archFor(sim, sim.settlementById.get(sid)); dnaCache.set(sid, d); } return d; };
    if (camera) { this.projM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.projM); }
    this.index.length = 0;
    let ringShown = false;
    for (const a of agents) {
      let ax = a._px === undefined ? a.x : a._px + (a.x - a._px) * alpha;
      let ay = a._py === undefined ? a.y : a._py + (a.y - a._py) * alpha;
      let heading = a.dir;
      // what job are they doing, with which tool, in their people's way?
      const act0 = a.action;
      const working0 = act0 && act0.phase === 'work' && act0.type !== 'sleep';
      let tool = null, anim = null, ride = null, rideCol = null, droneAt = null;
      if (working0 && !a.visitor && a.age >= ADULT_AGE) {
        const t0 = act0.type, tl = toolTier;
        if (t0 === 'gather') { tool = act0.kind === 'wood' ? 'axe_' + tl : act0.kind === 'stone' || act0.kind === 'ore' ? 'pick_' + tl : 'basket'; anim = tool === 'basket' ? 'pick' : 'chop'; }
        else if (t0 === 'build' || t0 === 'craft') { tool = 'hammer_' + tl; anim = 'chop'; }
        else if (t0 === 'fish') { tool = 'rod'; anim = 'hold'; }
        else if (t0 === 'hunt') tool = 'spear';
        else if (t0 === 'skirmish') { tool = 'spear_' + tl; anim = 'fight'; heading = Math.atan2((act0.foeX ?? a.x) - a.x, (act0.foeY ?? a.y) - a.y); }
        else if (t0 === 'drill') { tool = 'spear_' + tl; anim = 'drill'; }
        else if (t0 === 'guard') tool = 'spear_' + tl;
        else if (t0 === 'mine') { tool = 'pick_' + tl; anim = 'chop'; }
        else if (t0 === 'herd') { tool = 'cane'; anim = 'hold'; }
        else if (t0 === 'celebrate') anim = 'dance';
        else if (t0 === 'research') { tool = sim.era >= 9 ? 'slate' : 'book'; anim = 'hold'; }
        else if (t0 === 'farm') {
          const farm = sim.buildingById.get(act0.bid);
          const g = farm ? farm.growth || 0 : 0;
          if (farm && mech) {
            const dna = dnaOf(a.settlementId);
            const tt = time * 0.16 + a.id * 0.37, row = Math.floor(tt) % 4, fr = tt % 1, dx = row % 2 ? -1 : 1;
            const lx = (fr - 0.5) * 0.7 * dx, lz = -0.33 + row * 0.22;
            if (mech === 'ride') { ax = farm.x + 0.5 + lx; ay = farm.y + 0.5 + lz; heading = dx > 0 ? Math.PI / 2 : -Math.PI / 2; ride = dna.machine; rideCol = dna.colors.red; }
            else { droneAt = [farm.x + 0.5 + lx, farm.y + 0.5 + lz, dx]; rideCol = dna.colors.red; tool = 'slate'; anim = 'hold'; }
          } else if (g < 0.22) { tool = 'hoe'; anim = 'chop'; }
          else if (g < 0.42) { tool = 'seeds'; anim = 'sweep'; }
          else if (g < 0.97) { tool = 'can'; anim = 'water'; }
          else { tool = 'sickle'; anim = 'swing'; }
        }
      }
      a._rx = ax; a._ry = ay;
      const onWater = sim.world.h[sim.world.tileOf(ax, ay)] < 3;
      const gy = this.groundY(ax, ay);
      let sy = this.smoothY.get(a.id);
      sy = sy === undefined ? gy : sy + (gy - sy) * Math.min(1, dt * 10);
      this.smoothY.set(a.id, sy);
      if (camera) { _sph.center.set(ax - S / 2, sy + 0.3, ay - S / 2); _sph.radius = 0.8; if (!this.frustum.intersectsSphere(_sph)) { a._screenY = sy + 0.8; continue; } }

      // lookAs: an optional id → species map for previewing bodies side by side (drawing only)
      const sid = this.lookAs?.get(a.id) || (a.visitor ? (a.visitor.species || 'sprout') : (sim.species ? sim.species.id : 'sprout'));
      let p = this.pheno.get(a.id);
      if (!p || p.sid !== sid) { p = phenotype(a, sid); this.pheno.set(a.id, p); }
      const P = p.P;
      const spSize = SPECIES[sid]?.size || 1;
      const child = a.age < ADULT_AGE;
      const kidF = child ? 0.5 + 0.5 * Math.min(1, a.age / ADULT_AGE) : 1;
      const scale = kidF * (0.95 + a.genes.stature * 0.2) * 0.8 * spSize;
      const old = a.age > a.lifespan * 0.72 ? Math.min(1, (a.age - a.lifespan * 0.72) / (a.lifespan * 0.25)) : 0;
      const act = a.action;
      const asleep = act && act.type === 'sleep' && act.phase === 'work';
      const working = act && act.phase === 'work' && !asleep;
      const at = act ? act.type : '';
      const moving = a.moving && !onWater && !ride;
      const idle = !moving && !working && !asleep;
      const chatting = working && at === 'chat';
      const ph = time * 9 * P.pace + a.id * 1.37;
      const gait = P.gait;
      const legs = p.legs, legH = p.legH;
      const hr = p.hr * (child ? 1.18 : 1);
      const bw = p.bw, bh = p.bh;
      const zs = P.zs || (legs === 4 ? 1.35 : 1);
      const season = sim.season;

      // how this kind of being moves
      let bob = 0, squash = 1, roll = 0, pitch = 0, lift = P.lift || 0;
      if (moving) {
        switch (gait) {
          case 'walk': if (legs !== 0) { bob = Math.abs(Math.sin(ph)) * 0.025; break; }
          // falls through: legless sproutlings bounce like jelly
          case 'wobble': { const h = Math.abs(Math.sin(ph * (gait === 'walk' ? 0.55 : 1))); bob = h * 0.09; squash = 0.85 + h * 0.25; break; }
          case 'hop': { const h = Math.max(0, Math.sin(ph)); bob = h * 0.09; pitch = 0.12; squash = h > 0.05 ? 1.04 : 0.9; break; }
          case 'waddle': bob = Math.abs(Math.sin(ph)) * 0.02; roll = Math.sin(ph) * 0.2; break;
          case 'stride': bob = Math.abs(Math.sin(ph)) * 0.03; break;
          case 'scuttle': bob = Math.abs(Math.sin(ph * 2)) * 0.01; break;
          case 'stomp': bob = Math.abs(Math.sin(ph)) * 0.04; roll = Math.sin(ph) * 0.1; break;
          case 'sway': roll = Math.sin(ph) * 0.12; bob = Math.abs(Math.sin(ph)) * 0.02; break;
          case 'float': pitch = 0.3; roll = Math.sin(ph) * 0.06; break;
          case 'trot': bob = Math.abs(Math.sin(ph)) * 0.025; break;
          case 'undulate': { const h = Math.abs(Math.sin(ph)); bob = h * 0.035; squash = 0.9 + h * 0.15; break; }
        }
      } else if (at === 'play' || (anim === 'dance' && working)) bob = Math.abs(Math.sin(time * (anim === 'dance' ? 6 : 8) + a.id)) * (gait === 'stomp' ? 0.04 : 0.1);
      else if (anim === 'fight' && working) bob = Math.abs(Math.sin(time * 10 + a.id)) * 0.04;
      else if (chatting) bob = Math.max(0, Math.sin(time * 5 + a.id)) * 0.02;
      // habits at rest
      if (!moving && !asleep) {
        if (gait === 'sway') roll = Math.sin(time * 0.9 + a.id) * 0.05;          // trees rock in the breeze
        if (gait === 'stomp' && chatting) pitch = Math.sin(time * 1.5 + a.id) * 0.06;
        if (P.jelly) squash = 1 + Math.sin(time * 3.2 + a.id) * 0.05;            // jelly never quite stops wobbling
      }
      if (gait === 'float') lift = asleep ? 0.02 : lift + Math.sin(time * 1.6 + a.id) * 0.04;
      if (asleep && P.sleep === 'flat') squash = 0.62;
      const boatLift = onWater ? 0.1 + Math.sin(time * 2 + a.id) * 0.02 : 0;
      _v.set(ax - S / 2, sy + bob + boatLift, ay - S / 2);
      if (ride) {
        // the machine first, then the farmer sitting on it
        const hov = ride === 'hover' ? 0.06 + Math.sin(time * 3 + a.id) * 0.02 : 0;
        const wob = ride === 'walker' ? Math.abs(Math.sin(time * 8 + a.id)) * 0.03 : 0;
        const ms = Math.max(1, spSize);
        L(_l, ax - S / 2, gy + hov + wob, ay - S / 2, 0, heading, 0, 1.7 * ms, 1.25 * ms, 1.7 * ms);
        this.put(this.machines[ride], _l, _c1.identity(), _c.copy(new THREE.Color(rideCol)).multiplyScalar(0.85));
        _v.set(ax - S / 2, gy + hov + wob + (ride === 'wheels' ? 0.12 : ride === 'walker' ? 0.2 : 0.15) * ms, ay - S / 2);
        lift = 0;
      }
      if (droneAt) {
        L(_l, droneAt[0] - S / 2, gy + 0.45 + Math.sin(time * 4 + a.id) * 0.04, droneAt[1] - S / 2, 0, droneAt[2] > 0 ? Math.PI / 2 : -Math.PI / 2, Math.sin(time * 2) * 0.1, 1.2, 1.2, 1.2);
        this.put(this.machines.drone, _l, _c1.identity(), _c.setHex(rideCol));
      }
      _q.setFromAxisAngle(UP, heading);
      _s.set(scale, scale, scale);
      _b.compose(_v, _q, _s);
      if (lift) { _l.makeTranslation(0, lift, 0); _b.multiply(_l); }
      if (roll || pitch) { L(_l, 0, 0, 0, pitch, 0, roll); _b.multiply(_l); }
      if (asleep) {
        if (P.sleep === 'crouch') { _l.makeTranslation(0, -legH * 0.9, 0); _b.multiply(_l); }   // stone settles where it stands
        else if (!P.sleep) { _l.makeRotationAxis(ZAX, Math.PI / 2); _l.setPosition(0.2, 0.12, 0); _b.multiply(_l); }
      } else if (old > 0.3) { _l.makeRotationX(old * 0.18); _b.multiply(_l); }
      if (working && (at === 'gather' || at === 'farm' || at === 'fish') && !P.rears) { _l.makeRotationX(Math.max(0, Math.sin(time * 5 + a.id)) * 0.3); _b.multiply(_l); }
      // beastfolk rear up on their hind legs to use their forepaws
      const rearing = P.rears && working && ((anim && anim !== 'dance') || at === 'preach' || at === 'research' || at === 'build');
      if (rearing) {
        const hz = -bw * 0.6 * zs;
        L(_t, 0, legH, hz); _b.multiply(_t);
        _l.makeRotationX(-0.95); _b.multiply(_l);
        L(_t, 0, -legH, -hz); _b.multiply(_t);
      }

      // colours
      const f = a.factionId ? sim.factions.get(a.factionId) : null;
      const bodyCol = _c3.copy(p.body);
      if (P.mantle) bodyCol.offsetHSL(Math.sin(time * 0.8 + a.id) * 0.03, 0, chatting ? Math.sin(time * 9 + a.id) * 0.12 : 0); // colour-shifting skin
      if (a.visitor) bodyCol.lerp(new THREE.Color(a.visitor.color || '#cfd8ff'), 0.25);
      if (old) bodyCol.lerp(GREY, old * 0.45);
      if (a.sick > 0) bodyCol.lerp(SICK, 0.35);
      const body = bodyCol.clone();
      const tunicCol = new THREE.Color(child ? 0xf7d65c : this.colorMode === 'faction' ? (f ? f.color : '#b9b4a8') : (ROLE_COLORS[a.role] || 0xaaaaaa));
      const leafCols = LEAVES[season] || LEAVES[1];

      // ---- torso
      const cy = legH + bh / 2;
      const top = legH + bh * squash;
      const breathe = 1 + Math.sin(time * 2 + a.id) * 0.012;
      if (P.box) {
        this.put(this.boxBody, _b, L(_l, 0, cy * squash, 0, 0, 0, 0, bw * 1.75, bh * squash * breathe, bw * 1.5 * zs), body);
        this.put(this.boxOut, _b, L(_l, 0, cy * squash, 0, 0, 0, 0, bw * 1.75 + 0.02, bh * squash * breathe + 0.02, bw * 1.5 * zs + 0.02));
      } else if (P.trunk) {
        this.put(this.trunk, _b, L(_l, 0, cy * squash, 0, 0, 0, 0, bw, bh * squash, bw * zs), body);
        this.put(this.trunkOut, _b, _l);
      } else if (P.jelly) {
        this.put(this.jelly, _b, L(_l, 0, cy * squash, 0, 0, 0, 0, bw, bh / 2 * squash * breathe, bw * 0.95 * zs), body);
        // a little heart of denser stuff drifts about inside
        this.put(this.nucleus, _b, L(_l, Math.sin(time * 0.7 + a.id) * bw * 0.25, cy * squash + Math.sin(time * 0.9 + a.id) * bh * 0.1, -bw * 0.15, 0, 0, 0, bw * 0.3), p.accent);
      } else {
        this.put(this.body, _b, L(_l, 0, cy * squash, 0, 0, 0, 0, bw, bh / 2 * squash * breathe, bw * 0.92 * zs), body);
        this.put(this.bodyOut, _b, _l);
        if (detail && !P.mantle) this.put(this.belly, _b, L(_l, 0, cy * squash - bh * 0.05, bw * 0.55 * zs, 0, 0, 0, bw * 0.66, bh * 0.36 * squash, bw * 0.42), p.belly);
      }
      // clothing in their role's colour: a tunic, a belt or a woven band, whatever fits the body
      if (!child) {
        if (P.box) this.put(this.boxBody, _b, L(_l, 0, legH + bh * 0.3 * squash, 0, 0, 0, 0, bw * 1.81, bh * 0.22 * squash, bw * 1.56 * zs), tunicCol);
        else if (P.jelly || P.mantle) { const br = bw * (P.mantle ? 1.0 : 0.98); this.put(this.band, _b, L(_l, 0, P.mantle ? cy * squash : cy * squash - bh * 0.12, 0, Math.PI / 2, 0, 0, br, br * zs, br), tunicCol); }
        else this.put(this.tunic, _b, L(_l, 0, legH + bh * 0.32 * squash, 0, 0, 0, 0, bw * 1.04, bh * 0.28 * squash, bw * 0.96 * zs), tunicCol);
      }

      // ---- legs, roots and other ways of standing
      if (legs === 'roots') {
        for (let k = 0; k < 4; k++) {
          const an = k * Math.PI / 2 + Math.PI / 4, sh = moving ? Math.sin(ph + k * 1.6) * 0.3 : 0;
          this.put(this.cone, _b, LY(_l, Math.sin(an) * bw * 0.7, 0.05, Math.cos(an) * bw * 0.7 * zs, an, 1.85 + sh, bw * 0.28, bw * 0.85, bw * 0.28), p.dark);
        }
      } else if (P.legStyle === 'insect') {
        const hipY = legH + bh * 0.35 * squash, len = hipY / 0.7;
        for (let k = 0; k < 3; k++) for (const side of [1, -1]) {
          const grp = (k + (side > 0 ? 0 : 1)) % 2;
          const sw = moving ? Math.sin(ph + grp * Math.PI) * 0.35 : 0;
          const up = moving ? Math.max(0, Math.sin(ph + grp * Math.PI)) * 0.3 : 0;
          this.put(this.leg, _b, LY(_l, side * bw * 0.55, hipY, (1 - k) * bw * 0.55, side * (Math.PI / 2 - (1 - k) * 0.5) + sw, -0.8 + up, 0.011, len, 0.011), p.dark);
        }
      } else if (legs === 0) {
        if (gait === 'walk' || P.cap) this.put(this.skirt, _b, L(_l, 0, 0.03, 0, 0, 0, 0, bw * 1.12 * (2 - squash) * 0.9, 0.04, bw * 1.12 * (2 - squash) * 0.9), p.dark);
      } else {
        const hips = legs === 4 ? [[bw * 0.5, bw * 0.75, 0], [-bw * 0.5, bw * 0.75, Math.PI], [bw * 0.5, -bw * 0.75, Math.PI], [-bw * 0.5, -bw * 0.75, 0]]
          : P.frontLegs ? [[bw * 0.5, -bw * 0.6 * zs, 0], [-bw * 0.5, -bw * 0.6 * zs, Math.PI]] : [[bw * 0.45, 0, 0], [-bw * 0.45, 0, Math.PI]];
        const lw = P.legStyle === 'thick' ? 0.055 : P.legStyle === 'thin' || P.legStyle === 'bird' ? 0.012 : 0.03;
        for (const [hx, hz, off] of hips) {
          let swing = moving ? Math.sin(ph + off) * (gait === 'stride' ? 0.55 : 0.7) : at === 'play' ? Math.sin(time * 8 + off) * 0.4 : 0;
          if (gait === 'hop' && moving) swing = Math.sin(ph) * 0.4;                 // both feet together
          // a wader at rest tucks one leg up
          const fold = P.legStyle === 'thin' && idle && hx < 0 && Math.sin(time * 0.13 + a.id) > -0.2 ? 1 : 0;
          const lh = legH * (1 - fold * 0.5);
          L(_c1, hx, legH, hz, swing - fold * 1.3, 0, 0);
          _c2.multiplyMatrices(_b, _c1);
          this.put(this.leg, _c2, L(_l, 0, 0, 0, 0, 0, 0, lw, lh, lw), p.dark);
          if (P.legStyle === 'thin' || P.legStyle === 'bird') {
            if (!fold) for (const t of [-0.55, 0, 0.55]) this.put(this.foot, _c2, L(_l, Math.sin(t) * 0.022, -lh, Math.cos(t) * 0.022, 0, t, 0, 0.008, 0.007, 0.03), p.dark);
          } else if (P.legStyle === 'thick') this.put(this.foot, _c2, L(_l, 0, -lh, 0.01, 0, 0, 0, 0.07, 0.035, 0.08), p.dark);
          else this.put(this.foot, _c2, L(_l, 0, -lh, 0.015, 0, 0, 0, 0.038, 0.024, 0.05), p.dark);
        }
      }

      // ---- arms (or wings, tentacles, branches, forepaws...)
      const armStyle = P.arm || 'stub';
      const AS = ARM_SIZE[armStyle];
      let shX = bw * 0.98, shY = legH + bh * 0.72 * squash, shZ = legs === 4 ? bw * 0.4 : 0;
      if (P.box) { shX = bw * 1.02; shY = legH + bh * 0.85 * squash; }
      else if (P.jelly) { shX = bw * 0.9; shY = cy * squash; }
      else if (P.mantle) { shX = bw * 0.7; shY = legH + bh * 0.4; shZ = bw * 0.55; }
      else if (P.trunk) { shX = bw * 0.82; shY = legH + bh * 0.7 * squash; }
      else if (P.frontLegs) { shX = bw * 0.5; shY = legH + bh * 0.45 * squash; shZ = bw * 0.6 * zs; }
      const asy = P.frontLegs ? (rearing ? 0.07 : shY / 2) : AS[1] * (armStyle === 'stub' ? p.arm : 1);
      const asx = AS[0] * (armStyle === 'stub' || armStyle === 'fist' ? p.arm : 1);
      const wingCol = armStyle === 'wing' ? body.clone().multiplyScalar(0.86) : null;
      for (const side of [1, -1]) {
        let rx = moving ? Math.sin(ph + (side > 0 ? Math.PI : 0)) * 0.6 : Math.sin(time * 1.5 + a.id + side) * 0.05;
        let rz = side * 0.35;
        if (armStyle === 'wing') { rz = side * (moving && gait === 'hop' ? 0.3 + Math.abs(Math.sin(ph)) * 0.7 : 0.12); rx = moving ? 0.2 : 0.1; }
        else if (armStyle === 'tentacle') { rx = Math.sin(time * 1.3 + side + a.id) * 0.35 - 0.2; rz = side * (0.7 + Math.sin(time * 1.1 + a.id + side * 2) * 0.25); }
        else if (armStyle === 'branch') rz = side * (0.95 + Math.sin(time * 1.2 + a.id + side) * 0.08);
        else if (armStyle === 'tendril') { rz = side * (0.18 + Math.sin(time * 1.2 + side + a.id) * 0.1); rx = Math.sin(time * 0.9 + side) * 0.15; }
        else if (armStyle === 'thin' && idle && Math.sin(time * 0.4 + a.id) > 0.75) { rx = -1.3 + Math.sin(time * 12 + side) * 0.3; rz = side * 0.1; } // grooming
        else if (P.frontLegs && !rearing) { rx = moving ? Math.sin(ph + (side > 0 ? Math.PI : 0) + Math.PI / 2) * 0.7 : 0; rz = 0; }
        if (working && side > 0) {
          if (anim === 'chop') rx = -1.6 + Math.sin(time * 9 * (gait === 'stomp' ? 0.6 : 1) + a.id) * 0.7;
          else if (anim === 'sweep') { rx = -0.9; rz = 0.35 + Math.sin(time * 5 + a.id) * 0.6; }
          else if (anim === 'water') { rx = -1.05; rz = 0.25 + Math.sin(time * 1.5 + a.id) * 0.08; }
          else if (anim === 'swing') { rx = -0.8 + Math.sin(time * 7 + a.id) * 0.5; rz = 0.35 + Math.sin(time * 7 + a.id) * 0.6; }
          else if (anim === 'hold') rx = -0.9;
        }
        if (working && side < 0 && anim === 'pick') rx = -0.6 + Math.sin(time * 4 + a.id) * 0.3;
        if (ride) { rx = -0.7; rz = side * 0.25; }
        if (working && at === 'preach' && side > 0) { rx = -2.6; rz = 0.2; }
        if (chatting) rx = -0.5 + Math.sin(time * 6 + a.id + side) * 0.35;
        if (at === 'play') rz = side * (1.2 + Math.sin(time * 8 + a.id) * 0.4);
        if (working && anim === 'dance') { rx = -2.4 + Math.sin(time * 6 + a.id + side) * 0.5; rz = side * (0.5 + Math.sin(time * 6 + a.id) * 0.3); }
        if (working && anim === 'fight' && side > 0) rx = -1.4 + Math.sin(time * 11 + a.id) * 0.9;
        if (working && anim === 'drill' && side > 0) rx = -1.2 + Math.sin(time * 4 + a.id) * 0.6;
        if (asleep) { rx = 0; rz = side * (armStyle === 'branch' ? 0.7 : 0.2); }
        L(_c1, side * shX, shY, shZ, rx, 0, rz);
        _c2.multiplyMatrices(_b, _c1);
        const armCol = armStyle === 'wing' ? wingCol : armStyle === 'branch' ? p.dark : armStyle === 'tendril' ? p.accent : body;
        this.put(this.arm, _c2, L(_l, 0, 0, 0, 0, 0, 0, asx, asy, armStyle === 'wing' ? AS[2] : asx), armCol);
        const hand = -2 * asy;
        if (armStyle === 'fist') this.put(this.rock, _c2, L(_l, 0, hand, 0, 0.4, side, 0, 0.055), p.dark);
        else if (armStyle === 'branch' && detail) this.put(this.leaf, _c2, L(_l, 0, hand, 0, 0, side, 0, 0.035), _c.setHex(leafCols[0]));
        else if (armStyle === 'tentacle' && detail) this.put(this.seg, _c2, L(_l, 0, hand + 0.01, 0.012, 0, 0, 0, 0.016), p.accent);
        if (side > 0 && detail && (!P.frontLegs || rearing)) {
          // tool in the right hand
          let item = tool || (a.visitor ? null : child ? null : a.maverick ? 'wrench' : a.leads ? 'staff' : (ROLE_GEAR[a.role] || [])[1] || (old > 0.5 ? 'cane' : null));
          if (item === 'hammer') item = 'hammer_' + toolTier;
          if (ride) item = null;
          if (item && !asleep && this.items[item]) this.put(this.items[item], _c2, L(_l, 0, hand * 0.95, 0, 0, 0, 0, 1, 1, 1));
          if (anim === 'water') for (let k = 0; k < 3; k++) {
            const ph2 = (time * 1.8 + k / 3 + a.id * 0.1) % 1;
            this.put(this.drop, _c2, L(_l, 0, hand - 0.035 - ph2 * 0.12, 0.17 + ph2 * 0.02, 0, 0, 0, 0.012 * (1 - ph2 * 0.5)));
          }
        }
      }

      // ---- head (or face, for those whose face is on their body)
      let headX = 0, headY, headZ;
      if (P.fused) { headY = P.trunk ? legH + bh * 0.72 * squash : cy * squash + bh * 0.12 * squash; headZ = bw * (P.trunk ? 0.86 : 0.95) * zs - hr * 0.84; }
      else if (P.neck) { headY = top + P.neck * (child ? 0.7 : 1); headZ = bw * zs * 0.8; }
      else if (P.mantle) { headY = top + hr * 0.9; headZ = 0; }
      else if (P.box) { headY = top + hr * 0.45; headZ = bw * 0.35; }
      else if (P.frontLegs) { headY = legH + bh * 0.9 * squash + hr * 0.35; headZ = bw * zs * 0.95; }
      else { headY = top + hr * (P.cap ? 0.62 : 0.78); headZ = legs === 4 ? bw * 0.95 : 0; }
      let nod = chatting ? Math.sin(time * 6 + a.id) * 0.12 : working && at === 'research' ? 0.25 : asleep ? 0 : Math.sin(time * 0.7 + a.id) * 0.05;
      let yaw = Math.sin(time * 0.5 + a.id * 2) * 0.15, tilt = 0;
      const peck = (time * 0.45 + p.phase) % 1;
      if (gait === 'hop') { if (moving) nod = Math.sin(ph) * 0.15; else if (idle && peck < 0.12) { nod = 0.9; headZ += 0.03; } }   // birds peck about
      if (P.neck) {
        if (moving) headZ += Math.sin(ph * 2) * 0.03;                                          // neck pumps with each stride
        else if (idle && peck < 0.18) { headY -= P.neck * 0.75; headZ += 0.09; nod = 1.1; }    // dips to feed
      }
      if (gait === 'slither' && !asleep) { yaw = Math.sin(time * 1.1 + a.id) * 0.35; headX = Math.sin(time * 1.1 + a.id) * 0.03; } // a slow, watchful sway
      if (P.antenna && idle && Math.sin(time * 0.7 + a.id * 3) > 0.8) tilt = 0.35;            // the sharp sideways tilt of an insect
      if (gait === 'stomp') { nod *= 0.4; yaw *= 0.4; }
      L(_c1, headX, headY, headZ, nod, yaw, tilt);
      const H = _c2.multiplyMatrices(_b, _c1).clone();
      if (P.neck) {
        // a long neck from the shoulders up to the head
        const x0 = 0, y0 = legH + bh * 0.7 * squash, z0 = bw * zs * 0.55, x1 = headX, y1 = headY - hr * 0.55, z1 = headZ - hr * 0.15;
        for (let k = 0; k <= 4; k++) {
          const t = k / 4, bend = Math.sin(t * Math.PI) * 0.025;
          this.put(this.seg, _b, L(_l, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t - bend, 0, 0, 0, hr * (0.42 - t * 0.12)), body);
        }
      }
      let hatY = hr * 0.82, hatS = hr / 0.135, hatOn = H, headTop = headY + hr;
      if (P.fused) {
        // no head: hats sit on top of the body
        const tY = P.trunk ? top + bw * 0.95 : top;
        hatOn = _w.copy(_b).multiply(L(_l, 0, tY, 0)).clone();
        hatY = 0; hatS = bw * 0.62 / 0.135; headTop = tY;
      } else if (P.box) {
        this.put(this.boxHead, H, L(_l, 0, 0, 0, 0, 0, 0, hr * 1.6, hr * 1.25, hr * 1.5), body);
        this.put(this.boxOut, H, L(_l, 0, 0, 0, 0, 0, 0, hr * 1.6 + 0.02, hr * 1.25 + 0.02, hr * 1.5 + 0.02));
        hatY = hr * 0.62; hatS = hr * 1.25 / 0.135; headTop = headY + hr * 0.62;
      } else if (P.mantle) {
        this.put(this.head, H, L(_l, 0, hr * 0.15, -hr * 0.25, -0.35, 0, 0, hr, hr * 1.3, hr * 1.1), body);
        this.put(this.headOut, H, _l);
        hatY = hr * 1.3; headTop = headY + hr * 1.45;
      } else {
        this.put(this.head, H, L(_l, 0, 0, 0, 0, 0, 0, hr, hr * 0.95, hr), body);
        this.put(this.headOut, H, _l);
      }

      // ---- eyes
      const blink = asleep || ((time * 0.37 + a.id * 0.173) % 1) < 0.035;
      const ey = blink ? 0.12 : 1;
      const es = P.eyes || 'cute';
      const ez = P.box ? hr * 0.76 : hr * 0.86;
      const ey0 = P.mantle ? -hr * 0.12 : 0;
      if (es === 'compound') {
        for (const s of [1, -1]) {
          const e = p.eye * 2.1;
          this.put(this.pupil, H, L(_l, s * hr * 0.55, hr * 0.12, hr * 0.62, 0, s * 0.6, 0, e, e * 1.2, e * 0.9));
          if (detail) this.put(this.glint, H, L(_l, s * hr * 0.55 + e * 0.2, hr * 0.12 + e * 0.5, hr * 0.62 + e * 0.75, 0, 0, 0, e * 0.22));
        }
      } else if (es === 'glow') {
        if (!asleep) for (const s of [1, -1]) this.put(this.glow, H, L(_l, s * hr * 0.38, hr * 0.12, ez + 0.002, 0, 0, 0, p.eye * 1.3, p.eye * 0.55 * ey, p.eye * 0.4), _c.copy(p.accent).lerp(WHITE, 0.25 + Math.sin(time * 2 + a.id) * 0.15));
      } else {
        const eyes = p.three ? [[-0.42, 0.05], [0.42, 0.05], [0, 0.42]] : [[-0.4, 0.05], [0.4, 0.05]];
        const small = es === 'knot' ? 0.75 : 1;
        for (const [ex, eyy] of eyes) {
          const e = p.eye * (eyy > 0.3 ? 0.8 : 1) * small;
          const x = ex * hr, y = eyy * hr + ey0, z = ez;
          if (es !== 'bead') this.put(this.eyeW, H, L(_l, x, y, z, 0, 0, 0, e * 1.1, e * 1.2 * ey, e * 0.6));
          if (es === 'slit') this.put(this.pupil, H, L(_l, x, y, z + e * 0.35, 0, 0, 0, P.mantle ? e * 0.85 : e * 0.22, (P.mantle ? e * 0.38 : e * 0.85) * ey, e * 0.4));
          else if (es === 'bead') this.put(this.pupil, H, L(_l, x * 1.15, y, z - e * 0.1, 0, 0, 0, e * 0.6, e * 0.7 * ey, e * 0.5));
          else this.put(this.pupil, H, L(_l, x, y - e * 0.1, z + e * 0.35, 0, 0, 0, e * 0.7, e * 0.85 * ey, e * 0.4));
          if (detail && !blink) this.put(this.glint, H, L(_l, x + e * 0.25, y + e * 0.3, z + e * 0.6, 0, 0, 0, e * 0.25));
        }
      }
      if (p.blush && detail) for (const s of [1, -1]) this.put(this.blush, H, L(_l, s * hr * 0.62, -hr * 0.28, hr * 0.72, 0, s * 0.7, 0, hr * 0.2, hr * 0.12, hr * 0.04));

      // ---- ears, antennae, horns, crests
      const wig = Math.sin(time * 2.3 + a.id) * 0.1;
      if (p.ears === 'round') for (const s of [1, -1]) this.put(this.earRound, H, L(_l, s * hr * 0.72, hr * 0.7, -hr * 0.05, 0, 0, 0, hr * 0.32, hr * 0.32, hr * 0.14), p.dark);
      else if (p.ears === 'long') for (const s of [1, -1]) this.put(this.earLong, H, L(_l, s * hr * 0.42, hr * 0.78, -hr * 0.05, -0.1, 0, s * (-0.32 - wig), hr * 0.25, p.earLen * (child ? 0.8 : 1), hr * 0.12), body);
      else if (p.ears === 'antenna' || P.antenna) for (const s of [1, -1]) {
        const lean = P.antenna ? (chatting ? 0.9 : 0.4) + Math.sin(time * 7 + s + a.id) * 0.12 : 0.1 + wig * 0.5;
        L(_c1, s * hr * 0.35, hr * 0.85, P.antenna ? hr * 0.25 : 0, lean, 0, s * -0.3);
        const A = _t.multiplyMatrices(H, _c1);
        this.put(this.stalk, A, L(_l, 0, 0, 0, 0, 0, 0, 0.006, P.antenna ? 0.16 : 0.11, 0.006), p.dark);
        this.put(this.bobble, A, L(_l, 0, P.antenna ? 0.165 : 0.115, 0, 0, 0, 0, P.antenna ? 0.016 : 0.026), p.accent);
      }
      if (p.horns && !child) {
        if (P.box) for (const s of [1, -1]) this.put(this.crystal, H, L(_l, s * hr * 0.5, hr * 0.55, 0, 0, 0, s * -0.4, hr * 0.18, p.horns * 1.4, hr * 0.18), p.accent);
        else for (const s of [1, -1]) this.put(this.horn, H, L(_l, s * hr * 0.5, hr * 0.72, hr * 0.25, 0.4, 0, s * -0.45, hr * 0.15, p.horns, hr * 0.15));
      }
      if (p.crest && detail) p.feathers.forEach((fc, i) => this.put(this.feather, H, L(_l, 0, hr * 0.9, -hr * 0.15, -0.3, 0, (i - 1) * 0.45 + wig * 0.5, 0.022, 0.06, 0.01), fc));

      // ---- the features that make each kind itself
      if (P.sprig && detail) for (const s of [1, -1]) this.put(this.leaf, H, L(_l, s * hr * 0.12, hr * 1.02, 0, 0, 0, s * -0.7 + wig, hr * 0.2, hr * 0.07, hr * 0.12), _c.setHex(0x6fcf5a));
      if (P.beak) this.put(this.cone, H, L(_l, 0, -hr * 0.08, hr * 0.78, Math.PI / 2 + (P.neck ? 0.25 : 0), 0, 0, hr * (P.neck ? 0.16 : 0.3), P.beak * (child ? 0.7 : 1), hr * (P.neck ? 0.14 : 0.22)), BEAK);
      if (P.cap) {
        const capY = hr * 0.42;
        this.put(this.cap, H, L(_l, 0, capY, -hr * 0.05, 0, 0, 0, hr * 1.9, hr * 1.25, hr * 1.9), p.cap);
        this.put(this.capOut, H, _l);
        if (detail) for (let i = 0; i < 6; i++) {
          const an = i * 1.9 + p.phase * 6, el = i === 5 ? 1.45 : 0.55 + (i % 2) * 0.35;
          this.put(this.seg, H, L(_l, Math.cos(el) * Math.sin(an) * hr * 1.88, capY + Math.sin(el) * hr * 1.24, Math.cos(el) * Math.cos(an) * hr * 1.88 - hr * 0.05, el - Math.PI / 2, an, 0, hr * 0.24, hr * 0.06, hr * 0.24), p.spot);
        }
        hatY = capY + hr * 1.2; hatS = hr * 1.2 / 0.135; headTop = headY + capY + hr * 1.25;
        if (P.spores && detail && !moving) for (let k = 0; k < 3; k++) {     // drifting spores
          const t = (time * 0.22 + p.phase + k / 3) % 1;
          L(_l, Math.sin(k * 2.1 + a.id) * hr * (0.8 + t * 1.5), headTop + t * 0.3, Math.cos(k * 2.1 + a.id) * hr * (0.8 + t * 1.5), 0, 0, 0, 0.014 * (1 - t));
          this.put(this.spore, _b, _l, _c.copy(p.cap).lerp(WHITE, 0.6));
        }
      }
      if (P.mandibles) {
        const pinch = chatting || (working && anim) ? Math.sin(time * 10 + a.id) * 0.25 : 0;
        for (const s of [1, -1]) this.put(this.cone, H, L(_l, s * hr * 0.25, -hr * 0.5, hr * 0.65, 2.4, 0, s * (-0.35 - pinch), hr * 0.1, hr * 0.38, hr * 0.1), p.dark);
      }
      if (P.abdomen) {
        const segs = [[1.1, 0.85, 0.75, p.body], [1.85, 0.72, 0.62, p.accent], [2.45, 0.48, 0.42, p.body]];
        for (const [d, r, rv, col] of segs) this.put(this.seg, _b, L(_l, 0, legH + bh * (0.45 - d * 0.06) * squash, -bw * d, 0, 0, 0, bw * r, bw * rv * breathe, bw * r * 1.1), col);
        if (detail) for (const s of [1, -1]) {
          const buzz = moving ? Math.sin(time * 60 + s) * 0.25 : 0;
          this.put(this.wingT, _b, L(_l, s * bw * 0.35, top - bh * 0.02, -bw * 1.0, 0.12, s * (0.28 + buzz), 0, bw * 0.38, bw * 0.05, bw * 1.25));
        }
      }
      if (P.tentacles) for (let i = 0; i < P.tentacles; i++) {
        const an = (i + 0.5) / P.tentacles * Math.PI * 2 + Math.PI / P.tentacles;
        for (let k = 0; k < 4; k++) {
          const wave = Math.sin(time * (moving ? 6 : 1.6) + i * 1.1 + k * 0.9 + a.id) * 0.3;
          const r = bw * (0.7 + k * 0.42), aa = an + wave * 0.25;
          this.put(this.seg, _b, L(_l, Math.sin(aa) * r, 0.025 + Math.max(0, wave) * 0.025 * k, Math.cos(aa) * r, 0, 0, 0, bw * (0.34 - k * 0.065)), k === 3 ? p.accent : body);
        }
      }
      if (P.tendrils) {
        const base = cy * squash - bh * 0.42;
        for (let i = 0; i < P.tendrils; i++) {
          const an = i / P.tendrils * Math.PI * 2;
          for (let k = 0; k < 5; k++) {
            const sw = Math.sin(time * 1.3 + i * 0.9 + k * 0.6 + a.id) * 0.012 * k;
            this.put(this.seg, _b, L(_l, Math.sin(an) * bw * 0.45 + sw, base - k * 0.045, Math.cos(an) * bw * 0.45 - (moving ? k * 0.015 : 0) + sw * 0.5, 0, 0, 0, 0.019 * (1 - k * 0.12)), k % 2 ? p.accent : body);
          }
        }
      }
      if (P.coils) {
        const amp = moving ? 0.05 : 0.018, wph = moving ? ph : time * 0.6 + a.id;
        for (let k = 0; k < P.coils; k++) {
          const r = bw * (0.78 - k * 0.065);
          let x, z;
          if (asleep) { x = Math.cos(k * 0.75) * 0.11; z = Math.sin(k * 0.75) * 0.11 - 0.05; }   // curled up to sleep
          else { x = Math.sin(wph - k * 0.9) * amp * (k / P.coils + 0.3); z = -bw * 0.45 - k * 0.055 - 0.02; }
          this.put(this.seg, _b, L(_l, x, r * 0.9, z, 0, 0, 0, r, r * 0.85, r * 1.15), k % 3 === 1 ? p.dark : body);
        }
      }
      if (P.hood) this.put(this.seg, H, L(_l, 0, hr * 0.05, -hr * 0.35, -0.2, 0, 0, hr * 1.75, hr * 1.45, hr * 0.32), p.accent);
      if (P.tongue && !asleep && (time * 0.7 + p.phase) % 1 < 0.08) this.put(this.stalk, H, L(_l, 0, -hr * 0.35, hr * 0.8, Math.PI / 2, 0, 0, 0.005, hr * 0.65, 0.005), TONGUE);
      if (P.crystals) {
        const glowC = _c.copy(p.accent).lerp(WHITE, 0.2 + Math.sin(time * 1.5 + a.id) * 0.15);
        for (const [x, z, rz, rx, s] of [[0.55, -0.2, -0.5, -0.3, 1], [-0.45, -0.45, 0.45, -0.5, 0.8], [0.05, -0.75, 0.1, -0.9, 1.2]]) this.put(this.crystal, _b, L(_l, bw * x, top - 0.01, bw * z * zs, rx, 0, rz, 0.032 * s, 0.13 * s, 0.032 * s), glowC);
        for (const s of [1, -1]) this.put(this.rock, _b, L(_l, s * bw * 1.0, top - bh * 0.06, 0, s * 0.3, 0.5, 0, bw * 0.42), p.dark);
      }
      if (P.crown) {
        const winter = season === 3;
        const n = winter ? 4 : 7, cyc = top + bw * 0.55;
        for (let i = 0; i < n; i++) {
          const an = i * 2.4 + p.phase * 3, rr = i === 0 ? 0 : bw * 0.75;
          const rust = Math.sin(time * 2.2 + i + a.id) * (moving ? 0.03 : 0.012);
          this.put(this.leaf, _b, L(_l, Math.sin(an) * rr + rust, cyc + (i === 0 ? bw * 0.45 : Math.cos(i * 1.7) * bw * 0.25), Math.cos(an) * rr, i, an, 0, bw * (i === 0 ? 0.85 : 0.62)), _c.setHex(leafCols[i % 3 === 2 ? 1 : 0]));
        }
        hatY = bw * 0.45; headTop = top + bw * 1.5;
        hatOn = _w.copy(_b).multiply(L(_l, 0, cyc + bw * 0.55, 0)).clone();
      }
      if (P.snout) {
        this.put(this.seg, H, L(_l, 0, -hr * 0.25, hr * 0.78, 0, 0, 0, hr * 0.45, hr * 0.34, hr * 0.5), p.belly);
        this.put(this.pupil, H, L(_l, 0, -hr * 0.12, hr * 1.24, 0, 0, 0, hr * 0.12, hr * 0.09, hr * 0.08));
      }
      if (P.tailFan && detail) {
        const wag = moving ? Math.sin(ph) * 0.15 : Math.sin(time * 1.3 + a.id) * 0.05;
        p.feathers.forEach((fc, i) => this.put(this.feather, _b, L(_l, 0, legH + bh * 0.4, -bw * 0.85, -1.15 + wag, 0, (i - 1) * 0.5, 0.03, 0.085, 0.012), fc));
      }

      // ruff and tail
      // fighters: shield and helmet; winter: a scarf for those who feel the cold
      const fighting = working && (at === 'skirmish' || at === 'guard' || at === 'drill') || (a.role === 'warrior' && !child && !asleep);
      const plain = !P.box && !P.jelly && !P.trunk && !P.mantle;
      if (fighting && detail) {
        const fac = a.factionId ? sim.factions.get(a.factionId) : null;
        this.put(this.shield, _b, L(_l, -shX * 1.07, legH + bh * 0.55 * squash, bw * 0.4, Math.PI / 2, 0, 0.25, bw * 0.75, 1, bw * 0.75), _c.set(fac ? fac.color : '#8a6a4a'));
        this.put(this.shieldBoss, _b, L(_l, -shX * 1.19, legH + bh * 0.55 * squash, bw * 0.4, 0, 0, 0, bw * 0.15));
        if (toolTier !== 's' && !P.fused && !P.cap) this.put(this.helmet, H, L(_l, 0, P.box ? hr * 0.3 : P.mantle ? hr * 0.75 : hr * 0.2, 0, -0.1, 0, 0, hr * (P.box ? 1.15 : 1.08), hr * 0.9, hr * (P.box ? 1.15 : 1.08)));
      }
      if (season === 3 && a.genes.coldTol < 0.55 && !p.fluff && !asleep && detail && plain && (SPECIES[sid]?.warmth ?? 1) > 0.5) this.put(this.scarf, _b, L(_l, 0, legH + bh * 0.97 * squash, legs === 4 ? bw * 0.5 : 0, Math.PI / 2, 0, 0, bw * 0.8, bw * 0.8, bw * 0.8), p.accent);
      if (p.fluff && plain) {
        if (P.frontLegs) this.put(this.ruff, _b, L(_l, 0, headY - hr * 0.35, headZ - hr * 0.7, Math.PI / 2 - 0.7, 0, 0, hr * 1.0, hr * 1.0, hr * 1.0), p.dark);
        else this.put(this.ruff, _b, L(_l, 0, legH + bh * 0.95 * squash, headZ * 0.5, Math.PI / 2, 0, 0, bw * 0.92, bw * 0.92, bw * 0.92), p.accent);
      }
      if (p.tail) {
        const wag = Math.sin(time * (moving ? 10 : P.bushy ? 6 : 4) + a.id) * 0.5;
        let tx = 0, ty = legH + bh * (P.bushy ? 0.55 : 0.3), tz = -bw * 0.85 * zs;
        for (let k = 0; k < 3; k++) {
          const r = (P.bushy ? 0.045 : 0.032) * p.tail * (1 - k * 0.22);
          const curl = p.curly ? k * 0.9 : k * 0.35;
          tx += Math.sin(wag) * r * 1.4; ty += Math.sin(curl) * r * 1.6; tz -= Math.cos(curl) * r * 1.4;
          this.put(this.seg, _b, L(_l, tx, ty, tz, 0, 0, 0, r), k === 2 ? p.accent : body);
        }
      }

      // hat
      if (!asleep && detail) {
        const hat = a.visitor ? null : child ? (a.id % 2 ? 'flower' : null) : a.maverick && !P.fused && !P.cap ? 'goggles' : a.leads ? 'crown' : (ROLE_GEAR[a.role] || [])[0];
        if (hat && this.hats[hat] && !(hat === 'goggles' && (P.fused || P.cap))) {
          const hy = hat === 'goggles' ? hr * 0.55 : hat === 'flower' && !P.fused && !P.cap ? hr * 0.6 : hatY;
          this.put(this.hats[hat], hatOn, L(_l, 0, hy, hat === 'goggles' ? 0 : -hr * 0.05 * (P.fused ? 0 : 1), hat === 'goggles' ? 0 : -0.12, 0, 0, hatS, hatS, hatS));
        }
      }
      const bubbleR = P.fused ? Math.max(bw, bh * 0.6) * 1.5 : P.mantle ? hr * 1.7 : hr * 1.45;
      if (a.visitor || a.role === 'voyager') {
        if (P.fused) this.put(this.bubble, _b, L(_l, 0, cy * squash, 0, 0, 0, 0, bubbleR));
        else this.put(this.bubble, H, L(_l, 0, P.mantle ? hr * 0.2 : 0, 0, 0, 0, 0, bubbleR));
      }

      // faction sash + leader gem
      if ((f || a.visitor) && !child) {
        this.put(this.sash, _b, L(_l, 0, legH + bh * 0.55 * squash, 0, Math.PI / 2 - 0.5, 0, 0.2, bw * 1.05, bw * 1.05 * (P.box ? 1.3 : 1), bw * 1.05), _c.set(f ? f.color : '#ffffff'));
        if (a.leads || a.visitor) {
          L(_l, 0, headTop + 0.18 + Math.sin(time * 3 + a.id) * 0.03, headZ, 0, time * 2, 0);
          this.put(this.badge, _b, _l, _c.set(a.visitor ? '#7ff0ff' : f.color));
        }
      }

      // carried load
      if (a.carry && a.carry.amount > 0 && !asleep) {
        const col = a.carry.type === 'food' ? 0xd94f4f : a.carry.type === 'wood' ? 0x8a5a33 : a.carry.type === 'ore' ? 0xe0a030 : a.carry.type === 'goods' ? 0x6c9fd9 : 0xa8a4a0;
        const back = -bw * (P.abdomen ? 2.6 : P.coils ? 0.9 : 1.1) * zs;
        if (lvT >= 4 && moving) {
          // with wheels, loads travel by cart
          this.put(this.cart, _b, L(_l, 0, -lift, back - 0.3 * zs, 0, 0, 0, 1 / scale * 0.8, 1 / scale * 0.8, 1 / scale * 0.8), _c.setHex(lvT >= 5 ? 0xc9d6e8 : 0xb98b55));
          this.put(this.carry, _b, L(_l, 0, 0.13 / scale - lift, back - 0.3 * zs, 0, 0, 0, 0.7), _c.setHex(col));
        } else this.put(this.carry, _b, L(_l, 0, legH + bh * 0.6, back, 0, 0, 0, 0.9), _c.setHex(col));
      }

      // something to click on, whatever shape they are
      const reach = Math.max(headTop, top);
      this.put(this.hit, _b, L(_l, 0, reach / 2, P.abdomen || P.coils ? -bw * 0.6 : 0, 0, 0, 0, Math.max(bw * 1.3, 0.12), reach / 2 + 0.03, Math.max(bw * zs * 1.3, 0.12) * (P.abdomen || P.coils ? 1.6 : 1)));
      this.index[this.hit._n - 1] = a;

      // shadow / boat
      if (!onWater) {
        const sh = bw * scale * 1.25 * Math.max(1, zs * 0.8) * (1 - bob * 2) * (1 - lift * 0.8);
        L(_l, ax - S / 2, sy + 0.012, ay - S / 2, -Math.PI / 2, 0, 0, sh * (P.coils || P.abdomen ? 1.4 : 1), sh, 1);
        this.shadow.setMatrixAt(this.shadow._n++, _l);
      } else if (this.boat._n < 300) {
        L(_l, ax - S / 2, WATER_Y + Math.sin(time * 2 + a.id) * 0.02, ay - S / 2, 0, a.dir, 0, Math.max(1, spSize), Math.max(1, spSize), Math.max(1, spSize));
        this.boat.setMatrixAt(this.boat._n++, _l);
      }

      if (a.id === selectedId) {
        ringShown = true;
        this.ring.visible = true;
        this.ring.position.set(ax - S / 2, sy + 0.02, ay - S / 2);
        this.ring.scale.setScalar((1 + Math.sin(time * 4) * 0.08) * Math.max(0.7, bw * 8 * kidF * spSize * Math.max(1, zs * 0.7)));
      }
      a._screenY = sy + (reach + lift + 0.1) * scale;
    }
    if (!ringShown) this.ring.visible = false;

    // animals
    const counts = { boar: 0, deer: 0, goat: 0 };
    for (const an of sim.animals) {
      const mesh = this.animalMeshes[an.kind];
      if (!mesh || !sim.world.explored[sim.world.tileOf(an.x, an.y)]) continue;
      if (counts[an.kind] >= 300) continue;
      counts[an.kind]++;
      const bob = an.moving ? Math.abs(Math.sin(time * (an.fast ? 16 : 8) + an.id)) * 0.05 : 0;
      const nx = an._px === undefined ? an.x : an._px + (an.x - an._px) * alpha;
      const ny = an._py === undefined ? an.y : an._py + (an.y - an._py) * alpha;
      L(_l, nx - S / 2, this.groundY(nx, ny) + bob, ny - S / 2, 0, an.dir, an.moving ? Math.sin(time * 8 + an.id) * 0.06 : 0);
      mesh.setMatrixAt(mesh._n++, _l);
    }

    for (const m of this.parts) {
      m.count = m._n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    if (this.smoothY.size > agents.length * 2 + 50) {
      const live = new Set(agents.map((a) => a.id));
      for (const k of this.smoothY.keys()) if (!live.has(k)) { this.smoothY.delete(k); this.pheno.delete(k); }
    }
  }

  agentAt(instanceId) { return this.index[instanceId]; }
}
