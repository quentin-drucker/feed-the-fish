import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { School, KINDS } from '../src/school.js'

// an elliptical-ish box tank: 1.4 x .56 m, water from .9 to 1.4
const foot = { ex: .7, ez: .28, inside: (x, z, n) => { const a = .7 - Math.abs(x), b = .28 - Math.abs(z); if (n) { n.x = a < b ? -Math.sign(x) : 0; n.z = a < b ? 0 : -Math.sign(z) } return Math.min(a, b) } }
const make = (stock) => { const s = new School(); s.setTank(foot, () => .9, 1.4, [Object.assign(new Vector3(.2, .95, 0), { r: .1 })]); for (const [k, n] of Object.entries(stock)) for (let i = 0; i < n; i++) s.add(k); return s }
const run = (s, secs, each) => { for (let i = 0; i < secs * 60; i++) { s.step(1 / 60); each?.(i / 60) } }

test('every species stays inside the glass, above the sand and under the surface', () => {
  const s = make(Object.fromEntries(Object.keys(KINDS).map(k => [k, 3])))
  let i = 0
  run(s, 60, t => {
    if (++i % 400 === 0) s.startle(new Vector3(.6, 1.1, .2), 1)
    for (const f of s.fish) {
      assert.ok(Number.isFinite(f.pos.x + f.pos.y + f.pos.z + f.phase + f.jaw), f.kind + ' went non-finite')
      assert.ok(foot.inside(f.pos.x, f.pos.z) > f.k.len * .3, `${f.kind} through the glass at ${t}`)
      assert.ok(f.pos.y > .9 && f.pos.y < 1.4, f.kind + ' left the water')
    }
  })
})

test('nearby fish dart to food, open their mouths and eat it', () => {
  const s = make({ 'clownfish': 4, 'yellow-tang': 2 }); run(s, 2)
  const cruise = Math.max(...s.fish.map(f => f.speed)); let eaten = 0, top = 0, jaw = 0; s.onEat = () => eaten++
  s.food = Array.from({ length: 8 }, (_, i) => ({ pos: new Vector3(-.2 + i * .05, 1.3, 0), age: 1 }))
  run(s, 12, () => { for (const f of s.fish) { top = Math.max(top, f.speed); jaw = Math.max(jaw, f.jaw) }; s.food = s.food.filter(c => !c.gone) })
  assert.ok(eaten >= 6, `only ${eaten} eaten`); assert.ok(top > cruise * 1.8, 'no dart'); assert.ok(jaw > .6, 'jaw never opened')
})

test('tapping the glass scatters fish away from the tap', () => {
  const s = make({ 'neon-tetra': 20 }); run(s, 3)
  const p = s.fish.reduce((a, f) => a.add(f.pos), new Vector3()).divideScalar(20), mean = () => s.fish.reduce((a, f) => a + f.pos.distanceTo(p), 0) / 20
  const before = mean(); s.startle(p, 1.5); run(s, .8); assert.ok(mean() > before * 1.15, `${before} -> ${mean()}`)
})
