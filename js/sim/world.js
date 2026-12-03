// The home world: a 96×96 archipelago where every people begins, at the centre
// of a wider ocean with bigger, harsher and richer lands beyond it — terraced
// heights, biomes, resources, temperature and fog-of-war.
import { MAP_SIZE, WORLD_SIZE, WATER_LEVEL, DAY } from './constants.js';
import { mulberry32, makeNoise2D, fbm, clamp, random, hypot } from './rng.js';
import { makeIslandName } from './names.js';

export const BIOME = { DEEP: 0, SEA: 1, SHALLOW: 2, BEACH: 3, GRASS: 4, FOREST: 5, HILLS: 6, MOUNTAIN: 7, SNOW: 8, DESERT: 9, TUNDRA: 10 };
export const BIOME_NAMES = ['Deep Sea', 'Sea', 'Shallows', 'Beach', 'Grassland', 'Forest', 'Hills', 'Mountain', 'Snowfield', 'Desert', 'Tundra'];
export const RES = { NONE: 0, TREE: 1, PINE: 2, PALM: 3, BUSH: 4, ROCK: 5, ORE: 6 };
export const RES_MAX = [0, 7, 6, 4, 4, 22, 16];
export const ROAD = 40; // footsteps before a path becomes a road

export class World {
  constructor(seed, lang, size = WORLD_SIZE) {
    this.seed = seed;
    this.lang = lang;
    this.size = size;
    this.margin = (size - MAP_SIZE) >> 1;   // where the home archipelago starts
    const N = size * size;
    this.h = new Uint8Array(N);
    this.biome = new Uint8Array(N);
    this.res = new Uint8Array(N);
    this.resAmt = new Float32Array(N);
    this.fish = new Float32Array(N);
    this.explored = new Uint8Array(N);
    this.land = new Int16Array(N).fill(-1);
    this.building = new Int32Array(N);      // building id at tile (0 = none)
    this.shoreDist = new Float32Array(N);   // distance (tiles) to nearest land, for water
    this.traffic = new Uint8Array(N);       // footsteps: well-trodden tiles become roads
    this.coast = new Uint8Array(N);         // land tile next to water
    this.lat = new Float32Array(N);
    this.landmasses = [];                    // {id, size, name, discovered, cx, cy}
    this.dirty = new Set();                  // tiles whose visuals changed
    this.exploredDirty = true;
    this.regrowAcc = 0;
  }

  idx(x, y) { return y * this.size + x; }
  inBounds(x, y) { return x >= 0 && y >= 0 && x < this.size && y < this.size; }
  isLandI(i) { return this.h[i] >= WATER_LEVEL; }
  isLand(x, y) { return this.inBounds(x, y) && this.h[y * this.size + x] >= WATER_LEVEL; }
  tileOf(fx, fy) {
    const x = clamp(Math.floor(fx), 0, this.size - 1), y = clamp(Math.floor(fy), 0, this.size - 1);
    return y * this.size + x;
  }

  generate() {
    if (this.size === MAP_SIZE) return this.generateCore();
    // the home archipelago, exactly as it has always been, placed at the centre
    const core = new World(this.seed, this.lang, MAP_SIZE).generateCore();
    const S = this.size, M = this.margin;
    for (let y = 0; y < MAP_SIZE; y++) for (let x = 0; x < MAP_SIZE; x++) {
      const j = y * MAP_SIZE + x, i = (y + M) * S + x + M;
      this.h[i] = core.h[j]; this.biome[i] = core.biome[j]; this.res[i] = core.res[j]; this.resAmt[i] = core.resAmt[j];
      this.fish[i] = core.fish[j]; this.coast[i] = core.coast[j]; this.lat[i] = core.lat[j]; this.land[i] = core.land[j];
    }
    this.landmasses = core.landmasses.map((l) => ({ ...l, cx: l.cx + M, cy: l.cy + M }));
    this.generateFar();
    this.computeShoreDist();
    return this;
  }

  // Beyond the home waters: wide continents and scattered isles, colder toward
  // one pole and hotter toward the other, harsher but richer than home.
  generateFar() {
    const S = this.size, M = this.margin, C0 = M - 6, C1 = M + MAP_SIZE + 6;
    const inCore = (x, y) => x >= M && y >= M && x < M + MAP_SIZE && y < M + MAP_SIZE;
    const nearCore = (x, y) => x >= C0 && y >= C0 && x < C1 && y < C1;
    const rand = mulberry32((this.seed ^ 0x5eed1e5) >>> 0);
    const noise = makeNoise2D(rand), noise2 = makeNoise2D(rand), noise3 = makeNoise2D(rand);
    const blobs = [];
    const place = (n, r0, r1, w0) => {
      for (let guard = 0, k = 0; k < n && guard < 600; guard++) {
        const r = r0 + rand() * (r1 - r0);
        const b = { x: 8 + rand() * (S - 16), y: 8 + rand() * (S - 16), r, w: w0 + rand() * 0.2 };
        // keep a wide strait around the home waters, and keep lands apart
        const dx = Math.max(C0 - b.x, 0, b.x - C1), dy = Math.max(C0 - b.y, 0, b.y - C1);
        if (hypot(dx, dy) < b.r * 0.9 + 3) continue;
        if (blobs.some((o) => hypot(o.x - b.x, o.y - b.y) < (o.r + b.r) * 0.75)) continue;
        blobs.push(b); k++;
      }
    };
    place(5 + Math.floor(rand() * 3), 14, 24, 1.0);   // continents
    place(10 + Math.floor(rand() * 6), 4, 9, 0.9);    // isles
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      if (inCore(x, y)) continue;
      let m = 0;
      for (const b of blobs) {
        const d = hypot(x - b.x, y - b.y) / b.r;
        if (d < 1.3) m = Math.max(m, b.w * Math.pow(Math.max(0, 1 - d * 0.78), 1.05));
      }
      const n = fbm(noise, x / 17, y / 17, 4);
      const edgeF = clamp(Math.min(x, y, S - 1 - x, S - 1 - y) / 8, 0, 1);
      let e = (m * 0.95 + (n - 0.5) * 0.55) * edgeF;
      if (nearCore(x, y)) e = Math.min(e, 0.08);
      let level;
      if (e < 0.1) level = 0; else if (e < 0.19) level = 1; else if (e < 0.27) level = 2;
      else level = clamp(3 + Math.floor((e - 0.27) / 0.065), 3, 10);
      this.h[y * S + x] = level;
    }
    for (let pass = 0; pass < 2; pass++) {
      const copy = this.h.slice();
      for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) {
        if (nearCore(x, y)) continue;
        const i = y * S + x;
        const nb = [copy[i - 1], copy[i + 1], copy[i - S], copy[i + S]];
        const max = Math.max(...nb), min = Math.min(...nb);
        if (copy[i] > max) this.h[i] = max;
        if (copy[i] < min) this.h[i] = min;
      }
    }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      if (inCore(x, y)) continue;
      const i = y * S + x;
      this.lat[i] = clamp((y - M) / MAP_SIZE, -0.45, 1.25);
      if (!this.isLandI(i)) { this.biome[i] = this.h[i]; this.fish[i] = this.h[i] === 2 ? 4 : this.h[i] === 1 ? 2.5 : 0; continue; }
      let coastal = false;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!this.isLand(x + dx, y + dy)) coastal = true;
      this.coast[i] = coastal ? 1 : 0;
    }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      if (inCore(x, y)) continue;
      const i = y * S + x;
      if (!this.isLandI(i)) continue;
      const h = this.h[i];
      const moist = fbm(noise2, x / 12, y / 12, 3);
      const temp = this.lat[i] + (fbm(noise3, x / 24, y / 24, 2) - 0.5) * 0.3 - (h - 3) * 0.05;
      let near = false;
      for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) if (!this.isLand(x + dx, y + dy)) { near = true; break; }
      let b;
      if (h >= 9) b = temp < 0.75 ? BIOME.SNOW : BIOME.MOUNTAIN;
      else if (h >= 8) b = temp < 0.05 ? BIOME.SNOW : BIOME.MOUNTAIN;
      else if (temp < -0.15) b = h >= 6 ? BIOME.SNOW : BIOME.TUNDRA;
      else if (h === 3 && near) b = temp > 0.8 && moist < 0.5 ? BIOME.DESERT : BIOME.BEACH;
      else if (temp < 0.2) b = BIOME.TUNDRA;
      else if (h >= 7) b = moist > 0.55 ? BIOME.FOREST : BIOME.HILLS;
      else if (temp > 0.82 && moist < 0.52) b = BIOME.DESERT;
      else if (moist > 0.53) b = BIOME.FOREST;
      else b = BIOME.GRASS;
      this.biome[i] = b;
      // far lands are richer than home: more stone, more metal, older forests
      const r = rand(), cold = temp < 0.33;
      let res = RES.NONE;
      switch (b) {
        case BIOME.FOREST: if (r < 0.55) res = cold ? RES.PINE : RES.TREE; else if (r < 0.66) res = RES.BUSH; else if (r < 0.69) res = RES.ROCK; break;
        case BIOME.GRASS: if (r < 0.07) res = cold ? RES.PINE : RES.TREE; else if (r < 0.17) res = RES.BUSH; else if (r < 0.21) res = RES.ROCK; else if (r < 0.225) res = RES.ORE; break;
        case BIOME.BEACH: if (r < 0.1 && temp > 0.42) res = RES.PALM; else if (r < 0.15) res = RES.ROCK; break;
        case BIOME.DESERT: if (r < 0.05) res = RES.PALM; else if (r < 0.12) res = RES.ROCK; else if (r < 0.17) res = RES.ORE; break;
        case BIOME.TUNDRA: if (r < 0.12) res = RES.PINE; else if (r < 0.2) res = RES.ROCK; else if (r < 0.27) res = RES.ORE; else if (r < 0.3) res = RES.BUSH; break;
        case BIOME.HILLS: if (r < 0.2) res = RES.ROCK; else if (r < 0.32) res = RES.ORE; else if (r < 0.42) res = cold ? RES.PINE : RES.TREE; break;
        case BIOME.MOUNTAIN: if (r < 0.26) res = RES.ROCK; else if (r < 0.46) res = RES.ORE; break;
        case BIOME.SNOW: if (r < 0.1) res = RES.ROCK; else if (r < 0.16) res = RES.ORE; break;
      }
      this.res[i] = res;
      this.resAmt[i] = RES_MAX[res];
    }
    // new landmasses are numbered after the home ones, so old records still match
    const stack = [];
    for (let i = 0; i < S * S; i++) {
      if (!this.isLandI(i) || this.land[i] >= 0) continue;
      const id = this.landmasses.length;
      let size = 0, sx = 0, sy = 0;
      stack.push(i); this.land[i] = id;
      while (stack.length) {
        const j = stack.pop();
        size++;
        const x = j % S, y = (j / S) | 0;
        sx += x; sy += y;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (!this.inBounds(nx, ny)) continue;
          const k = ny * S + nx;
          if (this.isLandI(k) && this.land[k] < 0) { this.land[k] = id; stack.push(k); }
        }
      }
      this.landmasses.push({ id, size, cx: sx / size, cy: sy / size, name: makeIslandName(this.lang, rand), discovered: false, far: true });
    }
  }

  generateCore() {
    const S = this.size, rand = mulberry32(this.seed);
    const noise = makeNoise2D(rand), noise2 = makeNoise2D(rand), noise3 = makeNoise2D(rand);
    const blobs = [{ x: S * 0.5, y: S * 0.52, r: S * 0.21, w: 1.0 }];
    const extra = 8 + Math.floor(rand() * 4);
    let guard = 0;
    while (blobs.length < extra + 1 && guard++ < 500) {
      const b = { x: 6 + rand() * (S - 12), y: 6 + rand() * (S - 12), r: S * (0.05 + rand() * 0.085), w: 0.85 + rand() * 0.2 };
      const dc = hypot(b.x - S * 0.5, b.y - S * 0.52);
      if (dc < S * 0.21 + b.r * 0.9) continue;
      if (blobs.some((o, k) => k > 0 && hypot(o.x - b.x, o.y - b.y) < (o.r + b.r) * 0.9)) continue;
      blobs.push(b);
    }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let m = 0;
      for (const b of blobs) {
        const d = hypot(x - b.x, y - b.y) / b.r;
        if (d < 1.25) m = Math.max(m, b.w * Math.pow(Math.max(0, 1 - d * 0.8), 1.1));
      }
      const n = fbm(noise, x / 13, y / 13, 4);
      const edge = Math.min(x, y, S - 1 - x, S - 1 - y);
      const edgeF = clamp(edge / 6, 0, 1);
      let e = (m * 0.95 + (n - 0.5) * 0.5) * edgeF;
      let level;
      if (e < 0.1) level = 0; else if (e < 0.19) level = 1; else if (e < 0.27) level = 2;
      else level = clamp(3 + Math.floor((e - 0.27) / 0.075), 3, 10);
      this.h[y * S + x] = level;
    }
    // Smooth single-tile spikes for nicer terraces
    for (let pass = 0; pass < 2; pass++) {
      const copy = this.h.slice();
      for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) {
        const i = y * S + x;
        const nb = [copy[i - 1], copy[i + 1], copy[i - S], copy[i + S]];
        const max = Math.max(...nb), min = Math.min(...nb);
        if (copy[i] > max) this.h[i] = max;
        if (copy[i] < min) this.h[i] = min;
      }
    }

    // coast + biomes
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x;
      this.lat[i] = y / S;
      if (!this.isLandI(i)) { this.biome[i] = this.h[i]; continue; }
      let coastal = false;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!this.isLand(x + dx, y + dy)) coastal = true;
      }
      this.coast[i] = coastal ? 1 : 0;
    }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x;
      if (!this.isLandI(i)) continue;
      const h = this.h[i];
      const moist = fbm(noise2, x / 10, y / 10, 3);
      const temp = this.lat[i] + (fbm(noise3, x / 20, y / 20, 2) - 0.5) * 0.25 - (h - 3) * 0.05;
      let near = false;
      for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) if (!this.isLand(x + dx, y + dy)) { near = true; break; }
      let b;
      if (h >= 9) b = temp < 0.75 ? BIOME.SNOW : BIOME.MOUNTAIN;
      else if (h >= 8) b = BIOME.MOUNTAIN;
      else if (h === 3 && near) b = temp > 0.8 && moist < 0.5 ? BIOME.DESERT : BIOME.BEACH;
      else if (temp < 0.2) b = BIOME.TUNDRA;
      else if (h >= 7) b = moist > 0.55 ? BIOME.FOREST : BIOME.HILLS;
      else if (temp > 0.82 && moist < 0.48) b = BIOME.DESERT;
      else if (moist > 0.53) b = BIOME.FOREST;
      else b = BIOME.GRASS;
      this.biome[i] = b;
      // resources
      const r = rand();
      let res = RES.NONE;
      const cold = temp < 0.33;
      switch (b) {
        case BIOME.FOREST: if (r < 0.5) res = cold ? RES.PINE : RES.TREE; else if (r < 0.6) res = RES.BUSH; else if (r < 0.62) res = RES.ROCK; break;
        case BIOME.GRASS: if (r < 0.06) res = cold ? RES.PINE : RES.TREE; else if (r < 0.15) res = RES.BUSH; else if (r < 0.175) res = RES.ROCK; break;
        case BIOME.BEACH: if (r < 0.1 && temp > 0.42) res = RES.PALM; else if (r < 0.13) res = RES.ROCK; break;
        case BIOME.DESERT: if (r < 0.05) res = RES.PALM; else if (r < 0.09) res = RES.ROCK; break;
        case BIOME.TUNDRA: if (r < 0.12) res = RES.PINE; else if (r < 0.16) res = RES.ROCK; else if (r < 0.19) res = RES.BUSH; break;
        case BIOME.HILLS: if (r < 0.16) res = RES.ROCK; else if (r < 0.22) res = RES.ORE; else if (r < 0.34) res = cold ? RES.PINE : RES.TREE; break;
        case BIOME.MOUNTAIN: if (r < 0.24) res = RES.ROCK; else if (r < 0.36) res = RES.ORE; break;
        case BIOME.SNOW: if (r < 0.06) res = RES.ROCK; break;
      }
      this.res[i] = res;
      this.resAmt[i] = RES_MAX[res];
    }
    // fish
    for (let i = 0; i < S * S; i++) {
      if (this.h[i] === 2) this.fish[i] = 4;
      else if (this.h[i] === 1) this.fish[i] = 2.5;
    }
    this.computeLandmasses(rand);
    this.computeShoreDist();
    return this;
  }

  computeLandmasses(rand = random) {
    const S = this.size;
    this.land.fill(-1);
    this.landmasses = [];
    const stack = [];
    for (let i = 0; i < S * S; i++) {
      if (!this.isLandI(i) || this.land[i] >= 0) continue;
      const id = this.landmasses.length;
      let size = 0, sx = 0, sy = 0;
      stack.push(i);
      this.land[i] = id;
      while (stack.length) {
        const j = stack.pop();
        size++;
        const x = j % S, y = (j / S) | 0;
        sx += x; sy += y;
        const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (const [dx, dy] of nb) {
          const nx = x + dx, ny = y + dy;
          if (!this.inBounds(nx, ny)) continue;
          const k = ny * S + nx;
          if (this.isLandI(k) && this.land[k] < 0) { this.land[k] = id; stack.push(k); }
        }
      }
      this.landmasses.push({ id, size, cx: sx / size, cy: sy / size, name: makeIslandName(this.lang, rand), discovered: false });
    }
  }

  computeShoreDist() {
    const S = this.size, N = S * S;
    const d = this.shoreDist;
    d.fill(99);
    const q = new Int32Array(N);
    let qh = 0, qt = 0;
    for (let i = 0; i < N; i++) if (this.isLandI(i)) { d[i] = 0; q[qt++] = i; }
    while (qh < qt) {
      const j = q[qh++];
      const x = j % S, y = (j / S) | 0;
      const nd = d[j] + 1;
      if (nd > 10) continue;
      const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [dx, dy] of nb) {
        const nx = x + dx, ny = y + dy;
        if (!this.inBounds(nx, ny)) continue;
        const k = ny * S + nx;
        if (d[k] > nd) { d[k] = nd; q[qt++] = k; }
      }
    }
  }

  // Choose a sheltered grassy start near the centre of the main island.
  findStart() {
    const S = this.size, M = this.margin;
    const main = this.land[this.idx(M + (MAP_SIZE >> 1), M + Math.floor(MAP_SIZE * 0.52))];
    let best = -1, bestScore = -1e9;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x;
      if (!this.isLandI(i) || this.biome[i] !== BIOME.GRASS || this.res[i] !== RES.NONE) continue;
      if (main >= 0 && this.land[i] !== main) continue;
      const dc = hypot(x - M - MAP_SIZE / 2, y - M - MAP_SIZE * 0.52);
      let water = 99;
      for (let r = 1; r < 10 && water === 99; r++) {
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (!this.isLand(x + dx, y + dy)) { water = r; }
      }
      let bushes = 0;
      for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
        if (this.inBounds(x + dx, y + dy) && this.res[this.idx(x + dx, y + dy)] === RES.BUSH) bushes++;
      }
      const score = -dc * 0.4 - Math.abs(water - 5) * 1.5 + bushes * 0.8 + Math.min(0.7, this.lat[i]) * 25;
      if (score > bestScore) { bestScore = score; best = i; }
    }
    if (best < 0) best = this.idx(M + (MAP_SIZE >> 1), M + (MAP_SIZE >> 1));
    const sx = best % S, sy = (best / S) | 0;
    // make sure there is food nearby
    let added = 0;
    for (let k = 0; k < 200 && added < 8; k++) {
      const x = sx + Math.floor(random() * 11) - 5, y = sy + Math.floor(random() * 11) - 5;
      if (!this.isLand(x, y)) continue;
      const i = this.idx(x, y);
      if (this.res[i] === RES.NONE && hypot(x - sx, y - sy) > 2) { this.res[i] = RES.BUSH; this.resAmt[i] = RES_MAX[RES.BUSH]; added++; }
    }
    return { x: sx, y: sy };
  }

  // Temperature in °C.
  temperature(i, season, tod) {
    const lat = this.lat[i];
    const h = this.h[i];
    const base = -8 + lat * 36 - Math.max(0, h - 3) * 2.0;
    const seasonal = [2, 9, 0, -9][season];
    const diurnal = -5 * Math.cos(2 * Math.PI * tod);
    return base + seasonal + diurnal + (this.tempOffset || 0);
  }

  reveal(cx, cy, r, sim) {
    const S = this.size;
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(S - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(S - 1, Math.ceil(cy + r));
    const r2 = r * r;
    let count = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      if (dx * dx + dy * dy > r2) continue;
      const i = y * S + x;
      if (this.explored[i]) continue;
      this.explored[i] = 1;
      count++;
      this.exploredDirty = true;
      this.dirty.add(i);
      const lm = this.land[i];
      if (lm >= 0 && !this.landmasses[lm].discovered) {
        this.landmasses[lm].discovered = true;
        if (sim) sim.onDiscoverLandmass(lm, cx, cy);
      }
    }
    return count;
  }

  exploredFraction() {
    let e = 0;
    for (let i = 0; i < this.explored.length; i++) e += this.explored[i];
    return e / this.explored.length;
  }

  // Resource regrowth runs in coarse ticks.
  regrow(dt, season) {
    this.regrowAcc += dt;
    if (this.regrowAcc < 30) return;
    const step = this.regrowAcc;
    this.regrowAcc = 0;
    const days = step / DAY;
    const sf = [1.1, 1.3, 0.8, 0.15][season];
    // unused paths slowly grow over
    for (let i = 0; i < this.traffic.length; i++) {
      const t = this.traffic[i];
      if (t && random() < 0.03) { this.traffic[i] = t - 1; if (t === ROAD) this.dirty.add(i); }
    }
    const N = this.size * this.size;
    for (let i = 0; i < N; i++) {
      const r = this.res[i];
      if (r === RES.NONE) {
        if (this.h[i] < WATER_LEVEL) {
          const max = this.h[i] === 2 ? 4 : this.h[i] === 1 ? 2.5 : 0;
          if (max && this.fish[i] < max) this.fish[i] = Math.min(max, this.fish[i] + days * 0.5);
        }
        continue;
      }
      const max = RES_MAX[r];
      if (this.resAmt[i] >= max) continue;
      const rate = r === RES.ROCK ? 0.5 : r === RES.ORE ? 0.3 : r === RES.BUSH ? 1.0 * sf : (r === RES.PALM ? 0.5 : 0.9) * Math.max(0.3, sf);
      const before = this.resAmt[i];
      this.resAmt[i] = Math.min(max, before + days * rate);
      if (Math.floor(before) !== Math.floor(this.resAmt[i]) || this.resAmt[i] === max) this.dirty.add(i);
    }
  }

  tread(i) {
    const t = this.traffic[i];
    if (t < 255 && this.h[i] >= WATER_LEVEL) { this.traffic[i] = t + 1; if (t + 1 === ROAD) this.dirty.add(i); }
  }

  take(i, amount) {
    const got = Math.min(amount, this.resAmt[i]);
    this.resAmt[i] -= got;
    this.dirty.add(i);
    return got;
  }

  // Spiral search for the nearest tile satisfying pred, within maxR.
  findNearest(cx, cy, maxR, pred) {
    const S = this.size;
    const x0 = Math.floor(cx), y0 = Math.floor(cy);
    if (this.inBounds(x0, y0) && pred(y0 * S + x0, x0, y0)) return y0 * S + x0;
    for (let r = 1; r <= maxR; r++) {
      let best = -1, bestD = 1e9;
      for (let k = -r; k <= r; k++) {
        const cand = [[x0 + k, y0 - r], [x0 + k, y0 + r], [x0 - r, y0 + k], [x0 + r, y0 + k]];
        for (const [x, y] of cand) {
          if (x < 0 || y < 0 || x >= S || y >= S) continue;
          const i = y * S + x;
          if (pred(i, x, y)) {
            const d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
            if (d < bestD) { bestD = d; best = i; }
          }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  // A* over tiles (8-way, no corner cutting). Returns waypoints or null.
  findPath(sx, sy, tx, ty, sail = false, maxNodes = 6000) {
    const S = this.size, N = S * S;
    if (!this._g) { this._g = new Float32Array(N); this._from = new Int32Array(N); this._seen = new Uint32Array(N); this._stamp = 0; }
    const g = this._g, from = this._from, seen = this._seen;
    const stamp = ++this._stamp;
    const start = this.tileOf(sx, sy), goal = this.tileOf(tx, ty);
    const ok = (i) => sail || this.h[i] >= WATER_LEVEL;
    if (!ok(goal)) return null;
    const gx = goal % S, gy = (goal / S) | 0;
    const heap = [];
    const push = (i, f) => {
      heap.push([f, i]);
      let k = heap.length - 1;
      while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let k = 0;
        for (;;) {
          const l = 2 * k + 1, r = l + 1;
          let m = k;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === k) break;
          [heap[m], heap[k]] = [heap[k], heap[m]]; k = m;
        }
      }
      return top[1];
    };
    const hfn = (i) => { const dx = Math.abs((i % S) - gx), dy = Math.abs(((i / S) | 0) - gy); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
    seen[start] = stamp; g[start] = 0; from[start] = -1;
    push(start, hfn(start));
    let expanded = 0, found = false;
    const D = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    while (heap.length && expanded < maxNodes) {
      const cur = pop();
      if (cur === goal) { found = true; break; }
      expanded++;
      const x = cur % S, y = (cur / S) | 0;
      for (const [dx, dy, c] of D) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= S || ny >= S) continue;
        const ni = ny * S + nx;
        if (!ok(ni)) continue;
        if (dx && dy && (!ok(y * S + nx) || !ok(ny * S + x))) continue;
        const ng = g[cur] + c + (sail && this.h[ni] < WATER_LEVEL ? 0.2 : 0);
        if (seen[ni] === stamp && g[ni] <= ng) continue;
        seen[ni] = stamp; g[ni] = ng; from[ni] = cur;
        push(ni, ng + hfn(ni));
      }
    }
    if (!found) return null;
    const path = [];
    for (let i = goal; i !== -1 && i !== start; i = from[i]) path.push([(i % S) + 0.5, ((i / S) | 0) + 0.5]);
    path.reverse();
    // thin out straight runs
    const out = [];
    for (let k = 0; k < path.length; k++) if (k === path.length - 1 || k % 3 === 2) out.push(path[k]);
    return out;
  }

  serialize() {
    return {
      seed: this.seed,
      size: this.size,
      resAmt: Array.from(this.resAmt, (v) => Math.round(v * 10) / 10),
      res: Array.from(this.res),
      fish: Array.from(this.fish, (v) => Math.round(v * 10) / 10),
      explored: b64(this.explored),
      traffic: b64(this.traffic),
      landmasses: this.landmasses.map((l) => ({ name: l.name, discovered: l.discovered })),
    };
  }

  static deserialize(o, lang) {
    const w = new World(o.seed, lang).generate();
    const from = o.size || MAP_SIZE;
    if (from === w.size) {
      w.res.set(o.res);
      w.resAmt.set(o.resAmt);
      w.fish.set(o.fish);
      w.explored.set(unb64(o.explored, w.explored.length));
      if (o.traffic) w.traffic.set(unb64(o.traffic, w.traffic.length));
    } else {
      // a save from before the world grew: its islands become the centre of the wider world
      const M = (w.size - from) >> 1, S = w.size;
      const ex = unb64(o.explored, from * from), tr = o.traffic ? unb64(o.traffic, from * from) : null;
      for (let y = 0; y < from; y++) for (let x = 0; x < from; x++) {
        const j = y * from + x, i = (y + M) * S + x + M;
        w.res[i] = o.res[j]; w.resAmt[i] = o.resAmt[j]; w.fish[i] = o.fish[j]; w.explored[i] = ex[j];
        if (tr) w.traffic[i] = tr[j];
      }
      w.grewFrom = from;
    }
    o.landmasses.forEach((l, k) => { if (w.landmasses[k]) Object.assign(w.landmasses[k], l); });
    return w;
  }
}

function b64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return typeof btoa === 'function' ? btoa(s) : Buffer.from(s, 'binary').toString('base64');
}
function unb64(str, n) {
  const s = typeof atob === 'function' ? atob(str) : Buffer.from(str, 'base64').toString('binary');
  const u = new Uint8Array(n);
  for (let i = 0; i < Math.min(n, s.length); i++) u[i] = s.charCodeAt(i);
  return u;
}
