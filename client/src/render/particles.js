// Two instanced billboard pools: cartoon gas clouds and small solid bits (confetti, crumbs, sparks).
import * as THREE from 'three';
import { canvas, tex } from './materials.js';

function cloudTex() {
  // 2x2 atlas of lumpy toon puffs, lit from above
  return tex(canvas(512, 512, (g) => {
    for (let k = 0; k < 4; k++) {
      const ox = (k % 2) * 256 + 128, oy = (k >> 1) * 256 + 128, lob = Array.from({ length: 9 }, (_, i) => { const a = i / 9 * 6.283 + k; return [Math.cos(a) * (44 + (i * 37 + k * 13) % 16), Math.sin(a) * (40 + (i * 53 + k * 7) % 16), 34 + (i * 29 + k * 11) % 18]; }); lob.push([0, 0, 62]);
      const blob = (dx, dy, dr, c, b) => { g.fillStyle = c; g.filter = b ? `blur(${b}px)` : 'none'; g.beginPath(); for (const [x, y, r] of lob) { g.moveTo(ox + x + dx + r + dr, oy + y + dy); g.arc(ox + x + dx, oy + y + dy, Math.max(1, r + dr), 0, 6.3); } g.fill(); };
      blob(0, 0, 4, 'rgba(150,150,150,.5)', 7); blob(0, 2, -3, '#b4b4b4', 3); blob(-3, -7, -10, '#e2e2e2', 5); blob(-8, -17, -22, '#ffffff', 7);
    } g.filter = 'none';
  }), false);
}

const VERT = `attribute vec3 iPos; attribute vec4 iCol; attribute vec3 iSRF; varying vec2 vU; varying vec4 vC; varying float vF;
  void main(){ float c=cos(iSRF.y), s=sin(iSRF.y); vec2 q=position.xy; q=vec2(q.x*c-q.y*s,q.x*s+q.y*c)*iSRF.x; FLIP vec4 mv=viewMatrix*vec4(iPos,1.); mv.xy+=q; gl_Position=projectionMatrix*mv; vU=uv; float f=floor(iSRF.z); ATLAS vC=iCol; vF=-mv.z; }`;

class Pool {
  constructor(scene, n, opts) {
    this.n = n; this.P = []; const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); this.col = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.srf = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    for (const a of [this.pos, this.col, this.srf]) a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iPos', this.pos); g.setAttribute('iCol', this.col); g.setAttribute('iSRF', this.srf); g.instanceCount = 0; this.g = g;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { map: { value: opts.map || null } },
      vertexShader: VERT.replace('FLIP', opts.map ? '' : 'q.y*=abs(cos(iSRF.z*9.));').replace('ATLAS', opts.map ? 'vU=(uv+vec2(mod(f,2.),floor(f/2.)))*.5;' : ''),
      fragmentShader: `uniform sampler2D map; varying vec2 vU; varying vec4 vC; varying float vF; void main(){ ${opts.map ? 'vec4 t=texture2D(map,vU); vec3 c=vC.rgb*mix(.62,1.35,smoothstep(.55,1.,t.r)); float a=t.a*vC.a*smoothstep(.4,2.2,vF);' : 'vec2 d=abs(vU-.5); if(max(d.x,d.y)>.5) discard; vec3 c=vC.rgb; float a=vC.a;'} if(a<.01) discard; gl_FragColor=vec4(c,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; scene.add(this.mesh);
  }
  add(p) { if (this.P.length >= this.n) this.P.shift(); this.P.push(p); }
  update(dt, cam, sort) {
    const P = this.P; let w = 0;
    for (let i = 0; i < P.length; i++) { const p = P[i]; p.t += dt; if (p.t >= p.life) continue; p.vy += p.g * dt; const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy *= d; p.vz *= d; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.r += p.w * dt; P[w++] = p; } P.length = w;
    if (sort) { const c = cam.position; for (const p of P) p.d = (p.x - c.x) ** 2 + (p.y - c.y) ** 2 + (p.z - c.z) ** 2; P.sort((a, b) => b.d - a.d); }
    const a = this.pos.array, c = this.col.array, s = this.srf.array;
    for (let i = 0; i < w; i++) { const p = P[i], k = p.t / p.life, e = 1 - (1 - k) ** 3; a[i * 3] = p.x; a[i * 3 + 1] = p.y; a[i * 3 + 2] = p.z; c[i * 4] = p.cr; c[i * 4 + 1] = p.cg; c[i * 4 + 2] = p.cb; c[i * 4 + 3] = p.a * (k < 0.08 ? k / 0.08 : 1 - Math.max(0, (k - p.hold) / (1 - p.hold))); s[i * 3] = p.s0 + (p.s1 - p.s0) * e; s[i * 3 + 1] = p.r; s[i * 3 + 2] = p.f + (p.flip ? p.t : 0); }
    this.g.instanceCount = w; this.pos.needsUpdate = this.col.needsUpdate = this.srf.needsUpdate = true;
  }
}

const C = new THREE.Color(), R = (a, b) => a + Math.random() * (b - a);
const CONF = ['#ff5fa2', '#ffd23f', '#2ec4ff', '#7ddc3a', '#b07bff', '#ff7a3d', '#ffffff'];

export class Particles {
  constructor(scene) { this.gas = new Pool(scene, 700, { map: cloudTex() }); this.bits = new Pool(scene, 900, {}); this.hue = 0; this.scale = 1; }
  tint(c) { if (c === 'rainbow') { this.hue = (this.hue + 0.083) % 1; return C.setHSL(this.hue, 0.9, 0.62); } return C.set(c); }
  puff(x, y, z, vx, vy, vz, color, size = 0.5, life = 0.9, a = 0.85) { const c = this.tint(color), j = R(0.86, 1.12); this.gas.add({ x, y, z, vx, vy, vz, g: 1.6, drag: 2.6, t: 0, life: life * R(0.8, 1.2), s0: size * 0.35, s1: size * R(1.1, 1.6), r: R(0, 6.28), w: R(-1.4, 1.4), cr: c.r * j, cg: c.g * j, cb: c.b * j, a, hold: 0.35, f: Math.floor(R(0, 4)) }); }
  bit(x, y, z, vx, vy, vz, color, size = 0.14, life = 1, g = -16, drag = 0.6) { const c = C.set(color); this.bits.add({ x, y, z, vx, vy, vz, g, drag, t: 0, life: life * R(0.7, 1.2), s0: size, s1: size * 0.7, r: R(0, 6.28), w: R(-9, 9), cr: c.r, cg: c.g, cb: c.b, a: 1, hold: 0.7, f: Math.random(), flip: true }); }

  /** A continuous toot stream out of somebody's back end. */
  stream(p, yaw, color, vx, vz, n = 1, up = 0) { for (let i = 0; i < n; i++) { const s = R(3, 6.5); this.puff(p.x + R(-0.1, 0.1), p.y + R(-0.1, 0.12), p.z + R(-0.1, 0.1), vx * 0.35 - Math.sin(yaw) * s + R(-0.8, 0.8), R(-0.3, 1) + up, vz * 0.35 - Math.cos(yaw) * s + R(-0.8, 0.8), color, R(0.65, 1.15), R(0.5, 0.95), 0.8); } }
  jumpToot(x, y, z, color) { for (let i = 0; i < 13; i++) { const a = R(0, 6.28), s = R(1.5, 4.6); this.puff(x, y + 0.35, z, Math.cos(a) * s, R(-6, -1), Math.sin(a) * s, color, R(0.8, 1.6), R(0.55, 1)); } }
  blast(x, y, z, color) { for (let i = 0; i < 46; i++) { const a = R(0, 6.28), e = R(-0.1, 0.8), s = R(7, 17); this.puff(x, y, z, Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s * 0.7, Math.sin(a) * Math.cos(e) * s, color, R(1.4, 3), R(0.7, 1.5), 0.85); } for (let i = 0; i < 16; i++) this.bit(x, y, z, R(-9, 9), R(2, 10), R(-9, 9), '#7a4a2a', R(0.08, 0.18), 0.9); }
  dust(x, y, z, n = 7, c = '#ffffff') { for (let i = 0; i < n; i++) { const a = R(0, 6.28), s = R(1.5, 4); this.puff(x, y + 0.12, z, Math.cos(a) * s, R(0, 0.8), Math.sin(a) * s, c, R(0.35, 0.7), R(0.3, 0.55), 0.6); } }
  stars(x, y, z, n = 12) { for (let i = 0; i < n; i++) this.bit(x, y, z, R(-7, 7), R(2, 9), R(-7, 7), i % 2 ? '#ffe14d' : '#ffffff', R(0.12, 0.24), 0.6); }
  splash(x, y, z, c) { for (let i = 0; i < 24; i++) { const a = R(0, 6.28), s = R(1, 6); this.puff(x, y + 0.3, z, Math.cos(a) * s, R(5, 13), Math.sin(a) * s, c, R(0.5, 1.2), R(0.5, 1), 0.9); this.gas.P[this.gas.P.length - 1].g = -22; } }
  confetti(x, y, z, n = 60, w = 4) { for (let i = 0; i < n; i++) this.bit(x + R(-w, w), y + R(0, 1), z + R(-w, w), R(-5, 5), R(6, 15), R(-5, 5), CONF[i % CONF.length], R(0.16, 0.32), 3, -9, 1.5); }
  crumbs(x, y, z, c = '#d98b4a', n = 8) { for (let i = 0; i < n; i++) this.bit(x + R(-0.8, 0.8), y, z + R(-0.8, 0.8), R(-2, 2), R(0, 4), R(-2, 2), c, R(0.1, 0.26), 0.9); }
  stink(x, y, z, c) { this.puff(x + R(-0.4, 0.4), y + R(0.2, 1.6), z + R(-0.4, 0.4), R(-0.3, 0.3), R(0.4, 1.1), R(-0.3, 0.3), c, R(0.4, 0.8), 1.1, 0.5); }
  update(dt, cam) { this.gas.update(dt, cam, true); this.bits.update(dt, cam, false); }
  clear() { this.gas.P.length = this.bits.P.length = 0; }
}
