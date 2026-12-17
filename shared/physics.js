// Custom deterministic-ish physics: a capsule body vs. boxes / cylinders / spheres that may be
// static or driven by a pure function of time. Because obstacles are functions of the synced
// round clock, every client and the server see the same hazards without any network traffic.
import { STEP, BODY, MOVE, ST, ACT, FLAG } from './constants.js';
import { clamp, quatMul, rotate, unrotate, angDiff } from './math.js';

const NONE = 65535;
const tmpA = [0, 0, 0], tmpB = [0, 0, 0], tmpC = [0, 0, 0];

export class World {
  constructor(level) {
    this.level = level;
    this.pieces = level.pieces;
    this.motions = level.motions;
    this.time = NaN;
    this.solid = []; this.dynamic = [];
    for (const p of this.pieces) {
      p.gone = false;
      if (p.motion >= 0) { if (!p.noCol) this.dynamic.push(p); p.wp = [0, 0, 0]; p.wq = [0, 0, 0, 1]; continue; }
      p.wp = p.lp.slice(); p.wq = p.lq.slice();
      const e = extents(p);
      p.aabb = [p.wp[0] - e[0], p.wp[1] - e[1], p.wp[2] - e[2], p.wp[0] + e[0], p.wp[1] + e[1], p.wp[2] + e[2]];
      if (!p.noCol) this.solid.push(p);
    }
    this.movers = this.pieces.filter((p) => p.motion >= 0);
    this.update(0);
  }

  update(t) {
    if (t === this.time) return;
    this.time = t;
    for (const m of this.motions) { m.fn(t - STEP, m.p0, m.q0); m.fn(t, m.p, m.q); }
    for (const p of this.movers) {
      const m = this.motions[p.motion];
      rotate(m.q, p.lp[0], p.lp[1], p.lp[2], p.wp);
      p.wp[0] += m.p[0]; p.wp[1] += m.p[1]; p.wp[2] += m.p[2];
      quatMul(m.q, p.lq, p.wq);
    }
    if (this.level.timed) for (const p of this.level.timed) p.gone = t >= p.vanishAt;
  }

  /** Velocity of the surface of piece p at a world point. */
  pointVel(p, x, y, z, out) {
    if (p.motion < 0) { out[0] = out[1] = out[2] = 0; } else {
      const m = this.motions[p.motion];
      const l = unrotate(m.q, x - m.p[0], y - m.p[1], z - m.p[2], tmpC);
      const b = rotate(m.q0, l[0], l[1], l[2], tmpC);
      out[0] = (x - (b[0] + m.p0[0])) / STEP; out[1] = (y - (b[1] + m.p0[1])) / STEP; out[2] = (z - (b[2] + m.p0[2])) / STEP;
      // A teleporting hazard (looping boulders) must not launch anybody into orbit.
      const s = Math.hypot(out[0], out[1], out[2]);
      if (s > 60) out[0] = out[1] = out[2] = 0;
    }
    if (p.conv) { out[0] += p.conv[0]; out[2] += p.conv[1]; }
    return out;
  }

  nearby(x, y, z, r, list) {
    list.length = 0;
    for (const p of this.solid) {
      if (p.gone) continue;
      const b = p.aabb;
      if (x + r > b[0] && x - r < b[3] && y + r > b[1] && y - r < b[4] && z + r > b[2] && z - r < b[5]) list.push(p);
    }
    for (const p of this.dynamic) {
      if (p.gone) continue;
      const R = p.rad + r, dx = p.wp[0] - x, dy = p.wp[1] - y, dz = p.wp[2] - z;
      if (dx * dx + dy * dy + dz * dz < R * R) list.push(p);
    }
    return list;
  }

  /** Height of walkable ground below a point, or -Infinity. Cheap: samples box/cylinder tops only. */
  groundBelow(x, y, z, maxDrop = 4) {
    let best = -Infinity;
    const test = (p) => {
      if (p.gone || p.hit || p.bump) return;
      const l = unrotate(p.wq, x - p.wp[0], 0, z - p.wp[2], tmpA);
      const up = rotate(p.wq, 0, 1, 0, tmpB);
      let top;
      if (p.shape === 'cyl' && Math.abs(up[1]) < 0.2) { // a log on its side
        const dx = x - p.wp[0], dz = z - p.wp[2], off = Math.abs(dx * up[2] - dz * up[0]);
        if (Math.abs(dx * up[0] + dz * up[2]) > p.hy || off > p.r * 0.85) return;
        top = p.wp[1] + Math.sqrt(p.r * p.r - off * off); if (top <= y + 0.6 && top > best && top > y - maxDrop) best = top; return;
      }
      if (up[1] < 0.6) return;
      if (p.shape === 'box') {
        if (Math.abs(l[0]) > p.hx || Math.abs(l[2]) > p.hz + 0.01) return;
        top = p.wp[1] + p.hy / up[1] - ((x - p.wp[0]) * up[0] + (z - p.wp[2]) * up[2]) / up[1];
      } else if (p.shape === 'cyl') {
        if (Math.hypot(x - p.wp[0], z - p.wp[2]) > p.r) return;
        top = p.wp[1] + p.hy;
      } else return;
      if (top <= y + 0.6 && top > best && top > y - maxDrop) best = top;
    };
    for (const p of this.solid) { const b = p.aabb; if (x >= b[0] && x <= b[3] && z >= b[2] && z <= b[5]) test(p); }
    for (const p of this.dynamic) if (Math.hypot(p.wp[0] - x, p.wp[2] - z) < p.rad) test(p);
    return best;
  }
}

export function extents(p) {
  if (p.shape === 'sphere') return [p.r, p.r, p.r];
  const hx = p.shape === 'box' ? p.hx : p.r, hz = p.shape === 'box' ? p.hz : p.r, hy = p.hy;
  const a = rotate(p.lq, hx, 0, 0), b = rotate(p.lq, 0, hy, 0), c = rotate(p.lq, 0, 0, hz);
  return [0, 1, 2].map((i) => Math.abs(a[i]) + Math.abs(b[i]) + Math.abs(c[i]));
}

/** Sphere vs piece. Returns penetration depth (>0 when touching) and writes the normal to n. */
export function sphereHit(p, x, y, z, r, n) {
  const dx = x - p.wp[0], dy = y - p.wp[1], dz = z - p.wp[2];
  if (p.shape === 'sphere') {
    const d = Math.hypot(dx, dy, dz), depth = p.r + r - d;
    if (depth <= 0) return 0;
    if (d < 1e-5) { n[0] = 0; n[1] = 1; n[2] = 0; } else { n[0] = dx / d; n[1] = dy / d; n[2] = dz / d; }
    return depth;
  }
  const l = unrotate(p.wq, dx, dy, dz, tmpA);
  let nx = 0, ny = 0, nz = 0, depth;
  if (p.shape === 'box') {
    const cx = clamp(l[0], -p.hx, p.hx), cy = clamp(l[1], -p.hy, p.hy), cz = clamp(l[2], -p.hz, p.hz);
    const ex = l[0] - cx, ey = l[1] - cy, ez = l[2] - cz, d2 = ex * ex + ey * ey + ez * ez;
    if (d2 > r * r) return 0;
    if (d2 > 1e-9) { const d = Math.sqrt(d2); nx = ex / d; ny = ey / d; nz = ez / d; depth = r - d; } else {
      const px = p.hx - Math.abs(l[0]), py = p.hy - Math.abs(l[1]), pz = p.hz - Math.abs(l[2]);
      if (py <= px && py <= pz) { ny = l[1] < 0 ? -1 : 1; depth = py + r; } else if (px <= pz) { nx = l[0] < 0 ? -1 : 1; depth = px + r; } else { nz = l[2] < 0 ? -1 : 1; depth = pz + r; }
    }
  } else { // cylinder, axis = local Y
    const rad = Math.hypot(l[0], l[2]), cy = clamp(l[1], -p.hy, p.hy);
    const k = rad > p.r ? p.r / rad : 1, cx = l[0] * k, cz = l[2] * k;
    const ex = l[0] - cx, ey = l[1] - cy, ez = l[2] - cz, d2 = ex * ex + ey * ey + ez * ez;
    if (d2 > r * r) return 0;
    if (d2 > 1e-9) { const d = Math.sqrt(d2); nx = ex / d; ny = ey / d; nz = ez / d; depth = r - d; } else {
      const py = p.hy - Math.abs(l[1]), pr = p.r - rad;
      if (py <= pr || rad < 1e-5) { ny = l[1] < 0 ? -1 : 1; depth = py + r; } else { nx = l[0] / rad; nz = l[2] / rad; depth = pr + r; }
    }
  }
  rotate(p.wq, nx, ny, nz, n);
  return depth;
}

export const IDLE = { mx: 0, mz: 0, jump: false, jumpEdge: false, turbo: false, dive: false, blast: false };

export class PlayerSim {
  constructor(world, n = 0) {
    this.world = world; this.level = world.level; this.n = n;
    this.x = this.y = this.z = 0; this.vx = this.vy = this.vz = 0; this.yaw = 0;
    this.state = ST.RUN; this.gas = 60; this.grounded = false; this.gp = null;
    this.gvx = this.gvy = this.gvz = 0;
    this.coyote = 0; this.buffer = 0; this.stateT = 0; this.invul = 0; this.blastCd = 0; this.stagger = 0;
    this.mega = 0; this.cork = 0; this.stink = 0; this.turbo = false; this.cp = 0; this.jumped = false;
    this.act = 0; this.actN = 0; this.moving = false; this.fartJumps = 0; this.headCd = 0;
    this.events = []; this._near = []; this._nrm = [0, 0, 0]; this._vs = [0, 0, 0]; this._best = [0, 0, 0];
    this.frozen = false; this.triggers = true; this.speedMul = 1; this.regenMul = 1; this.justRespawned = false;
  }

  emit(type, data) { this.events.push({ type, ...data }); }
  action(a) { this.act = a; this.actN = (this.actN + 1) & 255; }

  spawn(x, y, z, yaw = 0) {
    this.x = x; this.y = y; this.z = z; this.yaw = yaw;
    this.vx = this.vy = this.vz = 0; this.gvx = this.gvy = this.gvz = 0;
    this.gp = null; this.grounded = false; this.state = ST.AIR; this.stateT = 0; this.turbo = false;
  }

  respawn() {
    const c = this.level.checkpoints[this.cp] || this.level.checkpoints[0];
    const a = (this.n * 2.399) % 6.283, r = Math.min(c.spread ?? 3, 1 + (this.n % 5) * 0.8);
    this.spawn(c.sx + Math.cos(a) * r, c.sy + 3.5, c.sz + Math.sin(a) * r * 0.6, c.yaw || 0);
    this.invul = 1.5; this.gas = Math.max(this.gas, 60); this.cork = 0;
    this.justRespawned = true; this.action(ACT.RESPAWN); this.emit('respawn');
  }

  knock(nx, ny, nz, power, why = 'knock') {
    if (this.invul > 0) { this.vx += nx * power * 0.3; this.vz += nz * power * 0.3; return; }
    const h = Math.hypot(nx, nz) || 1;
    this.vx = (nx / h) * power; this.vz = (nz / h) * power; this.vy = Math.max(this.vy, power * 0.55);
    this.state = ST.TUMBLE; this.stateT = 1.0; this.grounded = false; this.gp = null; this.turbo = false;
    this.gvx = this.gvy = this.gvz = 0;
    this.action(ACT.KNOCK); this.emit('knock', { power, why });
  }

  /** Somebody else let one rip next to us. */
  applyBlast(bx, by, bz, power = MOVE.blastPower, radius = MOVE.blastR) {
    const dx = this.x - bx, dy = this.y - by, dz = this.z - bz, d = Math.hypot(dx, dy, dz);
    if (d > radius) return false;
    const k = 1 - 0.55 * (d / radius), h = Math.hypot(dx, dz) || 1;
    this.knock(d < 0.1 ? Math.sin(this.n) : dx / h, 0.5, d < 0.1 ? Math.cos(this.n) : dz / h, power * k * (this.level.blastMul ?? 1), 'blast');
    this.stink = Math.min(1, this.stink + 0.8);
    return true;
  }

  corkUp(sec = 3.2) { this.cork = sec; this.turbo = false; this.mega = 0; this.emit('corked'); }
  eat(kind) {
    if (kind === 'burrito') { this.gas = 100; this.mega = 5; } else this.gas = Math.min(100, this.gas + 40);
  }

  step(input, t, others) {
    const dt = STEP, w = this.world;
    w.update(t);
    if (this.state === ST.OUT || this.state === ST.RAFT) return;
    if (this.frozen) input = IDLE;

    for (const k of ['invul', 'blastCd', 'stagger', 'buffer', 'coyote', 'headCd', 'mega']) if (this[k] > 0) this[k] = Math.max(0, this[k] - dt);
    this.stink = Math.max(0, this.stink - dt * 0.35);
    if (this.cork > 0) {
      this.cork -= dt;
      if (this.cork <= 0) { // pressure must go somewhere
        this.cork = 0; this.gas = 100;
        this.knock(Math.sin(this.yaw), 0, Math.cos(this.yaw), 9, 'pop'); this.vy = 17;
        this.action(ACT.POP); this.emit('pop');
      }
    }

    // --- 1. ride whatever we are standing on
    const gp = this.gp;
    if (gp && this.grounded && !gp.gone) {
      if (gp.motion >= 0) {
        const m = w.motions[gp.motion];
        const l = unrotate(m.q0, this.x - m.p0[0], this.y - m.p0[1], this.z - m.p0[2], tmpA);
        const b = rotate(m.q, l[0], l[1], l[2], tmpB);
        this.x = b[0] + m.p[0]; this.y = b[1] + m.p[1]; this.z = b[2] + m.p[2];
        const f0 = rotate(m.q0, 0, 0, 1, tmpA), y0 = Math.atan2(f0[0], f0[2]);
        const f1 = rotate(m.q, 0, 0, 1, tmpA), y1 = Math.atan2(f1[0], f1[2]);
        this.yaw += angDiff(y0, y1);
      }
      const v = w.pointVel(gp, this.x, this.y, this.z, this._vs);
      this.vx += v[0] - this.gvx; this.vy += v[1] - this.gvy; this.vz += v[2] - this.gvz;
      this.gvx = v[0]; this.gvy = v[1]; this.gvz = v[2];
    } else { this.gvx = this.gvy = this.gvz = 0; this.gp = null; }
    const wasGrounded = this.grounded, carry = wasGrounded && gp && gp.motion >= 0;

    // --- 2. control
    let mx = input.mx, mz = input.mz;
    const ml = Math.hypot(mx, mz);
    if (ml > 1) { mx /= ml; mz /= ml; }
    this.moving = ml > 0.15;
    if (input.jumpEdge) this.buffer = MOVE.buffer;
    const ctrl = this.state === ST.RUN || this.state === ST.AIR;
    const canGas = this.cork <= 0;

    if (ctrl) {
      this.turbo = !!input.turbo && canGas && (this.mega > 0 || this.gas > (this.turbo ? 0.5 : 8)) && this.stagger <= 0;
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
      if (this.turbo) {
        if (this.mega <= 0) this.gas = Math.max(0, this.gas - MOVE.turboDrain * dt);
        if (!this.moving) { mx = fx; mz = fz; }
      }
      const speed = (this.turbo ? MOVE.turboSpeed : MOVE.speed) * (this.cork > 0 ? 0.55 : 1) * this.speedMul;
      const ice = gp && gp.ice;
      let a = this.grounded ? (ice ? MOVE.iceAccel : MOVE.accel) : MOVE.airAccel;
      if (this.turbo) a = Math.max(a, MOVE.turboThrust);
      if (this.stagger > 0) a *= 0.15;
      const tx = mx * speed + this.gvx, tz = mz * speed + this.gvz;
      let ax = tx - this.vx, az = tz - this.vz;
      // in the air, keep momentum that is faster than running speed instead of braking hard
      if (!this.grounded && !this.moving && !this.turbo) a *= 0.35;
      const al = Math.hypot(ax, az), mv = a * dt;
      if (al > mv) { ax *= mv / al; az *= mv / al; }
      this.vx += ax; this.vz += az;
      if (this.moving) {
        const want = Math.atan2(input.mx, input.mz);
        this.yaw += angDiff(this.yaw, want) * Math.min(1, dt * 14);
      }
      // jump, or fart-jump if we are already airborne
      if (this.buffer > 0) {
        if (this.grounded || this.coyote > 0) {
          this.vy = Math.max(MOVE.jump, MOVE.jump + this.gvy * 0.7); this.grounded = false; this.gp = null; this.coyote = 0; this.buffer = 0; this.jumped = true;
          this.state = ST.AIR; this.action(ACT.JUMP); this.emit('jump');
        } else if (input.jumpEdge && canGas && (this.mega > 0 || this.gas >= MOVE.fartJumpCost)) this.fartJump(fx, fz);
      }
      if (input.dive && this.state !== ST.DIVE) {
        this.state = ST.DIVE; this.stateT = 0.38; this.turbo = false;
        const dx = this.moving ? mx : fx, dz = this.moving ? mz : fz, dl = Math.hypot(dx, dz) || 1;
        const cur = (this.vx * dx + this.vz * dz) / dl;
        const sp = Math.max(cur, 0) * 0.55 + MOVE.diveFwd;
        this.vx = (dx / dl) * sp; this.vz = (dz / dl) * sp; this.vy = Math.max(this.vy * 0.4, 0) + MOVE.diveUp;
        this.yaw = Math.atan2(dx, dz); this.grounded = false; this.gp = null;
        this.action(ACT.DIVE); this.emit('dive');
      }
      if (input.blast && canGas && this.blastCd <= 0 && (this.mega > 0 || this.gas >= MOVE.blastCost)) {
        if (this.mega <= 0) this.gas -= MOVE.blastCost;
        this.blastCd = MOVE.blastCd; this.vy = Math.max(this.vy, 0) + 6; this.grounded = false; this.gp = null;
        this.emit('blast');
      }
    } else {
      this.turbo = false;
      if (this.state === ST.DIVE) {
        this.vx += mx * 7 * dt; this.vz += mz * 7 * dt;
        if (this.grounded) {
          this.stateT -= dt;
          const f = gp && gp.ice ? 0.995 : 0.93; this.vx = this.gvx + (this.vx - this.gvx) * f; this.vz = this.gvz + (this.vz - this.gvz) * f;
          if (this.stateT <= 0) { this.state = ST.GETUP; this.stateT = 0.2; }
        }
      } else if (this.state === ST.TUMBLE) {
        this.stateT -= dt;
        if (this.grounded) { this.vx = this.gvx + (this.vx - this.gvx) * 0.965; this.vz = this.gvz + (this.vz - this.gvz) * 0.965; }
        if (input.jumpEdge && this.stateT < 0.6 && !this.grounded && canGas && this.gas >= MOVE.fartJumpCost) {
          this.state = ST.AIR; this.fartJump(Math.sin(this.yaw), Math.cos(this.yaw)); // panic recovery
        } else if (this.stateT <= 0 && (this.grounded || this.stateT < -1.4)) { this.state = ST.GETUP; this.stateT = 0.28; }
      } else if (this.state === ST.GETUP) {
        this.stateT -= dt;
        this.vx = this.gvx + (this.vx - this.gvx) * 0.85; this.vz = this.gvz + (this.vz - this.gvz) * 0.85;
        if (this.stateT <= 0) { this.state = this.grounded ? ST.RUN : ST.AIR; this.invul = Math.max(this.invul, 0.7); }
      }
    }
    if (canGas) this.gas = Math.min(100, this.gas + (this.turbo ? 0 : this.grounded ? MOVE.regenGround : MOVE.regen) * this.regenMul * dt);

    // --- 3. gravity, fans
    const floaty = this.turbo && !this.grounded;
    const g = this.vy > 0 ? (input.jump || !this.jumped ? MOVE.gUp : MOVE.gUp * 1.75) : MOVE.gDown;
    this.vy -= g * (floaty ? 0.55 : 1) * dt;
    if (this.level.fans) for (const f of this.level.fans) {
      if (Math.abs(this.x - f.x) < f.hw && Math.abs(this.z - f.z) < f.hd && this.y > f.y0 && this.y < f.y1) {
        this.vy += (f.up - this.vy) * Math.min(1, dt * 5) + g * dt * 0.8; this.jumped = false;
      }
    }
    if (this.vy < -MOVE.maxFall) this.vy = -MOVE.maxFall;

    if (others && others.length) this.bumpOthers(others, dt);

    // --- 4. integrate + collide (split fast moves so nothing tunnels)
    const rx = (this.vx - (carry && this.gp ? this.gvx : 0)) * dt;
    const ry = (this.vy - (carry && this.gp ? this.gvy : 0)) * dt;
    const rz = (this.vz - (carry && this.gp ? this.gvz : 0)) * dt;
    const steps = Math.min(4, Math.ceil(Math.hypot(rx, ry, rz) / 0.3) || 1);
    this.grounded = false; const prevGp = this.gp; this.gp = null;
    w.nearby(this.x + rx / 2, this.y + 0.9 + ry / 2, this.z + rz / 2, 1.6 + Math.hypot(rx, ry, rz), this._near);
    const fallV = this.vy;
    for (let i = 0; i < steps; i++) {
      this.x += rx / steps; this.y += ry / steps; this.z += rz / steps;
      this.collide(input);
    }
    // --- 5. stick to slopes and descending platforms
    if (wasGrounded && !this.grounded && prevGp && !prevGp.gone && (this.state === ST.RUN || this.state === ST.GETUP) && this.vy <= this.gvy + 0.6) {
      const ox = this.x, oy = this.y, oz = this.z, ov = [this.vx, this.vy, this.vz], evn = this.events.length;
      this.y -= 0.32; this.collide(input);
      if (!this.grounded) { this.x = ox; this.y = oy; this.z = oz; [this.vx, this.vy, this.vz] = ov; this.events.length = evn; }
    }

    if (this.grounded) {
      this.coyote = MOVE.coyote; this.jumped = false;
      if (!wasGrounded) {
        if (fallV < -9) { this.emit('land', { v: -fallV }); if (this.act !== ACT.BOUNCE || fallV < -14) this.action(ACT.LAND); }
        if (this.state === ST.AIR) this.state = ST.RUN;
      }
      const gp2 = this.gp, v = w.pointVel(gp2, this.x, this.y, this.z, this._vs);
      if (gp2 !== prevGp) { this.gvx = v[0]; this.gvy = v[1]; this.gvz = v[2]; }
      if (this.triggers && gp2.tile !== undefined) this.emit('tile', { i: gp2.tile });
    } else {
      if (this.state === ST.RUN) this.state = ST.AIR;
    }

    this.zones(t);
  }

  fartJump(fx, fz) {
    if (this.mega <= 0) this.gas -= MOVE.fartJumpCost;
    this.vy = Math.max(this.vy * 0.25, 0) + MOVE.fartJump; this.buffer = 0; this.jumped = false;
    if (this.moving) { this.vx += fx * MOVE.fartJumpPush; this.vz += fz * MOVE.fartJumpPush; }
    this.action(ACT.FARTJUMP); this.emit('fartjump');
  }

  collide(input) {
    const w = this.world, nS = this.state === ST.DIVE ? 2 : 3, n = this._nrm, b = this._best;
    for (let iter = 0; iter < 5; iter++) {
      let depth = 0, piece = null, sy = 0;
      for (const p of this._near) {
        if (p.gone || (this.frozen && p.hit)) continue;
        for (let i = 0; i < nS; i++) {
          const d = sphereHit(p, this.x, this.y + BODY.centers[i], this.z, BODY.r, n);
          if (d > depth + 1e-4) { depth = d; piece = p; b[0] = n[0]; b[1] = n[1]; b[2] = n[2]; sy = BODY.centers[i]; }
        }
      }
      if (!piece || depth < 1e-4) return;
      const nx = b[0], ny = b[1], nz = b[2];
      this.x += nx * depth; this.y += ny * depth; this.z += nz * depth;
      const vs = w.pointVel(piece, this.x - nx * BODY.r, this.y + sy - ny * BODY.r, this.z - nz * BODY.r, this._vs);
      const vn = (this.vx - vs[0]) * nx + (this.vy - vs[1]) * ny + (this.vz - vs[2]) * nz;
      const walk = ny > 0.62;
      if (piece.bounce && ny > 0.5 && vn < 0.5) {
        this.vy = piece.bounce * (input.jump ? 1.12 : 1) + Math.max(0, vs[1]); this.jumped = false; this.grounded = false;
        if (piece.push) { this.vx += piece.push[0]; this.vz += piece.push[1]; }
        if (this.state === ST.DIVE || this.state === ST.TUMBLE || this.state === ST.RUN) this.state = ST.AIR;
        this.action(ACT.BOUNCE); this.emit('bounce', { piece: piece.i, power: piece.bounce });
        return;
      }
      if (piece.bump && Math.abs(ny) < 0.8) {
        this.vx = nx * piece.bump; this.vz = nz * piece.bump; this.vy = Math.max(this.vy, 4.5); this.stagger = 0.35;
        this.action(ACT.BUMP); this.emit('bump', { piece: piece.i });
        return;
      }
      if (piece.hit && vs[0] * nx + vs[1] * ny + vs[2] * nz > 1.6 && this.invul <= 0) {
        this.knock(nx * 0.8 + (vs[0] * 0.2) / piece.hit, ny, nz * 0.8 + (vs[2] * 0.2) / piece.hit, piece.hit, piece.why || 'hit');
        return;
      }
      if (piece.door !== undefined && !walk && vn < -2) this.emit('door', { i: piece.door });
      if (vn < 0) {
        const e = this.state === ST.TUMBLE && vn < -3 ? 1.4 : 1;
        this.vx -= vn * e * nx; this.vy -= vn * e * ny; this.vz -= vn * e * nz;
      }
      if (walk) { this.grounded = true; this.gp = piece; }
    }
  }

  bumpOthers(others, dt) {
    for (const o of others) {
      if (o.n === this.n || o.state === ST.OUT || o.state === ST.DONE) continue;
      const dx = this.x - o.x, dz = this.z - o.z, dy = this.y - o.y, d = Math.hypot(dx, dz);
      if (d < 1.02 && Math.abs(dy) < 1.75) {
        const nx = d > 0.01 ? dx / d : Math.sin(this.n * 1.7), nz = d > 0.01 ? dz / d : Math.cos(this.n * 1.7);
        if (dy > 1.1 && this.vy < -1 && this.headCd <= 0 && this.state !== ST.TUMBLE) {
          this.vy = 10.5; this.jumped = false; this.headCd = 0.3; this.action(ACT.STOMP); this.emit('stomp', { n: o.n });
          continue;
        }
        const push = (1.02 - d) * 0.5;
        this.x += nx * push; this.z += nz * push;
        const rel = (o.vx - this.vx) * nx + (o.vz - this.vz) * nz;
        if (rel > 0) { this.vx += nx * rel * 0.55; this.vz += nz * rel * 0.55; }
        if (o.state === ST.DIVE && rel > 5.5 && this.invul <= 0 && this.state !== ST.TUMBLE) this.knock(nx, 0, nz, Math.min(11, rel), 'tackle');
      }
      // standing behind a Turbo Toot is its own punishment
      if (o.flags & FLAG.TURBO && d < 4 && Math.abs(dy) < 2) {
        const bx = -Math.sin(o.yaw), bz = -Math.cos(o.yaw), c = (dx * bx + dz * bz) / (d || 1);
        if (c > 0.75) { const k = (1 - d / 4) * 30 * dt; this.vx += bx * k; this.vz += bz * k; this.stink = Math.min(1, this.stink + dt * 1.6); }
      }
    }
  }

  zones(t) {
    const L = this.level, cps = L.checkpoints;
    if (cps) for (let i = cps.length - 1; i > this.cp; i--) {
      const c = cps[i];
      if (Math.abs(this.x - c.x) < c.hw && Math.abs(this.z - c.z) < c.hd && this.y > c.y - 1.5 && this.y < c.y + 5) { this.cp = i; this.emit('checkpoint', { i }); break; }
    }
    const slime = L.slimeY ? L.slimeY(t) : -Infinity;
    if (this.y < Math.max(L.killY, slime - 0.6)) {
      this.action(ACT.SPLASH); this.emit('splash', { x: this.x, z: this.z });
      const c = cps[this.cp];
      if (L.noRespawn || (c && c.sy < slime + 1)) {
        // one checkpoint higher may still be dry, but you only get what you earned
        this.state = ST.OUT; this.emit('out');
      } else this.respawn();
    }
  }

  /** Grab the first pickup in reach. `taken(i)` says whether it is currently eaten. */
  touchPickup(taken) {
    const list = this.level.pickups;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (Math.abs(this.x - p.x) < 1.35 && Math.abs(this.z - p.z) < 1.35 && Math.abs(this.y + 0.9 - p.y) < 1.7 && !taken(i)) return i;
    }
    return -1;
  }

  flags(extra = 0) {
    return (this.grounded ? FLAG.GROUND : 0) | (this.turbo ? FLAG.TURBO : 0) | (this.mega > 0 ? FLAG.MEGA : 0)
      | (this.cork > 0 ? FLAG.CORK : 0) | (this.moving ? FLAG.MOVING : 0) | extra;
  }

  toWire() {
    const s = {
      state: this.state, flags: this.flags(), gas: Math.round(this.gas), act: this.act, actN: this.actN, cp: this.cp,
      stink: Math.round(this.stink * 255), gp: NONE, x: this.x, y: this.y, z: this.z, vx: this.vx, vy: this.vy, vz: this.vz, yaw: this.yaw,
    };
    if (this.grounded && this.gp && this.gp.motion >= 0) {
      const p = this.gp, l = unrotate(p.wq, this.x - p.wp[0], this.y - p.wp[1], this.z - p.wp[2]);
      s.gp = p.i; s.x = l[0]; s.y = l[1]; s.z = l[2];
    }
    return s;
  }
}

/** Resolve a wire state into world space using the world's current obstacle poses. */
export function wireToWorld(world, s, out) {
  const p = s.gp !== NONE ? world.pieces[s.gp] : null;
  if (p && p.motion >= 0) {
    const r = rotate(p.wq, s.x, s.y, s.z, tmpB);
    out.x = r[0] + p.wp[0]; out.y = r[1] + p.wp[1]; out.z = r[2] + p.wp[2];
  } else { out.x = s.x; out.y = s.y; out.z = s.z; }
  return out;
}

/** Simple bouncy ball used by Fartball and the lobby. Server-simulated. */
export class BallSim {
  constructor(world, r, spawn) { this.world = world; this.r = r; this.home = spawn; this._near = []; this._n = [0, 0, 0]; this._vs = [0, 0, 0]; this.reset(); }
  reset() { [this.x, this.y, this.z] = this.home; this.vx = this.vy = this.vz = 0; this.last = 0; }
  step(dt, players) {
    this.vy = Math.min(11, this.vy - 25 * dt); // low, rolling shots: a ball in the rafters is no fun
    const damp = Math.exp(-0.32 * dt); this.vx *= damp; this.vz *= damp;
    const sp = Math.hypot(this.vx, this.vz); if (sp > 26) { this.vx *= 26 / sp; this.vz *= 26 / sp; }
    this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt;
    for (const p of players) {
      if (p.state === ST.OUT) continue;
      const dx = this.x - p.x, dy = this.y - (p.y + 0.9), dz = this.z - p.z, d = Math.hypot(dx, dy, dz), R = this.r + 0.75;
      if (d > R || d < 0.01) continue;
      const nx = dx / d, ny = dy / d, nz = dz / d;
      this.x += nx * (R - d); this.y += Math.max(0, ny) * (R - d); this.z += nz * (R - d);
      const rel = (this.vx - p.vx) * nx + (this.vy - p.vy) * ny + (this.vz - p.vz) * nz;
      if (rel < 0) { const j = -rel * (p.state === ST.DIVE ? 1.7 : 1.35); const f = Math.hypot(nx, nz) || 1; this.vx += (nx / f) * j; this.vy += ny * j * 0.4 + 1; this.vz += (nz / f) * j; this.last = p.n; }
    }
    const w = this.world, n = this._n;
    w.nearby(this.x, this.y, this.z, this.r + 0.5, this._near);
    for (let i = 0; i < 3; i++) for (const p of this._near) {
      const d = sphereHit(p, this.x, this.y, this.z, this.r, n);
      if (d <= 0) continue;
      this.x += n[0] * d; this.y += n[1] * d; this.z += n[2] * d;
      const vs = w.pointVel(p, this.x - n[0] * this.r, this.y - n[1] * this.r, this.z - n[2] * this.r, this._vs);
      const vn = (this.vx - vs[0]) * n[0] + (this.vy - vs[1]) * n[1] + (this.vz - vs[2]) * n[2];
      if (vn < 0) {
        const e = p.bounce && n[1] > 0.5 ? 0 : 1 + (vn < -1.5 ? 0.68 : 0);
        this.vx -= vn * e * n[0]; this.vy -= vn * e * n[1]; this.vz -= vn * e * n[2];
        if (p.bounce && n[1] > 0.5) this.vy = p.bounce * 0.8;
      }
    }
  }
  blast(x, y, z) {
    const dx = this.x - x, dz = this.z - z, d = Math.hypot(dx, dz) || 0.01;
    if (d > MOVE.blastR + this.r) return;
    const k = 24 * (1 - 0.5 * d / (MOVE.blastR + this.r));
    this.vx += (dx / d) * k; this.vz += (dz / d) * k; this.vy += k * 0.28;
  }
}
