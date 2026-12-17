// Bootstraps everything and routes server messages.
import '@fontsource/lilita-one/latin-400.css';
import '@fontsource-variable/nunito';
import './style.css';
import { EMOTES } from '@shared/constants.js';
import { COSMETICS, randomCos } from '@shared/cosmetics.js';
import { RAFT_IDS } from '@shared/levels/index.js';
import { Engine } from './render/engine.js';
import { Portraits } from './render/character.js';
import { Net } from './net.js';
import { Input } from './input.js';
import { Game } from './game.js';
import { UI } from './ui/ui.js';
import { sound } from './audio.js';
import { me, save, token, reward, owns } from './store.js';

const canvas = document.getElementById('game'), boot = document.getElementById('boot');
const url = new URL(location.href); let wanted = (url.searchParams.get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
let engine;
try { engine = new Engine(canvas, me.set.quality); } catch (e) { boot.querySelector('p').textContent = 'This game needs WebGL 2. Turn on hardware acceleration in your browser settings and reload.'; throw e; }
await Promise.race([document.fonts.load('40px "Lilita One"'), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});

const net = new Net(), input = new Input(canvas); let game = null, inRoom = false;
const setUrl = (code) => { const u = new URL(location.href); if (code) u.searchParams.set('room', code); else u.searchParams.delete('room'); history.replaceState(null, '', u); };
const controls = () => { input.sens = me.set.sens; input.invert = me.set.invert; };
const newCos = () => { me.cos = { ...me.cos, ...randomCos() }; for (const k of Object.keys(COSMETICS)) if (!owns(k, me.cos[k])) me.cos[k] = COSMETICS[k].find((i) => owns(k, i.id)).id; save(); A.cosChanged(); };

const A = {
  pendingCode: wanted, device: () => input.device, raft: () => game.level?.type === 'raft', touch: () => input.device === 'touch', controls,
  hello: () => net.send({ t: 'hello', name: me.name, cos: me.cos, token }),
  quick: (cup) => net.send({ t: 'quick', cup: !!cup }), create: (settings) => net.send({ t: 'create', settings }), join: (code) => net.send({ t: 'join', code }), solo: (level, cup) => net.send({ t: 'solo', level, cup: !!cup }),
  leave: () => { net.send({ t: 'leave' }); toMenu(); }, now: () => net.now(), ready: (v) => net.send({ t: 'ready', v }), kick: (n) => net.send({ t: 'kick', n }), set: (s) => net.send({ t: 'set', s }), endShow: () => net.send({ t: 'endshow' }), say: (m) => net.send({ t: 'chat', m }), emote: (i) => game.emote(i),
  quality: (q) => engine.setQuality(q === 'auto' ? engine.guess() : q, q === 'auto'), qualityName: () => engine.quality,
  cosChanged: () => { game.menuChar?.setCos(me.cos); A.hello(); }, randomCos: newCos, demoToot: () => { if (game.menuChar) game.menuT = 0; },
  roomLocker: () => { ui.show('locker'); game.menu(); input.enabled = true; }, backFromLocker: () => { if (inRoom) { ui.show('room'); if (lastLevel) startLevel(lastLevel); } else ui.show('menu'); },
  freeze: () => { input.unlock(); input.down = {}; }, lock: () => input.lock(),
};
const ui = new UI(document.getElementById('ui'), A); ui.portraits = new Portraits(engine.renderer);
game = new Game(engine, net, input, ui); controls(); sound.setVol({ master: me.set.master, sfx: me.set.sfx, music: me.set.music }); let lastLevel = null, score = 0, podiumShown = false;

function toMenu() { inRoom = false; lastLevel = null; setUrl(null); A.pendingCode = ''; input.unlock(); input.enabled = true; ui.room = null; game.players.clear(); game.menu(); ui.show('menu'); }
function startLevel(m) {
  const raft = RAFT_IDS.includes(m.id); document.body.classList.toggle('rafting', raft); document.querySelector('#touch .big').textContent = raft ? '💨' : '⬆️';
  lastLevel = m; podiumShown = false; const lobby = m.id === 'lobby'; game.load(m); ui.show(lobby ? 'room' : 'game'); input.enabled = true; if (lobby) input.unlock();
  if (!lobby) { if (game.intro) { ui.intro(m); ui.waiting(m.wait || []); } if (game.level.type === 'ball') ui.score(m.goals, m.team); if (!m.play) ui.toast('Spectating until the next round'); if (input.device === 'keys') input.lock(); }
}

net.on('open', () => { ui.offline(false); if (wanted || inRoom) { const c = wanted || ui.room?.code; wanted = ''; if (c) A.join(c); } })
  .on('lost', () => { ui.offline(true); sound.stopAll(); })
  .on('joined', (m) => { inRoom = true; ui.n = game.n = m.n; setUrl(m.code); sound.fx('check'); if (m.back) ui.toast('Welcome back!'); })
  .on('left', () => {})
  .on('kicked', () => { toMenu(); ui.modal('You were removed', 'The host flushed you. It happens to the best of us.'); })
  .on('err', (m) => { sound.fx('err'); if (m.code === 'noroom' && inRoom) toMenu(); if (m.code === 'noroom') setUrl(null); ui.toast(m.m); })
  .on('room', (m) => { const before = ui.room; ui.n = game.n; ui.updateRoom(m); game.setPlayers(m.players); if (m.phase === 'play' && before?.phase === 'intro') game.phase = 'play'; })
  .on('level', (m) => { if (ui.screen === 'locker' && m.id === 'lobby') { lastLevel = m; return; } if (m.round === 1 && m.phase === 'intro') score = 0; startLevel(m); })
  .on('go', (m) => { if (game.mode !== 'game') return; game.setGo(m.go, m.end); ui.waiting(m.wait); })
  .on('results', (m) => { game.phase = 'results'; const r = m.rows.find((q) => q.n === game.n); if (r) score = r.total; ui.results(m, net.now()); })
  .on('podium', (m) => { if (podiumShown) return; podiumShown = true; const i = m.rows.findIndex((r) => r.n === game.n), gain = i >= 0 ? reward(score, i === 0 && m.rows.length > 1) : 0; game.podium(m.rows); ui.podium(m.rows, gain); sound.fx(i === 0 ? 'win' : 'coin'); })
  .on('chat', (m) => ui.chat(m.name, m.m)).on('sys', (m) => ui.chat(null, m.m)).on('hurry', (m) => { game.end = m.end; if (m.ot) { ui.banner('GOLDEN GOAL!', 'Next one wins it', 2200, 'good'); sound.fx('go'); } else ui.toast('Hurry up! Time is leaking out'); })
  .on('finish', (m) => game.onFinish(m)).on('out', (m) => game.onOut(m)).on('blast', (m) => game.onBlast(m)).on('tile', (m) => game.onTile(m)).on('door', (m) => game.onDoor(m)).on('pick', (m) => game.onPick(m)).on('cork', (m) => game.onCork(m)).on('bombs', (m) => game.onBombs(m)).on('boom', (m) => game.onBoom(m)).on('emote', (m) => game.onEmote(m)).on('goal', (m) => game.onGoal(m)).on('raft', (m) => game.onRaft(m)).on('raftDone', (m) => game.onRaftDone(m)).on('roundEnd', (m) => game.onRoundEnd(m));

// gameplay messages can arrive while the locker preview is open; ignore them there
for (const k of ['finish', 'out', 'blast', 'tile', 'door', 'pick', 'cork', 'bombs', 'boom', 'emote', 'goal', 'raft', 'raftDone', 'roundEnd']) { const f = net.h[k]; net.h[k] = (m) => { if (game.mode === 'game') f(m); }; }

input.onKeyUp = (e) => { if (e.code === 'Tab') ui.board(false); };
input.onKey = (e) => {
  if (e.code === 'Tab' && ui.screen === 'game' && !ui.modalEl) { ui.board(true); return true; }
  if (ui.screen !== 'game' && ui.screen !== 'room') { if (e.code === 'Escape') { if (ui.modalEl) ui.closeModal(); else if (ui.screen === 'locker') A.backFromLocker(); } return false; }
  if (e.code === 'Escape') { if (ui.modalEl) ui.closeModal(); else if (ui.screen === 'game') ui.pause(); return true; }
  if (ui.modalEl) return false; if (e.code === 'KeyR' && ui.screen === 'room') { A.ready(!ui.room?.players.find((p) => p.n === ui.n)?.ready); return true; }
  if (e.code === 'Enter' || e.code === 'KeyT') { if (e.target.closest?.('button')) return false; ui.openChat(); return true; }
  const d = /^Digit([1-6])$/.exec(e.code); if (d && EMOTES[d[1] - 1]) { game.emote(d[1] - 1); return true; } return false;
};
// Esc releases pointer lock before any keydown reaches us, so treat that as "pause"
input.onLock = (on) => { if (!on && ui.screen === 'game' && !ui.blocking() && !ui.lay.results && !ui.lay.podium && document.hasFocus()) ui.pause(); };
for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, () => sound.unlock(), { passive: true });
addEventListener('touchstart', () => { if (!document.body.classList.contains('is-touch')) { document.body.classList.add('is-touch'); input.device = 'touch'; if (['game', 'room'].includes(ui.screen)) document.getElementById('touch').hidden = false; } }, { passive: true });
setInterval(() => { if (ui.screen === 'room') ui.lobbyTick(); }, 100); setInterval(save, 15000); addEventListener('beforeunload', save);

game.menu(); ui.show('menu'); input.enabled = true; net.connect(() => ({ name: me.name, cos: me.cos, token }));
// A hidden tab gets no animation frames. Keep the body simulated so nobody turns into an immortal statue.
setInterval(() => { if (document.hidden && game.mode === 'game') { const n = performance.now(), dt = Math.min(1, (n - last) / 1000); last = n; try { game.frame(dt); } catch (e) { console.error(e); } } }, 250);
let last = performance.now();
function loop(t) { const dt = Math.min(0.1, Math.max(0.001, (t - last) / 1000)); last = t; try { game.frame(dt); } catch (e) { console.error(e); } requestAnimationFrame(loop); }
requestAnimationFrame(loop); setTimeout(() => boot.classList.add('off'), 250); setTimeout(() => boot.remove(), 900);
if (import.meta.env.DEV || url.searchParams.has('debug')) window.__game = { game, engine, net, ui, input, sound, me, A };
