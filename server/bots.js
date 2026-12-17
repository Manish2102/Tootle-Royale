// Bot brains. They drive the very same PlayerSim the browser uses, so they obey the same physics.
import { PlayerSim, sphereHit } from '../shared/physics.js';
import { ST, STEP, MOVE } from '../shared/constants.js';
import { clamp, rotate } from '../shared/math.js';
import { WALL, wallZ } from '../shared/levels/hard.js';

const REACT = [0.6, 0.86, 0.96], GUESS = [0.34, 0.24, 0.15], CARE = [0.55, 0.8, 0.93], BLIND = [0.16, 0.1, 0.06];

export class Bot {
  constructor(room, player) {
    this.room = room; this.p = player; this.skill = room.settings.botSkill;
    this.sim = new PlayerSim(room.world, player.n);
    this.i = 1; this.lat = (Math.random() - 0.5) * 2; this.stuckT = 0; this.sx = 0; this.sz = 0;
    this.side = 0; this.sideT = 0; this.jumpCd = 0; this.think = 0; this.tx = 0; this.tz = 0; this.door = null;
    this.delay = Math.random() * (1.1 - this.skill * 0.4); this.seen = new Map(); this.turboT = 0; this.emoteT = 4 + Math.random() * 10;
    this.input = { mx: 0, mz: 0, jump: false, jumpEdge: false, turbo: false, dive: false, blast: false };
    this._n = [0, 0, 0]; this._v = [0, 0, 0]; this._p = [0, 0, 0]; this._q = [0, 0, 0, 1]; this.known = new Set(); this.lastCp = -1; this.fails = 0;
  }

  /** Runs one fixed step. `t` is round time (negative before GO). */
  step(t, others) {
    const s = this.sim, inp = this.input, room = this.room, L = room.level;
    inp.mx = inp.mz = 0; inp.jumpEdge = inp.dive = inp.blast = inp.turbo = false; inp.jump = s.vy > 0;
    s.frozen = t < 0; s.triggers = t > 0;
    if (t > this.delay && s.state !== ST.OUT) {
      this.jumpCd -= STEP; this.sideT -= STEP; this.think -= STEP; this.turboT -= STEP;
      if (L.type === 'race') this.race(t);
      else if (L.id === 'crumpets') this.crumpets(); else if (L.walls) this.walls(t);
      else if (L.type === 'tag') this.tag(others);
      else if (L.type === 'ball') this.ball();
      else this.wander(t);
      this.hazards(t);
      this.social(others, t);
    }
    s.step(inp, t, others);
    // a whoopee cushion never lets you "arrive": bouncing on it counts
    if (L.type === 'race') for (const e of s.events) if (e.type === 'bounce') { const w = L.path[this.i]; if (w && Math.hypot(w.x - s.x, w.z - s.z) < 3.6) this.next(); }
  }

  steer(x, z, speed = 1) {
    const s = this.sim; let dx = x - s.x, dz = z - s.z; const d = Math.hypot(dx, dz) || 1;
    dx /= d; dz /= d;
    if (this.sideT > 0) { const k = this.side; [dx, dz] = [dx * 0.3 - dz * k, dz * 0.3 + dx * k]; }
    this.input.mx = dx * speed; this.input.mz = dz * speed;
    return d;
  }
  jump() { if (this.jumpCd <= 0) { this.input.jump = this.input.jumpEdge = true; this.jumpCd = 0.22; } }

  /** Jump gaps, climb ledges, panic-toot when there is no floor. */
  footing(ty) {
    const s = this.sim, w = this.room.world, inp = this.input, ml = Math.hypot(inp.mx, inp.mz);
    if (ml < 0.2) return;
    const dx = inp.mx / ml, dz = inp.mz / ml, sp = Math.hypot(s.vx, s.vz);
    if (s.grounded) {
      const look = 0.75 + sp * 0.07;
      const g = w.groundBelow(s.x + dx * look, s.y + 1.9, s.z + dz * look, 4.2);
      if (g === -Infinity) this.jump(); else if (g > s.y + 0.45) this.jump();
    } else if (s.vy < -0.5 && s.state === ST.AIR) {
      const g = w.groundBelow(s.x + s.vx * 0.3 + dx * 0.4, s.y + 0.3, s.z + s.vz * 0.3 + dz * 0.4, 7);
      if ((g === -Infinity || ty > s.y + 0.6) && s.gas >= MOVE.fartJumpCost && s.vy < -2) this.jump();
      else if (g === -Infinity && s.gas > 15) inp.turbo = true;
    }
  }

  race(t) {
    const s = this.sim, room = this.room, L = room.level, P = L.path;
    if (s.justRespawned) { s.justRespawned = false; this.resync(); if (s.cp === this.lastCp) { if (++this.fails % 5 === 0) s.eat('burrito'); } else { this.lastCp = s.cp; this.fails = 1; } }
    let w = P[Math.min(this.i, P.length - 1)], x = w.x + this.lat * w.tol, z = w.z, y = w.y;
    // aim at moving platforms where they are, not where they were drawn
    const plat = this.platformNear(w);
    let wait = false;
    if (plat) { x = plat.wp[0] + this.lat * 0.5; z = plat.wp[2]; y = plat.wp[1] + plat.hy; }
    if (w.lies) { // nobody told the bots which slices are solid either
      if (this.lieI !== this.i) { this.lieI = this.i; const l = w.lies.filter((i) => !room.tiles.has(i)); this.lie = l.length && Math.random() < GUESS[this.skill] ? l[Math.floor(Math.random() * l.length)] : -1; }
      if (this.lie >= 0) { const q = L.tiles[this.lie]; x = q.x; z = q.z; }
    }
    const row = w.row ?? P[this.i - 1]?.row;
    if (row !== undefined) { const d = this.pickDoor(row); if (d) x = d.x + this.lat * 0.5; }
    const d = Math.hypot(x - s.x, z - s.z);
    if (plat && s.grounded && s.gp !== plat && d < 8.5 && Math.abs(x - s.x) > 4.2 + (2 - this.skill) && Math.abs(z - s.z) > 3 && this.waitT !== -1) wait = this.atEdge(x, z);
    if (w.air && d < 2.4) this.next(); // drifting through a fan column
    else if (d < (plat ? 1.2 : 1.5) && Math.abs(y - s.y) < 3.2 && (s.grounded || w.tol > 0.7)) this.next();
    else if (this.i > 0 && this.i < P.length - 1) {
      const n = P[this.i + 1], ex = n.x - w.x, ez = n.z - w.z; // overshot it already?
      if (!plat && row === undefined && (s.x - w.x) * ex + (s.z - w.z) * ez > 0.5 && Math.abs(y - s.y) < 2.4 && s.grounded && Math.hypot(s.x - w.x, s.z - w.z) < 6) this.next();
    }
    if (wait || (w.mind && this.mind(w.mind, t))) return;
    this.steer(x, z);
    this.footing(y);
    if (s.grounded && s.gas > 55 && this.turboT <= 0 && d > 7 && Math.random() < 0.004 * (1 + this.skill)) this.turboT = 0.5 + Math.random() * 0.8;
    if (this.turboT > 0 && s.grounded && d > 4) this.input.turbo = true;
    this.unstick();
  }
  /** Something big swings across the way ahead. Is it going to be there when we get there? */
  mind(m, t) {
    const s = this.sim, dz = m.z - s.z; if (dz < m.r + 0.9 || !s.grounded) return false;
    if (this.minds !== m) { this.minds = m; this.bold = Math.random() > CARE[this.skill]; } if (this.bold) return false;
    const eta = dz / MOVE.speed, q = this._q, p = this._p, v = this._v;
    for (const k of [-0.12, 0.08, 0.3]) { this.room.world.motions[m.m].fn(t + eta + k, p, q); rotate(q, m.at[0], m.at[1], m.at[2], v); if (v[1] + p[1] < s.y + 3.4 && Math.abs(v[0] + p[0] - s.x) < m.hx + 1) return dz < m.r + 3.4; }
    return false;
  }
  next() { if (this.i < this.room.level.path.length - 1) { this.i++; this.lat = (Math.random() - 0.5) * 2; } }
  resync() {
    const s = this.sim, P = this.room.level.path; let best = 1e9, bi = 1;
    P.forEach((p, i) => { const d = Math.hypot(p.x - s.x, (p.y - s.y) * 2, p.z - s.z); if (d < best) { best = d; bi = i; } });
    this.i = Math.max(1, bi); this.door = null; this.lieI = -1; this.lat = (Math.random() - 0.5) * 2;
  }
  platformNear(w) {
    if (w.plats === undefined) {
      w.plats = this.room.world.dynamic.filter((p) => !p.hit && !p.bounce && p.shape === 'box' && p.look.m === 'chevron' && Math.hypot(p.wp[0] - w.x, p.wp[2] - w.z) < 12 && Math.abs(p.wp[1] - w.y) < 3)
        .filter((p) => Math.abs(p.wp[2] - w.z) < 2.6 || Math.hypot(p.wp[0] - w.x, p.wp[2] - w.z) < 2);
    }
    if (!w.plats.length) return null;
    let best = null, bd = 1e9;
    for (const p of w.plats) { const d = Math.hypot(p.wp[0] - this.sim.x, p.wp[2] - this.sim.z); if (d < bd) { bd = d; best = p; } }
    return best;
  }
  atEdge(x, z) {
    const s = this.sim, d = Math.hypot(x - s.x, z - s.z) || 1;
    return this.room.world.groundBelow(s.x + (x - s.x) / d * 1.6, s.y + 1, s.z + (z - s.z) / d * 1.6, 3) === -Infinity;
  }
  pickDoor(row) {
    const doors = this.room.level.doors, s = this.sim;
    if (this.door && this.door.row === row && !(this.known.has(this.door))) return this.door;
    const all = doors.filter((d) => d.row === row), open = all.filter((d) => d.open);
    const pool = open.length && Math.random() < 0.85 ? open : all.filter((d) => !this.known.has(d) && !this.room.lockedSeen.has(d));
    const c = (pool.length ? pool : all.filter((d) => d.real));
    c.sort((a, b) => Math.abs(a.x - s.x) + Math.random() * 8 - Math.abs(b.x - s.x) - Math.random() * 8);
    this.door = c[0]; return this.door;
  }
  unstick() {
    const s = this.sim; this.stuckT += STEP;
    if (this.stuckT > 1.1) {
      if (Math.hypot(s.x - this.sx, s.z - this.sz) < 1 && s.state <= ST.AIR) { this.jump(); this.side = Math.random() < 0.5 ? 1 : -1; this.sideT = 0.35 + Math.random() * 0.5; }
      this.sx = s.x; this.sz = s.z; this.stuckT = 0;
    }
  }

  hazards(t) {
    const s = this.sim, w = this.room.world, n = this._n;
    if (!s.grounded) return;
    for (const p of w.dynamic) {
      if (!p.hit || p.gone) continue;
      const dx = p.wp[0] - s.x, dz = p.wp[2] - s.z; if (Math.hypot(dx, dz) > p.rad + 4.6 || Math.abs(p.wp[1] - s.y) > p.rad + 3) continue;
      const up = p.why === 'rolling log', R = up ? 4.4 : 3.2, d = /* running uphill, so jump sooner */ sphereHit(p, s.x, s.y + 0.6, s.z, R, n); if (d <= 0) { if (this.seen.has(p.i) && t - this.seen.get(p.i) > 0.8) this.seen.delete(p.i); continue; }
      const v = w.pointVel(p, s.x - n[0], s.y + 0.6, s.z - n[2], this._v), close = (v[0] - s.vx) * n[0] + (v[2] - s.vz) * n[2];
      if (close < 2 || this.seen.has(p.i)) continue;
      const eta = (R - d) / close;
      if (eta < 0.2 + 0.06 * this.skill + (up ? 0.05 : 0)) { this.seen.set(p.i, t); if (Math.random() < REACT[this.skill] && p.wp[1] - s.y < 1.8) { this.jumpCd = 0; this.jump(); } }
    }
  }

  crumpets() {
    const s = this.sim, tiles = this.room.level.tiles, broken = this.room.tiles;
    if (this.think <= 0) {
      this.think = 0.3 + Math.random() * 0.35;
      let best = -1e9;
      for (let i = 0; i < tiles.length; i++) {
        const q = tiles[i]; if (broken.has(i) || q.y > s.y + 1.5 || q.y < s.y - 9.5) continue;
        const d = Math.hypot(q.x - s.x, q.z - s.z); if (d > 7.5 || d < 1.6) continue;
        const score = -Math.abs(d - 3) * 0.6 - Math.hypot(q.x, q.z) * 0.12 + Math.random() * 2.4 - (q.y < s.y - 2 ? 6 : 0);
        if (score > best) { best = score; this.tx = q.x; this.tz = q.z; }
      }
    }
    this.steer(this.tx, this.tz, this.skill === 2 ? 0.75 : 1); this.footing(s.y);
    if (s.grounded && Math.random() < 0.008) this.jump();
  }

  /** Squeaky Bum Time: run for the nearest hole in whichever wall gets here first. */
  walls(t) {
    const s = this.sim; let w = null, eta = 1e9; for (const a of this.room.level.walls) { const d = (wallZ(a, t) - s.z) * a.dir; if (d > -0.9 && d / a.v < eta) { eta = d / a.v; w = a; } } if (!w) return;
    if (this.wall !== w) { this.wall = w; this.seenAt = t + (0.5 - this.skill * 0.16) * Math.random() * 2; let best = 1e9; w.pat.forEach((k, c) => { if (k === 2 || (k === 1 && this.skill === 0)) return; const x = (c - (WALL.cols - 1) / 2) * WALL.w, q = Math.abs(x - s.x) + k * 4 + Math.random() * (5 - this.skill * 1.6); if (q < best) { best = q; this.tx = x + (Math.random() - 0.5) * 1.1; this.hop = k === 1; } });
      if (Math.random() < BLIND[this.skill] * (0.5 + t / 40)) { this.tx = (Math.random() - 0.5) * WALL.cols * WALL.w * 0.9; this.hop = false; } } // looked at it, saw nothing
    const zt = clamp(-w.dir * 1.2, -2, 2); if (t > this.seenAt || eta < 1) { if (Math.abs(this.tx - s.x) > 0.35 || Math.abs(zt - s.z) > 1.4) this.steer(this.tx, zt, Math.abs(this.tx - s.x) < 1 ? 0.6 : 1); if (Math.abs(this.tx - s.x) > 6 && s.gas > 30 && eta < 1.6) this.input.turbo = true; }
    if (this.hop && eta < 0.34 && eta > 0 && s.grounded) this.jump(); this.footing(s.y);
  }

  wander() {
    const s = this.sim, L = this.room.level;
    if (this.think <= 0) {
      this.think = 0.8 + Math.random() * 1.8;
      const r = (L.id === 'bidet' ? 4.2 : L.radius * 0.8) * Math.sqrt(0.3 + Math.random() * 0.7), a = Math.random() * 6.28; this.tx = Math.sin(a) * r; this.tz = Math.cos(a) * r;
    }
    if (Math.hypot(this.tx - s.x, this.tz - s.z) > 1.2) this.steer(this.tx, this.tz, 0.65);
    if (L.id === 'bidet') { // dodge the nozzle we are standing on
      for (const g of L.geysers) if (Math.hypot(g.x - s.x, g.z - s.z) < 1.8) this.steer(s.x * 2 - g.x, s.z * 2 - g.z);
      if (Math.hypot(s.x, s.z) > 8.5) this.steer(0, 0);
    }
    this.footing(s.y); this.unstick();
  }

  tag(others) {
    const s = this.sim, bombs = this.room.bombs, me = bombs.has(this.p.n); let best = null, bd = 1e9;
    for (const o of others) { if (o.n === s.n || o.state === ST.OUT || bombs.has(o.n) === me) continue; const d = Math.hypot(o.x - s.x, o.z - s.z); if (d < bd) { bd = d; best = o; } }
    if (me && best) { this.steer(best.x + best.vx * 0.25, best.z + best.vz * 0.25); if (bd < 8 && s.gas > 20) this.input.turbo = true; if (bd < 3.4 && Math.random() < 0.04) this.input.dive = true; this.footing(best.y); this.unstick(); } else if (best && bd < 10) {
      let ax = s.x - best.x, az = s.z - best.z; const l = Math.hypot(ax, az) || 1; ax /= l; az /= l;
      const r = Math.hypot(s.x, s.z); if (r > 15) { ax = ax * 0.4 - (s.z / r) * 0.9 - s.x / r * 0.5; az = az * 0.4 + (s.x / r) * 0.9 - s.z / r * 0.5; }
      this.steer(s.x + ax * 5, s.z + az * 5); if (bd < 5) this.input.turbo = s.gas > 15; if (bd < 4 && Math.random() < 0.03) this.jump(); this.footing(s.y); this.unstick();
    } else this.wander();
  }

  ball() {
    const s = this.sim, b = this.room.ball; if (!b) return;
    const L = this.room.level, dir = this.p.team === 0 ? 1 : -1, D = L.ball.goalZ || 28, mates = this.room.list.filter((p) => p.team === this.p.team && p.alive && !p.spectator), rank = mates.findIndex((p) => p.n === this.p.n);
    const db = Math.hypot(b.x - s.x, b.z - s.z), gx = Math.max(-3.5, Math.min(3.5, b.x * 0.4)), dx = gx - b.x, dz = dir * (D + 3) - b.z, l = Math.hypot(dx, dz) || 1, px = b.x + b.vx * 0.35, pz = b.z + b.vz * 0.35;
    // one keeper per team hangs between the ball and home until it gets close
    if (mates.length > 2 && rank === 0 && b.z * dir > -8) { this.steer(b.x * 0.45, -dir * (D - 4), Math.hypot(b.x * 0.45 - s.x, -dir * (D - 4) - s.z) > 1.5 ? 1 : 0); this.footing(s.y); return; }
    const aim = ((b.x - s.x) * dx + (b.z - s.z) * dz) / (Math.max(0.1, db) * l); // 1 = lined up for a shot
    if (aim > 0.8 && db < 7) {
      this.steer(b.x + dx / l, b.z + dz / l); if (s.gas > 25) this.input.turbo = true;
      if (db < 4.6 && s.gas > 46 && s.blastCd <= 0 && Math.random() < 0.03 + 0.05 * this.skill) this.input.blast = true; else if (db < 4.4 && Math.random() < 0.012) this.input.dive = true;
    } else if (db < 4.6 && aim < 0.2) this.steer(s.x + (s.x >= b.x ? 4 : -4), s.z - dir * 4); // go around, not through
    else { const side = ((rank % 3) - 1) * 1.8; this.steer(px - dx / l * 4 + side, pz - dz / l * 4); if (db > 8 && s.gas > 60) this.input.turbo = true; }
    if (b.y > 4 && db < 4 && Math.random() < 0.03) this.jump();
    this.footing(s.y); this.unstick();
  }

  social(others, t) {
    const s = this.sim, walls = this.room.level.walls, rude = walls ? (t > 12 ? 0.0005 : 0) : 0.0035; // a small stage with holes coming at it is dangerous enough
    if (this.room.phase === 'play' && s.gas > 75 && s.blastCd <= 0 && this.room.level.type !== 'ball' && Math.random() < rude) {
      let c = 0; for (const o of others) if (o.n !== s.n && Math.hypot(o.x - s.x, o.z - s.z) < 4 && Math.abs(o.y - s.y) < 2) c++;
      if (c) this.input.blast = true;
    }
    this.emoteT -= STEP;
    if (this.emoteT < 0) { this.emoteT = 9 + Math.random() * 20; if (this.room.phase === 'lobby' || this.p.finished) this.room.emote(this.p, Math.floor(Math.random() * 6)); }
  }
}
