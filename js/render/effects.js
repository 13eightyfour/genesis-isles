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

  update(dt, time) {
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
