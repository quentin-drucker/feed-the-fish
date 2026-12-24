// Orbit, drift and follow. The camera never enters the glass, the walls or the floor.
import * as THREE from 'three'
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))

export class Rig {
  constructor(cam, el) {
    this.cam = cam; this.want = { a: .5, p: 1.36, r: 3.1, t: new THREE.Vector3(0, 1.12, 0) }; this.now = { a: .95, p: 1.28, r: 3.6, t: this.want.t.clone() }
    this.idle = 0; this.drift = true; this.half = [4, 3.6, 3.1]; this.follow = null; this.shift = 0; this.shiftY = 0; this.sx = this.sy = 0; this.pts = new Map(); this.click = null
    el.addEventListener('pointerdown', e => { if (e.button > 0 && e.pointerType === 'mouse' && e.button !== 2) return; el.setPointerCapture(e.pointerId); this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.moved = this.pts.size > 1 ? 99 : 0; this.idle = 0; this.held = this.grab?.(e) || false })
    el.addEventListener('pointermove', e => {
      const p = this.pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; this.moved += Math.abs(dx) + Math.abs(dy); this.idle = 0
      if (this.held) { p.x = e.clientX; p.y = e.clientY; this.pull?.(e); return }
      if (this.pts.size === 2) { const [q] = [...this.pts.values()].filter(o => o !== p), d0 = Math.hypot(p.x - q.x, p.y - q.y), d1 = Math.hypot(e.clientX - q.x, e.clientY - q.y); this.zoom(d0 / Math.max(d1, 1)) }
      else { this.want.a -= dx * .0052; this.want.p = clamp(this.want.p - dy * .0042, .35, 1.72) }
      p.x = e.clientX; p.y = e.clientY
    })
    const up = e => { if (!this.pts.delete(e.pointerId)) return; if (e.type === 'pointerup' && this.moved < 6 && !this.held) this.click?.(e); this.held = false }
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
    el.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(clamp(e.deltaY, -120, 120) * .0011)); this.idle = 0 }, { passive: false })
  }
  zoom(k) { this.want.r = clamp(this.want.r * k, .3, 4.2); if (this.follow) this.near = clamp((this.near || .5) * k, .22, 1.6) }
  go({ a, p, r, t }) { if (a !== undefined) this.want.a = this.now.a + Math.atan2(Math.sin(a - this.now.a), Math.cos(a - this.now.a)); if (p !== undefined) this.want.p = p; if (r !== undefined) this.want.r = r; if (t) this.want.t.copy(t); this.follow = null; this.idle = 0 }

  update(dt, foot, top) {
    const { want: w, now: n, cam } = this; this.idle += dt
    if (this.follow) { this.near ??= .5; w.t.lerp(this.follow.pos, Math.min(1, dt * 3)); const f = Math.atan2(this.follow.pos.x, this.follow.pos.z); if (this.idle > 2) w.a += Math.atan2(Math.sin(f - w.a), Math.cos(f - w.a)) * dt * .6 }
    else if (this.drift && this.idle > 7) { const e = Math.min(1, (this.idle - 7) / 5); w.a += dt * .035 * e; w.p += (1.36 + .10 * Math.sin(this.idle * .05) - w.p) * dt * .08 * e }
    const s = 1 - Math.exp(-dt * (this.idle < .3 ? 9 : 2.6)); n.a += (w.a - n.a) * s; n.p += (w.p - n.p) * s; n.t.lerp(w.t, s)
    // keep outside the glass, inside the walls
    const d = new THREE.Vector3(Math.sin(n.p) * Math.sin(n.a), Math.cos(n.p), Math.sin(n.p) * Math.cos(n.a)), m = .32
    let lo = .22, hi = 9
    if (foot) for (let r = .05; r < 2.2; r += .03) { const x = n.t.x + d.x * r, y = n.t.y + d.y * r, z = n.t.z + d.z * r; if (foot.inside(x, z) > -.13 && y < top + .32) lo = r + .03 }
    const [X, Z, Y] = this.half; for (const [v, o, h, l] of [[d.x, n.t.x, X - m, -X + m], [d.z, n.t.z, Z - m, -Z + m], [d.y, n.t.y, Y - .25, .28]]) if (Math.abs(v) > 1e-4) hi = Math.min(hi, ((v > 0 ? h : l) - o) / v)
    const r = clamp(this.follow ? Math.max(lo + .02, this.near) : w.r, lo, Math.max(lo, hi)); if (!this.follow) w.r = clamp(w.r, lo, 4.2); n.r += (r - n.r) * s; n.r = clamp(n.r, lo, Math.max(lo, hi))
    cam.position.copy(n.t).addScaledVector(d, n.r); cam.lookAt(n.t)
    this.sx += (this.shift - this.sx) * (1 - Math.exp(-dt * 5)); this.sy += (this.shiftY - this.sy) * (1 - Math.exp(-dt * 5))
    const W = innerWidth, H = innerHeight; if (Math.abs(this.sx) + Math.abs(this.sy) > .5) cam.setViewOffset(W, H, this.sx, this.sy, W, H); else cam.clearViewOffset()
  }
}
