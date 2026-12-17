// Shared-raft physics: a 2D rigid body on a flowing river, pushed around by its crew's backsides.
import { clamp, angDiff } from './math.js';

// How it handles, in one place. Directions are always "where the raft goes"; the gas leaves the other way.
export const RAFT = {
  half: 2.1, cornerR: 0.85, seat: 1.35,
  paddle: 6.5,                    // m/s2 from hands alone: weak, free, never runs out
  thrust: 16,                     // m/s2 from a full crew's sustained toot
  pop: 4.8, rest: 0.8, popCost: 5, // instant shove of a fresh toot, and how long cheeks must rest for a full one
  dragFwd: 0.8, dragSide: 1.9,    // a hull slides forwards easily and sideways grudgingly: that is what makes it steerable
  drain: 20, regen: 17, minGas: 8,
  syncWindow: 0.4, syncTime: 1.2, syncGain: 1.5, syncCd: 5,
  turn: 15, turnDrag: 7.5,        // nose swings towards the direction of travel
  grav: 20, glide: 0.6,           // falling, and how much of it is left while tooting in mid-air
  ramp: 10, rampLen: 5, rampTop: 1.5, jet: 12,
  boom: 7, boomUp: 9.5, boomCd: 6, // lighting a swamp gas cloud: shove, lift, and how long the cloud needs to refill
  smash: 9, smashToot: 4.5,       // how fast to hit an ice block to go through it, drifting and tooting
  zap: 30, zapUp: 6,              // struck by lightning: gas lost, and how high it makes you jump
};
const fract = (v) => v - Math.floor(v);
/** Is this lava jet erupting? 0 = quiet, 0..1 = bubbling up (the warning), 2 = erupting. */
export function jetState(j, t) { const u = fract(t / j.per + j.ph); return u > 0.62 ? 2 : u > 0.32 ? (u - 0.32) / 0.3 : 0; }
/** How hard a fan blows right now, 0..1. */
export function fanPower(f, t) { const s = Math.sin((t / f.per + f.ph) * Math.PI * 2) * 2.2 + 0.7; return clamp(s, 0, 1); }
export function windAt(R, t, z) { let w = 0; for (const f of R.fans || []) { const d = Math.abs(z - f.z) / (f.len / 2); if (d < 1) w += f.s * f.pow * fanPower(f, t) * Math.min(1, (1 - d) * 3); } return w; }
/** Lightning field: rows of lanes that all strike together, except for one safe lane per row that moves every time. k: 0 quiet, 0..1 warning, 2 striking. */
export function boltState(b, t) { const v = t / b.per + b.ph, n = Math.floor(v), u = v - n; return { n, k: t < 0.5 || u < 0.34 || u > 0.79 ? 0 : u < 0.7 ? (u - 0.34) / 0.36 : 2 }; }
/** Which lane of row r is dry on strike n. Neighbouring rows are never more than one lane apart, so there is always a way through. */
export function boltSafe(b, n, r) { let l = Math.floor(Math.abs(Math.sin(n * 91.7 + b.seed) * 4375.5) % b.lanes); for (let i = 1; i <= r; i++) l = Math.min(b.lanes - 1, Math.max(0, l + Math.floor(Math.abs(Math.sin(n * 17.3 + i * 57.1 + b.seed) * 9137.7) % 3) - 1)); return l; }
/** Whirlpools can wander (waterspouts do). */
export function whirlX(h, t) { return h.amp ? h.x + Math.sin((t / h.per + h.ph) * Math.PI * 2) * h.amp : h.x; }
export const SEATS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [a * (RAFT.half - RAFT.cornerR), b * (RAFT.half - RAFT.cornerR)]);

export class RaftSim {
  constructor(river, idx, count) {
    this.river = river; this.idx = idx;
    const gap = Math.min(7, (river.half(6) * 2 - 6) / Math.max(1, count));
    this.x = river.center(6) + (idx - (count - 1) / 2) * gap; this.z = 6; this.yaw = 0;
    this.vx = 0; this.vz = 0; this.w = 0;
    this.crew = []; this.events = []; this.sync = 0; this.boost = 0; this.mega = 0; this.mask = 0; this.done = false; this.frozen = true; this.best = 0;
    this.syncCd = 0; this.hitCd = 0; this.whirling = 0; this.dizzy = 0; this.stall = 0; this.mark = 0;
    this.h = 0; this.vy = 0; this.airT = 0; // height above the water, and vertical speed
    this.used = new Map();                  // one-shot things and when they last went off, by round time, so a replay can set them off again
  }
  addCrew(n) { if (this.crew.length < 4) this.crew.push({ n, ang: 0, push: 0, fart: false, gas: 100, clench: 1, since: 99, idle: 0, seat: this.crew.length, on: false }); }

  seatWorld(i, out = {}) {
    const s = SEATS[i], c = Math.cos(this.yaw), n = Math.sin(this.yaw), lx = s[0] * RAFT.seat, lz = s[1] * RAFT.seat;
    out.x = this.x + lx * c + lz * n; out.z = this.z - lx * n + lz * c; return out;
  }

  /** True once per `cd` seconds. A clock that runs backwards (prediction replay) re-arms it. */
  once(key, t, cd) { const u = this.used.get(key); if (u !== undefined && t > u + 1e-6 && t < u + cd) return false; this.used.set(key, t); return true; }

  step(dt, t, others) {
    const R = this.river, z0 = this.z, air = this.h > 0.05;
    for (const k of ['sync', 'boost', 'mega', 'syncCd', 'hitCd', 'dizzy']) if (this[k] > 0) this[k] = Math.max(0, this[k] - dt);
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), count = this.crew.length || 1, live = !this.frozen && !this.done;
    let fx = 0, fz = 0, nf = 0, px = 0, pz = 0, np = 0, tq = 0; this.mask = 0;
    for (const m of this.crew) {
      const want = m.fart && live && (this.mega > 0 || m.gas > (m.on ? 0.5 : RAFT.minGas)), sx = Math.sin(m.ang), sz = Math.cos(m.ang);
      m.idle = m.fart || m.push > 0 ? 0 : m.idle + dt;
      if (want && !m.on) { // a fresh toot pops: the better rested the cheeks, the bigger the shove
        const p = RAFT.pop * m.clench * (this.mega > 0 ? 1.25 : 1) / count ** 0.75; this.vx += sx * p; this.vz += sz * p;
        m.ripe = m.clench > 0.85; m.since = 0; m.clench = 0; if (this.mega <= 0) m.gas = Math.max(1, m.gas - RAFT.popCost);
      }
      m.on = want; m.since += dt;
      if (want) {
        fx += sx; fz += sz; nf++; this.mask |= 1 << m.seat; if (this.mega <= 0) m.gas = Math.max(0, m.gas - RAFT.drain * dt);
        const [ax, az] = SEATS[m.seat], rx = ax * c + az * s, rz = -ax * s + az * c; tq += rz * sx - rx * sz;
      } else {
        m.gas = Math.min(100, m.gas + RAFT.regen * (R.regen || 1) * dt); m.clench = Math.min(1, m.clench + dt / RAFT.rest);
        if (live && m.push > 0) { px += sx * m.push; pz += sz * m.push; np += m.push; }
      }
    }
    if (nf === this.crew.length && count >= 2 && this.syncCd <= 0 && this.crew.every((m) => m.since < RAFT.syncWindow && m.ripe)) {
      this.sync = RAFT.syncTime; this.syncCd = RAFT.syncCd; this.events.push({ type: 'sync' });
    }
    // Everyone pulling together gives full power. One person alone still gets a good share, so nobody is ever just cargo.
    const kf = nf ? RAFT.thrust * Math.sqrt(nf / count) / nf * (this.sync > 0 ? RAFT.syncGain : 1) * (this.mega > 0 ? 1.25 : 1) : 0, kp = np && !air ? RAFT.paddle * Math.sqrt(np / count) / np : 0;
    this.vx += (fx * kf + px * kp) * dt; this.vz += (fz * kf + pz * kp) * dt;
    // current, with separate drag along and across the stream
    const flow = this.frozen ? 0 : R.flow(this.z) + (R.surge ? R.surge(t) : 0), dc = R.center(this.z + 0.5) - R.center(this.z - 0.5), dl = Math.hypot(dc, 1), tx = dc / dl, tz = 1 / dl;
    const ux = this.vx - tx * flow, uz = this.vz - tz * flow, wet = air ? 0.12 : 1, along = (ux * tx + uz * tz) * (this.frozen ? 4 : RAFT.dragFwd * (R.slip ? R.slip[0] : 1)) * wet * dt, side = (ux * tz - uz * tx) * (this.frozen ? 4 : RAFT.dragSide * (R.slip ? R.slip[1] : 1)) * wet * dt;
    this.vx -= tx * along + tz * side; this.vz -= tz * along - tx * side;
    // the nose follows the direction of travel, unless something has just sent it spinning
    const grip = 1 - Math.min(1, this.dizzy / 0.5), nose = Math.atan2(this.vx, Math.max(7, this.vz));
    this.w += (angDiff(this.yaw, nose) * RAFT.turn * grip + tq * 1.1) * dt; this.w *= Math.exp(-(1.2 + (RAFT.turnDrag - 1.2) * grip) * dt); this.w = clamp(this.w, -6, 6);
    if (this.boost > 0) { this.vx += (dc / dl) * 22 * dt; this.vz += (22 / dl) * dt; }

    if (live) this.hazards(dt, t, nf, fx, fz);
    this.whirling = 0;
    if (!air) for (const h of R.whirls) {
      const dx = whirlX(h, t) - this.x, dz = h.z - this.z, d = Math.hypot(dx, dz);
      if (d < h.r && d > 0.1) {
        const k = 1 - d / h.r; this.whirling = k;
        this.vx += (dx / d * 9 + dz / d * 13) * k * dt; this.vz += (dz / d * 5 - dx / d * 13) * k * dt; this.w += 11 * k * dt; this.dizzy = Math.max(this.dizzy, 0.5);
        if (h.lift && live && k > 0.35 && this.once('spout' + h.z, t, 2.5)) { this.vy = Math.max(this.vy, h.lift); this.vz += 4; this.events.push({ type: 'spout' }); } // straight up, and out the far side
      }
    }
    if (!air) for (const b of R.boosts) if (this.boost <= 0.2 && Math.abs(this.x - b.x) < 2.6 && Math.abs(this.z - b.z) < 2.2) { this.boost = 1.1; this.events.push({ type: 'boost' }); }

    this.x += this.vx * dt; this.z += this.vz * dt; this.yaw += this.w * dt;

    // banks + obstacles, tested at the four corner floats
    for (let i = 0; i < 4; i++) {
      const co = Math.cos(this.yaw), si = Math.sin(this.yaw), [lx, lz] = CORNERS[i];
      const rx = lx * co + lz * si, rz = -lx * si + lz * co, px = this.x + rx, pz = this.z + rz;
      const mid = R.center(pz), half = R.half(pz) - RAFT.cornerR, off = px - mid;
      if (Math.abs(off) > half) {
        const sl = R.center(pz + 0.5) - R.center(pz - 0.5) + Math.sign(off) * (R.half(pz + 0.5) - R.half(pz - 0.5));
        const L = Math.hypot(1, sl), sg = -Math.sign(off);
        this.contact(rx, rz, sg / L, (-sg * sl) / L, (Math.abs(off) - half) / L, 0.35, 0, 0);
      }
      if (pz < -3) this.contact(rx, rz, 0, 1, -3 - pz, 0.2, 0, 0);
      for (const o of R.obstacles) {
        if (Math.abs(o.z - pz) > (o.reach ?? o.r ?? 0) + 12 || this.h > (o.top ?? 1.8) || (o.gone !== undefined && t >= o.gone)) continue;
        o.at(t, o.pose); if (o.pose.off) continue; o.at(t - dt, o.prev); if (o.prev.off) Object.assign(o.prev, o.pose);
        const dx = px - o.pose.x, dz = pz - o.pose.z; let nx, nz, dep;
        if (o.shape === 'circle') {
          const d = Math.hypot(dx, dz); dep = o.r + RAFT.cornerR - d; if (dep <= 0) continue;
          nx = dx / (d || 1); nz = dz / (d || 1);
        } else {
          const a = o.pose.rot, ca = Math.cos(a), sa = Math.sin(a), qx = dx * ca - dz * sa, qz = dx * sa + dz * ca;
          const kx = clamp(qx, -o.hx, o.hx), kz = clamp(qz, -o.hz, o.hz); let ex = qx - kx, ez = qz - kz, d = Math.hypot(ex, ez);
          if (d > RAFT.cornerR) continue;
          if (d < 1e-4) { if (o.hx - Math.abs(qx) < o.hz - Math.abs(qz)) { ex = Math.sign(qx) || 1; ez = 0; dep = o.hx - Math.abs(qx) + RAFT.cornerR; } else { ex = 0; ez = Math.sign(qz) || 1; dep = o.hz - Math.abs(qz) + RAFT.cornerR; } } else { ex /= d; ez /= d; dep = RAFT.cornerR - d; }
          nx = ex * ca + ez * sa; nz = -ex * sa + ez * ca;
        }
        const om = angDiff(o.prev.rot || 0, o.pose.rot || 0) / dt, ox = px - o.pose.x, oz = pz - o.pose.z;
        const ovx = (o.pose.x - o.prev.x) / dt + om * oz, ovz = (o.pose.z - o.prev.z) / dt - om * ox;
        if (o.smash && -(this.vx * nx + this.vz * nz) > (nf ? RAFT.smashToot : RAFT.smash)) { o.gone = t; this.vx *= 0.8; this.vz *= 0.8; this.events.push({ type: 'smash', i: o.i, v: 8 }); continue; }
        if (o.kind === 'croc' && live && this.once('croc' + o.i, t, 1.5)) { for (const m of this.crew) m.gas = Math.max(0, m.gas - 30); this.events.push({ type: 'chomp', i: o.i }); }
        this.contact(rx, rz, nx, nz, dep, o.bounce ?? 0.4, ovx, ovz, o.kind);
        if (o.kick && live) { // pinball: it always throws you off, however gently you touched it
          const v = this.vx * nx + this.vz * nz; if (v < o.kick) { this.vx += nx * (o.kick - v); this.vz += nz * (o.kick - v); } if (this.once('bump' + o.i, t, 0.3)) this.events.push({ type: 'bump', i: o.i });
        }
      }
      if (others) for (const r of others) {
        if (r === this || Math.hypot(r.x - px, r.z - pz) > 5 || Math.abs((r.h || 0) - this.h) > 1.3) continue;
        const cr = Math.cos(r.yaw), sr = Math.sin(r.yaw);
        for (const [ax, az] of CORNERS) {
          const qx = r.x + ax * cr + az * sr, qz = r.z - ax * sr + az * cr, dx = px - qx, dz = pz - qz, d = Math.hypot(dx, dz), dep = RAFT.cornerR * 2 - d;
          if (dep > 0) this.contact(rx, rz, dx / (d || 1), dz / (d || 1), dep * 0.5, 0.6, r.vx, r.vz, 'raft');
        }
      }
    }
    // up and down: the raft sits on the water until the water drops away faster than it can fall, or something throws it
    if (this.z < z0 && this.h < 1 && R.y(this.z) - R.y(z0) > (z0 - this.z) * 0.5) { this.z = z0; this.vz = Math.max(this.vz, 1.5); } // a waterfall is a wall from below
    const s0 = R.y(z0), s1 = R.y(this.z), rise = (s1 - s0) / dt;
    this.vy -= RAFT.grav * (nf && air ? RAFT.glide : 1) * dt; const a = s0 + this.h + this.vy * dt;
    if (a <= s1 + 1e-4) {
      if (this.airT > 0.3) { this.events.push({ type: 'land', v: rise - this.vy }); } this.h = 0; this.vy = clamp(rise, -30, 4); this.airT = 0;
    } else { this.h = a - s1; this.airT += dt; }
    this.best = Math.max(this.best, this.z); if (!live || this.z > this.mark + 1.5 || this.stall > 4.2) { this.mark = this.z; this.stall = 0; } else this.stall += dt;
  }

  /** Everything on the newer courses that throws a raft about: wind, ramps, lava jets, swamp gas and the Flush. */
  hazards(dt, t, nf, fx, fz) {
    const R = this.river; if (R.fans) this.vx += windAt(R, t, this.z) * (this.h > 0.05 ? 1.3 : 1) * dt;
    if (R.ramps) for (const r of R.ramps) {
      const k = (this.z - r.z) / RAFT.rampLen + 0.5; if (k < 0 || k > 1 || Math.abs(this.x - r.x) > r.hw || this.vz < 2 || this.h > RAFT.rampTop + 0.4) continue;
      this.h = Math.max(this.h, k * RAFT.rampTop); this.vy = Math.max(this.vy, R.y(this.z + 0.5) - R.y(this.z - 0.5)); if (k > 0.8) { this.vy = Math.max(this.vy, RAFT.ramp); if (this.once('ramp' + r.z, t, 1)) this.events.push({ type: 'launch', v: 1 }); }
    }
    if (R.jets) for (const [i, j] of R.jets.entries()) {
      const dx = this.x - j.x, dz = this.z - j.z, d = Math.hypot(dx, dz); if (d > j.r || this.h > 1 || jetState(j, t) < 2) continue;
      this.vy = Math.max(this.vy, RAFT.jet); if (this.once('jet' + i, t, 1)) { this.vx += dx / (d || 1) * 2; this.vz += 3; this.dizzy = Math.max(this.dizzy, 0.35); this.events.push({ type: 'launch', v: 2, i }); }
    }
    if (nf && R.gas) for (const [i, g] of R.gas.entries()) {
      if (Math.hypot(this.x - g.x, this.z - g.z) > g.r || this.h > 3 || !this.once('gas' + i, t, RAFT.boomCd)) continue;
      const l = Math.hypot(fx, fz) || 1; this.vx += fx / l * RAFT.boom; this.vz += fz / l * RAFT.boom; this.vy = Math.max(this.vy, RAFT.boomUp); this.boost = Math.max(this.boost, 0.7); this.dizzy = Math.max(this.dizzy, 0.25); this.events.push({ type: 'boom', i });
    }
    if (R.bolts) for (const [i, b] of R.bolts.entries()) {
      if (this.h > 4 || this.z < b.z - b.r || this.z > b.z + (b.rows - 1) * b.gap + b.r) continue; const s = boltState(b, t); if (s.k < 2) continue;
      for (let r = 0; r < b.rows; r++) { const z = b.z + r * b.gap; if (Math.abs(this.z - z) > b.r) continue; const safe = boltSafe(b, s.n, r); for (let l = 0; l < b.lanes; l++) if (l !== safe && Math.hypot(this.x - b.x(r, l), this.z - z) < b.r && this.once('bolt' + i, t, 1)) { this.vx *= 0.55; this.vz *= 0.55; this.vy = Math.max(this.vy, RAFT.zapUp); this.w += l % 2 ? 6 : -6; this.dizzy = 1; for (const m of this.crew) m.gas = Math.max(0, m.gas - RAFT.zap); this.events.push({ type: 'zap', i }); } }
    }
    if (R.wave && this.z < R.wave(t)) { // the Flush: it tosses you forward, spins you round and takes your gas
      const v = (R.wave(t + 0.1) - R.wave(t)) / 0.1; this.vz += Math.max(0, v + 3 - this.vz) * 6 * dt;
      if (this.once('wave', t, 1.6)) { this.vy = Math.max(this.vy, 12); this.vz = Math.max(this.vz, v + 5); /* high enough to clear anything it could be pinned against */ this.vx += (R.center(this.z + 8) - this.x) * 0.5; this.w += this.x > R.center(this.z) ? -5 : 5; this.dizzy = 1.1; for (const m of this.crew) m.gas = Math.max(0, m.gas - 25); this.events.push({ type: 'flush' }); }
    }
  }

  contact(rx, rz, nx, nz, dep, e, ovx, ovz, kind) {
    this.x += nx * dep; this.z += nz * dep;
    const vx = this.vx + this.w * rz - ovx, vz = this.vz - this.w * rx - ovz, vn = vx * nx + vz * nz;
    if (vn >= 0) return;
    const rn = rz * nx - rx * nz, j = (-(1 + e) * vn) / (1 + rn * rn * 0.35);
    this.vx += nx * j; this.vz += nz * j; this.w += rn * j * 0.35;
    if (-vn > 3) this.dizzy = Math.max(this.dizzy, Math.min(1.1, -vn * 0.1));
    if (-vn > 3 && this.hitCd <= 0 && kind !== 'bumper') { this.hitCd = 0.3; this.events.push({ type: 'crash', v: -vn, kind }); }
  }
}

/** Steering brain: picks the clearest lane ahead, then decides between paddling and tooting. */
export function raftBrain(raft, m, t, skill, rand) {
  const R = raft.river, v = Math.max(5, raft.vz), look = 16 + v * 1.2, near = [];
  for (const o of R.obstacles) if (o.z > raft.z - 3 - (o.roam || 0) && o.z < raft.z + look + 6 + (o.roam || 0) && o.gone === undefined && !(raft.h > 1 && o.z - raft.z < 7)) near.push(o);
  const storm = skill > 0 && R.bolts?.filter((b) => b.z < raft.z + look && b.z + b.rows * b.gap > raft.z);
  const lane = (i, z) => R.center(z) + (i / 5) * (R.half(z) - 3.2);
  let best = 1e9, tx = raft.x;
  for (let i = -5; i <= 5; i++) {
    const at = (z) => lane(i, z), goal = at(raft.z + look * 0.6);
    let cost = Math.abs(goal - raft.x) * 0.22 + Math.abs(i) * 0.12 + (m.lane === i ? -0.8 : 0);
    for (const o of near) {
      let dz = o.z - raft.z, eta = Math.max(0, dz) / v; if (o.roam) { o.at(t + 0.4, o.pose); if (o.pose.off) continue; const close = v + o.speed; dz = o.pose.z - raft.z; if (dz < -3) continue; eta = dz / close; } if (o.ramp && raft.z < o.ramp.z + 2 && Math.abs(at(o.ramp.z) - o.ramp.x) < o.ramp.hw - 0.7) continue; // this lane flies over it
      o.at(t + eta, o.pose); if (o.pose.off) continue;
      const turn = Math.min(1, Math.max(0, dz) / (v * 1.1)), x = raft.x + (at(raft.z + dz) - raft.x) * turn;
      const wide = o.shape === 'circle' ? o.r : Math.abs(Math.cos(o.pose.rot)) * o.hx + Math.abs(Math.sin(o.pose.rot)) * o.hz, gap = Math.abs(x - o.pose.x) - wide - 2.5;
      if (gap < 0.8) cost += (0.8 - gap) * (o.smash && v > 7 ? 1 : 3) / (0.5 + eta);
    }
    for (const w of R.whirls) { const dz = w.z - raft.z; if (dz > -4 && dz < look) cost += Math.max(0, w.r - Math.abs(at(w.z) - whirlX(w, t + Math.max(0, dz) / v))) * 0.5; }
    if (storm) for (const b of storm) for (let r = 0; r < b.rows; r++) { const z = b.z + r * b.gap, eta = (z - raft.z) / v; if (eta < -0.2) continue; const s = boltState(b, t + Math.max(0.05, eta)), s2 = boltState(b, t + Math.max(0.05, eta) + 0.22); if (s.k < 2 && s2.k < 2) continue; const q = s.k === 2 ? s : s2, safe = boltSafe(b, q.n, r); for (let l = 0; l < b.lanes; l++) if (l !== safe) cost += Math.max(0, b.r + 0.6 - Math.abs(at(z) - b.x(r, l))) * 1.4; }
    if (cost < best) { best = cost; tx = goal; m.lane = i; }
  }
  // nose against a rock or gate: slide round it towards the chosen lane instead of pushing harder
  const wall = raft.vz < 2 && near.find((o) => (o.still || o.kind === 'rock' || o.kind === 'gate') && o.z > raft.z && o.z - raft.z < (o.r || o.hz) + 3.4 && Math.abs(o.x - raft.x) < (o.r || o.hx) + 2.4);
  const speed = 9 + skill * 2, ahead = look * 0.6, dx = (wall ? lane(m.lane, wall.z) : tx) - raft.x, pinned = wall && Math.abs(dx) > 1;
  const ax = clamp(dx * 1.5, -9, 9) - raft.vx * 0.6, az = pinned ? -1 : Math.min(speed, speed * ahead / (Math.abs(dx) + ahead * 0.8)) - raft.vz;
  m.ang = Math.atan2(ax, az) + (rand() - 0.5) * 0.2; m.push = 1;
  if (raft.stall > 3) { m.ang = Math.atan2((R.center(raft.z) - raft.x) || 1, -6); m.fart = m.gas > 4; return; } // wedged: back out and try another lane
  const need = Math.hypot(ax, az);
  const chased = R.wave && raft.z - R.wave(t) < 14, cloud = skill > 0 && R.gas?.some((g) => Math.hypot(raft.x - g.x, raft.z - g.z) < g.r * 0.7);
  m.fart = need > (m.fart ? 2 : chased ? 1 : 4.5) && m.gas > (m.fart ? 4 : chased ? 15 : 35) || !!cloud && m.gas > 10 && az > 0;
}

/**
 * A bot sharing a raft with people is crew, not captain: it copies whoever is steering, half a beat late.
 * If the people go quiet it first keeps the raft off the rocks by paddling, then takes over.
 */
export function raftMate(raft, m, leads, t, skill, rand) {
  const idle = Math.min(...leads.map((l) => l.idle));
  if (idle > 2.5) { raftBrain(raft, m, t, skill, rand); if (idle < 7) m.fart = false; return; }
  let x = 0, z = 0, push = 0, fart = false;
  for (const l of leads) if (l.fart || l.push > 0) { const w = l.fart ? 1 : l.push * 0.5; x += Math.sin(l.ang) * w; z += Math.cos(l.ang) * w; push = Math.max(push, l.push); fart ||= l.fart; }
  if (x || z) m.ang = Math.atan2(x, z);
  m.push = push;
  if (fart !== !!m.cue) { m.cue = fart; m.lag = t + 0.05 + m.seat * 0.04 + rand() * 0.1; }
  if (t >= (m.lag || 0)) m.fart = !!m.cue;
}
