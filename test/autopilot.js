// Dev helper: lets a bot brain drive the local player inside the real browser client.
// In the console of `npm run dev`:  (await import('/@fs/<repo path>/test/autopilot.js')).autopilot()
import { Bot } from '../server/bots.js';
import { raftBrain } from '../shared/raft.js';

export function autopilot(skill = 2) {
  const { game, net } = window.__game, load = game.load.bind(game);
  const attach = () => {
    const sim = game.sim; if (!sim) return;
    const room = { get level() { return game.level; }, get world() { return game.world; }, get bombs() { return game.bombs; }, get tiles() { return game.tiles; }, get ball() { return game.ball; }, phase: 'play', settings: { botSkill: skill }, lockedSeen: new Set(), list: [...game.players.values()].map((p) => ({ ...p, spectator: p.spec })), emote() {} };
    const bot = new Bot(room, { n: game.n, team: game.team }); bot.sim = sim; const step = sim.step.bind(sim);
    sim.step = (inp, t, others) => { const mine = sim.step; sim.step = step; bot.step(t, others); sim.step = mine; for (const e of sim.events) if (e.type === 'door' && !game.level.doors[e.i].real) bot.known.add(game.level.doors[e.i]); };
  };
  game.load = (m) => { load(m); attach(); }; attach();
  // Rafts are driven with real key presses, like a person: 8 directions, 200 ms reactions, tap-and-rest farting.
  // (It used to call the network directly, which hid the fact that the keyboard did nothing on rafts.)
  const held = new Set(), key = (code, on) => { if (held.has(code) === on) return; on ? held.add(code) : held.delete(code); document.body.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, bubbles: true, cancelable: true })); };
  const queue = [], brain = { gas: 100, fart: false }, stats = window.__raft = { crashes: 0, pops: 0, syncs: 0, maxFix: 0 }; let want = null;
  const onRaft = net.h.raft; net.h.raft = (m) => { if (m.r === game.myRaft) { if (m.e === 'crash') stats.crashes++; if (m.e === 'sync') stats.syncs++; } onRaft(m); };
  setInterval(() => {
    const r = game.rafts[game.myRaft], P = game.pilot; if (!P?.seen || game.simT < 0 || game.raftPlace) { for (const c of [...held]) key(c, false); return; }
    raftBrain({ x: r.x, z: r.z, vx: r.vx, vz: r.vz, stall: P.sim.stall, river: game.level.river }, brain, game.simT, skill, () => 0.5);
    const a = Math.round((brain.ang - game.camYaw) / (Math.PI / 4)) * Math.PI / 4; queue.push({ at: performance.now() + 200, y: Math.round(Math.cos(a)), x: -Math.round(Math.sin(a)), fart: brain.fart });
    while (queue[0]?.at <= performance.now()) want = queue.shift(); if (!want) return;
    key('KeyW', want.y > 0); key('KeyS', want.y < 0); key('KeyD', want.x > 0); key('KeyA', want.x < 0);
    const me = P.me, on = held.has('Space') ? want.fart && me.gas > 3 : want.fart && me.gas > 25 && me.clench > 0.8; if (on && !held.has('Space')) stats.pops++; key('Space', on); stats.maxFix = Math.max(stats.maxFix, Math.hypot(P.off.x, P.off.z)); stats.z = Math.round(r.z); stats.place = game.rank;
  }, 60);
}
