// Talks to a real server process over real WebSockets.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import { decodeSnapshot, encodeState, encodeRaftInput } from '../shared/protocol.js';
import { PlayerSim, World } from '../shared/physics.js';
import { buildLevel, RAFT_IDS } from '../shared/levels/index.js';

const PORT = 34000 + Math.floor(Math.random() * 2000); let proc, log = '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
before(async () => {
  proc = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'pipe'] });
  proc.stdout.on('data', (d) => { log += d; }); proc.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 60 && !log.includes('is live'); i++) await sleep(100); assert.ok(log.includes('is live'), log);
});
after(() => proc.kill());

class Client {
  static async open(name, token = `t-${name}`, port = PORT) { const c = new Client(); c.got = []; c.snaps = []; c.ws = new WebSocket(`ws://localhost:${port}/ws`); c.ws.binaryType = 'arraybuffer'; c.ws.on('message', (d, bin) => { if (bin) c.snaps.push(decodeSnapshot(new DataView(d))); else { const m = JSON.parse(d.toString()); c.got.push(m); if (m.t === 'level' && m.phase === 'intro' && !c.slow) c.send({ t: 'loaded', round: m.round }); } }); await new Promise((r) => c.ws.on('open', r)); c.send({ t: 'hello', name, cos: {}, token }); return c; }
  send(m) { this.ws.send(JSON.stringify(m)); }
  async wait(t, ok = () => true, ms = 4000) { for (let i = 0; i < ms / 20; i++) { const m = this.got.findLast((q) => q.t === t && ok(q)); if (m) return m; await sleep(20); } throw new Error(`no "${t}" arrived; saw ${[...new Set(this.got.map((m) => m.t))]}`); }
}

test('create, join by code, see each other move, chat, ready, kick', async () => {
  const a = await Client.open('Ann'), b = await Client.open('Bob <b>x</b>'); a.send({ t: 'create' }); const { code, n } = await a.wait('joined'); assert.match(code, /^[A-Z]{4}$/);
  b.send({ t: 'join', code: code.toLowerCase() }); const jb = await b.wait('joined'); const room = await a.wait('room', (r) => r.players.filter((p) => !p.bot).length === 2); assert.equal(room.host, n); assert.ok(!room.players.some((p) => p.name.includes('<')), 'markup is stripped from names');
  const lv = await b.wait('level'), L = buildLevel('lobby', 1), sim = new PlayerSim(new World(L), jb.n), sp = L.spawns[lv.spawn]; sim.spawn(sp.x, sp.y, sp.z, sp.yaw); sim.x += 2; const w = sim.toWire();
  for (let i = 0; i < 6; i++) { b.ws.send(encodeState(w)); await sleep(40); } const seen = a.snaps.at(-1).players.get(jb.n); assert.ok(seen, 'Ann receives Bob'); assert.ok(Math.abs(seen.x - w.x) < 0.05);
  b.send({ t: 'chat', m: '  hello  ' }); assert.equal((await a.wait('chat')).m, 'hello'); b.send({ t: 'ready', v: true }); await a.wait('room', (r) => r.players.find((p) => p.n === jb.n)?.ready);
  b.send({ t: 'set', s: { rounds: 9 } }); b.send({ t: 'kick', n }); b.send({ t: 'start' }); await sleep(150); assert.equal(a.got.findLast((m) => m.t === 'room').settings.rounds, 5, 'guests cannot change settings'); assert.equal(a.got.findLast((m) => m.t === 'room').phase, 'lobby', 'one person cannot start it for everybody');
  a.send({ t: 'kick', n: jb.n }); await b.wait('kicked'); await a.wait('room', (r) => !r.players.some((p) => p.n === jb.n)); a.ws.close(); b.ws.close();
});

test('a dropped player gets the same seat back mid-show', async () => {
  const a = await Client.open('Host'), b = await Client.open('Drop', 'same-token'); a.send({ t: 'create' }); const { code } = await a.wait('joined'); b.send({ t: 'join', code }); const j1 = await b.wait('joined');
  for (const c of [a, b]) c.send({ t: 'ready', v: true }); await b.wait('level', (m) => m.phase === 'intro', 9000); b.ws.terminate(); await sleep(200); const b2 = await Client.open('Drop', 'same-token'); b2.send({ t: 'join', code }); const j2 = await b2.wait('joined'); assert.equal(j2.n, j1.n); assert.equal(j2.back, true); a.send({ t: 'endshow' }); await b2.wait('level', (m) => m.id === 'lobby'); a.ws.close(); b2.ws.close();
});

test('nothing starts until everybody is ready, and everybody sees the same countdown', async () => {
  const a = await Client.open('Eager'), b = await Client.open('Snack break'); a.send({ t: 'create' }); const { code, n } = await a.wait('joined'); b.send({ t: 'join', code }); const jb = await b.wait('joined');
  const room = () => a.got.findLast((m) => m.t === 'room'); a.send({ t: 'set', s: { levels: ['river'], rounds: 1, bots: 2 } }); a.send({ t: 'ready', v: true }); a.send({ t: 'start' }); await a.wait('room', (r) => r.players.find((p) => p.n === n)?.ready); await sleep(5600);
  assert.equal(room().phase, 'lobby', 'the host alone cannot start it'); assert.equal(room().startAt, 0); assert.equal(room().waitEnd, 0, 'a private room waits for as long as it takes');
  b.send({ t: 'ready', v: true }); const on = await b.wait('room', (r) => r.startAt > 0); assert.equal(on.startAt, (await a.wait('room', (r) => r.startAt > 0)).startAt);
  b.send({ t: 'ready', v: false }); await a.wait('room', (r) => !r.startAt); await sleep(5300); assert.equal(room().phase, 'lobby', 'changing your mind stops the countdown');
  b.send({ t: 'ready', v: true }); await a.wait('room', (r) => r.startAt > 0); const c = await Client.open('Just arrived'); c.slow = true; c.send({ t: 'join', code }); const jc = await c.wait('joined'); await a.wait('room', (r) => r.players.length >= 3 && !r.startAt, 2000);
  c.send({ t: 'ready', v: true }); const lv = await a.wait('level', (m) => m.phase === 'intro', 9000); assert.deepEqual(lv.wait, [], 'nobody is nagged while the intro is still running');
  const held = await a.wait('go', (m) => m.wait.length > 0, 12000); assert.deepEqual(held.wait, [jc.n], 'only the slow loader is named'); assert.ok(held.go > lv.go + 0.5, 'the round is held back for them');
  c.send({ t: 'loaded', round: lv.round }); await a.wait('go', (m) => !m.wait.length); await c.wait('room', (r) => r.phase === 'play', 9000); for (const q of [a, b, c]) q.ws.close();
});

test('quick play shares one public room, bad codes and garbage are handled', async () => {
  const a = await Client.open('Q1'), b = await Client.open('Q2'); a.send({ t: 'quick' }); const ja = await a.wait('joined'); b.send({ t: 'quick' }); assert.equal((await b.wait('joined')).code, ja.code);
  const list = await (await fetch(`http://localhost:${PORT}/api/rooms`)).json(); assert.ok(list.some((r) => r.code === ja.code && r.humans === 2));
  const c = await Client.open('C'); c.send({ t: 'join', code: 'ZZZZ' }); assert.equal((await c.wait('err')).code, 'noroom');
  c.ws.send('{{{'); c.ws.send('null'); c.ws.send('[]'); c.ws.send('{"t":"__proto__"}'); c.ws.send('{"t":"set","s":5}'); c.ws.send(Buffer.from([1])); c.ws.send(Buffer.alloc(60, 255)); a.ws.send(Buffer.from([1])); a.ws.send(Buffer.alloc(60, 255)); a.send({ t: 'blast', x: 'NaN', y: null, z: {} }); a.send({ t: 'pick', i: 1e9 }); a.send({ t: 'door', i: -1 }); await sleep(200);
  assert.equal((await (await fetch(`http://localhost:${PORT}/healthz`)).json()).ok, true); assert.doesNotMatch(log, /crashed|error/i, log); assert.equal((await fetch(`http://localhost:${PORT}/..%2f..%2fpackage.json`)).headers.get('content-type')?.includes('json'), false, 'no path traversal'); for (const x of [a, b, c]) x.ws.close();
});

test('Raft Cup is its own queue and only plays raft courses', async () => {
  const a = await Client.open('R1'), b = await Client.open('R2'), m = await Client.open('M'); a.send({ t: 'quick', cup: true }); const ja = await a.wait('joined'); b.send({ t: 'quick', cup: true }); assert.equal((await b.wait('joined')).code, ja.code, 'rafters meet each other');
  m.send({ t: 'quick' }); assert.notEqual((await m.wait('joined')).code, ja.code, 'mixed shows are separate'); const r = await a.wait('room'); assert.deepEqual([...r.settings.levels].sort(), [...RAFT_IDS].sort());
  for (const c of [a, b]) c.send({ t: 'ready', v: true }); const lv = await a.wait('level', (q) => q.phase === 'intro', 9000); assert.ok(RAFT_IDS.includes(lv.id), lv.id); assert.deepEqual(lv.broke, []); for (const c of [a, b, m]) c.ws.close();
});

test('two friends share a raft and both of them steer it', async () => {
  const a = await Client.open('Port'), b = await Client.open('Starboard'); a.send({ t: 'create' }); const { code } = await a.wait('joined'); b.send({ t: 'join', code }); await b.wait('joined');
  a.send({ t: 'set', s: { levels: ['river'], rounds: 1, bots: 0 } }); await a.wait('room', (r) => r.settings.bots === 0 && r.players.length === 2); b.send({ t: 'ready', v: true }); a.send({ t: 'ready', v: true });
  const lv = await a.wait('level', (m) => m.id === 'river', 9000); assert.equal(lv.rafts.length, 1, 'same boat'); assert.equal(lv.rafts[0].filter(Boolean).length, 2); await a.wait('room', (r) => r.phase === 'play', 14000);
  const c = buildLevel('river', lv.seed).river.center, off = () => { const r = a.snaps.at(-1).rafts[0]; return r.x - c(r.z); }, vx = () => a.snaps.at(-1).rafts[0].vx;
  const hold = async (who, ang, fart, ms) => { for (let i = 0; i < ms / 50; i++) { for (const w of who) w.ws.send(encodeRaftInput(ang, 1, fart)); await sleep(50); } for (const w of who) w.ws.send(encodeRaftInput(0, 0, false)); };
  const x0 = off(); await hold([a], Math.PI / 2, true, 500); assert.ok(off() - x0 > 1, `Port pushes one way: ${(off() - x0).toFixed(1)}`); await sleep(1000);
  const x1 = off(); await hold([b], -Math.PI / 2, true, 600); assert.ok(off() - x1 < -1, `Starboard pushes the other way: ${(off() - x1).toFixed(1)}`); await sleep(1100);
  await hold([a, b], 0, true, 500); await a.wait('raft', (m) => m.e === 'sync'); assert.ok(Math.abs(vx()) < 12);
  a.ws.send(Buffer.from([2, 0, 0, 0, 0, 1])); a.ws.send(Buffer.from([2, 127, 192, 0, 0, 1, 255])); await sleep(120); assert.ok(Number.isFinite(off()), 'bad raft packets are ignored'); a.ws.close(); b.ws.close();
});

test('a full server gives up empty rooms first, and never a room with someone in it', async () => {
  const port = PORT + 2001, p = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: String(port), MAX_ROOMS: '2' }, stdio: ['ignore', 'pipe', 'inherit'] }); let up = ''; p.stdout.on('data', (d) => { up += d; }); for (let i = 0; i < 60 && !up.includes('is live'); i++) await sleep(100);
  try {
    const [a, b, c] = await Promise.all(['A', 'B', 'C'].map((n) => Client.open(n, n, port))); a.send({ t: 'create' }); const { code } = await a.wait('joined'); b.send({ t: 'create' }); await b.wait('joined');
    c.send({ t: 'create' }); assert.match((await c.wait('err')).m, /full/); b.ws.close(); await sleep(150); c.send({ t: 'create' }); await c.wait('joined');
    const d = await Client.open('D', 'D', port); d.send({ t: 'join', code }); assert.equal((await d.wait('joined')).code, code, 'the busy room is still there'); for (const q of [a, c, d]) q.ws.close();
  } finally { p.kill(); }
});
