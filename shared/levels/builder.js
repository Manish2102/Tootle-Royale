import { quatEuler, quatMul, quatAxis, rotate, rng, TAU, clamp, smooth } from '../math.js';
import { extents } from '../physics.js';

const fract = (v) => v - Math.floor(v);

/** Tiny level-authoring DSL. Coordinates are metres, +Z is "towards the finish". */
export class LevelBuilder {
  constructor(meta, seed) {
    this.R = rng(seed * 7919 + 13);
    this.frame = { x: 0, y: 0, z: 0, yaw: 0 };
    this.L = {
      ...meta, seed, pieces: [], motions: [], checkpoints: [], pickups: [], path: [], deco: [], fans: [], doors: [], spawns: [], timed: [], killY: meta.killY ?? -12,
    };
  }
  at(x, y, z, yaw, fn) { const old = this.frame; this.frame = { x, y, z, yaw }; fn(this); this.frame = old; return this; }
  w(x, y, z) { const f = this.frame, c = Math.cos(f.yaw), s = Math.sin(f.yaw); return [f.x + x * c + z * s, f.y + y, f.z - x * s + z * c]; }
  dir(x, y, z) { const c = Math.cos(this.frame.yaw), s = Math.sin(this.frame.yaw); return [x * c + z * s, y, -x * s + z * c]; }

  piece(p, o = {}) {
    const i = this.L.pieces.length, moving = o.motion !== undefined;
    const lq = quatEuler(o.rx || 0, o.ry || 0, o.rz || 0);
    const pc = {
      i, ...p, motion: moving ? o.motion : -1,
      lp: moving ? [p.x, p.y, p.z] : this.w(p.x, p.y, p.z),
      lq: moving ? lq : quatMul(quatAxis(0, 1, 0, this.frame.yaw), lq),
      look: { c: o.c ?? 'a', m: o.m || 'foam', c2: o.c2, b: o.b, hide: o.hide, s: o.s },
    };
    for (const k of ['bounce', 'bump', 'hit', 'ice', 'conv', 'noCol', 'door', 'tile', 'vanishAt', 'why', 'push', 'kind']) if (o[k] !== undefined) pc[k] = o[k];
    if (pc.conv) { const d = this.dir(pc.conv[0], 0, pc.conv[1]); pc.conv = [d[0], d[2]]; }
    pc.rad = pc.shape === 'sphere' ? pc.r : pc.shape === 'box' ? Math.hypot(pc.hx, pc.hy, pc.hz) : Math.hypot(pc.r, pc.hy);
    delete pc.x; delete pc.y; delete pc.z;
    this.L.pieces.push(pc);
    if (pc.vanishAt !== undefined) this.L.timed.push(pc);
    return pc;
  }
  /** Box by centre. */
  box(x, y, z, w, h, d, o) { return this.piece({ shape: 'box', x, y, z, hx: w / 2, hy: h / 2, hz: d / 2 }, o); }
  /** Box by top surface, the way you actually think about platforms. */
  slab(x, top, z, w, d, o = {}) { const h = o.h ?? 1.6; return this.box(x, top - h / 2, z, w, h, d, o); }
  cyl(x, y, z, r, h, o) { return this.piece({ shape: 'cyl', x, y, z, r, hy: h / 2 }, o); }
  disc(x, top, z, r, o = {}) { const h = o.h ?? 1.6; return this.cyl(x, top - h / 2, z, r, h, o); }
  ball(x, y, z, r, o) { return this.piece({ shape: 'sphere', x, y, z, r, hy: r }, o); }
  /** Sloped slab whose top edge runs from (y0,z0) to (y1,z1). */
  ramp(x, y0, z0, y1, z1, w, o = {}) {
    const h = o.h ?? 1.2, dy = y1 - y0, dz = z1 - z0, len = Math.hypot(dy, dz), a = Math.atan2(dy, dz);
    const cy = (y0 + y1) / 2 - Math.cos(a) * h / 2, cz = (z0 + z1) / 2 + Math.sin(a) * h / 2;
    return this.box(x, cy, cz, w, h, len + 0.05, { ...o, rx: -a });
  }

  motion(fn) {
    this.L.motions.push({ fn, p: [0, 0, 0], q: [0, 0, 0, 1], p0: [0, 0, 0], q0: [0, 0, 0, 1] });
    return this.L.motions.length - 1;
  }
  /** Constant (or accelerating) rotation about an axis through a point. */
  spin(x, y, z, w, { axis = 'y', ph = 0, acc = 0, drop = 0 } = {}) {
    const c = this.w(x, y, z), ax = this.dir(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0), yq = quatAxis(0, 1, 0, this.frame.yaw), tmp = [0, 0, 0, 1];
    return this.motion((t, p, q) => {
      p[0] = c[0]; p[1] = c[1] + (drop ? drop * (1 - smooth(Math.min(1, Math.max(0, (t - 0.4) / 2.4)))) : 0); p[2] = c[2]; const tt = Math.max(0, t);
      quatMul(quatAxis(ax[0], ax[1], ax[2], (ph + w * t + 0.5 * acc * tt * tt) % TAU, tmp), yq, q);
    });
  }
  /** Sine back-and-forth. */
  slide(x, y, z, dx, dy, dz, period, ph = 0) {
    const c = this.w(x, y, z), d = this.dir(dx, dy, dz), yq = quatAxis(0, 1, 0, this.frame.yaw);
    return this.motion((t, p, q) => {
      const s = Math.sin((t / period + ph) * TAU);
      p[0] = c[0] + d[0] * s; p[1] = c[1] + d[1] * s; p[2] = c[2] + d[2] * s; q[0] = yq[0]; q[1] = yq[1]; q[2] = yq[2]; q[3] = yq[3];
    });
  }
  /** Punch out fast, wait, crawl back. */
  piston(x, y, z, dx, dy, dz, period, ph = 0, out = 0.1) {
    const c = this.w(x, y, z), d = this.dir(dx, dy, dz), yq = quatAxis(0, 1, 0, this.frame.yaw);
    return this.motion((t, p, q) => {
      const u = fract(t / period + ph); let s;
      if (u < 0.12) s = -0.08 * Math.sin((u / 0.12) * Math.PI); // wind-up tell
      else if (u < 0.12 + out) s = (u - 0.12) / out; else if (u < 0.35 + out) s = 1; else if (u < 0.75) s = 1 - (u - 0.35 - out) / (0.4 - out); else s = 0;
      p[0] = c[0] + d[0] * s; p[1] = c[1] + d[1] * s; p[2] = c[2] + d[2] * s; q[0] = yq[0]; q[1] = yq[1]; q[2] = yq[2]; q[3] = yq[3];
    });
  }
  swing(x, y, z, amp, period, { axis = 'z', ph = 0 } = {}) {
    const c = this.w(x, y, z), ax = this.dir(axis === 'x' ? 1 : 0, 0, axis === 'z' ? 1 : 0), yq = quatAxis(0, 1, 0, this.frame.yaw), tmp = [0, 0, 0, 1];
    return this.motion((t, p, q) => {
      p[0] = c[0]; p[1] = c[1]; p[2] = c[2];
      quatMul(quatAxis(ax[0], ax[1], ax[2], amp * Math.sin((t / period + ph) * TAU), tmp), yq, q);
    });
  }

  // ---- reusable contraptions -------------------------------------------------------------
  sweeper(x, top, z, len, w, { ph = 0, arms = 2, hit = 9.5, y = 0.62, c = 'c', acc = 0, th = 0.36, hub = true } = {}) {
    const m = this.spin(x, top, z, w, { ph, acc });
    if (hub) this.cyl(0, 0.7, 0, 0.75, 1.4, { motion: m, c: 'd', m: 'stripe' });
    for (let i = 0; i < arms; i++) {
      const a = (i / arms) * TAU;
      this.box(Math.sin(a) * len / 2, y, Math.cos(a) * len / 2, th * 2, th * 2, len, { motion: m, ry: a, c, m: 'stripe', hit, why: 'sweeper', b: th });
    }
    return m;
  }
  plungerPendulum(x, top, z, { L = 9.4, r = 1.45, amp = 1.0, period = 3, ph = 0, hit = 12 } = {}) {
    const y = top + L + r + 0.15, m = this.swing(x, y, z, amp, period, { ph });
    this.cyl(0, -L / 2, 0, 0.16, L, { motion: m, c: '#b98b5e', m: 'wood', noCol: true });
    this.ball(0, -L, 0, r, { motion: m, c: 'c', m: 'dots', hit, why: 'wrecking ball' });
    for (const s of [-1, 1]) this.cyl(x + s * 8.6, top + (y - top) / 2 - 1, z, 0.3, y - top + 2, { c: 'd', m: 'stripe', noCol: true });
    this.box(x, y + 0.2, z, 18, 0.6, 0.6, { c: 'd', m: 'stripe', noCol: true });
  }
  glove(x, y, z, side, reach, period, ph, hit = 13) {
    const m = this.piston(x, y, z, side * reach, 0, 0, period, ph, 0.07);
    this.ball(0, 0, 0, 1.15, { motion: m, c: '#ff3b4e', m: 'glove', hit, why: 'boxing glove', s: side });
    this.cyl(-side * 3.4, 0, 0, 0.28, 5.2, { motion: m, rz: Math.PI / 2, c: '#cfd6e6', m: 'spring', noCol: true });
    this.box(x - side * 1.2, y, z, 1.6, 2.6, 2.6, { c: 'd', m: 'metal' });
  }
  whoopee(x, top, z, r, power, o = {}) {
    return this.disc(x, top, z, r, { h: 0.9, c: o.c || '#ff5fa2', m: 'whoopee', bounce: power, ...o });
  }
  bumper(x, top, z, r = 0.9, o = {}) { return this.cyl(x, top + 0.9, z, r, 1.8, { c: 'c', m: 'bumper', bump: 11, ...o }); }

  checkpoint(x, y, z, w, d, spread = 3) {
    const c = this.w(x, y, z), side = Math.abs(Math.sin(this.frame.yaw)) > 0.7;
    this.L.checkpoints.push({ x: c[0], y: c[1], z: c[2], hw: (side ? d : w) / 2, hd: (side ? w : d) / 2, sx: c[0], sy: c[1], sz: c[2], yaw: this.frame.yaw, spread });
    if (this.L.checkpoints.length > 1) this.deco('checkpoint', x, y, z, { w, yaw: this.frame.yaw });
  }
  finish(x, y, z, w, d, h = 6) {
    const c = this.w(x, y, z), side = Math.abs(Math.sin(this.frame.yaw)) > 0.7;
    this.L.finish = { x: c[0], y: c[1], z: c[2], hw: (side ? d : w) / 2, hd: (side ? w : d) / 2, h };
  }
  way(x, y, z, tol = 2) { const c = this.w(x, y, z); this.L.path.push({ x: c[0], y: c[1], z: c[2], tol }); return this; }
  beans(x, top, z) { const c = this.w(x, top + 1, z); this.L.pickups.push({ kind: 'beans', x: c[0], y: c[1], z: c[2] }); }
  burrito(x, top, z) { const c = this.w(x, top + 1.1, z); this.L.pickups.push({ kind: 'burrito', x: c[0], y: c[1], z: c[2] }); }
  cork(x, top, z) { const c = this.w(x, top + 1.1, z); this.L.pickups.push({ kind: 'cork', x: c[0], y: c[1], z: c[2] }); }
  deco(type, x, y, z, o = {}) { const c = this.w(x, y, z); this.L.deco.push({ type, x: c[0], y: c[1], z: c[2], ...o }); }
  fan(x, y, z, r, y1, up = 10) {
    const c = this.w(x, y, z); this.L.fans.push({ x: c[0], z: c[2], hw: r, hd: r, y0: c[1], y1: this.frame.y + y1, up, y: c[1], r });
  }
  spawnGrid(x, y, z, cols, dx, dz, yaw = 0) {
    for (let i = 0; i < 16; i++) { const c = i % cols, r = Math.floor(i / cols); this.L.spawns.push({ x: x + (c - (cols - 1) / 2) * dx, y, z: z - r * dz, yaw }); }
  }
  spawnRing(r, y) { for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; this.L.spawns.push({ x: Math.sin(a) * r, y, z: Math.cos(a) * r, yaw: a + Math.PI }); } }

  done() {
    const L = this.L;
    for (const p of L.pieces) if (p.motion < 0) p.ext = extents(p);
    if (!L.checkpoints.length) L.checkpoints.push({ x: 0, y: 0, z: 0, hw: 0, hd: 0, sx: 0, sy: 2, sz: 0, spread: 3 });
    // cumulative path length → progress metric for placements and the HUD race bar
    let acc = 0;
    L.path.forEach((p, i) => { if (i) { const a = L.path[i - 1]; acc += Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z); } p.d = acc; });
    L.pathLen = acc || 1;
    return L;
  }
}

/** 0..1 along the level's path. `hint` (last segment) keeps spiral levels from snapping between floors. */
export function progressOf(L, x, y, z) {
  const P = L.path; if (P.length < 2) return 0;
  let best = 1e9, d = 0;
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i], ex = b.x - a.x, ey = b.y - a.y, ez = b.z - a.z, l2 = ex * ex + ey * ey + ez * ez || 1;
    const k = clamp(((x - a.x) * ex + (y - a.y) * ey + (z - a.z) * ez) / l2, 0, 1);
    const dx = a.x + ex * k - x, dy = (a.y + ey * k - y) * 1.8, dz = a.z + ez * k - z, q = dx * dx + dy * dy + dz * dz;
    if (q < best) { best = q; d = a.d + (b.d - a.d) * k; }
  }
  return clamp(d / L.pathLen, 0, 1);
}
export function inFinish(L, x, y, z) {
  const f = L.finish; return !!f && Math.abs(x - f.x) < f.hw && Math.abs(z - f.z) < f.hd && y > f.y - 1 && y < f.y + f.h;
}
