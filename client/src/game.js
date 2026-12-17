// Gameplay loop: local simulation, remote interpolation, camera, effects.
import * as THREE from 'three';
import { STEP, INTERP_DELAY, ST, ACT, FLAG, TEAMS, EMOTES, MOVE, COUNTDOWN } from '@shared/constants.js';
import { World, PlayerSim, wireToWorld, sphereHit } from '@shared/physics.js';
import { buildLevel } from '@shared/levels/index.js';
import { progressOf } from '@shared/levels/builder.js';
import { SEATS, RAFT, jetState, fanPower, boltState, whirlX } from '@shared/raft.js';
import { burp, burpWarn } from '@shared/levels/hardrafts.js';
import { angDiff, lerpAngle, clamp } from '@shared/math.js';
import { LevelView } from './render/levelview.js';
import { Character } from './render/character.js';
import { Particles } from './render/particles.js';
import { material, vertexMat } from './render/materials.js';
import { fuse, cyl, rbox, cap, sph, BUILD, torus } from './render/deco.js';
import { sound } from './audio.js';
import { me, save } from './store.js';
import { line } from './lines.js';
import { RaftPilot } from './raftpilot.js';

const V = new THREE.Vector3(), V2 = new THREE.Vector3(), nrm = [0, 0, 0];
const R = (a, b) => a + Math.random() * (b - a);
let blobGeo, blobMat; // soft round shadow: shows where you will land, and stands in for real shadows on Low
function blob() {
  if (!blobMat) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), q = g.createRadialGradient(32, 32, 4, 32, 32, 31); q.addColorStop(0, 'rgba(30,12,60,.62)'); q.addColorStop(0.6, 'rgba(30,12,60,.42)'); q.addColorStop(1, 'rgba(30,12,60,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); blobGeo = new THREE.PlaneGeometry(1.7, 1.7).rotateX(-Math.PI / 2); blobMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false }); }
  return new THREE.Mesh(blobGeo, blobMat);
}

export class Game {
  constructor(engine, net, input, ui) {
    Object.assign(this, { engine, net, input, ui }); this.fx = new Particles(engine.scene); this.chars = new Map(); this.players = new Map(); this.n = 0; this.mode = 'menu';
    this.camYaw = 0; this.camPitch = 0.32; this.camDist = 8.6; this.camPos = new THREE.Vector3(0, 6, -14); this.camAt = new THREE.Vector3(); this.shake = 0; this.fov = 62; this.sendT = 0; this.near = []; this.hudT = 0; this.rank = 0; this.bombs = new Set(); this.rafts = []; this.tiles = new Map(); this.spec = 0; this.acc = 0;
    this.prev = { x: 0, y: 0, z: 0, yaw: 0 }; this.menuYaw = 0.35; this.podiumG = null; this.slowmo = 0;
  }
  name(n) { return this.players.get(n)?.name || 'Somebody'; }
  get racing() { return this.mode === 'game' && this.level?.type !== 'lobby'; }
  isMe(n) { return n === this.n; }

  // ---- level lifecycle ----------------------------------------------------------------------
  load(m) {
    this.unload(); this.mode = 'game'; this.msg = m; this.introEnd = m.go - COUNTDOWN; this.frames = 0; this.go = m.go; this.end = m.end; this.introAt = m.intro; this.phase = m.phase;
    this.level = buildLevel(m.id, m.seed); this.engine.setTheme(this.level.theme); this.world = new World(this.level); this.view = new LevelView(this.engine, this.level);
    for (const i of m.doors) { this.level.doors[i].open = true; this.world.pieces[this.level.doors[i].piece].gone = true; this.view.breakDoor(i); }
    for (const i of m.tiles) { this.tiles.set(i, 0); this.view.crumble(i, this.net.now() - 2); } for (const [i, u] of m.taken) this.view.take(i, u);
    this.bombs = new Set(m.bombs); this.fuse = m.fuse; this.goals = m.goals; this.teams = new Map(m.teams || []); this.team = m.team; this.raftCrews = m.rafts; this.myRaft = m.rafts.findIndex((c) => c.includes(this.n)); this.finished = new Set(); this.gone = new Set(); this.rank = 0; this.deadT = 0; this.spec = 0; this.raftPlace = 0; this.pilot = null; this.aim = undefined; this.raftFart = this.lastFart = false; this.rYaw = 0; this.learn = { push: 0, toots: 0, pops: 0 };
    const sp = this.level.spawns[m.spawn % this.level.spawns.length];
    if (m.play && this.level.type !== 'raft') { this.sim = new PlayerSim(this.world, this.n); this.sim.spawn(sp.x, sp.y, sp.z, sp.yaw); this.copyPrev(); } else this.sim = null;
    this.simT = this.net.now() - this.go; this.camYaw = sp.yaw; this.camPitch = 0.34; this.camDist = this.level.type === 'raft' ? 17.5 : 8.8; this.intro = !!(m.phase === 'intro'); this.lastCount = 9; this.done = false; this.failCp = -1; this.fails = 0;
    if (this.level.type === 'raft') this.buildRafts(m.rafts); if (this.level.ball) this.buildBall();
    for (const i of m.broke || []) { const o = this.level.river.obstacles[i]; o.gone = -1e9; o.sure = true; }
    if (this.view.river) this.view.river.onSmash = (o, y) => { if (o.gone < -1e8) return; for (let i = 0; i < 34; i++) this.fx.bit(o.x + R(-1, 1) * o.hx, y + R(0, 2.4), o.z, R(-6, 6), R(2, 11), R(-2, 12), i % 3 ? '#9fe0ff' : '#ffffff', R(0.2, 0.6), 1.3); this.fx.dust(o.x, y + 1, o.z, 9, '#e6f7ff'); sound.fx('smash', { x: o.x, y, z: o.z }); };
    this.net.snaps.length = 0; this.input.clearEdges(); this.snapCam = true; this.camUp = 0;
    const song = this.level.type === 'lobby' ? 'lobby' : m.final ? 'final' : this.level.type === 'raft' ? 'river' : this.level.type === 'race' ? 'race' : 'arena'; sound.music(song); sound.warm([...this.players.values()].map((p) => p.cos.sound || 'classic'));
  }
  /** The server moved the start because somebody was still loading. */
  setGo(go, end) { this.go = go; this.end = end; if (this.pilot) this.pilot.go = go; this.simT = this.net.now() - go; }
  /** Tell the server we can see the level, after a couple of real frames so the slow first one is behind us. */
  tellLoaded() { if (this.told !== this.msg) { this.told = this.msg; this.net.send({ t: 'loaded', round: this.msg.round }); } }
  unload() {
    for (const c of this.chars.values()) { c.ch.dispose(); c.blob?.removeFromParent(); } this.chars.clear(); this.view?.dispose(); this.view = null; this.sim = null; this.tiles.clear(); this.fx.clear(); sound.stopAll(); this.engine.renderer.toneMappingExposure = 0.92; this.flash = 0; this.rumbled = this.burped = false; this.warned = null; this.litT = 0;
    for (const r of this.rafts) r.g.removeFromParent(); this.rafts = []; this.pilot = null; this.arrow?.removeFromParent(); this.arrow = null; this.ballMesh?.removeFromParent(); this.ballMesh = null; this.podiumG?.removeFromParent(); this.podiumG = null; this.podiumChars?.forEach((c) => c.dispose()); this.podiumChars = null; this.menuChar?.dispose(); this.menuChar = null;
  }
  menu() {
    this.unload(); this.mode = 'menu'; this.level = buildLevel('lobby', 1); this.engine.setTheme('candy'); this.world = new World(this.level); this.view = new LevelView(this.engine, this.level); this.go = 0; this.bombs.clear(); this.teams = new Map(); sound.music('menu');
    this.menuChar = new Character(me.cos); this.engine.scene.add(this.menuChar.root); this.snapCam = true; this.menuT = 2;
  }
  setPlayers(list) {
    this.players = new Map(list.map((p) => [p.n, p]));
    for (const [n, c] of this.chars) { const p = this.players.get(n); if (!p || JSON.stringify(p.cos) !== c.cos || p.name !== c.name) { c.ch.dispose(); c.blob?.removeFromParent(); this.chars.delete(n); } }
  }
  char(n) {
    let c = this.chars.get(n); if (c) return c; const p = this.players.get(n); if (!p) return null;
    const team = this.level.team && this.teams.has(n) ? TEAMS[this.teams.get(n)] : null, cos = team && this.level.type === 'ball' ? { ...p.cos, color: team.color, color2: '#ffffff', pattern: p.cos.pattern === 'gold' ? 'belly' : p.cos.pattern } : p.cos;
    const ch = new Character(cos, p.name, { tag: n === this.n ? '#ffe14d' : team ? team.color : '#ffffff' }); this.engine.scene.add(ch.root);
    c = { ch, cos: JSON.stringify(p.cos), name: p.name, b: { n, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, state: ST.OUT, flags: 0, gas: 50 }, actN: -1, seen: 0, sT: 0 }; this.chars.set(n, c); return c;
  }

  buildRafts(crews) {
    crews.forEach((crew, i) => {
      const g = new THREE.Group(), c = TEAMS[i].color, H = RAFT.half - 0.35; const parts = [];
      for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2, x = Math.sin(a) * H, z = Math.cos(a) * H; parts.push([cap(0.46, H * 2, 8, 18), k % 2 ? c : '#ffffff', { p: [x, 0.25, z], r: [k % 2 ? Math.PI / 2 : 0, 0, k % 2 ? 0 : Math.PI / 2] }]); for (let q = -1; q < 2; q += 2) parts.push([torus(0.47, 0.06, 8, 20), '#2a1650', { p: [x + (k % 2 ? 0 : q * 1), 0.25, z + (k % 2 ? q * 1 : 0)], r: k % 2 ? [0, 0, 0] : [0, Math.PI / 2, 0] }]); }
      for (let k = -2; k <= 2; k++) parts.push([rbox(0.66, 0.16, H * 2, 0.06), k % 2 ? '#c98d50' : '#dba263', { p: [k * 0.69, 0.28, 0] }]);
      parts.push([cyl(0.05, 0.05, 2.6, 10), '#ffffff', { p: [0, 1.5, 0] }], [rbox(1.1, 0.62, 0.05, 0.02), c, { p: [0.58, 2.45, 0] }], [sph(0.1), '#ffd23f', { p: [0, 2.85, 0] }]);
      for (const [sx, sz] of SEATS) parts.push([cyl(0.5, 0.55, 0.16, 20), '#ffd23f', { p: [sx * RAFT.seat, 0.42, sz * RAFT.seat] }]);
      const m = new THREE.Mesh(fuse(parts), vertexMat('gloss')); m.castShadow = m.receiveShadow = true; g.add(m); const d = BUILD.duck(); d.scale.setScalar(0.75); d.position.set(0, 0.35, H + 0.5); g.add(d); this.engine.scene.add(g);
      this.rafts.push({ g, crew, x: 0, z: 6, yaw: 0, vx: 0, vz: 0, w: 0, y: 0, h: 0, vy: 0, mega: 0 });
    });
    if (this.myRaft >= 0) { this.pilot = new RaftPilot(this.level.river, this.myRaft, crews[this.myRaft], this.n, this.go); this.arrow = this.aimArrow(); this.engine.scene.add(this.arrow); }
  }
  /** Big arrow on the water: where the next toot will take the raft. */
  aimArrow() {
    const shape = (o) => { const s = new THREE.Shape(); [[-0.42 - o, -o], [-0.42 - o, 1.35 - o], [-1.1 - o * 2.2, 1.35 - o], [0, 2.75 + o * 1.5], [1.1 + o * 2.2, 1.35 - o], [0.42 + o, 1.35 - o], [0.42 + o, -o]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return new THREE.ShapeGeometry(s).rotateX(Math.PI / 2); };
    const mat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, side: THREE.DoubleSide, depthWrite: false, depthTest: false, toneMapped: false }), g = new THREE.Group(), a = new THREE.Mesh(shape(0.16), mat('#2a1650')), b = new THREE.Mesh(shape(0), mat('#ffffff'));
    a.renderOrder = 3; b.renderOrder = 4; b.position.y = 0.02; a.position.z = b.position.z = 4.3; g.add(a, b); g.ink = a.material; g.fill = b.material; g.rotation.order = 'YXZ'; return g;
  }
  buildBall() {
    const r = this.level.ball.r, M = this.level.type === 'ball'; const g = new THREE.SphereGeometry(r, 40, 28), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 6, u.getY(i) * 3);
    this.ballMesh = new THREE.Mesh(g, material('dots', M ? '#7c4dff' : '#ff5fa2').mat); this.ballMesh.castShadow = true; this.engine.scene.add(this.ballMesh); this.ball = { x: 0, y: 9, z: 0, vx: 0, vy: 0, vz: 0 };
  }

  // ---- main frame ---------------------------------------------------------------------------
  frame(dt) {
    const E = this.engine, cam = E.camera, time = E.time.value; this.input.pad();
    if (this.mode === 'menu') { this.frameMenu(dt, time); } else if (this.mode === 'podium') this.framePodium(dt, time); else if (this.level) this.frameGame(dt, time);
    this.fx.update(dt, cam); this.shake = Math.max(0, this.shake - dt * 2.6); const f = cam.matrixWorld.elements; sound.ear = { x: cam.position.x, y: cam.position.y, z: cam.position.z, rx: f[0], rz: f[2] };
    const fov = this.fov + (innerWidth < innerHeight ? 14 : 0); if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 7); cam.updateProjectionMatrix(); }
    E.render(dt, Math.max(0, (cam.fov - 66) / 10));
  }

  frameGame(dt, time) {
    const now = this.net.now(), t = now - this.go, L = this.level, E = this.engine, cam = E.camera; if (++this.frames === 3 && this.phase === 'intro') this.tellLoaded();
    for (const [i, at] of this.tiles) if (now >= at) this.world.pieces[L.tiles[i].piece].gone = true;
    if (t - this.simT > (document.hidden ? 2.2 : 0.5) || t < this.simT - 0.5) this.simT = t;
    this.countdown(t); this.interpolate(now, time, dt);

    const active = this.sim && !this.done && !this.ui.blocking(); let alpha = 1;
    if (this.sim) {
      const mv = active ? this.input.move(this.camYaw) : { mx: 0, mz: 0 }; let jumpEdge = active && this.input.take('jump'), dive = active && this.input.take('dive'), blast = active && this.input.take('blast'); if (active && this.input.take('emote')) this.emote(Math.floor(Math.random() * EMOTES.length));
      const others = []; for (const c of this.chars.values()) if (c.b.n !== this.n && c.seen > now - 0.5 && c.b.state !== ST.OUT) others.push(c.b);
      this.sim.frozen = t < 0 || this.phase === 'outro'; this.sim.triggers = t > 0; const bomb = this.bombs.has(this.n); this.sim.speedMul = bomb ? 1.13 : 1; this.sim.regenMul = bomb ? 2.2 : 1;
      while (this.simT + STEP <= t) {
        this.simT += STEP; this.copyPrev(); const inp = { mx: mv.mx, mz: mv.mz, jump: active && !!this.input.down.jump, jumpEdge, turbo: active && !!this.input.down.turbo, dive, blast }; jumpEdge = dive = blast = false;
        this.sim.step(inp, this.simT, others); this.hitBall(); if (this.sim.events.length) this.simEvents();
      }
      alpha = clamp((t - this.simT) / STEP, 0, 1);
      // edges pressed on a frame with no physics step carry over to the next one
      if (active) { if (jumpEdge) this.input.edge.jump = true; if (dive) this.input.edge.dive = true; if (blast) this.input.edge.blast = true; }
      this.pickups(now);
    } else { while (this.simT + STEP <= t) this.simT += STEP; this.world.update(this.simT); alpha = clamp((t - this.simT) / STEP, 0, 1); if (this.pilot) this.raftInput(!this.ui.blocking(), now, dt); else { this.input.take('jump') && this.specNext(1); this.input.take('dive') && this.specNext(1); this.input.take('blast') && this.specNext(-1); } }

    if (this.sim) this.drawSelf(alpha, dt, time);
    this.drawRafts(dt, time);
    for (const [n, c] of this.chars) if (n !== this.n || !this.sim) this.drawOther(n, c, now, dt, time);
    this.drawBall(dt);
    this.view.update(this.simT - STEP + alpha * STEP + (this.pilot ? this.ahead || 0 : 0), now, dt, cam);
    this.camera(dt, now, t, time);

    this.sendT += dt; if (this.sendT > 1 / 30) { this.sendT = Math.min(this.sendT - 1 / 30, 1 / 30); if (this.sim && !this.done) this.net.sendState(this.sim.toWire()); }
    if (L.slimeRise && t > 0 && Math.random() < dt * 14) this.fx.puff(this.camAt.x + R(-14, 14), this.view.liquidY + 0.3, this.camAt.z + R(-14, 14), 0, R(1, 3), 0, '#b8f23a', R(0.4, 1), 1.2, 0.6);
    if (L.geysers) for (const g of L.geysers) { const u = ((t / g.per + g.ph) % 1 + 1) % 1; if (t > 4 && t < g.gone && u > 0.66 && u < 0.97) { if (u < 0.8 ? Math.random() < dt * 22 : Math.random() < dt * 70) this.fx.puff(g.x + R(-0.6, 0.6), 0.2, g.z + R(-0.6, 0.6), R(-1, 1), u < 0.8 ? R(1, 3) : R(9, 17), R(-1, 1), '#d7f2ff', R(0.4, 1), 0.8, 0.75); } }
    if (this.view.river && this.phase !== 'results') this.riverFx(this.simT, dt, time);
    if (L.tileBox || L.walls) this.hints(time);
    this.markers(t); this.hudT -= dt; if (this.hudT <= 0) { this.hudT = 0.1; this.hud(now, t); }
  }
  copyPrev() { const s = this.sim; this.prev.x = s.x; this.prev.y = s.y; this.prev.z = s.z; this.prev.yaw = s.yaw; }

  countdown(t) {
    if (!this.racing || this.phase === 'outro' || this.phase === 'results') return;
    const k = Math.ceil(-t); if (t > -COUNTDOWN && this.intro) { this.intro = false; this.ui.introOff(); this.snapCam = true; this.camPitch = 0.34; }
    if (k !== this.lastCount && k <= 3 && k >= 1) { this.lastCount = k; this.ui.count(k); sound.fx('count'); } else if (k <= 0 && this.lastCount > 0) { this.lastCount = 0; if (t < 1.5) { this.ui.count(line('go'), true); sound.fx('go'); } }
  }

  interpolate(now, time, dt) {
    const S = this.net.sample(now - INTERP_DELAY); if (!S) return; const { a, b, k } = S, W = this.world;
    for (const [n, sb] of b.players) {
      const c = this.char(n); if (!c) continue; const sa = a.players.get(n) || sb; c.seen = now; if (n === this.n && this.sim) continue;
      wireToWorld(W, sa, V2); const ax = V2.x, ay = V2.y, az = V2.z; wireToWorld(W, sb, V2); const B = c.b, q = Math.min(k, 1), x = k > 1 ? (k - 1) * (b.time - a.time) : 0; const jump = Math.hypot(V2.x - ax, V2.z - az) > 6; const kk = jump ? (q > 0.5 ? 1 : 0) : q;
      B.x = ax + (V2.x - ax) * kk + sb.vx * x; B.y = ay + (V2.y - ay) * kk; B.z = az + (V2.z - az) * kk + sb.vz * x; B.yaw = lerpAngle(sa.yaw, sb.yaw, q); B.vx = sb.vx; B.vy = sb.vy; B.vz = sb.vz; B.state = (q > 0.5 ? sb : sa).state; B.flags = sb.flags; B.gas = sb.gas;
      if (c.actN < 0) c.actN = sb.actN; else if (sb.actN !== c.actN) { c.actN = sb.actN; this.act(c, sb.act); }
    }
    if (this.pilot) this.leadRafts(now, dt); else if (b.rafts.length) b.rafts.forEach((rb, i) => { const ra = a.rafts[i] || rb, r = this.rafts[i]; if (!r) return; const q = Math.min(k, 1.5); r.x = ra.x + (rb.x - ra.x) * q; r.z = ra.z + (rb.z - ra.z) * q; r.yaw = ra.yaw + (rb.yaw - ra.yaw) * q; r.h = Math.max(0, ra.h + (rb.h - ra.h) * q); r.vy = rb.vy; r.vx = rb.vx; r.vz = rb.vz; r.w = rb.w; r.mask = rb.mask; });
    if (b.ball && this.ballMesh) { const p = a.ball || b.ball, q = Math.min(k, 1.5), far = Math.hypot(b.ball.x - p.x, b.ball.z - p.z) > 5 ? 1 : q; for (const z of ['x', 'y', 'z']) this.ball[z] = p[z] + (b.ball[z] - p[z]) * far; for (const z of ['vx', 'vy', 'vz']) this.ball[z] = b.ball[z]; }
  }

  // ---- drawing bodies -----------------------------------------------------------------------
  drawSelf(al, dt, time) {
    const s = this.sim, p = this.prev, c = this.char(this.n); if (!c) return; c.seen = this.net.now();
    const x = p.x + (s.x - p.x) * al, y = p.y + (s.y - p.y) * al, z = p.z + (s.z - p.z) * al, yaw = lerpAngle(p.yaw, s.yaw, al), B = c.b; Object.assign(B, { x, y, z, yaw, vx: s.vx, vy: s.vy, vz: s.vz, state: this.done ? ST.RUN : s.state, flags: s.flags(), gas: s.gas });
    c.ch.root.visible = s.state !== ST.OUT; this.render(c, dt, time, { gx: s.gvx, gz: s.gvz, cork: s.cork > 0 });
    if (s.turbo) me.toots += dt * 3;
  }
  drawOther(n, c, now, dt, time) {
    const gone = now - c.seen > 0.35 || c.b.state === ST.OUT; if (gone) { if (c.blob) c.blob.visible = false; if (c.ch.root.visible) { c.ch.root.visible = false; if (c.b.y > -90 && this.finished.has(n)) this.fx.dust(c.b.x, c.b.y + 0.5, c.b.z, 14, '#ffe98a'); } sound.hold(n, false); return; }
    if (!c.ch.root.visible) c.ch.root.visible = true; if (c.b.state === ST.RAFT) this.seat(n, c, dt); this.render(c, dt, time, {});
  }
  seat(n, c, dt) {
    const ri = this.raftCrews.findIndex((q) => q.includes(n)), r = this.rafts[ri]; if (!r) return; const i = r.crew.indexOf(n), [sx, sz] = SEATS[i]; V.set(sx * RAFT.seat, 0.5, sz * RAFT.seat).applyEuler(r.g.rotation).add(r.g.position); c.b.x = V.x; c.b.y = V.y; c.b.z = V.z; c.b.vx = r.vx; c.b.vz = r.vz; c.b.push = 0;
    const m = ri === this.myRaft && this.pilot?.seen ? this.pilot.sim.crew.find((q) => q.n === n) : null; let on = !!(c.b.flags & FLAG.TURBO);
    if (m) { on = m.on; c.b.gas = m.gas; c.b.push = on ? 0 : m.push; c.b.flags = (c.b.flags & ~FLAG.TURBO) | (on ? FLAG.TURBO : 0); c.b.yaw = n === this.n ? this.aim : m.ang; c.cl = on ? c.cl : m.clench; }
    c.face = c.face === undefined ? c.b.yaw : lerpAngle(c.face, c.b.yaw, 1 - Math.exp(-dt * 16)); c.b.yaw = c.face;
    if (on && !c.on && this.net.now() - (c.popT || 0) > 0.12) { c.popT = this.net.now(); this.pop(c, m ? c.cl ?? 1 : 0.7); } c.on = on;
    if (c.b.push > 0.1 && Math.random() < dt * 9) this.fx.bit(V.x + Math.sin(r.yaw) * sx * 0.2 + sx * Math.cos(r.yaw) * 0.9, r.g.position.y + 0.3, V.z + sz * 0.9, R(-1.5, 1.5), R(2, 4), R(-1.5, 1.5), '#ffffff', R(0.07, 0.13), 0.5);
  }
  /** A fresh toot on the raft. k is how rested the cheeks were: 1 = the full thunderclap. */
  pop(c, k) {
    const b = c.b, mine = b.n === this.n; c.ch.toot(0.8 + k); c.ch.butt(V); sound.fart(c.ch.sound, V, { v: 0.3 + 0.5 * k, rate: 1.25 - 0.3 * k });
    this.fx.stream(V, b.yaw, c.ch.fart, b.vx, b.vz, Math.round(3 + 15 * k * (mine ? 1 : 0.6)), 1); if (k > 0.8 && !(this.rafts[this.raftCrews.findIndex((q) => q.includes(b.n))]?.h > 0.5)) this.fx.splash(V.x - Math.sin(b.yaw) * 1.2, V.y - 0.9, V.z - Math.cos(b.yaw) * 1.2, '#ffffff');
    if (mine) { this.kick(0.05 + 0.2 * k); if (k > 0.8) this.fov += 4; }
  }
  /** Other rafts, drawn where they are now instead of a tenth of a second ago, so a near miss is a near miss. */
  leadRafts(now, dt) {
    const S = this.net.snaps, s = S[S.length - 1]; if (!s) return; const lead = clamp(now + (this.ahead || 0) - s.time, 0, 0.4), k = 1 - Math.exp(-dt * 16);
    s.rafts.forEach((q, i) => { const r = this.rafts[i]; if (!r || i === this.myRaft) return; const x = q.x + q.vx * lead, z = q.z + q.vz * lead; if (!r.led || Math.hypot(x - r.x, z - r.z) > 7) { r.x = x; r.z = z; r.yaw = q.yaw; r.led = true; } else { r.x += q.vx * dt; r.z += q.vz * dt; r.x += (x - r.x) * k; r.z += (z - r.z) * k; r.yaw = lerpAngle(r.yaw, q.yaw + q.w * lead, k); } const h = q.h > 0.02 ? Math.max(0, q.h + (q.vy - (this.level.river.y(q.z + 0.5) - this.level.river.y(q.z - 0.5)) * q.vz) * lead - RAFT.grav * 0.5 * lead * lead) : 0; r.h += (h - r.h) * Math.min(1, dt * 22); r.vy = q.vy; r.vx = q.vx; r.vz = q.vz; r.w = q.w; r.mask = q.mask; r.sync = q.sync; r.boost = q.boost; });
  }
  render(c, dt, time, x) {
    const b = c.b, f = b.flags, turbo = !!(f & FLAG.TURBO), cork = x.cork ?? !!(f & FLAG.CORK), mega = !!(f & FLAG.MEGA), bomb = this.bombs.has(b.n); c.ch.setBomb(bomb);
    c.ch.update(dt, time, { ...b, gx: x.gx || (b.state === ST.RAFT ? b.vx : 0), gz: x.gz || (b.state === ST.RAFT ? b.vz : 0), push: b.state === ST.RAFT ? b.push : 0, grounded: !!(f & FLAG.GROUND) || b.state === ST.RAFT, turbo, cork, mega, bomb, fuse: this.fuse - this.net.now() });
    this.shadow(c, f & FLAG.GROUND); c.ch.butt(V); const rate = b.state === ST.RAFT ? 0.8 : 1; sound.hold(b.n, turbo && c.ch.root.visible, c.ch.sound, V, rate * (mega ? 1.25 : 1));
    if (turbo) { c.sT += dt * (mega ? 70 : 44); while (c.sT > 1) { c.sT -= 1; this.fx.stream(V, b.yaw, mega ? 'rainbow' : c.ch.fart, b.vx, b.vz, 1, b.state === ST.RAFT ? 0.4 : 0); } } else if (bomb && Math.random() < dt * 9) this.fx.stink(b.x, b.y + 1.4, b.z, '#8bd31c'); else if (b.gas > 96 && this.racing && Math.random() < dt * 1.1) this.fx.stink(V.x, V.y - 0.6, V.z, c.ch.fart); if (cork && Math.random() < dt * 8) this.fx.puff(b.x, b.y + 1.9, b.z, R(-2, 2), 3, R(-2, 2), '#ffffff', 0.5, 0.5);
    if (c.ch.emoteId === 'cry' && c.ch.emoteT > 0 && Math.random() < dt * 14) this.fx.bit(b.x + R(-0.2, 0.2), b.y + 1.5, b.z + R(-0.2, 0.2), R(-2, 2), 3, R(-2, 2), '#6fd3ff', 0.12, 0.6);
  }
  shadow(c, grounded) {
    const b = c.b, low = !this.engine.Q.shadow, want = b.state !== ST.RAFT && c.ch.root.visible && (low || (b.n === this.n && !grounded)); if (!want) { if (c.blob) c.blob.visible = false; return; }
    if (!c.blob) { c.blob = blob(); c.blob.renderOrder = 1; this.engine.scene.add(c.blob); } const g = this.world.groundBelow(b.x, b.y + 0.6, b.z, 14); c.blob.visible = g > -900; if (!c.blob.visible) return; const k = clamp(1 - (b.y - g) / 14, 0.35, 1); c.blob.position.set(b.x, g + 0.05, b.z); c.blob.scale.setScalar(k);
  }
  drawRafts(dt, time) {
    if (!this.rafts.length) return; const rv = this.level.river; if (this.arrow) this.drawArrow(time, dt);
    for (const r of this.rafts) { const fly = r.h > 0.08, y = rv.y(r.z) + r.h, sl = fly ? clamp(r.vy / Math.max(8, Math.abs(r.vz)), -1.1, 0.8) * 0.75 : clamp((rv.y(r.z + 1.5) - rv.y(r.z - 1.5)) / 3, -0.9, 0.5); r.tilt = (r.tilt || 0) + (sl - (r.tilt || 0)) * Math.min(1, dt * 10); r.g.position.set(r.x, y + 0.12 + (fly ? 0 : Math.sin(time * 2.1 + r.x) * 0.09), r.z); r.g.rotation.set(-Math.atan(r.tilt) * Math.cos(r.yaw) + Math.sin(time * 1.7) * 0.025 - clamp(r.vz * 0.004, -0.08, 0.08), r.yaw, Math.sin(time * 1.9 + 1) * 0.03 + clamp(r.w * 0.04, -0.12, 0.12), 'YXZ'); const sp = Math.hypot(r.vx, r.vz); if (!fly && sp > 4 && Math.random() < dt * sp * 1.5) this.fx.puff(r.x - r.vx / sp * 2 + R(-2, 2), y + 0.2, r.z - r.vz / sp * 2 + R(-1, 1), 0, R(0.5, 2), 0, rv.look === 'volcano' ? '#ffb347' : '#ffffff', R(0.4, 0.9), 0.7, 0.6); }
  }
  /** Everything on the river that bubbles, blows, glows or chases you. Only what is near the camera costs anything. */
  riverFx(t, dt, time) {
    const R0 = this.level.river, F = this.fx, at = this.camAt, near = (z, d) => z > at.z - 25 && z < at.z + d, some = (n) => Math.random() < dt * n, look = R0.look;
    if (R0.gas) for (const [i, g] of R0.gas.entries()) { if (!near(g.z, 75)) continue; const u = this.view.used?.get('gas' + i), spent = u !== undefined && t > u && t < u + RAFT.boomCd - 1; if (!spent && some(15)) { const a = R(0, 6.28), q = Math.sqrt(Math.random()) * g.r * 0.85; F.puff(g.x + Math.cos(a) * q, R0.y(g.z) + R(0.3, 1.6), g.z + Math.sin(a) * q, R(-0.5, 0.5), R(0.2, 0.9), R(-0.5, 0.5), Math.random() < 0.5 ? '#a8f03a' : '#d2ff5e', R(1.3, 2.3), 1.7, 0.55); } }
    if (R0.jets && t > 0) for (const j of R0.jets) { if (!near(j.z, 80)) continue; const k = jetState(j, t), y = R0.y(j.z); if (k === 2) { for (let i = 0; i < 2; i++) if (some(45)) F.puff(j.x + R(-0.9, 0.9), y + 0.4, j.z + R(-0.9, 0.9), R(-1.5, 1.5), R(11, 20), R(-1.5, 1.5), Math.random() < 0.5 ? '#ff6a1f' : '#ffd23f', R(0.8, 1.7), 0.8, 0.95); if (some(30)) F.bit(j.x, y + 1, j.z, R(-5, 5), R(8, 15), R(-5, 5), '#ffb02e', R(0.12, 0.28), 1); if (!j.roar) { j.roar = true; sound.fx('jet', { x: j.x, y, z: j.z }); } } else { j.roar = false; if (k > 0 && some(8 + k * 26)) F.puff(j.x + R(-1.6, 1.6), y + 0.3, j.z + R(-1.6, 1.6), 0, R(1, 3 + k * 3), 0, '#ff9a3d', R(0.3, 0.7), 0.6, 0.9); } }
    if (R0.fans) for (const f of R0.fans) { if (!near(f.z, 70)) continue; const p = fanPower(f, t); if (p > 0.25 && some(44 * p)) F.puff(f.x + f.s * R(1, 5), R0.y(f.z) + R(0.6, 5), f.z + R(-f.len / 2, f.len / 2), f.s * R(26, 44), R(-0.5, 0.5), R(-1, 1), '#ffffff', R(0.35, 0.8), 0.7, 0.5); if (p > 0.6 && !f.roar) { f.roar = true; sound.fx('gust', { x: f.x, y: at.y, z: f.z }); } else if (p < 0.1) f.roar = false; }
    for (const [f] of R0.falls || []) if (near(f, 90)) for (let i = 0; i < 2; i++) if (some(26)) F.puff(R0.center(f) + R(-1, 1) * R0.half(f), R0.y(f + 5) + 0.4, f + 4 + R(-1, 2), R(-1, 1), R(2, 6), R(0, 4), look === 'volcano' ? '#ff9a3d' : '#ffffff', R(1.2, 2.6), 1.2, 0.6);
    if (R0.wave && t > 0) {
      const z = this.view.river.waveZ, w = R0.half(z) + 1, r = this.rafts[Math.max(0, this.myRaft)]; if (z > at.z - 60) for (let i = 0; i < 4; i++) if (some(34)) { const u = R(-1, 1); F.puff(R0.center(z) + u * w, R0.y(z) + R(3.6, 5.6), z + 1.6 + u * u * 4, R(-1, 1), R(0, 3), R(3, 8), '#ffffff', R(0.7, 1.7), 0.8, 0.9); if (Math.random() < 0.5) F.puff(R0.center(z) + u * w, R0.y(z) + 0.3, z + 3 + u * u * 4, R(-1, 1), R(1, 3), R(3, 7), '#e8f8ff', R(0.8, 1.6), 0.7, 0.8); }
      const gap = r.z - z; if (gap < 34 && !this.raftPlace && this.phase === 'play') { this.shake = Math.max(this.shake, me.set.shake ? clamp((30 - gap) / 30, 0, 1) * 0.28 : 0); if (time > (this.roarT || 0)) { this.roarT = time + 1.1; sound.fx('rumble', { x: r.x, y: at.y, z }, clamp(1.3 - gap / 34, 0.2, 1)); } }
    }
    if (R0.surge && t > 0) {
      const w = burpWarn(t), k = burp(t), r = this.rafts[Math.max(0, this.myRaft)], live = this.phase === 'play' && !this.raftPlace; if (w > 0 && !this.rumbled) { this.rumbled = true; sound.fx('rumble', null, 0.9); if (live && !this.burped) this.ui.toast('That rumble means a burp is coming. Hold your gas!'); } if (w > 0 && me.set.shake && live) this.shake = Math.max(this.shake, w * 0.16);
      if (k > 0 && this.rumbled) { this.rumbled = false; this.burped = true; sound.fx('burp', null); if (live) { this.ui.pow(line('burp')); this.kick(0.5); } }
      if (k > 0 && r) for (let i = 0; i < 2; i++) if (some(40 * k)) F.puff(r.x + R(-9, 9), R0.y(r.z) + R(0.5, 5), r.z + R(6, 26), R(-1, 1), R(0, 1.5), R(-26, -14), Math.random() < 0.5 ? '#c6de4a' : '#e8f09a', R(0.9, 2.2), 0.9, 0.55);
    }
    if (R0.bolts) {
      this.flash = Math.max(0, (this.flash || 0) - dt * 3.2);
      for (const b of R0.bolts) { const s = boltState(b, t); if (s.k === 2 && b.hit !== s.n && near(b.z, 120)) { b.hit = s.n; const d = Math.max(0, b.z - at.z), k = clamp(1.1 - d / 130, 0.15, 1); this.flash = Math.max(this.flash, k * 0.55); sound.fx('thunder', null, k * 0.8); if (d < 50) for (let i = 0; i < 10; i++) F.splash(b.x(i % b.rows, i % b.lanes), R0.y(b.z), b.z + (i % b.rows) * b.gap, '#dff2ff'); } }
      this.engine.renderer.toneMappingExposure = 0.92 + this.flash * 0.7;
    }
    for (const h of R0.whirls) if (h.lift && near(h.z, 90) && some(40)) { const x = whirlX(h, t), a = R(0, 6.28); F.puff(x + Math.cos(a) * 3, R0.y(h.z) + 0.3, h.z + Math.sin(a) * 3, -Math.sin(a) * 8, R(2, 7), Math.cos(a) * 8, '#e6f5ff', R(0.6, 1.4), 0.8, 0.7); }
    const air = this.view.river.look.air; if (air === 'rain') { if (some(40)) { const x = at.x + R(-12, 12), z = at.z + R(-4, 30); F.puff(x, R0.y(z) + 0.4, z, 0, R(0.5, 1.5), 0, '#dceefc', R(0.2, 0.4), 0.35, 0.6); } return; } if (air === 'bubble') { if (some(14)) F.bit(at.x + R(-14, 14), at.y - 1, at.z + R(-6, 40), R(-0.5, 0.5), R(1, 3), R(-0.5, 0.5), '#fff3b0', R(0.1, 0.24), 2.4, 0.6, 0.3); return; }
    if (air && some(air === 'snow' ? 60 : air === 'ember' ? 26 : 16)) { const x = at.x + R(-26, 26), y = at.y + R(1, 14), z = at.z + R(-12, 46); if (air === 'snow') F.bit(x, y + 5, z, R(-2, 2), R(-3, -1.5), R(-2, 1), '#ffffff', R(0.08, 0.18), 5, 0, 0.1); else if (air === 'ember') F.bit(x, y - 4, z, R(-1, 1), R(1, 4), R(-1, 1), Math.random() < 0.6 ? '#ff8a1f' : '#ffd23f', R(0.07, 0.17), 3, 0.6, 0.2); else F.bit(x, y - 2, z, R(-0.8, 0.8), R(-0.2, 0.7), R(-0.8, 0.8), '#f4ff7a', R(0.08, 0.15), 3, 0, 0.3); }
  }
  drawBall(dt) { const m = this.ballMesh; if (!m) return; const b = this.ball; m.position.set(b.x, b.y, b.z); const s = Math.hypot(b.vx, b.vz); if (s > 0.1) m.rotateOnWorldAxis(V.set(b.vz / s, 0, -b.vx / s), s * dt / this.level.ball.r); m.visible = this.phase !== 'results'; }
  hitBall() { if (!this.ballMesh) return; const s = this.sim, b = this.ball, r = this.level.ball.r + 0.5, dx = s.x - b.x, dy = s.y + 0.9 - b.y, dz = s.z - b.z, d = Math.hypot(dx, dy, dz); if (d < r && d > 0.01) { const k = (r - d) * 0.5; s.x += dx / d * k; s.z += dz / d * k; if (!this.kickT || this.net.now() - this.kickT > 0.35) { const v = Math.hypot(s.vx, s.vz); if (v > 3) { this.kickT = this.net.now(); sound.fx('kick', b); } } } }

  // ---- local events -------------------------------------------------------------------------
  simEvents() {
    const s = this.sim, c = this.char(this.n), P = { x: s.x, y: s.y, z: s.z }, n = this.n; if (!c) { s.events.length = 0; return; }
    for (const e of s.events) switch (e.type) {
      case 'jump': c.ch.squash(1.6); sound.fx('jump', P); this.fx.dust(s.x, s.y, s.z, 4); break;
      case 'fartjump': case 'dive': case 'stomp': case 'bump': case 'pop': this.act(c, { fartjump: ACT.FARTJUMP, dive: ACT.DIVE, stomp: ACT.STOMP, bump: ACT.BUMP, pop: ACT.POP }[e.type], P); if (e.type === 'bump') { this.kick(0.35); this.view.boing(e.piece, 1); } if (e.type === 'pop') this.kick(0.8); if (e.type === 'fartjump') me.toots++; break;
      case 'bounce': sound.fx('bounce', P); this.view.boing(e.piece, 1); c.ch.squash(-3.5); this.fx.dust(s.x, s.y, s.z, 10, '#ffd1e8'); me.toots++; break;
      case 'land': c.ch.squash(clamp(e.v * 0.16, 1, 4)); if (e.v > 14) { this.kick(0.2); sound.fx('land', P); } this.fx.dust(s.x, s.y, s.z, e.v > 14 ? 11 : 5); break;
      case 'knock': this.act(c, ACT.KNOCK, P); this.kick(0.75); this.ui.pow(line(e.why === 'blast' ? 'blast' : 'knock')); break;
      case 'blast': this.net.send({ t: 'blast', x: s.x, y: s.y + 0.6, z: s.z }); this.boomFx(n, s.x, s.y + 0.6, s.z); me.toots += 5; break;
      case 'splash': { const y = Math.max(this.view.liquidY, this.level.killY - 2); this.fx.splash(e.x, y, e.z, this.engine.theme.liquid.c); sound.fx('splash', { x: e.x, y, z: e.z }); break; }
      case 'respawn': this.fx.dust(s.x, s.y, s.z, 12, '#ffe98a'); this.copyPrev(); this.snapCam = true; this.camYaw = s.yaw; if (s.cp !== this.failCp) { this.failCp = s.cp; this.fails = 0; } if (++this.fails % 4 === 0) { s.eat('burrito'); sound.fx('mega'); this.ui.toast('Pity burrito! Unlimited gas, please just make it.'); } else if (Math.random() < 0.5) this.ui.pow(line('respawn')); break;
      case 'out': this.net.sendState(s.toWire()); break;
      case 'checkpoint': sound.fx('check', P); this.ui.toast('Checkpoint! Progress un-flushed.'); this.fx.confetti(s.x, s.y + 1, s.z, 24, 2); break;
      case 'door': this.hitDoor(e.i, s); break;
      case 'tile': if (this.level.tiles[e.i].real) { if (this.view.light(e.i, this.engine.time.value)) sound.fx('ding', P); } else if (!this.tiles.has(e.i)) { const cheese = this.level.tileBox, at = this.net.now() + (this.level.tileDelay ?? 0.55); if (cheese) this.ui.pow(line('hollow')); this.tiles.set(e.i, at); this.view.crumble(e.i, at); this.net.send({ t: 'tile', i: e.i }); const q = this.level.tiles[e.i]; this.fx.crumbs(q.x, q.y, q.z, '#d98b4a', 5); sound.fx('crumble', P); } break;
      case 'corked': sound.fx('cork', P); sound.fx('inflate', P); break;
    }
    s.events.length = 0;
  }
  hitDoor(i, s) {
    const d = this.level.doors[i]; if (!d || d.open || (this.doorT || 0) > this.net.now()) return; this.net.send({ t: 'door', i });
    if (d.real) this.openDoor(i); else { this.doorT = this.net.now() + 0.5; this.view.rattle(i); sound.fx('locked', d); s.vz = -5; s.vy = 4; s.stagger = 0.35; s.grounded = false; this.kick(0.4); this.ui.pow(line('locked')); this.fx.stars(s.x, s.y + 1.4, s.z + 0.5, 6); }
  }
  openDoor(i) { const d = this.level.doors[i]; if (!d || d.open) return; d.open = true; this.world.pieces[d.piece].gone = true; const p = this.view.breakDoor(i); if (p) { sound.fx('door', { x: d.x, y: 2, z: d.z }); this.fx.crumbs(d.x, 2, d.z, '#ffe2c9', 16); this.fx.dust(d.x, 1, d.z, 8); } }
  pickups(now) {
    const s = this.sim; if (!this.level.pickups.length || s.state === ST.OUT || (this.simT < 0)) return; const i = s.touchPickup((k) => (this.view.pick[k]?.until || 0) > now); if (i >= 0) { this.view.take(i, now + 0.6); this.net.send({ t: 'pick', i }); }
  }

  /** One-shot actions, for me and for everybody else. */
  act(c, a, at) {
    const p = at || c.b, ch = c.ch;
    switch (a) {
      case ACT.JUMP: ch.squash(1.4); sound.fx('jump', p, R(0.9, 1.15)); break;
      case ACT.FARTJUMP: ch.toot(1.3); sound.fart(ch.sound, p); this.fx.jumpToot(p.x, p.y, p.z, ch.fart); break;
      case ACT.DIVE: sound.fx('dive', p); break;
      case ACT.BOUNCE: { sound.fx('bounce', p); ch.squash(-3.5); let best = null, bd = 9; for (const q of this.world.pieces) if (q.bounce) { const d = Math.hypot(q.wp[0] - p.x, q.wp[2] - p.z); if (d < bd) { bd = d; best = q; } } if (best) this.view.boing(best.i, 1); break; }
      case ACT.BUMP: sound.fx('bump', p); this.fx.stars(p.x, p.y + 1, p.z, 8); break;
      case ACT.KNOCK: sound.fx('knock', p); this.fx.stars(p.x, p.y + 1, p.z, 14); ch.toot(0.6); break;
      case ACT.RESPAWN: this.fx.dust(p.x, p.y, p.z, 8, '#ffe98a'); break;
      case ACT.SPLASH: { const y = this.view.liquidY; this.fx.splash(p.x, y, p.z, this.engine.theme.liquid.c); sound.fx('splash', { x: p.x, y, z: p.z }); sound.voice('waah', p, R(0.8, 1.4)); break; }
      case ACT.STOMP: sound.fx('stomp', p); this.fx.stars(p.x, p.y, p.z, 8); break;
      case ACT.POP: sound.fx('pop', p); ch.toot(2); this.fx.blast(p.x, p.y + 0.6, p.z, ch.fart); break;
      case ACT.LAND: ch.squash(2); this.fx.dust(p.x, p.y, p.z, 5); break;
    }
  }
  boomFx(n, x, y, z) { const c = this.char(n); this.fx.blast(x, y, z, c ? c.ch.fart : '#9be04a'); c?.ch.toot(2.2); sound.fx('blast', { x, y, z }); const d = this.dist(x, y, z); if (d < 22) this.kick(0.9 * (1 - d / 22)); }
  dist(x, y, z) { return Math.hypot(x - this.camAt.x, y - this.camAt.y, z - this.camAt.z); }
  kick(v) { if (me.set.shake) this.shake = Math.min(1.2, this.shake + v); if (this.input.device === 'touch') navigator.vibrate?.(Math.round(v * 60)); }
  emote(i) { this.net.send({ t: 'emote', e: i }); }

  // ---- server events ------------------------------------------------------------------------
  onFinish(m) {
    this.finished.add(m.n); const p = this.char(m.n)?.b; if (p) { this.fx.confetti(p.x, p.y + 1, p.z, this.isMe(m.n) ? 90 : 30); this.char(m.n).ch.emote('win', 3); } this.ui.feed(`#${m.place}  ${line('finish', this.name(m.n))}`, this.isMe(m.n));
    if (this.isMe(m.n)) { this.done = true; this.rank = m.place; sound.fx('win'); this.ui.banner(m.place === 1 ? 'FIRST!' : `#${m.place}`, `Finished in ${m.time.toFixed(1)}s`, 2600, 'good'); if (this.sim) { this.sim.turbo = false; } setTimeout(() => { if (this.done && this.level?.type === 'race') { this.sim = null; } }, 2500); } else if (p) sound.fx('check', p);
  }
  onOut(m) {
    this.gone.add(m.n); this.ui.feed(line(m.why, this.name(m.n)), this.isMe(m.n)); const c = this.chars.get(m.n); if (c && !this.isMe(m.n)) sound.voice('waah', c.b, R(0.8, 1.5));
    if (this.isMe(m.n)) { this.sim = null; sound.fx('lose'); this.ui.banner(m.why === 'exploded' ? 'KABOOM' : 'FLUSHED!', m.left > 0 ? `${m.left} still standing. Enjoy the view.` : '', 2600, 'bad'); this.specNext(1); }
    this.alive = m.left;
  }
  onBlast(m) { if (this.isMe(m.n)) return; this.boomFx(m.n, m.x, m.y, m.z); if (this.sim && !this.done && this.simT > 0) this.sim.applyBlast(m.x, m.y, m.z); }
  onTile(m) { if (!this.tiles.has(m.i)) { this.tiles.set(m.i, m.at); this.view.crumble(m.i, m.at); } }
  onDoor(m) { if (m.ok) this.openDoor(m.i); else if (!this.isMe(m.n)) { const d = this.level.doors[m.i]; this.view.rattle(m.i); sound.fx('locked', { x: d.x, y: 1, z: d.z }); } }
  onPick(m) {
    this.view.take(m.i, m.until); const k = this.level.pickups[m.i]; this.fx.stars(k.x, k.y, k.z, 10); const mine = m.raft !== undefined ? m.raft === this.myRaft : this.isMe(m.n); sound.fx('eat', k);
    if (!mine) return; if (m.kind === 'burrito') { sound.fx('mega'); this.ui.toast('BURRITO! Unlimited gas for a few seconds!'); } else if (m.kind === 'beans') this.ui.toast('Beans! +40 gas'); if (this.sim) this.sim.eat(m.kind);
  }
  onCork(m) { this.ui.feed(line('cork', this.name(m.n), this.name(m.by)), this.isMe(m.n) || this.isMe(m.by)); const c = this.chars.get(m.n); if (this.isMe(m.n)) { this.sim?.corkUp(); this.ui.banner('CORKED!', `Courtesy of ${this.name(m.by)}. Brace yourself.`, 2600, 'bad'); } else if (c) { sound.fx('cork', c.b); sound.fx('inflate', c.b); } }
  onBombs(m) {
    const had = this.bombs.has(this.n); this.bombs = new Set(m.list); this.fuse = m.fuse; if (m.from) { this.ui.feed(line('pass', this.name(m.from), this.name(m.to)), this.isMe(m.from) || this.isMe(m.to)); const c = this.chars.get(m.to); sound.fx('pass', c?.b); if (c) this.fx.stars(c.b.x, c.b.y + 1.5, c.b.z, 10); }
    if (!had && this.bombs.has(this.n)) { this.ui.banner('YOU HAVE THE BOMB!', 'Touch somebody. Anybody.', 1900, 'bad'); this.kick(0.5); sound.fx('err'); } else if (had && !this.bombs.has(this.n) && m.from) this.ui.banner('PASSED IT!', 'Now run.', 1200, 'good');
  }
  onBoom(m) { this.fx.blast(m.x, m.y + 1, m.z, '#8bd31c'); this.fx.blast(m.x, m.y + 1.5, m.z, '#ff8a3d'); this.fx.confetti(m.x, m.y + 1, m.z, 30, 1); sound.fx('boom', m); this.kick(1 - Math.min(0.8, this.dist(m.x, m.y, m.z) / 40)); if (!this.isMe(m.n) && this.sim) this.sim.applyBlast(m.x, m.y, m.z, 12, 6); }
  onEmote(m) { const id = EMOTES[m.e]?.id, c = this.chars.get(m.n); if (!c || !id) return; c.ch.emote(id); if (id === 'twerk') { for (let i = 0; i < 4; i++) setTimeout(() => sound.fart(c.ch.sound, c.b, { v: 0.35, rate: 1.2 + i * 0.1 }), i * 380); } else if (id === 'laugh') for (let i = 0; i < 4; i++) setTimeout(() => sound.voice('hup', c.b, 1.1 - i * 0.08), i * 150); else if (id === 'cry') sound.voice('waah', c.b, 1.4); else sound.voice('yay', c.b, R(0.9, 1.3)); }
  onGoal(m) { this.goals = m.goals; this.view.hype(); const b = this.ball; this.fx.confetti(b.x, 3, b.z, 130, 6); sound.fx('goal'); this.kick(0.5); this.ui.banner('GOOOAL!', line(m.own ? 'own' : 'goal', this.name(m.n)), 2200, m.team === this.team ? 'good' : 'bad'); this.ui.score(this.goals, this.team); }
  onRaft(m) {
    const r = this.rafts[m.r]; if (!r) return; const p = { x: r.x, y: r.g.position.y + 1, z: r.z }, mine = m.r === this.myRaft;
    if (m.e === 'sync') { sound.fx('sync', p); this.fx.confetti(p.x, p.y, p.z, 40, 2); if (mine) { this.ui.pow(line('sync')); this.kick(0.4); } } if (m.e === 'boost') { sound.fx('boost', p); if (mine) this.fov = 76; } if (m.e === 'crash') { sound.fx('crash', p); this.fx.splash(p.x, p.y - 1, p.z, '#ffffff'); if (m.kind === 'duck') sound.fart('duck', p); if (m.kind === 'muscle' || m.kind === 'broccoli') sound.fx('squelch', p); if (m.kind === 'steel') sound.fx('goal', p); if (mine) this.kick(clamp(m.v * 0.06, 0.2, 0.9)); for (const n of r.crew) this.chars.get(n)?.ch.squash(2.5); }
    const R0 = this.level.river, wet = { volcano: '#ff8a2a', guts: '#dbe86a', pinball: '#7af0ff' }[R0.look] || '#ffffff', all = (f) => { for (const n of r.crew) { const c = this.chars.get(n); if (c) f(c); } };
    if (m.e === 'launch') { sound.fx('launch', p); all((c) => { c.ch.squash(-3); if (Math.random() < 0.5) sound.voice('yay', c.b, R(0.9, 1.5)); }); this.fx.splash(p.x, p.y - 1, p.z, wet); if (mine) { this.kick(0.3); this.fov += 6; if (m.v > 1) this.ui.pow(line('jet')); } }
    if (m.e === 'land' && m.v > 4) { const k = clamp(m.v / 16, 0.3, 1.2); sound.fx('splash', p); for (let i = 0; i < 1 + k * 2; i++) this.fx.splash(p.x + R(-1.5, 1.5), p.y - 1, p.z + R(-1.5, 1.5), wet); all((c) => c.ch.squash(2 + k * 2.5)); if (mine) { this.kick(k * 0.8); if (m.v > 13) this.ui.pow(line('land')); } }
    if (m.e === 'boom') { const g = R0.gas[m.i]; this.fx.blast(g.x, p.y, g.z, '#a8f03a'); this.fx.blast(p.x, p.y, p.z, '#ffd23f'); sound.fx('boom', p); all((c) => { c.ch.squash(-3.5); c.ch.toot(2); }); if (mine) { this.kick(0.9); this.fov += 9; this.ui.pow(line('boom')); } }
    if (m.e === 'chomp') { sound.fx('chomp', p); this.fx.stars(p.x, p.y, p.z, 12); if (mine) { this.kick(0.6); this.ui.pow(line('chomp')); } }
    if (m.e === 'smash') { const o = R0.obstacles[m.i]; o.gone = Math.min(o.gone ?? 1e9, m.at); o.sure = true; if (mine) { this.kick(0.45); if (Math.random() < 0.4) this.ui.pow(line('smash')); } }
    if (m.e === 'bump') { sound.fx('pinball', p); this.view.river.flash(m.i); this.fx.stars(p.x, p.y, p.z, 9); all((c) => c.ch.squash(-2.2)); if (mine) { this.kick(0.35); if (Math.random() < 0.45) this.ui.pow(line('bump')); } }
    if (m.e === 'zap') { sound.fx('zap', p); for (let i = 0; i < 16; i++) this.fx.bit(p.x + R(-1.5, 1.5), p.y, p.z + R(-1.5, 1.5), R(-9, 9), R(3, 12), R(-9, 9), i % 2 ? '#bfe9ff' : '#fff27a', R(0.1, 0.22), 0.7); all((c) => { c.ch.squash(-3.5); sound.voice('waah', c.b, R(1.1, 1.7)); }); if (mine) { this.kick(0.9); this.ui.pow(line('zap')); } }
    if (m.e === 'spout') { sound.fx('launch', p); sound.fx('gust', p); this.fx.splash(p.x, p.y, p.z, '#cfeaff'); all((c) => { c.ch.squash(-3); sound.voice('yay', c.b, R(0.9, 1.5)); }); if (mine) { this.kick(0.5); this.ui.pow(line('spout')); } }
    if (m.e === 'flush') { sound.fx('flush', p); this.fx.splash(p.x, p.y, p.z, '#ffffff'); this.fx.splash(p.x + 1, p.y, p.z, '#6fd3ff'); all((c) => { sound.voice('waah', c.b, R(0.8, 1.4)); c.ch.squash(-3); }); if (mine) { this.kick(1); this.ui.banner('FLUSHED!', line('flushed'), 1500, 'bad'); } }
  }
  onRaftDone(m) { const r = this.rafts[m.r], mine = m.r === this.myRaft; if (mine && this.pilot) this.pilot.done = true; this.fx.confetti(r.x, r.g.position.y + 2, r.z, 120, 5); for (const n of r.crew) this.chars.get(n)?.ch.emote('win', 4); this.ui.feed(`${TEAMS[m.r].name} finished #${m.place} in ${m.time.toFixed(1)}s`, mine); if (mine) { this.raftPlace = m.place; sound.fx('win'); this.ui.banner(m.place === 1 ? 'FIRST RAFT HOME!' : `RAFT #${m.place}`, `${m.time.toFixed(1)}s of pure flatulence`, 2800, 'good'); } }
  onRoundEnd(m) { this.phase = 'outro'; this.bombs.clear(); sound.stopAll(); const r = m.rows.find((q) => q.n === this.n); const ko = m.mode === 'knockout'; if (r && ko) this.ui.banner(r.out ? 'ELIMINATED' : 'QUALIFIED!', r.out ? 'Better gut next time' : 'Onwards and downwindwards', 2900, r.out ? 'bad' : 'good'); else this.ui.banner('ROUND OVER!', r ? `You placed #${r.place}  (+${r.pts})` : '', 2900, 'good'); sound.fx(r && r.out ? 'lose' : 'win'); for (const q of m.rows.slice(0, 3)) { const c = this.chars.get(q.n); if (c?.ch.root.visible) c.ch.emote('win', 4); } }

  /** Move keys say where the raft should go. On their own they paddle; with Space held, the cheeks do the work. */
  raftInput(active, now, dt) {
    const I = this.input, D = I.down, L = this.level.river, r = this.rafts[this.myRaft], P = this.pilot, live = active && !this.raftPlace && this.phase !== 'outro'; if (active && I.take('emote')) this.emote(Math.floor(Math.random() * EMOTES.length)); I.clearEdges();
    const mv = live ? I.move(this.camYaw) : { l: 0 }, push = mv.l > 0.15 ? Math.round(Math.min(1, mv.l * 1.05) * 20) / 20 : 0, fart = live && this.simT > -0.05 && !!(D.jump || D.turbo || D.dive || D.blast);
    const ang = Math.round((push ? Math.atan2(mv.mx, mv.mz) : Math.atan2(L.center(r.z + 8) - L.center(r.z), 8)) * 50) / 50; // no direction held = straight downstream
    this.raftPush = push; this.raftFart = fart; this.aim = this.aim === undefined ? ang : lerpAngle(this.aim, ang, 1 - Math.exp(-dt * 20));
    const lag = clamp(this.net.rtt / 2 + 1 / 60, 0.01, 0.25); this.ahead = this.ahead === undefined ? lag : this.ahead + (lag - this.ahead) * Math.min(1, dt * 2); P.input(now + this.ahead - STEP, ang, push, fart); // one step early, so it counts in this very frame
    if (fart !== this.lastFart || push !== this.lastPush || now - (this.raftSent || 0) > 0.05) { this.net.sendRaft(ang, push, fart); this.lastPush = push; this.raftSent = now; }
    const T = this.learn, step = this.coachStep(); if (push && this.simT > 0) T.push += dt; if (fart && !this.lastFart) { me.toots++; T.toots++; if (step === 2 && P.me.clench > 0.85) T.pops++; } this.lastFart = fart;
    if (!me.raftOk && T.pops >= 2) { me.raftOk = true; save(); }
    const S = this.net.snaps, v = P.update(S[S.length - 1], this.myRaft, now, this.ahead, this.rafts.filter((_, i) => i !== this.myRaft), dt); this.view.used = P.sim.used; if (v) { r.h = v.h; r.vy = v.vy; r.x = v.x; r.z = v.z; r.yaw = v.yaw; r.vx = v.vx; r.vz = v.vz; r.w = v.w; r.mask = P.sim.mask; r.sync = P.sim.sync; r.boost = P.sim.boost; }
  }
  /** First-time tips: 0 paddle, 1 toot, 2 rest for a pop, 3 graduated. */
  coachStep() { const T = this.learn; return me.raftOk ? 3 : T.push < 1.2 ? 0 : T.toots < 2 ? 1 : T.pops < 2 ? 2 : 3; }
  drawArrow(time, dt) {
    const A = this.arrow, r = this.rafts[this.myRaft], P = this.pilot; A.visible = !!P.seen && !this.intro && !this.raftPlace && this.phase !== 'outro' && this.phase !== 'results' && !this.podiumG; if (!A.visible) return;
    const on = P.me.on, ripe = P.me.clench >= 1 && P.me.gas > RAFT.minGas, to = on ? 1.35 : this.raftPush ? 1 + (ripe ? Math.sin(time * 9) * 0.06 : 0) : 0.72; this.arrowK = (this.arrowK || 0.7) + (to - (this.arrowK || 0.7)) * Math.min(1, dt * 18);
    A.position.set(r.x, this.level.river.y(r.z) + r.h * 0.9 + 0.5, r.z); A.rotation.y = this.aim; const face = 1 - 0.4 * Math.max(0, -Math.cos(this.aim - this.camYaw)); /* pointing at the camera it would fill the screen */ A.children[0].scale.set((0.95 + this.arrowK * 0.3) * face, 1, this.arrowK * 1.15 * face); A.children[1].scale.copy(A.children[0].scale);
    A.fill.color.set(r.sync > 0 ? `hsl(${(time * 400) % 360 | 0}, 100%, 65%)` : on ? '#c8ff3d' : ripe ? '#ffffff' : '#ffd0a8'); A.fill.opacity = on || this.raftPush ? 0.95 : 0.5; A.ink.opacity = A.fill.opacity * 0.75;
  }

  // ---- camera -------------------------------------------------------------------------------
  specList() { const now = this.net.now(); return [...this.chars.values()].filter((c) => c.seen > now - 0.4 && c.b.state !== ST.OUT && !this.finished.has(c.b.n)).map((c) => c.b.n); }
  specNext(d) { const l = this.specList(); if (!l.length) return; const i = l.indexOf(this.spec); this.spec = l[(i + d + l.length) % l.length]; this.ui.spectate(this.name(this.spec)); this.snapCam = false; }
  camera(dt, now, t, time) {
    const I = this.input, cam = this.engine.camera, L = this.level; this.camYaw -= I.lookX; this.camPitch = clamp(this.camPitch + I.lookY, -0.5, 1.35); I.lookX = I.lookY = 0; if (I.zoom) { this.camDist = clamp(this.camDist + I.zoom * 0.9, 4.5, L.type === 'raft' ? 26 : 15); I.zoom = 0; }
    if (this.intro && this.racing) return this.flyover(clamp((now - this.introAt) / (this.introEnd - this.introAt), 0, 1), dt);
    let tgt = null, vx = 0, vz = 0, turbo = false, lift = 1.55;
    if (L.type === 'raft') { const r = this.rafts[this.myRaft >= 0 ? this.myRaft : 0]; if (r) { tgt = { x: r.x, y: L.river.y(r.z) + 0.12 + r.h * 0.6, z: r.z }; vx = r.vx; vz = r.vz; lift = 1.2;
      // sit behind the raft looking down the river; the mouse can peek around but it always springs back, so "forward" never gets lost
      const c = L.river, d = Math.atan2(0.7 * (c.center(r.z + 24) - c.center(r.z + 2)) + 0.3 * (c.center(r.z + 16) - r.x), 20), peek = angDiff(this.rYaw, this.camYaw) * Math.exp(-dt * (performance.now() - I.lastLook > 600 ? 3.2 : 0.5)); if (this.snapCam) this.rYaw = d;
      this.rYaw += angDiff(this.rYaw, d) * Math.min(1, dt * 2); this.camYaw = this.rYaw + (this.snapCam ? 0 : peek); if (performance.now() - I.lastLook > 600) this.camPitch += (0.54 - this.camPitch) * Math.min(1, dt * 2.2); tgt.x += Math.sin(this.camYaw) * 5; tgt.z += Math.cos(this.camYaw) * 5; turbo = r.sync > 0 || r.boost > 0; } } else if (this.sim) { const c = this.char(this.n); tgt = c?.b; vx = this.sim.vx; vz = this.sim.vz; turbo = this.sim.turbo; } else {
      let c = this.chars.get(this.spec); if (!c || c.seen < now - 0.5 || c.b.state === ST.OUT) { const l = this.specList(); this.spec = l[0] || 0; c = this.chars.get(this.spec); if (c) this.ui.spectate(this.name(this.spec)); } tgt = c?.b; if (tgt) { vx = tgt.vx; vz = tgt.vz; }
    }
    if (!tgt) tgt = this.lastTgt || { x: 0, y: 2, z: 0 }; this.lastTgt = { x: tgt.x, y: tgt.y, z: tgt.z };
    // if nobody is steering the camera by hand, drift behind the player
    const sp = Math.hypot(vx, vz), idle = performance.now() - I.lastLook > 1300; if (L.type !== 'raft' && idle && sp > 3 && (I.device === 'touch' || I.device === 'pad' || !document.pointerLockElement)) { const d = angDiff(this.camYaw, Math.atan2(vx, vz)); if (Math.abs(d) < 2.5) this.camYaw += d * Math.min(1, dt * (Math.abs(d) < 1.2 ? 1.5 : 0.8)); }
    V.set(tgt.x, tgt.y + lift, tgt.z); if (this.snapCam) { this.camAt.copy(V); this.snapCam = false; } else { const k = 1 - Math.exp(-dt * 22), ky = 1 - Math.exp(-dt * (Math.abs(V.y - this.camAt.y) > 3 ? 16 : 9)); this.camAt.x += (V.x - this.camAt.x) * k; this.camAt.z += (V.z - this.camAt.z) * k; this.camAt.y += (V.y - this.camAt.y) * ky; }
    const cp = Math.cos(this.camPitch), dx = -Math.sin(this.camYaw) * cp, dy = Math.sin(this.camPitch), dz = -Math.cos(this.camYaw) * cp; let d = this.camDist; if (L.type !== 'raft') d = this.boom(dx, dy, dz, d); else d *= clamp(1.75 - cam.aspect * 0.75, 1, 1.4); /* tall screens stand further back */ this.curDist = this.curDist === undefined || d < this.curDist ? d : this.curDist + (d - this.curDist) * Math.min(1, dt * 5);
    cam.position.set(this.camAt.x + dx * this.curDist, this.camAt.y + dy * this.curDist, this.camAt.z + dz * this.curDist); if (L.river && tgt) { let need = L.river.y(cam.position.z) + 1.2; for (let i = 1; i < 8; i++) { const u = i / 8, gz = tgt.z + (cam.position.z - tgt.z) * u; need = Math.max(need, tgt.y + 0.6 + (L.river.y(gz) + 0.5 - tgt.y - 0.6) / u); } /* look over the lip of a waterfall, not through it */ const up = Math.max(0, need - cam.position.y); this.camUp = (this.camUp || 0) + (up - (this.camUp || 0)) * Math.min(1, dt * (up > (this.camUp || 0) ? 14 : 3)); cam.position.y = Math.max(cam.position.y + this.camUp, L.river.y(cam.position.z) + 1.2); } else cam.position.y = Math.max(cam.position.y, (this.view.liquidY ?? -50) + 0.9);
    const s = this.shake * this.shake * 0.5; cam.position.x += Math.sin(time * 71) * s; cam.position.y += Math.sin(time * 83) * s; cam.lookAt(this.camAt.x, this.camAt.y + 0.25, this.camAt.z); if (s) cam.rotation.z += Math.sin(time * 67) * s * 0.08;
    this.fov += ((turbo ? (L.type === 'raft' ? 71 : 74) : 62) - this.fov) * Math.min(1, dt * 4); this.engine.focus(this.camAt.x, this.camAt.y, this.camAt.z + (L.type === 'raft' ? 8 : 0));
    const me2 = this.chars.get(this.n); if (me2 && this.sim) me2.ch.root.visible = this.curDist > 1.3 && this.sim.state !== ST.OUT;
  }
  boom(dx, dy, dz, max) {
    const W = this.world; for (let d = 1; d <= max; d += 0.45) { const x = this.camAt.x + dx * d, y = this.camAt.y + dy * d, z = this.camAt.z + dz * d; W.nearby(x, y, z, 0.35, this.near); for (const p of this.near) if (!p.look.hide && !p.hit && p.motion < 0 && p.look.m !== 'net' && sphereHit(p, x, y, z, 0.3, nrm) > 0) return Math.max(1, d - 0.5); } return max;
  }
  flyover(k, dt) {
    const L = this.level, P = L.path, cam = this.engine.camera, e = k * k * (3 - 2 * k); let x, y, z, lx, ly, lz;
    if (P.length > 3 && !L.climb) { const at = (u) => { const d = clamp(u, 0, 1) * L.pathLen; let i = 1; while (i < P.length - 1 && P[i].d < d) i++; const a = P[i - 1], b = P[i], q = clamp((d - a.d) / (b.d - a.d || 1), 0, 1); return [a.x + (b.x - a.x) * q, a.y + (b.y - a.y) * q, a.z + (b.z - a.z) * q]; }; const u = 1 - e, far = L.type === 'raft' ? 0.35 : 1, a = at(u * far), b = at(u * far + 0.09); const ry = L.river ? L.river.y(a[2]) : 0; x = a[0] * 0.5 + 13 * Math.cos(e * 4); z = a[2] - 17; y = a[1] + ry + 11 + 4 * Math.sin(e * 3); lx = b[0] * 0.8; ly = a[1] + ry; lz = b[2] + 2; } else { const r = L.climb ? 34 : (L.radius || 18) * 1.75, a = e * 3.6 + 2.2, top = L.climb ? (1 - e) * 34 : 0; x = Math.sin(a) * r; z = Math.cos(a) * r; y = 10 + top + (1 - e) * 7; lx = 0; ly = top * 0.9; lz = 0; }
    V.set(x, y, z); V2.set(lx, ly, lz); if (this.snapCam) { cam.position.copy(V); this.camAt.copy(V2); this.snapCam = false; } else { cam.position.lerp(V, Math.min(1, dt * 5)); this.camAt.lerp(V2, Math.min(1, dt * 5)); } cam.lookAt(this.camAt); this.fov = 62; this.engine.focus(this.camAt.x, this.camAt.y, this.camAt.z);
  }

  // ---- menu & podium scenes -----------------------------------------------------------------
  frameMenu(dt, time) {
    const cam = this.engine.camera, wide = innerWidth > innerHeight * 1.05, lock = this.ui.screen === 'locker'; this.view.update(time, time, dt, cam);
    this.menuT -= dt; const ch = this.menuChar; if (this.menuT < 0) { this.menuT = R(4, 8); const e = ['dance', 'wave', 'twerk', 'flex', 'laugh', null][Math.floor(Math.random() * 6)]; if (e && !lock) ch.emote(e, 2.4); else { ch.toot(1.3); sound.fart(me.cos.sound, null, { v: 0.5 }); ch.butt(V); this.fx.stream(V, ch.root.rotation.y, me.cos.fart, 0, 0, 12); } }
    this.menuYaw += this.input.lookX * 2.2; this.input.lookX = this.input.lookY = 0; const base = wide ? 0.5 : 0;
    ch.update(dt, time, { x: 0, y: 0.06, z: 0, yaw: Math.PI + this.menuYaw - base * 0.3, vx: 0, vy: 0, vz: 0, state: ST.RUN, grounded: true, gas: 55 });
    const a = Math.sin(time * 0.15) * 0.07, d = lock ? 5.2 : wide ? 6.3 : 8.4; V.set(Math.sin(a) * d, lock ? 1.75 : 2.15, -Math.cos(a) * d); const off = wide ? (lock ? 1.5 : 1.75) : 0, look = wide ? 1.15 : lock ? 0.1 : 0.55; V2.set(off * Math.cos(a), look, off * Math.sin(a)); V.x += off * 0.9;
    if (this.snapCam) { cam.position.copy(V); this.camAt.copy(V2); this.snapCam = false; } cam.position.lerp(V, Math.min(1, dt * 4)); this.camAt.lerp(V2, Math.min(1, dt * 4)); cam.lookAt(this.camAt); this.fov = 45; this.engine.focus(0, 0, 0);
  }
  podium(rows) {
    this.mode = 'podium'; sound.stopAll(); sound.music('podium'); this.podiumT = 0; this.sim = null; for (const c of this.chars.values()) { c.ch.root.visible = false; if (c.blob) c.blob.visible = false; }
    const g = this.podiumG = new THREE.Group(), cs = ['#ffc61a', '#dbe4f3', '#e39a5a'], hs = [2.6, 1.7, 1.1], xs = [0, 3, -3]; g.position.set(0, 150, 0); const parts = [[cyl(11, 12, 1, 60), '#ff8fc7', { p: [0, -0.5, 0] }], [cyl(8.5, 8.5, 0.2, 60), '#fff0f7', { p: [0, 0.02, 0] }]]; for (let i = 0; i < 3; i++) parts.push([cyl(1.35, 1.5, hs[i], 40), cs[i], { p: [xs[i], hs[i] / 2, 0] }], [torus(1.36, 0.1, 10, 44), '#ffffff', { p: [xs[i], hs[i], 0], r: [Math.PI / 2, 0, 0] }]);
    const m = new THREE.Mesh(fuse(parts), vertexMat('gloss')); m.castShadow = m.receiveShadow = true; g.add(m); const th = BUILD.throne(); th.position.set(0, 0, 4.5); th.scale.setScalar(2.4); th.rotation.y = Math.PI; g.add(th); this.engine.scene.add(g);
    this.podiumChars = rows.slice(0, 12).map((r, i) => { const p = this.players.get(r.n); if (!p) return null; const c = new Character(i === 0 ? { ...p.cos, hat: 'crown' } : p.cos, i === 0 ? '' : p.name, { tag: i === 0 ? '#ffe14d' : '#ffffff' }); this.engine.scene.add(c.root); c.place = i; c.spot = i < 3 ? { x: xs[i], y: 150 + hs[i], z: 0 } : { x: ((i - 3) % 5 - 2) * 2.2 + (i > 7 ? 1 : 0), y: 150.12, z: -3.2 - Math.floor((i - 3) / 5) * 1.6 }; c.next = i * 0.2; return c; }).filter(Boolean); this.snapCam = true;
  }
  framePodium(dt, time) {
    this.podiumT += dt; const t = this.podiumT, cam = this.engine.camera; this.view?.update(this.net.now() - this.go, this.net.now(), dt, cam);
    for (const c of this.podiumChars) { c.next -= dt; if (c.next < 0) { const e = c.place === 0 ? ['win', 'dance', 'flex', 'twerk'] : c.place < 3 ? ['dance', 'wave', 'laugh'] : ['cry', 'cry', 'wave', 'dance']; c.emote(e[Math.floor(Math.random() * e.length)], 2.6); c.next = 2.6 + Math.random(); if (c.place < 3 && t > 1) { sound.fart(c.sound, null, { v: 0.35 }); c.toot(1); } } c.update(dt, time, { ...c.spot, yaw: Math.PI, vx: 0, vy: 0, vz: 0, state: ST.RUN, grounded: true, gas: 50 }); }
    if (Math.random() < dt * 5) this.fx.confetti(R(-5, 5), 156, R(-2, 2), 14, 2); const a = Math.sin(t * 0.25) * 0.5, d = 11.5 - Math.min(2.5, t * 0.5) + (innerWidth < innerHeight ? 6 : 0); cam.position.set(Math.sin(a) * d, 154.2, -Math.cos(a) * d); this.camAt.set(0, 152.4, 0); cam.lookAt(this.camAt); this.fov = 50; this.engine.focus(0, 151, 0);
  }

  // ---- HUD ----------------------------------------------------------------------------------
  /** On-screen arrows for things worth finding: the ball, the goal to attack, the nearest bomb. */
  /** Everybody can see which slice of cheese is holding somebody up, and hear about walls sneaking up behind. */
  hints(time) {
    const V0 = this.view, L = this.level; if (L.walls) { const w = V0.behind; if (w && w !== this.warned && this.phase === 'play') { this.warned = w; sound.fx('gust', null); if (this.sim && !this.done) this.ui.pow(line('behind')); } return; }
    if (time < (this.litT || 0)) return; this.litT = time + 0.12;
    for (const [n, c] of this.chars) { if (n === this.n || !c.ch.root.visible || c.b.y > 0.4 || c.b.y < -0.4) continue; const i = L.tiles.findIndex((q) => q.real && Math.abs(q.x - c.b.x) < 1.5 && Math.abs(q.z - c.b.z) < 1.5); if (i >= 0) V0.light(i, time); }
  }
  markers(t) {
    const L = this.level, out = []; if (t > -2 && this.phase !== 'results' && this.phase !== 'outro' && !this.intro) {
      if (L.type === 'ball') { out.push(['⚽', this.ball.x, this.ball.y + 2.6, this.ball.z, false]); if (this.team !== undefined) out.push(['🥅', 0, 7.4, (this.team === 0 ? 1 : -1) * L.ball.goalZ, true]); }
      if (L.type === 'tag' && !this.bombs.has(this.n)) for (const n of this.bombs) { const b = this.chars.get(n)?.b; if (b) out.push(['💣', b.x, b.y + 3.1, b.z, false]); }
    }
    const cam = this.engine.camera; this.ui.marks(out.map(([icon, x, y, z, always]) => {
      V.set(x, y, z).applyMatrix4(cam.matrixWorldInverse); const back = V.z > -0.1; V.applyMatrix4(cam.projectionMatrix); let px = back ? -V.x : V.x, py = back ? -1 : V.y; const off = back || Math.abs(px) > 0.9 || Math.abs(py) > 0.84; if (back) px = px >= 0 ? 0.92 : -0.92;
      return off || always ? [icon, (clamp(px, -0.92, 0.92) + 1) * 50, (1 - clamp(py, -0.6, 0.84)) * 50, off] : null;
    }));
  }
  hud(now, t) {
    const L = this.level, s = this.sim, mine = this.chars.get(this.n), raft = L.type === 'raft' && this.myRaft >= 0; const prog = [];
    if (L.type === 'race') { for (const [n, c] of this.chars) if (c.seen > now - 0.5 || this.finished.has(n)) prog.push([n, this.finished.has(n) ? 2 - [...this.finished].indexOf(n) * 0.01 : progressOf(L, c.b.x, c.b.y, c.b.z)]); } else if (L.type === 'raft') this.rafts.forEach((r, i) => prog.push([i, clamp(r.z / L.river.finish, 0, 1)]));
    prog.sort((a, b) => b[1] - a[1]); const key = L.type === 'raft' ? this.myRaft : this.n, i = prog.findIndex((p) => p[0] === key); if (i >= 0 && !this.done) this.rank = i + 1;
    this.ui.hud({ t, left: this.end ? Math.max(0, this.end - now) : 0, gas: s ? s.gas : raft ? this.pilot?.me.gas ?? 0 : null, coach: this.pilot && !this.intro && !this.raftPlace && this.phase !== 'outro' && this.phase !== 'results' ? this.coachStep() : 3, mega: s ? s.mega > 0 : !!((mine?.b.flags || 0) & FLAG.MEGA), cork: s ? s.cork > 0 : false, cd: s ? s.blastCd / MOVE.blastCd : this.pilot ? 1 - this.pilot.me.clench : raft ? null : 0, rank: this.rank, total: prog.length, prog, type: L.type, stink: s?.stink || 0, fuse: this.bombs.size ? this.fuse - now : 0, bomb: this.bombs.has(this.n), spec: !s && !raft && this.racing && !this.intro ? this.name(this.spec) : null, fps: this.engine.fps, rtt: this.net.rtt, chase: raft && L.river.wave && t > 1 && !this.raftPlace && this.phase === 'play' ? this.rafts[this.myRaft].z - L.river.wave(this.simT) : null, lobby: L.type === 'lobby', alive: this.msg && L.type !== 'race' ? [...this.chars.values()].filter((c) => c.seen > now - 0.5).length : 0 });
    if (this.bombs.size && this.fuse - now < 5 && this.fuse > now) { const k = Math.ceil((this.fuse - now) * 2); if (k !== this.tickK) { this.tickK = k; sound.fx('tick'); } }
  }
}
