// The stars of the show: squashy characters with fully simulated cheeks.
import * as THREE from 'three';
import { ST } from '@shared/constants.js';
import { canvas, tex, rim, shade, vertexMat, mix } from './materials.js';
import { fuse, sph, cyl, cone, cap, rbox, torus, lathe, cached, BUILD } from './deco.js';

const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const FURRY = { hippo: '#b39ddb', pig: '#ffb3c7', frog: '#7ddc3a', bear: '#a9713f', cow: '#ffffff', skunk: '#2b2b3b', ghost: '#ffffff' };

function bodyGeo() {
  return cached('body', () => {
    const c = new THREE.CatmullRomCurve3([[0, 0.2], [0.26, 0.22], [0.44, 0.35], [0.52, 0.56], [0.505, 0.8], [0.455, 1.03], [0.43, 1.25], [0.4, 1.46], [0.31, 1.64], [0.17, 1.75], [0, 1.785]].map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal');
    return lathe(c.getPoints(30).map((p) => [Math.max(0, p.x), p.y]), 34);
  });
}
/** Canvas: u wraps around the body (front = centre), v runs feet → head. */
function bodyTexture(cos) {
  const A = cos.color, B = cos.color2, W = 512, H = 512;
  return tex(canvas(W, H, (g) => {
    const Y = (v) => H * (1 - v); g.fillStyle = A; g.fillRect(0, 0, W, H);
    const oval = (x, v, rx, rv, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(x * W, Y(v), rx * W, rv * H, 0, 0, 6.3); g.fill(); };
    const all = (fn) => { for (let i = 0; i < 46; i++) fn(((i * 0.618) % 1) * W, (i / 46) * H, i); };
    if (cos.pattern === 'belly') oval(0.5, 0.42, 0.15, 0.2, mix(B, '#ffffff', 0.15));
    if (cos.pattern === 'stripes') { g.fillStyle = B; for (let i = 0; i < 5; i++) g.fillRect(0, Y(0.2 + i * 0.13), W, H * 0.055); }
    if (cos.pattern === 'dots') all((x, y, i) => { g.fillStyle = B; g.beginPath(); g.arc(x, y, 13 + (i % 4) * 3, 0, 6.3); g.fill(); });
    if (cos.pattern === 'stars') all((x, y, i) => { g.fillStyle = B; g.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 8 : 19, a = k * Math.PI / 5 + i; g.lineTo(x + Math.sin(a) * r, y + Math.cos(a) * r); } g.fill(); });
    if (cos.pattern === 'camo') all((x, y, i) => { g.fillStyle = i % 3 ? shade(A, -0.12) : B; g.beginPath(); g.ellipse(x, y, 42, 24, i, 0, 6.3); g.ellipse(x + 26, y + 12, 26, 20, i * 2, 0, 6.3); g.fill(); });
    if (cos.pattern === 'undies') { g.fillStyle = '#ffffff'; g.fillRect(0, Y(0.47), W, H * 0.4); g.fillStyle = B === '#ffffff' ? '#ff4d6d' : B; g.fillRect(0, Y(0.485), W, H * 0.045); for (let i = 0; i < 16; i++) { g.font = '34px serif'; g.fillStyle = '#ff4d6d'; g.textAlign = 'center'; g.fillText('♥', (i + 0.5) * W / 16, Y(0.3 + (i % 2) * 0.08)); } }
    if (cos.char === 'cow') for (let i = 0; i < 12; i++) { g.fillStyle = '#2b2b3b'; g.beginPath(); g.ellipse(((i * 0.37) % 1) * W, ((i * 0.23 + 0.1) % 1) * H, 44, 34, i, 0, 6.3); g.fill(); }
    if (cos.char === 'skunk') { g.fillStyle = '#ffffff'; g.fillRect(0, 0, W * 0.07, H); g.fillRect(W * 0.93, 0, W * 0.07, H); g.fillRect(0, 0, W, H * 0.04); }
    const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(255,255,255,.16)'); gr.addColorStop(0.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(40,0,60,.2)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  }));
}

const gold = '#ffc61a';
const HATS = {
  party: () => [[cone(0.24, 0.52, 24), '#ff5fa2', { p: [0, 0.24, 0] }], [torus(0.2, 0.045, 8, 24), '#ffd23f', { p: [0, 0.05, 0], r: [1.57, 0, 0] }], [torus(0.12, 0.035, 8, 20), '#2ec4ff', { p: [0, 0.24, 0], r: [1.57, 0, 0] }], [sph(0.085), '#ffffff', { p: [0, 0.52, 0] }]],
  cone: () => [[rbox(0.56, 0.07, 0.56, 0.03), '#ff7a1f', { p: [0, 0.02, 0] }], [cyl(0.05, 0.22, 0.56), '#ff7a1f', { p: [0, 0.32, 0] }], [cyl(0.118, 0.165, 0.15), '#ffffff', { p: [0, 0.34, 0], s: [1.05, 1, 1.05] }]],
  roll: () => [[lathe([[0.09, 0], [0.24, 0], [0.26, 0.03], [0.26, 0.35], [0.24, 0.38], [0.09, 0.38]], 30), '#fffdf8'], [cyl(0.095, 0.095, 0.4), '#b9824e', { p: [0, 0.19, 0] }], [rbox(0.2, 0.46, 0.02, 0.01), '#ffffff', { p: [0.06, -0.02, 0.27], r: [-0.12, 0, 0.06] }]],
  propeller: () => [[sph(0.3, 24, 12), '#ff4d4d', { s: [1, 0.62, 1] }], [cyl(0.31, 0.31, 0.06), '#ffd23f', { p: [0, 0, 0] }], [cyl(0.02, 0.02, 0.2), '#555', { p: [0, 0.26, 0] }], [rbox(0.3, 0.03, 0.26, 0.02), '#ff4d4d', { p: [0, 0, 0.32] }]],
  chef: () => [[cyl(0.24, 0.22, 0.26), '#ffffff', { p: [0, 0.12, 0] }], ...[[0, 0], [0.15, 0.1], [-0.15, 0.1], [0.12, -0.13], [-0.12, -0.13]].map(([x, z]) => [sph(0.18), '#ffffff', { p: [x, 0.34, z] }])],
  tophat: () => [[cyl(0.4, 0.4, 0.045, 32), '#2b2138', { p: [0, 0.02, 0] }], [cyl(0.26, 0.23, 0.46, 32), '#2b2138', { p: [0, 0.26, 0] }], [cyl(0.242, 0.238, 0.09, 32), '#ff3d8b', { p: [0, 0.1, 0] }]],
  cowboy: () => [[sph(0.5, 32, 12), '#b5743a', { s: [1.02, 0.09, 0.82], p: [0, 0.03, 0] }], [cyl(0.2, 0.26, 0.3, 24), '#b5743a', { p: [0, 0.2, 0] }], [sph(0.2), '#a5652f', { p: [0, 0.35, 0], s: [1, 0.3, 1] }], [cyl(0.262, 0.265, 0.06, 24), '#5b3216', { p: [0, 0.08, 0] }], [sph(0.05), gold, { p: [0, 0.1, 0.26] }]],
  viking: () => [[sph(0.32, 28, 14), '#b9c3d6', { s: [1, 0.85, 1] }], [cyl(0.335, 0.335, 0.08, 28), '#8b5a2b', { p: [0, 0.01, 0] }], ...[-1, 1].flatMap((s) => [[cone(0.085, 0.24), '#fff3dc', { p: [s * 0.4, 0.14, 0], r: [0, 0, -s * 1.1] }], [cone(0.06, 0.24), '#fff3dc', { p: [s * 0.52, 0.3, 0], r: [0, 0, -s * 0.15] }]])],
  plunger: () => [[cyl(0.035, 0.035, 0.62), '#e2a866', { p: [0, 0.5, 0] }], [lathe([[0.3, -0.05], [0.31, 0.02], [0.24, 0.14], [0.1, 0.2], [0, 0.21]], 28), '#e63946']],
  halo: () => [[torus(0.27, 0.045, 12, 40), '#ffe98a', { p: [0, 0.28, 0], r: [1.45, 0, 0] }]],
  crown: () => [[cyl(0.28, 0.25, 0.17, 30), gold, { p: [0, 0.07, 0] }], ...Array.from({ length: 6 }, (_, i) => { const a = i * 1.0472; return [cone(0.075, 0.2, 8), gold, { p: [Math.sin(a) * 0.23, 0.24, Math.cos(a) * 0.23] }]; }), ...Array.from({ length: 6 }, (_, i) => { const a = i * 1.0472; return [sph(0.035), ['#ff4d6d', '#2ec4ff'][i % 2], { p: [Math.sin(a) * 0.23, 0.35, Math.cos(a) * 0.23] }]; })],
};
const FACES = {
  shades: () => [[rbox(0.25, 0.17, 0.07, 0.05), '#1b1630', { p: [0.15, 0, 0.02] }], [rbox(0.25, 0.17, 0.07, 0.05), '#1b1630', { p: [-0.15, 0, 0.02] }], [rbox(0.14, 0.04, 0.04, 0.01), '#1b1630', { p: [0, 0.04, 0.03] }], [rbox(0.09, 0.025, 0.01, 0.004), '#8aa4ff', { p: [0.12, 0.04, 0.062], r: [0, 0, 0.5] }], [rbox(0.09, 0.025, 0.01, 0.004), '#8aa4ff', { p: [-0.18, 0.04, 0.062], r: [0, 0, 0.5] }]],
  nerd: () => [[torus(0.125, 0.026, 10, 28), '#2b2138', { p: [0.15, 0, 0.05] }], [torus(0.125, 0.026, 10, 28), '#2b2138', { p: [-0.15, 0, 0.05] }], [rbox(0.07, 0.04, 0.04, 0.01), '#ffffff', { p: [0, 0.01, 0.06] }]],
  tash: () => [[sph(0.1), '#4a2b18', { p: [0.085, -0.145, 0.06], s: [1.25, 0.55, 0.6], r: [0, 0, -0.35] }], [sph(0.1), '#4a2b18', { p: [-0.085, -0.145, 0.06], s: [1.25, 0.55, 0.6], r: [0, 0, 0.35] }]],
  monocle: () => [[torus(0.13, 0.024, 10, 28), gold, { p: [0.15, 0, 0.06] }], [cyl(0.008, 0.008, 0.36, 6), gold, { p: [0.28, -0.2, 0.03] }]],
  mask: () => [[sph(0.2), '#4c5a3f', { p: [0, -0.2, 0.04], s: [1.1, 0.85, 0.75] }], [cyl(0.075, 0.075, 0.12), '#2f3a28', { p: [0.15, -0.23, 0.1], r: [1.2, 0, -0.5] }], [cyl(0.075, 0.075, 0.12), '#2f3a28', { p: [-0.15, -0.23, 0.1], r: [1.2, 0, 0.5] }], [torus(0.135, 0.03, 10, 26), '#2f3a28', { p: [0.15, 0, 0.05] }], [torus(0.135, 0.03, 10, 26), '#2f3a28', { p: [-0.15, 0, 0.05] }]],
  clown: () => [[sph(0.095), '#ff2d3f', { p: [0, -0.1, 0.1] }]],
  star: () => { const s = new THREE.Shape(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 0.075 : 0.17, a = k * Math.PI / 5; s[k ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); } const g = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 1 }); return [[g, '#ff3d8b', { p: [0.16, 0, 0.02] }], [g, '#ff3d8b', { p: [-0.16, 0, 0.02] }]]; },
};
/** Ears, snouts, tails. Coordinates are in torso space. */
function features(cos) {
  const c = cos.color, d = shade(c, -0.12), l = mix(c, '#ffffff', 0.4);
  switch (cos.char) {
    case 'hippo': return [[sph(0.3, 26, 18), l, { p: [0, 1.12, 0.4], s: [1.12, 0.72, 0.85] }], [sph(0.045), d, { p: [0.12, 1.24, 0.62] }], [sph(0.045), d, { p: [-0.12, 1.24, 0.62] }], [rbox(0.08, 0.11, 0.05, 0.02), '#fff', { p: [0.1, 0.93, 0.58] }], [rbox(0.08, 0.11, 0.05, 0.02), '#fff', { p: [-0.1, 0.93, 0.58] }], [sph(0.11), c, { p: [0.25, 1.7, 0], s: [1, 1.1, 0.6] }], [sph(0.11), c, { p: [-0.25, 1.7, 0], s: [1, 1.1, 0.6] }], [sph(0.06), l, { p: [0.25, 1.7, 0.05] }], [sph(0.06), l, { p: [-0.25, 1.7, 0.05] }]];
    case 'pig': return [[cyl(0.15, 0.17, 0.16, 24), l, { p: [0, 1.16, 0.45], r: [1.57, 0, 0] }], [sph(0.035), d, { p: [0.055, 1.17, 0.535], s: [1, 1.5, 0.5] }], [sph(0.035), d, { p: [-0.055, 1.17, 0.535], s: [1, 1.5, 0.5] }], [cone(0.13, 0.26, 12), c, { p: [0.24, 1.72, 0.04], r: [0.35, 0, -0.5] }], [cone(0.13, 0.26, 12), c, { p: [-0.24, 1.72, 0.04], r: [0.35, 0, 0.5] }], [torus(0.075, 0.028, 8, 16, 5), l, { p: [0, 0.82, -0.54], r: [0, 0.8, 0] }]];
    case 'frog': return [[sph(0.17), c, { p: [0.2, 1.68, 0.12] }], [sph(0.17), c, { p: [-0.2, 1.68, 0.12] }], [sph(0.12), '#fff', { p: [0.21, 1.72, 0.21] }], [sph(0.12), '#fff', { p: [-0.21, 1.72, 0.21] }], [sph(0.06), '#1b1630', { p: [0.21, 1.73, 0.3] }], [sph(0.06), '#1b1630', { p: [-0.21, 1.73, 0.3] }]];
    case 'bear': return [[sph(0.15), c, { p: [0.28, 1.68, 0], s: [1, 1, 0.6] }], [sph(0.15), c, { p: [-0.28, 1.68, 0], s: [1, 1, 0.6] }], [sph(0.085), l, { p: [0.28, 1.69, 0.06] }], [sph(0.085), l, { p: [-0.28, 1.69, 0.06] }], [sph(0.19), l, { p: [0, 1.14, 0.38], s: [1.1, 0.78, 0.7] }], [sph(0.065), '#2b2138', { p: [0, 1.22, 0.51], s: [1.2, 0.8, 0.8] }], [sph(0.13), l, { p: [0, 0.82, -0.52] }]];
    case 'cow': return [[sph(0.25), '#ffb3c7', { p: [0, 1.11, 0.38], s: [1.15, 0.68, 0.72] }], [sph(0.035), '#c9607f', { p: [0.1, 1.13, 0.56] }], [sph(0.035), '#c9607f', { p: [-0.1, 1.13, 0.56] }], [sph(0.15), c, { p: [0.42, 1.52, 0], s: [1.2, 0.55, 0.5], r: [0, 0, -0.3] }], [sph(0.15), '#2b2b3b', { p: [-0.42, 1.52, 0], s: [1.2, 0.55, 0.5], r: [0, 0, 0.3] }], [cone(0.07, 0.22), '#f0e2c0', { p: [0.19, 1.8, 0], r: [0, 0, -0.35] }], [cone(0.07, 0.22), '#f0e2c0', { p: [-0.19, 1.8, 0], r: [0, 0, 0.35] }]];
    case 'skunk': return [[sph(0.12), c, { p: [0.25, 1.68, 0], s: [1, 1, 0.6] }], [sph(0.12), c, { p: [-0.25, 1.68, 0], s: [1, 1, 0.6] }], ...Array.from({ length: 6 }, (_, i) => [sph(0.2 + Math.sin(i / 5 * 3) * 0.09), i % 2 ? '#ffffff' : c, { p: [0, 0.8 + i * 0.2, -0.62 - Math.sin(i / 5 * 2.6) * 0.3] }]), [sph(0.05), '#1b1630', { p: [0, 1.2, 0.45] }]];
    default: return null;
  }
}

export function makeBomb() {
  const g = new THREE.Group(), m = new THREE.Mesh(cached('bomb', () => fuse([[sph(0.36, 26, 18), '#2d2340'], [cyl(0.12, 0.14, 0.14), '#6a5a8a', { p: [0, 0.36, 0] }], [cyl(0.022, 0.022, 0.26, 8), '#f0d9a0', { p: [0.05, 0.52, 0], r: [0, 0, -0.35] }], [sph(0.09), '#9be04a', { p: [0.12, 0.06, 0.31] }], [sph(0.09), '#9be04a', { p: [-0.12, 0.06, 0.31] }], [rbox(0.24, 0.05, 0.05, 0.02), '#9be04a', { p: [0, -0.12, 0.33] }]])), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, emissive: '#ff2d2d', emissiveIntensity: 0 })); g.add(m);
  const s = new THREE.Mesh(cached('spark', () => sph(0.07)), cached('sparkM', () => new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.6, 0.6) }))); s.position.set(0.1, 0.66, 0); g.add(s); g.userData = { m, s }; return g;
}

export class Character {
  constructor(cos, name = '', opts = {}) {
    this.root = new THREE.Group(); this.pivot = new THREE.Group(); this.torso = new THREE.Group(); this.root.add(this.pivot); this.pivot.add(this.torso); this.pivot.position.y = 0.85; this.torso.position.y = -0.85;
    this.run = 0; this.lean = 0; this.roll = 0; this.tilt = 0; this.sq = 0; this.sqv = 0; this.ck = [0, 0]; this.ckv = [0, 0]; this.spinX = 0; this.spinZ = 0; this.fat = 0; this.blink = 2; this.emoteId = null; this.emoteT = 0; this.seed = Math.random() * 10; this.opts = opts; this.mouth = 0; this.armY = [0, 0];
    this.setCos(cos); if (name) this.setName(name, opts.tag);
  }

  setCos(cos) {
    this.clear(); this.cos = cos; const T = this.torso, c = cos.color, ghost = cos.char === 'ghost', goldy = cos.pattern === 'gold';
    const map = bodyTexture(goldy ? { ...cos, color: gold } : cos); map.offset.x = 0.5;
    const P = goldy ? { roughness: 0.2, metalness: 0.95 } : { roughness: 0.34, metalness: 0 };
    this.mat = rim(new THREE.MeshStandardMaterial({ map, ...P, transparent: ghost, opacity: ghost ? 0.72 : 1, emissive: ghost ? c : '#000', emissiveIntensity: 0.25 }), 0.45);
    const solid = goldy ? gold : cos.pattern === 'undies' ? '#fff6f6' : c; this.skin = rim(new THREE.MeshStandardMaterial({ color: goldy ? gold : c, ...P, transparent: ghost, opacity: ghost ? 0.72 : 1 }), 0.45); this.cheekMat = rim(new THREE.MeshStandardMaterial({ color: solid, ...P, transparent: ghost, opacity: ghost ? 0.8 : 1 }), 0.45);
    this.body = new THREE.Mesh(bodyGeo(), this.mat); this.body.castShadow = true; this.body.receiveShadow = true; T.add(this.body);
    this.cheeks = [-1, 1].map((s) => { const m = new THREE.Mesh(cached('cheek', () => sph(0.275, 26, 20)), this.cheekMat); m.position.set(s * 0.195, 0.52, -0.33); m.castShadow = true; T.add(m); return m; });
    // face
    this.head = new THREE.Group(); T.add(this.head); const frog = cos.char === 'frog', snout = ['hippo', 'pig', 'bear', 'cow'].includes(cos.char);
    this.eyes = new THREE.Mesh(cached('eyes', () => fuse([[sph(0.122, 22, 16), '#ffffff', { p: [0.15, 0, 0], s: [0.86, 1.15, 0.6] }], [sph(0.122, 22, 16), '#ffffff', { p: [-0.15, 0, 0], s: [0.86, 1.15, 0.6] }]])), vertexMat('gloss'));
    this.pupils = new THREE.Mesh(cached('pupils', () => fuse([[sph(0.068, 18, 12), '#1b1630', { p: [0.14, 0, 0.052], s: [0.9, 1.15, 0.55] }], [sph(0.068, 18, 12), '#1b1630', { p: [-0.14, 0, 0.052], s: [0.9, 1.15, 0.55] }], [sph(0.022), '#ffffff', { p: [0.162, 0.034, 0.086] }], [sph(0.022), '#ffffff', { p: [-0.118, 0.034, 0.086] }]])), vertexMat('gloss'));
    for (const e of [this.eyes, this.pupils]) { e.position.set(0, 1.4, 0.375); e.visible = !frog; this.head.add(e); }
    this.smile = new THREE.Mesh(cached('smile', () => torus(0.085, 0.02, 8, 18, Math.PI)), cached('smileM', () => new THREE.MeshStandardMaterial({ color: '#4a1030', roughness: 0.5 }))); this.smile.rotation.z = Math.PI; this.smile.position.set(0, 1.225, 0.425); this.smile.visible = !snout; this.head.add(this.smile);
    this.gob = new THREE.Mesh(cached('gob', () => fuse([[sph(0.1, 18, 12), '#3a0a24', { s: [1, 1.15, 0.45] }], [sph(0.06, 14, 10), '#ff6f91', { p: [0, -0.055, 0.02], s: [1, 0.6, 0.6] }]])), vertexMat('gloss')); this.gob.position.set(0, snout ? 0.98 : 1.19, snout ? 0.5 : 0.41); this.gob.visible = false; this.head.add(this.gob);
    const blush = new THREE.Mesh(cached('blush', () => fuse([[sph(0.055), '#ff7d9c', { p: [0.275, 1.26, 0.315], s: [1, 0.65, 0.4], r: [0, 0.7, 0] }], [sph(0.055), '#ff7d9c', { p: [-0.275, 1.26, 0.315], s: [1, 0.65, 0.4], r: [0, -0.7, 0] }]])), vertexMat('matte')); this.head.add(blush);
    const f = features(cos); if (f) { const m = new THREE.Mesh(fuse(f), vertexMat('gloss')); m.castShadow = true; m.userData.own = true; T.add(m); }
    if (cos.hat === 'duck') { const d = BUILD.duck(); d.scale.setScalar(0.34); d.position.set(0, 1.68, 0); this.hat = d; T.add(d); } else if (HATS[cos.hat]) { this.hat = new THREE.Mesh(cached('hat-' + cos.hat, () => fuse(HATS[cos.hat]())), vertexMat(cos.hat === 'crown' || cos.hat === 'halo' ? 'metal' : 'gloss')); this.hat.position.set(0, cos.hat === 'propeller' || cos.hat === 'viking' ? 1.6 : 1.7, 0); this.hat.castShadow = true; T.add(this.hat); if (cos.hat === 'propeller') { this.prop = new THREE.Mesh(cached('prop', () => fuse([[rbox(0.62, 0.02, 0.09, 0.01), '#2ec4ff', { r: [0.3, 0, 0] }], [sph(0.045), '#ffd23f']])), vertexMat('gloss')); this.prop.position.y = 0.36; this.hat.add(this.prop); } }
    if (FACES[cos.face]) { const m = new THREE.Mesh(cached('face-' + cos.face, () => fuse(FACES[cos.face]())), vertexMat('gloss')); m.position.set(0, frog && cos.face !== 'tash' && cos.face !== 'clown' && cos.face !== 'mask' ? 1.73 : 1.4, snout && (cos.face === 'tash' || cos.face === 'clown') ? 0.6 : frog ? 0.4 : 0.42); this.head.add(m); }
    // limbs
    const limb = (geo, x, y, z) => { const p = new THREE.Group(); p.position.set(x, y, z); const m = new THREE.Mesh(geo, this.skin); m.castShadow = true; p.add(m); T.add(p); return p; };
    const arm = cached('arm', () => { const g = cap(0.088, 0.26, 6, 14); g.translate(0, -0.2, 0); return g; }), leg = cached('leg', () => { const g = cap(0.115, 0.14, 6, 14); g.translate(0, -0.12, 0); return g; });
    this.arms = [-1, 1].map((s) => limb(arm, s * 0.43, 1.08, 0.03)); this.legs = [-1, 1].map((s) => { const p = limb(leg, s * 0.21, 0.32, 0.02); p.visible = !ghost; return p; });
    const mitt = cached('mitt', () => fuse([[sph(0.115, 16, 12), '#ffffff', { p: [0, -0.41, 0] }]])), shoe = cached('shoe', () => fuse([[sph(0.15, 18, 12), '#ffffff', { p: [0, -0.245, 0.05], s: [0.95, 0.56, 1.3] }]]));
    this.arms.forEach((a) => a.add(new THREE.Mesh(mitt, vertexMat('gloss')))); this.legs.forEach((a) => { const m = new THREE.Mesh(shoe, vertexMat('gloss')); m.castShadow = true; a.add(m); });
    this.fart = cos.fart; this.sound = cos.sound;
  }
  clear() {
    this.mat?.map?.dispose(); this.mat?.dispose(); this.skin?.dispose(); this.cheekMat?.dispose();
    for (const m of [...this.torso.children]) { if (m.userData.own) m.geometry.dispose(); this.torso.remove(m); } this.hat = this.prop = null;
  }
  setName(name, color = '#ffffff') {
    if (this.tag) { this.root.remove(this.tag); this.tag.material.map.dispose(); this.tag.material.dispose(); }
    const c = canvas(512, 96, (g, w, h) => { g.font = '54px "Lilita One", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 13; g.strokeStyle = 'rgba(42,22,80,.92)'; g.strokeText(name, w / 2, h / 2, w - 30); g.fillStyle = color; g.fillText(name, w / 2, h / 2, w - 30); });
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(c, false), depthWrite: false, transparent: true, fog: false })); this.tag.scale.set(3.1, 0.58, 1); this.tag.position.y = 2.75; this.tag.renderOrder = 5; this.root.add(this.tag);
  }
  setBomb(on) { if (on && !this.bomb) { this.bomb = makeBomb(); this.root.add(this.bomb); } else if (!on && this.bomb) { this.root.remove(this.bomb); this.bomb.userData.m.material.dispose(); this.bomb = null; } }

  emote(id, dur = 2.6) { this.emoteId = id; this.emoteT = dur; this.emote0 = 0; }
  toot(k = 1) { this.ckv[0] += (5 + Math.random() * 5) * k; this.ckv[1] += (5 + Math.random() * 5) * k; this.sqv -= 2.6 * k; this.mouth = 0.5 * k; }
  squash(v) { this.sqv -= v; }
  /** World position of the business end. */
  butt(out = new THREE.Vector3()) { const r = this.root, a = r.rotation.y; return out.set(r.position.x - Math.sin(a) * 0.72, r.position.y + 0.55, r.position.z - Math.cos(a) * 0.72); }

  update(dt, time, s) {
    const R = this.root, T = this.torso, P = this.pivot, k = (r) => 1 - Math.exp(-r * dt), sp = Math.hypot(s.vx - (s.gx || 0), s.vz - (s.gz || 0)), t = time + this.seed;
    R.position.set(s.x, s.y, s.z); R.rotation.y = s.yaw;
    // springs: overall squash + each cheek
    this.sqv += (-this.sq * 190 - this.sqv * 13) * dt; this.sq = clamp(this.sq + this.sqv * dt, -0.42, 0.42);
    const wob = s.turbo ? 26 : 0; for (let i = 0; i < 2; i++) { this.ckv[i] += (-this.ck[i] * 260 - this.ckv[i] * 8 + (wob ? (Math.random() - 0.5) * wob * 60 : 0)) * dt; this.ck[i] = clamp(this.ck[i] + this.ckv[i] * dt, -0.35, 0.6); }
    const ground = s.grounded, st = s.state; let lean = 0, tilt = 0, py = 0.85, pz = 0, armA = [0, 0], armZ = [0.35, 0.35], leg = [0, 0], hipX = 0, hop = 0;
    if (st !== ST.TUMBLE) { this.spinX *= 1 - k(12); this.spinZ *= 1 - k(12); }
    const E = this.emoteT > 0 && sp < 2.2 ? this.emoteId : null; if (this.emoteT > 0) { this.emoteT -= dt; this.emote0 += dt; }

    if (st === ST.RAFT) { // squatting on the raft corner, aiming
      const row = !s.turbo && s.push > 0.1, q = t * 10; lean = s.turbo ? 0.62 : row ? 0.45 + Math.sin(q) * 0.08 : 0.2; py = 0.78; leg = [-0.9, -0.9]; armA = s.turbo ? [-2.6 + Math.sin(t * 40) * 0.2, -2.6 + Math.cos(t * 38) * 0.2] : row ? [-1.1 + Math.sin(q) * 0.95, -1.1 - Math.sin(q) * 0.95] : [-0.7, -0.7]; if (row) armZ = [0.95, 0.95];
    } else if (st === ST.DIVE) { lean = 1.42; py = 0.55; armA = [-2.9, -2.9]; armZ = [0.2, 0.2]; leg = [0.3 + Math.sin(t * 20) * 0.25, 0.3 - Math.sin(t * 20) * 0.25]; } else if (st === ST.TUMBLE) {
      const w = ground ? sp * 1.1 : 9; this.spinX += w * dt; this.spinZ += w * 0.35 * dt; armA = [Math.sin(t * 17) * 2, Math.cos(t * 19) * 2]; armZ = [1.4, 1.4]; leg = [Math.sin(t * 16), Math.cos(t * 18)]; py = 0.7;
    } else if (st === ST.GETUP) { lean = 0.8; py = 0.6; } else if (!ground) {
      const up = clamp(s.vy / 10, -1, 1); armA = [-1.2 - up * 1.1 + (up < -0.2 ? Math.sin(t * 24) * 0.7 : 0), -1.2 - up * 1.1 - (up < -0.2 ? Math.sin(t * 24) * 0.7 : 0)]; armZ = [0.9, 0.9]; leg = [0.5 + up * 0.4, -0.4 - up * 0.2]; lean = clamp(sp * 0.02, 0, 0.25); if (s.turbo) { lean = 1.0; armA = [0.9, 0.9]; leg = [0.7, 0.6]; }
      this.sq = lerp(this.sq, clamp(s.vy * 0.012, -0.12, 0.16), k(6));
    } else if (sp > 0.6) { // waddle
      this.run += sp * dt * 1.55; const q = Math.sin(this.run * 1.6), a = clamp(sp / 8.6, 0, 1.2); leg = [q * 1.05 * a, -q * 1.05 * a]; armA = [-q * 0.9 * a, q * 0.9 * a]; armZ = [0.55 + a * 0.3, 0.55 + a * 0.3]; lean = 0.16 * a; hipX = q * 0.1 * a; hop = Math.abs(Math.cos(this.run * 1.6)) * 0.09 * a; tilt = q * 0.07 * a;
      if (s.turbo) { lean = 0.78; armA = [1.1 + Math.sin(t * 50) * 0.1, 1.1]; armZ = [0.5, 0.5]; }
    } else { this.sq += Math.sin(t * 2.6) * 0.0009; armZ = [0.3 + Math.sin(t * 2.6) * 0.04, 0.3 + Math.sin(t * 2.6) * 0.04]; }
    if (s.cork) { armZ = [1.5 + Math.sin(t * 30) * 0.1, 1.5 + Math.cos(t * 30) * 0.1]; armA = [0, 0]; tilt = Math.sin(t * 11) * 0.13; }
    if (s.bomb) { armA = [-2.9 + Math.sin(t * 22) * 0.15, -2.9 + Math.cos(t * 22) * 0.15]; armZ = [0.25, 0.25]; }

    if (E) {
      const b = this.emote0;
      if (E === 'dance') { const q = Math.sin(b * 9); tilt = q * 0.26; hipX = q * 0.13; hop = Math.abs(q) * 0.14; armA = [-1.6 - q * 1.3, -1.6 + q * 1.3]; armZ = [0.5, 0.5]; R.rotation.y += Math.sin(b * 2.2) * 0.8; }
      if (E === 'twerk') { const q = Math.sin(b * 24); lean = 0.85; py = 0.72; armA = [-1.0, -1.0]; armZ = [0.2, 0.2]; leg = [-0.35, -0.35]; pz = q * 0.05; this.ckv[0] += q * 420 * dt; this.ckv[1] -= q * 420 * dt; R.rotation.y += Math.PI * 0.85 * Math.min(1, b * 4, Math.max(0, this.emoteT * 4)); }
      if (E === 'laugh') { lean = -0.3 + Math.sin(b * 26) * 0.06; armA = [-0.5, -0.5]; armZ = [-0.25, -0.25]; hop = Math.abs(Math.sin(b * 13)) * 0.06; this.mouth = 0.4; }
      if (E === 'cry') { lean = 0.36; armA = [-2.1, -2.1]; armZ = [-0.35, -0.35]; tilt = Math.sin(b * 18) * 0.05; this.mouth = 0.3; }
      if (E === 'wave') { armA[1] = -2.8; armZ[1] = 0.4 + Math.sin(b * 12) * 0.5; tilt = Math.sin(b * 6) * 0.06; }
      if (E === 'flex') { armA = [-1.5, -1.5]; armZ = [1.5 + Math.sin(b * 7) * 0.2, 1.5 + Math.sin(b * 7) * 0.2]; lean = -0.14; this.sq = Math.sin(b * 7) * 0.05; }
      if (E === 'win') { const q = b * 5.4 % Math.PI; hop = Math.sin(q) * 0.75; armA = [-2.9, -2.9]; armZ = [0.5 + Math.sin(b * 16) * 0.2, 0.5 + Math.cos(b * 16) * 0.2]; R.rotation.y += b * 4; this.mouth = 0.3; }
    }
    this.lean += (lean - this.lean) * k(13); this.tilt += (tilt - this.tilt) * k(18); P.position.y += (py + hop - P.position.y) * k(22); P.position.z += (pz - P.position.z) * k(30); P.rotation.set(this.lean + this.spinX, 0, this.tilt + this.spinZ); T.position.x = hipX;
    // gas belly / corked balloon
    const fat = s.cork ? 0.75 + Math.sin(t * 26) * 0.05 : (s.gas || 0) / 100 * 0.1 + (s.mega ? 0.1 + Math.sin(t * 18) * 0.03 : 0); this.fat += (fat - this.fat) * k(s.cork ? 3 : 7); const q = this.sq;
    T.scale.set(1 - q * 0.6, 1 + q, 1 - q * 0.6); this.body.scale.set(1 + this.fat, 1 + this.fat * 0.12, 1 + this.fat);
    this.skin.emissive.set('#ff2200'); this.mat.emissive.set(s.cork ? '#ff2200' : this.cos.char === 'ghost' ? this.cos.color : '#000000'); this.mat.emissiveIntensity = s.cork ? 0.25 + Math.sin(t * 20) * 0.15 : 0.25; this.skin.emissiveIntensity = s.cork ? 0.2 : 0;
    for (let i = 0; i < 2; i++) { const c = this.ck[i], m = this.cheeks[i], sg = i ? 1 : -1; m.position.set(sg * (0.195 + Math.max(0, c) * 0.28 + this.fat * 0.12), 0.52 + c * 0.12, -0.33 - this.fat * 0.22 - c * 0.12); m.scale.set(1 + c * 0.5 + this.fat * 0.25, 1 - c * 0.25 + this.fat * 0.2, 1 + c * 0.45 + this.fat * 0.2); }
    for (let i = 0; i < 2; i++) { const a = this.arms[i], l = this.legs[i], sg = i ? 1 : -1; a.rotation.x += (armA[i] - a.rotation.x) * k(20); a.rotation.z += (sg * armZ[i] - a.rotation.z) * k(16); a.position.x = sg * (0.43 + this.fat * 0.4); l.rotation.x += (leg[i] - l.rotation.x) * k(24); }
    // face
    this.blink -= dt; if (this.blink < 0) this.blink = 1.6 + Math.random() * 3.4; const shut = this.blink < 0.11 || E === 'laugh' || (s.turbo && st !== ST.RAFT); this.eyes.scale.y += ((shut ? 0.12 : st === ST.TUMBLE || s.cork ? 1.35 : 1) - this.eyes.scale.y) * k(30); this.pupils.scale.y = this.eyes.scale.y < 0.5 ? 0.2 : 1; this.pupils.position.x = Math.sin(t * 0.9) * 0.018; this.pupils.position.y = 1.4 + clamp(s.vy * 0.004, -0.035, 0.035);
    this.mouth = Math.max(0, this.mouth - dt); const open = this.mouth > 0 || s.turbo || st === ST.TUMBLE || s.cork || (!ground && s.vy < -9); this.gob.visible = open; this.smile.visible = !open && !['hippo', 'pig', 'bear', 'cow'].includes(this.cos.char); if (open) this.gob.scale.setScalar(0.85 + Math.sin(t * 32) * 0.12);
    if (this.prop) this.prop.rotation.y += dt * (3 + sp * 4 + (ground ? 0 : 20));
    if (this.bomb) { const u = this.bomb.userData, f = s.fuse ?? 9, w = Math.sin(time * (f < 3 ? 34 : f < 6 ? 17 : 8)); this.bomb.position.y = 2.15 + (this.cos.hat !== 'none' ? 0.35 : 0) + Math.abs(w) * 0.06; this.bomb.scale.setScalar(1 + Math.max(0, w) * 0.14); u.m.material.emissiveIntensity = Math.max(0, w) * 0.9; u.s.scale.setScalar(0.7 + Math.random() * 0.8); if (this.tag) this.tag.position.y = 3.6; } else if (this.tag) this.tag.position.y = 2.6 + (this.cos.hat !== 'none' ? 0.25 : 0);
  }
  dispose() { this.setBomb(false); this.clear(); if (this.tag) { this.tag.material.map.dispose(); this.tag.material.dispose(); } this.root.removeFromParent(); }
}

/** Renders head-and-shoulders portraits for menus and scoreboards. */
export class Portraits {
  constructor(renderer) { this.r = renderer; this.cache = new Map(); this.S = 144; this.rt = new THREE.WebGLRenderTarget(this.S, this.S, { samples: 4 }); this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(22, 1, 0.1, 20); this.cam.position.set(0.9, 1.75, 4.1); this.cam.lookAt(0, 1.32, 0); const k = new THREE.DirectionalLight('#fff', 3); k.position.set(2, 4, 4); this.scene.add(k, new THREE.HemisphereLight('#fff', '#c9a0ff', 1.9)); this.lut = new Uint8ClampedArray(256).map((_, i) => 255 * (i / 255) ** (1 / 2.2)); }
  get(cos) {
    const key = JSON.stringify(cos); if (this.cache.has(key)) return this.cache.get(key);
    const c = new Character(cos); c.update(0.4, 1, { x: 0, y: 0, z: 0, yaw: 0.12, vx: 0, vy: 0, vz: 0, state: 0, grounded: true, gas: 30 }); this.scene.add(c.root);
    const o = this.r.getRenderTarget(), col = new THREE.Color(), al = this.r.getClearAlpha(), sh = this.r.shadowMap.autoUpdate; this.r.getClearColor(col); this.r.shadowMap.autoUpdate = false; this.r.setRenderTarget(this.rt); this.r.setClearColor(0, 0); this.r.clear(); this.r.render(this.scene, this.cam);
    const S = this.S, b = new Uint8Array(S * S * 4); this.r.readRenderTargetPixels(this.rt, 0, 0, S, S, b); this.r.setRenderTarget(o); this.r.setClearColor(col, al); this.r.shadowMap.autoUpdate = sh; c.dispose();
    const url = canvas(S, S, (g) => { const im = g.createImageData(S, S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, j = ((S - 1 - y) * S + x) * 4; im.data[i] = this.lut[b[j]]; im.data[i + 1] = this.lut[b[j + 1]]; im.data[i + 2] = this.lut[b[j + 2]]; im.data[i + 3] = b[j + 3]; } g.putImageData(im, 0, 0); }).toDataURL();
    this.cache.set(key, url); if (this.cache.size > 300) this.cache.delete(this.cache.keys().next().value); return url;
  }
}
