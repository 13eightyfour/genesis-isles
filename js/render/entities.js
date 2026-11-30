// People and wildlife.
//
// Every person is drawn as a little creature whose body is read straight from
// their genes, so as the gene pool drifts over generations the whole species
// visibly changes shape:
//   vigour + strength → two legs, four stubby legs, or none (a wobbly blob)
//   intellect → head and eye size (very bright ones grow a third eye)
//   curiosity → antennae, long ears or round ears     sociability → ear length
//   aggression → horns          cold tolerance → a fluffy ruff
//   vigour + constitution → a tail                    charisma → a feathered crest
//   empathy → rosy cheeks       stature → body size    skin/hair genes → colours
// Their role adds a hat and a tool. All of this is drawing only — it never
// touches the simulation.
import * as THREE from 'three';
import { MAX_AGENTS, ADULT_AGE } from '../sim/constants.js';
import { toon, outlineMaterial, colored, merge, M, G } from './toon.js';
import { topY, WATER_Y } from './terrain.js';
import { archFor } from './architecture.js';

export const ROLE_COLORS = {
  forager: 0x6bbf59, hunter: 0x9c6b3c, fisher: 0x3aa6b9, farmer: 0xd9b44a, laborer: 0xe08a3c, builder: 0xd0563b,
  scholar: 0x8e6cc9, maker: 0x6c7fa0, speaker: 0xf2f2f2, healer: 0xe88fb0, explorer: 0x3d5a9e, voyager: 0xeeeeee,
};
const ROLE_GEAR = {
  forager: [null, 'basket'], farmer: ['straw', null], hunter: ['feather', 'spear'], fisher: ['beanie', 'rod'],
  laborer: ['hard', null], builder: ['hard', 'hammer'], scholar: ['mortar', 'book'], maker: ['goggles', 'wrench'],
  healer: ['leaves', null], explorer: ['feather', 'lantern'], speaker: [null, 'staff'], voyager: [null, null],
};

const _w = new THREE.Matrix4(), _b = new THREE.Matrix4(), _l = new THREE.Matrix4(), _c1 = new THREE.Matrix4(), _c2 = new THREE.Matrix4();
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const _sph = new THREE.Sphere();
const UP = new THREE.Vector3(0, 1, 0), ZAX = new THREE.Vector3(0, 0, 1);
const WHITE = new THREE.Color(0xffffff), GREY = new THREE.Color(0xd8d8d8), SICK = new THREE.Color(0x9acd6a);

function L(out, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _v.set(x, y, z);
  _s.set(sx, sy, sz);
  return out.compose(_v, _q, _s);
}

// stable per-person look, from genes (never changes for a person)
function phenotype(a) {
  const g = a.genes, k = a.look;
  const loco = g.vigor + g.strength * 0.5;
  const p = {
    legs: loco > 0.78 ? 4 : loco < 0.68 ? 0 : 2,
    bw: 0.1 + g.stature * 0.05 + g.constitution * 0.03,
    bh: 0.17 + g.stature * 0.08,
    hr: 0.125 + g.intellect * 0.05,
    eye: 0.026 + g.intellect * 0.014,
    three: g.intellect > 0.53,
    ears: g.curiosity > 0.52 ? 'antenna' : g.curiosity < 0.45 ? 'round' : 'long',
    earLen: 0.07 + g.sociability * 0.09,
    horns: g.aggression > 0.53 ? 0.045 + (g.aggression - 0.53) * 0.5 : 0,
    fluff: g.coldTol > 0.6,
    tail: g.constitution + g.vigor > 1.02 ? Math.min(1.6, 0.7 + (g.constitution + g.vigor - 1.02) * 5) : 0,
    curly: g.empathy > g.aggression,
    crest: g.charisma > 0.55,
    blush: g.empathy > 0.47,
    arm: 0.8 + g.strength * 0.45,
  };
  // colour genes vary only a little within a people, so they are amplified:
  // families look alike, but lineages drift into their own hues
  const hue = ((k.skin * 2.6 + k.hairHue * 0.7 + g.coldTol * 0.6) % 1 + 1) % 1;
  p.body = new THREE.Color().setHSL(hue, 0.5 + g.charisma * 0.2, 0.62 + g.constitution * 0.12);
  p.belly = p.body.clone().lerp(WHITE, 0.45);
  p.dark = p.body.clone().multiplyScalar(0.78);
  p.accent = new THREE.Color().setHSL((hue + 0.45 + k.hairHue * 0.4) % 1, 0.65, 0.6);
  p.feathers = [0, 0.33, 0.66].map((o) => new THREE.Color().setHSL((k.hairHue + o) % 1, 0.7, 0.62));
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
    this.leg = mk(pivotUp(new THREE.CylinderGeometry(1, 0.85, 1, 8), -0.5), tm, cap * 4);
    this.foot = mk(unit(), tm, cap * 4);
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
    this.tail = mk(unit(), tm, cap * 3);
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
    this.body.userData.pick = 'agent';
    this.head.userData.pick = 'agent';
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

      let p = this.pheno.get(a.id);
      if (!p) { p = phenotype(a); this.pheno.set(a.id, p); }
      const child = a.age < ADULT_AGE;
      const kidF = child ? 0.5 + 0.5 * Math.min(1, a.age / ADULT_AGE) : 1;
      const scale = kidF * (0.95 + a.genes.stature * 0.2) * 0.8;
      const old = a.age > a.lifespan * 0.72 ? Math.min(1, (a.age - a.lifespan * 0.72) / (a.lifespan * 0.25)) : 0;
      const act = a.action;
      const asleep = act && act.type === 'sleep' && act.phase === 'work';
      const working = act && act.phase === 'work' && !asleep;
      const at = act ? act.type : '';
      const moving = a.moving && !onWater && !ride;
      const ph = time * 9 + a.id * 1.37;
      const legs = p.legs;
      const legH = legs === 2 ? 0.1 : legs === 4 ? 0.075 : 0;
      const hr = p.hr * (child ? 1.18 : 1);
      const bw = p.bw, bh = p.bh;

      // base transform
      let bob = 0, squash = 1;
      if (moving) {
        if (legs === 0) { const h = Math.abs(Math.sin(ph * 0.55)); bob = h * 0.09; squash = 0.85 + h * 0.25; }
        else bob = Math.abs(Math.sin(ph)) * 0.025;
      } else if (at === 'play' || (anim === 'dance' && working)) bob = Math.abs(Math.sin(time * (anim === 'dance' ? 6 : 8) + a.id)) * 0.1;
      else if (anim === 'fight' && working) bob = Math.abs(Math.sin(time * 10 + a.id)) * 0.04;
      else if (at === 'chat' && working) bob = Math.max(0, Math.sin(time * 5 + a.id)) * 0.02;
      const boatLift = onWater ? 0.1 + Math.sin(time * 2 + a.id) * 0.02 : 0;
      _v.set(ax - S / 2, sy + bob + boatLift, ay - S / 2);
      if (ride) {
        // the machine first, then the farmer sitting on it
        const hov = ride === 'hover' ? 0.06 + Math.sin(time * 3 + a.id) * 0.02 : 0;
        const wob = ride === 'walker' ? Math.abs(Math.sin(time * 8 + a.id)) * 0.03 : 0;
        L(_l, ax - S / 2, gy + hov + wob, ay - S / 2, 0, heading, 0, 1.7, 1.25, 1.7);
        this.put(this.machines[ride], _l, _c1.identity(), _c.copy(new THREE.Color(rideCol)).multiplyScalar(0.85));
        _v.set(ax - S / 2, gy + hov + wob + (ride === 'wheels' ? 0.12 : ride === 'walker' ? 0.2 : 0.15), ay - S / 2);
      }
      if (droneAt) {
        L(_l, droneAt[0] - S / 2, gy + 0.45 + Math.sin(time * 4 + a.id) * 0.04, droneAt[1] - S / 2, 0, droneAt[2] > 0 ? Math.PI / 2 : -Math.PI / 2, Math.sin(time * 2) * 0.1, 1.2, 1.2, 1.2);
        this.put(this.machines.drone, _l, _c1.identity(), _c.setHex(rideCol));
      }
      _q.setFromAxisAngle(UP, heading);
      _s.set(scale, scale, scale);
      _b.compose(_v, _q, _s);
      if (asleep) { _l.makeRotationAxis(ZAX, Math.PI / 2); _l.setPosition(0.2, 0.12, 0); _b.multiply(_l); }
      else if (old > 0.3) { _l.makeRotationX(old * 0.18); _b.multiply(_l); }
      if (working && (at === 'gather' || at === 'farm' || at === 'fish')) { _l.makeRotationX(Math.max(0, Math.sin(time * 5 + a.id)) * 0.3); _b.multiply(_l); }

      // colours
      const f = a.factionId ? sim.factions.get(a.factionId) : null;
      const bodyCol = _c.copy(p.body);
      if (a.visitor) bodyCol.lerp(new THREE.Color(a.visitor.color || '#cfd8ff'), 0.5);
      if (old) bodyCol.lerp(GREY, old * 0.45);
      if (a.sick > 0) bodyCol.lerp(SICK, 0.35);
      const body = bodyCol.clone();
      const tunicCol = new THREE.Color(child ? 0xf7d65c : this.colorMode === 'faction' ? (f ? f.color : '#b9b4a8') : (ROLE_COLORS[a.role] || 0xaaaaaa));

      // torso
      const cy = legH + bh / 2;
      const zs = legs === 4 ? 1.35 : 1;
      const breathe = 1 + Math.sin(time * 2 + a.id) * 0.012;
      this.put(this.body, _b, L(_l, 0, cy * squash, 0, 0, 0, 0, bw, bh / 2 * squash * breathe, bw * 0.92 * zs), body);
      this.put(this.bodyOut, _b, _l);
      this.index[this.body._n - 1] = a;
      if (detail) this.put(this.belly, _b, L(_l, 0, cy * squash - bh * 0.05, bw * 0.55 * zs, 0, 0, 0, bw * 0.66, bh * 0.36 * squash, bw * 0.42), p.belly);
      if (!child) this.put(this.tunic, _b, L(_l, 0, legH + bh * 0.32 * squash, 0, 0, 0, 0, bw * 1.04, bh * 0.28 * squash, bw * 0.96 * zs), tunicCol);

      // legs / foot-skirt
      if (legs === 0) {
        this.put(this.skirt, _b, L(_l, 0, 0.03, 0, 0, 0, 0, bw * 1.12 * (2 - squash) * 0.9, 0.04, bw * 1.12 * (2 - squash) * 0.9), p.dark);
      } else {
        const hips = legs === 2 ? [[bw * 0.45, 0, 0], [-bw * 0.45, 0, Math.PI]] : [[bw * 0.5, bw * 0.75, 0], [-bw * 0.5, bw * 0.75, Math.PI], [bw * 0.5, -bw * 0.75, Math.PI], [-bw * 0.5, -bw * 0.75, 0]];
        for (const [hx, hz, off] of hips) {
          const swing = moving ? Math.sin(ph + off) * 0.7 : at === 'play' ? Math.sin(time * 8 + off) * 0.4 : 0;
          L(_c1, hx, legH, hz, swing, 0, 0);
          _c2.multiplyMatrices(_b, _c1);
          this.put(this.leg, _c2, L(_l, 0, 0, 0, 0, 0, 0, 0.03, legH, 0.03), p.dark);
          this.put(this.foot, _c2, L(_l, 0, -legH, 0.015, 0, 0, 0, 0.038, 0.024, 0.05), p.dark);
        }
      }

      // arms
      const shoulderY = legH + bh * 0.72 * squash;
      for (const side of [1, -1]) {
        let rx = moving ? Math.sin(ph + (side > 0 ? Math.PI : 0)) * 0.6 : Math.sin(time * 1.5 + a.id + side) * 0.05;
        let rz = side * 0.35;
        if (working && side > 0) {
          if (anim === 'chop') rx = -1.6 + Math.sin(time * 9 + a.id) * 0.7;
          else if (anim === 'sweep') { rx = -0.9; rz = 0.35 + Math.sin(time * 5 + a.id) * 0.6; }
          else if (anim === 'water') { rx = -1.05; rz = 0.25 + Math.sin(time * 1.5 + a.id) * 0.08; }
          else if (anim === 'swing') { rx = -0.8 + Math.sin(time * 7 + a.id) * 0.5; rz = 0.35 + Math.sin(time * 7 + a.id) * 0.6; }
          else if (anim === 'hold') rx = -0.9;
        }
        if (working && side < 0 && anim === 'pick') rx = -0.6 + Math.sin(time * 4 + a.id) * 0.3;
        if (ride) { rx = -0.7; rz = side * 0.25; }
        if (working && at === 'preach' && side > 0) { rx = -2.6; rz = 0.2; }
        if (working && at === 'chat') rx = -0.5 + Math.sin(time * 6 + a.id + side) * 0.35;
        if (at === 'play') rz = side * (1.2 + Math.sin(time * 8 + a.id) * 0.4);
        if (working && anim === 'dance') { rx = -2.4 + Math.sin(time * 6 + a.id + side) * 0.5; rz = side * (0.5 + Math.sin(time * 6 + a.id) * 0.3); }
        if (working && anim === 'fight' && side > 0) rx = -1.4 + Math.sin(time * 11 + a.id) * 0.9;
        if (working && anim === 'drill' && side > 0) rx = -1.2 + Math.sin(time * 4 + a.id) * 0.6;
        if (asleep) { rx = 0; rz = side * 0.2; }
        L(_c1, side * bw * 0.98, shoulderY, legs === 4 ? bw * 0.4 : 0, rx, 0, rz);
        _c2.multiplyMatrices(_b, _c1);
        this.put(this.arm, _c2, L(_l, 0, 0, 0, 0, 0, 0, 0.032 * p.arm, 0.058 * p.arm, 0.032 * p.arm), body);
        if (side > 0 && detail) {
          // tool in the right hand
          let item = tool || (a.visitor ? null : child ? null : a.leads ? 'staff' : (ROLE_GEAR[a.role] || [])[1] || (old > 0.5 ? 'cane' : null));
          if (item === 'hammer') item = 'hammer_' + toolTier;
          if (ride) item = null;
          if (item && !asleep && this.items[item]) this.put(this.items[item], _c2, L(_l, 0, -0.11 * p.arm, 0, 0, 0, 0, 1, 1, 1));
          if (anim === 'water') for (let k = 0; k < 3; k++) {
            const ph2 = (time * 1.8 + k / 3 + a.id * 0.1) % 1;
            this.put(this.drop, _c2, L(_l, 0, -0.15 * p.arm - ph2 * 0.12, 0.17 + ph2 * 0.02, 0, 0, 0, 0.012 * (1 - ph2 * 0.5)));
          }
        }
      }

      // head
      const headY = legH + bh * squash + hr * 0.78;
      const headZ = legs === 4 ? bw * 0.95 : 0;
      const nod = working && at === 'chat' ? Math.sin(time * 6 + a.id) * 0.12 : working && at === 'research' ? 0.25 : asleep ? 0 : Math.sin(time * 0.7 + a.id) * 0.05;
      L(_c1, 0, headY, headZ, nod, Math.sin(time * 0.5 + a.id * 2) * 0.15, 0);
      const H = _c2.multiplyMatrices(_b, _c1).clone();
      this.put(this.head, H, L(_l, 0, 0, 0, 0, 0, 0, hr, hr * 0.95, hr), body);
      this.put(this.headOut, H, _l);

      // eyes
      const blink = asleep || ((time * 0.37 + a.id * 0.173) % 1) < 0.035;
      const ey = blink ? 0.12 : 1;
      const eyes = p.three ? [[-0.42, 0.05], [0.42, 0.05], [0, 0.42]] : [[-0.4, 0.05], [0.4, 0.05]];
      for (const [ex, eyy] of eyes) {
        const e = p.eye * (eyy > 0.3 ? 0.8 : 1);
        const x = ex * hr, y = eyy * hr, z = hr * 0.86;
        this.put(this.eyeW, H, L(_l, x, y, z, 0, 0, 0, e * 1.1, e * 1.2 * ey, e * 0.6));
        this.put(this.pupil, H, L(_l, x, y - e * 0.1, z + e * 0.35, 0, 0, 0, e * 0.7, e * 0.85 * ey, e * 0.4));
        if (detail && !blink) this.put(this.glint, H, L(_l, x + e * 0.25, y + e * 0.3, z + e * 0.6, 0, 0, 0, e * 0.25));
      }
      if (p.blush && detail) for (const s of [1, -1]) this.put(this.blush, H, L(_l, s * hr * 0.62, -hr * 0.28, hr * 0.72, 0, s * 0.7, 0, hr * 0.2, hr * 0.12, hr * 0.04));

      // ears / antennae
      const wig = Math.sin(time * 2.3 + a.id) * 0.1;
      if (p.ears === 'round') for (const s of [1, -1]) this.put(this.earRound, H, L(_l, s * hr * 0.72, hr * 0.7, -hr * 0.05, 0, 0, 0, hr * 0.32, hr * 0.32, hr * 0.14), p.dark);
      else if (p.ears === 'long') for (const s of [1, -1]) this.put(this.earLong, H, L(_l, s * hr * 0.42, hr * 0.78, -hr * 0.05, -0.1, 0, s * (-0.32 - wig), hr * 0.25, p.earLen * (child ? 0.8 : 1) / 1, hr * 0.12), body);
      else for (const s of [1, -1]) {
        L(_c1, s * hr * 0.35, hr * 0.85, 0, 0.1 + wig * 0.5, 0, s * -0.3);
        const A = new THREE.Matrix4().multiplyMatrices(H, _c1);
        this.put(this.stalk, A, L(_l, 0, 0, 0, 0, 0, 0, 0.006, 0.11, 0.006), p.dark);
        this.put(this.bobble, A, L(_l, 0, 0.115, 0, 0, 0, 0, 0.026), p.accent);
      }
      if (p.horns && !child) for (const s of [1, -1]) this.put(this.horn, H, L(_l, s * hr * 0.5, hr * 0.72, hr * 0.25, 0.4, 0, s * -0.45, hr * 0.15, p.horns, hr * 0.15));
      if (p.crest && detail) p.feathers.forEach((fc, i) => this.put(this.feather, H, L(_l, 0, hr * 0.9, -hr * 0.15, -0.3, 0, (i - 1) * 0.45 + wig * 0.5, 0.022, 0.06, 0.01), fc));

      // ruff and tail
      // fighters: shield and helmet; winter: a scarf for those who feel the cold
      const fighting = working && (at === 'skirmish' || at === 'guard' || at === 'drill') || (a.role === 'warrior' && !child && !asleep);
      if (fighting && detail) {
        const fac = a.factionId ? sim.factions.get(a.factionId) : null;
        this.put(this.shield, _b, L(_l, -bw * 1.05, legH + bh * 0.55 * squash, bw * 0.4, Math.PI / 2, 0, 0.25, bw * 0.75, 1, bw * 0.75), _c.set(fac ? fac.color : '#8a6a4a'));
        this.put(this.shieldBoss, _b, L(_l, -bw * 1.17, legH + bh * 0.55 * squash, bw * 0.4, 0, 0, 0, bw * 0.15));
        if (toolTier !== 's') this.put(this.helmet, _b, L(_l, 0, legH + bh * squash + hr * 0.78 + hr * 0.2, legs === 4 ? bw * 0.95 : 0, -0.1, 0, 0, hr * 1.08, hr * 0.9, hr * 1.08));
      }
      if (sim.season === 3 && a.genes.coldTol < 0.55 && !p.fluff && !asleep && detail) this.put(this.scarf, _b, L(_l, 0, legH + bh * 0.97 * squash, legs === 4 ? bw * 0.5 : 0, Math.PI / 2, 0, 0, bw * 0.8, bw * 0.8, bw * 0.8), p.accent);
      if (p.fluff) this.put(this.ruff, _b, L(_l, 0, legH + bh * 0.95 * squash, headZ * 0.5, Math.PI / 2, 0, 0, bw * 0.92, bw * 0.92, bw * 0.92), p.accent);
      if (p.tail) {
        const wag = Math.sin(time * (moving ? 10 : 4) + a.id) * 0.5;
        let tx = 0, ty = legH + bh * 0.3, tz = -bw * 0.85 * zs;
        for (let k = 0; k < 3; k++) {
          const r = 0.032 * p.tail * (1 - k * 0.22);
          const curl = p.curly ? k * 0.9 : k * 0.35;
          tx += Math.sin(wag) * r * 1.4; ty += Math.sin(curl) * r * 1.6; tz -= Math.cos(curl) * r * 1.4;
          this.put(this.tail, _b, L(_l, tx, ty, tz, 0, 0, 0, r), k === 2 ? p.accent : body);
        }
      }

      // hat
      if (!asleep && detail) {
        const hat = a.visitor ? null : child ? (a.id % 2 ? 'flower' : null) : a.leads ? 'crown' : (ROLE_GEAR[a.role] || [])[0];
        if (hat && this.hats[hat]) {
          const hs = hr / 0.135;
          const hy = hat === 'goggles' ? hr * 0.55 : hat === 'flower' ? hr * 0.6 : hr * 0.82;
          this.put(this.hats[hat], H, L(_l, 0, hy, hat === 'goggles' ? 0 : -hr * 0.05, hat === 'goggles' ? 0 : -0.12, 0, 0, hs, hs, hs));
        }
      }
      if (a.visitor || a.role === 'voyager') this.put(this.bubble, H, L(_l, 0, 0, 0, 0, 0, 0, hr * 1.45));

      // faction sash + leader gem
      if ((f || a.visitor) && !child) {
        this.put(this.sash, _b, L(_l, 0, legH + bh * 0.55 * squash, 0, Math.PI / 2 - 0.5, 0, 0.2, bw * 1.05, bw * 1.05, bw * 1.05), _c.set(f ? f.color : '#ffffff'));
        if (a.leads || a.visitor) {
          L(_l, 0, headY + hr * 1.9 + Math.sin(time * 3 + a.id) * 0.03, headZ, 0, time * 2, 0);
          this.put(this.badge, _b, _l, _c.set(a.visitor ? '#7ff0ff' : f.color));
        }
      }

      // carried load
      if (a.carry && a.carry.amount > 0 && !asleep) {
        const col = a.carry.type === 'food' ? 0xd94f4f : a.carry.type === 'wood' ? 0x8a5a33 : a.carry.type === 'ore' ? 0xe0a030 : a.carry.type === 'goods' ? 0x6c9fd9 : 0xa8a4a0;
        if (lvT >= 4 && moving) {
          // with wheels, loads travel by cart
          this.put(this.cart, _b, L(_l, 0, 0, -bw * 1.4 * zs - 0.12, 0, 0, 0, 1 / scale * 0.8, 1 / scale * 0.8, 1 / scale * 0.8), _c.setHex(lvT >= 5 ? 0xc9d6e8 : 0xb98b55));
          this.put(this.carry, _b, L(_l, 0, 0.13 / scale, -bw * 1.4 * zs - 0.12, 0, 0, 0, 0.7), _c.setHex(col));
        } else this.put(this.carry, _b, L(_l, 0, legH + bh * 0.6, -bw * 1.1 * zs, 0, 0, 0, 0.9), _c.setHex(col));
      }

      // shadow / boat
      if (!onWater) {
        L(_l, ax - S / 2, sy + 0.012, ay - S / 2, -Math.PI / 2, 0, 0, bw * scale * (legs === 4 ? 1.5 : 1.25) * (1 - bob * 2), bw * scale * 1.25 * (1 - bob * 2), 1);
        this.shadow.setMatrixAt(this.shadow._n++, _l);
      } else if (this.boat._n < 300) {
        L(_l, ax - S / 2, WATER_Y + Math.sin(time * 2 + a.id) * 0.02, ay - S / 2, 0, a.dir, 0);
        this.boat.setMatrixAt(this.boat._n++, _l);
      }

      if (a.id === selectedId) {
        ringShown = true;
        this.ring.visible = true;
        this.ring.position.set(ax - S / 2, sy + 0.02, ay - S / 2);
        this.ring.scale.setScalar((1 + Math.sin(time * 4) * 0.08) * Math.max(0.7, bw * 8 * kidF));
      }
      a._screenY = sy + (headY + hr * 1.3) * scale;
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
