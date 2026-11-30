// Chibi people and wildlife, drawn with instancing so hundreds stay cheap.
import * as THREE from 'three';
import { MAX_AGENTS, ADULT_AGE } from '../sim/constants.js';
import { toon, outlineMaterial, colored, merge, M, G } from './toon.js';
import { topY, WATER_Y } from './terrain.js';

export const ROLE_COLORS = {
  forager: 0x6bbf59, hunter: 0x9c6b3c, fisher: 0x3aa6b9, farmer: 0xd9b44a, laborer: 0xe08a3c, builder: 0xd0563b,
  scholar: 0x8e6cc9, maker: 0x6c7fa0, speaker: 0xf2f2f2, healer: 0xe88fb0, explorer: 0x3d5a9e, voyager: 0xeeeeee,
};
const CHILD_COLOR = 0xf7d65c;
const HAIR = [0x2a1d14, 0x5a3a20, 0x8c4a24, 0xc0612e, 0xe0b35e, 0xf0e2b0].map((h) => new THREE.Color(h));
const SKIN_A = new THREE.Color(0xf8d9bc), SKIN_B = new THREE.Color(0x6e4529);
const GREY = new THREE.Color(0xd8d8d8);

const _m = new THREE.Matrix4(), _b = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0), ZAX = new THREE.Vector3(0, 0, 1);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

function hairColor(look, old) {
  const t = look.hairHue * (HAIR.length - 1);
  const i = Math.floor(t);
  _c.copy(HAIR[i]).lerp(HAIR[Math.min(HAIR.length - 1, i + 1)], t - i);
  if (old > 0) _c.lerp(GREY, old);
  return _c;
}

export class Entities {
  constructor(scene, sim) {
    this.scene = scene;
    this.sim = sim;
    this.S = sim.world.size;
    this.group = new THREE.Group();
    scene.add(this.group);
    const cap = MAX_AGENTS + 40;
    const mk = (geo, mat, n = cap) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = 0; m.frustumCulled = false; this.group.add(m); return m; };
    const bodyGeo = G.cyl(0.085, 0.13, 0.27, 10);
    const headGeo = G.sphere(0.15, 14, 10);
    this.body = mk(bodyGeo, toon(0xffffff));
    this.body.castShadow = true;
    this.head = mk(headGeo, toon(0xffffff));
    this.head.castShadow = true;
    this.hair = mk(new THREE.SphereGeometry(0.163, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), toon(0xffffff));
    this.eyes = mk(merge([colored(G.sphere(0.024, 6, 4), 0x1a1426, M(0.055, 0, 0)), colored(G.sphere(0.024, 6, 4), 0x1a1426, M(-0.055, 0, 0))]), new THREE.MeshBasicMaterial({ vertexColors: true }));
    this.bodyOut = mk(bodyGeo, outlineMaterial(0.016));
    this.headOut = mk(headGeo, outlineMaterial(0.016));
    this.sash = mk(G.torus(0.118, 0.022, 5, 14), toon(0xffffff));
    this.badge = mk(new THREE.OctahedronGeometry(0.07, 0), toon(0xffffff, { emissive: 0x222222 }));
    this.shadow = mk(new THREE.CircleGeometry(0.17, 14), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }));
    this.boat = mk(merge([colored(G.box(0.26, 0.1, 0.62), 0x8a5a33, M(0, 0.05, 0)), colored(G.box(0.2, 0.04, 0.5), 0xb5874f, M(0, 0.1, 0)),
      colored(G.cyl(0.015, 0.015, 0.55, 5), 0x6e4526, M(0, 0.38, 0.05)), colored(G.box(0.02, 0.3, 0.26), 0xf5efe0, M(0, 0.42, 0.12))]), toon(0xffffff, { vertexColors: true }), 300);
    this.carry = mk(G.box(0.13, 0.13, 0.13), toon(0xffffff), cap);
    this.body.userData.pick = 'agent';
    this.head.userData.pick = 'agent';
    this.index = [];
    this.smoothY = new Map();

    // local part transforms
    this.L = {
      body: M(0, 0.135, 0), head: M(0, 0.4, 0), hair: M(0, 0.405, -0.02, -1.05, 0, 0), eyes: M(0, 0.4, 0.135),
      sash: M(0, 0.12, 0, Math.PI / 2, 0, 0), badge: M(0, 0.72, 0), carry: M(0, 0.22, -0.16),
    };

    // wildlife
    const animal = (body, head, extra = []) => merge([colored(G.box(0.34, 0.18, 0.18), body, M(0, 0.2, 0, 0, Math.PI / 2, 0)),
      colored(G.box(0.14, 0.13, 0.13), head, M(0, 0.27, 0.2)), ...[[-0.07, -0.1], [0.07, -0.1], [-0.07, 0.1], [0.07, 0.1]].map(([x, z]) => colored(G.box(0.04, 0.12, 0.04), 0x4a3426, M(x, 0.06, z))), ...extra]);
    this.animalMeshes = {
      boar: mk(animal(0x7a4f36, 0x5e3a28, [colored(G.box(0.02, 0.04, 0.06), 0xf2ead8, M(0.05, 0.24, 0.27)), colored(G.box(0.02, 0.04, 0.06), 0xf2ead8, M(-0.05, 0.24, 0.27))]), toon(0xffffff, { vertexColors: true }), 300),
      deer: mk(animal(0xc58a4f, 0xb07a44, [colored(G.cyl(0.01, 0.01, 0.14, 4), 0x6a4a30, M(0.04, 0.38, 0.2, 0, 0, 0.3)), colored(G.cyl(0.01, 0.01, 0.14, 4), 0x6a4a30, M(-0.04, 0.38, 0.2, 0, 0, -0.3))]), toon(0xffffff, { vertexColors: true }), 300),
      goat: mk(animal(0xe8e4dc, 0xcfc9bd, [colored(G.cone(0.02, 0.1, 4), 0x7a7066, M(0.04, 0.37, 0.18, -0.5)), colored(G.cone(0.02, 0.1, 4), 0x7a7066, M(-0.04, 0.37, 0.18, -0.5))]), toon(0xffffff, { vertexColors: true }), 300),
    };
    for (const m of Object.values(this.animalMeshes)) m.castShadow = true;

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

  update(dt, time, selectedId, alpha = 1) {
    const sim = this.sim, agents = sim.agents, S = this.S;
    let n = 0, nb = 0, nc = 0, ns = 0, nl = 0;
    this.index.length = 0;
    for (const a of agents) {
      // glide between the last two simulation steps
      const ax = a._px === undefined ? a.x : a._px + (a.x - a._px) * alpha;
      const ay = a._py === undefined ? a.y : a._py + (a.y - a._py) * alpha;
      a._rx = ax; a._ry = ay;
      const onWater = sim.world.h[sim.world.tileOf(ax, ay)] < 3;
      let gy = this.groundY(ax, ay);
      let sy = this.smoothY.get(a.id);
      sy = sy === undefined ? gy : sy + (gy - sy) * Math.min(1, dt * 10);
      this.smoothY.set(a.id, sy);
      const kidF = a.age < ADULT_AGE ? 0.48 + 0.52 * Math.min(1, a.age / ADULT_AGE) : 1;
      const scale = kidF * (0.88 + a.genes.stature * 0.24) * 1.15;
      const asleep = a.action && a.action.type === 'sleep' && a.action.phase === 'work';
      let bob = 0, tilt = 0;
      if (a.moving && !onWater) bob = Math.abs(Math.sin(time * 11 + a.id)) * 0.05;
      else if (a.action && a.action.phase === 'work' && !asleep) {
        const t = a.action.type;
        if (t === 'gather' || t === 'build' || t === 'farm' || t === 'craft' || t === 'fish') tilt = Math.max(0, Math.sin(time * 6 + a.id)) * 0.35;
        else if (t === 'chat' || t === 'preach') bob = Math.max(0, Math.sin(time * 4 + a.id)) * 0.025;
        else if (t === 'play') bob = Math.abs(Math.sin(time * 8 + a.id)) * 0.09;
      }
      const boatLift = onWater ? 0.1 + Math.sin(time * 2 + a.id) * 0.02 : 0;
      _p.set(ax - S / 2, sy + bob + boatLift, ay - S / 2);
      _q.setFromAxisAngle(UP, a.dir);
      _s.set(scale, scale, scale);
      _b.compose(_p, _q, _s);
      if (asleep) {
        _m.makeRotationAxis(ZAX, Math.PI / 2);
        _m.setPosition(0.18, 0.1, 0);
        _b.multiply(_m);
      } else if (tilt) {
        _m.makeRotationX(tilt);
        _b.multiply(_m);
      }
      const set = (mesh, L, idx) => { _m.multiplyMatrices(_b, L); mesh.setMatrixAt(idx, _m); };
      set(this.body, this.L.body, n); set(this.bodyOut, this.L.body, n);
      set(this.head, this.L.head, n); set(this.headOut, this.L.head, n);
      set(this.hair, this.L.hair, n); set(this.eyes, this.L.eyes, n);
      // colours
      const f = a.factionId ? sim.factions.get(a.factionId) : null;
      if (a.visitor) _c.set(a.visitor.color || '#cfd8ff');
      else if (a.age < ADULT_AGE) _c.setHex(CHILD_COLOR);
      else if (this.colorMode === 'faction') _c.set(f ? f.color : '#b9b4a8');
      else _c.setHex(ROLE_COLORS[a.role] || 0xaaaaaa);
      if (a.sick > 0) _c.lerp(new THREE.Color(0x9acd6a), 0.35);
      this.body.setColorAt(n, _c);
      _c.copy(SKIN_A).lerp(SKIN_B, a.look.skin);
      this.head.setColorAt(n, _c);
      const old = a.age > a.lifespan * 0.7 ? Math.min(1, (a.age - a.lifespan * 0.7) / (a.lifespan * 0.25)) : 0;
      this.hair.setColorAt(n, hairColor(a.look, old));
      // faction sash and leader badge
      if ((f || a.visitor) && a.age >= ADULT_AGE) {
        set(this.sash, this.L.sash, ns);
        this.sash.setColorAt(ns, _c.set(f ? f.color : '#ffffff'));
        ns++;
        if (a.leads || a.visitor) {
          _m.multiplyMatrices(_b, this.L.badge);
          const spin = new THREE.Matrix4().makeRotationY(time * 2);
          _m.multiply(spin);
          _m.elements[13] += Math.sin(time * 3 + a.id) * 0.03;
          this.badge.setMatrixAt(nl, _m);
          this.badge.setColorAt(nl, _c.set(a.visitor ? '#7ff0ff' : f.color));
          nl++;
        }
      }
      // shadow
      _p.set(ax - S / 2, sy + 0.012, ay - S / 2);
      _q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
      _s.set(scale, scale, scale);
      _m.compose(_p, _q, _s);
      this.shadow.setMatrixAt(n, onWater ? ZERO : _m);
      if (onWater && nb < 300) {
        _p.set(ax - S / 2, WATER_Y + Math.sin(time * 2 + a.id) * 0.02, ay - S / 2);
        _q.setFromAxisAngle(UP, a.dir);
        _s.set(1, 1, 1);
        _m.compose(_p, _q, _s);
        this.boat.setMatrixAt(nb++, _m);
      }
      if (a.carry && a.carry.amount > 0 && !asleep) {
        set(this.carry, this.L.carry, nc);
        const col = a.carry.type === 'food' ? 0xd94f4f : a.carry.type === 'wood' ? 0x8a5a33 : a.carry.type === 'ore' ? 0xe0a030 : a.carry.type === 'goods' ? 0x6c9fd9 : 0xa8a4a0;
        this.carry.setColorAt(nc++, _c.setHex(col));
      }
      if (a.id === selectedId) {
        this.ring.visible = true;
        this.ring.position.set(ax - S / 2, sy + 0.02, ay - S / 2);
        this.ring.scale.setScalar(1 + Math.sin(time * 4) * 0.08);
      }
      a._screenY = sy + 0.75 * scale;
      this.index[n] = a;
      n++;
    }
    if (!agents.some((a) => a.id === selectedId)) this.ring.visible = false;
    for (const m of [this.body, this.bodyOut, this.head, this.headOut, this.hair, this.eyes, this.shadow]) { m.count = n; m.instanceMatrix.needsUpdate = true; }
    for (const m of [this.body, this.head, this.hair]) if (m.instanceColor) m.instanceColor.needsUpdate = true;
    this.sash.count = ns; this.sash.instanceMatrix.needsUpdate = true; if (this.sash.instanceColor) this.sash.instanceColor.needsUpdate = true;
    this.badge.count = nl; this.badge.instanceMatrix.needsUpdate = true; if (this.badge.instanceColor) this.badge.instanceColor.needsUpdate = true;
    this.boat.count = nb; this.boat.instanceMatrix.needsUpdate = true;
    this.carry.count = nc; this.carry.instanceMatrix.needsUpdate = true; if (this.carry.instanceColor) this.carry.instanceColor.needsUpdate = true;
    if (this.smoothY.size > agents.length * 2 + 50) { const live = new Set(agents.map((a) => a.id)); for (const k of this.smoothY.keys()) if (!live.has(k)) this.smoothY.delete(k); }

    // animals
    const counts = { boar: 0, deer: 0, goat: 0 };
    for (const an of sim.animals) {
      const mesh = this.animalMeshes[an.kind];
      if (!mesh || !sim.world.explored[sim.world.tileOf(an.x, an.y)]) continue;
      const k = counts[an.kind]++;
      if (k >= 300) continue;
      const bob = an.moving ? Math.abs(Math.sin(time * (an.fast ? 16 : 8) + an.id)) * 0.04 : 0;
      const nx = an._px === undefined ? an.x : an._px + (an.x - an._px) * alpha;
      const ny = an._py === undefined ? an.y : an._py + (an.y - an._py) * alpha;
      _p.set(nx - S / 2, this.groundY(nx, ny) + bob, ny - S / 2);
      _q.setFromAxisAngle(UP, an.dir);
      _s.set(1, 1, 1);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(k, _m);
    }
    for (const [kind, m] of Object.entries(this.animalMeshes)) { m.count = Math.min(300, counts[kind]); m.instanceMatrix.needsUpdate = true; }
  }

  agentAt(instanceId) { return this.index[instanceId]; }
}
