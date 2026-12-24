// Fish behavior: where each fish wants to go and how it gets there. No rendering here, so it can be tested in Node.
import { Vector3 } from 'three'

// len: body length in meters. cruise/dash: body lengths per second. turn: radians per second. band: preferred depth (0 floor, 1 surface).
// school: pull toward its own kind. paddle: how much it rows with its pectoral fins instead of its tail.
export const KINDS = {
  'neon-tetra': { name: 'Neon tetra', latin: 'Paracheirodon innesi', len: .046, cruise: 1.5, dash: 11, turn: 5.5, band: [.35, .7], school: 1, paddle: .3, beat: 5.2, sway: .16, burst: .6, max: 60 },
  'angelfish': { name: 'Angelfish', latin: 'Pterophyllum scalare', len: .125, cruise: .42, dash: 5, turn: 2.0, band: [.35, .75], school: .08, paddle: .9, beat: 1.8, sway: .11, burst: .1, max: 10 },
  'discus': { name: 'Discus', latin: 'Symphysodon', len: .145, cruise: .38, dash: 4.5, turn: 1.9, band: [.3, .65], school: .15, paddle: .9, beat: 1.7, sway: .10, burst: .1, max: 10 },
  'goldfish': { name: 'Goldfish', latin: 'Carassius auratus', len: .125, cruise: .7, dash: 6, turn: 2.6, band: [.2, .75], school: .3, paddle: .4, beat: 2.4, sway: .20, burst: .25, max: 12 },
  'corydoras': { name: 'Corydoras', latin: 'Corydoras paleatus', len: .06, cruise: .9, dash: 9, turn: 4.5, band: [.0, .05], school: .5, paddle: .2, beat: 4.5, sway: .17, burst: .7, max: 16, bottom: true },
  'betta': { name: 'Betta', latin: 'Betta splendens', len: .062, cruise: .55, dash: 6, turn: 2.8, band: [.5, .92], school: 0, paddle: .7, beat: 2.3, sway: .20, burst: .1, max: 4 },
  'clownfish': { name: 'Clownfish', latin: 'Amphiprion ocellaris', len: .085, cruise: .75, dash: 8, turn: 4.0, band: [.12, .5], school: .3, paddle: .8, beat: 3.4, sway: .22, burst: .15, max: 12, home: true },
  'blue-tang': { name: 'Blue tang', latin: 'Paracanthurus hepatus', len: .15, cruise: .75, dash: 6.5, turn: 2.6, band: [.3, .8], school: .12, paddle: .95, beat: 2.2, sway: .10, burst: .1, max: 10 },
  'yellow-tang': { name: 'Yellow tang', latin: 'Zebrasoma flavescens', len: .14, cruise: .7, dash: 6.5, turn: 2.7, band: [.25, .75], school: .15, paddle: .95, beat: 2.2, sway: .10, burst: .1, max: 12 },
  'royal-gramma': { name: 'Royal gramma', latin: 'Gramma loreto', len: .066, cruise: .7, dash: 9, turn: 4.6, band: [.1, .4], school: .1, paddle: .7, beat: 3.6, sway: .18, burst: .35, max: 12 },
}

export const FORMS = {
  'clownfish': { ocellaris: 'Ocellaris', darwin: 'Darwin black', naked: 'Pale-edged' }, 'yellow-tang': { yellow: 'Yellow', violet: 'Violet' }, 'blue-tang': { regal: 'Regal', 'yellow-belly': 'Yellow belly' },
  'royal-gramma': { royal: 'Royal', dusk: 'Dusk' }, 'neon-tetra': { neon: 'Neon', cardinal: 'Cardinal', green: 'Green neon' }, 'angelfish': { silver: 'Silver', koi: 'Koi', black: 'Black' },
  'discus': { turquoise: 'Turquoise', 'pigeon-blood': 'Pigeon blood', cobalt: 'Cobalt' }, 'goldfish': { gold: 'Gold', sarasa: 'Sarasa', black: 'Black' },
  'corydoras': { peppered: 'Peppered', albino: 'Albino' }, 'betta': { 'royal-blue': 'Royal blue', crimson: 'Crimson', pearl: 'Pearl' },
}

const v = new Vector3(), w = new Vector3(), n = { x: 0, z: 0 }
const rnd = (a, b) => a + Math.random() * (b - a), clamp = (x, a, b) => Math.min(b, Math.max(a, x))

export class School {
  constructor() { this.fish = []; this.food = []; this.rocks = []; this.liveliness = 1; this.onEat = null }

  /** foot: footprint(); floor(x, z): substrate height; y0..level: water column; rocks: [{x, y, z, r}] */
  setTank(foot, floor, level, rocks, home) {
    Object.assign(this, { foot, floor, level, rocks, home })
    for (const f of this.fish) this.contain(f, true)
  }

  spot(k, out = new Vector3()) {
    const m = k.len * .8
    for (let i = 0; i < 40; i++) {
      const x = rnd(-this.foot.ex, this.foot.ex), z = rnd(-this.foot.ez, this.foot.ez)
      if (this.foot.inside(x, z) < m) continue
      const y0 = this.floor(x, z) + k.len * .3, y1 = this.level - k.len * .45
      out.set(x, y0 + (y1 - y0) * (k.bottom ? 0 : rnd(...k.band)), z)
      if (!this.rocks.some(r => out.distanceTo(r) < r.r + k.len * .5)) return out
    }
    return out.set(0, (this.floor(0, 0) + this.level) / 2, 0)
  }

  add(kind, size = 1) {
    const k = { ...KINDS[kind] }; k.len *= size * rnd(.86, 1.12)
    const a = rnd(0, 6.283), f = {
      kind, k, pos: this.spot(k), dir: new Vector3(Math.cos(a), 0, Math.sin(a)), speed: k.len * k.cruise, goal: new Vector3(), wait: 0,
      phase: rnd(0, 6), bend: 0, bank: 0, jaw: 0, dash: 0, drive: 0, fright: 0, hunger: rnd(.5, 1), pace: rnd(.8, 1.2), target: null, bite: 0, breath: rnd(0, 6), rest: 0,
    }
    this.spot(k, f.goal); this.fish.push(f); return f
  }

  /** Keep the snout and tail inside the glass, above the sand and under the surface. */
  contain(f, hard) {
    const p = f.pos, m = f.k.len * .52, g = this.foot.inside(p.x, p.z, n)
    if (g < m) { p.x += n.x * (m - g); p.z += n.z * (m - g) }
    const lo = this.floor(p.x, p.z) + f.k.len * (f.k.bottom ? .13 : .3), hi = this.level - f.k.len * (f.target?.floating ? .12 : .32)
    p.y = clamp(p.y, lo, Math.max(lo, hi)); if (hard) this.spot(f.k, f.goal)
  }

  /** A knock on the glass: everyone near it bolts. */
  startle(p, reach = .55) {
    for (const f of this.fish) {
      const d = f.pos.distanceTo(p); if (d > reach) continue
      f.fright = 1 - d / reach * .5; f.dash = 1; f.target = null
      f.goal.copy(f.pos).sub(p).setY(rnd(-.05, .05)).normalize().multiplyScalar(rnd(.4, .8)).add(f.pos)
      this.clampGoal(f); f.wait = rnd(.8, 1.6)
    }
  }
  clampGoal(f) {
    const g = f.goal, m = f.k.len * .9, d = this.foot.inside(g.x, g.z, n); if (d < m) { g.x += n.x * (m - d); g.z += n.z * (m - d) }
    g.y = clamp(g.y, this.floor(g.x, g.z) + f.k.len * .3, this.level - f.k.len * .4)
  }

  step(dt) {
    const live = this.liveliness
    for (const f of this.fish) {
      const k = f.k, L = k.len
      f.fright = Math.max(0, f.fright - dt * .7); f.dash = Math.max(0, f.dash - dt * 1.4); f.hunger = Math.min(1, f.hunger + dt * .012); f.bite = Math.max(0, f.bite - dt * 5); f.wait -= dt
      // --- food: nearest flake it can notice, unless frightened or full
      if (f.target?.gone) f.target = null
      if (!f.target && f.fright < .2 && f.hunger > .12 && this.food.length) {
        let best = .3 + .75 * f.hunger
        for (const c of this.food) {
          if (c.gone || c.age < .15 + f.pace * .35) continue
          if (k.bottom && c.pos.y - this.floor(c.pos.x, c.pos.z) > .12) continue
          const d = f.pos.distanceTo(c.pos) * (1 + (c.claims || 0) * .35)
          if (d < best) { best = d; f.target = c }
        }
        if (f.target) { f.target.claims = (f.target.claims || 0) + 1; f.dash = 1 }
      }
      // --- bodies never pass through each other: compare along the length, not just the center
      for (const o of this.fish) if (o !== f) {
        const R = (L + o.k.len) * .5; if (f.pos.distanceToSquared(o.pos) > R * R) continue
        for (const s of [-.3, 0, .3]) for (const u of [-.3, 0, .3]) {
          w.copy(f.pos).addScaledVector(f.dir, s * L).sub(o.pos).addScaledVector(o.dir, -u * o.k.len); const d = w.length() || 1e-4, m = (L + o.k.len) * .17
          if (d < m) f.pos.addScaledVector(w, (m - d) / d * Math.min(1, dt * 4) * (o.k.len / R))
        }
      }
      // --- where to head
      let want = L * k.cruise * f.pace * (.55 + .45 * live)
      if (f.target) {
        v.copy(f.target.pos).sub(f.pos); const d = v.length(), reach = L * .5
        want = clamp((d - reach * .6) * 5, L * 1.0, L * k.dash * .62)
        w.copy(f.dir).multiplyScalar(reach).add(f.pos)
        const mouth = w.distanceTo(f.target.pos)
        if (mouth < L * .55) f.bite = Math.max(f.bite, .75)
        if (mouth < Math.max(.012, L * .20) || d < reach * .75) {
          f.target.gone = true; f.bite = 1; f.hunger -= .16; this.onEat?.(f, f.target); f.target = null; f.wait = 0
        }
      } else {
        v.copy(f.goal).sub(f.pos)
        if (v.length() < L * .8 || f.wait < 0) {
          this.spot(k, f.goal); if (k.home && this.home && Math.random() < .65) { f.goal.copy(this.home).add(w.set(rnd(-.13, .13), rnd(.02, .14), rnd(-.13, .13))); this.clampGoal(f) }
          f.wait = rnd(3, 9) / (.4 + .6 * live); f.rest = Math.random() < (k.bottom ? .55 : .25) ? rnd(.6, k.bottom ? 5 : 2.2) : 0; v.copy(f.goal).sub(f.pos)
        }
        if (f.rest > 0) { f.rest -= dt; want *= k.bottom ? .02 : .3 }
        v.normalize()
        // --- its own kind: gather, align, keep apart
        if (k.school > 0 && !f.fright) {
          let cx = 0, cy = 0, cz = 0, ax = 0, az = 0, c = 0
          for (const o of this.fish) if (o !== f && o.kind === f.kind) {
            const d = f.pos.distanceTo(o.pos); if (d > L * 8) continue
            cx += o.pos.x; cy += o.pos.y; cz += o.pos.z; ax += o.dir.x; az += o.dir.z; c++
            if (o.wait > f.wait && k.school > .8 && Math.random() < dt * .8) { f.goal.copy(o.goal); f.wait = o.wait }
          }
          if (c) v.addScaledVector(w.set(cx / c, cy / c, cz / c).sub(f.pos).divideScalar(L * 5), k.school * .5).add(w.set(ax / c, 0, az / c).multiplyScalar(k.school * .55))
        }
        if (f.dash > 0) want = Math.max(want, L * k.dash * f.dash * .8)
      }
      // --- keep off neighbors, rocks and glass
      for (const o of this.fish) if (o !== f) {
        const r = (L + o.k.len) * .72, d2 = f.pos.distanceToSquared(o.pos); if (d2 > r * r) continue
        const d = Math.sqrt(d2) || 1e-4; v.addScaledVector(w.copy(f.pos).sub(o.pos).divideScalar(d), (1 - d / r) * (f.target ? .5 : 2.6))
      }
      if (!f.target) for (const r of this.rocks) {
        const m = r.r + L * .9, d = f.pos.distanceTo(r); if (d < m) { w.copy(f.pos).sub(r).divideScalar(d || 1e-4); w.y += .25; v.addScaledVector(w, (1 - d / m) * 3.2) }
      }
      const ahead = L * (.75 + .5 * f.speed / (L * k.cruise + 1e-6)), g = this.foot.inside(f.pos.x + f.dir.x * L * .4, f.pos.z + f.dir.z * L * .4, n)
      if (g < ahead) { const p = (1 - g / ahead) * (f.target ? 1.1 : 2.6); v.x += n.x * p; v.z += n.z * p }
      if (k.bottom && !f.target) v.y = (this.floor(f.pos.x, f.pos.z) + L * .16 - f.pos.y) * 6
      const climb = k.bottom ? .5 : f.target ? .85 : .38, h = Math.hypot(v.x, v.z)
      v.y = clamp(v.y, -climb * h - .02, climb * h + .02); if (v.lengthSq() < 1e-8) v.copy(f.dir); v.normalize()
      // --- turn like something with a spine: limited rate, body bends into the turn
      const yaw = Math.atan2(f.dir.z, f.dir.x), to = Math.atan2(v.z, v.x); let dy = to - yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy))
      const rate = k.turn * (1 + 2.4 * Math.max(f.dash, f.target ? .7 : 0)), turn = clamp(dy * 3.2, -rate, rate)
      const pitch = Math.asin(clamp(f.dir.y, -1, 1)), py = pitch + clamp(Math.asin(clamp(v.y, -1, 1)) - pitch, -dt * 2.6, dt * 2.6), ny = yaw + turn * dt
      f.dir.set(Math.cos(ny) * Math.cos(py), Math.sin(py), Math.sin(ny) * Math.cos(py))
      f.bend += (clamp(turn / k.turn, -1.8, 1.8) - f.bend) * Math.min(1, dt * 9); f.bank += (clamp(turn * .07, -.22, .22) - f.bank) * Math.min(1, dt * 4)
      // --- thrust in strokes, glide between them
      want *= 1 - .55 * Math.min(1, Math.abs(dy) / 2.2)
      const pulse = 1 + k.burst * Math.sin(f.breath * .9 + f.phase * .05) * (f.target || f.dash ? 0 : 1); want *= pulse
      f.speed += (want - f.speed) * Math.min(1, dt * (want > f.speed ? 5 + 9 * f.dash : 1.7)); f.drive += (clamp(want / (L * k.cruise), 0, 7) - f.drive) * Math.min(1, dt * 6)
      f.pos.addScaledVector(f.dir, f.speed * dt); this.contain(f)
      f.phase += dt * 6.283 * k.beat * (.35 + .42 * f.drive) / (1 + .12 * f.drive); f.breath += dt * (6 + 5 * f.dash)
      f.jaw += (Math.max(f.bite, .09 + .09 * Math.sin(f.breath)) - f.jaw) * Math.min(1, dt * 22)
    }
  }
}
