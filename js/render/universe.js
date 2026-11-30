// The star map: a separate scene showing only what this civilisation has seen.
import * as THREE from 'three';
import { glowTexture } from './toon.js';
import { CRADLE_WORLDS, cradleWorld } from '../sim/cradle.js';

export class UniverseView {
  constructor(renderer, sim) {
    this.renderer = renderer;
    this.sim = sim;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070816);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 2000);
    this.yaw = 0.6; this.pitch = 0.75; this.dist = 70;
    this.target = new THREE.Vector3();
    const u = sim.space;
    const N = u.stars.length;
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(N * 3);
    this.col = new Float32Array(N * 3);
    this.size = new Float32Array(N);
    u.stars.forEach((s, i) => { this.pos[i * 3] = s.x; this.pos[i * 3 + 1] = s.y; this.pos[i * 3 + 2] = s.z; });
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    const tex = glowTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)');
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, scale: { value: 1 } },
      vertexShader: `attribute float size; attribute vec3 color; varying vec3 vC; uniform float scale;
        void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * scale * (300.0 / -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec3 vC; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC, 1.0) * t; }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.scene.add(this.points);
    // faint galactic haze: the shape they cannot yet resolve
    const hazeN = 3000, hp = new Float32Array(hazeN * 3), hc = new Float32Array(hazeN * 3), hs = new Float32Array(hazeN);
    for (let k = 0; k < hazeN; k++) {
      const arm = k % 3, t = Math.pow(Math.random(), 0.7) * 5.4;
      const r = 4 + t * 13 + (Math.random() - 0.5) * 8, a = t * 0.9 + arm * 2.094 + (Math.random() - 0.5) * 0.6;
      hp[k * 3] = Math.cos(a) * r; hp[k * 3 + 1] = (Math.random() - 0.5) * 2.5; hp[k * 3 + 2] = Math.sin(a) * r;
      hc[k * 3] = 0.25; hc[k * 3 + 1] = 0.22; hc[k * 3 + 2] = 0.4; hs[k] = 3 + Math.random() * 4;
    }
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.BufferAttribute(hp, 3));
    hg.setAttribute('color', new THREE.BufferAttribute(hc, 3));
    hg.setAttribute('size', new THREE.BufferAttribute(hs, 1));
    this.haze = new THREE.Points(hg, this.mat);
    this.scene.add(this.haze);
    // ships
    this.shipGeo = new THREE.BufferGeometry();
    this.shipPos = new Float32Array(600 * 3);
    this.shipCol = new Float32Array(600 * 3);
    this.shipSize = new Float32Array(600).fill(5);
    this.shipGeo.setAttribute('position', new THREE.BufferAttribute(this.shipPos, 3));
    this.shipGeo.setAttribute('color', new THREE.BufferAttribute(this.shipCol, 3));
    this.shipGeo.setAttribute('size', new THREE.BufferAttribute(this.shipSize, 1));
    this.ships = new THREE.Points(this.shipGeo, this.mat);
    this.scene.add(this.ships);
    // colony links
    this.lineGeo = new THREE.BufferGeometry();
    this.linePos = new Float32Array(1200 * 3);
    this.lineGeo.setAttribute('position', new THREE.BufferAttribute(this.linePos, 3));
    this.lines = new THREE.LineSegments(this.lineGeo, new THREE.LineBasicMaterial({ color: 0x4fe3a0, transparent: true, opacity: 0.35 }));
    this.scene.add(this.lines);
    const h = u.stars[u.home];
    this.target.set(h.x, h.y, h.z);
    this.homeRing = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.45, 32), new THREE.MeshBasicMaterial({ color: 0xffd36b, side: THREE.DoubleSide, transparent: true, opacity: 0.8 }));
    this.homeRing.position.copy(this.target);
    this.homeRing.rotation.x = -Math.PI / 2;
    this.scene.add(this.homeRing);
    // the Cradle: our sun's worlds, visible when zoomed in on home
    this.cradle = new THREE.Group();
    this.cradle.position.copy(this.target);
    this.planetDots = [];
    for (let j = 0; j < CRADLE_WORLDS; j++) {
      const r = cradleWorld(j).orbit * 2.2;
      const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.012, r + 0.012, 64), new THREE.MeshBasicMaterial({ color: 0x6f7fb0, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      this.cradle.add(ring);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      dot.userData = { r, phase: j * 2.4 };
      this.cradle.add(dot);
      this.planetDots.push(dot);
    }
    this.scene.add(this.cradle);
    this.raycaster = new THREE.Raycaster();
    this.raycaster.params.Points.threshold = 1.2;
  }

  resize(w, h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.mat.uniforms.scale.value = h / 900; }

  rotate(dx, dy) { this.yaw -= dx * 0.005; this.pitch = Math.max(0.05, Math.min(1.5, this.pitch + dy * 0.005)); }
  zoom(f) { this.dist = Math.max(8, Math.min(220, this.dist * f)); }

  update(time) {
    const u = this.sim.space;
    const c = new THREE.Color();
    u.stars.forEach((s, i) => {
      if (!s.discovered) { this.size[i] = 0; return; }
      c.setHex(s.color);
      let sz = 6 + s.size * 6;
      if (s.colonized) { c.lerp(new THREE.Color(0x5cffb0), 0.6); sz *= 1.6; }
      else if (s.visited) c.lerp(new THREE.Color(0x9fd0ff), 0.3);
      if (i === u.home) { c.setHex(0xffd36b); sz = 22 + Math.sin(time * 3) * 3; }
      this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
      this.size[i] = sz;
    });
    this.points.geometry.attributes.color.needsUpdate = true;
    this.points.geometry.attributes.size.needsUpdate = true;
    let n = 0;
    for (const sh of u.ships) {
      if (n >= 600) break;
      const a = u.stars[sh.from], b = u.stars[sh.to];
      const t = Math.min(1, sh.progress);
      this.shipPos[n * 3] = a.x + (b.x - a.x) * t; this.shipPos[n * 3 + 1] = a.y + (b.y - a.y) * t; this.shipPos[n * 3 + 2] = a.z + (b.z - a.z) * t;
      c.setHex(sh.kind === 'colony' ? 0x7dffc4 : 0xffffff);
      this.shipCol[n * 3] = c.r; this.shipCol[n * 3 + 1] = c.g; this.shipCol[n * 3 + 2] = c.b;
      n++;
    }
    this.shipGeo.setDrawRange(0, n);
    this.shipGeo.attributes.position.needsUpdate = true;
    this.shipGeo.attributes.color.needsUpdate = true;
    let l = 0;
    for (const s of u.stars) {
      if (!s.colonized || s.from === undefined || l >= 1190) continue;
      const a = u.stars[s.from];
      this.linePos.set([a.x, a.y, a.z, s.x, s.y, s.z], l * 3);
      l += 2;
    }
    this.lineGeo.setDrawRange(0, l);
    this.lineGeo.attributes.position.needsUpdate = true;
    this.homeRing.rotation.z = time * 0.3;
    const sim = this.sim;
    this.planetDots.forEach((d, j) => {
      const a = d.userData.phase + time * (0.25 / (1 + j * 0.4));
      d.position.set(Math.cos(a) * d.userData.r, 0, Math.sin(a) * d.userData.r);
      const k = sim.contacts.known[j];
      d.material.color.setHex(j === sim.planet ? 0xffd36b : k?.stage >= 3 ? 0x5cffb0 : k?.stage >= 1 ? 0x9fd0ff : 0x8890a8);
      d.scale.setScalar(j === sim.planet ? 1.6 : 1);
    });
    this.cradle.visible = this.dist < 30;
    this.haze.visible = this.dist > 22;
    this.homeRing.visible = this.dist >= 12;
    this.camera.position.set(
      this.target.x + Math.cos(this.yaw) * Math.cos(this.pitch) * this.dist,
      this.target.y + Math.sin(this.pitch) * this.dist,
      this.target.z + Math.sin(this.yaw) * Math.cos(this.pitch) * this.dist);
    this.camera.lookAt(this.target);
  }

  pick(ndc) {
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObject(this.points);
    for (const h of hits) { const s = this.sim.space.stars[h.index]; if (s.discovered) return s; }
    return null;
  }

  render() { this.renderer.render(this.scene, this.camera); }
}
