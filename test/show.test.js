// Runs whole shows on the real Room class with a fake clock, so every mode, level and scoring path is exercised.
import test from 'node:test';
import assert from 'node:assert/strict';

let clock = 1000; performance.now = () => clock * 1000;
const { Room } = await import('../server/room.js');
const { LEVELS, LEVEL_IDS, RAFT_IDS } = await import('../shared/levels/index.js');
const { DEFAULT_SETTINGS } = await import('../shared/constants.js');
const { Bot } = await import('../server/bots.js');

/** A pretend browser: records messages and, if `plays`, is driven by a bot brain through the same path as a real client. */
class FakeClient {
  constructor(plays = true) { this.readyState = 1; this.bufferedAmount = 0; this.got = []; this.bytes = 0; this.plays = plays; }
  send(m) { if (typeof m === 'string') { const j = JSON.parse(m); this.got.push(j); if (j.t === 'level') this.level = j; } else this.bytes += m.byteLength; }
  types(t) { return this.got.filter((m) => m.t === t); }
  drive(room, p) {
    const T = room.lastTick - room.go; if (room.phase === 'intro') room.loaded(p, room.round);
    if (!this.plays || room.level.type === 'raft' || !p.alive || p.spectator || p.finished || !['intro', 'play'].includes(room.phase)) return;
    if (this.for !== room.level) { this.for = room.level; this.bot = new Bot(room, p); this.bot.sim.spawn(p.w.x, p.w.y, p.w.z, p.w.yaw); }
    if (room.phase === 'intro') room.loaded(p, room.round); const s = this.bot.sim; this.bot.step(T, []);
    for (const e of s.events) { if (e.type === 'tile') room.tile(e.i); if (e.type === 'door') room.door(p, e.i); if (e.type === 'blast') room.blast(p, s.x, s.y, s.z); } s.events.length = 0;
    room.onState(p, s.toWire());
  }
}
function run(settings, humans = 2, maxSec = 2400) {
  const room = new Room('TEST', { ...DEFAULT_SETTINGS, ...settings }); room.fitBots();
  const cl = []; for (let i = 0; i < humans; i++) { const ws = new FakeClient(); cl.push(ws); ws.p = room.addHuman(ws, `Human ${i}`, {}, `tok${i}`); assert.ok(ws.p); }
  room.start(); const t0 = clock, seen = new Set(), len = {}; let began = 0, last = '';
  while (clock - t0 < maxSec) {
    clock += 1 / 60; room.tick(clock); for (const ws of cl) ws.drive(room, ws.p);
    const k = room.phase; if (k !== last) { if (k === 'play') began = clock; if (last === 'play') len[`${room.round}:${room.level.id}`] = Math.round(clock - began); last = k; } seen.add(k);
    if (k === 'lobby') break;
  }
  return { room, cl, seen, len, took: clock - t0 };
}

for (const L of LEVELS) test(`one round of ${L.name}`, () => {
  const { room, cl, seen, len } = run({ rounds: 1, bots: 8, levels: [L.id] });
  const end = cl[0].types('roundEnd')[0]; assert.ok(end, 'round ended');
  console.log(`  ${L.id}: ${JSON.stringify(len)}s  finish ${cl[0].types('finish').length} out ${cl[0].types('out').length}  goals ${JSON.stringify(cl[0].types('goal').at(-1)?.goals || [])}  top ${end.rows[0].note} ${end.rows[0].pts}  last ${end.rows.at(-1).note} ${end.rows.at(-1).pts}`);
  for (const p of ['intro', 'play', 'outro', 'results', 'podium', 'lobby']) assert.ok(seen.has(p), `saw ${p}`);
  assert.equal(end.rows.length, 10); assert.equal(new Set(end.rows.map((r) => r.n)).size, 10); assert.ok(end.rows.every((r) => Number.isFinite(r.pts)));
  assert.equal(cl[0].types('podium').length, 1); assert.equal(room.phase, 'lobby'); assert.equal(cl[0].types('err').length, 0);
});

test('five-round party show uses different levels and ends on a final', () => {
  const { cl, len, took } = run({ rounds: 5, bots: 10, mode: 'party' }); const lv = [...new Set(cl[0].types('level').filter((m) => m.id !== 'lobby').map((m) => m.id))];
  console.log(`  ${JSON.stringify(len)} total ${took.toFixed(0)}s, ${(cl[0].bytes / took / 1024).toFixed(1)} KB/s down`);
  assert.equal(cl[0].types('roundEnd').length, 5); assert.equal(lv.length, 5); assert.equal(lv.at(-1), 'throne');
  const rows = cl[0].types('podium')[0].rows; for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].total >= rows[i].total);
});

test('a whole Raft Cup: every round a different raft course, party and knockout', () => {
  const { cl, len, took } = run({ rounds: RAFT_IDS.length, bots: 10, mode: 'party', levels: RAFT_IDS }); const lv = cl[0].types('level').filter((m) => m.id !== 'lobby').map((m) => m.id);
  console.log(`  ${JSON.stringify(len)} total ${took.toFixed(0)}s`); assert.deepEqual([...new Set(lv)].sort(), [...RAFT_IDS].sort(), 'all of them, none twice'); assert.equal(cl[0].types('roundEnd').length, RAFT_IDS.length); assert.equal(cl[0].types('podium').length, 1);
  const ko = run({ rounds: 4, bots: 10, mode: 'knockout', levels: RAFT_IDS }).cl[0]; assert.equal(ko.types('podium').length, 1); console.log(`  knockout survivors ${ko.types('roundEnd').map((e) => e.rows.filter((r) => !r.out).length).join(' ')}`);
});

test('someone joining late sees the ice that is already smashed', () => {
  const room = new Room('ICE', { ...DEFAULT_SETTINGS, bots: 7, rounds: 1, levels: ['fjord'] }); const a = new FakeClient(); room.addHuman(a, 'A', {}, 'a'); room.start();
  for (let i = 0; i < 60 * 60 && !a.types('raft').some((m) => m.e === 'smash'); i++) { clock += 1 / 60; room.tick(clock); }
  const hit = a.types('raft').filter((m) => m.e === 'smash').map((m) => m.i); assert.ok(hit.length, 'nobody smashed any ice'); const b = new FakeClient(); room.addHuman(b, 'B', {}, 'b');
  for (const i of hit) assert.ok(b.level.broke.includes(i), `ice ${i}`);
});

test('knockout shrinks the field to one winner', () => {
  for (let k = 0; k < 3; k++) {
    const { cl, len } = run({ rounds: 5, bots: 14, maxPlayers: 16, mode: 'knockout' }); const ends = cl[0].types('roundEnd'); let prev = 99;
    console.log(`  ${JSON.stringify(len)} survivors ${ends.map((e) => e.rows.filter((r) => !r.out).length).join(' ')}`);
    for (const e of ends) { const live = e.rows.filter((r) => !r.out).length; assert.ok(live < prev && live >= 1); prev = live; }
    assert.equal(prev, 1);
  }
});

test('a public room gives stragglers 45 seconds, then they sit out round one only', () => {
  const room = new Room('PUB', { ...DEFAULT_SETTINGS, bots: 4, rounds: 2, public: true, levels: ['river', 'swamp'] }, { auto: true }); room.auto = true; room.fitBots(); const a = new FakeClient(false), b = new FakeClient(false), pa = room.addHuman(a, 'Keen', {}, 'a'), pb = room.addHuman(b, 'Away', {}, 'b');
  const run = (sec, stop = () => false) => { for (let i = 0; i < sec * 60 && !stop(); i++) { clock += 1 / 60; room.tick(clock); if (room.phase === 'intro') for (const p of [pa, pb]) room.loaded(p, room.round); } };
  run(60); assert.equal(room.phase, 'lobby', 'nobody ready, nobody waiting'); room.setReady(pa, true); run(40); assert.equal(room.phase, 'lobby'); run(6); assert.equal(room.phase, 'intro'); assert.equal(pa.spectator, false); assert.equal(pb.spectator, true, 'missed round one');
  run(400, () => room.round === 2); assert.equal(pb.spectator, false, 'in for round two'); run(500, () => room.phase === 'lobby'); assert.equal(room.phase, 'lobby'); assert.ok(!pa.ready && !pb.ready, 'everybody readies up again'); run(10); assert.equal(room.phase, 'lobby');
});

test('somebody who never finishes loading cannot hold the game up for ever', () => {
  const room = new Room('SLOW', { ...DEFAULT_SETTINGS, bots: 2, rounds: 1, levels: ['river'] }); room.fitBots(); const a = new FakeClient(false), pa = room.addHuman(a, 'A', {}, 'a'); room.addHuman(new FakeClient(false), 'Stuck', {}, 'b'); room.start(); room.loaded(pa, 1); const t0 = clock; let saw = 0;
  while (room.phase === 'intro' && clock - t0 < 60) { clock += 1 / 60; room.tick(clock); const T = room.lastTick - room.go; assert.ok(T >= saw - 20); saw = T; } assert.equal(room.phase, 'play'); assert.ok(clock - t0 > 10 && clock - t0 < 30, `${(clock - t0).toFixed(1)}s`);
});

test('joining, reconnecting, host handover and room limits', () => {
  const room = new Room('ABCD', { ...DEFAULT_SETTINGS, bots: 5, maxPlayers: 4 }); room.fitBots(); assert.equal(room.players.size, 4);
  const ws = Array.from({ length: 5 }, () => new FakeClient(false)), p = ws.map((w, i) => room.addHuman(w, `P${i}`, {}, `t${i}`));
  assert.ok(p[3]); assert.equal(p[4], null, 'fifth human is refused'); assert.equal(room.players.size, 4, 'bots gave up their seats');
  assert.equal(room.hostN, p[0].n); room.configure({ rounds: 999, bots: -4, mode: 'nonsense', levels: ['river', 'hax'] }); assert.equal(room.settings.rounds, 10); assert.equal(room.settings.bots, 0); assert.equal(room.settings.mode, 'party'); assert.deepEqual(room.settings.levels, ['river']);
  room.start(); room.leave(p[0], false); assert.equal(room.hostN, p[1].n, 'host moved on'); const w2 = new FakeClient(false), b = room.addHuman(w2, 'P0', {}, 't0'); assert.equal(b.n, p[0].n, 'same seat after reconnect'); assert.equal(w2.types('joined')[0].back, true);
  for (const q of [p[1], p[2], p[3], b]) room.leave(q, true); clock += 60; room.lastTick = clock; room.tick(clock); assert.equal(room.dead, true, 'empty room is cleaned up');
});

test('joining mid-round means spectating, then playing the next round', () => {
  const room = new Room('LATE', { ...DEFAULT_SETTINGS, bots: 5, rounds: 2, levels: ['gauntlet', 'tag'] }); const a = new FakeClient(), pa = room.addHuman(a, 'A', {}, 'a'); room.start();
  room.loaded(pa, 1); for (let i = 0; i < 700; i++) { clock += 1 / 60; room.tick(clock); }
  assert.equal(room.phase, 'play'); const b = new FakeClient(), pb = room.addHuman(b, 'B', {}, 'b'); assert.equal(pb.spectator, true); assert.equal(b.level.play, false);
  for (let i = 0; i < 60 * 400 && room.round < 2; i++) { clock += 1 / 60; room.tick(clock); a.drive(room, pa); } assert.equal(room.round, 2); assert.equal(pb.spectator, false); assert.equal(b.level.play, true);
  assert.ok(LEVEL_IDS.length >= 10);
});
