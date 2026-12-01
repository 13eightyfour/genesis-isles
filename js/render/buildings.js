// Chunky low-poly buildings. Each design is merged into one vertex-coloured
// geometry with two groups: the body (toon shaded) and "glow" parts such as
// windows and fires that light up at night.
import * as THREE from 'three';
import { toon, outlineMaterial, colored, merge, mergeGroups, M, G, glowTexture } from './toon.js';
import { topY } from './terrain.js';
import { BASE_COLORS, archFor, ageAt, civicColors, homeParts, farmParts, cropParts } from './architecture.js';

// colours of the building currently being designed (each people has its own palette)
let C = BASE_COLORS;

// triangular roof: half-width w, height h, ridge length len, base centred at (x, y, z)
function prism(w, h, len, color, x, y, z, ry = 0) {
  const r = w / 0.866;
  const sy = h / (1.5 * r);
  const m = M(x, y + 0.5 * r * sy, z, 0, ry, 0).multiply(M(0, 0, 0, 0, 0, 0, 1, sy, 1)).multiply(M(0, 0, 0, -Math.PI / 2, 0, 0));
  return colored(new THREE.CylinderGeometry(r, r, len, 3, 1), color, m);
}

function windows(list, w, h, d, rows, cols, y0, color) {
  color = color ?? C.glow;
  const out = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = -w / 2 + (c + 0.5) * (w / cols), y = y0 + r * h;
    out.push(colored(G.box(0.07, 0.08, 0.02), color, M(x, y, d / 2 + 0.006)));
    out.push(colored(G.box(0.07, 0.08, 0.02), color, M(x, y, -d / 2 - 0.006)));
  }
  list.push(...out);
}

function design(type, style, dna, tier) {
  const b = [], g = [];
  C = dna ? civicColors(dna, tier) : BASE_COLORS;
  if (type === 'farm' && dna) {
    const f = farmParts(style, dna);
    b.push(...f.b); g.push(...f.g);
    if (!g.length) g.push(colored(G.box(0.001, 0.001, 0.001), 0x000000, M(0, -2, 0)));
    return mergeGroups([merge(b), merge(g)]);
  }
  if (type === 'home' && dna) {
    const h = homeParts(style, dna);
    b.push(...h.b); g.push(...h.g);
    if (!g.length) g.push(colored(G.box(0.001, 0.001, 0.001), 0x000000, M(0, -2, 0)));
    return mergeGroups([merge(b), merge(g)]);
  }
  switch (type) {
    case 'campfire':
      for (let k = 0; k < 7; k++) b.push(colored(G.dodeca(0.06), C.dstone, M(Math.cos(k * 0.9) * 0.22, 0.04, Math.sin(k * 0.9) * 0.22)));
      b.push(colored(G.cyl(0.03, 0.03, 0.34, 5), C.dark, M(0, 0.05, 0, 0, 0.5, Math.PI / 2)), colored(G.cyl(0.03, 0.03, 0.34, 5), C.dark, M(0, 0.06, 0, 0, -0.7, Math.PI / 2)));
      break;
    case 'home':
      switch (style) {
        case 0:
          b.push(colored(G.cyl(0.28, 0.31, 0.26, 9), 0xb98b55, M(0, 0.13, 0)), colored(G.cone(0.42, 0.42, 9), C.thatch, M(0, 0.46, 0)), colored(G.box(0.13, 0.22, 0.04), C.dark, M(0, 0.11, 0.29)));
          g.push(colored(G.box(0.06, 0.06, 0.02), C.glow, M(0.17, 0.16, 0.24)));
          break;
        case 1:
          b.push(colored(G.box(0.6, 0.36, 0.5), C.stone, M(0, 0.18, 0)), prism(0.34, 0.3, 0.56, C.red, 0, 0.36, 0), colored(G.box(0.13, 0.24, 0.03), C.dark, M(0, 0.12, 0.26)));
          g.push(colored(G.box(0.08, 0.08, 0.02), C.glow, M(0.18, 0.2, 0.26)), colored(G.box(0.08, 0.08, 0.02), C.glow, M(-0.18, 0.2, 0.26)));
          break;
        case 2:
          b.push(colored(G.box(0.66, 0.44, 0.56), C.cream, M(0, 0.22, 0)), prism(0.38, 0.3, 0.62, C.slate, 0, 0.44, 0), colored(G.box(0.08, 0.26, 0.08), C.dstone, M(0.2, 0.68, 0)));
          for (const x of [-0.33, 0.33]) b.push(colored(G.box(0.04, 0.44, 0.58), C.dark, M(x, 0.22, 0)));
          b.push(colored(G.box(0.68, 0.04, 0.58), C.dark, M(0, 0.3, 0)), colored(G.box(0.13, 0.25, 0.03), C.dark, M(0, 0.125, 0.29)));
          windows(g, 0.66, 0, 0.56, 1, 3, 0.2);
          break;
        case 3:
          b.push(colored(G.box(0.56, 0.8, 0.56), 0xe8c9a0, M(0, 0.4, 0)), colored(G.cone(0.46, 0.4, 4), C.red, M(0, 1.0, 0, 0, Math.PI / 4, 0)), colored(G.box(0.14, 0.26, 0.03), C.dark, M(0, 0.13, 0.29)));
          windows(g, 0.56, 0.3, 0.56, 2, 2, 0.32);
          break;
        case 4:
          b.push(colored(G.box(0.76, 0.76, 0.6), C.brick, M(0, 0.38, 0)), colored(G.box(0.8, 0.06, 0.64), C.slate, M(0, 0.78, 0)));
          for (const x of [-0.25, 0.25]) b.push(colored(G.box(0.08, 0.22, 0.08), C.dstone, M(x, 0.9, 0.1)));
          windows(g, 0.76, 0.25, 0.6, 3, 3, 0.15);
          break;
        case 5:
          b.push(colored(G.box(0.62, 1.9, 0.62), 0xc9ccd1, M(0, 0.95, 0)), colored(G.box(0.4, 0.14, 0.4), C.metal, M(0, 1.97, 0)), colored(G.box(0.66, 0.08, 0.66), C.slate, M(0, 0.04, 0)));
          windows(g, 0.62, 0.22, 0.62, 8, 3, 0.18);
          break;
        default:
          b.push(colored(new THREE.SphereGeometry(0.44, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), C.white, M(0, 0, 0)), colored(G.cyl(0.07, 0.12, 1.6, 8), 0xe6eef5, M(0, 0.8, 0)));
          g.push(colored(G.torus(0.46, 0.03, 5, 24), 0x6ff0ff, M(0, 0.06, 0, Math.PI / 2, 0, 0)), colored(G.torus(0.16, 0.025, 5, 16), 0x6ff0ff, M(0, 1.3, 0, Math.PI / 2, 0, 0)));
          windows(g, 0.5, 0.12, 0.62, 2, 4, 0.12, 0x9ff7ff);
      }
      break;
    case 'granary':
      b.push(colored(G.cyl(0.26, 0.28, 0.5, 10), C.cream, M(0, 0.25, 0)), colored(G.cone(0.34, 0.3, 10), C.red, M(0, 0.65, 0)), colored(G.box(0.13, 0.24, 0.03), C.dark, M(0, 0.12, 0.27)));
      break;
    case 'shrine':
      for (let k = 0; k < 5; k++) b.push(colored(G.box(0.1, 0.42 + (k % 2) * 0.12, 0.08), C.dstone, M(Math.cos(k * 1.256) * 0.32, 0.22, Math.sin(k * 1.256) * 0.32, 0, -k * 1.256, 0)));
      b.push(colored(G.cyl(0.14, 0.18, 0.12, 8), C.stone, M(0, 0.06, 0)));
      g.push(colored(G.ico(0.08, 1), 0xffb3f0, M(0, 0.26, 0)));
      break;
    case 'farm':
      b.push(colored(G.box(0.94, 0.05, 0.94), C.soil, M(0, 0.025, 0)));
      for (let k = 0; k < 4; k++) b.push(colored(G.box(0.86, 0.02, 0.06), 0x6b4426, M(0, 0.055, -0.33 + k * 0.22)));
      break;
    case 'pen':
      for (const [x, z] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42], [0, -0.42], [0, 0.42], [-0.42, 0], [0.42, 0]]) b.push(colored(G.box(0.05, 0.22, 0.05), C.dark, M(x, 0.11, z)));
      for (const [x, z, r] of [[0, -0.42, 0], [0, 0.42, 0], [-0.42, 0, Math.PI / 2], [0.42, 0, Math.PI / 2]]) { b.push(colored(G.box(0.88, 0.03, 0.03), C.wood, M(x, 0.16, z, 0, r, 0))); b.push(colored(G.box(0.88, 0.03, 0.03), C.wood, M(x, 0.08, z, 0, r, 0))); }
      for (const [x, z] of [[-0.15, 0.05], [0.18, -0.12]]) { b.push(colored(G.box(0.18, 0.12, 0.12), 0xf4f1ea, M(x, 0.12, z))); b.push(colored(G.box(0.07, 0.07, 0.07), 0x3a3030, M(x + 0.11, 0.15, z))); }
      break;
    case 'mine':
      // a tunnel into the hillside, rails and a little ore cart
      b.push(colored(G.dodeca(0.38), C.dstone, M(0, 0.18, -0.12, 0.2, 0.4, 0, 1.2, 0.8, 1)));
      b.push(colored(G.box(0.3, 0.3, 0.06), C.wood, M(0, 0.15, 0.22)), colored(G.box(0.2, 0.22, 0.07), 0x1e1a24, M(0, 0.12, 0.23)));
      b.push(colored(G.box(0.36, 0.05, 0.08), C.wood, M(0, 0.31, 0.22)));
      for (const x of [-0.05, 0.05]) b.push(colored(G.box(0.012, 0.012, 0.4), C.metal, M(x, 0.01, 0.42)));
      b.push(colored(G.box(0.12, 0.07, 0.1), 0x6e6a66, M(0, 0.06, 0.48)), colored(G.sphere(0.03, 5, 4), 0xe0a030, M(0, 0.1, 0.48)));
      g.push(colored(G.box(0.04, 0.05, 0.04), C.glow, M(0.13, 0.25, 0.27)));
      break;
    case 'workshop':
      for (const [x, z] of [[-0.3, -0.25], [0.3, -0.25], [-0.3, 0.25], [0.3, 0.25]]) b.push(colored(G.box(0.05, 0.42, 0.05), C.dark, M(x, 0.21, z)));
      b.push(colored(G.box(0.72, 0.04, 0.62), C.red, M(0, 0.45, 0, 0.15, 0, 0)), colored(G.box(0.4, 0.06, 0.2), C.wood, M(-0.05, 0.2, 0)), colored(G.box(0.12, 0.12, 0.08), 0x444b55, M(0.2, 0.08, 0.1)));
      break;
    case 'dock':
      b.push(colored(G.box(0.46, 0.05, 1.3), C.wood, M(0, 0.06, 0.45)));
      for (const z of [0.1, 0.5, 0.95]) for (const x of [-0.21, 0.21]) b.push(colored(G.cyl(0.035, 0.035, 0.4, 6), C.dark, M(x, -0.1, z)));
      b.push(colored(G.box(0.22, 0.09, 0.5), 0x8a5a33, M(0.38, -0.02, 0.75)));
      break;
    case 'library':
      b.push(colored(G.box(0.74, 0.08, 0.6), C.stone, M(0, 0.04, 0)), colored(G.box(0.62, 0.42, 0.44), C.cream, M(0, 0.29, -0.04)), prism(0.36, 0.16, 0.6, C.stone, 0, 0.5, 0));
      for (const x of [-0.27, -0.09, 0.09, 0.27]) b.push(colored(G.cyl(0.035, 0.035, 0.42, 8), C.white, M(x, 0.29, 0.23)));
      windows(g, 0.62, 0, 0.44, 1, 2, 0.3);
      break;
    case 'market':
      for (const [x, z, col] of [[-0.24, -0.2, C.red], [0.24, -0.2, C.blue], [0, 0.22, C.gold]]) {
        b.push(colored(G.box(0.3, 0.14, 0.2), C.wood, M(x, 0.07, z)));
        for (const px of [-0.13, 0.13]) b.push(colored(G.box(0.03, 0.36, 0.03), C.dark, M(x + px, 0.18, z)));
        b.push(colored(G.box(0.36, 0.04, 0.28), col, M(x, 0.37, z, 0.2, 0, 0)), colored(G.box(0.12, 0.045, 0.285), C.white, M(x, 0.372, z, 0.2, 0, 0)));
      }
      break;
    case 'forge':
      b.push(colored(G.box(0.62, 0.36, 0.5), C.dstone, M(0, 0.18, 0)), colored(G.box(0.18, 0.7, 0.18), C.brick, M(0.2, 0.55, -0.1)), prism(0.32, 0.2, 0.54, C.slate, -0.06, 0.36, 0));
      g.push(colored(G.box(0.2, 0.14, 0.03), 0xff8a3d, M(-0.1, 0.12, 0.26)));
      break;
    case 'temple':
      b.push(colored(G.box(0.92, 0.08, 0.86), C.stone, M(0, 0.04, 0)), colored(G.box(0.82, 0.08, 0.76), C.stone, M(0, 0.12, 0)), colored(G.box(0.66, 0.5, 0.56), C.cream, M(0, 0.41, -0.04)));
      for (const x of [-0.33, -0.2, -0.07, 0.07, 0.2, 0.33]) b.push(colored(G.cyl(0.035, 0.04, 0.52, 8), C.white, M(x, 0.42, 0.33)));
      b.push(prism(0.46, 0.2, 0.84, 0xd8cdb8, 0, 0.66, 0), colored(G.box(0.12, 0.12, 0.02), C.gold, M(0, 0.8, 0.42)));
      g.push(colored(G.box(0.14, 0.22, 0.02), C.glow, M(0, 0.28, 0.25)));
      break;
    case 'university':
      b.push(colored(G.box(0.84, 0.5, 0.6), 0xe0d2b4, M(0, 0.25, 0)), colored(G.box(0.24, 0.7, 0.24), 0xe0d2b4, M(0, 0.6, 0)), colored(new THREE.SphereGeometry(0.16, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), C.blue, M(0, 0.95, 0)));
      windows(g, 0.84, 0.2, 0.6, 2, 4, 0.14);
      g.push(colored(G.cyl(0.07, 0.07, 0.02, 12), C.white, M(0, 0.72, 0.125, Math.PI / 2, 0, 0)));
      break;
    case 'factory':
      b.push(colored(G.box(0.9, 0.42, 0.7), C.brick, M(0, 0.21, 0)));
      for (const z of [-0.22, 0, 0.22]) b.push(prism(0.12, 0.12, 0.9, C.slate, 0, 0.42, z, Math.PI / 2));
      b.push(colored(G.cyl(0.06, 0.08, 1.0, 8), C.brick, M(0.32, 0.7, -0.24)), colored(G.cyl(0.06, 0.08, 0.85, 8), C.brick, M(0.12, 0.62, -0.24)));
      windows(g, 0.9, 0, 0.7, 1, 5, 0.2);
      break;
    case 'powerplant':
      b.push(colored(G.lathe([[0.3, 0], [0.22, 0.4], [0.2, 0.62], [0.24, 0.8]], 16), 0xe6e2da, M(-0.18, 0, 0)), colored(G.box(0.4, 0.36, 0.4), C.metal, M(0.26, 0.18, 0.2)));
      g.push(colored(G.box(0.3, 0.06, 0.02), 0x8ff7ff, M(0.26, 0.26, 0.41)));
      break;
    case 'lab':
      b.push(colored(G.box(0.76, 0.06, 0.66), C.slate, M(0, 0.03, 0)), colored(G.box(0.18, 0.06, 0.18), C.metal, M(0.2, 0.68, 0.1)), colored(G.cone(0.2, 0.1, 12), C.white, M(0.2, 0.78, 0.1, Math.PI, 0, 0.5)));
      g.push(colored(G.box(0.7, 0.6, 0.6), C.glass, M(0, 0.36, 0)));
      break;
    case 'launchpad':
      b.push(colored(G.cyl(0.46, 0.5, 0.08, 16), 0x9a9a9a, M(0, 0.04, 0)));
      for (const y of [0.25, 0.55, 0.85]) b.push(colored(G.box(0.12, 0.04, 0.12), C.red, M(0.3, y, 0)));
      b.push(colored(G.box(0.05, 1.1, 0.05), C.red, M(0.34, 0.55, 0.04)), colored(G.box(0.05, 1.1, 0.05), C.red, M(0.26, 0.55, -0.04)));
      b.push(...rocketParts(0, 0.08, 0));
      break;
    case 'spaceport':
      b.push(colored(G.box(0.96, 0.05, 0.96), 0x8c8c8c, M(0, 0.025, 0)), colored(new THREE.SphereGeometry(0.34, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0xdfe6ee, M(-0.18, 0.05, -0.18)));
      b.push(colored(G.cyl(0.015, 0.015, 0.8, 5), C.metal, M(0.32, 0.4, -0.32)), colored(G.cone(0.12, 0.06, 10), C.white, M(0.32, 0.82, -0.32, Math.PI)));
      g.push(colored(G.box(0.06, 0.012, 0.8), 0x7ff0ff, M(0.3, 0.06, 0.1)), colored(G.box(0.06, 0.012, 0.8), 0x7ff0ff, M(0.12, 0.06, 0.1)));
      break;
  }
  if (!g.length) g.push(colored(G.box(0.001, 0.001, 0.001), 0x000000, M(0, -2, 0)));
  return mergeGroups([merge(b), merge(g)]);
}

// Building sizes relative to the people who use them: [horizontal, vertical].
// Small buildings grow to fit their tile; big civic ones already fill it.
const SIZE = {
  home: [1.35, 1.6], granary: [1.35, 1.6], shrine: [1.3, 1.5], workshop: [1.35, 1.55], forge: [1.35, 1.55], library: [1.3, 1.55],
  market: [1.3, 1.45], temple: [1.15, 1.45], university: [1.15, 1.45], factory: [1.1, 1.4], powerplant: [1.2, 1.5], lab: [1.15, 1.45],
  launchpad: [1.15, 1.6], spaceport: [1.05, 1.4], mine: [1.2, 1.3], campfire: [1.25, 1.25], farm: [1, 0.75], pen: [1.05, 1.3], dock: [1, 1.2],
};
export function buildingSize(type) { return SIZE[type] || [1.3, 1.5]; }

const FIXED_SIZE = new Set(['farm', 'dock', 'launchpad', 'spaceport']);
const NO_FLAG = new Set(['farm', 'pen', 'dock', 'campfire', 'launchpad', 'spaceport']);

export function rocketParts(x, y, z, s = 1) {
  return [
    colored(G.cyl(0.07 * s, 0.07 * s, 0.6 * s, 10), C.white, M(x, y + 0.3 * s, z)),
    colored(G.cone(0.07 * s, 0.2 * s, 10), C.red, M(x, y + 0.7 * s, z)),
    ...[0, 1, 2].map((k) => colored(G.box(0.02 * s, 0.14 * s, 0.1 * s), C.red, M(x + Math.cos(k * 2.1) * 0.08 * s, y + 0.07 * s, z + Math.sin(k * 2.1) * 0.08 * s, 0, -k * 2.1, 0))),
    colored(G.box(0.03 * s, 0.03 * s, 0.01), C.blue, M(x, y + 0.45 * s, z + 0.07 * s)),
  ];
}

export class Buildings {
  constructor(scene, sim) {
    this.scene = scene;
    this.sim = sim;
    this.S = sim.world.size;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.cache = new Map();
    this.meshes = new Map();
    this.bodyMat = toon(0xffffff, { vertexColors: true });
    this.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, color: 0x888888 });
    this.siteMat = toon(0xffffff, { vertexColors: true, transparent: true, opacity: 0.5 });
    this.outline = outlineMaterial(0.012);
    this.flameGeo = merge([colored(G.cone(0.12, 0.32, 7), 0xff7a2a, M(0, 0.16, 0)), colored(G.cone(0.07, 0.22, 7), 0xffe066, M(0, 0.12, 0))]);
    this.flameMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.glowTex = glowTexture();
    this.cropMat = toon(0xffffff, { vertexColors: true });
    this.cropGlowMat = toon(0xffffff, { vertexColors: true, emissive: 0x2a5a3a });
    this.flagMatBase = toon(0xffffff, { side: THREE.DoubleSide });
    this.poleGeo = G.cyl(0.006, 0.006, 0.24, 4).translate(0, 0.12, 0);
    this.poleMat = toon(0x6e4526);
    this.clothGeo = G.box(0.11, 0.07, 0.006);
  }

  geo(type, style, dna, tier) {
    const k = `${type}:${style}:${dna ? dna.key : '-'}:${type === 'home' ? '' : tier}`;
    if (!this.cache.has(k)) {
      const geo = design(type, style, dna, tier);
      geo.computeBoundingBox();
      this.cache.set(k, geo);
    }
    return this.cache.get(k);
  }

  styleOf(b) { return b.type === 'farm' ? Math.min(6, this.sim.lv('growing')) : b.style; }

  crops(dna) {
    const k = 'crop:' + dna.key;
    if (!this.cache.has(k)) {
      const c = cropParts(dna);
      const safe = (arr) => merge(arr.length ? arr : [colored(G.box(0.001, 0.001, 0.001), 0x000000, M(0, -2, 0))]);
      this.cache.set(k, { leaves: safe(c.leaves), fruit: safe(c.fruit) });
    }
    return this.cache.get(k);
  }

  dnaOf(b) {
    const s = this.sim.settlementById.get(b.settlementId);
    return archFor(this.sim, s);
  }

  create(b) {
    const grp = new THREE.Group();
    const dna = this.dnaOf(b);
    const tier = ageAt(this.sim, b.created ?? 0);
    const style = this.styleOf(b);
    const geo = this.geo(b.type, style, dna, tier);
    const mesh = new THREE.Mesh(geo, [this.bodyMat, this.glowMat]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.bid = b.id;
    mesh.userData.pick = 'building';
    const inner = new THREE.Group();
    // doors, roofs and rooms fit the bodies of whoever builds them
    const [sh, sv] = buildingSize(b.type);
    const k = FIXED_SIZE.has(b.type) ? 1 : (this.sim.species?.size || 1);
    inner.scale.set(sh * Math.min(1.12, Math.max(0.85, Math.pow(k, 0.4))), sv * Math.min(1.4, Math.max(0.8, k)), sh * Math.min(1.12, Math.max(0.85, Math.pow(k, 0.4))));
    grp.add(inner);
    inner.add(mesh);
    const out = new THREE.Mesh(geo, this.outline);
    out.userData.skipPick = true;
    inner.add(out);
    const w = this.sim.world;
    grp.position.set(b.x - this.S / 2 + 0.5, topY(w.h[w.idx(b.x, b.y)]), b.y - this.S / 2 + 0.5);
    if (b.type === 'dock') grp.rotation.y = b.rot || 0;
    else grp.rotation.y = ((b.x * 7 + b.y * 13) % 4) * Math.PI / 2 * (b.type === 'home' || b.type === 'granary' || b.type === 'shrine' ? 1 : 0);
    const rec = { grp, inner, mesh, out, style, built: b.built, type: b.type, dnaKey: dna.key };
    if (!NO_FLAG.has(b.type)) {
      const bb = geo.boundingBox;
      rec.flagMat = this.flagMatBase.clone();
      rec.flag = new THREE.Group();
      const pole = new THREE.Mesh(this.poleGeo, this.poleMat);
      const cloth = new THREE.Mesh(this.clothGeo, rec.flagMat);
      cloth.position.set(0.055, 0.16, 0);
      rec.flag.add(pole, cloth);
      rec.flag.position.set(Math.max(0.1, bb.max.x * 0.55), bb.max.y - 0.04, Math.min(0.1, bb.max.z * 0.3));
      rec.flag.visible = false;
      rec.cloth = cloth;
      inner.add(rec.flag);
    }
    if (b.type === 'campfire') {
      rec.flame = new THREE.Mesh(this.flameGeo, this.flameMat);
      rec.flame.position.y = 0.04;
      inner.add(rec.flame);
      rec.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      rec.glow.scale.setScalar(2.2);
      rec.glow.position.y = 0.3;
      inner.add(rec.glow);
    }
    if (b.type === 'farm') {
      const c = this.crops(dna);
      rec.leaves = new THREE.Mesh(c.leaves, this.cropMat);
      rec.fruit = new THREE.Mesh(c.fruit, style >= 6 ? this.cropGlowMat : this.cropMat);
      rec.leaves.castShadow = rec.fruit.castShadow = true;
      rec.leaves.position.y = rec.fruit.position.y = 0.05;
      inner.add(rec.leaves, rec.fruit);
    }
    this.group.add(grp);
    this.meshes.set(b.id, rec);
    return rec;
  }

  update(dt, time, night) {
    const sim = this.sim;
    const seen = new Set();
    const frameDna = new Map();
    for (const b of sim.buildings) {
      seen.add(b.id);
      let rec = this.meshes.get(b.id);
      if (!rec || rec.style !== this.styleOf(b) || (frameDna.get(b.settlementId) ?? (frameDna.set(b.settlementId, this.dnaOf(b).key), frameDna.get(b.settlementId))) !== rec.dnaKey) { if (rec) this.remove(b.id); rec = this.create(b); }
      if (rec.flag) {
        const s = sim.settlementById.get(b.settlementId);
        const f = s && s.factionId && b.built ? sim.factions.get(s.factionId) : null;
        rec.flag.visible = !!f;
        if (f) { if (rec.flagColor !== f.color) { rec.flagMat.color.set(f.color); rec.flagColor = f.color; } rec.cloth.rotation.y = Math.sin(time * 3 + b.id) * 0.35; }
      }
      if (!b.built) {
        rec.mesh.material = [this.siteMat, this.siteMat];
        rec.out.visible = false;
        const p = Math.max(0.12, b.progress);
        rec.mesh.scale.set(1, p, 1);
      } else if (!rec.built || rec.mesh.scale.y !== 1) {
        rec.mesh.material = [this.bodyMat, this.glowMat];
        rec.out.visible = true;
        rec.mesh.scale.set(1, 1, 1);
        rec.built = true;
        rec.pop = 0.3;
      }
      if (rec.pop > 0) { rec.pop -= dt; const s = 1 + Math.sin(rec.pop / 0.3 * Math.PI) * 0.15; rec.grp.scale.set(s, s, s); if (rec.pop <= 0) rec.grp.scale.set(1, 1, 1); }
      if (b.upgrading) rec.grp.position.y += Math.sin(time * 20) * 0.0005;
      if (rec.flame) {
        const f = 0.85 + Math.sin(time * 13 + b.id) * 0.1 + Math.sin(time * 23) * 0.06;
        rec.flame.scale.set(f, f * (1 + Math.sin(time * 9) * 0.1), f);
        rec.flame.visible = b.built;
        rec.glow.material.opacity = (0.25 + night * 0.65) * (0.9 + Math.sin(time * 11) * 0.1);
        rec.glow.visible = b.built;
      }
      if (rec.leaves) {
        // bare tilled soil → sprouts → foliage → swelling, ripening crop
        const g = b.built ? (b.growth || 0) : 0;
        const winter = sim.season === 3;
        const sprout = g < 0.04 ? 0 : Math.min(1, 0.25 + g * 1.1);
        rec.leaves.visible = sprout > 0;
        rec.leaves.scale.set(0.6 + sprout * 0.4, sprout * (winter ? 0.6 : 1), 0.6 + sprout * 0.4);
        const ripe = Math.max(0, Math.min(1, (g - 0.45) / 0.5));
        rec.fruit.visible = ripe > 0.02;
        rec.fruit.scale.set(0.3 + ripe * 0.7, 0.2 + ripe * 0.8, 0.3 + ripe * 0.7);
      }
    }
    for (const id of this.meshes.keys()) if (!seen.has(id)) this.remove(id);
    const g = 0.45 + night * 0.9;
    this.glowMat.color.setRGB(g, g, g);
  }

  remove(id) {
    const rec = this.meshes.get(id);
    if (!rec) return;
    this.group.remove(rec.grp);
    if (rec.glow) rec.glow.material.dispose();
    if (rec.flagMat) rec.flagMat.dispose();
    this.meshes.delete(id);
  }

  chimneys() {
    const out = [];
    for (const b of this.sim.buildings) {
      if (!b.built) continue;
      if (b.type === 'factory') out.push([b, 0.32, 1.22, -0.24], [b, 0.12, 1.06, -0.24]);
      else if (b.type === 'forge') out.push([b, 0.2, 0.92, -0.1]);
      else if (b.type === 'home' && b.style >= 2 && b.style <= 4 && this.sim.season === 3) out.push([b, 0.2, 0.85, 0]);
    }
    return out;
  }
}
