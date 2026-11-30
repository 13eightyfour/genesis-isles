// Ambient whimsy: drifting clouds, butterflies by day, fireflies at night.
// Purely decorative — nothing here reads or changes the simulation's state
// except to know where land is.
import * as THREE from 'three';
import { toon, colored, merge, M, G, glowTexture } from './toon.js';
import { topY } from './terrain.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const BUTTERFLIES = 28, FIREFLIES = 70, CLOUDS = 9;

export class Ambient {
  constructor(scene, sim) {
    this.sim = sim;
    this.S = sim.world.size;
    this.group = new THREE.Group();
    scene.add(this.group);

    // clouds: soft puffs high above, fading out when you zoom in close
    this.cloudMat = toon(0xffffff, { transparent: true, opacity: 0.55, depthWrite: false });
    this.clouds = [];
    for (let k = 0; k < CLOUDS; k++) {
      const puffs = [];
      const n = 4 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) puffs.push(colored(G.sphere(0.8 + Math.random() * 0.9, 10, 8), 0xffffff, M((i - n / 2) * 0.9, Math.random() * 0.4, (Math.random() - 0.5) * 0.8)));
      const mesh = new THREE.Mesh(merge(puffs), this.cloudMat);
      mesh.position.set((Math.random() - 0.5) * this.S * 1.4, 8 + Math.random() * 3, (Math.random() - 0.5) * this.S * 1.4);
      mesh.scale.setScalar(0.8 + Math.random() * 0.8);
      mesh.userData.speed = 0.25 + Math.random() * 0.35;
      this.group.add(mesh);
      this.clouds.push(mesh);
    }

    // butterflies: two flapping wings each
    const wing = (side) => merge([colored(G.sphere(1, 8, 6), 0xffffff, M(side * 0.05, 0, 0.015, 0, 0, 0, 0.05, 0.004, 0.04)), colored(G.sphere(1, 8, 6), 0xffffff, M(side * 0.04, 0, -0.03, 0, 0, 0, 0.035, 0.004, 0.028))]);
    const wmat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    this.wingL = new THREE.InstancedMesh(wing(1), wmat, BUTTERFLIES);
    this.wingR = new THREE.InstancedMesh(wing(-1), wmat, BUTTERFLIES);
    this.wingL.frustumCulled = this.wingR.frustumCulled = false;
    this.group.add(this.wingL, this.wingR);
    const hues = [0xffb3d1, 0xfff07a, 0xb79cff, 0x8fd3ff, 0xffc58a, 0xffffff];
    this.flies = Array.from({ length: BUTTERFLIES }, (_, k) => ({ hx: 0, hz: 0, ph: Math.random() * 10, r: 0.6 + Math.random() * 1.2, set: false }));
    this.flies.forEach((f, k) => { this.wingL.setColorAt(k, _c.setHex(hues[k % hues.length])); this.wingR.setColorAt(k, _c); });

    // fireflies
    const geo = new THREE.BufferGeometry();
    this.ffPos = new Float32Array(FIREFLIES * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(this.ffPos, 3));
    this.ffMat = new THREE.PointsMaterial({ size: 0.22, map: glowTexture('rgba(230,255,150,1)', 'rgba(180,255,80,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
    this.fireflies = new THREE.Points(geo, this.ffMat);
    this.fireflies.frustumCulled = false;
    this.group.add(this.fireflies);
    this.ff = Array.from({ length: FIREFLIES }, () => ({ hx: 0, hz: 0, ph: Math.random() * 10, set: false }));
  }

  // somewhere on explored land near the view
  spot(target, radius) {
    const w = this.sim.world, S = this.S;
    for (let t = 0; t < 12; t++) {
      const x = target.x + S / 2 + (Math.random() - 0.5) * radius * 2, z = target.z + S / 2 + (Math.random() - 0.5) * radius * 2;
      const i = w.tileOf(x, z);
      if (w.isLandI(i) && w.explored[i] && w.h[i] < 8) return [x - S / 2, z - S / 2, topY(w.h[i])];
    }
    return null;
  }

  update(dt, time, target, night, viewH) {
    const S = this.S;
    // clouds
    this.cloudMat.opacity = Math.max(0, Math.min(0.55, (viewH - 8) / 20)) * (1 - night * 0.4);
    this.cloudMat.color.setRGB(1 - night * 0.55, 1 - night * 0.5, 1 - night * 0.3);
    for (const c of this.clouds) {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > S * 0.8) c.position.x = -S * 0.8;
    }
    // butterflies by day
    const day = 1 - night;
    const radius = Math.min(14, viewH * 0.7);
    let n = 0;
    if (day > 0.3) {
      for (let k = 0; k < BUTTERFLIES; k++) {
        const f = this.flies[k];
        if (!f.set || Math.abs(f.hx - target.x) > radius * 1.4 || Math.abs(f.hz - target.z) > radius * 1.4) {
          const s = this.spot(target, radius);
          if (!s) continue;
          [f.hx, f.hz, f.hy] = s; f.set = true;
        }
        const t = time * 0.6 + f.ph;
        const x = f.hx + Math.sin(t * 0.9) * f.r, z = f.hz + Math.cos(t * 0.7) * f.r * 0.8;
        const y = f.hy + 0.35 + Math.sin(t * 3.1) * 0.12;
        const heading = Math.atan2(Math.cos(t * 0.9) * 0.9, -Math.sin(t * 0.7) * 0.7);
        const flap = Math.sin(time * 22 + f.ph) * 0.9;
        for (const [mesh, sgn] of [[this.wingL, 1], [this.wingR, -1]]) {
          _e.set(0, heading, sgn * flap);
          _q.setFromEuler(_e);
          _v.set(x, y, z); _s.set(0.9, 0.9, 0.9);
          _m.compose(_v, _q, _s);
          mesh.setMatrixAt(n, _m);
        }
        n++;
      }
    }
    this.wingL.count = this.wingR.count = n;
    this.wingL.instanceMatrix.needsUpdate = this.wingR.instanceMatrix.needsUpdate = true;
    if (this.wingL.instanceColor) this.wingL.instanceColor.needsUpdate = this.wingR.instanceColor.needsUpdate = true;
    // fireflies by night
    this.ffMat.opacity = Math.max(0, night - 0.3) * 1.3;
    if (this.ffMat.opacity > 0) {
      for (let k = 0; k < FIREFLIES; k++) {
        const f = this.ff[k];
        if (!f.set || Math.abs(f.hx - target.x) > radius * 1.4 || Math.abs(f.hz - target.z) > radius * 1.4) {
          const s = this.spot(target, radius);
          if (!s) continue;
          [f.hx, f.hz, f.hy] = s; f.set = true;
        }
        const t = time * 0.4 + f.ph;
        this.ffPos[k * 3] = f.hx + Math.sin(t * 1.3) * 0.6;
        this.ffPos[k * 3 + 1] = f.hy + 0.25 + Math.sin(t * 2.1) * 0.2 + (Math.sin(time * 3 + f.ph * 5) > 0.6 ? 0 : -100);
        this.ffPos[k * 3 + 2] = f.hz + Math.cos(t * 1.1) * 0.6;
      }
      this.fireflies.geometry.attributes.position.needsUpdate = true;
    }
  }
}
