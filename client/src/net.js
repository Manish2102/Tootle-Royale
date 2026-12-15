// WebSocket client: clock sync, snapshot buffer, auto-reconnect.
import { decodeSnapshot, encodeState, encodeRaftInput } from '@shared/protocol.js';

export class Net {
  constructor() { this.h = {}; this.offset = 0; this.rtt = 0; this.best = []; this.snaps = []; this.open = false; this.tries = 0; this.synced = false; }
  on(t, fn) { this.h[t] = fn; return this; }
  emit(t, m) { this.h[t]?.(m); }
  now() { return performance.now() / 1000 + this.offset; }

  connect(hello) {
    this.hello = hello; const ws = this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`); ws.binaryType = 'arraybuffer';
    ws.onopen = () => { this.open = true; this.tries = 0; this.best = []; this.send({ t: 'hello', ...this.hello() }); for (let i = 0; i < 6; i++) setTimeout(() => this.ping(), i * 120); clearInterval(this.pt); this.pt = setInterval(() => this.ping(), 2500); this.emit('open'); };
    ws.onmessage = (e) => {
      if (typeof e.data !== 'string') { const s = decodeSnapshot(new DataView(e.data)); const L = this.snaps[this.snaps.length - 1]; if (L && s.time <= L.time) return; this.snaps.push(s); if (this.snaps.length > 30) this.snaps.shift(); return; }
      const m = JSON.parse(e.data); if (m.t === 'pong') return this.pong(m); if (m.t === 'hi' && !this.synced) this.offset = m.s - performance.now() / 1000; this.emit(m.t, m);
    };
    ws.onclose = () => { const was = this.open; this.open = false; clearInterval(this.pt); this.snaps.length = 0; if (was) this.emit('lost'); const d = Math.min(6000, 500 * 2 ** this.tries++); setTimeout(() => this.connect(this.hello), d); };
  }
  ping() { this.send({ t: 'ping', c: performance.now() / 1000 }); }
  pong(m) {
    const n = performance.now() / 1000, rtt = n - m.c; this.best.push({ rtt, off: m.s + rtt / 2 - n }); if (this.best.length > 14) this.best.shift();
    const b = this.best.reduce((a, q) => (q.rtt < a.rtt ? q : a)); this.rtt = this.rtt ? this.rtt * 0.8 + rtt * 0.2 : rtt;
    // glide small corrections, snap large ones
    if (!this.synced || Math.abs(b.off - this.offset) > 0.15) { this.offset = b.off; this.synced = true; } else this.offset += (b.off - this.offset) * 0.25;
  }
  send(m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  sendState(s) { if (this.ws?.readyState === 1 && this.ws.bufferedAmount < 60000) this.ws.send(encodeState(s)); }
  sendRaft(a, push, f) { if (this.ws?.readyState === 1) this.ws.send(encodeRaftInput(a, push, f)); }

  /** Two snapshots straddling time t, plus the blend factor. */
  sample(t) {
    const S = this.snaps; if (!S.length) return null; for (let i = S.length - 1; i > 0; i--) if (S[i - 1].time <= t) { const a = S[i - 1], b = S[i]; return { a, b, k: Math.min(1.6, Math.max(0, (t - a.time) / (b.time - a.time || 1))) }; } return { a: S[0], b: S[0], k: 0 };
  }
}
