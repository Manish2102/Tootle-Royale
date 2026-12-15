import { LevelBuilder } from './builder.js';
import { TAU, smooth, clamp } from '../math.js';

const fract = (v) => v - Math.floor(v);

// ---------------------------------------------------------------------------------------------
export function crumpets(seed) {
  const b = new LevelBuilder({
    id: 'crumpets', type: 'survival', name: 'Crumpet Collapse', theme: 'breakfast', time: 120, icon: '🍞', killY: -25.5, noRespawn: true,
    goal: 'Do not fall in the syrup!', tip: 'Crumpets crumble when stepped on. Keep moving, or steal the floor from someone else.',
  }, seed);
  const R = 1.45, ap = R * Math.sqrt(3), tiles = b.L.tiles = [];
  [[0, 5], [-9, 6], [-18, 6]].forEach(([y, rings], layer) => {
    for (let q = -rings; q <= rings; q++) for (let r = Math.max(-rings, -q - rings); r <= Math.min(rings, -q + rings); r++) {
      const x = R * 1.5 * q, z = ap * (r + q / 2), i = tiles.length;
      const p = b.disc(x, y, z, R * 0.98, { h: 0.7, tile: i, c: ['#f2b263', '#e98a5b', '#ffd27a'][layer], m: 'crumpet', hide: true });
      tiles.push({ x, y, z, layer, piece: p.i });
    }
  });
  b.L.tileR = R; b.L.radius = 15;
  const ring = tiles.filter((t) => t.layer === 0 && Math.hypot(t.x, t.z) > 6.5);
  ring.sort((p, q) => Math.atan2(p.x, p.z) - Math.atan2(q.x, q.z));
  for (let i = 0; i < 16; i++) { const t = ring[Math.floor((i / 16) * ring.length)]; b.L.spawns.push({ x: t.x, y: 0.1, z: t.z, yaw: Math.atan2(-t.x, -t.z) }); }
  b.deco('toaster', -34, -26, -20, { s: 14, ry: 0.9 }); b.deco('can', 34, -26, -14, { s: 12, ry: 0.4 }); b.deco('burrito', 30, -18, 26, { s: 12 }); b.deco('roll', -32, -20, 26, { s: 10, ry: 1 });
  b.deco('egg', 0, -27, -42, { s: 13 }); b.deco('egg', 12, -27, 44, { s: 10 }); b.deco('balloon', 18, 12, -20, { s: 3 }); b.deco('balloon', -20, 10, 16, { s: 3 });
  return b.done();
}

// ---------------------------------------------------------------------------------------------
export function bidet(seed) {
  const b = new LevelBuilder({
    id: 'bidet', type: 'survival', name: 'Bidet of Doom', theme: 'spa', time: 120, icon: '🚿', noRespawn: true,
    goal: 'Stay on the bidet!', tip: 'Jump the low arm. Do NOT jump into the high arm. Geysers are exactly as rude as they look.',
  }, seed);
  const R = b.R, OUTER = 40, MIDDLE = 75;
  b.disc(0, 0, 0, 5.6, { c: 'e', m: 'rings', h: 2 });
  b.disc(0, -0.03, 0, 9.8, { c: 'a', m: 'rings', h: 1.7, vanishAt: MIDDLE });
  b.disc(0, -0.06, 0, 14, { c: 'b', m: 'rings', h: 1.4, vanishAt: OUTER });
  b.cyl(0, 1.3, 0, 1.1, 2.6, { c: 'd', m: 'stripe' }); b.ball(0, 3.1, 0, 1.2, { c: 'c', m: 'dots' });
  const s = R() < 0.5 ? 1 : -1;
  const m = b.spin(0, 0, 0, 0.8 * s, { acc: 0.022 * s, ph: 0.4, drop: 8 });
  for (const k of [0, Math.PI]) b.box(Math.sin(k) * 7.4, 0.55, Math.cos(k) * 7.4, 0.75, 0.75, 14.2, { motion: m, ry: k, c: 'c', m: 'stripe', hit: 12, why: 'low arm', b: 0.36 });
  const m2 = b.spin(0, 0, 0, -0.6 * s, { acc: -0.015 * s, ph: 2, drop: 8 });
  b.box(0, 2.75, 7.4, 0.8, 0.8, 14.2, { motion: m2, c: 'd', m: 'stripe', hit: 11, why: 'high arm', b: 0.36 });
  // geysers: a nozzle pops up with a whoosh on a seeded timetable
  b.L.geysers = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + R() * 0.6, d = i % 2 ? 4 : 7.6 + R() * 3.6, per = 7 + R() * 4, ph = R(), x = Math.sin(a) * d, z = Math.cos(a) * d;
    const gm = b.motion((t, p, q) => {
      const u = fract(t / per + ph); let y = -1.4;
      if (t > 4 && u > 0.8) y = u < 0.83 ? -1.4 + smooth((u - 0.8) / 0.03) * 1.15 : u < 0.95 ? -0.25 : -0.25 - ((u - 0.95) / 0.05) * 1.15;
      p[0] = x; p[1] = y; p[2] = z; q[0] = q[1] = q[2] = 0; q[3] = 1;
    });
    const gone = d > 9.8 ? OUTER : d > 5.6 ? MIDDLE : undefined;
    b.cyl(0, 0, 0, 1.15, 0.9, { motion: gm, c: '#ffffff', m: 'nozzle', bounce: 15, kind: 'geyser', vanishAt: gone });
    b.L.geysers.push({ x, z, per, ph, gone: gone ?? Infinity });
  }
  b.spawnRing(8.2, 0.1); b.L.radius = 13;
  b.deco('toilet', -30, -9, -16, { s: 12, ry: 1 }); b.deco('duck', 28, -8.6, -20, { s: 11, ry: -0.8, float: true }); b.deco('duck', -22, -8.6, 26, { s: 7, ry: 2, float: true }); b.deco('roll', 30, -4, 20, { s: 9, ry: 0.5 });
  b.deco('plunger', 6, -9, -36, { s: 11 }); b.deco('bubbles', 0, -8, 0, { w: 80, d: 80, n: 80 }); b.deco('candy', 8, -9, 34, { s: 9 });
  return b.done();
}

// ---------------------------------------------------------------------------------------------
export function tag(seed) {
  const b = new LevelBuilder({
    id: 'tag', type: 'tag', name: 'Pass the Gas', theme: 'disco', time: 110, icon: '💣',
    goal: 'Do not be holding the stink bomb when it blows!', tip: 'Touch somebody to pass it on. Friendship is temporary.',
  }, seed);
  const H = 22;
  b.slab(0, 0, 0, H * 2, H * 2, { c: 'a', m: 'dance', c2: '#ff4fd8', h: 2 });
  for (const [x, z, w, d] of [[0, H, H * 2 + 2, 1.4], [0, -H, H * 2 + 2, 1.4], [H, 0, 1.4, H * 2 + 2], [-H, 0, 1.4, H * 2 + 2]]) { b.box(x, 1.2, z, w, 3.2, d, { c: 'd', m: 'stripe' }); b.box(x, 13, z, w, 22, d, { hide: true }); }
  b.slab(0, 3.2, 0, 9, 9, { c: 'b', m: 'check', c2: '#ffb3ee', h: 3.2 });
  for (let k = 0; k < 4; k++) b.at(0, 0, 0, k * Math.PI / 2, () => {
    if (k % 2 === 0) b.ramp(0, 3.2, 4.4, 0, 13, 4.6, { c: 'c', m: 'stripe' });
    b.whoopee(14.5, 0.25, 14.5, 2.5, 15.5, { c: ['#ff5fa2', '#22d3ee', '#a3ff5e', '#ffcc33'][k] });
    b.slab(15.5, 2.4, 0, 6, 7, { c: 'e', m: 'foam', h: 2.4 }); b.slab(9.6, 1.1, 8.4, 2.6, 2.6, { c: 'd', h: 1.1 }); b.cyl(-8, 1.6, 15, 0.9, 3.2, { c: 'c', m: 'stripe' });
    b.beans(10, 0, 17);
  });
  b.sweeper(0, 3.2, 0, 4, 1.2, { c: 'd', hit: 9 });
  b.cork(0, 2.4, 15.5); b.cork(0, 2.4, -15.5); b.burrito(15.5, 2.4, 0);
  b.spawnRing(17.5, 0.1); b.L.radius = 20;
  b.deco('discoball', 0, 17, 0, { s: 3.4 }); b.deco('speaker', -30, -4, -10, { s: 9, ry: Math.PI / 2 }); b.deco('speaker', 30, -4, 10, { s: 9, ry: -Math.PI / 2 }); b.deco('speaker', 8, -4, -30, { s: 9, ry: 0 });
  b.deco('balloon', 24, 14, 24, { s: 3 }); b.deco('balloon', -24, 12, 24, { s: 3 });
  return b.done();
}

// ---------------------------------------------------------------------------------------------
export function fartball(seed) {
  const b = new LevelBuilder({
    id: 'fartball', type: 'ball', name: 'Fartball', theme: 'stadium', time: 120, icon: '⚽', team: true, teams: 2, goals: 4,
    goal: 'Blast the giant ball into the enemy goal!', tip: 'A Cheek Blast is the best shot in the game.',
  }, seed);
  const W = 19, D = 28, g = 6;
  b.slab(0, 0, 0, W * 2, D * 2 + 12, { c: 'a', m: 'pitch', c2: '#4cb83f', h: 2 });
  for (const s of [-1, 1]) {
    const c = s > 0 ? 'd' : 'c';
    b.box(s * (W + 0.6), 1.3, 0, 1.4, 3, D * 2 + 12, { c, m: 'stripe' }); b.box(s * (W + 0.6), 14, 0, 1.4, 24, D * 2 + 12, { hide: true });
    for (const q of [-1, 1]) {
      const w = W - g;
      b.box(q * (g + w / 2), 2, s * (D + 0.6), w, 4.4, 1.4, { c, m: 'stripe' }); b.box(q * (g + w / 2), 14, s * (D + 0.6), w, 22, 1.4, { hide: true });
      b.box(q * (W - 1.6), 2, s * (D - 1.6), 6.4, 4.4, 1, { ry: q * s * Math.PI / 4, c: 'b', m: 'foam' });
      b.cyl(q * g, 2.7, s * D, 0.4, 5.6, { c: 'b' });
      b.box(q * (g + 0.6), 3, s * (D + 3), 0.8, 7, 5.4, { c, m: 'net' });
    }
    b.box(0, 15.3, s * (D + 0.6), g * 2, 19.6, 1.4, { hide: true }); b.box(0, 5.6, s * D, g * 2 + 1, 0.8, 0.8, { c: 'b' });
    b.box(0, 3, s * (D + 5.4), g * 2 + 2, 7, 0.8, { c, m: 'net' });
    b.whoopee(s * 14, 0.2, 0, 2.2, 14, { c: s > 0 ? '#2ec4ff' : '#ff4d6d' });
    b.beans(s * 8, 0, 12); b.beans(s * 8, 0, -12);
  }
  b.burrito(0, 0, 0);
  b.L.ball = { r: 1.9, home: [0, 7, 0], goalZ: D + 1.8, goalW: g, goalH: 5.4 };
  b.L.teamSpawns = [0, 1].map((t) => Array.from({ length: 8 }, (_, i) => ({ x: ((i % 4) - 1.5) * 5, y: 0.1, z: (t ? 1 : -1) * (12 + Math.floor(i / 4) * 5), yaw: t ? Math.PI : 0 })));
  b.L.spawns = b.L.teamSpawns.flat(); b.L.radius = 18;
  for (const s of [-1, 1]) { b.deco('stands', s * 30, -3, 0, { ry: -s * Math.PI / 2, w: 60, c: s > 0 ? '#2ec4ff' : '#ff4d6d' }); b.deco('flood', s * 25, -2, -34, { s: 1 }); b.deco('flood', s * 25, -2, 34, { s: 1 }); }
  b.deco('duck', 0, -4, -58, { s: 10, ry: 0 }); b.deco('can', -20, -6, 56, { s: 9 }); b.deco('balloon', 16, 18, -44, { s: 4 }); b.deco('balloon', -16, 20, 44, { s: 4 });
  return b.done();
}

// ---------------------------------------------------------------------------------------------
export function lobby(seed) {
  const b = new LevelBuilder({ id: 'lobby', type: 'lobby', name: 'Waiting Room', theme: 'candy', time: 0, icon: '🏝️', goal: '', tip: '' }, seed);
  b.disc(0, 0, 0, 22, { c: '#8fe388', m: 'pitch', c2: '#7dd876', h: 3 }); b.disc(0, -1.6, 0, 19, { c: '#e7b27a', m: 'foam', h: 4 }); b.disc(0, 0.05, 0, 5.5, { c: 'a', m: 'rings', h: 0.4 });
  b.whoopee(-13, 0.3, -6, 2.6, 17); b.whoopee(-16, 0.3, 2, 2, 14, { c: '#7c4dff' }); b.whoopee(-11.5, 0.3, 6, 1.7, 12, { c: '#2fd0b5' });
  b.slab(13, 5, -9, 6, 6, { c: 'b', m: 'check', c2: '#ffffff', h: 5 }); b.ramp(13, 5, -6.1, 0, 6, 4, { c: 'd', m: 'stripe' });
  b.at(10.2, 0, -9, -Math.PI / 2, () => b.ramp(0, 5, 0, 0.1, 9, 4, { c: '#bdf3ff', m: 'puddle', ice: true }));
  b.sweeper(8, 0, 13, 4, 1.1, { c: 'c', hit: 8 }); b.bumper(-4, 0, 15, 1); b.bumper(-8, 0, 14, 1, { c: 'e' }); b.bumper(-6, 0, 11.4, 1, { c: 'd' });
  const m = b.slide(0, 3.6, -15.5, 7, 1.6, 0, 7); b.slab(0, 0, 0, 5, 4, { motion: m, c: 'e', m: 'chevron', h: 1 });
  b.beans(0, 0, -9); b.burrito(13, 5, -9); b.cork(-15, 0, -12); b.beans(17, 0, 9);
  b.spawnRing(4, 0.2); b.checkpoint(0, 0, 0, 0.1, 0.1, 4); b.L.ball = { r: 1.5, home: [4, 6, 4] }; b.L.radius = 19;
  b.deco('toilet', -4.5, 0, -19, { s: 2.2, ry: 0 }); b.deco('tree', -18, 0, -11, { s: 2.6 }); b.deco('tree', 20, 0, 4, { s: 2.2 }); b.deco('tree', -17, 0, 11, { s: 2.8 }); b.deco('tree', 2, 0, 20, { s: 2.3 });
  b.deco('duck', -36, -9.4, -24, { s: 10, ry: 0.8, float: true }); b.deco('duck', 40, -9.4, 8, { s: 8, ry: -1.6, float: true }); b.deco('roll', 34, -4, -30, { s: 8, ry: 0.6 }); b.deco('can', -38, -8, 20, { s: 9, ry: 1.4 });
  b.deco('candy', 26, -10, 34, { s: 9 }); b.deco('candy', -20, -10, 38, { s: 8 });
  b.deco('balloon', -16, 13, -18, { s: 3 }); b.deco('balloon', 20, 15, -16, { s: 3.4 }); b.deco('balloon', 12, 17, 22, { s: 2.8 });
  return b.done();
}
