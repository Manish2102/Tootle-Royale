// Keyboard + mouse, gamepad and touch, merged into one intent object.
const KEYS = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'jump', ShiftLeft: 'turbo', ShiftRight: 'turbo', KeyE: 'dive', KeyC: 'dive', KeyQ: 'blast', KeyF: 'blast',
};
const DEAD = 0.18;

export class Input {
  constructor(canvas) {
    this.canvas = canvas; this.down = {}; this.edge = {}; this.lookX = 0; this.lookY = 0; this.zoom = 0; this.enabled = false; this.sens = 1; this.invert = false;
    this.lastLook = 0; this.device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys'; this.onKey = null; this.stick = { x: 0, y: 0 }; this.padPrev = [];
    addEventListener('keydown', (e) => {
      if (e.target.closest?.('input,textarea,select')) return;
      if (this.onKey?.(e) === true) { e.preventDefault(); return; }
      const k = KEYS[e.code]; if (!k || e.ctrlKey || e.metaKey) return; if (this.enabled) e.preventDefault(); if (!e.repeat) { this.press(k); this.device = 'keys'; }
    });
    addEventListener('keyup', (e) => { this.onKeyUp?.(e); const k = KEYS[e.code]; if (k) this.down[k] = false; });
    addEventListener('blur', () => { this.down = {}; });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled || this.device === 'touch') return;
      if (document.pointerLockElement !== canvas) { this.dragging = true; if (e.button === 0) this.lock(); return; }
      if (e.button === 0) this.press('dive'); if (e.button === 2) this.press('blast');
    });
    addEventListener('mouseup', (e) => { this.dragging = false; if (e.button === 0) this.down.dive = false; if (e.button === 2) this.down.blast = false; });
    addEventListener('mousemove', (e) => { if (!this.enabled) return; if (document.pointerLockElement === canvas || this.dragging) { if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return; this.look(e.movementX * 0.0024, e.movementY * 0.0021); } });
    canvas.addEventListener('wheel', (e) => { this.zoom += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => this.onLock?.(document.pointerLockElement === canvas));
    this.touch();
  }
  lock() { if (this.device !== 'touch') { try { this.canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* not available */ } } }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  press(k) { this.down[k] = true; this.edge[k] = true; }
  look(x, y) { this.lookX += x * this.sens; this.lookY += y * this.sens * (this.invert ? -1 : 1); this.lastLook = performance.now(); }

  touch() {
    const pad = document.getElementById('stick'), nub = pad?.firstElementChild, zone = document.getElementById('touch'); if (!zone) return; let sid = null, lid = null, lx = 0, ly = 0, cx = 0, cy = 0;
    const move = (t) => { let x = (t.clientX - cx) / 55, y = (t.clientY - cy) / 55; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.stick = { x, y: -y }; nub.style.transform = `translate(${x * 42}px,${y * 42}px)`; };
    zone.addEventListener('touchstart', (e) => { this.device = 'touch'; document.body.classList.add('is-touch'); for (const t of e.changedTouches) { const b = t.target.closest?.('[data-btn]'); if (b) { b.classList.add('on'); this.press(b.dataset.btn); continue; } if (t.clientX < innerWidth * 0.45 && sid === null) { sid = t.identifier; cx = t.clientX; cy = t.clientY; pad.style.left = cx + 'px'; pad.style.top = cy + 'px'; pad.classList.add('on'); move(t); } else if (lid === null) { lid = t.identifier; lx = t.clientX; ly = t.clientY; } } e.preventDefault(); }, { passive: false });
    zone.addEventListener('touchmove', (e) => { for (const t of e.changedTouches) { if (t.identifier === sid) move(t); else if (t.identifier === lid) { this.look((t.clientX - lx) * 0.0062, (t.clientY - ly) * 0.005); lx = t.clientX; ly = t.clientY; } } e.preventDefault(); }, { passive: false });
    const end = (e) => { for (const t of e.changedTouches) { const b = t.target.closest?.('[data-btn]'); if (b) { b.classList.remove('on'); this.down[b.dataset.btn] = false; } if (t.identifier === sid) { sid = null; this.stick = { x: 0, y: 0 }; nub.style.transform = ''; pad.classList.remove('on'); pad.style.left = pad.style.top = ''; } if (t.identifier === lid) lid = null; } };
    zone.addEventListener('touchend', end); zone.addEventListener('touchcancel', end);
  }

  pad() {
    const p = [...(navigator.getGamepads?.() || [])].find((g) => g && g.connected && g.mapping === 'standard'); this.padMove = null; if (!p) return;
    const dz = (v) => (Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD)), [lx, ly, rx, ry] = p.axes.map(dz); if (lx || ly || p.buttons.some((b) => b.pressed)) this.device = 'pad'; if (lx || ly) this.padMove = { x: lx, y: -ly };
    if (rx || ry) this.look(rx * 0.045, ry * 0.032);
    const map = { 0: 'jump', 1: 'dive', 2: 'blast', 5: 'turbo', 7: 'turbo', 3: 'emote' };
    for (const [i, k] of Object.entries(map)) { const d = p.buttons[i]?.pressed; if (d && !this.padPrev[i]) this.press(k); else if (!d && this.padPrev[i]) this.down[k] = false; this.padPrev[i] = d; }
  }

  /** Movement on the ground plane relative to the camera yaw. */
  move(camYaw) {
    const d = this.down; let x = (d.right ? 1 : 0) - (d.left ? 1 : 0), y = (d.up ? 1 : 0) - (d.down ? 1 : 0); if (this.padMove) { x += this.padMove.x; y += this.padMove.y; } x += this.stick.x; y += this.stick.y; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } if (l < 0.12) return { mx: 0, mz: 0, l: 0 };
    const s = Math.sin(camYaw), c = Math.cos(camYaw); return { mx: s * y - c * x, mz: c * y + s * x, l: Math.min(1, l) };
  }
  take(k) { const v = !!this.edge[k]; this.edge[k] = false; return v; }
  clearEdges() { this.edge = {}; }
}
