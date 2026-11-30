// Cel-shading helpers: stepped toon ramp, inverted-hull outlines and
// vertex-coloured merged geometry for chunky low-poly props.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function makeRamp() {
  const data = new Uint8Array([110, 110, 110, 255, 190, 190, 190, 255, 255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}
export const RAMP = makeRamp();

export function toon(color = 0xffffff, opts = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: RAMP, ...opts });
}

export const OUTLINE_COLOR = 0x2a2238;
export function outlineMaterial(width = 0.02, color = OUTLINE_COLOR) {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.outlineWidth = { value: width };
    sh.vertexShader = 'uniform float outlineWidth;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>', 'vec3 transformed = position + normalize(normal) * outlineWidth;');
  };
  m.customProgramCacheKey = () => 'outline' + width;
  return m;
}

const _c = new THREE.Color();
export function colored(geo, color, matrix) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  _c.set(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  if (matrix) g.applyMatrix4(matrix);
  return g;
}

export function merge(parts) {
  return mergeGeometries(parts, false);
}
export function mergeGroups(parts) {
  return mergeGeometries(parts, true);
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
export function M(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _p.set(x, y, z);
  _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_p, _q, _s);
}
void _m;

// Shorthand geometry constructors
export const G = {
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  cyl: (rt, rb, h, s = 8) => new THREE.CylinderGeometry(rt, rb, h, s),
  cone: (r, h, s = 8) => new THREE.ConeGeometry(r, h, s),
  sphere: (r, w = 10, h = 8) => new THREE.SphereGeometry(r, w, h),
  ico: (r, d = 0) => new THREE.IcosahedronGeometry(r, d),
  dodeca: (r) => new THREE.DodecahedronGeometry(r, 0),
  torus: (r, t, rs = 6, ts = 12) => new THREE.TorusGeometry(r, t, rs, ts),
  lathe: (pts, s = 12) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), s),
};

// Soft radial sprite texture for glows
export function glowTexture(inner = 'rgba(255,220,140,1)', outer = 'rgba(255,140,40,0)') {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, inner);
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
