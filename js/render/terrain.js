// Terraced island terrain, toon water with animated foam, vegetation and fog of war.
import * as THREE from 'three';
import { WATER_LEVEL, STEP_HEIGHT } from '../sim/constants.js';
import { BIOME, RES, RES_MAX, ROAD } from '../sim/world.js';
import { toon, colored, merge, M, G } from './toon.js';

export const WATER_Y = 0.14;
export function topY(h) { return h >= WATER_LEVEL ? (h - WATER_LEVEL + 1) * STEP_HEIGHT : WATER_Y - 0.3; }

const TOP = {
  [BIOME.BEACH]: 0xf3e3a3, [BIOME.GRASS]: 0x86d64e, [BIOME.FOREST]: 0x5fbf45, [BIOME.HILLS]: 0x9ccc58,
  [BIOME.MOUNTAIN]: 0xc4ae8c, [BIOME.SNOW]: 0xf6f9ff, [BIOME.DESERT]: 0xf2cf7c, [BIOME.TUNDRA]: 0xc6d8b4,
};
const SIDE = {
  [BIOME.BEACH]: 0xe2c27e, [BIOME.DESERT]: 0xdcae62, [BIOME.SNOW]: 0xb9b2a8, [BIOME.MOUNTAIN]: 0xa88a66,
};
const SIDE_DEFAULT = 0xc9935a;

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

function hash(i) { let x = (i * 374761393) ^ 0x5bf03635; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; }

export class Terrain {
  constructor(scene, sim) {
    this.scene = scene;
    this.sim = sim;
    this.world = sim.world;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.S = this.world.size;
    this.season = -1;
    this.build();
  }

  wx(x) { return x - this.S / 2 + 0.5; }
  wz(y) { return y - this.S / 2 + 0.5; }

  build() {
    const w = this.world, S = this.S, N = S * S;
    // ---------- land columns + caps
    this.landTiles = [];
    for (let i = 0; i < N; i++) if (w.isLandI(i)) this.landTiles.push(i);
    const n = this.landTiles.length;
    const colGeo = new THREE.BoxGeometry(1, 1, 1);
    const capGeo = new THREE.BoxGeometry(1, 0.14, 1);
    this.cols = new THREE.InstancedMesh(colGeo, toon(0xffffff), n);
    this.caps = new THREE.InstancedMesh(capGeo, toon(0xffffff), n);
    this.cols.receiveShadow = this.caps.receiveShadow = true;
    this.cols.castShadow = true;
    this.tileToInst = new Int32Array(N).fill(-1);
    this.landTiles.forEach((i, k) => { this.tileToInst[i] = k; });
    this.group.add(this.cols, this.caps);
    this.caps.userData.pick = 'tile';

    // ---------- water
    this.shoreTex = new THREE.DataTexture(new Uint8Array(N * 4), S, S, THREE.RGBAFormat);
    const sd = this.shoreTex.image.data;
    for (let i = 0; i < N; i++) { const v = Math.min(1, w.shoreDist[i] / 8) * 255; sd[i * 4] = v; sd[i * 4 + 3] = 255; }
    this.shoreTex.magFilter = this.shoreTex.minFilter = THREE.LinearFilter;
    this.shoreTex.needsUpdate = true;
    this.fogTex = new THREE.DataTexture(new Uint8Array(N * 4), S, S, THREE.RGBAFormat);
    this.fogTex.magFilter = this.fogTex.minFilter = THREE.LinearFilter;
    this.waterMat = new THREE.ShaderMaterial({
      uniforms: {
        time: { value: 0 }, shoreTex: { value: this.shoreTex }, fogTex: { value: this.fogTex }, mapSize: { value: S },
        shallow: { value: new THREE.Color(0x63e0e6) }, mid: { value: new THREE.Color(0x2aa7d8) }, deep: { value: new THREE.Color(0x1769a8) },
        foam: { value: new THREE.Color(0xffffff) }, fogCol: { value: new THREE.Color(0x30465f) }, light: { value: new THREE.Color(1, 1, 1) },
      },
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `
        uniform float time, mapSize; uniform sampler2D shoreTex, fogTex;
        uniform vec3 shallow, mid, deep, foam, fogCol, light; varying vec3 vW;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){
          vec2 uv = (vW.xz + mapSize*0.5) / mapSize;
          float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
          float d = mix(1.0, texture2D(shoreTex, uv).r, inside);
          vec3 col = d < 0.25 ? mix(shallow, mid, smoothstep(0.08, 0.25, d)) : mix(mid, deep, smoothstep(0.25, 0.7, d));
          // toon wave bands moving towards the shore
          float wave = sin(d * 42.0 - time * 1.6 + n2(vW.xz * 0.6) * 2.0);
          float band = step(0.82, wave) * (1.0 - smoothstep(0.05, 0.3, d));
          float shore = 1.0 - smoothstep(0.015, 0.05, d);
          float sp = n2(vW.xz * 1.3 + vec2(time * 0.25, -time * 0.18)) * n2(vW.xz * 0.7 - time * 0.1);
          float sparkle = step(0.55, sp) * smoothstep(0.25, 0.6, d) * 0.55;
          col = mix(col, foam, clamp(max(max(band * 0.85, shore), sparkle), 0.0, 1.0));
          col *= light;
          float ex = mix(0.0, texture2D(fogTex, uv).r, inside);
          float swirl = n2(vW.xz * 0.15 + time * 0.03) * 0.6 + n2(vW.xz * 0.5 - time * 0.05) * 0.4;
          vec3 fog = fogCol * (0.75 + swirl * 0.5) * (0.4 + 0.6 * light);
          col = mix(fog, col, smoothstep(0.25, 0.75, ex));
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(S * 5, S * 5), this.waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.y = WATER_Y;
    water.userData.pick = 'water';
    this.water = water;
    this.group.add(water);

    // ---------- vegetation instancing
    this.veg = {};
    const trunk = 0x8a5a33;
    const defs = {
      [RES.TREE]: merge([colored(G.cyl(0.07, 0.09, 0.4, 6), trunk, M(0, 0.2, 0)), colored(G.ico(0.32, 0), 0x3fa54a, M(0, 0.6, 0)), colored(G.ico(0.22, 0), 0x56c25a, M(0.12, 0.78, 0.06))]),
      [RES.PINE]: merge([colored(G.cyl(0.06, 0.08, 0.3, 6), trunk, M(0, 0.15, 0)), colored(G.cone(0.3, 0.45, 7), 0x2f8a55, M(0, 0.45, 0)), colored(G.cone(0.22, 0.38, 7), 0x3ba264, M(0, 0.72, 0))]),
      [RES.PALM]: merge([colored(G.cyl(0.04, 0.07, 0.75, 6), 0xa5784a, M(0.05, 0.37, 0, 0, 0, -0.15)),
        ...[0, 1, 2, 3, 4].map((k) => colored(G.box(0.5, 0.03, 0.14), 0x4cbf4f, M(0.12 + Math.cos(k * 1.256) * 0.2, 0.74, Math.sin(k * 1.256) * 0.2, 0, -k * 1.256, -0.35))),
        colored(G.sphere(0.06, 6, 4), 0x7a5230, M(0.1, 0.7, 0.04))]),
      [RES.BUSH]: merge([colored(G.ico(0.22, 1), 0x48b04a, M(0, 0.16, 0, 0, 0, 0, 1, 0.75, 1)), colored(G.ico(0.15, 1), 0x5cc65a, M(0.14, 0.14, 0.08))]),
      [RES.ROCK]: merge([colored(G.dodeca(0.26), 0xa7a3a0, M(0, 0.14, 0, 0.3, 0.5, 0, 1, 0.7, 1)), colored(G.dodeca(0.14), 0xbab6b1, M(0.2, 0.08, 0.1))]),
      [RES.ORE]: merge([colored(G.dodeca(0.27), 0x8e8580, M(0, 0.15, 0, 0.2, 0.3, 0, 1, 0.75, 1)),
        colored(G.ico(0.06, 0), 0xf0b030, M(0.18, 0.2, 0.1)), colored(G.ico(0.05, 0), 0xf0b030, M(-0.12, 0.26, -0.1)), colored(G.ico(0.05, 0), 0xe58a28, M(0.02, 0.32, 0.15))]),
    };
    const vegMat = toon(0xffffff, { vertexColors: true });
    // gentle wind: everything leans a little more the higher it is
    this.windTime = { value: 0 };
    vegMat.onBeforeCompile = (sh) => {
      sh.uniforms.windTime = this.windTime;
      sh.vertexShader = 'uniform float windTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 wp = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        #else
          vec2 wp = vec2(0.0);
        #endif
        float sway = max(0.0, position.y) * 0.07;
        transformed.x += sin(windTime * 1.3 + wp.x * 0.7 + wp.y * 0.3) * sway;
        transformed.z += cos(windTime * 1.1 + wp.y * 0.6) * sway * 0.6;`);
    };
    vegMat.customProgramCacheKey = () => 'veg-wind';
    this.vegMat = vegMat;
    for (const [type, geo] of Object.entries(defs)) {
      const tiles = [];
      for (let i = 0; i < N; i++) if (w.res[i] === +type) tiles.push(i);
      const mesh = new THREE.InstancedMesh(geo, vegMat, Math.max(1, tiles.length));
      mesh.castShadow = true;
      mesh.count = tiles.length;
      const map = new Map();
      tiles.forEach((i, k) => map.set(i, k));
      this.veg[type] = { mesh, tiles, map };
      this.group.add(mesh);
    }
    // berries as a separate layer
    const bt = this.veg[RES.BUSH].tiles;
    const berryGeo = merge([[0.12, 0.25, 0.1], [-0.1, 0.22, 0.12], [0.02, 0.3, -0.12], [0.18, 0.18, -0.04], [-0.14, 0.2, -0.08]].map(([x, y, z]) => colored(G.sphere(0.04, 6, 4), 0xe23c4c, M(x, y, z))));
    this.berries = new THREE.InstancedMesh(berryGeo, vegMat, Math.max(1, bt.length));
    this.berries.count = bt.length;
    this.group.add(this.berries);

    // graves
    this.graveMesh = new THREE.InstancedMesh(merge([colored(G.box(0.14, 0.2, 0.05), 0x9a9aa6, M(0, 0.1, 0)), colored(G.box(0.24, 0.03, 0.14), 0x6fae4c, M(0, 0.01, 0.06))]), vegMat, 80);
    this.graveMesh.count = 0;
    this.group.add(this.graveMesh);

    // decorations: grass tufts and flowers on open ground (purely visual, decided by tile hash)
    this.decor = [];
    for (const i of this.landTiles) {
      const b = w.biome[i];
      if (!(b === BIOME.GRASS || b === BIOME.FOREST || b === BIOME.TUNDRA || b === BIOME.HILLS)) continue;
      const h = hash(i + 11);
      if (h < 0.55) this.decor.push(i);
    }
    const tuftGeo = merge([0, 1, 2, 3].map((k) => colored(G.cone(0.025, 0.14 + k * 0.02, 4), k % 2 ? 0x6fcf4a : 0x58b83c, M((k - 1.5) * 0.035, 0.07, (k % 2) * 0.03, 0, 0, (k - 1.5) * 0.25))));
    const flowerGeo = merge([colored(G.cyl(0.006, 0.006, 0.12, 4), 0x4f9a3a, M(0, 0.06, 0)), ...[0, 1, 2, 3, 4].map((k) => colored(G.sphere(0.03, 6, 4), 0xffffff, M(Math.cos(k * 1.256) * 0.032, 0.13, Math.sin(k * 1.256) * 0.032, 0, 0, 0, 1, 0.45, 1))), colored(G.sphere(0.022, 6, 4), 0xffe066, M(0, 0.135, 0))]);
    // petals take the instance colour; keep stems green by painting them dark in vertex colour
    this.tufts = new THREE.InstancedMesh(tuftGeo, vegMat, Math.max(1, this.decor.length));
    this.flowers = new THREE.InstancedMesh(flowerGeo, toon(0xffffff, { vertexColors: true }), Math.max(1, this.decor.length));
    this.flowers.material.onBeforeCompile = vegMat.onBeforeCompile;
    this.flowers.material.customProgramCacheKey = () => 'veg-wind-flower';
    this.decorIdx = new Map(this.decor.map((i, k) => [i, k]));
    this.group.add(this.tufts, this.flowers);
    this.refreshAll();
  }

  updateDecor(i) {
    const k = this.decorIdx.get(i);
    if (k === undefined) return;
    const w = this.world;
    const show = w.explored[i] && !w.building[i] && w.res[i] === RES.NONE && w.traffic[i] < ROAD;
    if (!show) { this.tufts.setMatrixAt(k, ZERO); this.flowers.setMatrixAt(k, ZERO); return; }
    const x = i % this.S, y = Math.floor(i / this.S);
    const h1 = hash(i + 21), h2 = hash(i + 31), h3 = hash(i + 41);
    _p.set(this.wx(x) + (h1 - 0.5) * 0.7, topY(w.h[i]), this.wz(y) + (h2 - 0.5) * 0.7);
    _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), h3 * 6.28);
    const sc = 0.8 + h3 * 0.5;
    _s.set(sc, sc, sc);
    _m.compose(_p, _q, _s);
    this.tufts.setMatrixAt(k, _m);
    const winter = this.sim.season === 3;
    if (hash(i + 51) < 0.45 && !winter) {
      _p.x += (h2 - 0.5) * 0.4; _p.z += (h1 - 0.5) * 0.4;
      _m.compose(_p, _q, _s);
      this.flowers.setMatrixAt(k, _m);
      const hues = [0xff8fb8, 0xfff07a, 0xb79cff, 0xffffff, 0xff9f6b, 0x8fd3ff];
      this.flowers.setColorAt(k, _c.setHex(hues[Math.floor(hash(i + 61) * hues.length)]));
    } else this.flowers.setMatrixAt(k, ZERO);
  }

  refreshAll() {
    const w = this.world;
    for (const i of this.landTiles) this.updateTile(i);
    for (const t of Object.keys(this.veg)) for (const i of this.veg[t].tiles) this.updateVeg(+t, i);
    if (this.decor) { for (const i of this.decor) this.updateDecor(i); this.decorDirty(); }
    this.cols.instanceMatrix.needsUpdate = this.caps.instanceMatrix.needsUpdate = true;
    if (this.cols.instanceColor) this.cols.instanceColor.needsUpdate = true;
    if (this.caps.instanceColor) this.caps.instanceColor.needsUpdate = true;
    this.updateFog();
    void w;
  }

  capColor(i) {
    const w = this.world;
    const b = w.biome[i];
    _c.setHex(TOP[b] ?? 0x86d64e);
    const season = this.sim.season;
    const hv = hash(i);
    // seasonal tint
    if (season === 3) {
      const t = w.temperature(i, 3, 0.5);
      if (t < 4 && b !== BIOME.DESERT && b !== BIOME.BEACH) _c.lerp(new THREE.Color(0xf4f8ff), t < 0 ? 0.9 : 0.5);
    } else if (season === 2 && (b === BIOME.FOREST || b === BIOME.GRASS || b === BIOME.HILLS)) {
      _c.lerp(new THREE.Color(0xd9b04a), 0.28);
    } else if (season === 1 && b === BIOME.GRASS) _c.lerp(new THREE.Color(0xa8e05a), 0.15);
    // well-trodden ground becomes a road: dirt, then cobbles, then paving
    if (w.traffic[i] >= ROAD) {
      const t = this.sim.lv('tools');
      _c.lerp(new THREE.Color(t >= 5 ? 0x70747e : t >= 3 ? 0xbfb19c : 0xc9a46b), 0.85);
    }
    // gentle checker variation
    const v = 0.94 + hv * 0.08 + (((i % this.S) + Math.floor(i / this.S)) % 2) * 0.025;
    _c.multiplyScalar(v);
    return _c;
  }

  updateTile(i) {
    const w = this.world, k = this.tileToInst[i];
    if (k < 0) return;
    const x = i % this.S, y = Math.floor(i / this.S);
    if (!w.explored[i]) {
      this.cols.setMatrixAt(k, ZERO); this.caps.setMatrixAt(k, ZERO);
      return;
    }
    const top = topY(w.h[i]);
    const bottom = -1.2;
    _p.set(this.wx(x), (top - 0.1 + bottom) / 2, this.wz(y));
    _s.set(1, top - 0.1 - bottom, 1);
    _q.identity();
    _m.compose(_p, _q, _s);
    this.cols.setMatrixAt(k, _m);
    _p.set(this.wx(x), top - 0.07, this.wz(y)); _s.set(1, 1, 1);
    _m.compose(_p, _q, _s);
    this.caps.setMatrixAt(k, _m);
    this.caps.setColorAt(k, this.capColor(i));
    _c.setHex(SIDE[w.biome[i]] ?? SIDE_DEFAULT).multiplyScalar(0.92 + hash(i + 7) * 0.1);
    this.cols.setColorAt(k, _c);
  }

  updateVeg(type, i) {
    const w = this.world, v = this.veg[type];
    const k = v.map.get(i);
    if (k === undefined) return;
    const visible = w.explored[i] && w.res[i] === type && !w.building[i];
    const x = i % this.S, y = Math.floor(i / this.S);
    if (!visible) { v.mesh.setMatrixAt(k, ZERO); if (type === RES.BUSH) this.berries.setMatrixAt(k, ZERO); return; }
    const max = RES_MAX[type] || 1;
    const frac = Math.min(1, w.resAmt[i] / max);
    let sc = 0.8 + hash(i) * 0.4;
    if (type === RES.TREE || type === RES.PINE || type === RES.PALM) sc *= 0.3 + 0.7 * frac;
    if (type === RES.ROCK || type === RES.ORE) sc *= 0.55 + 0.45 * frac;
    const ox = (hash(i + 1) - 0.5) * 0.3, oz = (hash(i + 2) - 0.5) * 0.3;
    _p.set(this.wx(x) + ox, topY(w.h[i]), this.wz(y) + oz);
    _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash(i + 3) * Math.PI * 2);
    _s.set(sc, sc, sc);
    _m.compose(_p, _q, _s);
    v.mesh.setMatrixAt(k, _m);
    if (type === RES.BUSH) {
      const bs = frac >= 0.25 ? sc * (0.5 + frac * 0.5) : 0;
      _s.set(bs, bs, bs);
      _m.compose(_p, _q, _s);
      this.berries.setMatrixAt(k, _m);
    }
  }

  decorDirty() {
    this.tufts.instanceMatrix.needsUpdate = this.flowers.instanceMatrix.needsUpdate = true;
    if (this.flowers.instanceColor) this.flowers.instanceColor.needsUpdate = true;
  }

  updateFog() {
    const w = this.world, d = this.fogTex.image.data;
    for (let i = 0; i < w.explored.length; i++) d[i * 4] = w.explored[i] ? 255 : 0;
    this.fogTex.needsUpdate = true;
  }

  update(dt, light) {
    const w = this.world;
    this.waterMat.uniforms.time.value += dt;
    this.windTime.value += dt;
    this.waterMat.uniforms.light.value.copy(light);
    if (this.season !== this.sim.season) {
      this.season = this.sim.season;
      for (const i of this.landTiles) if (w.explored[i]) this.caps.setColorAt(this.tileToInst[i], this.capColor(i));
      if (this.caps.instanceColor) this.caps.instanceColor.needsUpdate = true;
      for (const i of this.decor) this.updateDecor(i);
      this.decorDirty();
    }
    if (w.dirty.size) {
      let tileChanged = false, decorChanged = false, vegChanged = new Set();
      for (const i of w.dirty) {
        if (this.tileToInst[i] >= 0) { this.updateTile(i); tileChanged = true; }
        if (this.decorIdx.has(i)) { this.updateDecor(i); decorChanged = true; }
        for (const t of Object.keys(this.veg)) if (this.veg[t].map.has(i)) { this.updateVeg(+t, i); vegChanged.add(t); }
      }
      w.dirty.clear();
      if (tileChanged) {
        this.cols.instanceMatrix.needsUpdate = this.caps.instanceMatrix.needsUpdate = true;
        if (this.cols.instanceColor) this.cols.instanceColor.needsUpdate = true;
        if (this.caps.instanceColor) this.caps.instanceColor.needsUpdate = true;
      }
      if (decorChanged) this.decorDirty();
      for (const t of vegChanged) {
        this.veg[t].mesh.instanceMatrix.needsUpdate = true;
        if (+t === RES.BUSH) this.berries.instanceMatrix.needsUpdate = true;
      }
    }
    if (w.exploredDirty) {
      this.fogT = (this.fogT || 0) + dt;
      if (this.fogT > 0.4) { this.fogT = 0; w.exploredDirty = false; this.updateFog(); }
    }
    // graves
    const graves = this.sim.graves;
    if (graves.length !== this._gcount || graves[graves.length - 1] !== this._glast) {
      this._gcount = graves.length; this._glast = graves[graves.length - 1];
      graves.forEach((g, k) => {
        const i = w.tileOf(g.x, g.y);
        _p.set(g.x - this.S / 2, topY(w.h[i]), g.y - this.S / 2);
        _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash(k) * 6);
        _s.set(1, 1, 1);
        _m.compose(_p, _q, _s);
        this.graveMesh.setMatrixAt(k, _m);
      });
      this.graveMesh.count = graves.length;
      this.graveMesh.instanceMatrix.needsUpdate = true;
    }
  }

  tileFromInstance(k) { return this.landTiles[k]; }
}
