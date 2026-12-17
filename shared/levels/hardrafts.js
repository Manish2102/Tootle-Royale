// The raft courses that fight back. Same raft, same river kit as rafts.js, much worse manners.
import { course } from './rafts.js';
import { TAU, smooth, clamp } from '../math.js';

const fract = (v) => v - Math.floor(v);

// ---------------------------------------------------------------------------------------------
/** The belly burps every so often, and for a few seconds the river runs backwards. 0..1 = how hard. */
export const BURP = { per: 12.5, len: 3.2, first: 8, warn: 1.1 };
export function burp(t) { if (t < BURP.first) return 0; const u = (t - BURP.first) % BURP.per; return clamp(u / 0.4, 0, 1) * clamp((BURP.len - u) / 0.7, 0, 1); }
/** 0..1 while the belly is rumbling but has not let go yet. */
export function burpWarn(t) { const u = (t - BURP.first + BURP.warn) / BURP.per, k = fract(u) * BURP.per; return u >= 0 && k < BURP.warn ? k / BURP.warn : 0; }

/** Muscles that squeeze shut, and a river that changes its mind. */
export function bowel(seed) {
  const K = course({ id: 'bowel', name: 'Bowel Movement', theme: 'guts', icon: '💩', hard: true, time: 170, goal: 'Get out. The natural way.', tip: 'Muscles squeeze shut, so time your run. When the belly BURPS the river runs backwards: save some gas for it.' }, seed,
    { len: 560, half: 11, wobble: 1.2, bend: [[14, 46], [4, 22]], flow: 3.2, slope: 0.006, extra: { look: 'guts', surge: (t) => -10 * burp(t) } });
  const { rv, R, C, H, rock, side } = K, cloud = (x, z, r = 4.4) => rv.gas.push({ x, z, r }), MR = 6.5;
  const muscle = (z, per, ph) => { // two bulges that meet in the middle; round, so whoever is caught pops out like a pip
    const c = C(z), h = H(z), shut = (t) => { const u = fract(t / per + ph); return u < 0.36 ? 0 : u < 0.58 ? smooth((u - 0.36) / 0.22) : u < 0.78 ? 1 : 1 - smooth((u - 0.78) / 0.22); };
    for (const s of [-1, 1]) K.add({ shape: 'circle', kind: 'muscle', x: c + s * (h + MR - 1.5), z, r: MR, bounce: 0.3, top: 9, s, at: (t, p) => { const k = shut(t); p.k = k; p.x = c + s * (h + MR - 1.5 - k * (h - 1.9)); p.z = z; p.rot = 0; } });
  };
  const seg = {
    muscle(z) { const p = R(); muscle(z + 6, 4.4, p); muscle(z + 21, 4.4, p + 0.45); return 37; },
    dam(z, c, h) { const s = K.bar(z + 14, 'corn', 1.5, { ramp: false }), x = C(z + 4) - s * h * 0.3; cloud(x, z + 4, 4.6); for (const o of rv.obstacles.slice(-10)) if (o.kind === 'corn' && o.z > z + 10) o.ramp = { x, z: z + 4, hw: 4 }; return 33; },
    greens(z) { // nobody chews their broccoli; a whole row sways together, so the gaps move but never close
      for (let i = 0; i < 4; i++) { const zz = z + i * 10, c = C(zz), h = H(zz), q = R(), per = 2.8 + R(); for (const u of i % 2 ? [-0.46, 0.46] : [-0.94, 0, 0.94]) K.add({ shape: 'circle', kind: 'broccoli', x: c + u * h, z: zz, r: 0.95, bounce: 0.8, top: 5, at: (t, p) => { const a = (t / per + q) * TAU; p.x = c + u * h + Math.sin(a) * 1.7; p.z = zz; p.rot = Math.cos(a) * 0.3; } }); } return 46; },
    floaters(z, c, h) { for (let i = 0; i < 3; i++) K.drift('poo', z + i * 7, 1.7, h * 0.55, 4.4 + R() * 2, { bounce: 1, top: 1.5, spin: 0.5 }); return 28; },
    pocket(z, c, h) { const s = side(); cloud(C(z) + s * h * 0.35, z); rock(C(z + 11) - s * h * 0.2, z + 11, 2, 'corn'); rock(C(z + 12) + s * h * 0.75, z + 12, 1.6, 'corn'); return 27; },
    snack(z, c, h) { K.snack(R() < 0.4 ? 'burrito' : 'beans', c + side() * h * 0.4, z); return 12; },
  };
  const end = rv.len - 92; // the final push: three muscles in a row
  seg.push3 = (z) => { const p = R(); for (let i = 0; i < 3; i++) muscle(z + i * 14, 4, p + i * 0.3); return 46; };
  K.deal(seg, ['muscle', 'dam', 'greens', 'floaters', 'muscle', 'pocket', 'snack', 'greens'], 46, end - 14, [[end, 46, 'push3']]);
  return K.done();
}

// ---------------------------------------------------------------------------------------------
/** You are the ball. */
export function pinball(seed) {
  const K = course({ id: 'pinball', name: 'Pinball Whizz', theme: 'pinball', icon: '🕹️', hard: true, time: 160, goal: 'You are the ball. Good luck!', tip: 'Bumpers throw you harder than you hit them. Flippers bat you back upstream, so go when they drop. Steel balls roll straight at you.' }, seed,
    { len: 580, half: 13, wobble: 1, bend: [[9, 66], [3, 31]], flow: 3.6, slope: 0.014, extra: { look: 'pinball' } });
  const { rv, R, C, H, rock, side } = K, BUMP = { bounce: 0.6, kick: 12, top: 3 }, bump = (x, z, r = 1.7) => rock(x, z, r, 'bumper', BUMP), roll = (z, amp, per, r = 1.9) => K.drift('bumper', z, r, amp, per, { ...BUMP, bob: 0 });
  const flipper = (z, s, per, ph) => { // hinged at the bank; at rest it points downstream, then it swats whoever is in front of it
    const x0 = C(z) + s * (H(z) + 0.3), L = 4.8, rest = 0.5, hit = -0.42;
    K.add({ shape: 'box', kind: 'flipper', x: x0 - s * L, z, hx: L, hz: 0.75, reach: L + 3, bounce: 0.25, top: 2.6, s, at: (t, p) => {
      const u = fract(t / per + ph), k = u < 0.14 ? smooth(u / 0.14) : u < 0.3 ? 1 : u < 0.55 ? 1 - smooth((u - 0.3) / 0.25) : 0, a = rest + (hit - rest) * k;
      p.u = u; p.rot = s * a; p.x = x0 - s * Math.cos(a) * L; p.z = z + Math.sin(a) * L; } });
  };
  const steel = (z, len, ph, w) => { // rolls up the table, against the traffic
    const v = 9, per = len / v + 0.6, mid = z + len / 2;
    K.add({ shape: 'circle', kind: 'steel', x: C(mid), z: mid, r: 2.1, reach: len / 2 + 2, roam: len / 2, speed: v, bounce: 0.9, top: 3.4, at: (t, p) => {
      const d = fract(t / per + ph) * per * v; p.off = d > len; p.z = z + len - Math.min(d, len); p.x = C(p.z) + Math.sin(d * 0.13 + w) * (H(p.z) - 3.4); p.rot = -d / 2.1; } });
  };
  const seg = {
    triangle(z, c, h) { for (const q of [-1, 1]) bump(c + q * h * 0.56, z); roll(z + 11, h * 0.5, 3.6 + R() * 1.4, 2); for (const q of [-1, 1]) bump(C(z + 22) + q * h * 0.56, z + 22); return 38; },
    flippers(z) { const p = R(); flipper(z + 6, -1, 3.1, p); flipper(z + 6, 1, 3.1, p + (R() < 0.5 ? 0 : 0.5)); return 27; },
    steels(z) { const p = R(); steel(z, 42, p, R() * 6); steel(z, 42, p + 0.5, R() * 6); return 52; },
    spinner(z, c, h) { K.spinner(z + 5, h * 0.5, side() * (1.1 + R() * 0.5), { kind: 'target', bounce: 1 }); return 25; },
    slings(z, c, h) { const s = side(); for (let i = 0; i < 4; i++) bump(C(z + i * 8) + s * (i % 2 ? -1 : 1) * h * 0.62, z + i * 8, 2.2); bump(C(z + 35), z + 35, 1.8); return 46; },
    drain(z, c, h) { rv.whirls.push({ x: c, z: z + 10, r: h * 0.68 }); bump(c - h * 0.1, z - 1, 1.3); K.boost(c + h * 0.8, z + 2); K.boost(c - h * 0.8, z + 2); return 30; },
    shuffle(z, c, h) { for (let i = 0; i < 3; i++) roll(z + i * 10, h * 0.62, 3.4 + R() * 1.6); return 34; },
    lane(z, c, h) { K.boost(c + side() * h * 0.5, z); return 12; },
    snack(z, c, h) { K.snack('beans', c + side() * h * 0.4, z); return 12; },
  };
  K.deal(seg, ['triangle', 'flippers', 'steels', 'shuffle', 'spinner', 'slings', 'drain', 'shuffle', 'flippers', 'snack', 'triangle', 'steels', 'lane'], 46, rv.len - 66);
  return K.done();
}

// ---------------------------------------------------------------------------------------------
/** The fastest river in the game, in the worst weather in the game. */
export function thunder(seed) {
  const K = course({ id: 'thunder', name: 'Thunder Down Under', theme: 'thunder', icon: '⛈️', hard: true, time: 130, goal: 'Outrun the storm!', tip: 'The river never slows down. When rings flash, get into a gap between them before the lightning lands. It takes your gas.' }, seed,
    { len: 740, half: 12.8, wobble: 1.8, bend: [[12, 64], [4, 29]], flow: 7, slope: 0.016, falls: [[290, 6], [540, 7]], extra: { look: 'thunder' } });
  const { rv, R, C, H, rock, side } = K; rv.bolts = [];
  const seg = {
    storm(z) { const rows = 5, gap = 6.4, lanes = 4, z0 = z + 6, at = Array.from({ length: rows }, (_, r) => [C(z0 + r * gap), H(z0 + r * gap) * 1.9 / lanes]); rv.bolts.push({ z: z0, rows, gap, lanes, r: 3.1, per: 2.7, ph: R(), seed: R() * 9, x: (r, l) => at[r][0] + (l - (lanes - 1) / 2) * at[r][1] }); return 46; },
    spout(z, c, h) { rv.whirls.push({ x: C(z + 6), z: z + 6, r: 6.6, amp: h * 0.55, per: 5 + R() * 2, ph: R(), lift: 9 }); return 26; },
    wind(z, c, h) { const s = side(), m = z + 12; rv.fans.push({ x: C(m) - s * (h + 2.2), z: m, s, pow: 17, len: 28, per: 3.6 + R(), ph: R() }); rock(C(z + 8) + s * h * 0.6, z + 8, 2.1); rock(C(z + 21) + s * h * 0.35, z + 21, 2.3); return 34; },
    wreck(z) { K.bar(z + 11, 'wreck', 1.7); return 34; },
    rangs(z, c, h) { const q = R(); for (let i = 0; i < 2; i++) { const zz = z + i * 12, cc = C(zz), d = i ? -1 : 1; K.add({ shape: 'box', kind: 'rang', x: cc, z: zz, hx: 2.5, hz: 0.6, reach: 2.6, bounce: 0.9, top: 2, at: (t, p) => { const a = (t / 4.2 + q + i * 0.3) * TAU; p.x = cc + Math.sin(a) * h * 0.6; p.z = zz + Math.cos(a) * 3; p.rot = (t * 3.4 * d) % TAU; } }); } return 30; },
    rocks(z, c, h) { const s = side(); rock(c + s * h * 0.45, z, 2.5); rock(C(z + 12) - s * h * 0.4, z + 12, 2.6); rock(C(z + 22) + s * h * 0.1, z + 22, 2); return 36; },
    boost(z, c, h) { K.boost(c + side() * h * 0.35, z); return 14; },
    snack(z, c, h) { K.snack('beans', c + side() * h * 0.4, z); return 12; },
  };
  for (const [f] of rv.falls) K.snack('burrito', C(f + 20), f + 20);
  K.deal(seg, ['storm', 'rocks', 'spout', 'wind', 'wreck', 'rangs', 'storm', 'snack', 'boost'], 52, rv.len - 70);
  return K.done();
}
