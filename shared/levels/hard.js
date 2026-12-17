// On-foot levels for people who said the others were too easy.
import { LevelBuilder } from './builder.js';
import { TAU, clamp } from '../math.js';

const fract = (v) => v - Math.floor(v);

// ---------------------------------------------------------------------------------------------
/** A floor of cheese. Half of it is hollow, nobody knows which half, and finding out is a group activity. */
export function cheese(seed) {
  const b = new LevelBuilder({
    id: 'cheese', type: 'race', name: 'Cut the Cheese', theme: 'cheese', time: 150, icon: '🧀', hard: true,
    goal: 'Find the solid slices!', tip: 'Hollow slices drop you. Solid ones glow for a moment when somebody stands on them, so watch the leaders and remember.',
  }, seed);
  const R = b.R, S = 3.2, tiles = b.L.tiles = []; b.L.tileBox = [3.0, 0.8]; b.L.tileDelay = 0.1;
  b.slab(0, 0, 4, 20, 24, { c: 'a', m: 'check', c2: '#fff3c4' });
  b.spawnGrid(0, 0.1, 9, 8, 2.2, 3); b.checkpoint(0, 0, 8, 20, 16, 4); b.way(0, 0, 8, 5).way(0, 0, 14.6, 3);
  /** cols x rows of slices with one winding way through, plus a few solid ones that lead nowhere. */
  const floor = (z0, cols, rows, mind = {}) => {
    const at = (c, r) => [(c - (cols - 1) / 2) * S, z0 + (r + 0.5) * S], key = (c, r) => r * cols + c, path = []; let c = Math.floor(R() * cols);
    for (let r = 0; r < rows; r++) {
      path.push([c, r]); if (r === 0 || r === rows - 1) continue;
      let n = R.pick([0, 1, 1, 2, 2, 3]), d = c === 0 ? 1 : c === cols - 1 ? -1 : R() < 0.5 ? 1 : -1; while (n-- > 0 && c + d >= 0 && c + d < cols) { c += d; path.push([c, r]); }
    }
    const solid = new Set(path.map(([a, r]) => key(a, r))), base = tiles.length; for (let i = 0; i < Math.round(cols * rows * 0.07); i++) solid.add(key(Math.floor(R() * cols), 1 + Math.floor(R() * (rows - 2))));
    for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) { const [x, z] = at(q, r), i = tiles.length, p = b.slab(x, 0, z, 3.0, 3.0, { h: 0.8, tile: i, c: '#ffc93c', m: 'crumpet', hide: true, b: 0.1 }); tiles.push({ x, y: 0, z, layer: 0, piece: p.i, real: solid.has(key(q, r)) }); }
    path.forEach(([q, r], i) => {
      const [x, z] = at(q, r), [pq, pr] = path[i - 1] || [q, -1]; b.way(x, 0, z, 0.22);
      const way = b.L.path[b.L.path.length - 1]; if (mind[r] && path[i + 1]?.[1] === r + 1) way.mind = { ...mind[r], z: z0 + (r + 1) * S };
      way.lies = [[pq - 1, pr], [pq + 1, pr], [pq, pr + 1], ...(i ? [] : [[q - 1, 0], [q + 1, 0]])].filter(([a, e]) => a >= 0 && a < cols && e >= 0 && e < rows && !solid.has(key(a, e))).map(([a, e]) => base + key(a, e));
    });
    return z0 + rows * S;
  };
  let z = floor(16.1, 5, 7);
  b.slab(0, 0, z + 4.2, 18, 8.2, { c: 'b', m: 'check', c2: '#ffffff' }); b.checkpoint(0, 0, z + 4.2, 18, 8, 3); b.way(0, 0, z + 4.2, 4); b.beans(-6, 0, z + 4); b.cork(6, 0, z + 4);
  const z2 = z + 8.4; const ball = (r, period) => { const m = b.L.motions.length; b.plungerPendulum(0, 0, z2 + S * r, { period, ph: R(), amp: 0.95 }); return { m, at: [0, -9.4, 0], hx: 1.45, r: 1.45 }; };
  z = floor(z2, 6, 8, { 2: ball(3, 3.8), 5: ball(6, 3.4) });
  b.slab(0, 0, z + 4.2, 18, 8.2, { c: 'b', m: 'check', c2: '#ffffff' }); b.checkpoint(0, 0, z + 4.2, 18, 8, 3); b.way(0, 0, z + 4.2, 4); b.burrito(0, 0, z + 5); b.beans(6, 0, z + 4);
  const z3 = z + 8.4, wheels = {};
  for (const [r, per] of [[1, 3.9], [4, 3.4]]) { // whole cheeses, rolling to and fro
    const ph = R(), m = b.motion((t, p, q) => { const a = Math.sin((t / per + ph) * TAU) * 11; p[0] = a; p[1] = 1.25; p[2] = z3 + S * (r + 1); const k = -a / 1.25 / 2; q[0] = 0; q[1] = 0; q[2] = Math.sin(k); q[3] = Math.cos(k); });
    b.cyl(0, 0, 0, 1.25, 1.5, { motion: m, rx: Math.PI / 2, c: '#ff5a3c', m: 'wheel', hit: 11, why: 'cheese wheel' }); wheels[r] = { m, at: [0, 0, 0], hx: 1.25, r: 0.75 };
  }
  z = floor(z3, 7, 7, wheels);
  b.slab(0, 0, z + 7.2, 24, 14.2, { c: 'e', m: 'check', c2: '#ffffff' }); b.finish(0, 0, z + 8, 24, 12); b.way(0, 0, z + 8, 5); b.deco('arch', 0, 0, z + 2.4, { w: 18 });
  b.deco('moon', 34, 34, z + 60, { s: 17 }); for (const [x, q, s] of [[-19, 22, 4.5], [20, 46, 5.5], [-21, 74, 5], [21, 100, 4.5]]) b.deco('wedge', x, -8, q, { s, ry: x * 0.3 });
  for (const [x, q, s, ry] of [[-16, 45, 2.6, 1.2], [17, 78, 2.8, -1.3], [-15, 8, 2.2, 0.9], [15, 12, 2, -0.8], [-17, 108, 3, 1.4]]) b.deco('mouse', x, -3, q, { s, ry, float: false });
  for (let i = 0; i < 6; i++) b.deco('wedge', (i % 2 ? 1 : -1) * (36 + R() * 16), -14, i * 24, { s: 11 + R() * 7, ry: R() * 6 }); b.deco('balloon', -18, 16, 60, { s: 3 });
  return b.done();
}

// ---------------------------------------------------------------------------------------------
/** Everything in this mill is round, wet, and turning. */
export function logs(seed) {
  const b = new LevelBuilder({
    id: 'logs', type: 'race', name: 'Drop a Log', theme: 'mill', time: 150, icon: '🪵', hard: true,
    goal: 'Run the log mill. Stay on top!', tip: 'A turning log carries you with it, so steer against the spin. Keep your gas for when that does not work.',
  }, seed);
  const R = b.R, B = '#b5763f', ROT = [Math.PI / 2, 0, 0];
  /** A log lying along the course. turn(t) = its angle. */
  const along = (x, z0, z1, r, turn, c = B) => {
    const [wx, wy, wz] = b.w(x, -r, (z0 + z1) / 2), m = b.motion((t, p, q) => { const a = turn(t) / 2; p[0] = wx; p[1] = wy; p[2] = wz; q[0] = q[1] = 0; q[2] = Math.sin(a); q[3] = Math.cos(a); });
    b.cyl(0, 0, 0, r, z1 - z0, { motion: m, rx: ROT[0], c, m: 'bark' });
    for (let i = 0; i < 3; i++) b.cyl(0, 0, (i - 1) * (z1 - z0) * 0.34, r + 0.05, 0.5, { motion: m, rx: ROT[0], c: ['c', 'b', 'd'][i], m: 'stripe', noCol: true });
  };
  /** A roller lying across it, turning against the runner. */
  const across = (y, z, r, w, half) => { const m = b.spin(0, y - r, z, w, { axis: 'x', ph: R() * 6 }); b.cyl(0, 0, 0, r, half * 2, { motion: m, rz: Math.PI / 2, c: B, m: 'bark' }); for (const s of [-1, 1]) b.cyl(s * half * 0.6, 0, 0, r + 0.05, 0.6, { motion: m, rz: Math.PI / 2, c: 'c', m: 'stripe', noCol: true }); };
  const rest = (y, z0, z1, w = 16, c = 'b') => { b.slab(0, y, (z0 + z1) / 2, w, z1 - z0, { c, m: 'check', c2: '#fff3dc' }); b.checkpoint(0, y, (z0 + z1) / 2, w, z1 - z0, 3); };
  b.slab(0, 0, 4, 20, 24, { c: 'a', m: 'check', c2: '#ffffff' }); b.spawnGrid(0, 0.1, 9, 8, 2.2, 3); b.checkpoint(0, 0, 8, 20, 16, 4); b.way(0, 0, 8, 5);
  // A: three logs side by side, each with its own opinion
  const spins = R.shuffle([1.15, -1.5, 1.8]), lane = spins.indexOf(1.15); spins.forEach((w, i) => along((i - 1) * 5.6, 16.6, 37, 1.75, (t) => w * t));
  b.way((lane - 1) * 5.6, 0, 15, 0.3); for (let z = 18; z < 37; z += 2) b.way((lane - 1) * 5.6, 0, z, 0.12); b.beans((lane === 1 ? 1 : 0) * 5.6, 0, 27);
  rest(0, 37.4, 44); b.way(0, 0, 40.5, 4);
  // B: rollers that run the wrong way
  for (let i = 0; i < 5; i++) { across(0, 47 + i * 4.3, 1.45, -(2.1 + i * 0.22), 6.5); b.way(R.range(-3, 3), 0, 47 + i * 4.3, 0.4); }
  rest(0, 67, 73, 16, 'e'); b.way(0, 0, 70, 4); b.cork(5, 0, 70); b.beans(-5, 0, 70);
  // C: the saw floor, with a battering ram on the way out
  b.slab(0, 0, 87, 14, 27.6, { c: 'a', m: 'stripe', c2: '#ffe0a8' });
  for (let i = 0; i < 4; i++) {
    const z = 77 + i * 5.2, m = b.slide(i % 2 ? 2.6 : -2.6, 0.25, z, 4.2, 0, 0, 3.4 - i * 0.2, R()); b.cyl(0, 0, 0, 1.75, 0.34, { motion: m, rx: ROT[0], c: '#dfe7f2', m: 'saw', hit: 12, why: 'saw', s: i % 2 ? 1 : -1 });
    b.box(i % 2 ? 2.6 : -2.6, 0.02, z, 9.4, 0.08, 0.5, { c: '#3a2433', m: 'foam', b: 0.03, noCol: true }); b.way(i % 2 ? -5.6 : 5.6, 0, z, 0.5);
  }
  { const L = 8.6, y = L + 1.35, z = 97.6, m = b.swing(0, y, z, 0.85, 3.4, { ph: R() }); b.way(0, 0, 94.4, 1.6); b.L.path[b.L.path.length - 1].mind = { m, at: [0, -L, 0], hx: 2.8, r: 0.95, z }; for (const s of [-1, 1]) b.cyl(s * 1.9, -L / 2, 0, 0.12, L, { motion: m, c: '#d8b27c', m: 'wood', noCol: true }); b.cyl(0, -L, 0, 0.95, 5.6, { motion: m, rz: Math.PI / 2, c: B, m: 'bark', hit: 13, why: 'battering ram' }); for (const s of [-1, 1]) b.cyl(s * 9.4, y / 2 - 1, z, 0.35, y + 2, { c: 'd', m: 'stripe', noCol: true }); b.box(0, y + 0.2, z, 19.6, 0.7, 0.7, { c: 'd', m: 'stripe', noCol: true }); }
  rest(0, 101, 107); b.way(0, 0, 104, 3); b.burrito(0, 0, 105.4);
  // D: logs rolling down the hill, half a hill at a time
  const z0 = 107, z1 = 147, y1 = 11, slope = (z) => (z - z0) / (z1 - z0) * y1, cosA = Math.cos(Math.atan2(y1, z1 - z0)), r = 0.64;
  b.ramp(0, 0, z0, y1, z1, 15, { c: 'a', m: 'stripe', c2: '#cfeaa8', h: 2 }); for (const x of [-7.9, 7.9]) b.box(x, 0.8 + y1 / 2, (z0 + z1) / 2, 0.8, 2, Math.hypot(z1 - z0, y1), { c: 'd', m: 'wood', rx: -Math.atan2(y1, z1 - z0) });
  const v = 6.9, gap = 22, len = z1 - z0 + 10, n = Math.ceil(len / gap) + 1, ph = [R(), 0]; ph[1] = ph[0] + 0.5;
  for (const k of [0, 1]) for (let j = 0; j < n; j++) {
    const x = k ? 3.65 : -3.65, m = b.motion((t, p, q) => { const d = fract(t * v / (gap * n) + (j + ph[k]) / n) * gap * n, z = z1 - 1 - d; if (d > len) { p[0] = x; p[1] = -80; p[2] = z0; q[0] = q[1] = q[2] = 0; q[3] = 1; return; } p[0] = x; p[2] = z; p[1] = z > z0 ? slope(z) + r / cosA : r; const a = -d / r; q[0] = Math.sin(a / 2); q[1] = q[2] = 0; q[3] = Math.cos(a / 2); });
    b.cyl(0, 0, 0, r, 7, { motion: m, rz: Math.PI / 2, c: j % 2 ? '#a5652f' : '#c5864c', m: 'bark', hit: 12, why: 'rolling log' });
  }
  for (const z of [112, 120, 128, 136, 144]) b.way(R.pick([-3.6, 3.6]), slope(z), z, 1.2); b.beans(0, slope(127), 127);
  rest(y1, 147, 154, 16, 'e'); b.way(0, y1, 151, 2);
  // E: one long log that cannot make up its mind
  b.at(0, y1, 0, 0, () => { const q = R() * 6; along(0, 154.6, 169.4, 1.5, (t) => 2.2 * Math.sin(t * 1.1 + q), '#c98a4b'); along(0, 173.6, 188, 1.35, (t) => 2.5 * Math.sin(t * 1.2 + q + 2), '#d89c5c'); });
  b.slab(0, y1, 171.5, 6, 3.6, { c: 'e', m: 'check', c2: '#ffffff' }); b.checkpoint(0, y1, 171.5, 6, 3.6, 3);
  for (let z = 156; z < 188; z += 2) b.way(0, y1, z, 0.1);
  b.slab(0, y1, 197, 20, 17.4, { c: 'b', m: 'check', c2: '#ffffff' }); b.finish(0, y1, 198, 20, 14); b.way(0, y1, 198, 4); b.deco('arch', 0, y1, 191, { w: 16 });
  for (let i = 0; i < 26; i++) b.deco('pine', (i % 2 ? 1 : -1) * (17 + R() * 26), -10, i * 8 - 4, { s: 4 + R() * 5 });
  b.deco('mill', -31, -10, 92, { s: 11, ry: 1.2 }); b.deco('mill', 32, -10, 30, { s: 9, ry: -1.1 }); b.deco('woodpile', 19, -9, 66, { s: 4, ry: 0.4 }); b.deco('woodpile', -18, -9, 24, { s: 3.6, ry: -0.5 }); b.deco('woodpile', 19, -9, 150, { s: 5, ry: 1.2 });
  b.deco('beaver', -13, 0.2 - 2, 41, { s: 2.3, ry: 1.3 }); b.deco('beaver', 13.5, -1.8, 88, { s: 2.6, ry: -1.5 }); b.deco('beaver', -13, y1 - 2, 152, { s: 2.6, ry: 1.6 }); b.deco('balloon', 18, 22, 120, { s: 3.4 });
  return b.done();
}

// ---------------------------------------------------------------------------------------------
export const WALL = { far: 27, back: 17, h: 7.4, tall: 6, low: 1.2, slots: 4, cols: 6, w: 3 };
/** Where wall w is at round time t. Walls come from in front (dir 1) or from behind (dir -1). */
export const wallZ = (w, t) => w.dir * (w.at - t) * w.v;

/** Walls with holes in them. Find the hole. */
export function squeaky(seed) {
  const b = new LevelBuilder({
    id: 'squeaky', type: 'survival', name: 'Squeaky Bum Time', theme: 'gameshow', time: 100, icon: '🧱', hard: true, noRespawn: true, blastMul: 0.5, // at full strength one good toot empties the stage
    goal: 'Get through the holes in the walls!', tip: 'Find the gap before the wall finds you. Low bits can be jumped. Later on they come from behind as well.',
  }, seed);
  const R = b.R, { far, back, h, tall, low, slots, cols, w } = WALL, SHRINK = 45, walls = b.L.walls = [];
  b.slab(0, 0, 0, cols * w, 8, { c: 'a', m: 'check', c2: '#ffffff', h: 1.8 }); for (const s of [-1, 1]) b.slab(0, -0.02, s * 5.6, cols * w, 3.2, { c: 'b', m: 'stripe', h: 1.5, vanishAt: SHRINK });
  for (let n = 0, at = 6.5, hole = 2; at < 112; n++) {
    const v = Math.min(13.5, 5.6 + n * 0.22), pat = Array(cols).fill(2), open = n < 4 ? 3 : n < 14 ? 2 : 1, lows = n < 2 ? 0 : n < 22 ? 1 + Math.floor(R() * 2) : 1;
    hole = clamp(hole + R.pick([-3, -2, -1, 1, 2, 3]), 0, cols - 1); pat[hole] = 0; for (let i = 1; i < open; i++) pat[Math.floor(R() * cols)] = 0; for (let i = 0; i < lows; i++) { const q = Math.floor(R() * cols); if (pat[q]) pat[q] = 1; }
    walls.push({ at, v, dir: n > 8 && R() < 0.42 ? -1 : 1, pat }); at += Math.max(1.75, 3.8 - n * 0.068);
  }
  // a handful of real walls, dealt out again and again
  for (let s = 0; s < slots; s++) { const mine = walls.filter((_, i) => i % slots === s); for (let c = 0; c < cols; c++) {
    const x = (c - (cols - 1) / 2) * w, m = b.motion((t, p, q) => {
      q[0] = q[1] = q[2] = 0; q[3] = 1; p[0] = x; p[1] = -70; p[2] = 0; let k = null; for (const a of mine) { if (t < a.at - far / a.v) break; k = a; }
      if (!k || t > k.at + back / k.v || !k.pat[c]) return; p[2] = wallZ(k, t); p[1] = (k.pat[c] === 1 ? low : tall) - h / 2 - Math.max(0, (t - k.at - (back - 3) / k.v) * k.v) * 1.5; // sinks away once it has gone by
    });
    b.box(0, 0, 0, w - 0.04, h, 1.1, { motion: m, c: ['c', 'd', 'e'][(c + s) % 3], m: 'stripe', c2: '#ffffff', b: 0.2, kind: 'wall' });
  } }
  for (let i = 0; i < 16; i++) b.L.spawns.push({ x: (i % 8 - 3.5) * 2.1, y: 0.1, z: i < 8 ? -1.4 : 1.4, yaw: 0 }); b.L.radius = 9; b.L.shrink = SHRINK;
  for (const s of [-1, 1]) { b.deco('stands', s * 27, -6, 0, { ry: -s * Math.PI / 2, w: 50, c: s > 0 ? '#ff4fa3' : '#37c8ff' }); b.deco('flood', s * 21, -6, 30, {}); b.deco('speaker', s * 15, -5, 34, { s: 6, ry: Math.PI + s * 0.4 }); b.deco('balloon', s * 17, 15, -18, { s: 2.8 }); }
  b.deco('sign', 0, 10, 44, { s: 1, text: 'SQUEAKY BUM TIME' }); b.deco('toilet', -20, -8, -32, { s: 7, ry: 0.5 }); b.deco('duck', 21, -8.6, -30, { s: 8, ry: -0.6, float: true });
  return b.done();
}
