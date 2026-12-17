// One room = one party. Owns the show state machine, bots, rafts, ball, bombs and scoring.
import {
  STEP, TICK_HZ, PHASE, INTRO_TIME, COUNTDOWN, READY_TIME, PUBLIC_WAIT, LOAD_WAIT, OUTRO_TIME, RESULTS_TIME, PODIUM_TIME, DEFAULT_SETTINGS, MAX_PLAYERS,
  ST, FLAG, MOVE, TEAMS, BOT_NAMES, EMOTES,
} from '../shared/constants.js';
import { World, BallSim, wireToWorld } from '../shared/physics.js';
import { RaftSim, raftBrain, raftMate } from '../shared/raft.js';
import { buildLevel, LEVELS, LEVEL_IDS } from '../shared/levels/index.js';
import { progressOf, inFinish } from '../shared/levels/builder.js';
import { encodeSnapshot } from '../shared/protocol.js';
import { cleanCos, randomCos } from '../shared/cosmetics.js';
import { Bot } from './bots.js';

export const now = () => performance.now() / 1000;
const DT = 1 / TICK_HZ;
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const PLACE_PTS = [100, 80, 66, 56, 50, 46, 42, 38, 35, 32, 29, 26, 24, 22, 20, 18];

export class Room {
  constructor(code, opts = {}) {
    this.code = code; this.players = new Map(); this.hostN = 0; this.nextN = 1;
    this.settings = { ...DEFAULT_SETTINGS, ...opts };
    this.auto = !!opts.auto; this.startAt = 0; this.waitEnd = 0; this.loading = new Set(); this.held = false;
    this.phase = PHASE.LOBBY; this.phaseEnd = Infinity; this.round = 0; this.emptySince = now(); this.dead = false;
    this.lastTick = now(); this.rankT = 0; this.gameId = 0;
    this.loadLobby();
  }

  // ---- membership ---------------------------------------------------------------------------
  get list() { return [...this.players.values()]; }
  get humans() { return this.list.filter((p) => !p.bot); }
  get online() { return this.list.filter((p) => !p.bot && p.ws); }
  freeN() { for (let i = 1; i < 250; i++) if (!this.players.has(i)) return i; return 250; }

  addHuman(conn, name, cos, token) {
    const back = this.humans.find((p) => p.token === token && !p.ws);
    if (back) { back.ws = conn; back.name = name; back.cos = cleanCos(cos); back.goneAt = 0; return this.welcome(back, true); }
    if (this.humans.length >= this.settings.maxPlayers) return null;
    // humans always beat bots to a seat
    while (this.players.size >= this.settings.maxPlayers) { const b = this.list.find((p) => p.bot); if (!b) return null; this.drop(b.n); }
    const n = this.freeN(), p = this.makePlayer(n, name, cos); p.ws = conn; p.token = token;
    this.players.set(n, p);
    if (!this.hostN) this.hostN = n;
    if (this.phase === PHASE.LOBBY) this.place(p); else p.spectator = true;
    return this.welcome(p, false);
  }
  welcome(p, returning) {
    this.emptySince = 0;
    this.send(p, { t: 'joined', code: this.code, n: p.n, back: returning });
    this.sync();
    this.sendLevel(p);
    this.say(`${p.name} ${returning ? 'is back. They never left, they just needed a minute.' : 'waddled in'}`);
    if (this.phase === PHASE.INTRO && !p.spectator && p.alive) this.loading.add(p.n);
    if (this.waitEnd) this.waitEnd = Math.max(this.waitEnd, now() + 15); // a newcomer gets a fair chance to press the button
    this.checkReady(); this.sync();
    return p;
  }

  // ---- everybody ready? ---------------------------------------------------------------------
  setReady(p, v) { if (this.phase !== PHASE.LOBBY || p.ready === v) return; p.ready = v; this.checkReady(); this.sync(); }
  /** The show starts when every person here is ready, after a short countdown that stops if anyone changes their mind or walks in. */
  checkReady() {
    const on = this.phase === PHASE.LOBBY ? this.online : [], ready = on.filter((p) => p.ready).length;
    this.startAt = ready && ready === on.length ? this.startAt || now() + READY_TIME : 0;
    this.waitEnd = this.auto && ready ? this.waitEnd || now() + PUBLIC_WAIT : 0; // public rooms: one stranger who wandered off cannot hold everybody up for ever
  }
  /** A round does not count down until everybody can see it. */
  loaded(p, round) { if (round === this.round && this.loading.delete(p.n) && this.held) this.castGo(); }
  castGo() { this.cast({ t: 'go', go: this.go, end: this.endAt, wait: this.held ? [...this.loading] : [] }); }
  moveGo(go) { this.go = this.phaseEnd = go; this.endAt = go + this.level.time; this.castGo(); }
  waitForLoading(T) {
    for (const n of this.loading) if (!this.players.get(n)?.ws) this.loading.delete(n);
    if (T > this.introAt + INTRO_TIME + LOAD_WAIT) this.loading.clear();
    if (this.held && !this.loading.size) { this.held = false; this.moveGo(T + COUNTDOWN + 0.4); } else if (!this.held && this.loading.size && T > this.go - COUNTDOWN - 0.5) { this.held = true; this.moveGo(this.introAt + INTRO_TIME + LOAD_WAIT + COUNTDOWN + 1); }
  }
  makePlayer(n, name, cos) {
    return { n, name, cos: cleanCos(cos), bot: false, ws: null, ready: false, score: 0, crowns: 0, team: 0, alive: true, finished: false, spectator: false, elim: false, place: 0, s: null, w: { n, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, state: ST.OUT, flags: 0 }, goneAt: 0, blastAt: 0, prog: 0, rate: { n: 0, t: 0 } };
  }
  addBot() {
    if (this.players.size >= Math.min(MAX_PLAYERS, this.settings.maxPlayers)) return;
    const used = new Set(this.list.map((p) => p.name)), names = BOT_NAMES.filter((x) => !used.has(x));
    const n = this.freeN(), p = this.makePlayer(n, names[Math.floor(Math.random() * names.length)] || `Bot ${n}`, randomCos());
    p.bot = true; p.ready = true; this.players.set(n, p); this.place(p);
  }
  fitBots() {
    const want = Math.max(0, Math.min(this.settings.bots, this.settings.maxPlayers - this.humans.length));
    let bots = this.list.filter((p) => p.bot);
    while (bots.length > want) this.drop(bots.pop().n);
    for (let i = bots.length; i < want; i++) this.addBot();
  }
  drop(n) { const p = this.players.get(n); if (!p) return; this.players.delete(n); if (this.bombs.has(n)) this.passBombFrom(n); for (const r of this.rafts) r.crew = r.crew.filter((m) => m.n !== n); }

  leave(p, hard) {
    p.ws = null;
    if (hard || this.phase === PHASE.LOBBY) this.drop(p.n); else { p.goneAt = now(); this.out(p, 'rage quit'); }
    if (p.n === this.hostN || !this.players.has(this.hostN)) { const h = this.online[0]; this.hostN = h ? h.n : 0; if (h) this.say(`${h.name} now owns the toilet (host)`); }
    if (!this.online.length) this.emptySince = now();
    this.say(`${p.name} left the building`); this.checkReady(); this.sync();
  }

  // ---- messaging ----------------------------------------------------------------------------
  send(p, msg) { if (p.ws && p.ws.readyState === 1) p.ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); }
  cast(msg, except) { const s = JSON.stringify(msg); for (const p of this.players.values()) if (p.ws && p !== except) this.send(p, s); }
  say(m) { this.cast({ t: 'sys', m }); }
  sync() {
    this.cast({
      t: 'room', code: this.code, host: this.hostN, phase: this.phase, settings: this.settings, round: this.round, rounds: this.settings.rounds, startAt: this.startAt, waitEnd: this.waitEnd,
      players: this.list.map((p) => ({ n: p.n, name: p.name, cos: p.cos, bot: p.bot, ready: p.ready, score: p.score, crowns: p.crowns, team: p.team, on: p.bot || !!p.ws, spec: p.spectator, elim: p.elim, fin: p.finished, alive: p.alive })),
    });
  }
  sendLevel(p) {
    const L = this.level, i = p.spawnI ?? 0;
    this.send(p, {
      t: 'level', id: L.id, seed: L.seed, phase: this.phase, go: this.go, end: this.endAt, intro: this.introAt, round: this.round, rounds: this.settings.rounds, spawn: i, team: p.team, play: !p.spectator && !p.elim && p.alive && !p.finished,
      rafts: this.rafts.map((r) => [0, 1, 2, 3].map((s) => r.crew.find((m) => m.seat === s)?.n || 0)), // by seat, 0 = empty
      doors: this.level.doors.map((d, k) => (d.open ? k : -1)).filter((k) => k >= 0), tiles: [...this.tiles.keys()], goals: this.goals,
      taken: [...this.taken].map(([k, v]) => [k, v]), broke: (this.level.river?.obstacles || []).filter((o) => o.gone !== undefined).map((o) => o.i), bombs: [...this.bombs], fuse: this.fuse, final: this.isFinal, keep: this.keep, wait: this.held ? [...this.loading] : [], teams: this.level.team ? this.list.map((q) => [q.n, q.team]) : null,
    });
  }

  // ---- level loading ------------------------------------------------------------------------
  resetLevel(id, seed) {
    this.level = buildLevel(id, seed); this.world = new World(this.level);
    this.taken = new Map(); this.tiles = new Map(); this.lockedSeen = new Set(); this.bombs = new Set(); this.fuse = 0; this.bombNext = 0; this.bombCd = 0;
    this.rafts = []; this.ball = null; this.goals = [0, 0]; this.goalPause = 0; this.overtime = false; this.finishers = []; this.outs = []; this.bots = new Map(); this.isFinal = false; this.keep = 0;
  }
  loadLobby() {
    this.resetLevel('lobby', 1); this.phase = PHASE.LOBBY; this.phaseEnd = Infinity; this.go = now() - 1; this.introAt = this.go; this.endAt = 0; this.round = 0;
    this.ball = new BallSim(this.world, this.level.ball.r, this.level.ball.home);
    for (const p of [...this.players.values()]) if (!p.bot && !p.ws) this.players.delete(p.n);
    for (const p of this.players.values()) { p.ready = p.bot; p.spectator = p.elim = p.finished = false; p.alive = true; p.team = 0; this.place(p); }
    this.startAt = this.waitEnd = 0; this.loading.clear(); this.held = false;
  }
  /** Put somebody on their spawn point and reset per-round state. */
  place(p, i = Math.floor(Math.random() * 16)) {
    const sp = this.level.teamSpawns && this.phase !== PHASE.LOBBY ? this.level.teamSpawns[p.team][i % 8] : this.level.spawns[i % this.level.spawns.length];
    p.spawnI = this.level.teamSpawns && this.phase !== PHASE.LOBBY ? p.team * 8 + (i % 8) : i % this.level.spawns.length;
    p.alive = true; p.finished = false; p.place = 0; p.goneAt = 0; p.prog = 0; p.s = null; p.outAt = 0;
    Object.assign(p.w, { x: sp.x, y: sp.y, z: sp.z, vx: 0, vy: 0, vz: 0, yaw: sp.yaw, state: ST.RUN, flags: 1 });
    if (p.bot) { const b = new Bot(this, p); b.sim.spawn(sp.x, sp.y, sp.z, sp.yaw); this.bots.set(p.n, b); }
  }

  // ---- show flow ----------------------------------------------------------------------------
  start() {
    if (this.phase !== PHASE.LOBBY || !this.online.length) return;
    this.startAt = this.waitEnd = 0; this.gameId++;
    this.fitBots();
    for (const p of this.players.values()) { p.score = 0; p.elim = false; p.spectator = false; }
    let pool = (this.settings.levels && this.settings.levels.length ? this.settings.levels : LEVEL_IDS).filter((id) => LEVEL_IDS.includes(id));
    if (this.players.size < 2) pool = pool.filter((id) => id !== 'fartball' && id !== 'tag');
    if (!pool.length) pool = ['gauntlet'];
    const n = this.settings.rounds, finals = pool.filter((id) => ['throne', 'crumpets', 'bidet', 'tag'].includes(id)), normal = pool.filter((id) => id !== 'throne');
    this.playlist = []; let bag = [];
    while (this.playlist.length < n) {
      if (!bag.length) bag = shuffle((normal.length ? normal : pool).slice());
      const next = bag.pop(); if (next === this.playlist[this.playlist.length - 1] && bag.length) { bag.unshift(next); continue; } this.playlist.push(next);
    }
    if (n > 1 || pool.length === 1) { const f = pool.includes('throne') ? 'throne' : finals.find((x) => x !== this.playlist[n - 2]); if (f) this.playlist[n - 1] = f; }
    this.round = 0; this.nextRound();
  }

  nextRound() {
    const active = this.list.filter((p) => !p.elim && !p.late && (p.bot || p.ws)); for (const p of this.players.values()) p.late = false;
    this.round++;
    const id = this.playlist[this.round - 1];
    this.resetLevel(id, 1 + Math.floor(Math.random() * 1e6));
    this.phase = PHASE.INTRO; this.introAt = now(); this.go = this.introAt + INTRO_TIME + COUNTDOWN; this.endAt = this.go + this.level.time; this.phaseEnd = this.go;
    this.loading = new Set(active.filter((p) => p.ws).map((p) => p.n)); this.held = false;
    this.isFinal = this.round === this.settings.rounds; this.ranking = false; this.hurried = false;
    if (this.settings.mode === 'knockout') this.keep = this.isFinal ? 1 : Math.max(2, Math.ceil(active.length * (active.length > 8 ? 0.62 : 0.7)));
    for (const p of this.players.values()) { p.spectator = !active.includes(p); p.alive = !p.spectator; p.team = 0; p.roundPts = 0; p.note = ''; p.touches = 0; }
    const order = shuffle(active.slice());
    if (this.level.type === 'raft') this.buildRafts(active);
    else if (this.level.type === 'ball') { shuffle(active).sort((a, b) => a.bot - b.bot).forEach((p, i) => { p.team = i % 2; }); const c = [0, 0]; active.forEach((p) => this.place(p, c[p.team]++)); this.ball = new BallSim(this.world, this.level.ball.r, this.level.ball.home); } else order.forEach((p, i) => this.place(p, order.length < 9 ? (i * 2) % 16 + (i >= 8 ? 1 : 0) : i));
    if (this.level.type === 'raft') active.forEach((p) => this.place(p, 0));
    this.sync();
    for (const p of this.online) this.sendLevel(p);
  }

  buildRafts(active) {
    const hum = shuffle(active.filter((p) => !p.bot)), bots = active.filter((p) => p.bot), all = [...hum, ...bots], n = all.length;
    const count = n <= 3 ? 1 : Math.max(2, Math.min(4, Math.round(n / 3))), size = Math.min(4, Math.ceil(n / count));
    for (let i = 0; i < count; i++) this.rafts.push(new RaftSim(this.level.river, i, count));
    all.slice(0, count * size).forEach((p, i) => { const r = Math.min(count - 1, Math.floor(i / size)); this.rafts[r].addCrew(p.n); p.team = r; });
    all.slice(count * size).forEach((p) => { const r = this.rafts.find((x) => x.crew.length < 4); if (r) { r.addCrew(p.n); p.team = r.idx; } });
  }

  endRound() {
    if (this.phase !== PHASE.PLAY) return;
    this.phase = PHASE.OUTRO; this.phaseEnd = now() + OUTRO_TIME;
    const act = this.list.filter((p) => !p.spectator), L = this.level; let rows;
    if (L.type === 'ball') {
      const [a, b] = this.goals, win = a === b ? -1 : a > b ? 0 : 1;
      rows = act.sort((p, q) => (q.team === win) - (p.team === win) || q.touches - p.touches);
      rows.forEach((p) => { p.roundPts = win < 0 ? 50 : p.team === win ? 80 : 30; if (p.touches) p.roundPts += Math.min(20, p.touches * 2); p.note = win < 0 ? 'Draw' : p.team === win ? 'Won' : 'Lost'; });
    } else if (L.type === 'raft') {
      const rk = this.rafts.slice().sort((a, b) => (b.done - a.done) || (a.done ? a.doneAt - b.doneAt : b.best - a.best));
      rows = act.sort((p, q) => rk.findIndex((r) => r.idx === p.team) - rk.findIndex((r) => r.idx === q.team));
      rows.forEach((p) => { const i = rk.findIndex((r) => r.idx === p.team), r = rk[i]; p.roundPts = r ? (r.done ? [90, 70, 55, 45][i] : Math.round(40 * Math.min(1, r.best / L.river.finish))) : 0; p.note = r?.done ? `${(r.doneAt - this.go).toFixed(1)}s` : `${Math.round((r?.best || 0) / L.river.finish * 100)}%`; });
    } else {
      rows = act.sort((p, q) => this.rankKey(q) - this.rankKey(p));
      rows.forEach((p, i) => {
        if (L.type === 'race') { p.roundPts = p.finished ? PLACE_PTS[i] : Math.round(15 * p.prog); p.note = p.finished ? `${(p.finAt - this.go).toFixed(1)}s` : `${Math.round(p.prog * 100)}%`; } else { p.roundPts = PLACE_PTS[i]; p.note = p.alive ? 'Survived' : `${Math.max(0, p.outAt - this.go).toFixed(0)}s`; }
      });
    }
    const boost = this.isFinal && this.settings.mode === 'party' && this.settings.rounds > 1 ? 2 : 1;
    rows.forEach((p, i) => { p.place = i + 1; p.roundPts *= boost; p.score += p.roundPts; if (this.settings.mode === 'knockout' && i >= this.keep) p.elim = true; });
    this.rows = rows.map((p) => ({ n: p.n, place: p.place, pts: p.roundPts, total: p.score, note: p.note, team: p.team, out: p.elim }));
    this.cast({ t: 'roundEnd', rows: this.rows, mode: this.settings.mode });
    this.sync();
  }
  rankKey(p) {
    if (p.finished) return 1e6 - p.finAt + this.go;
    if (this.level.type === 'race') return p.prog * 1000;
    return p.alive ? 1e5 + (this.bombs.has(p.n) ? -1 : 0) : p.outAt - this.go;
  }

  podium() {
    const rows = this.settings.mode === 'knockout' ? this.rows : this.list.filter((p) => !p.spectator || p.score).sort((a, b) => b.score - a.score || a.place - b.place).map((p, i) => ({ n: p.n, place: i + 1, total: p.score }));
    this.phase = PHASE.PODIUM; this.phaseEnd = now() + PODIUM_TIME;
    const w = this.players.get(rows[0]?.n); if (w) w.crowns++;
    this.cast({ t: 'podium', rows: rows.map((r) => ({ n: r.n, place: r.place, total: r.total })) }); this.sync();
  }
  toLobby() { this.loadLobby(); this.sync(); for (const p of this.online) this.sendLevel(p); }

  // ---- gameplay events ----------------------------------------------------------------------
  finish(p) {
    if (p.finished || !p.alive || this.phase !== PHASE.PLAY) return;
    p.finished = true; p.finAt = now(); this.finishers.push(p); p.goneAt = now() + 2.6; p.prog = 1;
    this.cast({ t: 'finish', n: p.n, place: this.finishers.length, time: p.finAt - this.go });
    const act = this.list.filter((q) => !q.spectator && q.alive);
    if (this.keep && this.finishers.length >= this.keep) return this.endRound();
    if (act.every((q) => q.finished)) return this.endRound();
    // once most of the pack (or every human) is home, stop making people wait
    const humansLeft = act.some((q) => !q.bot && !q.finished), left = this.endAt - now();
    const cap = !humansLeft ? 5 : this.finishers.length >= act.length / 2 ? 25 : 45;
    if (left > cap) { this.endAt = now() + cap; this.cast({ t: 'hurry', end: this.endAt }); }
  }
  out(p, why = 'fell') {
    if (!p.alive || p.finished || p.spectator || (this.phase !== PHASE.PLAY && this.phase !== PHASE.INTRO)) return;
    p.alive = false; p.outAt = now(); p.goneAt = p.goneAt || now() + 0.4; this.outs.push(p);
    const left = this.list.filter((q) => !q.spectator && q.alive && !q.finished).length;
    this.cast({ t: 'out', n: p.n, why, left });
    if (this.bombs.has(p.n)) this.passBombFrom(p.n);
    this.checkSurvivors();
  }
  checkSurvivors() {
    if (this.phase !== PHASE.PLAY) return;
    const act = this.list.filter((q) => !q.spectator), alive = act.filter((q) => q.alive);
    if (this.level.type === 'survival' || this.level.type === 'tag') {
      if (alive.length <= Math.max(1, this.keep) && act.length > 1) this.endRound(); else if (!alive.length) this.endRound();
      else if (!alive.some((q) => !q.bot) && this.endAt - now() > 12) { this.endAt = now() + 12; this.cast({ t: 'hurry', end: this.endAt }); }
    } else if (this.level.type === 'race' && alive.every((q) => q.finished)) this.endRound();
  }
  blast(p, x, y, z) {
    const t = now(); if (t - p.blastAt < MOVE.blastCd * 0.8) return; p.blastAt = t;
    this.cast({ t: 'blast', n: p.n, x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2) });
    for (const b of this.bots.values()) if (b.p.n !== p.n && b.p.alive && b.sim.state !== ST.OUT) b.sim.applyBlast(x, y, z);
    if (this.ball) { this.ball.blast(x, y, z); this.ball.last = p.n; }
  }
  tile(i) {
    const q = this.level.tiles?.[i]; if (!q || q.real || this.phase !== PHASE.PLAY || this.tiles.has(i)) return;
    const at = now() + (this.level.tileDelay ?? 0.55); this.tiles.set(i, at); this.cast({ t: 'tile', i, at });
  }
  door(p, i) {
    const d = this.level.doors[i]; if (!d || d.open) return;
    if (d.real) { d.open = true; this.world.pieces[d.piece].gone = true; this.cast({ t: 'door', i, n: p.n, ok: 1 }); } else if (!this.lockedSeen.has(d)) { if (Math.random() < 0.6) this.lockedSeen.add(d); this.cast({ t: 'door', i, n: p.n, ok: 0 }); }
  }
  pick(p, i) {
    const k = this.level.pickups[i], t = now(); if (!k || (this.taken.get(i) || 0) > t) return;
    if (Math.hypot(p.w.x - k.x, p.w.z - k.z) > 6) return;
    this.taken.set(i, t + 7); this.cast({ t: 'pick', i, n: p.n, until: t + 7, kind: k.kind });
    if (k.kind === 'cork') {
      const pool = this.list.filter((q) => q !== p && q.alive && !q.finished && !q.spectator && (q.bot || q.ws)); if (!pool.length) return;
      const v = this.level.type === 'race' ? pool.sort((a, b) => b.prog - a.prog)[0] : pool[Math.floor(Math.random() * pool.length)];
      this.cast({ t: 'cork', n: v.n, by: p.n }); this.bots.get(v.n)?.sim.corkUp();
    } else this.bots.get(p.n)?.sim.eat(k.kind);
  }
  emote(p, e) { if (EMOTES[e]) this.cast({ t: 'emote', n: p.n, e }); }

  onState(p, s) {
    if (p.bot || p.spectator || this.level.type === 'raft' || !p.alive) return;
    p.s = s; p.heard = now(); const w = wireToWorld(this.world, s, p.w);
    w.vx = s.vx; w.vy = s.vy; w.vz = s.vz; w.yaw = s.yaw; w.state = s.state; w.flags = s.flags;
    if (this.phase === PHASE.PLAY) { if (s.state === ST.OUT) this.out(p); else this.judge(p); }
  }
  judge(p) {
    const L = this.level; if (p.finished || !p.alive) return;
    if (L.type === 'race') { p.prog = progressOf(L, p.w.x, p.w.y, p.w.z); if (inFinish(L, p.w.x, p.w.y, p.w.z)) this.finish(p); } else if (L.noRespawn && p.w.y < L.killY - 1) this.out(p);
  }
  onRaftInput(p, inp) { for (const r of this.rafts) for (const m of r.crew) if (m.n === p.n) { m.ang = inp.ang; m.fart = inp.fart; m.push = inp.push; } }

  // ---- bombs (Pass the Gas) -----------------------------------------------------------------
  tickBombs(t) {
    const alive = this.list.filter((p) => p.alive && !p.spectator);
    if (!this.bombs.size) {
      if (t < Math.max(this.go + 2.5, this.bombNext) || alive.length < 2) return;
      const k = Math.max(1, Math.round(alive.length / 5)); shuffle(alive).slice(0, k).forEach((p) => this.bombs.add(p.n));
      this.fuseLen = Math.max(8, (this.fuseLen || 17) - 2); this.fuse = t + this.fuseLen; this.bombCd = t + 0.6; this.castBombs();
      return;
    }
    if (t >= this.fuse) {
      const boom = [...this.bombs]; this.bombs.clear(); this.bombNext = t + 2.6;
      for (const n of boom) { const p = this.players.get(n); if (!p) continue; this.cast({ t: 'boom', n, x: p.w.x, y: p.w.y, z: p.w.z }); for (const b of this.bots.values()) if (b.p.n !== n && b.p.alive) b.sim.applyBlast(p.w.x, p.w.y, p.w.z, 12, 6); }
      this.castBombs();
      for (const n of boom) { const p = this.players.get(n); if (p) this.out(p, 'exploded'); }
      return;
    }
    if (t < this.bombCd) return;
    for (const n of [...this.bombs]) {
      const a = this.players.get(n); if (!a) { this.bombs.delete(n); continue; }
      for (const p of alive) if (!this.bombs.has(p.n) && p !== a && Math.hypot(p.w.x - a.w.x, p.w.z - a.w.z) < 1.75 && Math.abs(p.w.y - a.w.y) < 2) {
        this.bombs.delete(n); this.bombs.add(p.n); this.bombCd = t + 0.75; this.castBombs(n, p.n); break;
      }
    }
  }
  passBombFrom(n) { this.bombs.delete(n); this.castBombs(); if (!this.bombs.size) this.bombNext = now() + 1.5; }
  castBombs(from, to) { this.cast({ t: 'bombs', list: [...this.bombs], fuse: this.fuse, from, to }); }

  // ---- main loop ----------------------------------------------------------------------------
  tick(t) {
    if (this.dead) return;
    if (!this.online.length && this.emptySince && t - this.emptySince > 45) { this.dead = true; return; }
    while (this.lastTick + DT <= t) { this.lastTick += DT; if (t - this.lastTick > 0.5) this.lastTick = t; this.update(this.lastTick); }
  }

  update(T) {
    if (this.phase === PHASE.LOBBY && this.startAt && T > this.startAt) return this.start();
    if (this.phase === PHASE.LOBBY && this.waitEnd && T > this.waitEnd) { for (const p of this.online) p.late = !p.ready; return this.start(); } // the rest watch round one and join in round two
    if (this.phase === PHASE.INTRO && (this.loading.size || this.held)) this.waitForLoading(T);
    const rt = T - this.go;
    if (this.phase === PHASE.INTRO && T >= this.go) { this.phase = PHASE.PLAY; this.phaseEnd = this.endAt; for (const r of this.rafts) r.frozen = false; this.sync(); this.checkSurvivors(); }
    if (this.phase === PHASE.PLAY && T >= this.endAt) {
      if (this.level.type === 'ball' && this.goals[0] === this.goals[1] && !this.overtime) { this.overtime = true; this.endAt = T + 40; this.cast({ t: 'hurry', end: this.endAt, ot: 1 }); } else this.endRound();
    }
    if (this.phase === PHASE.OUTRO && T >= this.phaseEnd) { this.phase = PHASE.RESULTS; this.phaseEnd = T + RESULTS_TIME; this.cast({ t: 'results', rows: this.rows, round: this.round, rounds: this.settings.rounds, mode: this.settings.mode, next: this.phaseEnd }); }
    if (this.phase === PHASE.RESULTS && T >= this.phaseEnd) {
      const left = this.list.filter((p) => !p.elim && (p.bot || p.ws)).length;
      if (this.round >= this.settings.rounds || (this.settings.mode === 'knockout' && left < 2)) this.podium(); else this.nextRound();
      return;
    }
    if (this.phase === PHASE.PODIUM && T >= this.phaseEnd) return this.toLobby();

    const live = this.phase !== PHASE.RESULTS && this.phase !== PHASE.PODIUM;
    if (live) {
      for (const [i, at] of this.tiles) if (T >= at) this.world.pieces[this.level.tiles[i].piece].gone = true;
      const bodies = this.list.filter((p) => p.alive && !p.spectator && !(p.goneAt && T > p.goneAt) && p.w.state !== ST.OUT).map((p) => p.w);
      if (this.level.type === 'raft') this.stepRafts(rt);
      else {
        for (let k = 0; k < 2; k++) {
          const st = rt - DT + STEP * (k + 1);
          for (const b of this.bots.values()) if (b.p.alive && !b.p.spectator && !(b.p.goneAt && T > b.p.goneAt)) { b.step(st, bodies); this.botEvents(b); }
          if (this.ball && (rt > 0 || this.phase === PHASE.LOBBY)) this.stepBall(T, bodies);
        }
      }
      this.world.update(rt);
      if (this.level.noRespawn && this.phase === PHASE.PLAY && rt > 8) for (const p of this.humans) if (p.ws && p.alive && !p.spectator && T - Math.max(p.heard || 0, this.go) > 8) this.out(p, 'afk');
      if (this.level.type === 'tag' && this.phase === PHASE.PLAY) this.tickBombs(T);
    }
    const out = [];
    if (live) for (const p of this.players.values()) if (p.s && !p.spectator && !(p.goneAt && T > p.goneAt)) out.push(p);
    const buf = encodeSnapshot(T, out, this.rafts, this.ball);
    for (const p of this.players.values()) if (p.ws && p.ws.readyState === 1 && p.ws.bufferedAmount < 200000) p.ws.send(buf);
  }

  botEvents(b) {
    const s = b.sim, p = b.p;
    for (const e of s.events) {
      if (e.type === 'tile') this.tile(e.i); else if (e.type === 'door') { this.door(p, e.i); const d = this.level.doors[e.i]; if (!d.real) { b.known.add(d); b.jumpCd = 0.5; } } else if (e.type === 'blast') this.blast(p, s.x, s.y + 0.6, s.z); else if (e.type === 'out') this.out(p);
    }
    s.events.length = 0;
    const me = this.bombs.has(p.n); s.speedMul = me ? 1.13 : 1; s.regenMul = me ? 2.2 : 1;
    const i = s.touchPickup((k) => (this.taken.get(k) || 0) > now()); if (i >= 0) this.pick(p, i);
    p.s = s.toWire(); Object.assign(p.w, { x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, yaw: s.yaw, state: s.state, flags: s.flags() });
    if (this.phase === PHASE.PLAY) this.judge(p);
  }

  stepBall(T, bodies) {
    const b = this.ball;
    if (this.goalPause > T) return;
    if (b.resetAt && T > b.resetAt) { b.resetAt = 0; b.reset(); }
    b.step(STEP, bodies);
    if (b.last) { const p = this.players.get(b.last); if (p) { p.touches = (p.touches || 0) + 1; this.toucher = p; } b.last = 0; }
    if (b.y < -14) b.reset();
    const g = this.level.ball;
    if (g.goalZ && this.phase === PHASE.PLAY && Math.abs(b.z) > g.goalZ && Math.abs(b.x) < g.goalW + 1 && !b.resetAt) {
      const team = b.z > 0 ? 0 : 1; this.goals[team]++; b.resetAt = T + 2.2;
      this.cast({ t: 'goal', team, goals: this.goals, n: this.toucher?.n, own: this.toucher && this.toucher.team !== team });
      if (this.goals[team] >= this.level.goals || this.overtime) this.endRound();
    }
  }

  stepRafts(rt) {
    for (let k = 0; k < 2; k++) for (const r of this.rafts) {
      const t = rt - DT + STEP * (k + 1);
      if (k === 0) {
        const leads = r.crew.filter((m) => { const p = this.players.get(m.n); return p && !p.bot && p.ws; });
        for (const m of r.crew) if (!leads.includes(m)) { if (leads.length) raftMate(r, m, leads, t, this.settings.botSkill, Math.random); else if (rt > 0.3 + m.seat * 0.15) raftBrain(r, m, t, this.settings.botSkill, Math.random); }
      }
      r.step(STEP, t, this.rafts);
      for (const e of r.events) this.cast({ t: 'raft', r: r.idx, e: e.type, v: e.v ? +e.v.toFixed(1) : 0, kind: e.kind, i: e.i, at: e.type === 'smash' ? +t.toFixed(3) : undefined });
      r.events.length = 0;
      if (this.phase === PHASE.PLAY) for (let i = 0; i < this.level.pickups.length; i++) {
        const q = this.level.pickups[i]; if ((this.taken.get(i) || 0) > now() || Math.hypot(q.x - r.x, q.z - r.z) > 3.2) continue;
        this.taken.set(i, now() + 9); this.cast({ t: 'pick', i, n: r.crew[0]?.n, until: now() + 9, kind: q.kind, raft: r.idx });
        for (const m of r.crew) m.gas = 100; if (q.kind === 'burrito') r.mega = 4;
      }
      if (!r.done && r.z > this.level.river.finish && this.phase === PHASE.PLAY) {
        r.done = true; r.doneAt = now(); this.cast({ t: 'raftDone', r: r.idx, place: this.rafts.filter((x) => x.done).length, time: r.doneAt - this.go });
        const left = this.rafts.filter((x) => !x.done);
        if (!left.length) this.endRound(); else { const hum = left.some((x) => x.crew.some((m) => !this.players.get(m.n)?.bot)), cap = hum ? 35 : 5; if (this.endAt - now() > cap) { this.endAt = now() + cap; this.cast({ t: 'hurry', end: this.endAt }); } }
      }
    }
    const y = this.level.river.y;
    for (const r of this.rafts) for (const m of r.crew) {
      const p = this.players.get(m.n); if (!p) continue; const s = r.seatWorld(m.seat);
      Object.assign(p.w, { x: s.x, y: y(r.z) + r.h + 0.7, z: s.z, vx: r.vx, vy: 0, vz: r.vz, yaw: m.ang, state: ST.RAFT });
      p.s = { state: ST.RAFT, flags: (m.on ? FLAG.TURBO : 0) | (r.mega > 0 ? FLAG.MEGA : 0), gas: Math.round(m.gas), act: 0, actN: 0, cp: Math.round(m.clench * 100), stink: m.on ? 0 : Math.round(m.push * 100), // on a raft these two carry clench + paddling
        gp: 65535, x: s.x, y: p.w.y, z: s.z, vx: r.vx, vy: 0, vz: r.vz, yaw: m.ang };
      p.prog = Math.min(1, Math.max(0, r.z / this.level.river.finish));
    }
  }

  // ---- settings -----------------------------------------------------------------------------
  configure(s) {
    const c = this.settings, num = (v, a, b, d) => (Number.isFinite(v) ? Math.round(Math.min(b, Math.max(a, v))) : d);
    if (s.mode === 'party' || s.mode === 'knockout') c.mode = s.mode;
    c.rounds = num(s.rounds, 1, 10, c.rounds); c.maxPlayers = Math.max(this.humans.length, num(s.maxPlayers, 2, MAX_PLAYERS, c.maxPlayers));
    c.bots = num(s.bots, 0, MAX_PLAYERS - 1, c.bots); c.botSkill = num(s.botSkill, 0, 2, c.botSkill);
    if (typeof s.public === 'boolean') c.public = s.public;
    if (s.levels === null) c.levels = null; else if (Array.isArray(s.levels)) { const l = s.levels.filter((x) => LEVEL_IDS.includes(x)); c.levels = l.length && l.length < LEVEL_IDS.length ? [...new Set(l)] : null; }
    if (this.phase === PHASE.LOBBY) this.fitBots();
    this.sync();
  }
}
export { LEVELS, TEAMS };
