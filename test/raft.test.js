// The raft is the heart of the game, so its feel is pinned down here: it must obey, quickly, with or without a crew or a good connection.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLevel, RAFT_IDS } from '../shared/levels/index.js';
import { RaftSim, RAFT, raftMate, raftBrain, jetState, windAt } from '../shared/raft.js';
import { STEP, FLAG } from '../shared/constants.js';
import { RaftPilot } from '../client/src/raftpilot.js';

const open = (seed) => { const L = buildLevel('river', seed), R = L.river; R.obstacles = []; R.whirls = []; R.boosts = []; return L; };
function raft(seed, crew, z = 80) { const L = open(seed), r = new RaftSim(L.river, 0, 1); for (let i = 0; i < crew; i++) r.addCrew(i + 1); r.frozen = false; r.z = z; r.x = L.river.center(z); return { r, c: L.river.center, me: r.crew[0] }; }
const run = (r, sec, t0, each) => { for (let t = t0; t < t0 + sec; t += STEP) { each(t); r.step(STEP, t, [r]); r.events.length = 0; } };

test('the raft goes where the player farts, whatever the crew size', () => {
  for (const crew of [1, 2, 3, 4]) for (const side of [-1, 1]) for (let seed = 1; seed < 20; seed++) {
    const { r, c, me } = raft(seed, crew), mates = (t) => r.crew.slice(1).forEach((m) => raftMate(r, m, [me], t, 1, Math.random));
    me.push = 1; run(r, 1.5, 0, mates); const from = r.x - c(r.z), yaw = r.yaw; me.ang = side * Math.PI / 2; me.fart = true; run(r, 1, 1.5, mates);
    const moved = (r.x - c(r.z) - from) * side; assert.ok(moved > 4.5, `crew ${crew} seed ${seed}: only ${moved.toFixed(1)} m`); assert.ok(Math.abs(r.yaw - yaw) < 1.6, 'spun out of control');
  }
});

test('out of gas is not out of control: paddling still steers', () => {
  for (let seed = 1; seed < 20; seed++) { const { r, c, me } = raft(seed, 3); me.gas = 0; me.push = 1; me.ang = Math.PI / 2; const from = r.x - c(r.z); run(r, 1.5, 3, (t) => { me.gas = 0; r.crew.slice(1).forEach((m) => raftMate(r, m, [me], t, 1, Math.random)); }); assert.ok(r.x - c(r.z) - from > 1.6); }
});

test('a rested toot pops harder than mashing', () => {
  const pop = (rest) => { const { r, me } = raft(5, 1); me.ang = Math.PI / 2; me.clench = rest; const v = r.vx; me.fart = true; r.step(STEP, 0, [r]); return r.vx - v; };
  assert.ok(pop(1) > 4, `full pop ${pop(1)}`); assert.ok(pop(0.1) < 1.2, `mashed pop ${pop(0.1)}`);
});

test('bots take the helm only when nobody is steering', () => {
  const { r, me } = raft(9, 2), bot = r.crew[1]; me.push = 1; me.ang = -Math.PI / 2; run(r, 1, 0, (t) => raftMate(r, bot, [me], t, 2, Math.random)); assert.ok(Math.abs(bot.ang + Math.PI / 2) < 0.01 && bot.push === 1, 'copies the player');
  me.push = 0; run(r, 2, 1, (t) => raftMate(r, bot, [me], t, 2, Math.random)); assert.equal(bot.push, 0, 'coasts when the player coasts'); run(r, 2, 3, (t) => raftMate(r, bot, [me], t, 2, Math.random)); assert.equal(bot.push, 1, 'helps once the player has gone quiet');
});

// ---- the tricks on the newer courses -----------------------------------------------------------
/** A lone raft on an otherwise empty stretch of `id`, with only the hazard under test. */
function trick(id, keep, z, x = 0) {
  const L = buildLevel(id, 5), R = L.river, bare = { obstacles: [], whirls: [], boosts: [], ramps: [], jets: [], gas: [], fans: [], falls: [], wave: undefined, y: () => 0, center: () => 0, half: () => 14 };
  Object.assign(R, bare, keep); const r = new RaftSim(R, 0, 1); r.addCrew(1); r.frozen = false; r.z = z; r.x = x; r.vz = 10; const me = r.crew[0], seen = {}; let top = 0;
  return { r, me, seen, go(sec, each, t0 = 0) { for (let t = t0; t < t0 + sec; t += STEP) { each?.(t); r.step(STEP, t, [r]); top = Math.max(top, r.h); for (const e of r.events) seen[e.type] = (seen[e.type] || 0) + 1; r.events.length = 0; } return top; } };
}
const block = (o) => { const p = { x: o.x, z: o.z, rot: 0 }; return { shape: 'box', kind: 'ice', hz: 0.9, reach: o.hx, bounce: 0.3, top: 2, still: true, i: 0, pose: { ...p }, prev: { ...p }, at: (t, q) => Object.assign(q, p), ...o }; };

test('swamp gas only explodes if you fart in it', () => {
  const gas = [{ x: 0, z: 90, r: 4.4 }], quiet = trick('swamp', { gas }, 80); quiet.me.push = 1; assert.ok(quiet.go(2) < 0.1); assert.ok(!quiet.seen.boom, 'a silent raft is a safe raft');
  const loud = trick('swamp', { gas }, 80); loud.me.fart = true; assert.ok(loud.go(2) > 2, 'thrown into the air'); assert.equal(loud.seen.boom, 1); assert.ok(loud.r.z > quiet.r.z + 8, 'and forwards');
});

test('ice walls break for a farting raft and stop a drifting one', () => {
  const wall = () => [block({ x: 0, z: 95, hx: 12, smash: true })], soft = trick('fjord', { obstacles: wall() }, 85); soft.r.vz = 5; soft.go(2.5); assert.ok(!soft.seen.smash && soft.r.z < 94, 'bounced off');
  const rude = trick('fjord', { obstacles: wall() }, 85); rude.me.fart = true; rude.go(2.5); assert.equal(rude.seen.smash, 1); assert.ok(rude.r.z > 100, 'straight through');
});

test('ramps and lava jets throw the raft over rocks, and farting in mid-air glides further', () => {
  const rock = () => block({ x: 0, z: 98, hx: 12, top: 1.7, kind: 'rock' }), fly = (fart) => { const q = trick('volcano', { ramps: [{ x: 0, z: 88, hw: 3 }], obstacles: [rock()] }, 80); q.me.push = 1; q.go(0.6); q.me.fart = fart; q.go(3, () => { if (q.r.h > 0.1) q.far = q.r.z; }); assert.ok(q.seen.launch && !q.seen.crash, 'cleared it'); return q.far; };
  const plain = fly(false), glide = fly(true); assert.ok(glide > plain + 4, `glide ${glide.toFixed(0)} vs ${plain.toFixed(0)}`);
  const jet = { x: 0, z: 90, r: 2.7, per: 3, ph: 0 }; assert.equal(jetState(jet, 0.5), 0); assert.ok(jetState(jet, 1.8) > 0 && jetState(jet, 1.8) < 1, 'warns first'); assert.equal(jetState(jet, 2.6), 2);
  const up = trick('volcano', { jets: [jet] }, 90); up.r.vz = 0; assert.ok(up.go(0.6, null, 2.3) > 2, 'erupts'); assert.equal(up.seen.launch, 1);
});

test('a raft flies off a waterfall, lands, and cannot climb back up', () => {
  const y = (z) => -7 * Math.min(1, Math.max(0, (z - 100) / 3.6)), q = trick('niagara', { y, falls: [[100, 7]] }, 92); q.me.push = 1; assert.ok(q.go(2.5) > 3, 'airborne'); assert.equal(q.seen.land, 1); assert.equal(q.r.h, 0);
  q.me.ang = Math.PI; q.me.fart = true; q.go(8, () => { q.me.gas = 100; }, 3); assert.ok(q.r.z > 99, `climbed to ${q.r.z.toFixed(1)}`);
});

test('fans push sideways, and the flush always moves you on', () => {
  const fans = [{ x: -14, z: 90, s: 1, pow: 12, len: 26, per: 4, ph: 0.2 }], q = trick('niagara', { fans }, 80); q.me.push = 1; assert.ok(windAt(q.r.river, 0.2, 90) > 5); q.go(1.8); assert.ok(q.r.x > 1.5, `blown ${q.r.x.toFixed(1)} m`);
  const w = trick('flush', { wave: (t) => 60 + t * 8, obstacles: [block({ x: 0, z: 85, hx: 13, top: 2.3, kind: 'plunger' })] }, 81); w.r.vz = 0; let low = 100; w.go(8, () => { low = Math.min(low, w.me.gas); }); assert.ok(w.seen.flush >= 1); assert.ok(w.r.z > 100, `stuck at ${w.r.z.toFixed(0)}`); assert.ok(low < 80, 'takes some gas');
});

test('on-screen raft matches the server at 0, 80 and 200 ms ping', () => {
  for (const id of RAFT_IDS) for (const ping of [0, 0.08, 0.2]) for (const seed of [3, 77]) {
    const L = buildLevel(id, seed), L2 = buildLevel(id, seed), S = new RaftSim(L.river, 0, 1); S.addCrew(1); S.frozen = false; const P = new RaftPilot(L2.river, 0, [1, 0, 0, 0], 1, 100), me = S.crew[0];
    const toServer = [], toClient = [], broke = [], truth = new Map(), brain = { gas: 100 }; const all = []; let snap = null, worst = 0, sum = 0, high = 0, n = 0, reacts = 0;
    for (let i = 0; i < 60 * 40; i++) { // i counts 60 Hz steps; the server ticks every second one
      const now = 100 + i * STEP; while (toServer[0]?.at <= now) { const q = toServer.shift(); me.ang = q.ang; me.push = q.push; me.fart = q.fart; }
      S.step(STEP, now - 100, [S]); for (const e of S.events) if (e.type === 'smash') broke.push({ at: now + ping / 2, i: e.i, t: now - 100 }); S.events.length = 0; while (broke[0]?.at <= now) { const b = broke.shift(), o = L2.river.obstacles[b.i]; o.gone = Math.min(o.gone ?? 1e9, b.t); o.sure = true; } truth.set(i, { x: S.x, z: S.z, y: S.river.y(S.z) + S.h });
      if (i % 2) toClient.push({ at: now + ping / 2, s: { time: now, rafts: [{ x: S.x, z: S.z, yaw: S.yaw, vx: S.vx, vz: S.vz, w: S.w, sync: S.sync, boost: S.boost, dizzy: S.dizzy, h: S.h, vy: S.vy }], players: new Map([[1, { gas: Math.round(me.gas), cp: Math.round(me.clench * 100), flags: me.on ? FLAG.TURBO : 0, stink: 0, yaw: me.ang }]]) } });
      while (toClient[0]?.at <= now) snap = toClient.shift().s;
      if (snap) raftBrain({ ...P.sim, river: L2.river }, brain, now - 100, 2, () => 0.5); const ang = Math.round((brain.ang || 0) / (Math.PI / 4)) * Math.PI / 4, fart = !!brain.fart && P.me.gas > 4;
      P.input(now + ping / 2 - STEP, ang, 1, fart); toServer.push({ at: now + ping / 2, ang, push: 1, fart });
      const was = P.me.on, v = P.update(snap, 0, now, ping / 2, [], STEP); if (fart && !was && P.me.on) reacts++;
      const T = truth.get(i - 1); if (v && i > 60) { const ahead = i - 1 + Math.round(ping / 2 / STEP); P.hist ||= []; P.hist.push([ahead, v.x, v.z, L2.river.y(v.z) + v.h]); void T; }
    }
    for (const [k, x, z, y] of P.hist) { const T = truth.get(k); if (!T) continue; const d = Math.hypot(T.x - x, T.z - z); high += Math.abs(T.y - y); worst = Math.max(worst, d); all.push(d); sum += d; n++; }
    all.sort((a, b) => a - b); const p99 = all[Math.floor(all.length * 0.99)];
    console.log(`  ${id} ping ${ping * 1000} ms seed ${seed}: drawn within ${(sum / n).toFixed(2)} m on average (height ${(high / n).toFixed(2)} m), 99% within ${p99.toFixed(2)} m, worst ${worst.toFixed(2)} m, ${reacts} toots felt on the same frame`);
    assert.ok(sum / n < 0.35, `average error ${sum / n}`); assert.ok(p99 < 2, `1 frame in 100 is off by ${p99}`); if (ping < 0.1) assert.ok(worst < 3.5, `worst error ${worst}`); // at 200 ms a spinning brush can still surprise the prediction for a moment assert.ok(reacts > 5, 'toots are not predicted');
  }
});
