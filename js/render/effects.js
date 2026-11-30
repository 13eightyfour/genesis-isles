// Little bits of life: chimney smoke, birth sparkles, rocket launches.
import * as THREE from 'three';
import { toon, colored, merge, M, glowTexture } from './toon.js';
import { rocketParts } from './buildings.js';
import { topY } from './terrain.js';

export class Effects {
  constructor(scene, sim, buildings) {
    this.scene = scene;
    this.sim = sim;
    this.buildings = buildings;
    this.S = sim.world.size;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.puffTex = glowTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)');
    this.sparkTex = glowTexture('rgba(255,240,170,1)', 'rgba(255,200,80,0)');
    this.parts = [];
    this.rockets = [];
    this.rocketGeo = merge(rocketParts(0, 0, 0, 1.4));
    this.rocketMat = toon(0xffffff, { vertexColors: true });
    this.flameGeo = merge([colored(new THREE.ConeGeometry(0.1, 0.5, 8), 0xffb347, M(0, -0.25, 0, Math.PI)), colored(new THREE.ConeGeometry(0.05, 0.3, 8), 0xfff2a8, M(0, -0.15, 0, Math.PI))]);
    this.flameMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.smokeT = 0;
  }

  spawn(tex, x, y, z, opts) {
    if (this.parts.length > 260) return;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: opts.opacity ?? 0.8, color: opts.color ?? 0xffffff,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    const sp = new THREE.Sprite(mat);
    sp.position.set(x, y, z);
    sp.scale.setScalar(opts.size ?? 0.3);
    this.group.add(sp);
    this.parts.push({ sp, vx: opts.vx ?? 0, vy: opts.vy ?? 0.3, vz: opts.vz ?? 0, life: opts.life ?? 2, max: opts.life ?? 2, grow: opts.grow ?? 0.3, op: opts.opacity ?? 0.8 });
  }

  handle(ev) {
    const S = this.S, w = this.sim.world;
    if (ev.type === 'birth') {
      const y = topY(w.h[w.tileOf(ev.x, ev.y)]);
      for (let k = 0; k < 10; k++) this.spawn(this.sparkTex, ev.x - S / 2, y + 0.4, ev.y - S / 2, { vx: (Math.random() - 0.5) * 0.8, vy: 0.4 + Math.random() * 0.6, vz: (Math.random() - 0.5) * 0.8, size: 0.14, life: 1.2, additive: true, grow: -0.05, opacity: 1 });
    } else if (ev.type === 'death') {
      const y = topY(w.h[w.tileOf(ev.x, ev.y)]);
      this.spawn(this.puffTex, ev.x - S / 2, y + 0.3, ev.y - S / 2, { vy: 0.35, size: 0.35, life: 2.5, opacity: 0.6, color: 0xcfd8ff });
    } else if (ev.type === 'searaft') {
      // a raft of flowers drifting out from the shore, a little lantern at its prow
      const i = w.tileOf(ev.x, ev.y);
      let dx = 0, dz = 0;
      for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!w.isLand(Math.floor(ev.x) + ox, Math.floor(ev.y) + oy)) { dx = ox; dz = oy; break; }
      const raft = new THREE.Mesh(merge([colored(new THREE.BoxGeometry(0.22, 0.04, 0.4), 0x9b6a3c, M(0, 0.02, 0)), colored(new THREE.BoxGeometry(0.14, 0.04, 0.26), 0xf0e6d0, M(0, 0.06, 0)),
        ...[0, 1, 2, 3, 4, 5].map((k) => colored(new THREE.SphereGeometry(0.025, 6, 4), [0xff8fb8, 0xfff07a, 0xb79cff][k % 3], M(Math.cos(k) * 0.08, 0.08, Math.sin(k * 1.3) * 0.15))),
        colored(new THREE.SphereGeometry(0.03, 6, 4), 0xffd77a, M(0, 0.1, 0.18))]), new THREE.MeshToonMaterial({ vertexColors: true }));
      raft.position.set(ev.x - S / 2 + dx * 0.5, 0.16, ev.y - S / 2 + dz * 0.5);
      raft.rotation.y = Math.atan2(dx, dz);
      this.group.add(raft);
      (this.rafts ||= []).push({ raft, dx, dz, t: 0 });
      void i;
    } else if (ev.type === 'pyre') {
      const i = w.tileOf(ev.x, ev.y);
      for (let k = 0; k < 14; k++) this.spawn(this.sparkTex, ev.x - S / 2 + (Math.random() - 0.5) * 0.3, topY(w.h[i]) + 0.5, ev.y - S / 2 + (Math.random() - 0.5) * 0.3, { vy: 0.6 + Math.random() * 0.5, vx: (Math.random() - 0.5) * 0.3, size: 0.12, life: 2, additive: true, grow: -0.1, opacity: 1 });
    } else if (ev.type === 'launch') {
      const y = topY(w.h[w.idx(ev.x, ev.y)]) + 0.1;
      const grp = new THREE.Group();
      grp.add(new THREE.Mesh(this.rocketGeo, this.rocketMat));
      const fl = new THREE.Mesh(this.flameGeo, this.flameMat);
      grp.add(fl);
      grp.position.set(ev.x - S / 2 + 0.5, y + 0.12, ev.y - S / 2 + 0.5);
      if (ev.kind === 'satellite' || ev.kind === 'probe') grp.scale.setScalar(0.8);
      if (ev.kind === 'colony') grp.scale.setScalar(1.6);
      this.group.add(grp);
      this.rockets.push({ grp, fl, v: 0, t: 0 });
    }
  }

  // festival bunting and lanterns around a settlement's heart
  decor(s) {
    const w = this.sim.world, S = this.S;
    const fire = this.sim.buildings.find((b) => b.type === 'campfire' && b.settlementId === s.id);
    const cx = (fire ? fire.x : s.x), cy = (fire ? fire.y : s.y);
    const y0 = topY(w.h[w.idx(cx, cy)]);
    const parts = [];
    const n = 6, r = 1.6;
    const cols = [0xff6b8b, 0xffd65a, 0x6bd0ff, 0x9bff7a, 0xc89bff, 0xffa65a];
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2;
      const x0 = Math.cos(a0) * r, z0 = Math.sin(a0) * r, x1 = Math.cos(a1) * r, z1 = Math.sin(a1) * r;
      parts.push(colored(new THREE.CylinderGeometry(0.015, 0.015, 0.7, 5), 0x8a5a33, M(x0, 0.35, z0)));
      for (let f = 1; f < 6; f++) {
        const t = f / 6, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, sag = Math.sin(t * Math.PI) * 0.12;
        parts.push(colored(new THREE.ConeGeometry(0.035, 0.07, 3), cols[(k + f) % cols.length], M(x, 0.66 - sag, z, Math.PI, Math.atan2(x1 - x0, z1 - z0), 0)));
      }
      parts.push(colored(new THREE.SphereGeometry(0.05, 8, 6), 0xffe9a0, M(x0, 0.74, z0)));
    }
    const mesh = new THREE.Mesh(merge(parts), new THREE.MeshToonMaterial({ vertexColors: true, emissive: 0x332211 }));
    mesh.position.set(cx - S / 2 + 0.5, y0, cy - S / 2 + 0.5);
    return mesh;
  }

  society(dt, time) {
    const sim = this.sim, S = this.S, w = sim.world;
    this.festDecor ||= new Map();
    for (const s of sim.settlements) {
      const on = !!s.activeFestival;
      let d = this.festDecor.get(s.id);
      if (on && !d) { d = this.decor(s); this.group.add(d); this.festDecor.set(s.id, d); }
      else if (!on && d) { this.group.remove(d); d.geometry.dispose(); this.festDecor.delete(s.id); d = null; }
      if (d && Math.random() < dt * 6) {
        const p = d.position;
        this.spawn(this.sparkTex, p.x + (Math.random() - 0.5) * 3, p.y + 0.9, p.z + (Math.random() - 0.5) * 3, { vy: -0.3, vx: (Math.random() - 0.5) * 0.4, size: 0.09, life: 2.2, grow: 0, additive: true, opacity: 1, color: [0xff6b8b, 0xffd65a, 0x6bd0ff, 0x9bff7a][Math.floor(Math.random() * 4)] });
      }
      // smog over polluted towns
      const pol = s.pollution || 0;
      if (pol > 0.15 && Math.random() < dt * pol * 4) {
        const y0 = topY(w.h[w.idx(s.x, s.y)]);
        this.spawn(this.puffTex, s.x - S / 2 + (Math.random() - 0.5) * 8, y0 + 1.2 + Math.random(), s.y - S / 2 + (Math.random() - 0.5) * 8, { vy: 0.05, vx: 0.1, size: 1.4 + pol * 2, grow: 0.15, life: 6, opacity: 0.25 + pol * 0.35, color: 0x8a8478 });
      }
    }
    for (const [id, d] of this.festDecor) if (!sim.settlementById.get(id)) { this.group.remove(d); this.festDecor.delete(id); }
    // dust over battles
    for (const a of sim.agents) {
      if (!(a.action && a.action.type === 'skirmish' && a.action.phase === 'work') || Math.random() > dt * 1.5) continue;
      const y0 = topY(w.h[w.tileOf(a.x, a.y)]);
      this.spawn(this.puffTex, a.x - S / 2 + (Math.random() - 0.5) * 0.4, y0 + 0.1, a.y - S / 2 + (Math.random() - 0.5) * 0.4, { vy: 0.2, vx: (Math.random() - 0.5) * 0.3, size: 0.35, grow: 0.5, life: 1.6, opacity: 0.5, color: 0xd8c6a0 });
    }
  }

  update(dt, time) {
    this.society(dt, time);
    for (let k = (this.rafts || []).length - 1; k >= 0; k--) {
      const r = this.rafts[k];
      r.t += dt;
      r.raft.position.x += r.dx * dt * 0.12; r.raft.position.z += r.dz * dt * 0.12;
      r.raft.position.y = 0.16 + Math.sin(time * 2) * 0.015;
      r.raft.rotation.z = Math.sin(time * 1.3) * 0.08;
      if (r.t > 40) { this.group.remove(r.raft); r.raft.geometry.dispose(); this.rafts.splice(k, 1); }
    }
    // chimney smoke
    this.smokeT -= dt;
    if (this.smokeT <= 0) {
      this.smokeT = 0.35;
      for (const [b, dx, dy, dz] of this.buildings.chimneys()) {
        if (Math.random() > 0.5) continue;
        const rec = this.buildings.meshes.get(b.id);
        if (!rec) continue;
        rec.inner.updateWorldMatrix(true, false);
        const p = rec.inner.localToWorld(new THREE.Vector3(dx, dy, dz));
        this.spawn(this.puffTex, p.x, p.y, p.z, { vy: 0.35, vx: 0.08, size: 0.18, grow: 0.35, life: 3, opacity: 0.55, color: b.type === 'factory' ? 0xb0b0b8 : 0xf0f0f0 });
      }
    }
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) { this.group.remove(p.sp); p.sp.material.dispose(); this.parts.splice(i, 1); continue; }
      p.sp.position.x += p.vx * dt; p.sp.position.y += p.vy * dt; p.sp.position.z += p.vz * dt;
      p.sp.scale.multiplyScalar(1 + p.grow * dt);
      p.sp.material.opacity = p.op * (p.life / p.max);
    }
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.t += dt;
      if (r.t > 1.2) { r.v += dt * 1.6; r.grp.position.y += r.v * dt; }
      r.fl.scale.set(1, 0.8 + Math.sin(time * 40) * 0.25 + Math.min(1, r.t), 1);
      if (Math.random() < 0.7) {
        const p = r.grp.position;
        this.spawn(this.puffTex, p.x + (Math.random() - 0.5) * 0.2, p.y - 0.1, p.z + (Math.random() - 0.5) * 0.2, { vy: -0.1, vx: (Math.random() - 0.5) * 0.6, vz: (Math.random() - 0.5) * 0.6, size: 0.35, grow: 0.6, life: 3, opacity: 0.7 });
      }
      if (r.grp.position.y > 40) { this.group.remove(r.grp); this.rockets.splice(i, 1); }
    }
  }
}
