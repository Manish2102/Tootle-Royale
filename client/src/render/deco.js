// Giant silly scenery. Each prop is merged into one vertex-coloured mesh where possible.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { vertexMat, canvas, tex, rim, shade } from './materials.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
// small balls get fewer segments: nobody counts the facets on a nostril
export const sph = (r = 1, a = r < 0.05 ? 8 : r < 0.1 ? 12 : r < 0.2 ? 16 : 22, b = Math.ceil(a * 0.66)) => new THREE.SphereGeometry(r, a, b);
export const cyl = (a, b, h, n = 24, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open);
export const rbox = (w, h, d, r = 0.12, s = 3) => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
export const cone = (r, h, n = 20) => new THREE.ConeGeometry(r, h, n);
export const cap = (r, l, a = 6, b = 14) => new THREE.CapsuleGeometry(r, l, a, b);
export const torus = (R, r, a = 12, b = 28, arc = Math.PI * 2) => new THREE.TorusGeometry(R, r, a, b, arc);
export const lathe = (pts, n = 28) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);

/** parts: [geometry, colour, {p, r, s}] → one geometry with vertex colours. */
export function fuse(parts) {
  const out = parts.map(([g, color, t = {}]) => {
    let q = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k);
    const r = t.r || [0, 0, 0]; E.set(r[0], r[1], r[2], r[3] || 'XYZ'); Q.setFromEuler(E); V.set(...(t.p || [0, 0, 0])); S.set(...(Array.isArray(t.s) ? t.s : [t.s || 1, t.s || 1, t.s || 1]));
    q.applyMatrix4(M.compose(V, Q, S));
    const c = new THREE.Color(color), n = q.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    q.setAttribute('color', new THREE.BufferAttribute(a, 3)); return q;
  });
  return mergeVertices(mergeGeometries(out, false), 1e-4);
}
const geoCache = new Map();
export const isShared = (g) => { for (const v of geoCache.values()) if (v === g) return true; return false; };
export const cached = (key, fn) => { if (!geoCache.has(key)) geoCache.set(key, fn()); return geoCache.get(key); };
const mesh = (key, parts, kind) => { const m = new THREE.Mesh(cached(key, () => fuse(parts())), vertexMat(kind)); m.castShadow = m.receiveShadow = true; return m; };

export const BUILD = {
  duck: () => mesh('duck', () => [
    [sph(1, 32, 20), '#ffd21f', { p: [0, 0.35, 0], s: [0.62, 0.46, 0.8] }], [sph(0.42, 28, 18), '#ffd21f', { p: [0, 1.02, 0.42] }], [cone(0.34, 0.6), '#ffd21f', { p: [0, 0.62, -0.72], r: [-0.9, 0, 0] }],
    [sph(0.2), '#ff8a1f', { p: [0, 0.96, 0.83], s: [1.15, 0.42, 1] }], [sph(0.075), '#1b1630', { p: [0.2, 1.14, 0.77] }], [sph(0.075), '#1b1630', { p: [-0.2, 1.14, 0.77] }], [sph(0.03), '#fff', { p: [0.215, 1.17, 0.84] }], [sph(0.03), '#fff', { p: [-0.185, 1.17, 0.84] }],
    [sph(0.4), '#ffc400', { p: [0.55, 0.45, -0.08], s: [0.35, 0.55, 0.95] }], [sph(0.4), '#ffc400', { p: [-0.55, 0.45, -0.08], s: [0.35, 0.55, 0.95] }],
  ]),
  roll: () => mesh('roll', () => [
    [lathe([[0.18, -0.45], [0.46, -0.45], [0.5, -0.41], [0.5, 0.41], [0.46, 0.45], [0.18, 0.45]], 40), '#fffdf8', { r: [0, 0, Math.PI / 2] }], [cyl(0.19, 0.19, 0.94, 24, true), '#c8925a', { r: [0, 0, Math.PI / 2] }],
    [cyl(0.17, 0.17, 0.92), '#7b5230', { r: [0, 0, Math.PI / 2] }], [rbox(0.88, 1.2, 0.03, 0.01), '#ffffff', { p: [0, -0.55, 0.49] }], [rbox(0.88, 0.5, 0.03, 0.01), '#fff7ef', { p: [0, -1.3, 0.6], r: [-0.45, 0, 0] }],
  ], 'matte'),
  can: () => {
    const g = new THREE.Group(), body = mesh('can', () => [[lathe([[0, -0.72], [0.48, -0.72], [0.5, -0.69], [0.5, -0.64], [0.47, -0.6], [0.47, 0.6], [0.5, 0.64], [0.5, 0.69], [0.46, 0.7], [0.44, 0.64], [0, 0.64]], 36), '#dfe6f0']], 'metal'); g.add(body);
    const t = cached('canTex', () => tex(canvas(1024, 512, (c, w, h) => {
      const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#ff5a3c'); gr.addColorStop(1, '#d92243'); c.fillStyle = gr; c.fillRect(0, 0, w, h); c.fillStyle = '#ffe15a'; c.fillRect(0, h * 0.06, w, h * 0.07); c.fillRect(0, h * 0.87, w, h * 0.07);
      for (const x of [0.25, 0.75]) { c.save(); c.translate(w * x, h * 0.5); c.textAlign = 'center'; c.fillStyle = '#fff'; c.strokeStyle = '#7a0f2b'; c.lineWidth = 18; c.lineJoin = 'round'; c.font = '150px "Lilita One", Impact, sans-serif'; c.strokeText('BEANS', 0, 30); c.fillText('BEANS', 0, 30); c.font = '44px "Lilita One", Impact, sans-serif'; c.fillStyle = '#ffe15a'; c.fillText('now with extra thrust', 0, 110); c.restore(); }
    })));
    const lab = new THREE.Mesh(cached('canLab', () => cyl(0.478, 0.478, 1.1, 40, true)), cached('canMat', () => rim(new THREE.MeshStandardMaterial({ map: t, roughness: 0.35 })))); lab.castShadow = true; g.add(lab); return g;
  },
  plunger: () => mesh('plunger', () => [[cyl(0.055, 0.065, 1.5), '#e2a866', { p: [0, 1.05, 0] }], [sph(0.08), '#e2a866', { p: [0, 1.8, 0] }], [lathe([[0.5, 0], [0.52, 0.06], [0.45, 0.2], [0.3, 0.34], [0.12, 0.4], [0.1, 0.5], [0, 0.52]]), '#e63946']]),
  candy: () => {
    const g = new THREE.Group(); g.add(mesh('candyStick', () => [[cyl(0.05, 0.05, 1.5), '#ffffff', { p: [0, 0.6, 0] }]]));
    const t = cached('swirl', () => tex(canvas(256, 256, (c, w) => { c.translate(w / 2, w / 2); const cs = ['#ff5fa2', '#ffffff', '#ffd23f', '#ffffff', '#6ec6ff', '#ffffff']; for (let i = 0; i < 12; i++) { c.fillStyle = cs[i % 6]; c.beginPath(); for (let r = 0; r <= 1; r += 0.05) c.lineTo(Math.cos(i * 0.5236 + r * 2.4) * r * 182, Math.sin(i * 0.5236 + r * 2.4) * r * 182); for (let r = 1; r >= 0; r -= 0.05) c.lineTo(Math.cos((i + 1) * 0.5236 + r * 2.4) * r * 182, Math.sin((i + 1) * 0.5236 + r * 2.4) * r * 182); c.fill(); } }), false));
    const d = new THREE.Mesh(cached('candyDisc', () => { const q = sph(0.55, 36, 18); q.scale(1, 1, 0.28); const p = q.attributes.position, u = q.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 1.1 + 0.5, p.getY(i) / 1.1 + 0.5); return q; }), cached('candyMat', () => rim(new THREE.MeshStandardMaterial({ map: t, roughness: 0.15 })))); d.position.y = 1.75; d.castShadow = true; g.add(d); g.userData.spin = d; return g;
  },
  balloon: () => {
    const g = new THREE.Group(), t = cached('balTex', () => tex(canvas(512, 256, (c, w, h) => { const cs = ['#ff5277', '#fff4e0', '#ffd23f', '#fff4e0', '#4fb7ff', '#fff4e0', '#a16bff', '#fff4e0']; cs.forEach((q, i) => { c.fillStyle = q; c.fillRect(i * w / 8, 0, w / 8 + 1, h); }); })));
    const b = new THREE.Mesh(cached('balGeo', () => lathe([[0.16, -1.15], [0.3, -0.95], [0.72, -0.45], [0.98, 0.1], [0.94, 0.5], [0.68, 0.86], [0.3, 1.03], [0, 1.06]], 40)), cached('balMat', () => rim(new THREE.MeshStandardMaterial({ map: t, roughness: 0.4, side: THREE.DoubleSide })))); g.add(b);
    g.add(mesh('basket', () => [[rbox(0.34, 0.26, 0.34, 0.06), '#b9793f', { p: [0, -1.62, 0] }], ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => [cyl(0.012, 0.012, 0.5, 6), '#6d4a2a', { p: [x * 0.15, -1.3, z * 0.15] }])], 'matte')); return g;
  },
  toilet: () => mesh('toilet', () => [
    [lathe([[0, 0], [0.3, 0], [0.32, 0.05], [0.22, 0.25], [0.2, 0.36], [0.4, 0.62], [0.44, 0.72], [0.36, 0.73], [0.3, 0.6], [0, 0.45]], 32), '#ffffff', { s: [1, 1, 1.15], p: [0, 0, 0.1] }], [torus(0.37, 0.065, 12, 32), '#ffb3d1', { p: [0, 0.76, 0.1], r: [Math.PI / 2, 0, 0], s: [1, 1.15, 1] }],
    [rbox(0.82, 0.62, 0.3, 0.09), '#ffffff', { p: [0, 1.0, -0.42] }], [rbox(0.88, 0.1, 0.36, 0.05), '#f1f5ff', { p: [0, 1.35, -0.42] }], [rbox(0.68, 0.8, 0.07, 0.03), '#ffb3d1', { p: [0, 1.15, -0.2], r: [-0.12, 0, 0] }], [sph(0.06), '#ffd23f', { p: [0.2, 1.43, -0.42] }], [cyl(0.31, 0.31, 0.02), '#6fd3ff', { p: [0, 0.55, 0.1], s: [1, 1, 1.15] }],
  ]),
  mesa: () => mesh('mesa', () => { const r = [[0, 0.62, 0.5, '#c2543a'], [0.42, 0.5, 0.4, '#e07a45'], [0.8, 0.46, 0.4, '#b9482f'], [1.16, 0.4, 0.34, '#f09a55'], [1.46, 0.34, 0.28, '#cf5c3a']]; return r.map(([y, R, h, c], i) => [cyl(R * 0.92, R, h, 9 + i), c, { p: [0, y + h / 2, 0], r: [0, i * 0.7, 0] }]); }, 'matte'),
  cactus: () => mesh('cactus', () => [[cap(0.16, 1.1), '#3fae5a', { p: [0, 0.7, 0] }], [cap(0.1, 0.3), '#3fae5a', { p: [0.32, 0.95, 0] }], [cap(0.1, 0.22), '#3fae5a', { p: [0.2, 0.75, 0], r: [0, 0, 1.57] }], [cap(0.09, 0.25), '#46bd63', { p: [-0.3, 0.75, 0] }], [cap(0.09, 0.18), '#46bd63', { p: [-0.18, 0.58, 0], r: [0, 0, 1.57] }], [sph(0.1), '#ff5fa2', { p: [0, 1.44, 0] }]], 'matte'),
  burrito: () => mesh('burrito', () => [[cap(0.3, 0.8, 8, 24), '#f3d6a0', { r: [0, 0, Math.PI / 2 + 0.2] }], [cyl(0.325, 0.325, 0.62, 28, true), '#dfe7f2', { p: [-0.3, -0.06, 0], r: [0, 0, Math.PI / 2 + 0.2] }], [sph(0.3), '#dfe7f2', { p: [-0.62, -0.13, 0], s: [0.9, 1.05, 1.05] }], [sph(0.2), '#6ab04c', { p: [0.62, 0.14, 0.06], s: [0.7, 1, 1] }], [sph(0.15), '#e84a3a', { p: [0.67, 0.2, -0.08] }], [sph(0.13), '#7a4a2a', { p: [0.68, 0.02, 0] }], ...[0, 1, 2, 3].map((i) => [sph(0.035), '#c98d4a', { p: [0.05 + i * 0.1, 0.27 + (i % 2) * 0.02, 0.1 - i * 0.06] }])]),
  toaster: () => mesh('toaster', () => [[rbox(1.5, 1, 0.9, 0.25), '#ff6b57', { p: [0, 0.55, 0] }], [rbox(1.2, 0.06, 0.18, 0.03), '#3a2a3a', { p: [0, 1.05, 0.18] }], [rbox(1.2, 0.06, 0.18, 0.03), '#3a2a3a', { p: [0, 1.05, -0.18] }], [rbox(0.95, 0.8, 0.14, 0.1), '#f2b263', { p: [0, 1.25, 0.18] }], [rbox(0.82, 0.66, 0.15, 0.1), '#ffd995', { p: [0, 1.25, 0.18] }], [rbox(0.95, 0.8, 0.14, 0.1), '#f2b263', { p: [0, 1.1, -0.18] }], [rbox(0.12, 0.2, 0.14, 0.04), '#fff', { p: [0.8, 0.7, 0] }], [cyl(0.12, 0.12, 0.08), '#fff', { p: [0.4, 0.4, 0.46], r: [1.57, 0, 0] }], [sph(0.09), '#2b2138', { p: [-0.35, 0.62, 0.44] }], [sph(0.09), '#2b2138', { p: [0, 0.62, 0.44] }]]),
  egg: () => mesh('egg', () => [[sph(1, 32, 12), '#ffffff', { s: [1.3, 0.12, 1.1] }], [sph(1, 28, 12), '#fffef6', { s: [0.8, 0.14, 0.7], p: [0.7, 0, 0.5] }], [sph(0.5, 28, 16), '#ffb400', { s: [1, 0.55, 1], p: [0, 0.1, 0] }]]),
  speaker: () => mesh('speaker', () => [[rbox(1, 1.7, 0.7, 0.1), '#2b2250', { p: [0, 0.85, 0] }], [cyl(0.36, 0.36, 0.06), '#ff4fd8', { p: [0, 0.55, 0.36], r: [1.57, 0, 0] }], [cyl(0.28, 0.28, 0.08), '#150c30', { p: [0, 0.55, 0.37], r: [1.57, 0, 0] }], [sph(0.12), '#ff4fd8', { p: [0, 0.55, 0.4] }], [cyl(0.2, 0.2, 0.06), '#22d3ee', { p: [0, 1.25, 0.36], r: [1.57, 0, 0] }], [cyl(0.14, 0.14, 0.08), '#150c30', { p: [0, 1.25, 0.37], r: [1.57, 0, 0] }]]),
  discoball: () => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.08, flatShading: true, emissive: '#7a4bff', emissiveIntensity: 0.25 })); m.userData.rot = 0.6; return m; },
  tree: () => mesh('tree', () => [[cyl(0.12, 0.17, 0.9, 10), '#9a6238', { p: [0, 0.45, 0] }], [sph(0.62, 12, 8), '#4ecb62', { p: [0, 1.3, 0] }], [sph(0.45, 10, 7), '#63dc74', { p: [0.38, 1.05, 0.12] }], [sph(0.42, 10, 7), '#3dbb55', { p: [-0.36, 1.1, -0.1] }], [sph(0.36, 10, 7), '#78e886', { p: [0.06, 1.75, 0.08] }], ...[[0.5, 1.35, 0.3], [-0.3, 1.5, 0.4], [0.1, 1.15, 0.6]].map((p) => [sph(0.085, 7, 5), '#ff5fa2', { p }])], 'matte'),
  palm: () => mesh('palm', () => [...Array.from({ length: 6 }, (_, i) => [cyl(0.1 - i * 0.008, 0.13 - i * 0.008, 0.48, 9), i % 2 ? '#b98350' : '#a8723f', { p: [i * i * 0.022, 0.22 + i * 0.42, 0], r: [0, 0, -i * 0.05] }]), ...Array.from({ length: 7 }, (_, i) => { const a = i / 7 * 6.283; return [sph(1, 10, 6), i % 2 ? '#35b356' : '#48c968', { p: [0.72 + Math.cos(a) * 0.55, 2.62 - 0.1, Math.sin(a) * 0.55], r: [0, -a, -0.45], s: [0.68, 0.05, 0.17] }]; }), [sph(0.1), '#8a5a35', { p: [0.8, 2.5, 0.12] }], [sph(0.1), '#8a5a35', { p: [0.66, 2.48, -0.1] }]], 'matte'),
  cloudpuff: () => mesh('cloudpuff', () => [[sph(0.6), '#ffffff', {}], [sph(0.45), '#fff6fb', { p: [0.6, -0.1, 0] }], [sph(0.42), '#fff6fb', { p: [-0.6, -0.12, 0.05] }], [sph(0.35), '#ffffff', { p: [0.25, 0.3, 0.1] }]], 'matte'),
  throne: () => mesh('throne', () => [[lathe([[0, 0], [0.36, 0], [0.38, 0.06], [0.26, 0.25], [0.24, 0.36], [0.46, 0.62], [0.5, 0.74], [0.4, 0.75], [0.34, 0.6], [0, 0.45]], 36), '#ffc61a', { s: [1, 1, 1.12], p: [0, 0, 0.1] }], [torus(0.43, 0.07, 12, 36), '#ff4d6d', { p: [0, 0.79, 0.1], r: [1.57, 0, 0], s: [1, 1.12, 1] }], [rbox(1, 1.7, 0.22, 0.1), '#ffc61a', { p: [0, 1.35, -0.5] }], [rbox(0.74, 1.2, 0.12, 0.06), '#ff4d6d', { p: [0, 1.35, -0.4] }], ...[-1, 0, 1].map((i) => [cone(0.15, 0.4), '#ffd84d', { p: [i * 0.36, 2.35 + (i ? 0 : 0.12), -0.5] }]), ...[-1, 0, 1].map((i) => [sph(0.085), ['#2ec4ff', '#ff4d6d', '#7ddc3a'][i + 1], { p: [i * 0.36, 2.58 + (i ? 0 : 0.12), -0.5] }]), [rbox(0.2, 0.18, 0.8, 0.07), '#ffd84d', { p: [0.6, 0.95, -0.05] }], [rbox(0.2, 0.18, 0.8, 0.07), '#ffd84d', { p: [-0.6, 0.95, -0.05] }]], 'metal'),
  cork: () => mesh('cork', () => [[cyl(0.34, 0.26, 0.55, 20), '#d9a066'], [cyl(0.36, 0.34, 0.08, 20), '#eab77a', { p: [0, 0.28, 0] }], ...[[0.2, 0.1, 0.25], [-0.22, -0.08, 0.21], [0.05, -0.16, 0.28], [-0.1, 0.12, -0.3], [0.29, -0.02, -0.1]].map((p) => [sph(0.035), '#a86f3a', { p }])], 'matte'),
  rock: () => mesh('rock', () => { const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i); const k = 1 + 0.13 * Math.sin(V.x * 4 + V.y * 3) * Math.cos(V.z * 4.3) + 0.08 * Math.sin(V.y * 7); V.multiplyScalar(k); p.setXYZ(i, V.x, V.y, V.z); } g.computeVertexNormals(); return [[g, '#9aa7bd'], [sph(0.55), '#67c95b', { p: [0.1, 0.62, 0], s: [1, 0.5, 1] }], [sph(0.3), '#7fdc6c', { p: [-0.4, 0.55, 0.3], s: [1, 0.5, 1] }]]; }, 'matte'),
  log: () => mesh('log', () => [[cyl(0.75, 0.75, 6.4, 18), '#a36a3c', { r: [0, 0, 1.5708] }], [cyl(0.66, 0.66, 6.46, 18), '#f0c98c', { r: [0, 0, 1.5708] }], [cyl(0.36, 0.36, 6.5, 18), '#d9a566', { r: [0, 0, 1.5708] }], [torus(0.77, 0.09, 8, 20), '#ff5964', { r: [0, 1.5708, 0], p: [1.6, 0, 0] }], [torus(0.77, 0.09, 8, 20), '#ff5964', { r: [0, 1.5708, 0], p: [-1.6, 0, 0] }]], 'matte'),
};

/** Finish arch: inflatable tube + chequered FINISH banner. */
BUILD.arch = (o) => {
  const w = o.w || 16, h = 6.4, g = new THREE.Group(), curve = new THREE.CatmullRomCurve3([[-w / 2, 0], [-w / 2, h * 0.6], [-w / 2 + 1.4, h * 0.95], [0, h + 0.5], [w / 2 - 1.4, h * 0.95], [w / 2, h * 0.6], [w / 2, 0]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const t = cached('archTex', () => tex(canvas(256, 64, (c) => { ['#ff5fa2', '#ffffff', '#ffd23f', '#ffffff'].forEach((q, i) => { c.fillStyle = q; c.fillRect(i * 64, 0, 64, 64); }); }))); t.repeat.set(4, 1);
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 60, 0.62, 16), rim(new THREE.MeshStandardMaterial({ map: t, roughness: 0.3 }))); tube.castShadow = true; g.add(tube);
  const bt = cached('finTex', () => tex(canvas(1024, 256, (c, W, H) => { for (let i = 0; i < 32; i++) for (let j = 0; j < 8; j++) { c.fillStyle = (i + j) % 2 ? '#2a1650' : '#ffffff'; c.fillRect(i * 32, j * 32, 32, 32); } c.fillStyle = '#ff3d8b'; c.beginPath(); c.roundRect(170, 34, W - 340, H - 68, 50); c.fill(); c.fillStyle = '#fff'; c.font = '150px "Lilita One", Impact, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('FINISH', W / 2, H / 2 + 8); }), false));
  const b = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(w * 0.72, 11), Math.min(w * 0.18, 2.75)), new THREE.MeshStandardMaterial({ map: bt, roughness: 0.6, side: THREE.DoubleSide })); b.position.y = h - 1.5; b.rotation.y = Math.PI; g.add(b); return g;
};
BUILD.checkpoint = (o) => {
  const g = new THREE.Group(), w = (o.w || 10) / 2 - 0.5;
  for (const s of [-1, 1]) { const m = mesh('flag', () => [[cyl(0.08, 0.08, 2.6, 10), '#ffffff', { p: [0, 1.3, 0] }], [sph(0.16), '#ffd23f', { p: [0, 2.68, 0] }], [rbox(0.9, 0.6, 0.06, 0.03), '#7c4dff', { p: [0.48, 2.2, 0] }], [rbox(0.3, 0.2, 0.08, 0.02), '#ffffff', { p: [0.4, 2.2, 0] }]]); m.position.x = s * w; m.rotation.y = s > 0 ? Math.PI : 0; g.add(m); } return g;
};
BUILD.pipe = (o) => {
  const h = (o.h || 30) / (o.s || 1), g = new THREE.Group();
  const p = new THREE.Mesh(fuse([[cyl(1, 1, h, 20), '#3f9c6b', { p: [0, h / 2, 0] }], [cyl(1.25, 1.25, 0.7, 20), '#54bd83', { p: [0, h * 0.86, 0] }], [cyl(1.25, 1.25, 0.7, 20), '#54bd83', { p: [0, h * 0.3, 0] }], [cyl(0.75, 0.75, 1.8, 18), '#54bd83', { p: [0, h * 0.6, 1.2], r: [1.57, 0, 0] }], [cyl(0.9, 0.9, 0.35, 18), '#7be0a5', { p: [0, h * 0.6, 2.1], r: [1.57, 0, 0] }]]), vertexMat('gloss')); p.castShadow = true; g.add(p);
  const s = new THREE.Mesh(cyl(0.5, 0.75, h * 0.6, 12), new THREE.MeshStandardMaterial({ color: '#9be81f', emissive: '#6fc400', emissiveIntensity: 0.55, roughness: 0.15 })); s.position.set(0, h * 0.3, 2.35); g.add(s); g.userData.ooze = s; return g;
};
BUILD.stands = (o) => {
  const g = new THREE.Group(), w = o.w || 50, parts = [];
  for (let i = 0; i < 5; i++) parts.push([rbox(w, 1.6, 3, 0.2), i % 2 ? '#f5f7ff' : o.c, { p: [0, i * 1.5, -i * 2.6] }]);
  const m = new THREE.Mesh(fuse(parts), vertexMat('matte')); m.receiveShadow = true; g.add(m);
  const n = 170, crowd = new THREE.InstancedMesh(cached('fan', () => fuse([[cap(0.42, 0.6, 5, 12), '#ffffff', { p: [0, 0.6, 0] }]])), rim(new THREE.MeshStandardMaterial({ roughness: 0.4, vertexColors: true })), n), c = new THREE.Color(), D = new THREE.Object3D(); crowd.userData.base = [];
  for (let i = 0; i < n; i++) { const r = i % 5, x = (Math.random() - 0.5) * (w - 2); D.position.set(x, r * 1.5 + 0.8, -r * 2.6 + 0.3); D.updateMatrix(); crowd.setMatrixAt(i, D.matrix); crowd.userData.base.push([x, r * 1.5 + 0.8, -r * 2.6 + 0.3, Math.random() * 6.28]); crowd.setColorAt(i, c.set(Math.random() < 0.6 ? shade(o.c, (Math.random() - 0.3) * 0.2) : ['#ffd23f', '#7ddc3a', '#b07bff', '#ff9f1c'][i % 4])); }
  g.add(crowd); g.userData.crowd = crowd; return g;
};
BUILD.flood = () => { const g = new THREE.Group(), m = mesh('flood', () => [[cyl(0.35, 0.5, 22, 12), '#e8edf7', { p: [0, 11, 0] }], [rbox(5, 3, 0.8, 0.2), '#3a3f5c', { p: [0, 23, 0] }]]); g.add(m); const l = new THREE.InstancedMesh(new THREE.CircleGeometry(0.55, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.9, 2.5), side: THREE.DoubleSide }), 6), D = new THREE.Object3D(); for (let i = 0; i < 6; i++) { D.position.set((i % 3 - 1) * 1.5, 22.3 + Math.floor(i / 3) * 1.4, 0.45); D.updateMatrix(); l.setMatrixAt(i, D.matrix); } g.add(l); return g; };
BUILD.bubbles = (o) => {
  const n = o.n || 50, m = new THREE.InstancedMesh(sph(0.5, 14, 10), new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0, metalness: 0, transparent: true, opacity: 0.28, envMapIntensity: 2.5, iridescence: 1, iridescenceIOR: 1.35 }), n);
  m.userData.bub = Array.from({ length: n }, () => [(Math.random() - 0.5) * o.w, Math.random() * 40, (Math.random() - 0.5) * o.d, 0.4 + Math.random() * 1.4, 0.8 + Math.random() * 1.6]); m.frustumCulled = false; return m;
};

const D = new THREE.Object3D();
export class DecoSet {
  constructor(list) {
    this.group = new THREE.Group(); this.anim = [];
    for (const d of list) {
      const fn = BUILD[d.type]; if (!fn) continue;
      const m = fn(d); m.position.set(d.x, d.y, d.z); if (d.type !== 'arch' && d.type !== 'checkpoint' && d.type !== 'stands' && d.type !== 'bubbles') m.scale.setScalar(d.s || 1);
      m.rotation.y = (d.ry || 0) + (d.yaw || 0); if (d.s > 4) m.traverse((q) => { q.castShadow = false; });
      this.group.add(m); this.anim.push({ m, d, y: d.y, ph: Math.random() * 6.28 });
    }
  }
  update(time, dt, liquidY) {
    for (const { m, d, y, ph } of this.anim) {
      const u = m.userData;
      if (d.float) { m.position.y = Math.max(y, liquidY + 0.2) + Math.sin(time * 0.9 + ph) * 0.35; m.rotation.z = Math.sin(time * 0.7 + ph) * 0.06; } else if (d.type === 'balloon') { m.position.y = y + Math.sin(time * 0.5 + ph) * 1.2; m.rotation.y += dt * 0.15; }
      if (u.rot) m.rotation.y += dt * u.rot; if (u.spin) u.spin.rotation.z += dt * 0.5; if (u.ooze) u.ooze.scale.x = u.ooze.scale.z = 1 + Math.sin(time * 4 + ph) * 0.08;
      if (u.crowd) { const b = u.crowd.userData.base, hype = u.hype || 0; for (let i = 0; i < b.length; i++) { const q = b[i]; D.position.set(q[0], q[1] + Math.abs(Math.sin(time * (3 + hype * 3) + q[3])) * (0.15 + hype * 0.9), q[2]); D.rotation.z = Math.sin(time * 3 + q[3]) * 0.12; D.updateMatrix(); u.crowd.setMatrixAt(i, D.matrix); } u.crowd.instanceMatrix.needsUpdate = true; u.hype = Math.max(0, hype - dt * 0.3); }
      if (u.bub) { for (let i = 0; i < u.bub.length; i++) { const b = u.bub[i]; b[1] += b[4] * dt; if (b[1] > 42) b[1] = 0; D.position.set(b[0] + Math.sin(time + i) * 0.6, b[1], b[2] + Math.cos(time * 0.8 + i) * 0.6); D.rotation.z = 0; D.scale.setScalar(b[3]); D.updateMatrix(); m.setMatrixAt(i, D.matrix); } D.scale.setScalar(1); m.instanceMatrix.needsUpdate = true; }
    }
  }
}
