// Everything you see on a raft course: water, banks, plants, obstacles and hazards.
// Positions come from the same functions the physics uses, so what you see is what you hit.
import * as THREE from 'three';
import { jetState, fanPower, boltState, boltSafe, whirlX } from '@shared/raft.js';
import { vertexMat, canvas, tex } from './materials.js';
import { BUILD, fuse, sph, cyl, cap, cached } from './deco.js';
import { iceBlock, waveMesh } from './raftprops.js';
import { boltGeo, spoutMesh } from './hardprops.js';

const D = new THREE.Object3D(), PI = Math.PI, C1 = new THREE.Color(), SOON = {};
const OFF = [-1.2, 0.4, 2.2, 5, 11, 24, 48, 90];
// bank: colours from the waterline outwards, hy: heights at the same points, flora: [prop, count, nearest, furthest, smallest, biggest]
const LOOKS = {
  river: { bank: ['#e9cf94', '#f6e2ae', '#f3dca0', '#8fd46a', '#6fca5b', '#57b84f', '#46a64c', '#3a9350'], hy: [-1.4, 0.15, 0.75, 1.1, 1.7, 4.2, 9, 15], flora: [['palm', 80, 3, 14, 1.7, 2.6], ['tree', 110, 12, 46, 2, 4.4], ['rock', 50, 0.6, 9, 0.5, 1.4]] },
  swamp: { bank: ['#4a4033', '#5c4f3a', '#6d6a3c', '#6f8f3f', '#5f8a42', '#4f7a48', '#456b52', '#4a5f6b'], hy: [-1.4, 0.1, 0.45, 0.8, 1.3, 3, 7, 12], air: 'firefly', flora: [['deadtree', 90, 2, 30, 1.8, 3.6], ['tree', 70, 10, 46, 2.4, 4.6, '#b9c98a'], ['shroom', 70, 1, 12, 0.8, 2.4], ['lily', 70, -3.2, -1.3, 0.8, 1.3]] },
  fjord: { bank: ['#a9dcf5', '#e8f7ff', '#ffffff', '#f4fbff', '#ffffff', '#eaf5ff', '#dcecfb', '#cfe3f7'], hy: [-1.4, 0.5, 0.9, 1.2, 2, 6, 15, 30], air: 'snow', flora: [['pine', 130, 4, 44, 1.6, 3.6], ['berg', 50, 0.5, 8, 0.6, 1.7], ['penguin', 70, 0.8, 5, 0.8, 1.4]] },
  volcano: { bank: ['#ff8a3a', '#8a4a4e', '#71404f', '#7d4856', '#714253', '#61384c', '#533145', '#472a3e'], hy: [-1.4, 0.4, 0.9, 1.3, 2.4, 6, 13, 22], air: 'ember', flora: [['spike', 120, 2, 44, 1.2, 4], ['lavarock', 70, 0.5, 14, 0.5, 1.8], ['cactus', 40, 3, 12, 1.2, 2.2]] },
  flush: { bank: ['#dff3fb', '#ffffff', '#f2fbff', '#ffffff', '#f7fdff', '#eaf7ff', '#ffb3d1', '#ff9cc4'], hy: [-1.4, 0.5, 1.5, 3.2, 6.8, 13, 19, 21], gloss: true, flora: [['duck', 26, 3, 12, 1.2, 2.8], ['roll', 26, 3, 14, 1.4, 2.8], ['plunger', 34, 1.5, 11, 1.2, 2.4], ['toilet', 18, 12, 30, 3, 6]] },
  niagara: { bank: ['#8d9bb0', '#a3b0c2', '#93a886', '#74c963', '#5dbd57', '#4bad50', '#3f9c52', '#3a8f58'], hy: [-1.4, 0.6, 1.5, 2.1, 3, 6, 12, 20], flora: [['tree', 120, 5, 46, 2, 4.6], ['palm', 60, 3, 14, 1.7, 2.8], ['rock', 80, 0.5, 10, 0.6, 2.1]] },
  guts: { bank: ['#c24a68', '#ff9db0', '#ff8aa0', '#f27890', '#e0637f', '#c94c6c', '#a83a5c', '#8a2c4e'], hy: [-1.4, 0.6, 1.7, 3.6, 7.5, 15, 25, 34], shiny: true, air: 'bubble', flora: [['blobs', 150, 0.8, 16, 0.9, 2.6], ['germ', 46, 0.6, 8, 1.1, 2.4], ['pill', 30, 0.8, 7, 1.4, 2.6], ['corn', 30, 0.6, 6, 0.6, 1.1]] },
  pinball: { bank: ['#3a22a0', '#6a4bff', '#2b1a6b', '#2b1a6b', '#33207a', '#3c2690', '#4a2fae', '#5a3ac8'], hy: [-1.4, 0.9, 1.15, 1.15, 1.3, 2.4, 5, 10], gloss: true, neon: true, flora: [['bulb', 90, 1.4, 5, 1.5, 2.2], ['token', 60, 2, 16, 1.5, 3.2], ['joystick', 20, 8, 24, 2, 3.4]] },
  thunder: { bank: ['#7a4433', '#b0603f', '#bd6b42', '#b5673d', '#a45a38', '#944e34', '#834331', '#70392d'], hy: [-1.4, 0.4, 0.9, 1.2, 2, 4.5, 9, 15], air: 'rain', flora: [['deadtree', 60, 3, 26, 2, 3.8], ['tree', 90, 8, 46, 2, 4.4, '#8f9c78'], ['rock', 70, 0.6, 12, 0.6, 2, '#e08a68'], ['roo', 46, 1.2, 9, 1.1, 2], ['sign4', 12, 1.4, 3, 1.5, 1.8]] },
};
const stripes = (o, R) => {
  const L = o.hx * 2, n = Math.max(2, Math.round(L / 1.6)), gx = Math.sign(R.center(o.z) - o.x) * o.hx;
  return new THREE.Mesh(fuse([...Array.from({ length: n }, (_, i) => [cap(0.62, Math.max(0.05, L / n - 0.7), 5, 14), i % 2 ? '#ffffff' : o.kind === 'gate' ? '#7c4dff' : '#ff5964', { p: [-o.hx + (i + 0.5) * L / n, 0.35, 0], r: [0, 0, PI / 2] }]), ...(o.kind === 'spinner' ? [[cyl(0.7, 0.9, 2, 18), '#ffd166', { p: [0, 0.6, 0] }], [sph(0.7), '#ff5964', { p: [0, 1.8, 0] }]] : [[cyl(0.45, 0.5, 3, 14), '#ffd166', { p: [gx, 1, 0] }], [sph(0.6), '#ff5964', { p: [gx, 2.7, 0] }]])]), vertexMat('gloss'));
};

export class RiverView {
  constructor(engine, level, group, own) {
    this.E = engine; this.R = level.river; this.T = engine.theme; this.group = group; this.own = own; this.look = LOOKS[this.R.look || 'river']; this.onSmash = null;
    this.water(); this.banks(); this.plants(); this.obstacles(); this.extras(); this.landmarks();
  }
  add(m) { this.group.add(m); return m; }

  water() {
    const R = this.R, zs = new Set(); for (let z = -50; z <= R.len + 70; z += 2.5) zs.add(z); for (const [f] of R.falls || []) for (let d = -1; d <= 5; d += 0.5) zs.add(f + d); this.zs = [...zs].sort((a, b) => a - b);
    const strip = (list, lift, A, wide) => { const pos = [], uv = [], idx = []; let arc = 0; list.forEach((z, i) => { if (i) arc += Math.hypot(z - list[i - 1], R.y(z) - R.y(list[i - 1])); const c = R.center(z), h = R.half(z) + wide, y = R.y(z) + lift; for (let j = 0; j <= A; j++) { const u = j / A; pos.push(c - h + u * 2 * h, y, z); uv.push(u, arc / 9); if (i < list.length - 1 && j < A) { const a = i * (A + 1) + j, b = a + A + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); } } }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g; };
    this.mat = this.E.liquidMaterial(true); this.E.tintLiquid(this.mat, this.T); const w = new THREE.Mesh(strip(this.zs, 0, 8, 1.4), this.mat); w.receiveShadow = true; w.frustumCulled = false; this.add(w);
    if (!R.falls?.length) return;
    // white water pouring over each lip
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { time: this.E.time, c: { value: new THREE.Color(this.T.liquid.c2) } }, vertexShader: 'varying vec2 vU; varying float vK; attribute float k; void main(){ vU=uv; vK=k; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float time; uniform vec3 c; varying vec2 vU; varying float vK; float h(float x){ return fract(sin(x*91.7)*437.5); } void main(){ float x=vU.x*46., i=floor(x), f=fract(x); float s=h(i), l=fract(vU.y*(1.2+s)-time*(1.3+s*.8)+s*9.); float a=smoothstep(.5,.1,abs(f-.5))*(smoothstep(0.,.3,l)*smoothstep(1.,.5,l)*.75+.2); float foot=smoothstep(.75,1.,vK); gl_FragColor=vec4(c,clamp(a*smoothstep(0.,.12,vK)+foot*.8,0.,.92)*smoothstep(0.,.04,min(vU.x,1.-vU.x))); }' });
    for (const [f] of R.falls) { const list = Array.from({ length: 13 }, (_, i) => f - 0.4 + i * 0.4), g = strip(list, 0.12, 6, 1), k = []; list.forEach((_, i) => { for (let j = 0; j <= 6; j++) k.push(i / 12); }); g.setAttribute('k', new THREE.Float32BufferAttribute(k, 1)); const q = new THREE.Mesh(g, m); q.renderOrder = 2; this.add(q); }
  }
  banks() {
    const R = this.R, L = this.look, zs = this.zs, K = OFF.length, pos = [], col = [], uv = [], idx = [], cs = L.bank.map((c) => new THREE.Color(c));
    for (const s of [-1, 1]) zs.forEach((z, i) => { const c = R.center(z), h = R.half(z), y = R.y(z), base = pos.length / 3; for (let j = 0; j < K; j++) { const n = j > 3 ? Math.sin(z * 0.07 + j * 2 + s) * (j - 3) * (L.gloss ? 0.15 : 0.7) : 0; pos.push(c + s * (h + OFF[j]), y + L.hy[j] + n, z); uv.push((OFF[j] + Math.abs(L.hy[j]) * 0.5) / 9, z / 9); const q = cs[j]; col.push(q.r, q.g, q.b); if (i < zs.length - 1 && j < K - 1) { const a = base + j, b = a + K; if (s > 0) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b); } } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); const m = new THREE.Mesh(g, L.gloss ? this.tiles(g, uv) : vertexMat(L.shiny ? 'gloss' : 'matte')); m.receiveShadow = true; m.frustumCulled = false; this.add(m);
  }
  /** Bathroom tiles, for the course that is a toilet. */
  tiles(g, uv) {
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); if (this.look.neon) return this.neon();
    const t = tex(canvas(512, 512, (c) => { c.fillStyle = '#8fd3e8'; c.fillRect(0, 0, 512, 512); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const k = (i * 3 + j * 7) % 11; c.fillStyle = k === 4 ? '#ffc4dc' : k === 7 ? '#bdeaf8' : (i + j) % 2 ? '#ffffff' : '#eefaff'; c.beginPath(); c.roundRect(i * 128 + 5, j * 128 + 5, 118, 118, 14); c.fill(); } })); t.wrapS = t.wrapT = THREE.RepeatWrapping;
    const m = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.22 }); this.own.push(m); return m;
  }
  /** Pinball table art: dark felt with glowing stars, arrows and targets. */
  neon() {
    const t = tex(canvas(512, 512, (c) => { c.fillStyle = '#5a4a9a'; c.fillRect(0, 0, 512, 512); c.lineJoin = 'round'; const star = (x, y, r, q) => { c.fillStyle = q; c.beginPath(); for (let i = 0; i < 10; i++) { const a = i * PI / 5 - PI / 2, k = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k); } c.fill(); }; star(120, 120, 58, '#ffe14d'); star(392, 356, 44, '#ff5fa2'); for (const [x, y, r, q] of [[372, 112, 66, '#58e8ff'], [372, 112, 36, '#ff3d8b'], [128, 380, 72, '#8dff5a'], [128, 380, 42, '#58e8ff']]) { c.strokeStyle = q; c.lineWidth = 11; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); } c.strokeStyle = '#ff9f43'; c.lineWidth = 13; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(222, 250 + i * 34); c.lineTo(256, 222 + i * 34); c.lineTo(290, 250 + i * 34); c.stroke(); } }));
    const m = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.25, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0.42 }); this.own.push(m); return m;
  }
  /** Height of the bank `o` metres out from the water's edge. */
  ground(o) { const H = this.look.hy, j = Math.max(1, OFF.findIndex((q) => q > o)), k = (o - OFF[j - 1]) / (OFF[j] - OFF[j - 1]); return H[j - 1] + (H[j] - H[j - 1]) * k; }
  plants() {
    const R = this.R, rand = (a, b) => a + Math.random() * (b - a);
    for (const [kind, n, lo, hi, s0, s1, tint] of this.look.flora) {
      const src = BUILD[kind]({}), im = new THREE.InstancedMesh(src.geometry, src.material, n), wet = lo < 0; im.castShadow = !['rock', 'lily', 'berg', 'lavarock'].includes(kind); im.receiveShadow = true; im.frustumCulled = false;
      for (let i = 0; i < n; i++) { const z = rand(-30, R.len + 40), s = i % 2 ? 1 : -1, o = rand(lo, hi), x = R.center(z) + s * (R.half(z) + o); D.position.set(x, R.y(z) + (wet ? 0.12 : this.ground(o) - (kind === 'penguin' ? 0.05 : 0.25)), z); D.rotation.set(0, kind === 'penguin' || kind === 'toilet' ? Math.atan2(-s, -0.4) + rand(-0.5, 0.5) : rand(0, 6.28), 0); D.scale.setScalar(rand(s0, s1)); D.updateMatrix(); im.setMatrixAt(i, D.matrix); if (tint) im.setColorAt(i, C1.set(tint)); }
      this.add(im);
    }
  }
  obstacles() {
    const R = this.R, sized = { rock: [1, 0.9], berg: [1, 1], lavarock: [1.05, 1], stump: [1, 1.15], meteor: [1, 1], corn: [1.05, 1.05], wreck: [1.05, 1.1], bumper: [1, 1], broccoli: [1.15, 1.05], steel: [1, 1], muscle: [1, 1] }; this.bumpers = new Map();
    this.obs = R.obstacles.map((o) => {
      let m; const y = R.y(o.z), k = sized[o.kind];
      if (k) { m = BUILD[o.kind]({ i: o.i }); m.scale.set(o.r * k[0], o.r * k[1], o.r * k[0]); m.rotation.y = o.x * 3; } else if (o.kind === 'duck') { m = BUILD.duck({}); m.scale.setScalar(3.3); } else if (o.kind === 'poo') { m = BUILD.poo({}); m.scale.setScalar(o.r); } else if (o.kind === 'plunger') { m = BUILD.plunger({}); m.scale.setScalar(2.2); } else if (o.kind === 'isle') { m = new THREE.Group(); const b = BUILD.isle({}); b.scale.set(o.r, 1.7, o.r); m.add(b); if (Math.abs(o.n) < 2) { const p = BUILD[o.n ? 'palm' : 'tree']({}); p.scale.setScalar(o.n ? 2.2 : 3.2); p.position.y = 1.3; p.rotation.y = o.x; m.add(p); } } else if (o.kind === 'ice') m = iceBlock(o); else if (o.kind === 'spinner' || o.kind === 'gate') m = stripes(o, R); else m = BUILD[o.kind](o);
      m.castShadow = true; if (o.kind === 'croc' && o.s < 0) m.rotation.y = PI; m.position.set(o.x, y + (o.kind === 'plunger' ? -0.3 : 0.2), o.z); this.add(m); const q = { o, m, y }; if (m.userData.own) this.own.push(m.userData.own); if (o.kind === 'bumper') this.bumpers.set(o.i, { q, hit: 0 });
      if (o.kind === 'meteor') { q.ring = this.add(new THREE.Mesh(cached('warnRing', () => new THREE.PlaneGeometry(2, 2).rotateX(-PI / 2)), new THREE.MeshBasicMaterial({ map: cached('warnTex', () => tex(canvas(128, 128, (c) => { c.strokeStyle = '#ffffff'; c.lineWidth = 12; c.beginPath(); c.arc(64, 64, 54, 0, 7); c.stroke(); c.lineWidth = 16; c.beginPath(); c.moveTo(64, 34); c.lineTo(64, 72); c.moveTo(64, 90); c.lineTo(64, 94); c.stroke(); }), false)), color: '#ffffff', transparent: true, depthWrite: false, toneMapped: false }))); q.ring.renderOrder = 2; this.own.push(q.ring.material); }
      return q;
    });
  }
  extras() {
    const R = this.R, E = this.E, flat = (g, m, x, z, lift) => { const q = new THREE.Mesh(g, m); q.position.set(x, R.y(z) + lift, z); q.renderOrder = 2; return this.add(q); };
    const wm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { time: E.time }, vertexShader: 'varying vec2 vU; void main(){ vU=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float time; varying vec2 vU; void main(){ float r=length(vU), a=atan(vU.y,vU.x); float s=sin(a*3.+log(r+.02)*7.+time*5.); float k=smoothstep(.1,.9,s)*smoothstep(1.,.6,r); vec3 c=mix(vec3(.02,.25,.4),vec3(1.),k); float al=smoothstep(1.,.75,r)*(k*.8+(1.-r)*.75); gl_FragColor=vec4(c,al); }' });
    this.whirls = R.whirls.map((h) => { const s = h.lift && this.add(spoutMesh(E.time)); if (s) this.own.push(s.material); return { h, s, m: flat(new THREE.CircleGeometry(h.r, 40).rotateX(-PI / 2), wm, h.x, h.z, 0.28) }; });
    this.lightning(); this.scenery();
    const bt = tex(canvas(128, 128, (c) => { c.fillStyle = 'rgba(255,210,63,.95)'; c.beginPath(); c.roundRect(4, 4, 120, 120, 24); c.fill(); c.strokeStyle = '#ff3d8b'; c.lineWidth = 16; c.lineCap = c.lineJoin = 'round'; for (const y of [34, 72]) { c.beginPath(); c.moveTo(30, y + 26); c.lineTo(64, y); c.lineTo(98, y + 26); c.stroke(); } }), false);
    const bm = new THREE.MeshStandardMaterial({ map: bt, transparent: true, roughness: 0.3, emissive: '#ffb300', emissiveIntensity: 0.25 }); this.own.push(bm);
    for (const b of R.boosts) { const m = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4), bm), sl = Math.atan2(R.y(b.z + 1) - R.y(b.z - 1), 2); m.rotation.set(-PI / 2 - sl, 0, PI); m.position.set(b.x, R.y(b.z) + 0.42, b.z); this.add(m); }
    for (const r of R.ramps || []) { const m = BUILD.ramp(r); m.position.set(r.x, R.y(r.z) + 0.1, r.z); this.add(m); }
    const glow = (c0, c1) => tex(canvas(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 3, 64, 64, 63); g.addColorStop(0, c0); g.addColorStop(0.55, c1); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }), false);
    const pad = (map) => { const m = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }); this.own.push(m); return m; };
    const gg = R.gas?.length && glow('rgba(190,255,70,.95)', 'rgba(110,230,30,.5)'), jg = R.jets?.length && glow('rgba(255,245,170,1)', 'rgba(255,120,20,.75)');
    this.gas = (R.gas || []).map((g) => ({ g, m: flat(new THREE.PlaneGeometry(g.r * 2.5, g.r * 2.5).rotateX(-PI / 2), pad(gg), g.x, g.z, 0.3) }));
    this.jets = (R.jets || []).map((j) => ({ j, m: flat(new THREE.PlaneGeometry(j.r * 2.6, j.r * 2.6).rotateX(-PI / 2), pad(jg), j.x, j.z, 0.45), y: R.y(j.z) }));
    this.fans = (R.fans || []).map((f) => { const m = BUILD.gust({}); m.position.set(f.x, R.y(f.z) + 0.3, f.z); m.rotation.y = f.s > 0 ? 0 : PI; this.add(m); return { f, b: m.userData.blades }; });
    if (R.wave) { this.wave = this.add(waveMesh(16)); }
    const a = BUILD.arch({ w: R.half(R.finish) * 2 + 2 }); a.position.set(R.center(R.finish), R.y(R.finish) - 0.2, R.finish); this.add(a);
  }
  /** One ring and one bolt for every lane of every lightning field. */
  lightning() {
    const B = this.R.bolts; if (!B?.length) return; const n = B.reduce((a, b) => a + b.rows * b.lanes, 0);
    const t = tex(canvas(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 8, 64, 64, 62); g.addColorStop(0, 'rgba(255,255,255,.28)'); g.addColorStop(0.7, 'rgba(255,255,255,.2)'); g.addColorStop(0.74, 'rgba(255,255,255,1)'); g.addColorStop(0.9, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); c.fillStyle = '#fff'; c.beginPath(); for (const [x, y] of [[70, 26], [44, 70], [62, 70], [54, 102], [84, 56], [66, 56]]) c.lineTo(x, y); c.fill(); }), false);
    const rm = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }), bm = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3.2, 4), transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }); this.own.push(rm, bm);
    this.rings = new THREE.InstancedMesh(cached('warnRing', () => new THREE.PlaneGeometry(2, 2).rotateX(-PI / 2)), rm, n); this.zaps = new THREE.InstancedMesh(boltGeo(), bm, n); D.rotation.set(0, 0, 0); D.scale.setScalar(0); D.updateMatrix();
    for (const m of [this.rings, this.zaps]) { m.frustumCulled = false; m.renderOrder = 3; for (let i = 0; i < n; i++) m.setMatrixAt(i, D.matrix); this.add(m); } for (let i = 0; i < n; i++) this.rings.setColorAt(i, C1.set('#ffffff')); D.scale.setScalar(1);
  }
  /** Streaks of rain in a box that follows the camera. */
  rain(time, cam) {
    if (!this.drops) { const n = 260, p = new Float32Array(n * 6), k = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const x = Math.random() * 50, y = Math.random() * 30, z = Math.random() * 50; p.set([x, y, z, x, y, z], i * 6); k[i * 2 + 1] = 1; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('k', new THREE.BufferAttribute(k, 1));
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { time: { value: 0 }, eye: { value: new THREE.Vector3() } }, vertexShader: 'uniform float time; uniform vec3 eye; attribute float k; varying float vK; void main(){ vec3 p=position; p.y-=time*46.; p.x+=time*9.; vec3 o=eye-vec3(25.,12.,14.); p=o+mod(p-o,vec3(50.,30.,50.)); p+=k*vec3(-.25,1.3,0.); vK=k; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }', fragmentShader: 'varying float vK; void main(){ gl_FragColor=vec4(.78,.9,1.,.5*(1.-vK)+.05); }' }); this.own.push(m); this.drops = new THREE.LineSegments(g, m); this.drops.frustumCulled = false; this.drops.renderOrder = 5; this.add(this.drops); }
    this.drops.material.uniforms.time.value = time % 1000; this.drops.material.uniforms.eye.value.copy(cam.position);
  }
  strikes(t, time) {
    const R = this.R; let i = 0; D.rotation.set(0, 0, 0);
    for (const b of R.bolts) { const s = boltState(b, t), flash = s.k === 2; for (let r = 0; r < b.rows; r++) { const z = b.z + r * b.gap, safe = s.k ? boltSafe(b, s.n, r) : 0; for (let l = 0; l < b.lanes; l++, i++) { const on = s.k && l !== safe, x = b.x(r, l), y = R.y(z); D.position.set(x, y + 0.4, z); D.scale.setScalar(on ? b.r * (flash ? 1.1 : 1.16 - s.k * 0.16) : 0); D.updateMatrix(); this.rings.setMatrixAt(i, D.matrix); if (on) this.rings.setColorAt(i, C1.set(flash ? '#ffffff' : Math.sin(time * (8 + s.k * 16)) > 0.1 ? '#ffe14d' : '#ff7a2e')); D.scale.setScalar(on && flash ? 1 : 0); if (on && flash) D.rotation.y = Math.floor(time * 22) * 1.7 + l; D.updateMatrix(); this.zaps.setMatrixAt(i, D.matrix); D.rotation.y = 0; } } }
    D.scale.setScalar(1); this.rings.instanceMatrix.needsUpdate = this.zaps.instanceMatrix.needsUpdate = this.rings.instanceColor.needsUpdate = true;
  }
  /** Course-sized dressing: ribs inside the gut, neon rails round the pinball table. */
  scenery() {
    const R = this.R;
    if (R.look === 'guts') {
      const n = Math.floor((R.len + 80) / 24), im = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.075, 12, 48, PI), vertexMat('gloss'), n), g = im.geometry, k = g.attributes.position.count, a = new Float32Array(k * 3); C1.set('#d9506f'); for (let i = 0; i < k; i++) a.set([C1.r, C1.g, C1.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); this.ribs = im; im.frustumCulled = false; this.ribZ = Array.from({ length: n }, (_, i) => i * 24 - 34); this.add(im);
    }
    if (R.look === 'pinball') for (const s of [-1, 1]) {
      const pts = []; for (let z = -44; z <= R.len + 60; z += 5) pts.push(new THREE.Vector3(R.center(z) + s * (R.half(z) + 0.55), R.y(z) + 1.2, z)); const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(s < 0 ? '#ff3d8b' : '#22d3ee').multiplyScalar(1.8) }); this.own.push(m);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, 0.2, 7), m); tube.frustumCulled = false; this.add(tube);
    }
  }
  /** My raft hit bumper i. */
  flash(i) { const b = this.bumpers.get(i); if (b) b.hit = 1; }
  /** Big silly things on the horizon, so every course has its own skyline. */
  landmarks() {
    const R = this.R, L = R.len, put = (k, z, side, s, lift = 0, ry = 0) => { const m = BUILD[k]({}); m.position.set(R.center(z) + side, R.y(z) + lift, z); m.scale.setScalar(s); m.rotation.y = ry; m.traverse((q) => { q.castShadow = false; }); return this.add(m); };
    if (R.look === 'volcano') { put('volcano', L + 130, 10, 62, -6); put('volcano', L * 0.45, -150, 34, 2); put('volcano', L * 0.2, 160, 38, 2); }
    if (R.look === 'fjord') for (let i = 0; i < 12; i++) put('peak', i * L / 10 - 20, (i % 2 ? 1 : -1) * (105 + (i * 37) % 50), 34 + (i * 13) % 26, 4, i);
    if (R.look === 'niagara') { for (const [f, h] of R.falls) { const m = put('rainbow', f + 16, 0, R.half(f) + 9, -h * 0 - 3); m.scale.z = 1; for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const q = put('rock', f + 4.6 + i * 2, s * (R.half(f) + 2.6 + i * 1.3), 2.7 - i * 0.5, 0.4, i * 2); q.castShadow = true; /* at the foot of the falls: up on the lip they block the camera */ } } put('rainbow', L + 60, 0, 90, -20); }
    if (R.look === 'flush') { put('toilet', L + 46, 0, 30, -9, PI); put('duck', L * 0.5, -70, 18, 18, 1.2); put('roll', L * 0.3, 74, 20, 26, 0.5); put('roll', L * 0.75, -74, 20, 26, -0.4); }
    if (R.look === 'guts') { put('toilet', L + 50, 0, 26, -8, PI); put('germ', L * 0.4, -46, 13, 14, 1.2); put('germ', L * 0.75, 46, 15, 14, -1.2); put('pill', L * 0.2, 44, 12, 16, 0.4); }
    if (R.look === 'pinball') { const m = this.add(BUILD.sign({ text: 'TOOTLE PINBALL' })); m.position.set(R.center(L), R.y(L) + 22, L + 44); m.scale.setScalar(1.9); put('joystick', L * 0.35, -66, 15, 6, 0.6); put('joystick', L * 0.7, 66, 15, 6, -0.6); put('token', L * 0.5, -72, 16, 8, 1); put('token', L * 0.2, 70, 14, 8, -1); }
    if (R.look === 'thunder') { put('uluru', L * 0.3, -190, 95, -2, 0.5); put('uluru', L * 0.72, 190, 110, -2, -0.6); put('uluru', L + 190, 0, 120, -8); for (let i = 0; i < 6; i++) put('mesa', i * L / 6 + 50, (i % 2 ? 1 : -1) * (66 + i * 5), 26, 4, i); }
    if (R.look === 'swamp') for (let i = 0; i < 8; i++) put('deadtree', i * L / 8 + 20, (i % 2 ? 1 : -1) * (30 + (i * 13) % 20), 9 + i % 3 * 2, 2, i * 2);
  }

  /** t: round time used for the raft being drawn. used: one-shots my raft has already set off. */
  update(t, time, dt, cam, used) {
    const R = this.R; this.flow = (this.flow ?? time) + dt * (R.surge ? 1 + R.surge(t) / 4 : 1); this.mat.uniforms.time.value = this.flow; // the river really does run backwards
    if (this.rings) this.strikes(t, time); if (this.look.air === 'rain') this.rain(time, cam);
    if (this.ribs) { this.ribZ.forEach((z, i) => { const w = R.half(z) + 12 + Math.sin(time * 1.5 - i * 0.9) * 0.8; D.position.set(R.center(z), R.y(z) + 2, z); D.rotation.set(0, 0, 0); D.scale.set(w, w * 0.95, 16); D.updateMatrix(); this.ribs.setMatrixAt(i, D.matrix); }); D.scale.setScalar(1); this.ribs.instanceMatrix.needsUpdate = true; }
    for (const { h, m, s } of this.whirls) if (h.amp) { const x = whirlX(h, t); m.position.x = x; if (s) s.position.set(x, m.position.y - 0.2, h.z); }
    for (const b of this.bumpers.values()) { b.hit = Math.max(0, b.hit - dt * 3.5); const { m, o } = b.q, u = m.userData, k = b.hit; u.ring.color.copy(u.c).multiplyScalar(1.3 + Math.max(0, Math.sin(time * 4 + o.i)) * 0.5 + k * 4); const s = 1 + Math.sin(k * 9) * k * 0.22; m.scale.set(o.r * s, o.r * (2 - s), o.r * s); }
    for (const q of this.obs) {
      const { o, m, y } = q;
      if (o.gone !== undefined) { const on = t < o.gone; if (m.visible && !on) this.onSmash?.(o, y); m.visible = on; if (!on) continue; } else if (!m.visible && !o.ring && o.kind === 'ice') m.visible = true;
      if (o.still || Math.abs(o.z - cam.position.z) > 170 + (o.roam || 0)) continue; o.at(t, o.view ||= {}); const v = o.view;
      if (o.kind === 'meteor') { const fall = v.u < 0.48, up = v.u > 0.3; m.visible = up && v.u < 0.97; m.position.set(v.x, y + 0.3 + v.h, v.z); if (fall) m.rotation.set(time * 5, time * 3, 0); else m.rotation.set(0.4, v.rot * 2, 0.2); const k = fall ? v.u / 0.48 : 1; q.ring.visible = v.u > 0.05 && v.u < 0.5; q.ring.position.set(v.x, y + 0.42, v.z); q.ring.scale.setScalar(o.r * (2.1 - k * 0.9)); q.ring.material.color.set(Math.sin(time * (10 + k * 14)) > 0 ? '#ff2d2d' : '#ffe14d'); continue; }
      if (o.kind === 'muscle') { o.at(t + 0.5, SOON); const w = SOON.k > v.k + 0.01; m.position.set(v.x, y + 0.5, v.z); m.scale.set(o.r * (1 + v.k * 0.05), o.r * (1.02 - v.k * 0.08 + Math.sin(time * 2 + o.z) * 0.012), o.r); const e = m.material; e.emissiveIntensity += ((w ? 0.5 + Math.sin(time * 20) * 0.2 : v.k * 0.18) - e.emissiveIntensity) * Math.min(1, dt * 12); continue; }
      if (o.kind === 'steel') { const yy = this.R.y(v.z); m.visible = !v.off; m.position.set(v.x, yy + 1.35, v.z); m.userData.roll.rotation.x = v.rot; continue; }
      if (o.kind === 'broccoli') { m.position.set(v.x, y - 0.2, v.z); m.rotation.set(0, 0, -v.rot * 0.9); continue; }
      m.position.set(v.x, y + (o.kind === 'croc' ? 0.12 : 0.2) + Math.sin(time * 1.6 + o.z) * 0.12, v.z);
      if (o.kind === 'croc') { const u = o.lunge(t), open = u > 0.5 && u < 0.78 ? 0.75 : u >= 0.78 && u < 0.84 ? 0.05 : 0.12 + Math.sin(time * 2 + o.z) * 0.06, J = m.userData.jaw; J.rotation.z += (-open - J.rotation.z) * Math.min(1, dt * 22); if (u > 0.5 && u < 0.62) m.position.z += Math.sin(time * 55) * 0.08; continue; }
      m.rotation.y = v.rot; if (o.kind === 'rolls') for (const c of m.children) c.rotation.x += dt * 2; if (o.kind === 'poo') m.rotation.z = Math.sin(time * 2 + o.z) * 0.14;
    }
    for (const [i, { m }] of this.gas.entries()) { const u = used?.get('gas' + i), left = u !== undefined && t > u ? clamp01((t - u - 4) / 2) : 1; m.material.opacity = (0.5 + Math.sin(time * 3 + i) * 0.14) * left; }
    for (const { j, m, y } of this.jets) { const k = jetState(j, t); m.material.opacity = k === 2 ? 1 : 0.3 + k * 0.6; m.scale.setScalar(k === 2 ? 1.25 : 0.7 + k * 0.4 + (k ? Math.sin(time * 26) * 0.05 * k : 0)); m.position.y = y + 0.45; }
    for (const { f, b } of this.fans) { b.userData.v = (b.userData.v || 0) + (fanPower(f, t) * 26 + 1.5 - (b.userData.v || 0)) * Math.min(1, dt * 3); b.rotation.x += b.userData.v * dt; }
    if (this.wave) { const z = Math.min(this.R.wave(t), this.R.len + 10), W = this.wave; W.visible = z > -44; W.position.set(this.R.center(z), this.R.y(z) - 0.1, z); W.rotation.y = Math.atan2(this.R.center(z + 4) - this.R.center(z - 4), 8); W.scale.set(1, 1 + Math.sin(time * 3.1) * 0.06, 1); W.userData.riders.forEach((q, i) => { q.position.y = 4.6 + Math.sin(time * 3 + i * 2) * 0.5; q.rotation.set(Math.sin(time * 2.3 + i) * 0.3, time * (i % 2 ? 0.8 : -0.6), Math.cos(time * 2 + i) * 0.3); }); this.waveZ = z; }
  }
}
const clamp01 = (v) => Math.max(0, Math.min(1, v));
