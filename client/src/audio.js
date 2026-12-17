// 100% synthesised audio. The farts are a small physical model: a jittery pulse train
// (the "valve") driving a few resonators (the "acoustics of the venue").
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const FARTS = {
  classic: { f: [98, 70], jit: 0.13, sput: 0.1, form: [[170, 0.985], [390, 0.975], [960, 0.95]], noise: 0.22, len: 0.55 },
  squeak: { f: [390, 640], jit: 0.04, sput: 0.02, form: [[520, 0.985], [1180, 0.975], [2300, 0.95]], noise: 0.08, len: 0.42, wob: 0.16 },
  ripper: { f: [150, 58], jit: 0.24, sput: 0.2, form: [[230, 0.98], [720, 0.97], [1650, 0.94]], noise: 0.45, len: 0.85 },
  wet: { f: [82, 60], jit: 0.42, sput: 0.36, form: [[150, 0.985], [480, 0.97], [1300, 0.93]], noise: 0.7, len: 0.7, bub: 1 },
  tuba: { f: [73.4, 65.4], jit: 0.008, sput: 0, form: [[130, 0.992], [262, 0.988], [520, 0.97]], noise: 0.05, len: 0.6 },
  duck: { f: [270, 205], jit: 0.03, sput: 0.02, form: [[900, 0.985], [1500, 0.975], [2800, 0.93]], noise: 0.14, len: 0.34, am: 1 },
  moto: { f: [48, 130], jit: 0.05, sput: 0.04, form: [[110, 0.985], [300, 0.98], [800, 0.95]], noise: 0.35, len: 0.8, rev: 1 },
  robot: { f: [130, 98], jit: 0, sput: 0, form: [[400, 0.985], [1200, 0.985], [2400, 0.97]], noise: 0.02, len: 0.5, step: 1 },
};

function renderFart(sr, type, loop) {
  const P = FARTS[type] || FARTS.classic, len = loop ? 1.1 : P.len * rnd(0.75, 1.25), n = Math.floor(len * sr), out = new Float32Array(n), tune = rnd(0.88, 1.14);
  let ph = 0, age = 0, amp = 1, drift = 0, per = 1; const R = P.form.map(([f, r], i) => ({ c: 2 * r * Math.cos(6.2832 * f * tune / sr), r2: r * r, y1: 0, y2: 0, g: [1, 0.75, 0.45][i] * (1 - r) * 26 }));
  for (let i = 0; i < n; i++) {
    const k = i / n; drift += (Math.random() - 0.5) * 0.004; drift *= 0.9995; let f = P.f[0] + (P.f[1] - P.f[0]) * (loop ? 0.3 : k ** 0.8);
    if (P.rev) f = P.f[0] + (P.f[1] - P.f[0]) * Math.sin(Math.min(1, k * 1.3) * Math.PI) * (loop ? 0.5 : 1); if (P.wob) f *= 1 + P.wob * Math.sin(k * len * 26); if (P.step) f = P.f[0] * [1, 1.26, 0.84, 1.5, 1][Math.floor(k * 5)]; f *= tune * (1 + drift * 3);
    ph += f / sr / per; age++; if (ph >= 1) { ph -= 1; age = 0; per = 1 + (Math.random() - 0.5) * 2 * P.jit; amp = Math.random() < P.sput ? rnd(0, 0.25) : rnd(0.72, 1); }
    let e = amp * Math.exp(-age * (f * 9) / sr) * (age < 2 ? 1 : -0.22) + (Math.random() * 2 - 1) * P.noise * amp * Math.exp(-age * f * 3.2 / sr) * 0.5; if (P.am) e *= 0.6 + 0.4 * Math.sin(k * len * 150);
    let y = 0; for (const q of R) { const v = e * q.g + q.c * q.y1 - q.r2 * q.y2; q.y2 = q.y1; q.y1 = v; y += v; } out[i] = y;
  }
  if (P.bub) for (let b = 0; b < 7; b++) { const s = Math.floor(rnd(0, 0.85) * n), d = Math.floor(0.05 * sr), f0 = rnd(250, 600); let p = 0; for (let i = 0; i < d && s + i < n; i++) { p += (f0 * (1 + i / d * 1.6)) / sr; out[s + i] += Math.sin(p * 6.283) * Math.sin(i / d * Math.PI) * 1.6; } }
  let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(out[i])); const g = 1.9 / (m || 1);
  for (let i = 0; i < n; i++) { const t = i / sr, env = loop ? 1 : Math.min(1, t / 0.008) * Math.min(1, (len - t) / 0.07) * (0.8 + 0.2 * Math.sin(t * 31)); out[i] = Math.tanh(out[i] * g) * env; }
  if (loop) { const x = Math.floor(0.09 * sr), o = out.slice(0, n - x); for (let i = 0; i < x; i++) { const a = i / x; o[i] = o[i] * a + out[n - x + i] * (1 - a); } return o; }
  return out;
}

export class Sound {
  constructor() { this.vol = { master: 0.8, sfx: 0.9, music: 0.45 }; this.buf = new Map(); this.loops = new Map(); this.ear = null; this.last = {}; this.musicOn = null; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const c = this.ctx = new A();
    this.master = c.createGain(); const comp = c.createDynamicsCompressor(); comp.threshold.value = -15; comp.ratio.value = 5; this.master.connect(comp).connect(c.destination);
    this.sfx = c.createGain(); this.mus = c.createGain(); this.sfx.connect(this.master); this.mus.connect(this.master);
    // small plastic-room reverb
    const ir = c.createBuffer(2, c.sampleRate * 0.9, c.sampleRate); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3.4; } this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = 0.22; this.rev.connect(rg).connect(this.sfx);
    const nb = c.createBuffer(1, c.sampleRate * 1.5, c.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.nb = nb; this.apply();
    if (this.pending) this.music(this.pending); this.timer = setInterval(() => this.tickMusic(), 60);
  }
  apply() { if (!this.ctx) return; const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(this.vol.master, t, 0.02); this.sfx.gain.setTargetAtTime(this.vol.sfx, t, 0.02); this.mus.gain.setTargetAtTime(this.vol.music * 0.5, t, 0.05); }
  setVol(v) { Object.assign(this.vol, v); this.apply(); }

  /** Distance + pan relative to the listener. null = not worth playing. */
  place(pos, range = 34) {
    if (!pos || !this.ear) return { g: 1, p: 0 }; const e = this.ear, dx = pos.x - e.x, dy = pos.y - e.y, dz = pos.z - e.z, d = Math.hypot(dx, dy, dz); if (d > range) return null;
    return { g: (1 - d / range) ** 1.6, p: d < 1 ? 0 : clamp((dx * e.rx + dz * e.rz) / d, -1, 1) * 0.75 };
  }
  out(pos, v = 1, range) { if (!this.ctx || this.ctx.state !== 'running') return null; const q = this.place(pos, range); if (!q || q.g * v < 0.012) return null; const g = this.ctx.createGain(), p = this.ctx.createStereoPanner(); g.gain.value = q.g * v; p.pan.value = q.p; g.connect(p); p.connect(this.sfx); p.connect(this.rev); return g; }
  play(b, o, rate = 1, when = 0) { const s = this.ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; s.connect(o); s.start(this.ctx.currentTime + when); return s; }
  /** A few takes of each fart, so they never sound copy-pasted. Rendering one costs ~10 ms, so warm() does it before the round. */
  bank(type, loop) { const l = this.buf.get(type + (loop ? '~' : '')); return l?.length ? l[Math.floor(Math.random() * l.length)] : this.record(type, loop); }
  record(type, loop) { const k = type + (loop ? '~' : ''), sr = Math.min(32000, this.ctx.sampleRate), d = renderFart(sr, type, loop), b = this.ctx.createBuffer(1, d.length, sr); b.copyToChannel(d, 0); if (!this.buf.has(k)) this.buf.set(k, []); this.buf.get(k).push(b); return b; }
  warm(types) {
    const todo = [...new Set(types)].flatMap((t) => [[t, false], [t, true], [t, false], [t, false], [t, false]]); clearInterval(this.warmT);
    this.warmT = setInterval(() => { if (!this.ctx) return; for (;;) { const q = todo.shift(); if (!q) return clearInterval(this.warmT); const have = this.buf.get(q[0] + (q[1] ? '~' : ''))?.length || 0; if (have < (q[1] ? 1 : 4)) { this.record(...q); return; } } }, 60);
  }

  fart(type = 'classic', pos, { v = 0.75, rate = 1 } = {}) { const o = this.out(pos, v); if (o) this.play(this.bank(type), o, rate * rnd(0.9, 1.12)); }
  /** Keep a sustained toot alive for `id`; call every frame with on=true/false. */
  hold(id, on, type, pos, rate = 1) {
    let L = this.loops.get(id); if (!this.ctx || this.ctx.state !== 'running') return;
    if (on && !L) { const q = this.place(pos); if (!q || q.g < 0.1 || this.loops.size > 5) return; const g = this.ctx.createGain(), p = this.ctx.createStereoPanner(); g.gain.value = 0; g.connect(p); p.connect(this.sfx); p.connect(this.rev); const s = this.ctx.createBufferSource(); s.buffer = this.bank(type, true); s.loop = true; s.connect(g); s.start(); L = { g, p, s, t: this.ctx.currentTime, base: rnd(0.9, 1.1) }; this.loops.set(id, L); }
    if (!L) return; const t = this.ctx.currentTime;
    if (!on) { L.g.gain.setTargetAtTime(0, t, 0.035); L.s.stop(t + 0.2); this.loops.delete(id); return; }
    const q = this.place(pos); L.g.gain.setTargetAtTime(q ? q.g * 0.55 : 0, t, 0.03); if (q) L.p.pan.setTargetAtTime(q.p, t, 0.05); L.s.playbackRate.setTargetAtTime(L.base * rate * (1 + Math.min(0.5, (t - L.t) * 0.22) + Math.sin(t * 13) * 0.04), t, 0.04);
  }
  stopAll() { for (const id of [...this.loops.keys()]) this.hold(id, false); }

  tone(o, f, f2, d, { type = 'sine', v = 0.5, at = 0, a = 0.005 } = {}) { if (!o) return; const c = this.ctx, t = c.currentTime + at, s = c.createOscillator(), g = c.createGain(); s.type = type; s.frequency.setValueAtTime(f, t); if (f2 !== f) s.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + d); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0008, t + d); s.connect(g).connect(o); s.start(t); s.stop(t + d + 0.03); }
  hiss(o, f, f2, d, { q = 1, v = 0.5, at = 0, type = 'bandpass' } = {}) { if (!o) return; const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.nb; s.loop = true; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0008, t + d); s.connect(b).connect(g).connect(o); s.start(t, Math.random()); s.stop(t + d + 0.03); }
  /** Tiny formant voice: oof, waah, yay. */
  voice(kind, pos, pitch = 1) {
    const o = this.out(pos, 0.5); if (!o) return; const c = this.ctx, t = c.currentTime, S = { oof: [0.2, 330, 170, [420, 820], [320, 640]], waah: [0.9, 620, 260, [800, 1300], [640, 1000]], yay: [0.42, 420, 700, [420, 2100], [760, 1700]], hup: [0.11, 360, 480, [600, 1000], [700, 1100]] }[kind], [d, f, f2, A, B] = S;
    const s = c.createOscillator(), g = c.createGain(), vib = c.createOscillator(), vg = c.createGain(); s.type = 'sawtooth'; s.frequency.setValueAtTime(f * pitch, t); s.frequency.exponentialRampToValueAtTime(f2 * pitch, t + d); vib.frequency.value = 11; vg.gain.value = kind === 'waah' ? 22 : 5; vib.connect(vg).connect(s.frequency); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.9, t + 0.02); g.gain.setValueAtTime(0.9, t + d * 0.6); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    for (let i = 0; i < 2; i++) { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = 7; b.frequency.setValueAtTime(A[i] * pitch ** 0.4, t); b.frequency.linearRampToValueAtTime(B[i] * pitch ** 0.4, t + d); s.connect(b).connect(g); } g.connect(o); s.start(t); vib.start(t); s.stop(t + d + 0.05); vib.stop(t + d + 0.05);
  }

  fx(name, pos, k = 1) {
    if (!this.ctx || this.ctx.state !== 'running') return; const now = this.ctx.currentTime; if (now - (this.last[name] || 0) < 0.035) return; this.last[name] = now; const o = this.out(pos, 1), T = (...a) => this.tone(o, ...a), H = (...a) => this.hiss(o, ...a); if (!o) return;
    switch (name) {
      case 'jump': T(260 * k, 560 * k, 0.15, { type: 'triangle', v: 0.3 }); break;
      case 'land': T(120, 50, 0.12, { v: 0.5 }); H(500, 180, 0.1, { v: 0.18 }); break;
      case 'bounce': T(130, 520, 0.28, { type: 'triangle', v: 0.45 }); T(90, 300, 0.2, { v: 0.4 }); this.fart(Math.random() < 0.5 ? 'classic' : 'squeak', pos, { v: 0.7, rate: 1.15 }); break;
      case 'bump': T(700, 180, 0.22, { type: 'square', v: 0.14 }); T(220, 500, 0.25, { v: 0.5 }); break;
      case 'knock': H(1800, 300, 0.16, { v: 0.8 }); T(190, 45, 0.25, { v: 0.9 }); T(900, 200, 0.12, { type: 'square', v: 0.12 }); this.voice('oof', pos, rnd(0.9, 1.5)); break;
      case 'stomp': T(300, 800, 0.1, { type: 'square', v: 0.16 }); T(500, 900, 0.14, { v: 0.4, at: 0.05 }); break;
      case 'dive': H(500, 1900, 0.2, { v: 0.2 }); this.voice('hup', pos, rnd(1, 1.4)); break;
      case 'splash': H(900, 250, 0.6, { v: 0.7, q: 0.6 }); T(400, 90, 0.35, { v: 0.4 }); for (let i = 0; i < 4; i++) T(rnd(300, 500), rnd(700, 1100), 0.08, { v: 0.22, at: 0.12 + i * 0.07 }); break;
      case 'blast': T(120, 28, 0.6, { v: 1.2 }); H(900, 90, 0.5, { v: 0.9, q: 0.5 }); this.fart('ripper', pos, { v: 1.1, rate: 0.72 }); break;
      case 'boom': T(90, 22, 1.1, { v: 1.4 }); H(1600, 60, 1, { v: 1.2, q: 0.4 }); this.fart('wet', pos, { v: 1.2, rate: 0.6 }); break;
      case 'eat': for (let i = 0; i < 3; i++) H(1600, 700, 0.06, { v: 0.5, at: i * 0.08 }); T(420, 840, 0.14, { v: 0.35, at: 0.24, type: 'triangle' }); break;
      case 'mega': [523, 659, 784, 1047].forEach((f, i) => T(f, f, 0.16, { type: 'square', v: 0.14, at: i * 0.07 })); break;
      case 'cork': T(900, 300, 0.09, { v: 0.6 }); H(2500, 900, 0.07, { v: 0.5 }); break;
      case 'inflate': T(180, 900, 3, { type: 'triangle', v: 0.2, a: 0.3 }); H(3000, 5000, 3, { v: 0.05 }); break;
      case 'pop': T(1300, 120, 0.12, { v: 1 }); H(4000, 400, 0.14, { v: 0.9 }); this.fart('ripper', pos, { v: 1.1, rate: 1.1 }); break;
      case 'door': H(700, 200, 0.22, { v: 0.9, q: 0.7 }); T(170, 60, 0.2, { v: 0.7, type: 'triangle' }); break;
      case 'locked': T(130, 85, 0.14, { v: 0.9, type: 'triangle' }); H(380, 200, 0.09, { v: 0.4 }); break;
      case 'crumble': for (let i = 0; i < 4; i++) H(rnd(900, 2200), 500, 0.05, { v: 0.16, at: i * 0.035 }); break;
      case 'check': [784, 1175].forEach((f, i) => T(f, f, 0.22, { type: 'triangle', v: 0.4, at: i * 0.09 })); break;
      case 'count': T(440, 440, 0.2, { type: 'square', v: 0.2 }); T(220, 220, 0.2, { v: 0.5 }); break;
      case 'go': [523, 784, 1047].forEach((f) => T(f, f, 0.5, { type: 'sawtooth', v: 0.13 })); this.fart('ripper', null, { v: 0.9 }); break;
      case 'win': [523, 659, 784, 1047, 784, 1047].forEach((f, i) => { T(f, f, i === 5 ? 0.6 : 0.16, { type: 'square', v: 0.14, at: i * 0.11 }); T(f / 2, f / 2, 0.18, { type: 'triangle', v: 0.3, at: i * 0.11 }); }); break;
      case 'lose': [311, 294, 277].forEach((f, i) => T(f, f * 0.99, 0.28, { type: 'sawtooth', v: 0.16, at: i * 0.3 })); T(262, 196, 0.95, { type: 'sawtooth', v: 0.18, at: 0.9 }); break;
      case 'tick': T(1500, 1500, 0.04, { type: 'square', v: 0.12 }); break;
      case 'pass': T(800, 300, 0.12, { type: 'square', v: 0.2 }); T(300, 900, 0.12, { v: 0.4, at: 0.08 }); break;
      case 'goal': H(900, 1400, 1.6, { v: 0.5, q: 0.4 }); [392, 523, 659, 784].forEach((f, i) => T(f, f, 0.4, { type: 'sawtooth', v: 0.13, at: i * 0.12 })); break;
      case 'kick': T(200, 70, 0.14, { v: 0.9 }); H(800, 300, 0.07, { v: 0.4 }); break;
      case 'sync': [392, 494, 587, 784, 988].forEach((f, i) => T(f, f, 0.25, { type: 'triangle', v: 0.35, at: i * 0.05 })); this.fart('tuba', pos, { v: 1 }); break;
      case 'crash': T(160, 55, 0.25, { v: 0.9 }); H(700, 200, 0.25, { v: 0.6 }); break;
      case 'launch': T(180, 900, 0.35, { type: 'triangle', v: 0.5 }); H(500, 2400, 0.35, { v: 0.4 }); break;
      case 'smash': H(4200, 900, 0.25, { v: 0.9 }); for (let i = 0; i < 6; i++) T(rnd(1400, 3200), rnd(900, 1500), 0.1, { v: 0.16, at: i * 0.03, type: 'triangle' }); T(120, 50, 0.2, { v: 0.8 }); break;
      case 'chomp': H(900, 200, 0.07, { v: 1 }); T(160, 60, 0.12, { v: 1, type: 'triangle' }); H(1200, 300, 0.06, { v: 0.8, at: 0.12 }); this.fart('squeak', pos, { v: 0.7 }); break;
      case 'jet': H(300, 1400, 0.9, { v: 0.6, q: 0.5 }); T(70, 160, 0.7, { v: 0.6 }); break;
      case 'gust': H(350, 900, 1.4, { v: 0.35, q: 0.8 }); break;
      case 'rumble': H(120, 260, 1.2, { v: 1.1 * k, q: 0.5 }); T(48, 40, 1.1, { v: 0.8 * k }); break;
      case 'flush': H(1500, 160, 1.9, { v: 1, q: 0.6 }); for (let i = 0; i < 7; i++) T(rnd(160, 320), rnd(420, 700), 0.12, { v: 0.35, at: 0.3 + i * 0.17 }); this.fart('wet', pos, { v: 0.9, rate: 0.8 }); break;
      case 'pinball': [1568, 2093, 1568].forEach((f, i) => T(f, f, 0.12, { type: 'square', v: 0.11, at: i * 0.045 })); T(240, 620, 0.12, { type: 'triangle', v: 0.6 }); break;
      case 'thunder': H(5200, 900, 0.12, { v: 1.1 * k }); H(900, 60, 1.6, { v: 1.2 * k, q: 0.4, at: 0.03 }); T(70, 26, 1.3, { v: 1 * k, at: 0.03 }); break;
      case 'zap': for (let i = 0; i < 5; i++) T(rnd(1800, 3400), rnd(200, 500), 0.06, { type: 'sawtooth', v: 0.18, at: i * 0.04 }); H(6000, 1200, 0.3, { v: 0.7 }); break;
      case 'burp': T(105, 62, 1.5, { type: 'sawtooth', v: 0.5 * k, a: 0.04 }); T(128, 70, 1.4, { type: 'square', v: 0.16 * k, a: 0.04 }); H(260, 120, 1.5, { v: 0.9 * k, q: 2.2 }); this.fart('tuba', pos, { v: 0.9 * k, rate: 0.6 }); break;
      case 'squelch': H(500, 140, 0.22, { v: 0.9, q: 1.6 }); T(220, 80, 0.2, { v: 0.6 }); break;
      case 'ding': T(1319, 1319, 0.2, { type: 'triangle', v: 0.22 }); T(1976, 1976, 0.24, { v: 0.12, at: 0.03 }); break;
      case 'boost': H(400, 2600, 0.5, { v: 0.45 }); T(200, 900, 0.4, { type: 'triangle', v: 0.35 }); break;
      case 'click': T(620, 920, 0.06, { type: 'triangle', v: 0.35 }); break;
      case 'hover': T(880, 900, 0.03, { v: 0.1 }); break;
      case 'coin': [988, 1319].forEach((f, i) => T(f, f, 0.2, { type: 'square', v: 0.1, at: i * 0.07 })); break;
      case 'chat': T(700, 1000, 0.07, { v: 0.25 }); break;
      case 'err': T(200, 150, 0.2, { type: 'square', v: 0.15 }); break;
    }
  }

  // ---- music: a tiny oom-pah sequencer -------------------------------------------------------
  music(name) { this.pending = name; if (!this.ctx) return; if (this.song === SONGS[name]) return; this.song = SONGS[name] || null; this.beat = 0; this.next = this.ctx.currentTime + 0.1; this.mel = null; }
  tickMusic() {
    const c = this.ctx, S = this.song; if (!S || c.state !== 'running' || this.vol.music <= 0) { if (c) this.next = Math.max(this.next || 0, c.currentTime + 0.05); return; }
    if (this.next < c.currentTime - 0.5) this.next = c.currentTime + 0.05; const st = 60 / S.bpm / 4;
    while (this.next < c.currentTime + 0.2) { this.step16(S, this.beat, this.next, st); this.beat++; this.next += st * (this.beat % 2 ? 1 + S.swing : 1 - S.swing); }
  }
  note(t, f, d, type, v, cut = 0) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.012); g.gain.exponentialRampToValueAtTime(0.001, t + d); let n = o; if (cut) { const b = c.createBiquadFilter(); b.type = 'lowpass'; b.frequency.setValueAtTime(cut * 2.2, t); b.frequency.exponentialRampToValueAtTime(cut, t + d); b.Q.value = 3; o.connect(b); n = b; } n.connect(g).connect(this.mus); o.start(t); o.stop(t + d + 0.02); }
  drum(t, hp, d, v) { const c = this.ctx, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.nb; b.type = 'highpass'; b.frequency.value = hp; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d); s.connect(b).connect(g).connect(this.mus); s.start(t, Math.random()); s.stop(t + d + 0.02); }
  step16(S, n, t, st) {
    const bar = Math.floor(n / 16), i = n % 16, ch = S.ch[bar % S.ch.length], hz = (m) => 440 * 2 ** ((m - 69) / 12), tri = ch[1] ? [0, 3, 7] : [0, 4, 7];
    if (i % 8 === 0) this.note(t, hz(ch[0] - 24 + (i === 8 ? 7 - (ch[0] > 64 ? 12 : 0) : 0)), st * 3.2, 'sawtooth', 0.34, 260);
    if (i % 8 === 4) for (const k of tri) this.note(t, hz(ch[0] + k), st * 1.5, 'triangle', 0.15);
    if (S.drive && i % 4 === 2) for (const k of tri) this.note(t, hz(ch[0] + k + 12), st * 0.9, 'square', 0.028);
    if (i % 8 === 0 || (S.drive && i % 4 === 0)) { const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); g.gain.setValueAtTime(0.62, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16); o.connect(g).connect(this.mus); o.start(t); o.stop(t + 0.18); }
    if (i % 8 === 4) this.drum(t, 1400, 0.11, 0.26); if (i % 2 === 0) this.drum(t, 7000, 0.03, i % 4 === 2 ? 0.13 : 0.06);
    // kazoo lead: regenerate a motif every 4 bars, repeat it so it sticks in your head
    if (n % 64 === 0 || !this.mel) { if (!this.mel || bar % 8 === 0) { let p = 2; this.mel = Array.from({ length: 32 }, (_, k) => { if (k % 2 && Math.random() < 0.6) return null; if (Math.random() < 0.28) return null; p = clamp(p + Math.round(rnd(-2.2, 2.2)), -1, 7); return p; }); } }
    const m = this.mel[(n >> 1) % 32]; if (i % 2 === 0 && m !== null && m !== undefined && bar % 8 < 7) { const sc = S.minor ? [0, 3, 5, 7, 10] : [0, 2, 4, 7, 9], f = hz(S.key + 12 + sc[((m % 5) + 5) % 5] + 12 * Math.floor(m / 5)); this.note(t, f, st * 2.1, 'sawtooth', 0.085, 1300); this.note(t, f * 1.007, st * 2, 'square', 0.04, 1700); }
    if (bar % 8 === 7 && (i === 8 || i === 12)) { const b = this.bank(i === 8 ? 'tuba' : 'squeak'), g = this.ctx.createGain(); g.gain.value = 0.42; g.connect(this.mus); this.play(b, g, i === 8 ? 1 : 1.2, t - this.ctx.currentTime); }
  }
}
const SONGS = {
  menu: { bpm: 112, swing: 0.16, key: 60, ch: [[60], [57, 1], [65], [67], [60], [64, 1], [65], [67]] },
  lobby: { bpm: 104, swing: 0.2, key: 65, ch: [[65], [65], [70], [72], [65], [62, 1], [67, 1], [60]] },
  race: { bpm: 148, swing: 0.06, key: 62, drive: 1, ch: [[62], [62], [67], [69], [62], [71, 1], [67], [69]] },
  arena: { bpm: 136, swing: 0.1, key: 57, minor: 1, drive: 1, ch: [[57, 1], [57, 1], [65], [64], [57, 1], [62, 1], [64], [64]] },
  river: { bpm: 126, swing: 0.18, key: 67, ch: [[67], [72], [67], [74], [64, 1], [72], [74], [67]] },
  final: { bpm: 160, swing: 0.02, key: 64, minor: 1, drive: 1, ch: [[64, 1], [60], [67], [62], [64, 1], [60], [62], [71]] },
  podium: { bpm: 120, swing: 0.14, key: 60, ch: [[60], [65], [67], [60]] },
};
export const sound = new Sound();
