import { LevelBuilder } from './builder.js';
import { TAU } from '../math.js';

const fract = (v) => v - Math.floor(v);

// ---------------------------------------------------------------------------------------------
export function gauntlet(seed) {
  const b = new LevelBuilder({
    id: 'gauntlet', type: 'race', name: 'The Gassy Gauntlet', theme: 'candy', time: 120, icon: '🌀',
    goal: 'Reach the finish line!', tip: 'Tap jump again in mid-air to fart-jump over gaps.',
  }, seed);
  const R = b.R, dirs = R() < 0.5 ? 1 : -1;
  b.slab(0, 0, 4, 20, 24, { c: 'a', m: 'check', c2: '#ffffff' });
  b.spawnGrid(0, 0.1, 9, 8, 2.2, 3);
  b.checkpoint(0, 0, 8, 20, 16, 4); b.way(0, 0, 8);
  // A: sweepers
  b.slab(0, 0, 39, 18, 46, { c: 'b', m: 'stripe', c2: '#fff3b8' });
  b.sweeper(0, 0, 25, 8.2, 1.35 * dirs, { ph: R() * 6 });
  b.sweeper(0, 0, 39, 8.2, -1.65 * dirs, { ph: R() * 6, arms: 3, c: 'e' });
  b.sweeper(0, 0, 53, 8.2, 2.0 * dirs, { ph: R() * 6 });
  b.beans(-6, 0, 32); b.beans(6, 0, 46); b.cork(0, 0, 60);
  b.way(-4, 0, 25, 2).way(4, 0, 39, 2).way(-3, 0, 53, 2).way(0, 0, 61.5, 4);
  // B: beams + wrecking balls
  b.slab(0, 0, 72, 18, 8, { c: 'd', m: 'check', c2: '#ffffff' }); b.checkpoint(0, 0, 72, 18, 8, 4); b.way(0, 0, 70);
  const pick = R.pick([-6, 0, 6]);
  for (const x of [-6, 0, 6]) b.slab(x, 0, 89, 2.8, 26.4, { c: x ? 'a' : 'e', m: 'foam', h: 1 });
  b.plungerPendulum(0, 0, 82, { period: 3.4, ph: R() });
  b.plungerPendulum(0, 0, 89, { period: 3.0, ph: R() });
  b.plungerPendulum(0, 0, 96, { period: 2.7, ph: R() });
  b.beans(pick, 0, 89);
  b.way(pick, 0, 77, 0.4).way(pick, 0, 101, 0.4);
  b.slab(0, 0, 106, 18, 8, { c: 'd', m: 'check', c2: '#ffffff' }); b.checkpoint(0, 0, 106, 18, 8, 4); b.way(0, 0, 107);
  // C: sliding islands
  for (let i = 0; i < 3; i++) {
    const z = 115.5 + i * 8.5, dir = i % 2 ? -1 : 1;
    for (const x of [-5.5, 5.5]) {
      const m = b.slide(x, 0, z, 3.6 * dir, 0, 0, 4.6 + i * 0.4, R());
      b.slab(0, 0, 0, 5.6, 5.2, { motion: m, c: i % 2 ? 'e' : 'c', m: 'chevron', h: 1.2 });
    }
    b.way(i % 2 ? -4 : 4, 0, z, 1.2);
  }
  b.slab(0, 0, 143, 18, 9, { c: 'd', m: 'check', c2: '#ffffff' }); b.checkpoint(0, 0, 143, 18, 9, 4); b.way(0, 0, 141);
  b.burrito(0, 0, 144);
  // D: boxing glove alley
  b.slab(0, 0, 164, 7.4, 33.4, { c: 'b', m: 'stripe', c2: '#fff3b8' });
  for (let i = 0; i < 5; i++) { const s = i % 2 ? 1 : -1; b.glove(-s * 7.6, 1.05, 151 + i * 6.2, s, 7.4, 2.9, i * 0.27 + R() * 0.2); }
  b.way(0, 0, 150, 1).way(0, 0, 180, 1);
  // E: bumper hill
  b.ramp(0, 0, 180.4, 7, 203, 16, { c: 'a', m: 'stripe', c2: '#ffc2e2' });
  for (let i = 0; i < 9; i++) {
    const z = 184 + Math.floor(i / 3) * 6, y = ((z - 180.4) / 22.6) * 7, off = Math.floor(i / 3) % 2 ? 2.6 : 0;
    b.bumper(-5.4 + (i % 3) * 5.4 + off - 1.3, y - 0.25, z, 0.95, { c: i % 2 ? 'c' : 'e' });
  }
  b.way(1.5, 0, 182, 1).way(-2.4, 3, 190, 0.5).way(2.6, 5.2, 197, 0.5).way(0, 7, 204);
  b.slab(0, 7, 211, 18, 16.4, { c: 'b', m: 'check', c2: '#ffffff' });
  b.finish(0, 7, 212, 18, 10); b.way(0, 7, 213);
  b.deco('arch', 0, 7, 207.5, { w: 16 });
  b.deco('duck', -24, -9.4, 30, { s: 7, ry: 0.8, float: true }); b.deco('duck', 27, -9.4, 120, { s: 9, ry: -1, float: true });
  b.deco('roll', 26, -2, 60, { s: 5, ry: 0.5 }); b.deco('roll', -27, 0, 110, { s: 6, ry: 1.2 }); b.deco('can', -24, -4, 170, { s: 6, ry: 1 });
  b.deco('plunger', 22, -10, 180, { s: 7 }); b.deco('candy', -22, -10, 70, { s: 8 }); b.deco('candy', 24, -10, 10, { s: 9 });
  b.deco('balloon', -18, 10, 140, { s: 3 }); b.deco('balloon', 20, 14, 90, { s: 3.4 });
  return b.done();
}

// ---------------------------------------------------------------------------------------------
export function stalls(seed) {
  const b = new LevelBuilder({
    id: 'stalls', type: 'race', name: 'Stall Stampede', theme: 'bathroom', time: 110, icon: '🚪',
    goal: 'Burst through the unlocked stalls!', tip: 'Some doors are locked. Let somebody else find out with their face.',
  }, seed);
  const R = b.R, DOORS = ['#ff9f7f', '#ffd166', '#7fd8be', '#8ec5ff', '#d8a7ff'];
  b.slab(0, 0, 6, 30, 28, { c: 'b', m: 'tiles', c2: '#bfeff2' });
  b.spawnGrid(0, 0.1, 10, 8, 3, 3); b.checkpoint(0, 0, 8, 30, 16, 5); b.way(0, 0, 10, 8);
  b.slab(0, 0, 48, 30, 56, { c: 'a', m: 'tiles', c2: '#ffffff' });
  b.slab(0, 0, 116, 30, 70, { c: 'a', m: 'tiles', c2: '#ffffff' });
  const rows = [[26, 4], [44, 3], [62, 3], [94, 2], [112, 2], [130, 2]];
  rows.forEach(([z, open], ri) => {
    const good = new Set(R.shuffle([0, 1, 2, 3, 4, 5]).slice(0, open));
    for (let i = 0; i < 6; i++) {
      const x = -12.1 + i * 4.84, id = b.L.doors.length;
      const piece = b.box(x, 1.75, z, 4.0, 3.5, 0.4, { c: DOORS[(i + ri) % 5], m: 'door', door: id, b: 0.1 });
      b.L.doors.push({ row: ri, x, z, real: good.has(i), open: false, piece: piece.i });
    }
    for (let i = 0; i <= 6; i++) b.box(-14.52 + i * 4.84, 2.6, z, 0.84, 5.2, 0.8, { c: 'd', m: 'foam', b: 0.15 });
    b.box(0, 6.2, z, 30, 5.4, 0.9, { c: 'b', m: 'tiles', c2: '#bfeff2', b: 0.2 });
    b.way(0, 0, z - 4, 9); b.L.path[b.L.path.length - 1].row = ri;
    b.way(0, 0, z + 3, 9);
  });
  for (const z of [35, 53, 103, 121]) for (let i = 0; i < 2; i++) b.disc(R.range(-10, 10), 0.06, z + R.range(-2, 2), R.range(2.2, 3.4), { h: 0.2, c: '#c8f4ff', m: 'puddle', ice: true });
  for (const x of [-15.3, 15.3]) { b.box(x, 1.4, 48, 0.8, 3.4, 56, { c: 'd', b: 0.2 }); b.box(x, 1.4, 116, 0.8, 3.4, 70, { c: 'd', b: 0.2 }); }
  b.beans(-8, 0, 35); b.beans(8, 0, 53); b.cork(0, 0, 70); b.burrito(0, 0, 103); b.beans(-6, 0, 121);
  b.checkpoint(0, 0, 72, 30, 7, 5);
  b.checkpoint(0, 0, 84.5, 30, 6, 5);
  b.sweeper(-8, 0, 139, 6, 1.9, { ph: R() * 6, c: 'c', arms: 2 }); b.sweeper(8, 0, 139, 6, -1.9, { ph: R() * 6, c: 'c', arms: 2 });
  b.way(0, 0, 139, 1);
  b.slab(0, 0, 160, 30, 18, { c: 'e', m: 'check', c2: '#ffffff' });
  b.finish(0, 0, 160, 30, 16); b.way(0, 0, 160, 6); b.deco('arch', 0, 0, 152.5, { w: 22 });
  b.deco('duck', -28, -8.6, 40, { s: 10, ry: 1, float: true }); b.deco('duck', 32, -8.6, 110, { s: 12, ry: -1.2, float: true });
  b.deco('roll', 26, -2, 20, { s: 7, ry: 1 }); b.deco('roll', -28, -2, 95, { s: 8, ry: 0.3 });
  b.deco('plunger', 25, -9, 75, { s: 9 }); b.deco('toilet', -26, -8, 140, { s: 8, ry: 1.2 }); b.deco('toilet', 28, -8, 170, { s: 9, ry: -2 });
  b.deco('bubbles', 0, -8, 80, { w: 70, d: 180, n: 60 });
  return b.done();
}

// ---------------------------------------------------------------------------------------------
export function canyon(seed) {
  const b = new LevelBuilder({
    id: 'canyon', type: 'race', name: 'Whoopee Canyon', theme: 'canyon', time: 130, icon: '🎈',
    goal: 'Bounce, float and scoot to the finish!', tip: 'Hold jump on a whoopee cushion for a bigger bounce.',
  }, seed);
  const R = b.R;
  b.slab(0, 0, 4, 20, 24, { c: 'b', m: 'check', c2: '#ffffff' });
  b.spawnGrid(0, 0.1, 9, 8, 2.2, 3); b.checkpoint(0, 0, 8, 20, 16, 4); b.way(0, 0, 13);
  // A: cushions
  [[22, 0], [31, 0.6], [40, 1.2], [49, 1.8]].forEach(([z, y], i) => {
    for (const x of i % 2 ? [-4.5, 4.5] : [-8, 0, 8]) b.whoopee(x, y, z, 2.7, 14.5, { c: ['#ff5fa2', '#7c4dff', '#2fd0b5', '#ff8f3f'][(i + Math.abs(x | 0)) % 4] });
    b.way(i % 2 ? 4.5 : 0, y, z, 0.6);
  });
  b.slab(0, 3, 61, 20, 11, { c: 'a', m: 'check', c2: '#ffd9ae' }); b.checkpoint(0, 3, 61, 20, 11, 4); b.way(0, 3, 59); b.beans(-6, 3, 60); b.cork(6, 3, 60);
  // B: toilet paper conveyors
  const sp = R.shuffle([-5.2, 4.5, -2.5]);
  sp.forEach((v, i) => {
    const x = (i - 1) * 6;
    b.slab(x, 3, 82, 5.4, 31, { c: '#ffffff', m: 'conveyor', conv: [0, v], h: 1.2, s: v });
    const m = b.slide(x, 3.45, 74 + i * 5, 1.7, 0, 0, 2.6, R());
    b.box(0, 0, 0, 1.9, 0.95, 1.2, { motion: m, c: 'c', m: 'stripe', hit: 9, why: 'sliding crate' });
    const m2 = b.slide(x, 3.45, 88 - i * 2, 1.7, 0, 0, 2.1, R());
    b.box(0, 0, 0, 1.9, 0.95, 1.2, { motion: m2, c: 'd', m: 'stripe', hit: 9, why: 'sliding crate' });
  });
  const best = (sp.indexOf(4.5) - 1) * 6; b.way(best, 3, 67.5, 1).way(best, 3, 96, 1);
  b.slab(0, 3, 102, 20, 9, { c: 'a', m: 'check', c2: '#ffd9ae' }); b.checkpoint(0, 3, 102, 20, 9, 4); b.way(0, 3, 104); b.burrito(0, 3, 102);
  // C: fans
  for (const [x, z] of [[-5, 112], [5, 112], [0, 122.5]]) { b.fan(x, -4, z, 3.6, 16, 10.5); b.disc(x, -4, z, 3.2, { h: 1, c: 'd', m: 'fan', bounce: 15 }); }
  b.way(5, 5, 111, 1).way(0, 7, 122, 1); b.L.path.slice(-2).forEach((w) => { w.air = true; });
  b.slab(0, 7, 136, 20, 10, { c: 'a', m: 'check', c2: '#ffd9ae' }); b.checkpoint(0, 7, 136, 20, 10, 4); b.way(0, 7, 136); b.beans(5, 7, 137); b.beans(-5, 7, 137);
  // D: wobbling planks
  for (let i = 0; i < 3; i++) {
    const z = 147 + i * 11.5, m = b.swing(0, 6.6, z, 0.3, 4.4 - i * 0.4, { ph: R() });
    b.box(0, 0, 0, 6.4, 0.8, 9.4, { motion: m, c: i % 2 ? 'e' : 'd', m: 'wood' });
    b.cyl(0, 3.4, z, 0.5, 6, { c: 'c', m: 'stripe', noCol: true }); b.way(0, 7, z - 3.8, 0.6).way(0, 7, z + 3.8, 0.6);
  }
  // E: the big one
  b.slab(0, 7, 181, 12, 6, { c: 'b', m: 'stripe' }); b.checkpoint(0, 7, 181, 12, 6, 2.5); b.way(0, 7, 182.5);
  b.whoopee(0, 5.6, 189.5, 4.4, 24, { c: '#ff3d8b' }); b.way(0, 5.6, 189.5, 1);
  b.slab(0, 13, 204, 20, 18, { c: 'b', m: 'check', c2: '#ffffff' });
  b.finish(0, 13, 205, 20, 14); b.way(0, 13, 204); b.deco('arch', 0, 13, 197.5, { w: 16 });
  for (const [x, z, s] of [[-24, 20, 10], [26, 50, 13], [-27, 90, 14], [27, 130, 12], [-24, 160, 11], [28, 185, 15]]) b.deco('mesa', x, -11, z, { s });
  for (const [x, z] of [[-17, 5], [18, 25], [-19, 60], [18, 98], [-18, 135], [18, 160]]) b.deco('cactus', x, -10, z, { s: 5 + R() * 3 });
  b.deco('balloon', -14, 16, 80, { s: 4 }); b.deco('balloon', 16, 20, 150, { s: 4.5 }); b.deco('burrito', -22, 0, 190, { s: 7 });
  return b.done();
}

// ---------------------------------------------------------------------------------------------
export function sewer(seed) {
  const b = new LevelBuilder({
    id: 'sewer', type: 'race', name: 'Sewer Surge', theme: 'sewer', time: 150, icon: '🟢', climb: true,
    goal: 'Climb! The sludge is rising.', tip: 'If the sludge swallows your checkpoint, you are flushed for good.',
  }, seed);
  const R = b.R, RISE = 3.4, SIDES = 11;
  b.L.slimeY = (t) => -8.5 + Math.max(0, t - 7) * 0.34 + Math.max(0, t - 50) * 0.1;
  b.L.slimeRise = true;
  const corners = [[-11, -11], [-11, 11], [11, 11], [11, -11]];
  b.box(0, 12, 0, 15.6, 49.6, 15.6, { c: 'd', m: 'brick', c2: '#4b3a6b', b: 0.3 });
  const plan = ['bumps', 'steps', 'sweep', 'whoopee', 'gloves', 'lifts', 'bumps', 'beam', 'gloves', 'steps', 'conveyor'];
  for (let k = 0; k <= SIDES; k++) {
    const [cx, cz] = corners[k % 4], yaw = (k % 4) * Math.PI / 2;
    // local frame: +z walks along the side, +x is the tower wall, -x is a long way down
    b.at(cx, k * RISE, cz, yaw, () => {
      b.slab(0, 0, 0, 6.4, 6.4, { c: k % 2 ? 'e' : 'b', m: 'check', c2: '#ffffff', h: 1 });
      if (k === 0) for (let i = 0; i < 16; i++) { const p = b.w(-2.4 + (i % 4) * 1.6, 0.1, -2 + Math.floor(i / 4) * 1.4); b.L.spawns.push({ x: p[0], y: p[1], z: p[2], yaw }); }
      if (k % 2 === 0) b.checkpoint(0, 0, 0, 6.4, 6.4, 1.6);
      b.way(0, 0, 0, 1.2);
      if (k === SIDES) return;
      const kind = plan[k], A = 3.2, B = 18.8, mid = (A + B) / 2, at = (z) => ((z - A) / (B - A)) * RISE;
      const rampLook = { c: 'a', m: 'stripe', c2: '#7fa4ae' };
      if (kind === 'bumps') {
        b.ramp(0, 0, A, RISE, B, 6, rampLook);
        b.bumper(-1.3, at(8) - 0.2, 8, 0.8); b.bumper(1.5, at(12.5) - 0.2, 12.5, 0.8, { c: 'b' });
        if (k > 4) b.bumper(-1.6, at(16) - 0.2, 16, 0.7, { c: 'e' });
        b.way(1.6, at(8), 8, 0.4).way(-1.4, at(12.5), 12.5, 0.4);
      } else if (kind === 'steps') {
        for (let i = 0; i < 4; i++) {
          const x = i % 2 ? 0.8 : -0.4, y = 0.75 + i * 0.75, z = A + 2.2 + i * 3.8;
          b.slab(x, y, z, 4.6, 2.9, { c: i % 2 ? 'c' : 'b', h: 1 }); b.way(x, y, z, 0.3);
        }
      } else if (kind === 'sweep') {
        b.ramp(0, 0, A, RISE / 2, 8, 6, rampLook); b.slab(0, RISE / 2, 11, 6, 6.2, { c: 'a', h: 1 }); b.ramp(0, RISE / 2, 14, RISE, B, 6, rampLook);
        b.sweeper(0, RISE / 2, 11, 2.7, 1.9, { c: 'c', hit: 8 });
        b.way(-1.9, RISE / 2, 9.4, 0.3).way(-1.9, RISE / 2, 13, 0.3);
      } else if (kind === 'whoopee') {
        b.slab(0, 0, 8, 5.4, 9.8, { c: 'a', h: 1 }); b.whoopee(0, 0.1, 14.8, 1.9, 15.5, { c: '#ff5fa2' });
        b.way(0, 0, 11, 0.5).way(0, 0.2, 14.8, 0.3);
      } else if (kind === 'gloves') {
        b.ramp(0, 0, A, RISE, B, 5.4, rampLook);
        for (let i = 0; i < 3; i++) b.glove(2.6, at(6.4 + i * 4.4) + 1.1, 6.4 + i * 4.4, -1, 3.6, 3, i * 0.33 + R() * 0.2, 11);
        b.way(-0.5, at(6), 6, 0.6).way(-0.5, at(16), 16, 0.6);
      } else if (kind === 'lifts') {
        for (let i = 0; i < 2; i++) {
          const z = 7.2 + i * 7.4, m = b.slide(0, 1.2 + i * 1.2, z, 0, i ? 1.3 : 1.0, 0, 4.2, R());
          b.slab(0, 0, 0, 4.8, 4.6, { motion: m, c: 'c', m: 'chevron', h: 0.8 }); b.way(0, 1.2 + i * 1.2, z, 0.4);
        }
      } else if (kind === 'beam') {
        b.ramp(0.4, 0, A, RISE, B, 2.3, { c: 'b', m: 'stripe' });
        const m = b.swing(0.4, at(mid) + 8.6, mid, 0.75, 3, { ph: R() });
        b.cyl(0, -3.3, 0, 0.14, 6.6, { motion: m, c: '#8892a6', m: 'metal', noCol: true });
        b.ball(0, -7.2, 0, 1.1, { motion: m, c: 'c', m: 'dots', hit: 10, why: 'sewage ball' });
        b.way(0.4, at(6), 6, 0.2).way(0.4, at(17), 17, 0.2);
      } else if (kind === 'conveyor') {
        b.ramp(0, 0, A, RISE, B, 5.6, { c: '#e8f7d0', m: 'conveyor', conv: [0, -4], s: -4 }); b.way(0, at(11), 11, 1);
      }
      if (k % 4 === 3) b.beans(1.6, 0, 1.4);
      if (k === 4) b.cork(1.8, 0, 0);
      if (k === 8) b.burrito(0, 0, 0);
    });
  }
  // final hop onto the tower roof: the last corner touches it
  const top = SIDES * RISE;
  b.slab(0, top, 0, 15.6, 15.6, { c: 'b', m: 'check', c2: '#ffffff', h: 1.4 });
  b.finish(-1, top, 1, 12, 12); b.way(7, top, -7, 1).way(0, top, 0, 2);
  b.deco('arch', 5, top, -5, { w: 7, ry: -Math.PI / 4 });
  for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + R() * 0.3, d = 34 + R() * 14; b.deco('pipe', Math.sin(a) * d, -12, Math.cos(a) * d, { s: 2 + R() * 2.4, h: 24 + R() * 34, ry: a + Math.PI }); }
  b.deco('duck', -24, 0, 14, { s: 7, ry: 1, float: true }); b.deco('can', 22, 0, 20, { s: 5, ry: 1, float: true }); b.deco('bubbles', 0, -8, 0, { w: 90, d: 90, n: 70 });
  return b.done();
}

// ---------------------------------------------------------------------------------------------
export function throne(seed) {
  const b = new LevelBuilder({
    id: 'throne', type: 'race', final: true, name: 'Throne Rush', theme: 'heaven', time: 110, icon: '👑',
    goal: 'First cheeks on the Golden Throne win!', tip: 'Save your gas for the last jump. Everybody else did not.',
  }, seed);
  const R = b.R;
  b.slab(0, 0, 4, 22, 26, { c: 'a', m: 'check', c2: '#ffe2a6' }); b.spawnGrid(0, 0.1, 9, 8, 2.4, 3); b.checkpoint(0, 0, 8, 22, 16, 4); b.way(0, 0, 12, 5);
  const z0 = 17, z1 = 90, y1 = 23, slope = (z) => ((z - z0) / (z1 - z0)) * y1, ang = Math.atan2(y1, z1 - z0), cosA = Math.cos(ang);
  b.ramp(0, 0, z0, y1, z1, 22, { c: 'b', m: 'stripe', c2: '#fff0b8', h: 2 });
  for (const x of [-11.4, 11.4]) b.box(x, 0.9 + y1 / 2, (z0 + z1) / 2, 0.8, 2.2, Math.hypot(z1 - z0, y1), { c: 'e', rx: -ang });
  // meatballs: position along the hill is a pure function of time
  const lanes = R.shuffle([-8.4, -4.2, 0, 4.2, 8.4]);
  lanes.forEach((x, i) => {
    const r = i % 2 ? 1.45 : 1.75, period = 5.6 + i * 0.55, ph = R(), v = 13.5 + R() * 3, L = z1 - z0 + 14;
    for (let j = 0; j < 2; j++) {
      const m = b.motion((t, p, q) => {
        const d = fract(t / (period * 2) + ph + j * 0.5) * period * 2 * v, z = z1 - 2 - d;
        if (d > L) { p[0] = x; p[1] = -80; p[2] = z0; q[0] = q[1] = q[2] = 0; q[3] = 1; return; }
        p[0] = x + Math.sin(d * 0.16 + i) * 0.9; p[2] = z; p[1] = z > z0 ? slope(z) + r / cosA : z > -9 ? r : -30;
        const a = -d / r; q[0] = Math.sin(a / 2); q[1] = 0; q[2] = 0; q[3] = Math.cos(a / 2);
      });
      b.ball(0, 0, 0, r, { motion: m, c: i % 2 ? '#a2532d' : '#8c4323', m: 'meatball', hit: 13, why: 'meatball' });
    }
  });
  for (const [x, z] of [[-6, 34], [6, 34], [0, 48], [-7, 62], [7, 62], [0, 74]]) b.bumper(x, slope(z) - 0.3, z, 1, { c: 'c' });
  b.beans(-9, slope(48), 48); b.beans(9, slope(48), 48); b.burrito(0, slope(62), 62); b.cork(-3, slope(78), 78); b.cork(5, slope(40), 40);
  for (const z of [26, 41, 55, 68, 82]) b.way(R.pick([-3.2, 3.2]), slope(z), z, 2.5);
  b.slab(0, y1, 98, 22, 16.2, { c: 'a', m: 'check', c2: '#ffe2a6' }); b.checkpoint(0, y1, 97, 22, 12, 4); b.way(0, y1, 96, 4);
  b.sweeper(-5.5, y1, 99, 4.8, 2.0, { c: 'c' }); b.sweeper(5.5, y1, 99, 4.8, -2.0, { c: 'c' });
  b.way(0, y1, 103.5, 1);
  for (let i = 0; i < 3; i++) {
    const z = 111 + i * 7.6, m = b.slide(0, y1 + 1.2 * i, z, i % 2 ? -4 : 4, 0, 0, 4.2 - i * 0.3, R());
    b.slab(0, 0, 0, 5.4, 4.6, { motion: m, c: ['c', 'd', 'e'][i], m: 'chevron', h: 1.2 }); b.way(0, y1 + 1.2 * i, z, 0.8);
  }
  const yp = y1 + 3.4, ty = y1 + 8.2;
  b.slab(0, yp, 136, 16, 10, { c: 'b', m: 'check', c2: '#ffffff' }); b.checkpoint(0, yp, 135, 16, 8, 3); b.way(0, yp, 134, 2);
  b.whoopee(-5, yp + 0.1, 138.6, 1.7, 17); b.whoopee(5, yp + 0.1, 138.6, 1.7, 17);
  b.disc(0, ty, 146.5, 4.2, { c: 'd', m: 'stripe', h: 2 }); b.disc(0, ty + 0.5, 146.5, 2.4, { c: '#ffc61a', m: 'gold', h: 0.6 });
  b.cyl(0, ty - 16, 146.5, 2.4, 30, { c: 'e', m: 'stripe', noCol: true });
  b.way(5, yp + 0.1, 138.4, 0.5); b.finish(0, ty, 146.5, 8, 8, 7); b.way(0, ty, 146.5, 0.5);
  b.deco('throne', 0, ty + 0.5, 146.5, { s: 1.5, ry: Math.PI });
  for (let i = 0; i < 12; i++) b.deco('cloudpuff', (i % 2 ? 1 : -1) * (20 + R() * 22), -8 + R() * 26, i * 13, { s: 5 + R() * 6 });
  b.deco('roll', -24, 8, 60, { s: 6, ry: 1 }); b.deco('duck', 26, 12, 96, { s: 7, ry: -1.4 });
  b.deco('balloon', -14, 34, 110, { s: 3 }); b.deco('balloon', 16, 38, 126, { s: 3 });
  return b.done();
}
