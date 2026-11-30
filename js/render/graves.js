// How each people honours its dead, drawn in its own style: burial grounds
// with fences (and, in divided towns, a separate paupers' field), monuments
// and mausoleums for the honoured, saplings that grow over the years, urns
// at the gathering place, stones on the shore, pyres and sky platforms.
import * as THREE from 'three';
import { toon, colored, merge, M, G } from './toon.js';
import { topY } from './terrain.js';
import { archFor } from './architecture.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);
const MOSS = new THREE.Color(0x8a9a7a);
const hash = (n) => { let x = (n * 374761393) ^ 0x5bf03635; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };

export class Graves {
  constructor(scene, sim) {
    this.sim = sim;
    this.S = sim.world.size;
    this.group = new THREE.Group();
    scene.add(this.group);
    const vc = toon(0xffffff, { vertexColors: true });
    const mk = (geo, n = 450) => { const m = new THREE.InstancedMesh(geo, vc, n); m.count = 0; m.castShadow = true; m.frustumCulled = false; this.group.add(m); return m; };
    const W = 0xffffff;
    this.kinds = {
      slab: mk(merge([colored(G.box(0.12, 0.17, 0.035), W, M(0, 0.085, 0)), colored(G.box(0.16, 0.025, 0.07), 0xdddddd, M(0, 0.012, 0.01))])),
      round: mk(merge([colored(G.cyl(0.07, 0.07, 0.035, 12), W, M(0, 0.1, 0, Math.PI / 2)), colored(G.box(0.14, 0.06, 0.035), W, M(0, 0.03, 0))])),
      arched: mk(merge([colored(G.box(0.11, 0.12, 0.035), W, M(0, 0.06, 0)), colored(G.cyl(0.055, 0.055, 0.035, 12), W, M(0, 0.12, 0, Math.PI / 2))])),
      mound: mk(merge([colored(new THREE.SphereGeometry(0.12, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0x8a6a48, M(0, 0, 0, 0, 0, 0, 0.8, 0.45, 1.4)), colored(G.cyl(0.006, 0.006, 0.14, 4), 0x6e4526, M(0, 0.07, -0.13))])),
      cairn: mk(merge([0, 1, 2, 3, 4].map((k) => colored(G.dodeca(0.045 - k * 0.006), W, M(Math.cos(k * 2.3) * 0.04 * (k < 3 ? 1 : 0.3), 0.03 + k * 0.035, Math.sin(k * 2.3) * 0.04 * (k < 3 ? 1 : 0.3)))))),
      obelisk: mk(merge([colored(G.box(0.16, 0.05, 0.16), W, M(0, 0.025, 0)), colored(G.cyl(0.035, 0.05, 0.36, 4), W, M(0, 0.23, 0, 0, Math.PI / 4, 0)), colored(G.cone(0.035, 0.08, 4), 0xf2c94c, M(0, 0.45, 0, 0, Math.PI / 4, 0))]), 120),
      sapling: mk(merge([colored(G.cyl(0.012, 0.016, 0.18, 5), 0x8a5a33, M(0, 0.09, 0)), colored(G.ico(0.09, 0), 0x5cbf4a, M(0, 0.22, 0)), colored(G.sphere(0.02, 5, 4), 0xff9fc0, M(0.05, 0.25, 0.04))])),
      urn: mk(merge([colored(G.lathe([[0.001, 0], [0.04, 0.005], [0.055, 0.04], [0.04, 0.08], [0.025, 0.09], [0.03, 0.1]], 10), W, M(0, 0, 0)), colored(G.cyl(0.03, 0.03, 0.01, 10), 0xf2c94c, M(0, 0.1, 0))])),
      shore: mk(merge([colored(G.cyl(0.03, 0.045, 0.26, 6), 0xbab4aa, M(0, 0.13, 0, 0.05)), colored(G.torus(0.035, 0.008, 4, 10), 0x5fa8d9, M(0, 0.18, 0, Math.PI / 2))])),
      bundle: mk(merge([colored(G.sphere(0.06, 8, 6), 0xf0e6d0, M(0, 0.04, 0, 0, 0, 0, 1.6, 0.6, 0.8)), colored(G.torus(0.04, 0.006, 4, 10), 0xc0503a, M(0, 0.045, 0, 0, Math.PI / 2, 0))])),
    };
    this.fenceGeo = (() => {
      const parts = [];
      for (let k = 0; k <= 6; k++) for (const [x, z] of [[-1.5 + k * 0.5, -1.5], [-1.5 + k * 0.5, 1.5], [-1.5, -1.5 + k * 0.5], [1.5, -1.5 + k * 0.5]]) parts.push(colored(G.box(0.04, 0.16, 0.04), 0x6e4526, M(x, 0.08, z)));
      for (const [x, z, r] of [[0, -1.5, 0], [0, 1.5, 0], [-1.5, 0, Math.PI / 2], [1.5, 0, Math.PI / 2]]) { parts.push(colored(G.box(3, 0.025, 0.025), 0x8a5a33, M(x, 0.12, z, 0, r, 0))); parts.push(colored(G.box(3, 0.025, 0.025), 0x8a5a33, M(x, 0.05, z, 0, r, 0))); }
      parts.push(colored(G.box(0.5, 0.012, 3), 0xc9b48a, M(0, 0.006, 0)));
      return merge(parts);
    })();
    this.sites = new Map(); // structures per settlement
  }

  styleOf(sid) {
    const s = this.sim.settlementById.get(sid);
    const dna = archFor(this.sim, s);
    return { dna, head: dna.windows === 'round' ? 'round' : dna.windows === 'arched' ? 'arched' : 'slab' };
  }

  // fences, mausoleums, pyres and platforms for one settlement
  buildSite(s) {
    const sim = this.sim, w = sim.world, S = this.S;
    const g = new THREE.Group();
    const dna = archFor(sim, s);
    const C = dna.colors;
    const at = (p) => new THREE.Vector3(p.x - S / 2 + 0.5, topY(w.h[w.idx(p.x, p.y)]), p.y - S / 2 + 0.5);
    const mat = toon(0xffffff, { vertexColors: true });
    const fence = (p, tint) => { const m = new THREE.Mesh(this.fenceGeo, mat); m.position.copy(at(p)); m.receiveShadow = true; if (tint) m.scale.set(0.95, 0.8, 0.95); g.add(m); };
    if (s.cemetery) fence(s.cemetery);
    if (s.cemeteryLow) fence(s.cemeteryLow, true);
    const great = sim.graves.some((x) => x.sid === s.id && x.honour === 'great' && x.where === 'honoured');
    if (s.cemetery && great && sim.lv('shelter') >= 2) {
      // a mausoleum in the people's own style
      const top = dna.roof === 'onion' || dna.roof === 'dome' ? new THREE.SphereGeometry(0.28, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2) : G.cone(0.34, 0.3, dna.walls === 'round' ? 12 : 4);
      const parts = [colored(G.box(0.62, 0.06, 0.62), C.stone, M(0, 0.03, 0)), colored(dna.walls === 'round' ? G.cyl(0.24, 0.26, 0.38, 12) : G.box(0.46, 0.38, 0.46), C.stone, M(0, 0.25, 0)),
        colored(top, C.red, M(0, 0.44, 0, 0, dna.walls === 'round' ? 0 : Math.PI / 4, 0)), colored(G.box(0.12, 0.2, 0.03), 0x2a2230, M(0, 0.16, 0.24)),
        ...[[-0.2, 0.25], [0.2, 0.25]].map(([x, z]) => colored(G.cyl(0.025, 0.025, 0.36, 8), C.white, M(x, 0.24, z))), colored(G.sphere(0.03, 6, 4), C.gold, M(0, 0.72, 0))];
      const m = new THREE.Mesh(merge(parts), mat);
      m.castShadow = true;
      m.position.copy(at(s.cemetery)).add(new THREE.Vector3(0, 0, -0.55));
      g.add(m);
    }
    if (s.pyre) {
      const parts = [];
      for (let k = 0; k < 4; k++) parts.push(colored(G.box(0.5, 0.05, 0.06), C.wood, M(0, 0.04 + k * 0.06, (k % 2 ? 0 : 0.1) - 0.05, 0, k % 2 ? Math.PI / 2 : 0, 0)));
      parts.push(colored(G.box(0.34, 0.03, 0.18), 0xf0e6d0, M(0, 0.28, 0)));
      for (let k = 0; k < 6; k++) parts.push(colored(G.dodeca(0.05), C.dstone, M(Math.cos(k) * 0.42, 0.03, Math.sin(k) * 0.42)));
      const m = new THREE.Mesh(merge(parts), mat);
      m.position.copy(at(s.pyre));
      g.add(m);
      const flame = new THREE.Mesh(merge([colored(G.cone(0.22, 0.6, 8), 0xff7a2a, M(0, 0.55, 0)), colored(G.cone(0.13, 0.4, 8), 0xffe066, M(0, 0.48, 0))]), new THREE.MeshBasicMaterial({ vertexColors: true }));
      flame.position.copy(m.position);
      flame.visible = false;
      g.add(flame);
      g.userData.flame = flame;
    }
    if (s.platform) {
      const parts = [];
      for (const [x, z] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) parts.push(colored(G.cyl(0.025, 0.03, 0.8, 5), C.wood, M(x, 0.4, z)));
      parts.push(colored(G.box(0.62, 0.05, 0.62), C.wood, M(0, 0.8, 0)));
      parts.push(colored(G.cyl(0.008, 0.008, 0.5, 4), C.dark, M(0.28, 1.05, 0.28)), colored(G.box(0.12, 0.08, 0.006), C.gold, M(0.34, 1.24, 0.28)));
      const m = new THREE.Mesh(merge(parts), mat);
      m.castShadow = true;
      m.position.copy(at(s.platform));
      g.add(m);
    }
    this.group.add(g);
    return g;
  }

  update(dt, time) {
    const sim = this.sim, w = sim.world, S = this.S;
    // structures (rebuilt when anything about a site changes)
    for (const s of sim.settlements) {
      const key = `${!!s.cemetery}${!!s.cemeteryLow}${!!s.pyre}${!!s.platform}${sim.lv('shelter') >= 2}${sim.graves.some((x) => x.sid === s.id && x.honour === 'great' && x.where === 'honoured')}`;
      let rec = this.sites.get(s.id);
      if (!rec || rec.key !== key) {
        if (rec) this.group.remove(rec.g);
        rec = { key, g: this.buildSite(s) };
        this.sites.set(s.id, rec);
      }
      const flame = rec.g.userData.flame;
      if (flame) {
        const lit = s.pyre && sim.time - (s.pyre.lit || -1e9) < 300;
        flame.visible = lit;
        if (lit) flame.scale.set(1, 0.8 + Math.sin(time * 12) * 0.15, 1);
      }
    }
    for (const [id, rec] of this.sites) if (!sim.settlementById.get(id)) { this.group.remove(rec.g); this.sites.delete(id); }
    // the graves themselves (only rebuilt when the list changes)
    const g = sim.graves;
    if (g.length === this._n && g[g.length - 1] === this._last && sim.year === this._year) return;
    this._n = g.length; this._last = g[g.length - 1]; this._year = sim.year;
    for (const m of Object.values(this.kinds)) m.count = 0;
    const styles = new Map();
    for (let k = 0; k < g.length; k++) {
      const e = g[k];
      const i = w.tileOf(e.x, e.y);
      if (!w.explored[i]) continue;
      let st = styles.get(e.sid);
      if (!st) { st = this.styleOf(e.sid); styles.set(e.sid, st); }
      const rite = e.rite || 'left';
      let kind, size = 1;
      if (rite === 'left' || rite === 'cairn') kind = 'cairn';
      else if (rite === 'burial') kind = e.honour === 'great' ? 'obelisk' : e.where === 'lower' ? 'mound' : st.head;
      else if (rite === 'tree') { kind = 'sapling'; size = Math.min(2.4, 0.7 + (sim.time - e.t) / (3600 * 16)); }
      else if (rite === 'cremation') kind = e.honour === 'great' ? 'obelisk' : 'urn';
      else if (rite === 'sea') kind = 'shore';
      else if (rite === 'sky') kind = 'bundle';
      const mesh = this.kinds[kind];
      if (mesh.count >= mesh.instanceMatrix.count) continue;
      const y = rite === 'sky' ? topY(w.h[i]) + 0.83 : topY(w.h[i]);
      _v.set(e.x - S / 2, y, e.y - S / 2);
      _q.setFromAxisAngle(UP, kind === 'sapling' || kind === 'cairn' ? hash(k) * 6.28 : (hash(k) - 0.5) * 0.25);
      _s.set(size, size, size);
      _m.compose(_v, _q, _s);
      mesh.setMatrixAt(mesh.count, _m);
      // their own stone colour, mossing over with age
      const age = Math.min(1, (sim.time - e.t) / (3600 * 4 * 60));
      const tint = { urn: st.dna.colors.gold, obelisk: st.dna.colors.white, slab: st.dna.colors.stone, round: st.dna.colors.stone, arched: st.dna.colors.stone, cairn: st.dna.colors.stone }[kind];
      _c.setHex(tint ?? 0xffffff).lerp(MOSS, tint ? age * 0.6 : 0);
      mesh.setColorAt(mesh.count, _c);
      mesh.count++;
    }
    for (const m of Object.values(this.kinds)) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
}
