// Scene orchestration: isometric orthographic camera, day/night lighting,
// controls, picking, and switching between the world and the star map.
import * as THREE from 'three';
import { Terrain } from './terrain.js';
import { Entities } from './entities.js';
import { Buildings } from './buildings.js';
import { Effects } from './effects.js';
import { UniverseView } from './universe.js';
import { Ambient } from './ambient.js';
import { Graves } from './graves.js';

const ELEV = THREE.MathUtils.degToRad(38);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const C = (h) => new THREE.Color(h);
const SKY = { day: C(0x8fd3ef), dusk: C(0xf2a46b), night: C(0x0c1330) };

export class Renderer {
  constructor(container, sim) {
    this.container = container;
    this.gl = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.gl.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFSoftShadowMap;
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.gl.domElement);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 500);
    this.viewH = 11;
    this.yaw = Math.PI / 4;
    this.yawTarget = this.yaw;
    this.target = new THREE.Vector3();
    this.time = 0;
    this.mode = 'world';
    this.followId = 0;
    this.selectedId = 0;
    this.listeners = {};
    this.lightCol = new THREE.Color(1, 1, 1);
    this.setSim(sim);
    this.bindControls();
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
  emit(ev, ...a) { (this.listeners[ev] || []).forEach((f) => f(...a)); }

  setSim(sim, keepCamera = false) {
    if (this.scene) this.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    const wasUniverse = this.mode === 'universe';
    this.sim = sim;
    this.scene = new THREE.Scene();
    this.hemi = new THREE.HemisphereLight(0xdff3ff, 0x6a8a4a, 0.9);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -55; sc.right = sc.top = 55; sc.near = 1; sc.far = 220;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);
    this.terrain = new Terrain(this.scene, sim);
    this.entities = new Entities(this.scene, sim);
    this.buildings = new Buildings(this.scene, sim);
    this.effects = new Effects(this.scene, sim, this.buildings);
    this.ambient = new Ambient(this.scene, sim);
    this.graves = new Graves(this.scene, sim);
    this.universe = null;
    if (wasUniverse && keepCamera) this.setMode('universe');
    const s = sim.settlements[0];
    if (s && !keepCamera) this.target.set(s.x - sim.world.size / 2 + 0.5, 0, s.y - sim.world.size / 2 + 0.5);
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.gl.setSize(w, h);
    this.aspect = w / h;
    this.updateCamera();
    if (this.universe) this.universe.resize(w, h);
  }

  updateCamera() {
    const h = this.viewH, w = h * this.aspect;
    Object.assign(this.camera, { left: -w / 2, right: w / 2, top: h / 2, bottom: -h / 2 });
    this.camera.updateProjectionMatrix();
    const d = 120;
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * Math.cos(ELEV) * d,
      this.target.y + Math.sin(ELEV) * d,
      this.target.z + Math.cos(this.yaw) * Math.cos(ELEV) * d);
    this.camera.lookAt(this.target);
  }

  rotate(dir) { this.yawTarget += dir * Math.PI / 2; }
  zoomBy(f) { this.viewH = Math.max(6, Math.min(90, this.viewH * f)); this.updateCamera(); }
  focus(x, y, follow = 0) {
    const S = this.sim.world.size;
    this.flyTo = new THREE.Vector3(x - S / 2, 0, y - S / 2);
    this.followId = follow;
  }

  setMode(m) {
    this.mode = m;
    if (m === 'universe' && !this.universe) {
      this.universe = new UniverseView(this.gl, this.sim);
      this.universe.resize(this.container.clientWidth, this.container.clientHeight);
    }
  }

  bindControls() {
    const el = this.gl.domElement;
    let down = null, moved = false;
    const pointers = new Map();
    let pinch = 0;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      down = { x: e.clientX, y: e.clientY, b: e.button };
      moved = false;
      if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); }
    });
    el.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) { this.hover = [e.clientX, e.clientY]; return; }
      const prev = pointers.get(e.pointerId);
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) { if (this.mode === 'world') this.zoomBy(pinch / d); else this.universe.zoom(pinch / d); }
        pinch = d; moved = true;
        return;
      }
      const dx = e.clientX - prev[0], dy = e.clientY - prev[1];
      if (Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) > 5) moved = true;
      if (!moved) return;
      if (this.mode === 'universe') { this.universe.rotate(dx, dy); return; }
      if (down.b === 2) { this.yawTarget -= dx * 0.006; this.yaw = this.yawTarget; this.updateCamera(); return; }
      const k = this.viewH / this.container.clientHeight;
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      this.target.addScaledVector(right, -dx * k).addScaledVector(fwd, dy * k / Math.sin(ELEV));
      this.clampTarget();
      this.followId = 0; this.flyTo = null;
      this.updateCamera();
    });
    const up = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = 0;
      if (down && !moved && e.button === 0) this.click(e.clientX, e.clientY);
      if (pointers.size === 0) down = null;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const f = Math.exp(e.deltaY * 0.0012);
      if (this.mode === 'world') this.zoomBy(f); else this.universe.zoom(f);
    }, { passive: false });
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.key === 'q' || e.key === 'Q') this.rotate(-1);
      if (e.key === 'e' || e.key === 'E') this.rotate(1);
      const k = this.viewH * 0.06;
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      if (e.key === 'w' || e.key === 'ArrowUp') this.target.addScaledVector(fwd, k);
      if (e.key === 's' || e.key === 'ArrowDown') this.target.addScaledVector(fwd, -k);
      if (e.key === 'a' || e.key === 'ArrowLeft') this.target.addScaledVector(right, -k);
      if (e.key === 'd' || e.key === 'ArrowRight') this.target.addScaledVector(right, k);
      if (e.key === '+' || e.key === '=') this.zoomBy(0.85);
      if (e.key === '-' || e.key === '_') this.zoomBy(1.18);
      this.clampTarget();
      this.updateCamera();
    });
  }

  clampTarget() {
    const h = this.sim.world.size / 2 + 4;
    this.target.x = Math.max(-h, Math.min(h, this.target.x));
    this.target.z = Math.max(-h, Math.min(h, this.target.z));
  }

  ndc(cx, cy) {
    const r = this.gl.domElement.getBoundingClientRect();
    return new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  }

  click(cx, cy) {
    if (this.mode === 'universe') { const s = this.universe.pick(this.ndc(cx, cy)); this.emit('pickStar', s); return; }
    const hit = this.pick(cx, cy);
    this.emit('pick', hit);
  }

  pick(cx, cy) {
    const rc = new THREE.Raycaster();
    rc.setFromCamera(this.ndc(cx, cy), this.camera);
    const e = this.entities;
    const hits = rc.intersectObjects([e.body, e.head], false);
    if (hits.length) { const a = e.agentAt(hits[0].instanceId); if (a) return { type: 'agent', agent: a }; }
    // generous agent picking: nearest agent to the ray near the ground hit
    const bh = rc.intersectObjects(this.buildings.group.children, true).filter((h) => !h.object.userData.skipPick && h.object.userData.bid);
    const th = rc.intersectObject(this.terrain.caps, false);
    const ground = th[0]?.point;
    if (ground) {
      const S = this.sim.world.size;
      let best = null, bd = 0.45 * 0.45 * (this.viewH / 24);
      for (const a of this.sim.agents) {
        const d = (a.x - S / 2 - ground.x) ** 2 + (a.y - S / 2 - ground.z) ** 2;
        if (d < bd) { bd = d; best = a; }
      }
      if (best) return { type: 'agent', agent: best };
    }
    if (bh.length) { const b = this.sim.buildingById.get(bh[0].object.userData.bid); if (b) return { type: 'building', building: b }; }
    if (th.length) return { type: 'tile', tile: this.terrain.tileFromInstance(th[0].instanceId) };
    return null;
  }

  project(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return [(v.x + 1) / 2 * this.container.clientWidth, (1 - v.y) / 2 * this.container.clientHeight, v.z];
  }
  worldToScreen(ax, ay, h) { const S = this.sim.world.size; return this.project(ax - S / 2, h, ay - S / 2); }

  lighting() {
    const tod = this.sim.tod;
    const ang = (tod - 0.25) * Math.PI * 2;
    const elev = Math.sin(ang);
    const day = smooth(-0.12, 0.25, elev);
    const dusk = Math.max(0, 1 - Math.abs(elev) / 0.3) * (elev > -0.2 ? 1 : 0);
    this.night = 1 - day;
    const sunDir = new THREE.Vector3(Math.cos(ang) * 0.8, Math.max(0.25, elev), 0.45).normalize();
    if (elev < 0) sunDir.set(-Math.cos(ang) * 0.6, 0.7, -0.3).normalize(); // moon
    this.sun.position.copy(this.target).addScaledVector(sunDir, 90);
    this.sun.target.position.copy(this.target);
    const sunCol = new THREE.Color(1, 0.97, 0.9).lerp(new THREE.Color(1, 0.62, 0.38), dusk * 0.8);
    if (elev < 0) sunCol.set(0.55, 0.65, 1.0);
    this.sun.color.copy(sunCol);
    this.sun.intensity = elev > 0 ? 0.6 + day * 1.2 : 0.35;
    this.hemi.intensity = 0.35 + day * 0.6;
    this.hemi.color.setRGB(0.75 + day * 0.15, 0.8 + day * 0.15, 0.95);
    const bg = SKY.night.clone().lerp(SKY.day, day).lerp(SKY.dusk, dusk * 0.45);
    this.gl.setClearColor(bg);
    this.lightCol.setRGB(0.32 + day * 0.68, 0.38 + day * 0.62, 0.62 + day * 0.38).lerp(new THREE.Color(1, 0.75, 0.6), dusk * 0.35);
    this.bg = bg;
  }

  update(dt) {
    this.time += dt;
    if (this.mode === 'universe') { this.universe.update(this.time); this.universe.render(); return; }
    // camera motion
    if (Math.abs(this.yawTarget - this.yaw) > 1e-4) { this.yaw += (this.yawTarget - this.yaw) * Math.min(1, dt * 8); }
    if (this.followId) {
      const a = this.sim.agentById.get(this.followId);
      if (a) { const S = this.sim.world.size; this.flyTo = new THREE.Vector3((a._rx ?? a.x) - S / 2, 0, (a._ry ?? a.y) - S / 2); } else this.followId = 0;
    }
    if (this.flyTo) {
      this.target.lerp(this.flyTo, Math.min(1, dt * (this.followId ? 6 : 3)));
      if (!this.followId && this.target.distanceTo(this.flyTo) < 0.05) this.flyTo = null;
    }
    this.updateCamera();
    this.lighting();
    for (const ev of this.sim.events) this.effects.handle(ev);
    this.sim.events.length = 0;
    this.terrain.update(dt, this.lightCol);
    this.entities.update(dt, this.time, this.selectedId, this.alpha ?? 1, this.camera, this.viewH < 22);
    this.buildings.update(dt, this.time, this.night);
    this.effects.update(dt, this.time);
    this.ambient.update(dt, this.time, this.target, this.night, this.viewH);
    this.graves.update(dt, this.time);
    this.gl.render(this.scene, this.camera);
  }
}
