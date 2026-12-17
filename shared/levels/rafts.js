// The raft courses. Each one has its own trick, but they all share the same river, raft and controls.
import { LevelBuilder } from './builder.js';
import { TAU, smooth, clamp } from '../math.js';

const fract = (v) => v - Math.floor(v);
const hash = (n) => fract(Math.sin(n * 127.1 + 3.7) * 43758.5453);
const TIP = { tip: 'Move keys paddle. Space farts you that way: tap for a POP, hold to cruise.', tipTouch: 'Left thumb paddles. 💨 farts you that way: tap for a POP, hold to cruise.' };

/**
 * An empty river plus the parts to fill it with.
 * shape: { len, half, bend: [[metres, wavelength], …], flow, slope, falls: [[z, height], …] }
 */
export function course(meta, seed, shape) {
  const b = new LevelBuilder({ type: 'raft', team: true, killY: -90, time: 150, ...meta }, seed), R = b.R, { len, falls = [] } = shape, ph = [R() * 6, R() * 6];
  const rv = b.L.river = {
    len, finish: len - 24, obstacles: [], whirls: [], boosts: [], ramps: [], jets: [], gas: [], fans: [], falls, drops: falls.map((f) => f[0]), ...shape.extra,
    center: (z) => smooth(clamp(z / 60, 0, 1)) * shape.bend.reduce((a, [m, w], i) => a + m * Math.sin(z / w + ph[i]), 0),
    half: (z) => shape.half + (shape.wobble ?? 2.2) * Math.sin(z / 37 + ph[1]) + (z < 40 ? (40 - z) * 0.1 : 0) + (z > len - 50 ? 3 : 0),
    flow: (z) => shape.flow + falls.reduce((a, [f]) => a + (z > f - 14 && z < f + 2 ? 6 : 0), 0),
    y: (z) => -(shape.slope || 0) * Math.max(0, z) - falls.reduce((a, [f, h]) => a + h * smooth(clamp((z - f) / 3.6, 0, 1)), 0),
  };
  const add = (o) => {
    const base = { x: o.x, z: o.z, rot: o.rot || 0 }; o.pose = { ...base }; o.prev = { ...base }; o.i = rv.obstacles.length; if (!o.at) o.still = true;
    o.at ||= (t, out) => { out.x = base.x; out.z = base.z; out.rot = base.rot; }; rv.obstacles.push(o); return o;
  };
  const side = () => (R() < 0.5 ? -1 : 1), C = rv.center, H = rv.half;
  const K = {
    b, rv, R, C, H, side, add,
    rock: (x, z, r, kind = 'rock', o = {}) => add({ shape: 'circle', kind, x, z, r, ...o }),
    /** Something round that drifts from side to side. */
    drift: (kind, z, r, amp, per, o = {}) => { const c = o.base ?? C(z), q = R(); return add({ shape: 'circle', kind, x: c, z, r, at: (t, p) => { const a = (t / per + q) * TAU; p.x = c + Math.sin(a) * amp; p.z = z + Math.cos(a) * (o.bob ?? 1.5); p.rot = o.spin ? a * o.spin : Math.sin(a) * 0.5; }, ...o }); },
    log: (z, amp, per, o = {}) => { const c = C(z), q = R(); return add({ shape: 'box', kind: 'log', x: c, z, hx: 3.2, hz: 0.75, reach: 3.2, bounce: 0.6, top: 1.1, at: (t, p) => { p.x = c + Math.sin((t / per + q) * TAU) * amp; p.z = z; p.rot = 0; }, ...o }); },
    spinner: (z, L, w, o = {}) => { const c = C(z), q = R() * 6; return add({ shape: 'box', kind: 'spinner', x: c, z, hx: L, hz: 0.6, reach: L, bounce: 0.9, at: (t, p) => { p.x = c; p.z = z; p.rot = (q + t * w) % TAU; }, ...o }); },
    ramp: (x, z, hw = 3) => { const r = { x, z, hw }; rv.ramps.push(r); return r; },
    boost: (x, z) => rv.boosts.push({ x, z }),
    snack: (kind, x, z) => b.L.pickups.push({ kind, x, y: 1, z }),
    /** A line of rocks from bank to bank with one way through, and a ramp for people who do not like ways through. */
    bar(z, kind, r, o = {}) {
      const s = side(), c = C(z), h = H(z), gap = c + s * (h - 4), rx = c - s * h * 0.28, ramp = o.ramp === false ? null : K.ramp(rx, z - 8.5, 3.2);
      for (let x = c - s * h; s * (gap - s * 3.6 - x) > 0; x += s * r * 1.75) K.rock(x, z + Math.sin(x * 3) * 0.5, r, kind, { ramp, top: 1.7 }); return s;
    },
  };
  /** Deal segments out along the river. `deck` names segments; falls and fixed pieces keep their own space. */
  K.deal = (seg, deck, from, to, fixed = []) => {
    const used = [...falls.map(([f]) => [f - 24, f + 30]), ...fixed.map(([z, l]) => [z, z + l])]; let z = from, bag = [], last = '';
    for (const [p, , name] of fixed) if (name) seg[name](p, C(p), H(p));
    while (z < to) {
      const hit = used.find(([a, e]) => z > a - 20 && z < e); if (hit) { z = hit[1]; continue; }
      if (!bag.length) { bag = deck.slice(); for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } }
      let k = bag.pop(); if (k === last && bag.length) { bag.unshift(k); k = bag.pop(); } z += seg[k](z, C(z), H(z)); last = k;
    }
  };
  K.done = () => {
    for (let q = 0; q <= len; q += 20) b.way(C(q), 0, q, 3);
    for (const pk of b.L.pickups) pk.y = rv.y(pk.z) + (pk.up || 1.1);
    b.L.finish = { x: C(rv.finish), y: 0, z: rv.finish, hw: 30, hd: 4, h: 10 }; b.L.spawns.push({ x: 0, y: 0, z: 6, yaw: 0 }); return b.done();
  };
  return K;
}

// ---------------------------------------------------------------------------------------------
/** The gentle one: rocks, logs, ducks and a few rapids. */
export function river(seed) {
  const b = new LevelBuilder({ id: 'river', type: 'raft', name: 'Raft Wafters', theme: 'river', time: 150, icon: '🛟', team: true, killY: -50, goal: 'Steer the raft with your backsides!', ...TIP }, seed);
  const R = b.R, LEN = 640, p1 = R() * 6, p2 = R() * 6, drops = [150, 320, 500];
  const rv = b.L.river = {
    len: LEN, finish: LEN - 24, obstacles: [], whirls: [], boosts: [], drops,
    center: (z) => smooth(clamp(z / 60, 0, 1)) * (13 * Math.sin(z / 58 + p1) + 5 * Math.sin(z / 24 + p2)),
    half: (z) => 12.5 + 3 * Math.sin(z / 37 + p2) + (z < 40 ? (40 - z) * 0.12 : 0) + (z > LEN - 50 ? 4 : 0),
    flow: (z) => 3.2 + drops.reduce((a, d) => a + (z > d - 6 && z < d + 26 ? 7 : 0), 0),
    y: (z) => -drops.reduce((a, d) => a + 3.6 * smooth(clamp((z - d) / 20, 0, 1)), 0),
  };
  const add = (o) => {
    const base = { x: o.x, z: o.z, rot: o.rot || 0 };
    o.pose = { ...base }; o.prev = { ...base }; o.i = rv.obstacles.length; if (!o.at) o.still = true;
    o.at = o.at || ((t, out) => { out.x = base.x; out.z = base.z; out.rot = base.rot; });
    rv.obstacles.push(o);
  };
  const rock = (x, z, r) => add({ shape: 'circle', kind: 'rock', x, z, r });
  const KINDS = {
    rocks(z, c, h) {
      const s = R() < 0.5 ? -1 : 1;
      rock(c + s * h * 0.55, z, R.range(2, 3.1)); rock(c - s * h * 0.25, z + 11, R.range(1.8, 2.6));
      if (R() < 0.6) rock(c + s * h * 0.8, z + 13, 2.2);
      return 25;
    },
    logs(z, c, h) {
      for (let i = 0; i < 2; i++) {
        const zz = z + i * 10, cc = rv.center(zz), amp = h * 0.5, per = 5 + R() * 2, ph = R(), L = 3.2;
        add({ shape: 'box', kind: 'log', x: cc, z: zz, hx: L, hz: 0.75, reach: L, bounce: 0.6, at: (t, o) => { o.x = cc + Math.sin((t / per + ph) * TAU) * amp; o.z = zz; o.rot = 0; } });
      }
      return 24;
    },
    duck(z, c, h) {
      const amp = h * 0.45, per = 7 + R() * 2, ph = R(), zz = z + 3;
      add({ shape: 'circle', kind: 'duck', x: c, z: zz, r: 2.6, bounce: 1.5, at: (t, o) => { const a = (t / per + ph) * TAU; o.x = c + Math.sin(a) * amp; o.z = zz + Math.cos(a) * 3; o.rot = a + Math.PI / 2; } });
      return 20;
    },
    whirl(z, c, h) { const s = R() < 0.5 ? -1 : 1; rv.whirls.push({ x: c + s * h * 0.38, z: z + 4, r: 7.5 }); rock(c - s * h * 0.8, z + 4, 1.8); return 22; },
    gate(z, c, h) {
      const gx = c + R.range(-0.4, 0.4) * h, gap = 4.6;
      for (const s of [-1, 1]) { const edge = s < 0 ? c - h : c + h, w = Math.abs(edge - (gx + s * gap)) / 2; add({ shape: 'box', kind: 'gate', x: (edge + gx + s * gap) / 2, z, hx: w, hz: 0.8, reach: w }); }
      b.L.pickups.push({ kind: 'beans', x: gx, y: 1, z: z + 4 });
      return 22;
    },
    spinner(z, c, h) {
      const w = (R() < 0.5 ? 1 : -1) * (0.7 + R() * 0.4), ph = R() * 6, L = h * 0.42, zz = z + 4;
      add({ shape: 'box', kind: 'spinner', x: c, z: zz, hx: L, hz: 0.6, reach: L, bounce: 0.9, at: (t, o) => { o.x = c; o.z = zz; o.rot = (ph + t * w) % TAU; } });
      return 24;
    },
    beans(z, c, h) { for (let i = 0; i < 2; i++) b.L.pickups.push({ kind: i ? 'burrito' : 'beans', x: rv.center(z + i * 7) + R.range(-0.5, 0.5) * h, y: 1, z: z + i * 7 }); return 13; },
    boost(z, c, h) { rv.boosts.push({ x: c + R.range(-0.4, 0.4) * h, z }); return 15; },
  };
  let z = 46, last = '';
  while (z < LEN - 60) {
    const rapids = drops.some((d) => z > d - 10 && z < d + 24);
    const kind = rapids ? 'boost' : R.pick(['rocks', 'rocks', 'logs', 'duck', 'whirl', 'gate', 'spinner', 'beans'].filter((k) => k !== last));
    z += KINDS[kind](z, rv.center(z), rv.half(z)); last = kind;
  }
  for (let q = 0; q <= LEN; q += 20) b.way(rv.center(q), 0, q, 3);
  for (const pk of b.L.pickups) pk.y = rv.y(pk.z) + 1.1;
  b.L.finish = { x: rv.center(rv.finish), y: 0, z: rv.finish, hw: 30, hd: 4, h: 10 };
  b.L.spawns.push({ x: 0, y: 0, z: 6, yaw: 0 });
  return b.done();
}

// ---------------------------------------------------------------------------------------------
/** Green clouds explode if you fart in them. Crocodiles do not need a reason. */
export function swamp(seed) {
  const K = course({ id: 'swamp', name: 'Swamp Gas', theme: 'swamp', icon: '🐊', goal: 'Fart in the green clouds. KABOOM!', tip: 'Any fart inside a green cloud blows you up and forward, over anything in the way. Crocs snap out from the banks.' }, seed,
    { len: 620, half: 12.2, bend: [[12, 56], [5, 25]], flow: 3, slope: 0.006, extra: { look: 'swamp' } });
  const { rv, R, C, H, rock, side } = K, cloud = (x, z, r = 4.4) => rv.gas.push({ x, z, r });
  const croc = (z, s, ph, per) => {
    const c = C(z), h = H(z), home = c + s * (h + 1.6), out = c + s * h * 0.4;
    K.add({ shape: 'box', kind: 'croc', x: home, z, hx: 3.1, hz: 0.85, reach: 3.1, bounce: 0.25, top: 1.5, s, lunge: (t) => fract(t / per + ph), at: (t, o) => {
      const u = fract(t / per + ph), k = u < 0.5 ? 0 : u < 0.62 ? -0.1 * Math.sin((u - 0.5) / 0.12 * Math.PI) : u < 0.76 ? smooth((u - 0.62) / 0.14) : u < 0.84 ? 1 : 1 - smooth((u - 0.84) / 0.16);
      o.x = home + (out - home) * k; o.z = z; o.rot = 0; } });
  };
  const seg = {
    crocs(z) { const s = side(), p = R(), per = 4.2 + R(); croc(z + 2, s, p, per); croc(z + 12, -s, p + 0.5, per); return 27; },
    stumps(z, c, h) { const s = side(); rock(c + s * h * 0.5, z, 1.5, 'stump', { top: 1.5 }); rock(c - s * h * 0.35, z + 9, 1.7, 'stump', { top: 1.5 }); rock(c + s * h * 0.25, z + 18, 1.4, 'stump', { top: 1.5 }); return 30; },
    chain(z, c, h) { const s = side(); for (let i = 0; i < 3; i++) cloud(C(z + i * 15) + s * (i % 2 ? -1 : 1) * h * 0.3, z + i * 15); return 50; },
    // the way through is narrow, but the cloud in front of it is an invitation
    hop(z, c, h) { const s = K.bar(z + 14, 'stump', 1.6, { ramp: false }), x = C(z + 4) - s * h * 0.3; cloud(x, z + 4, 4.8); for (const o of rv.obstacles.slice(-9)) if (o.kind === 'stump' && o.z > z + 10) o.ramp = { x, z: z + 4, hw: 4.2 }; return 32; },
    logs(z, c, h) { K.log(z, h * 0.45, 5 + R() * 2); cloud(c, z + 8, 4); K.log(z + 16, h * 0.45, 5 + R() * 2); return 30; },
    snack(z, c, h) { K.snack('beans', c + side() * h * 0.5, z); return 12; },
  };
  K.deal(seg, ['crocs', 'stumps', 'chain', 'hop', 'logs', 'crocs', 'snack'], 46, rv.len - 66);
  return K.done();
}

// ---------------------------------------------------------------------------------------------
/** Barely any grip, and walls you can go straight through if you are rude enough. */
export function fjord(seed) {
  const K = course({ id: 'fjord', name: 'Frostbutt Fjord', theme: 'fjord', icon: '🧊', goal: 'Slide, drift and smash the ice!', tip: 'Ice is slippery, so steer early. Hit a blue ice wall while farting and you go straight through it.' }, seed,
    { len: 620, half: 13.4, bend: [[12, 62], [4, 27]], flow: 3, slope: 0.008, extra: { look: 'fjord', slip: [0.8, 0.38] } });
  const { rv, R, C, H, rock, side, add } = K;
  const seg = {
    wall(z) {
      const c = C(z), h = H(z), n = 6, w = h * 2 / n, gap = Math.floor(R() * n);
      for (let i = 0; i < n; i++) if (i !== gap) add({ shape: 'box', kind: 'ice', x: c - h + (i + 0.5) * w, z, hx: w / 2 - 0.12, hz: 0.9, reach: w / 2, bounce: 0.3, top: 2, smash: true });
      return 22;
    },
    double(z) { seg.wall(z); seg.wall(z + 17); return 38; },
    bergs(z, c, h) { const s = side(); K.drift('berg', z + 2, 3, h * 0.4, 9 + R() * 3, { bounce: 0.7, top: 3.4 }); rock(C(z + 14) + s * h * 0.62, z + 14, 2.4, 'berg', { top: 3 }); rock(C(z + 14) - s * h * 0.75, z + 15, 2, 'berg', { top: 3 }); return 28; },
    penguins(z, c, h) { K.drift('floe', z + 2, 2.1, h * 0.6, 6 + R() * 2, { bounce: 1.1, top: 1.6, spin: 0.4 }); K.drift('floe', z + 11, 2.1, h * 0.6, 6 + R() * 2, { bounce: 1.1, top: 1.6, spin: -0.4 }); return 25; },
    jump(z) { const s = K.bar(z + 10, 'berg', 1.9); K.boost(C(z - 4) - s * H(z) * 0.28, z - 4); return 34; },
    boost(z, c, h) { K.boost(c + side() * h * 0.4, z); return 13; },
    snack(z, c, h) { K.snack('beans', c + side() * h * 0.4, z); return 11; },
  };
  K.deal(seg, ['wall', 'bergs', 'penguins', 'double', 'jump', 'boost', 'snack', 'wall'], 46, rv.len - 62);
  return K.done();
}

// ---------------------------------------------------------------------------------------------
/** Everything here wants you in the air. */
export function volcano(seed) {
  const K = course({ id: 'volcano', name: 'Vindaloo Volcano', theme: 'volcano', icon: '🌋', goal: 'Ride the lava. Mind your cheeks!', tip: 'Bubbling spots are about to erupt: ride one to fly over the rocks. Flashing rings mean a rock is landing there. Curry air refills gas faster.' }, seed,
    { len: 640, half: 12.6, bend: [[12, 58], [5, 24]], flow: 3.4, slope: 0.008, falls: [[330, 5.5]], extra: { look: 'volcano', regen: 1.5 } });
  const { rv, R, C, H, rock, side } = K, jet = (x, z, ph, per = 3.4) => rv.jets.push({ x, z, r: 3.3, ph, per });
  const meteor = (z, per, ph, k0) => {
    const c = C(z), h = H(z), r = 1.9;
    K.add({ shape: 'circle', kind: 'meteor', x: c, z, r, bounce: 0.6, top: 1.7, at: (t, o) => {
      const v = t / per + ph, n = Math.floor(v), u = v - n; o.x = c + (hash(n + k0) - 0.5) * 1.5 * h; o.z = z + (hash(n * 1.7 + k0) - 0.5) * 6; o.rot = n; o.u = u;
      o.off = u < 0.48 || u > 0.94; o.h = u < 0.48 ? Math.min(60, (0.48 - u) * per * 34) : u > 0.86 ? (0.86 - u) * 22 : 0; } });
  };
  const seg = {
    jets(z, c, h) { const s = side(), p = R(); for (let i = 0; i < 3; i++) jet(C(z + i * 6) + s * (i - 1) * h * 0.5, z + i * 6, p + i * 0.33); rock(C(z + 20) - s * h * 0.3, z + 20, 2.3, 'lavarock'); return 31; },
    // rocks from bank to bank: thread the gap, take the ramp, or time the jet
    bar(z, c, h) { const s = K.bar(z + 12, 'lavarock', 1.8); jet(C(z + 4) + s * h * 0.18, z + 4, R()); return 34; },
    meteors(z) { const p = R(); for (let i = 0; i < 6; i++) meteor(z + i * 5.5, 3.4, p + i * 0.37, i * 9.3 + z); return 38; },
    rocks(z, c, h) { const s = side(); rock(c + s * h * 0.5, z, 2.4, 'lavarock'); rock(C(z + 10) - s * h * 0.35, z + 10, 2.6, 'lavarock'); rock(C(z + 12) + s * h * 0.8, z + 12, 2, 'lavarock'); meteor(z + 18, 3.2, R(), z); return 26; },
    burrito(z, c, h) { K.snack('burrito', c + side() * h * 0.4, z); return 12; },
    boost(z, c, h) { K.boost(c + side() * h * 0.35, z); return 12; },
  };
  K.deal(seg, ['jets', 'bar', 'meteors', 'rocks', 'burrito', 'jets', 'boost', 'meteors'], 46, rv.len - 64);
  return K.done();
}

// ---------------------------------------------------------------------------------------------
/** You are in the bowl. Somebody has pulled the handle. */
export function flush(seed) {
  const K = course({ id: 'flush', name: 'The Big Flush', theme: 'flush', icon: '🚽', time: 130, goal: 'Outrun the flush!', tip: 'A giant wave is right behind you. If it catches you, it spins you round and steals your gas. Do not stop farting.' }, seed,
    { len: 640, half: 10.8, wobble: 1.4, bend: [[13, 44], [4, 20]], flow: 3.4, slope: 0.012, extra: { look: 'flush', wave: (t) => -32 + 9.2 * Math.max(0, t) - 9 * Math.sin(Math.max(0, t) * 0.42) } });
  const { rv, R, C, rock, side } = K;
  const seg = {
    plungers(z, c, h) { const s = side(); for (let i = 0; i < 4; i++) rock(C(z + i * 8) + s * (i % 2 ? -1 : 1) * h * 0.34, z + i * 8, 1.15, 'plunger', { bounce: 1.1, top: 2.3 }); return 36; },
    brush(z, c, h) { K.spinner(z + 5, h * 0.46, side() * (0.8 + R() * 0.4), { kind: 'brush' }); return 25; },
    floaters(z, c, h) { for (let i = 0; i < 3; i++) K.drift('poo', z + i * 8, 1.7, h * 0.5, 6 + R() * 3, { bounce: 0.9, top: 1.5, spin: 0.5 }); return 30; },
    rolls(z, c, h) { for (let i = 0; i < 2; i++) K.log(z + i * 10, h * 0.48, 4.6 + R() * 2, { kind: 'rolls', hx: 2.6, reach: 2.6, hz: 1, top: 1.8 }); return 27; },
    ducks(z, c, h) { K.drift('duck', z + 3, 2.5, h * 0.45, 7, { bounce: 1.5, top: 3, bob: 3, spin: 1 }); return 20; },
    soap(z, c, h) { K.boost(c + side() * h * 0.35, z); return 12; },
    plughole(z, c, h) { rv.whirls.push({ x: c, z: z + 10, r: h * 0.78 }); K.boost(c + h * 0.72, z - 2); K.boost(c - h * 0.72, z - 2); return 34; },
    snack(z, c, h) { K.snack('beans', c + side() * h * 0.4, z); return 11; },
  };
  K.deal(seg, ['plungers', 'brush', 'floaters', 'rolls', 'soap', 'ducks', 'snack', 'brush', 'soap'], 46, rv.len - 70, [[318, 34, 'plughole'], [520, 34, 'plughole']]);
  return K.done();
}

// ---------------------------------------------------------------------------------------------
/** Three big waterfalls, crosswinds, and an opinion about which side of the island is faster. */
export function niagara(seed) {
  const K = course({ id: 'niagara', name: 'Niagara Farts', theme: 'niagara', icon: '🌈', goal: 'Go over the falls. All three!', tip: 'Keep farting in mid-air to glide further. Giant fans blow you sideways, so lean into the wind.' }, seed,
    { len: 660, half: 13.2, bend: [[11, 60], [4, 26]], flow: 3.2, slope: 0.004, falls: [[158, 7], [336, 7], [512, 8]], extra: { look: 'niagara' } });
  const { rv, R, C, H, rock, side, add } = K;
  const seg = {
    isle(z, c, h) {
      const L = 11, mid = z + 14, x = C(mid), s = side();
      for (let i = -2; i <= 2; i++) rock(C(mid + i * L / 2.2), mid + i * L / 2.2, i === -2 || i === 2 ? 2.3 : 3.1, 'isle', { top: 9, n: i });
      K.boost(x + s * h * 0.62, mid - 5); rock(C(mid + 7) + s * h * 0.86, mid + 7, 1.7); K.snack('beans', x - s * h * 0.62, mid); return 42;
    },
    fans(z, c, h) { const s = side(), m = z + 12; rv.fans.push({ x: C(m) - s * (h + 2.2), z: m, s, pow: 12, len: 26, per: 4.4 + R(), ph: R() }); rock(C(z + 6) + s * h * 0.72, z + 6, 1.9); rock(C(z + 20) + s * h * 0.55, z + 20, 2.2); return 34; },
    jump(z) { K.bar(z + 10, 'rock', 1.8); return 32; },
    rocks(z, c, h) { const s = side(); rock(c + s * h * 0.5, z, 2.5); rock(C(z + 11) - s * h * 0.3, z + 11, 2.2); return 24; },
    logs(z, c, h) { K.log(z, h * 0.5, 5 + R() * 2); K.log(z + 10, h * 0.5, 5 + R() * 2); return 24; },
    boost(z, c, h) { K.boost(c + side() * h * 0.35, z); return 12; },
  };
  // a ramp on the lip of the last two falls, for showing off
  for (const [f] of rv.falls.slice(1)) K.ramp(C(f - 5) + side() * H(f) * 0.42, f - 5, 3);
  for (const [f] of rv.falls) K.snack('burrito', C(f + 18), f + 18);
  K.deal(seg, ['isle', 'fans', 'jump', 'rocks', 'logs', 'fans', 'boost'], 46, rv.len - 62);
  return K.done();
}
