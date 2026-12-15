// Binary packets for the hot path (movement). Everything else is small JSON.
export const PKT = { STATE: 1, RAFT_INPUT: 2, SNAPSHOT: 3 };

const BODY_BYTES = 29;

/** s: {state,flags,gas,act,actN,gp,x,y,z,vx,vy,vz,yaw,cp} — x/y/z are local to piece `gp` when it moves. */
function writeBody(dv, o, s) {
  dv.setUint8(o, s.state); dv.setUint8(o + 1, s.flags); dv.setUint8(o + 2, s.gas);
  dv.setUint8(o + 3, s.act); dv.setUint8(o + 4, s.actN & 255); dv.setUint8(o + 5, s.cp & 255);
  dv.setUint8(o + 6, s.stink || 0);
  dv.setUint16(o + 7, s.gp);
  dv.setFloat32(o + 9, s.x); dv.setFloat32(o + 13, s.y); dv.setFloat32(o + 17, s.z);
  const q = (v) => Math.max(-32767, Math.min(32767, Math.round(v * 100)));
  dv.setInt16(o + 21, q(s.vx)); dv.setInt16(o + 23, q(s.vy)); dv.setInt16(o + 25, q(s.vz));
  let yaw = s.yaw % (Math.PI * 2);
  if (yaw > Math.PI) yaw -= Math.PI * 2; if (yaw < -Math.PI) yaw += Math.PI * 2;
  dv.setInt16(o + 27, Math.round(yaw * 10000));
}
function readBody(dv, o) {
  return {
    state: dv.getUint8(o), flags: dv.getUint8(o + 1), gas: dv.getUint8(o + 2),
    act: dv.getUint8(o + 3), actN: dv.getUint8(o + 4), cp: dv.getUint8(o + 5), stink: dv.getUint8(o + 6),
    gp: dv.getUint16(o + 7),
    x: dv.getFloat32(o + 9), y: dv.getFloat32(o + 13), z: dv.getFloat32(o + 17),
    vx: dv.getInt16(o + 21) / 100, vy: dv.getInt16(o + 23) / 100, vz: dv.getInt16(o + 25) / 100,
    yaw: dv.getInt16(o + 27) / 10000,
  };
}

export function encodeState(s) {
  const buf = new ArrayBuffer(1 + BODY_BYTES), dv = new DataView(buf);
  dv.setUint8(0, PKT.STATE); writeBody(dv, 1, s);
  return buf;
}
export function decodeState(dv) {
  if (dv.byteLength !== 1 + BODY_BYTES) return null;
  const s = readBody(dv, 1);
  for (const k of ['x', 'y', 'z']) if (!Number.isFinite(s[k]) || Math.abs(s[k]) > 2000) return null;
  return s;
}

/** ang: where the raft should go, push: 0..1 paddling effort, fart: gas on/off */
export function encodeRaftInput(ang, push, fart) {
  const buf = new ArrayBuffer(7), dv = new DataView(buf);
  dv.setUint8(0, PKT.RAFT_INPUT); dv.setFloat32(1, ang); dv.setUint8(5, fart ? 1 : 0); dv.setUint8(6, Math.round(Math.min(1, Math.max(0, push)) * 100));
  return buf;
}
export function decodeRaftInput(dv) {
  if (dv.byteLength !== 7) return null;
  const ang = dv.getFloat32(1);
  return Number.isFinite(ang) ? { ang, fart: !!dv.getUint8(5), push: Math.min(1, dv.getUint8(6) / 100) } : null;
}

/** players: [{n, s}], rafts: [{x,z,yaw,vx,vz,w,mask,sync,boost,dizzy,h,vy}], ball: {x,y,z,vx,vy,vz}|null */
export function encodeSnapshot(time, players, rafts, ball) {
  const size = 1 + 8 + 1 + players.length * (1 + BODY_BYTES) + 1 + rafts.length * 26 + 1 + (ball ? 24 : 0);
  const buf = new ArrayBuffer(size), dv = new DataView(buf);
  let o = 0;
  dv.setUint8(o, PKT.SNAPSHOT); dv.setFloat64(o + 1, time); dv.setUint8(o + 9, players.length); o = 10;
  for (const p of players) { dv.setUint8(o, p.n); writeBody(dv, o + 1, p.s); o += 1 + BODY_BYTES; }
  dv.setUint8(o++, rafts.length);
  for (const r of rafts) {
    dv.setFloat32(o, r.x); dv.setFloat32(o + 4, r.z); dv.setFloat32(o + 8, r.yaw);
    dv.setInt16(o + 12, r.vx * 100); dv.setInt16(o + 14, r.vz * 100); dv.setInt16(o + 16, r.w * 100);
    dv.setUint8(o + 18, r.mask || 0); for (const [i, k] of ['sync', 'boost', 'dizzy'].entries()) dv.setUint8(o + 19 + i, Math.min(255, (r[k] || 0) * 100)); dv.setInt16(o + 22, Math.min(32000, (r.h || 0) * 100)); dv.setInt16(o + 24, (r.vy || 0) * 100); o += 26;
  }
  dv.setUint8(o++, ball ? 1 : 0);
  if (ball) for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz']) { dv.setFloat32(o, ball[k]); o += 4; }
  return buf;
}
export function decodeSnapshot(dv) {
  let o = 10;
  const snap = { time: dv.getFloat64(1), players: new Map(), rafts: [], ball: null };
  const n = dv.getUint8(9);
  for (let i = 0; i < n; i++) { snap.players.set(dv.getUint8(o), readBody(dv, o + 1)); o += 1 + BODY_BYTES; }
  const rn = dv.getUint8(o++);
  for (let i = 0; i < rn; i++) {
    snap.rafts.push({
      x: dv.getFloat32(o), z: dv.getFloat32(o + 4), yaw: dv.getFloat32(o + 8),
      vx: dv.getInt16(o + 12) / 100, vz: dv.getInt16(o + 14) / 100, w: dv.getInt16(o + 16) / 100, mask: dv.getUint8(o + 18),
      sync: dv.getUint8(o + 19) / 100, boost: dv.getUint8(o + 20) / 100, dizzy: dv.getUint8(o + 21) / 100,
      h: dv.getInt16(o + 22) / 100, vy: dv.getInt16(o + 24) / 100,
    }); o += 26;
  }
  if (dv.getUint8(o++)) {
    const b = {}; for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz']) { b[k] = dv.getFloat32(o); o += 4; }
    snap.ball = b;
  }
  return snap;
}
