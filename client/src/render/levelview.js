// Turns shared level data into meshes and animates them from the same time functions physics uses.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { material, worldUV, vertexMat, rim, canvas, tex, mix } from './materials.js';
import { RiverView } from './riverview.js';
import { WALL, wallZ } from '@shared/levels/hard.js';
import { DecoSet, BUILD, fuse, sph, cyl, rbox, cached, isShared, torus, lathe } from './deco.js';

const C2 = new THREE.Color(), C3 = new THREE.Color('#7dff6a').multiplyScalar(1.35);
const D = new THREE.Object3D(), m4 = new THREE.Matrix4(), qA = new THREE.Quaternion(), vA = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
const SOLO = new Set(['whoopee', 'bumper', 'conveyor', 'puddle', 'net', 'fan', 'nozzle', 'glove']);

function roundCyl(r, h, n = 48) {
  const b = Math.min(0.28, h * 0.3, r * 0.4), pts = [[0, -h / 2]];
  for (let i = 0; i <= 4; i++) { const a = -Math.PI / 2 + i / 4 * Math.PI / 2; pts.push([r - b + Math.cos(a) * b, -h / 2 + b + Math.sin(a) * b]); }
  for (let i = 0; i <= 4; i++) { const a = i / 4 * Math.PI / 2; pts.push([r - b + Math.cos(a) * b, h / 2 - b + Math.sin(a) * b]); }
  pts.push([0, h / 2]); return lathe(pts, n);
}

export class LevelView {
  constructor(engine, level) {
    this.engine = engine; this.L = level; this.T = engine.theme; this.group = new THREE.Group(); engine.scene.add(this.group);
    this.motions = level.motions.map((m) => { const g = new THREE.Group(); g.userData.fn = m.fn; this.group.add(g); return g; });
    this.p = [0, 0, 0]; this.q = [0, 0, 0, 1];
    this.squash = new Map(); this.timed = []; this.doors = []; this.falling = []; this.scroll = []; this.fans = []; this.saws = []; this.own = []; this.lit = new Map();
    this.buildPieces(); if (level.tiles) this.buildTiles(); if (level.river) this.river = new RiverView(engine, level, this.group, this.own);
    this.deco = new DecoSet(level.deco); this.group.add(this.deco.group); this.buildPickups();
    if (level.type === 'tag') this.discoLights(); if (level.walls) this.buildHints();
    engine.liquid.visible = !level.river;
  }
  color(c) { return typeof c === 'string' && c.length === 1 ? this.T[c] : c; }

  geometry(p, M) {
    let g;
    if (p.shape === 'box') g = new RoundedBoxGeometry(p.hx * 2, p.hy * 2, p.hz * 2, 3, Math.min(p.look.b ?? 0.28, p.hx * 0.95, p.hy * 0.95, p.hz * 0.95));
    else if (p.shape === 'cyl') g = roundCyl(p.r, p.hy * 2, p.r > 5 ? 72 : 32); else g = new THREE.SphereGeometry(p.r, 32, 22);
    if (p.look.m === 'door') { const a = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < a.count; i++) u.setXY(i, a.getX(i) / (p.hx * 2) + 0.5, a.getY(i) / (p.hy * 2) + 0.5); } else if (p.shape !== 'sphere') worldUV(g, M.scale, M.radial); else { const u = g.attributes.uv, k = Math.max(2, Math.round(p.r * 6.28 / (M.scale || 2))); for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * k, u.getY(i) * k / 2); }
    return g;
  }

  buildPieces() {
    const stat = new Map(), dyn = new Map();
    for (const p of this.L.pieces) {
      if (p.look.hide) continue;
      const M = material(p.look.m, this.color(p.look.c), p.look.c2 ? this.color(p.look.c2) : '#ffffff');
      const solo = SOLO.has(p.look.m) || p.look.m === 'saw' || p.door !== undefined || p.vanishAt !== undefined, g = this.special(p) || this.geometry(p, M);
      if (solo) {
        let mat = M.mat;
        if (p.look.m === 'conveyor') { mat = M.mat.clone(); rim(mat, 0.15); mat.map = M.mat.map.clone(); mat.map.needsUpdate = true; this.scroll.push([mat.map, p.look.s]); this.own.push(mat); }
        const mesh = new THREE.Mesh(g, g.attributes.color ? vertexMat('gloss') : mat); mesh.castShadow = !mat.transparent; mesh.receiveShadow = true;
        mesh.position.set(...p.lp); mesh.quaternion.set(...p.lq); (p.motion >= 0 ? this.motions[p.motion] : this.group).add(mesh);
        if (p.look.m === 'glove') { mesh.scale.set(1, 0.92, 1); if (p.look.s < 0) mesh.rotation.y = Math.PI; }
        if (p.bounce || p.bump) this.squash.set(p.i, { mesh, v: 0, x: 0, k: p.bump ? 1 : 0 });
        if (p.door !== undefined) this.doors[p.door] = { mesh, z: p.lp[2] };
        if (p.vanishAt !== undefined) this.timed.push({ mesh, at: p.vanishAt, y: mesh.position.y, kind: p.kind });
        if (p.look.m === 'fan') this.addFan(p, mesh); if (p.look.m === 'saw') { const s = new THREE.Group(); s.position.copy(mesh.position); s.quaternion.copy(mesh.quaternion); mesh.parent.add(s); s.add(mesh); mesh.position.set(0, 0, 0); mesh.quaternion.identity(); this.saws.push([mesh, p.look.s || 1]); }
        continue;
      }
      g.applyMatrix4(m4.compose(vA.set(...p.lp), qA.set(...p.lq), one)); const flat = g.index ? g.toNonIndexed() : g;
      const bag = p.motion >= 0 ? dyn : stat, key = p.motion + '#' + M.key; if (!bag.has(key)) bag.set(key, { M, motion: p.motion, list: [] }); bag.get(key).list.push(flat);
    }
    for (const bag of [stat, dyn]) for (const { M, motion, list } of bag.values()) {
      const g = list.length > 1 ? mergeGeometries(list, false) : list[0], mesh = new THREE.Mesh(g, M.mat); mesh.castShadow = mesh.receiveShadow = true; (motion >= 0 ? this.motions[motion] : this.group).add(mesh);
    }
  }
  /** Pieces that deserve their own silhouette. */
  special(p) {
    if (p.look.m === 'whoopee') {
      const r = p.r, h = p.hy * 2, g = lathe([[0, -h / 2], [r * 0.8, -h / 2], [r * 0.98, -h * 0.28], [r * 1.03, 0], [r * 0.96, h * 0.25], [r * 0.7, h * 0.46], [r * 0.3, h * 0.54], [0, h * 0.55]], 44), c = new THREE.Color(this.color(p.look.c));
      return fuse([[g, c], [torus(r * 1.0, 0.12, 10, 44), mix('#' + c.getHexString(), '#ffffff', 0.45), { r: [Math.PI / 2, 0, 0] }], [cyl(0.34, 0.5, 1.3, 16), c, { p: [r * 1.12, 0, 0], r: [0, 0, -Math.PI / 2] }], [torus(0.36, 0.12, 8, 18), mix('#' + c.getHexString(), '#ffffff', 0.45), { p: [r * 1.12 + 0.66, 0, 0], r: [0, Math.PI / 2, 0] }]]);
    }
    if (p.look.m === 'glove') return fuse([[sph(p.r, 28, 20), '#ff3148'], [sph(p.r * 0.42, 16, 12), '#ff3148', { p: [p.r * 0.2, p.r * 0.35, p.r * 0.8], s: [1.4, 0.9, 1] }], [cyl(p.r * 0.72, p.r * 0.85, p.r * 0.7, 20), '#ffffff', { p: [-p.r * 0.95, 0, 0], r: [0, 0, Math.PI / 2] }], [torus(p.r * 0.75, 0.08, 8, 24), '#ffd23f', { p: [-p.r * 0.7, 0, 0], r: [0, Math.PI / 2, 0] }]]);
    if (p.look.m === 'saw') return fuse([[cyl(p.r * 0.9, p.r * 0.9, p.hy * 1.5, 40), '#e6edf8'], [cyl(p.r * 0.34, p.r * 0.34, p.hy * 2.4, 24), '#ff5c4d'], [cyl(p.r * 0.1, p.r * 0.1, p.hy * 3, 12), '#ffd23f'], ...Array.from({ length: 22 }, (_, i) => { const a = i / 22 * 6.2832; return [new THREE.ConeGeometry(p.r * 0.13, p.r * 0.3, 4), '#c3cddd', { p: [Math.sin(a) * p.r * 0.93, 0, Math.cos(a) * p.r * 0.93], r: [Math.PI / 2, 0, -a - 0.5, 'YXZ'], s: [1, 1, 0.6] }]; })]);
    if (p.look.m === 'nozzle') return fuse([[cyl(p.r, p.r * 1.05, p.hy * 2, 24), '#f4f8ff'], [cyl(p.r * 0.7, p.r * 0.7, p.hy * 2 + 0.06, 24), '#5fc8ff'], [torus(p.r * 0.95, 0.12, 8, 28), '#ff6ba6', { p: [0, p.hy, 0], r: [Math.PI / 2, 0, 0] }]]);
    return null;
  }
  addFan(p, base) {
    const b = new THREE.Mesh(cached('blades', () => fuse([...Array.from({ length: 5 }, (_, i) => [sph(1, 12, 8), i % 2 ? '#ffffff' : '#ffd23f', { p: [Math.sin(i * 1.2566) * 1.35, 0, Math.cos(i * 1.2566) * 1.35], r: [0.35, i * 1.2566, 0], s: [0.42, 0.06, 1.25] }]), [sph(0.45), '#ff5277']])), vertexMat('gloss')); b.position.set(p.lp[0], p.lp[1] + 0.75, p.lp[2]); this.group.add(b); this.fans.push(b); base.material = material('fan', this.color('d')).mat;
    const h = 20, beam = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3, h, 24, 1, true), this.beamMat ||= new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { time: this.engine.time }, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float time; varying vec2 vU; void main(){ float s=sin(vU.x*75.)*.5+.5, l=fract(vU.y*2.5-time*1.6+floor(vU.x*12.)*.37); float a=smoothstep(.75,1.,s)*smoothstep(.0,.2,l)*smoothstep(.6,.2,l)*.4+.05; gl_FragColor=vec4(vec3(1.),a*(1.-vU.y)*smoothstep(0.,.1,vU.y)); }' })); beam.position.set(p.lp[0], p.lp[1] + h / 2, p.lp[2]); this.group.add(beam);
  }

  buildTiles() {
    if (this.L.tileBox) return this.buildSlices(); const L = this.L, R = L.tileR, shape = new THREE.Shape(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, r = R * 0.9; shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.46, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 3 }); g.rotateX(-Math.PI / 2); g.translate(0, -0.58, 0); worldUV(g, 2.9);
    const M = material('crumpet', '#ffffff'); this.tileMesh = new THREE.InstancedMesh(g, M.mat, L.tiles.length); this.tileMesh.castShadow = this.tileMesh.receiveShadow = true; this.tileMesh.frustumCulled = false;
    const c = new THREE.Color(), cols = ['#f7b45e', '#f08552', '#ffd27a'];
    L.tiles.forEach((t, i) => { D.position.set(t.x, t.y, t.z); D.rotation.set(0, 0, 0); D.scale.setScalar(1); D.updateMatrix(); this.tileMesh.setMatrixAt(i, D.matrix); c.set(cols[t.layer]).offsetHSL(0, 0, (((i * 7919) % 100) / 100 - 0.5) * 0.07); this.tileMesh.setColorAt(i, c); t.c = c.clone(); });
    this.tileFx = new Map(); this.group.add(this.tileMesh);
  }
  /** Square slices of cheese. They all look exactly the same: that is the joke. */
  buildSlices() {
    const L = this.L, [w, h] = L.tileBox, g = new RoundedBoxGeometry(w - 0.06, h, w - 0.06, 3, 0.13); g.translate(0, -h / 2, 0); worldUV(g, 3); const M = material('cheese', '#ffffff'), c = new THREE.Color();
    this.tileMesh = new THREE.InstancedMesh(g, M.mat, L.tiles.length); this.tileMesh.castShadow = this.tileMesh.receiveShadow = true; this.tileMesh.frustumCulled = false; D.rotation.set(0, 0, 0); D.scale.setScalar(1);
    L.tiles.forEach((t, i) => { D.position.set(t.x, t.y, t.z); D.updateMatrix(); this.tileMesh.setMatrixAt(i, D.matrix); c.set('#ffca45').offsetHSL(0, 0, (((i * 7919) % 100) / 100 - 0.5) * 0.06); this.tileMesh.setColorAt(i, c); t.c = c.clone(); }); this.tileFx = new Map(); this.group.add(this.tileMesh);
  }
  /** A solid slice lights up while somebody is on it, then forgets. Returns true when it was dark. */
  light(i, time) { const was = this.lit.get(i); this.lit.set(i, time); return was === undefined || time - was > 1.6; }
  /** Squeaky Bum Time: warning lanes on the floor for the walls that come from behind. */
  buildHints() {
    const g = new THREE.PlaneGeometry(WALL.w - 0.2, 7.6).rotateX(-Math.PI / 2); this.hints = Array.from({ length: WALL.cols }, (_, c) => { const m = new THREE.MeshBasicMaterial({ color: '#ff2d55', transparent: true, opacity: 0, depthWrite: false }); this.own.push(m); const q = new THREE.Mesh(g, m); q.position.set((c - (WALL.cols - 1) / 2) * WALL.w, 0.06, 0); q.renderOrder = 1; this.group.add(q); return q; });
  }
  crumble(i, at) { if (this.tileMesh && !this.tileFx.has(i)) { this.tileFx.set(i, at); this.tileMesh.setColorAt(i, new THREE.Color('#ff5a3c').lerp(this.L.tiles[i].c, 0.35)); this.tileMesh.instanceColor.needsUpdate = true; } }

  buildPickups() {
    this.pick = this.L.pickups.map((p) => {
      const g = new THREE.Group(), m = BUILD[{ beans: 'can', burrito: 'burrito', cork: 'cork' }[p.kind]]({}); m.scale.setScalar(p.kind === 'beans' ? 0.75 : p.kind === 'cork' ? 1 : 0.95); g.add(m);
      const halo = new THREE.Mesh(cached('halo', () => new THREE.PlaneGeometry(2.6, 2.6)), cached('halo' + p.kind, () => new THREE.MeshBasicMaterial({ map: tex(canvas(128, 128, (c) => { const q = c.createRadialGradient(64, 64, 4, 64, 64, 62), k = { beans: '255,120,90', burrito: '255,220,80', cork: '190,130,255' }[p.kind]; q.addColorStop(0, `rgba(${k},.75)`); q.addColorStop(1, `rgba(${k},0)`); c.fillStyle = q; c.fillRect(0, 0, 128, 128); }), false), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
      g.add(halo); g.position.set(p.x, p.y, p.z); this.group.add(g); return { g, m, halo, y: p.y, until: 0, pop: 1 };
    });
  }
  take(i, until) { const p = this.pick[i]; if (p) p.until = until; }

  discoLights() {
    this.spots = ['#ff4fd8', '#22d3ee', '#a3ff5e'].map((c, i) => { const l = new THREE.PointLight(c, 260, 34, 1.7); l.position.set(0, 7, 0); this.group.add(l); return { l, i }; });
  }

  // ---- events -------------------------------------------------------------------------------
  boing(i, amount = 1) { const s = this.squash.get(i); if (s) { s.x = -0.45 * amount; s.v = 0; } }
  breakDoor(i) { const d = this.doors[i]; if (!d || d.open) return null; d.open = true; this.falling.push({ m: d.mesh, v: new THREE.Vector3((Math.random() - 0.5) * 5, 5 + Math.random() * 3, 9 + Math.random() * 5), r: new THREE.Vector3(5 + Math.random() * 4, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6), t: 0 }); return d.mesh.position; }
  rattle(i) { const d = this.doors[i]; if (d && !d.open) d.shake = 0.4; return d?.mesh.position; }
  hype() { for (const a of this.deco.anim) if (a.m.userData.crowd) a.m.userData.hype = 1; }

  /** t = round time used by the interpolated player, now = server clock. */
  update(t, now, dt, cam) {
    const E = this.engine, time = E.time.value;
    for (const g of this.motions) { g.userData.fn(t, this.p, this.q); g.position.set(...this.p); g.quaternion.set(...this.q); }
    for (const s of this.squash.values()) if (s.x || s.v) { s.v += (-s.x * 260 - s.v * 11) * dt; s.x += s.v * dt; if (Math.abs(s.x) < 0.002 && Math.abs(s.v) < 0.02) s.x = s.v = 0; if (s.k) s.mesh.scale.set(1 - s.x * 0.7, 1 + s.x * 0.2, 1 - s.x * 0.7); else s.mesh.scale.set(1 - s.x * 0.28, 1 + s.x, 1 - s.x * 0.28); }
    for (const q of this.timed) {
      const left = q.at - t;
      if (left > 3.2) { if (!q.kind) q.mesh.position.set(0, q.y, 0); } else if (left > 0) { q.mesh.position.set(Math.sin(time * 60) * 0.06, q.y - (3.2 - left) * 0.03, Math.cos(time * 53) * 0.06); q.mesh.visible = left < 0.25 || Math.sin(left * 14) > -0.75; } else { q.mesh.visible = left > -4; q.mesh.position.y = q.y - left * left * 9; q.mesh.rotation.z = left * 0.12; }
    }
    if (this.tileFx?.size) { let dirty = false; for (const [i, at] of this.tileFx) { const a = at - now, q = this.L.tiles[i]; if (a < -2.5) continue; dirty = true; D.scale.setScalar(a < -1.5 ? Math.max(0.001, 2.5 + a) : 1); if (a > 0) D.position.set(q.x + Math.sin(time * 70 + i) * 0.05, q.y - 0.12, q.z + Math.cos(time * 61 + i) * 0.05); else D.position.set(q.x, q.y - 0.12 - a * a * 13, q.z); D.rotation.set(a < 0 ? a * 0.7 : 0, 0, a < 0 ? a * 0.5 : 0); if (a < -2.4) D.scale.setScalar(0.0001); D.updateMatrix(); this.tileMesh.setMatrixAt(i, D.matrix); } D.rotation.set(0, 0, 0); if (dirty) this.tileMesh.instanceMatrix.needsUpdate = true; }
    for (const d of this.doors) if (d?.shake > 0) { d.shake -= dt; d.mesh.position.z = d.z + Math.sin(d.shake * 90) * 0.12 * Math.max(0, d.shake) * 2.5; }
    for (let i = this.falling.length - 1; i >= 0; i--) { const f = this.falling[i]; f.t += dt; f.v.y -= 26 * dt; f.m.position.addScaledVector(f.v, dt); f.m.rotation.x += f.r.x * dt; f.m.rotation.y += f.r.y * dt; f.m.rotation.z += f.r.z * dt; if (f.t > 3) { f.m.visible = false; this.falling.splice(i, 1); } }
    for (const [m, s] of this.scroll) m.offset.y -= s * dt / 3;
    for (const f of this.fans) f.rotation.y += dt * 13; for (const [m, s] of this.saws) m.rotation.y += dt * 15 * s;
    if (this.lit.size) { let q = false; for (const [i, at] of this.lit) { const k = 1 - (time - at) / 1.6; if (this.tileFx.has(i)) continue; q = true; this.tileMesh.setColorAt(i, C2.copy(this.L.tiles[i].c).lerp(C3, Math.max(0, k) * 0.85)); if (k <= 0) this.lit.delete(i); } if (q) this.tileMesh.instanceColor.needsUpdate = true; }
    if (this.hints) { let w = null; for (const a of this.L.walls) { const e = a.at - t; if (a.dir < 0 && e > -0.25 && e < 1.9) { w = a; break; } } this.behind = w; const k = w ? Math.min(1, (1.9 - (w.at - t)) * 3) * (0.42 + Math.sin(time * 16) * 0.16) : 0; this.hints.forEach((m, c) => { m.visible = k > 0.01; if (w) { m.material.color.set(w.pat[c] === 2 ? '#ff2d55' : w.pat[c] ? '#ffb02e' : '#4dff88'); m.material.opacity = k; } }); }
    this.pick.forEach((p, i) => { const on = now > p.until; p.pop += ((on ? 1 : 0) - p.pop) * Math.min(1, dt * 10); p.g.visible = p.pop > 0.03; if (!p.g.visible) return; p.g.scale.setScalar(p.pop); p.g.position.y = p.y + Math.sin(time * 2.4 + i) * 0.16; p.m.rotation.y += dt * 2; p.halo.quaternion.copy(cam.quaternion); });
    this.river?.update(t, time, dt, cam, this.used);
    if (this.spots) for (const { l, i } of this.spots) { const a = time * (0.7 + i * 0.2) + i * 2.1; l.position.set(Math.sin(a) * 13, 6 + Math.sin(a * 1.7) * 2, Math.cos(a) * 13); }
    let ly = this.T.liquid.y; if (this.L.slimeY) ly = this.L.slimeY(t); this.liquidY = ly; if (!this.L.river) E.liquid.position.y = ly;
    this.deco.update(time, dt, ly);
  }

  dispose() {
    this.engine.scene.remove(this.group);
    this.group.traverse((m) => { if (m.geometry && !isShared(m.geometry)) m.geometry.dispose(); if (m.isInstancedMesh) m.dispose(); });
    for (const m of this.own) { m.map?.dispose(); m.dispose(); }
  }
}
