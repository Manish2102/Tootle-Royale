// HTTP + WebSocket entry point. One process, one port.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { RAFT_IDS } from '../shared/levels/index.js';
import { Room, now } from './room.js';
import { decodeState, decodeRaftInput, PKT } from '../shared/protocol.js';
import { CODE_LEN, GAME_NAME, DEFAULT_SETTINGS } from '../shared/constants.js';
import { cleanCos } from '../shared/cosmetics.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT) || 3000;
const DEV = process.argv.includes('--dev');
const MAX_ROOMS = Number(process.env.MAX_ROOMS) || 200;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };

export const rooms = new Map();

const lanAddresses = () => Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'))
  // real LAN ranges first, virtual switches (WSL/Hyper-V/Docker 172.x) last
  .sort((a, b) => a.address.startsWith('172.') - b.address.startsWith('172.')).map((i) => i.address);

let vite = null;
async function handler(req, res) {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/info') return json(res, { lan: /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(req.headers.host || '') ? lanAddresses() : [], port: PORT }); // only for the person hosting on this PC
  if (url.pathname === '/api/rooms') return json(res, [...rooms.values()].filter((r) => r.settings.public && !r.dead && r.online.length).slice(0, 30).map((r) => ({ code: r.code, host: r.players.get(r.hostN)?.name || '?', humans: r.humans.length, max: r.settings.maxPlayers, phase: r.phase, round: r.round, rounds: r.settings.rounds, mode: r.settings.mode })));
  if (url.pathname === '/healthz') return json(res, { ok: true, rooms: rooms.size });
  if (vite) return vite.middlewares(req, res);
  let rel; try { rel = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end(); return; }
  let file = path.join(DIST, path.normalize(rel));
  if (!file.startsWith(DIST)) { res.writeHead(403).end(); return; }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
  if (!fs.existsSync(file)) { res.writeHead(500, { 'content-type': 'text/plain' }).end('Client not built. Run: npm run build'); return; }
  const ext = path.extname(file);
  res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache', 'x-content-type-options': 'nosniff' });
  fs.createReadStream(file).pipe(res);
}
const json = (res, v) => { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)); };

const server = http.createServer((req, res) => handler(req, res).catch((e) => { console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); }));
if (DEV) {
  const { createServer } = await import('vite');
  vite = await createServer({ root: path.join(ROOT, 'client'), configFile: path.join(ROOT, 'vite.config.js'), server: { middlewareMode: true, hmr: { port: PORT + 1000 } }, appType: 'spa' });
}

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const BAD = /FUCK|CUNT|SHIT|NAZI|RAPE|DICK|COCK|SLUT|TWAT|WANK/;
function newCode() {
  for (;;) {
    let c = ''; for (let i = 0; i < CODE_LEN; i++) c += ALPHA[crypto.randomInt(ALPHA.length)];
    if (!rooms.has(c) && !BAD.test(c)) return c;
  }
}
// eslint-disable-next-line no-control-regex
const cleanText = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f​-‏‪-‮<>]/g, '').trim().slice(0, n);

function openRoom(opts) {
  if (rooms.size >= MAX_ROOMS) { // empty rooms wait 45 s for a dropped player; when space runs out, people who are here come first
    const idle = [...rooms.values()].filter((r) => !r.online.length).sort((a, b) => a.emptySince - b.emptySince)[0]; if (!idle) return null;
    idle.dead = true; rooms.delete(idle.code);
  }
  const r = new Room(newCode(), opts); rooms.set(r.code, r); r.fitBots(); return r;
}

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8192, perMessageDeflate: false });
wss.on('connection', (ws) => {
  const c = { room: null, p: null, name: 'Anonymous Bean', cos: cleanCos(), token: '', bucket: 150, last: now() };
  ws.alive = true; ws.on('pong', () => { ws.alive = true; });
  const send = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
  const quit = (hard) => { if (c.room && c.p) c.room.leave(c.p, hard); c.room = c.p = null; };
  const enter = (room) => {
    if (!room) return send({ t: 'err', m: 'The server is full of hot air. Try again in a bit.' });
    quit(true);
    const p = room.addHuman(ws, c.name, c.cos, c.token);
    if (!p) return send({ t: 'err', m: 'That room is full. Every cheek is taken.' });
    c.room = room; c.p = p;
  };
  const isHost = () => c.room && c.p && c.room.hostN === c.p.n;

  const on = {
    ping: (m) => send({ t: 'pong', c: m.c, s: now() }),
    hello: (m) => { c.name = cleanText(m.name, 16) || 'Anonymous Bean'; c.cos = cleanCos(m.cos); c.token = cleanText(m.token, 64); if (c.p) { c.p.name = c.name; c.p.cos = c.cos; c.room.sync(); } send({ t: 'hi', s: now() }); },
    create: (m) => { const r = openRoom({ ...DEFAULT_SETTINGS }); if (r && m.settings) r.configure(m.settings); enter(r); },
    join: (m) => { const r = rooms.get(cleanText(m.code, 8).toUpperCase()); if (!r || r.dead) return send({ t: 'err', m: 'No room with that code. Did someone flush it?', code: 'noroom' }); enter(r); },
    quick: (m) => { const cup = (x) => !!x.settings.levels?.every((l) => RAFT_IDS.includes(l)); /* a Raft Cup and a mixed show are different queues */ const r = [...rooms.values()].filter((x) => x.settings.public && !x.dead && x.online.length && x.humans.length < x.settings.maxPlayers && cup(x) === !!m.cup).sort((a, b) => (b.phase === 'lobby') - (a.phase === 'lobby') || b.humans.length - a.humans.length)[0]; enter(r || openRoom({ ...DEFAULT_SETTINGS, public: true, auto: true, bots: 7, rounds: 4, levels: m.cup ? RAFT_IDS.slice() : null })); },
    solo: (m) => { const r = openRoom({ ...DEFAULT_SETTINGS, bots: 7, rounds: m.cup ? RAFT_IDS.length : m.level ? 1 : 4, levels: m.cup ? RAFT_IDS.slice() : m.level ? [String(m.level)] : null }); enter(r); if (c.room) c.room.start(); },
    leave: () => { quit(true); send({ t: 'left' }); },
    set: (m) => { if (isHost() && c.room.phase === 'lobby' && m.s && typeof m.s === 'object') c.room.configure(m.s); },
    ready: (m) => { if (c.p) c.room.setReady(c.p, !!m.v); },
    start: () => { if (c.p) c.room.setReady(c.p, true); }, // a tab still running the version with a START button
    loaded: (m) => { if (c.p) c.room.loaded(c.p, m.round | 0); },
    kick: (m) => { if (!isHost() || m.n === c.p.n) return; const k = c.room.players.get(m.n); if (!k) return; if (k.bot) { c.room.settings.bots = Math.max(0, c.room.list.filter((p) => p.bot).length - 1); c.room.drop(k.n); c.room.sync(); return; } const w = k.ws; c.room.send(k, { t: 'kicked' }); c.room.leave(k, true); w?.emit('kicked'); },
    endshow: () => { if (isHost() && c.room.phase !== 'lobby') c.room.toLobby(); },
    chat: (m) => { const s = cleanText(m.m, 120); if (s && c.p) c.room.cast({ t: 'chat', n: c.p.n, name: c.p.name, m: s }); },
    emote: (m) => { if (c.p) c.room.emote(c.p, m.e | 0); },
    blast: (m) => { if (c.p?.alive && [m.x, m.y, m.z].every(Number.isFinite)) c.room.blast(c.p, m.x, m.y, m.z); },
    tile: (m) => { if (c.p?.alive) c.room.tile(m.i | 0); },
    door: (m) => { if (c.p?.alive) c.room.door(c.p, m.i | 0); },
    pick: (m) => { if (c.p?.alive) c.room.pick(c.p, m.i | 0); },
  };
  ws.on('kicked', () => { c.room = c.p = null; });
  ws.on('message', (data, bin) => {
    const t = now(); c.bucket = Math.min(200, c.bucket + (t - c.last) * 110); c.last = t; if (--c.bucket < 0) return;
    try {
      if (bin) {
        if (!c.p) return; const dv = new DataView(data.buffer, data.byteOffset, data.byteLength), k = dv.byteLength && dv.getUint8(0);
        if (k === PKT.STATE) { const s = decodeState(dv); if (s) c.room.onState(c.p, s); } else if (k === PKT.RAFT_INPUT) { const s = decodeRaftInput(dv); if (s) c.room.onRaftInput(c.p, s); }
      } else { const m = JSON.parse(data.toString()); if (m && Object.hasOwn(on, m.t)) on[m.t](m); }
    } catch (e) { if (!(e instanceof SyntaxError)) console.error('message error', e); }
  });
  ws.on('close', () => quit(false)); ws.on('error', () => {});
});

setInterval(() => {
  const t = now();
  for (const r of rooms.values()) { try { r.tick(t); } catch (e) { console.error(`room ${r.code} crashed`, e); r.cast({ t: 'err', m: 'This room exploded. Sorry about the smell.' }); r.dead = true; } if (r.dead) rooms.delete(r.code); }
}, 1000 / 60);
setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 15000);

server.on('error', (e) => { if (e.code === 'EADDRINUSE') { console.error(`\nPort ${PORT} is busy. Try:  $env:PORT=3001; npm start\n`); process.exit(1); } throw e; });
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(0)); // hosts send this on every deploy; browsers reconnect by themselves
server.listen(PORT, () => {
  console.log(`\n  💨  ${GAME_NAME} is live\n\n     On this PC:      http://localhost:${PORT}`);
  for (const ip of lanAddresses()) console.log(`     Same Wi-Fi/LAN:  http://${ip}:${PORT}`);
  console.log('');
});
