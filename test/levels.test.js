// Bots play every level with no browser involved: proves each course can actually be completed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLevel, LEVELS, RAFT_IDS } from '../shared/levels/index.js';
import { World, PlayerSim } from '../shared/physics.js';
import { RaftSim, raftBrain } from '../shared/raft.js';
import { progressOf, inFinish } from '../shared/levels/builder.js';
import { STEP, ST } from '../shared/constants.js';
import { Bot } from '../server/bots.js';

export function runRace(id, seed, count = 8, skill = 2) {
  const level = buildLevel(id, seed), world = new World(level);
  for (const q of level.tiles || []) world.pieces[q.piece].gone = false; const broken = new Map();
  const room = { level, world, settings: { botSkill: skill }, phase: 'play', tiles: broken, bombs: new Set(), lockedSeen: new Set(), emote() {} };
  const bots = Array.from({ length: count }, (_, i) => { const b = new Bot(room, { n: i + 1, team: 0 }), s = level.spawns[i]; b.sim.spawn(s.x, s.y, s.z, s.yaw); b.respawns = 0; b.best = 0; return b; });
  for (let t = 0; t < level.time; t += STEP) {
    world.update(t); for (const [i, at] of broken) if (t >= at) world.pieces[level.tiles[i].piece].gone = true;
    const bodies = bots.filter((b) => !b.done && b.sim.state !== ST.OUT).map((b) => ({ n: b.sim.n, x: b.sim.x, y: b.sim.y, z: b.sim.z, vx: b.sim.vx, vy: b.sim.vy, vz: b.sim.vz, yaw: b.sim.yaw, state: b.sim.state, flags: b.sim.flags() }));
    for (const b of bots) {
      if (b.done || b.sim.state === ST.OUT) continue;
      b.step(t, bodies);
      for (const e of b.sim.events) {
        if (e.type === 'respawn') b.respawns++;
        if (e.type === 'tile' && !level.tiles[e.i].real && !broken.has(e.i)) broken.set(e.i, t + (level.tileDelay ?? 0.55));
        if (e.type === 'door') { const d = level.doors[e.i]; if (d.real) { d.open = true; world.pieces[d.piece].gone = true; } else b.known.add(d); }
      }
      b.sim.events.length = 0;
      assert.ok(Number.isFinite(b.sim.x + b.sim.y + b.sim.z), 'position became NaN');
      b.best = Math.max(b.best, progressOf(level, b.sim.x, b.sim.y, b.sim.z));
      if (inFinish(level, b.sim.x, b.sim.y, b.sim.z)) b.done = t;
    }
  }
  return bots;
}

for (const L of LEVELS.filter((l) => l.type === 'race')) {
  test(`${L.name} can be finished`, () => {
    for (const seed of [3, 77, 4242]) {
      const bots = runRace(L.id, seed), done = bots.filter((b) => b.done);
      console.log(`  ${L.id} seed ${seed}: ${done.length}/8 finished  times ${done.map((b) => b.done.toFixed(0)).sort((a, b) => a - b).join(' ')}  respawns ${bots.map((b) => b.respawns).join(' ')}  best ${bots.map((b) => (b.best * 100) | 0).join(' ')}`);
      assert.ok(done.length >= (L.hard ? 1 : 2), `only ${done.length} bots finished seed ${seed}`);
    }
  });
}

for (const id of RAFT_IDS) test(`${LEVELS.find((l) => l.id === id).name} can be finished by raft`, () => {
  for (const seed of [3, 77, 4242, 90210]) for (const crew of [1, 2, 4]) {
    const level = buildLevel(id, seed), r = new RaftSim(level.river, 0, 1), ev = {};
    for (let i = 0; i < crew; i++) r.addCrew(i + 1);
    r.frozen = false; let done = 0;
    for (let t = 0; t < level.time && !done; t += STEP) {
      for (const m of r.crew) raftBrain(r, m, t, 1, Math.random);
      r.step(STEP, t, [r]); for (const e of r.events) ev[e.type] = (ev[e.type] || 0) + 1; r.events.length = 0;
      assert.ok(Number.isFinite(r.x + r.z + r.h + r.yaw), 'raft left reality');
      if (r.z > level.river.finish) done = t;
    }
    console.log(`  ${id} seed ${seed} crew ${crew}: ${done ? done.toFixed(0) + 's' : 'DNF at ' + r.z.toFixed(0)} ${JSON.stringify(ev)}`);
    assert.ok(done, 'raft never arrived');
  }
});
