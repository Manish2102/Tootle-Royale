// Runs our own raft ahead of the network, so it answers the keys on the same frame.
// (Relative imports, so the tests can load it without Vite.) The server stays in charge: every snapshot rewinds this copy to the truth and replays the inputs it has not seen yet.
import { STEP, FLAG } from '../../shared/constants.js';
import { RaftSim } from '../../shared/raft.js';
import { angDiff } from '../../shared/math.js';

const POSE = ['x', 'z', 'yaw', 'vx', 'vz', 'w', 'h', 'vy'];

export class RaftPilot {
  constructor(river, idx, crew, me, go) {
    this.sim = new RaftSim(river, idx, 1); this.go = go; this.log = []; this.t = 0; this.seen = 0; this.done = false;
    crew.forEach((n, seat) => { if (n) this.sim.crew.push({ n, ang: 0, push: 0, fart: false, gas: 100, clench: 1, since: 99, idle: 0, seat, on: false }); });
    this.me = this.sim.crew.find((m) => m.n === me); this.off = { x: 0, z: 0, yaw: 0, h: 0 }; this.last = null; this.view = {};
  }
  /** Remember what we asked for, stamped with the moment the server will hear about it. */
  input(t, ang, push, fart) { const l = this.log[this.log.length - 1]; if (!l || l.ang !== ang || l.push !== push || l.fart !== fart) this.log.push({ t, ang, push, fart }); }

  step(others) {
    while (this.log.length > 1 && this.log[1].t <= this.t) this.log.shift();
    const q = this.log[0]; if (q && q.t <= this.t) { this.me.ang = q.ang; this.me.push = q.push; this.me.fart = q.fart; }
    const S = this.sim; this.last = { x: S.x, z: S.z, yaw: S.yaw, h: S.h }; this.t += STEP; S.frozen = this.t < this.go; S.done = this.done; S.step(STEP, this.t - this.go, others); S.events.length = 0;
  }

  /** snap: newest server snapshot, ahead: one-way delay in seconds. Returns the pose to draw, or null before the first snapshot. */
  update(snap, idx, now, ahead, others, dt) {
    const S = this.sim, to = now + ahead;
    if (snap && snap.time > this.seen && snap.rafts[idx]) {
      // where we would have been right now without this news: the difference is the correction to hide
      let was = null; if (this.seen) { this.run(to, others); this.pose(to); was = { ...this.view }; } this.seen = snap.time; const r = snap.rafts[idx]; for (const k of POSE) S[k] = r[k] || 0; S.airT = S.h > 0.05 ? 1 : 0;
      // one-shots we guessed at but the server has not confirmed yet: forget them, the replay below sets them off again if they were right
      const t0 = snap.time - this.go; for (const [k, t] of S.used) if (t > t0) S.used.delete(k); for (const o of S.river.obstacles) if (o.gone > t0 && !o.sure) o.gone = undefined;
      for (const k of ['sync', 'boost', 'dizzy']) S[k] = r[k];
      // keep the newest input from before the snapshot, so a key held since then stays held
      S.syncCd = 1; S.mega = 0; const keep = this.log; let i = 0; while (i + 1 < keep.length && keep[i + 1].t <= snap.time) i++; this.log = keep.slice(i);
      for (const m of S.crew) { const p = snap.players.get(m.n); if (!p) continue; m.gas = p.gas; m.clench = p.cp / 100; m.on = !!(p.flags & FLAG.TURBO); if (p.flags & FLAG.MEGA) S.mega = 0.5; if (m !== this.me) { m.ang = p.yaw; m.push = p.stink / 100; m.fart = m.on; } else if (!this.log.length) { m.ang = p.yaw; m.fart = m.on; } }
      this.t = snap.time; this.last = null; this.run(to, others); this.pose(to);
      if (was) { const jump = Math.hypot(was.x - this.view.x, was.z - this.view.z); this.off = jump > 6 ? { x: 0, z: 0, yaw: 0, h: 0 } : { x: was.x - this.view.x, z: was.z - this.view.z, yaw: angDiff(this.view.yaw, was.yaw), h: was.h - this.view.h }; }
    } else if (this.seen) this.run(Math.min(to, this.seen + 0.8), others);
    if (!this.seen) return null;
    const k = Math.exp(-dt * 11); this.off.x *= k; this.off.z *= k; this.off.yaw *= k; this.off.h *= k; this.pose(to); return this.view;
  }
  run(to, others) { for (let i = 0; i < 60 && this.t + STEP <= to; i++) this.step(others); }
  /** Blend between the last two fixed steps, then hide whatever correction is still being eased out. */
  pose(to) {
    const S = this.sim, L = this.last || S, a = Math.min(1, Math.max(0, (to - this.t) / STEP)), V = this.view;
    V.x = L.x + (S.x - L.x) * a + this.off.x; V.z = L.z + (S.z - L.z) * a + this.off.z; V.yaw = L.yaw + angDiff(L.yaw, S.yaw) * a + this.off.yaw; V.h = Math.max(0, L.h + (S.h - L.h) * a + this.off.h); V.vx = S.vx; V.vz = S.vz; V.w = S.w; V.vy = S.vy;
  }
}
