// Procedural "inflatable toy" materials. Every texture is painted on a canvas at load time.
import * as THREE from 'three';

export const RIM = { value: new THREE.Color('#ffffff') };
const TAU = Math.PI * 2;

/** Adds a soft fresnel rim so everything reads like glossy vinyl. */
export function rim(mat, amount = 0.35) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.rimC = RIM;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 rimC;')
      .replace('#include <opaque_fragment>', `float rimF = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 3.0); outgoingLight += rimC * rimF * ${amount.toFixed(3)} * (0.45 + 0.55 * saturate(normal.y + 0.4));\n#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'rim' + amount.toFixed(3);
  return mat;
}

export function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
export function tex(c, rep = true) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
export const shade = (hex, k) => { const c = new THREE.Color(hex), h = {}; c.getHSL(h); c.setHSL(h.h, Math.min(1, h.s * (k < 0 ? 1.05 : 1)), Math.max(0, Math.min(1, h.l + k))); return '#' + c.getHexString(); };
const rnd = (() => { let a = 7; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
const speck = (g, w, h, n, c, r0, r1) => { g.fillStyle = c; for (let i = 0; i < n; i++) { g.beginPath(); g.arc(rnd() * w, rnd() * h, r0 + rnd() * (r1 - r0), 0, TAU); g.fill(); } };

// name → { scale: metres per repeat, draw, plus material params }
const PAT = {
  foam: { s: 4, p: { roughness: 0.42 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.strokeStyle = shade(a, -0.05); g.lineWidth = 3; g.strokeRect(0, 0, w, h); g.globalAlpha = 0.5; speck(g, w, h, 40, shade(a, 0.04), 2, 5); } },
  check: { s: 6, p: { roughness: 0.38 }, d: (g, w, h, a, b) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = mix(a, b, 0.42); g.fillRect(0, 0, w / 2, h / 2); g.fillRect(w / 2, h / 2, w / 2, h / 2); g.strokeStyle = shade(a, -0.07); g.lineWidth = 2; g.strokeRect(0, 0, w / 2, h / 2); g.strokeRect(w / 2, h / 2, w / 2, h / 2); } },
  stripe: { s: 4, p: { roughness: 0.34 }, d: (g, w, h, a, b) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = b === '#ffffff' ? '#fff8f0' : b; for (let i = -2; i < 3; i++) { g.beginPath(); g.moveTo(i * w / 2, 0); g.lineTo(i * w / 2 + w / 4, 0); g.lineTo(i * w / 2 + w / 4 + w, h); g.lineTo(i * w / 2 + w, h); g.fill(); } } },
  chevron: { s: 3, p: { roughness: 0.36 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = w * 0.12; g.lineJoin = 'round'; g.lineCap = 'round'; g.beginPath(); g.moveTo(w * 0.25, h * 0.35); g.lineTo(w * 0.5, h * 0.65); g.lineTo(w * 0.75, h * 0.35); g.stroke(); } },
  dots: { s: 1.6, p: { roughness: 0.25 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.9)'; for (const [x, y] of [[0.25, 0.25], [0.75, 0.75]]) { g.beginPath(); g.arc(w * x, h * y, w * 0.14, 0, TAU); g.fill(); } } },
  tiles: { s: 4, p: { roughness: 0.16, metalness: 0 }, d: (g, w, h, a, b) => { g.fillStyle = shade(a, -0.1); g.fillRect(0, 0, w, h); const n = 4, t = w / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.fillStyle = (i + j) % 4 === 0 ? mix(a, b, 0.7) : mix(a, b, 0.1 + rnd() * 0.12); rr(g, i * t + 3, j * t + 3, t - 6, t - 6, 8); g.fill(); } } },
  brick: { s: 5, p: { roughness: 0.75 }, d: (g, w, h, a, b) => { g.fillStyle = b; g.fillRect(0, 0, w, h); for (let j = 0; j < 4; j++) for (let i = -1; i < 3; i++) { g.fillStyle = shade(a, (rnd() - 0.5) * 0.08); rr(g, i * w / 2.5 + (j % 2) * w / 5 + 3, j * h / 4 + 3, w / 2.5 - 6, h / 4 - 6, 9); g.fill(); } } },
  wood: { s: 3, p: { roughness: 0.6 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) { g.fillStyle = shade(a, (rnd() - 0.5) * 0.09); g.fillRect(i * w / 4, 0, w / 4 - 4, h); g.strokeStyle = shade(a, -0.1); g.lineWidth = 2; g.beginPath(); for (let y = 0; y <= h; y += 16) g.lineTo(i * w / 4 + w / 8 + Math.sin(y * 0.03 + i) * 8, y); g.stroke(); } } },
  metal: { s: 3, p: { roughness: 0.32, metalness: 0.75 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); speck(g, w, h, 60, shade(a, 0.05), 1, 3); } },
  rings: { s: 4, radial: true, p: { roughness: 0.28 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(0, 0, w / 2, h); } },
  pitch: { s: 10, p: { roughness: 0.85 }, d: (g, w, h, a, b) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = b; g.fillRect(0, 0, w, h / 2); g.globalAlpha = 0.16; speck(g, w, h, 900, shade(a, 0.12), 1, 2.5); speck(g, w, h, 900, shade(a, -0.1), 1, 2.5); } },
  dance: { s: 6, p: { roughness: 0.15, emissiveIntensity: 0.55 }, glow: true, d: (g, w, h, a, b) => { g.fillStyle = '#180b3d'; g.fillRect(0, 0, w, h); const cs = [a, b, '#22d3ee', '#ffcc33', '#a3ff5e', a, '#ff7a3d', b, '#7c4dff']; for (let i = 0; i < 9; i++) { g.fillStyle = cs[i]; rr(g, (i % 3) * w / 3 + 5, Math.floor(i / 3) * h / 3 + 5, w / 3 - 10, h / 3 - 10, 12); g.fill(); } } },
  crumpet: { s: 2.9, p: { roughness: 0.9 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.globalAlpha = 0.5; speck(g, w, h, 60, shade(a, -0.1), 4, 10); g.globalAlpha = 0.6; speck(g, w, h, 40, shade(a, 0.08), 3, 7); } },
  cheese: { s: 3, p: { roughness: 0.5 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); for (const [x, y, r] of [[0.22, 0.26, 0.11], [0.7, 0.2, 0.07], [0.52, 0.56, 0.13], [0.18, 0.76, 0.07], [0.8, 0.8, 0.1], [0.86, 0.46, 0.05], [0.42, 0.88, 0.045]]) { g.fillStyle = shade(a, -0.17); g.beginPath(); g.arc(x * w, y * h, r * w, 0, TAU); g.fill(); g.fillStyle = shade(a, -0.1); g.beginPath(); g.arc((x + 0.012) * w, (y + 0.018) * h, r * w * 0.84, 0, TAU); g.fill(); } } },
  wheel: { s: 2.5, radial: true, p: { roughness: 0.35 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd968'; g.fillRect(0, 0, w * 0.4, h); g.fillStyle = shade(a, 0.12); g.fillRect(w * 0.44, 0, w * 0.05, h); } },
  bark: { s: 2.6, p: { roughness: 0.75 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); for (let i = 0; i < 13; i++) { g.fillStyle = shade(a, (rnd() - 0.55) * 0.14); g.beginPath(); g.roundRect(i * w / 13, 0, w / 13 - 5, h, 6); g.fill(); g.fillStyle = shade(a, -0.13); for (let k = 0; k < 2; k++) g.fillRect(i * w / 13, rnd() * h, w / 13, 5); } } },
  saw: { s: 0, p: { roughness: 0.2, metalness: 0.8 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); } },
  conveyor: { s: 3, p: { roughness: 0.8 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.strokeStyle = '#cfd8ea'; g.setLineDash([10, 10]); g.lineWidth = 4; g.beginPath(); g.moveTo(0, 4); g.lineTo(w, 4); g.stroke(); g.setLineDash([]); g.fillStyle = '#ffb3d1'; g.beginPath(); g.moveTo(w * 0.3, h * 0.35); g.lineTo(w * 0.5, h * 0.75); g.lineTo(w * 0.7, h * 0.35); g.lineTo(w * 0.5, h * 0.48); g.fill(); } },
  puddle: { s: 5, p: { roughness: 0.03, metalness: 0.1, transparent: true, opacity: 0.82 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.globalAlpha = 0.7; speck(g, w, h, 24, '#fff', 3, 12); } },
  door: { s: 0, p: { roughness: 0.4 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = shade(a, -0.1); rr(g, w * 0.1, h * 0.06, w * 0.8, h * 0.4, 14); g.fill(); rr(g, w * 0.1, h * 0.54, w * 0.8, h * 0.38, 14); g.fill(); g.fillStyle = shade(a, 0.07); rr(g, w * 0.14, h * 0.08, w * 0.72, h * 0.36, 10); g.fill(); rr(g, w * 0.14, h * 0.56, w * 0.72, h * 0.34, 10); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(w * 0.86, h * 0.5, w * 0.05, 0, TAU); g.fill(); g.fillStyle = '#4a3a6a'; g.font = `${w * 0.26}px serif`; g.textAlign = 'center'; g.fillText('🚽', w / 2, h * 0.33); } },
  whoopee: { s: 2.4, p: { roughness: 0.22 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.strokeStyle = shade(a, 0.1); g.lineWidth = 8; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(0, i * h / 4 + 10); g.bezierCurveTo(w / 3, i * h / 4 - 14, w / 1.5, i * h / 4 + 34, w, i * h / 4 + 10); g.stroke(); } } },
  bumper: { s: 2, p: { roughness: 0.2 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(0, h * 0.35, w, h * 0.3); } },
  meatball: { s: 2, p: { roughness: 0.55 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.globalAlpha = 0.6; speck(g, w, h, 70, shade(a, -0.1), 4, 14); speck(g, w, h, 50, shade(a, 0.1), 3, 9); g.globalAlpha = 1; speck(g, w, h, 14, '#5cab3a', 2, 5); speck(g, w, h, 8, '#e24a2e', 6, 14); } },
  gold: { s: 3, p: { roughness: 0.18, metalness: 1 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); } },
  fan: { s: 2, p: { roughness: 0.4, metalness: 0.3 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = shade(a, 0.14); g.fillRect(0, 0, w, h / 3); } },
  nozzle: { s: 2, p: { roughness: 0.1 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); } },
  spring: { s: 0.6, p: { roughness: 0.3, metalness: 0.8 }, d: (g, w, h, a) => { g.fillStyle = shade(a, -0.35); g.fillRect(0, 0, w, h); g.fillStyle = a; g.fillRect(0, 0, w, h * 0.5); } },
  glove: { s: 3, p: { roughness: 0.22 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); } },
  net: { s: 2, p: { roughness: 0.6, transparent: true, opacity: 0.5 }, d: (g, w, h, a) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 8; g.beginPath(); for (let i = 0; i <= 4; i++) { g.moveTo(i * w / 4, 0); g.lineTo(i * w / 4, h); g.moveTo(0, i * h / 4); g.lineTo(w, i * h / 4); } g.stroke(); } },
};
function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
export function mix(a, b, k) { return '#' + new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString(); }

const cache = new Map();
/** Returns {mat, scale, radial}. Cached by look so static level geometry can be merged per material. */
export function material(name, c, c2 = '#ffffff') {
  const P = PAT[name] || PAT.foam, key = `${name}|${c}|${c2}`;
  if (cache.has(key)) return cache.get(key);
  const t = tex(canvas(256, 256, (g, w, h) => { P.d(g, w, h, c, c2); g.globalAlpha = 1; }));
  const m = rim(new THREE.MeshStandardMaterial({ map: t, ...P.p }), P.p.roughness > 0.7 ? 0.15 : 0.34);
  if (P.glow) { m.emissiveMap = t; m.emissive = new THREE.Color('#fff'); }
  const r = { mat: m, scale: P.s, radial: P.radial, key }; cache.set(key, r); return r;
}

/** Box-project UVs in metres so patterns never stretch, whatever the piece size. */
export function worldUV(geo, scale, radial) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv; if (!scale) return geo;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (radial && ay > 0.5) uv.setXY(i, Math.hypot(x, z) / scale, Math.atan2(x, z) / TAU); else if (ay >= ax && ay >= az) uv.setXY(i, x / scale, z / scale); else if (ax > az) uv.setXY(i, z / scale, y / scale); else uv.setXY(i, x / scale, y / scale);
  }
  return geo;
}

const vcMats = {};
/** One shared vertex-coloured material per finish: props and hats become single draw calls. */
export function vertexMat(kind = 'gloss') {
  return (vcMats[kind] ||= rim(new THREE.MeshStandardMaterial({ vertexColors: true, ...{ gloss: { roughness: 0.3 }, matte: { roughness: 0.8 }, metal: { roughness: 0.22, metalness: 0.9 } }[kind] }), kind === 'matte' ? 0.15 : 0.34));
}
