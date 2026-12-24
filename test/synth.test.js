import test from 'node:test'
import assert from 'node:assert/strict'
import { bubbles, water, hearth, roomtone, echo, peak, rms, seeded, ROOMS, ONCE, ECHO } from '../src/synth.js'

const sr = 24000, sound = (x, name, loop) => {
  assert.ok(x.every(Number.isFinite), name + ' has broken samples'); assert.ok(peak(x) <= 1, name + ' clips: ' + peak(x)); assert.ok(rms(x) > 1e-4, name + ' is silent')
  if (loop) { let step = 0; for (let i = 1; i < x.length; i++) step = Math.max(step, Math.abs(x[i] - x[i - 1])); assert.ok(Math.abs(x[0] - x[x.length - 1]) <= step, name + ' clicks where it repeats') }
}
test('loops are audible, never clip and repeat without a click', () => {
  for (const [columns, rate, size] of [[1, 0, .5], [2, .5, 1], [5, 1, 2]]) bubbles(sr, { columns, rate, size }, seeded(1), 4).forEach(x => sound(x, 'bubbles', true))
  water(sr, seeded(2), 5).forEach(x => sound(x, 'water', true)); hearth(sr, seeded(3), 5).forEach(x => sound(x, 'hearth', true))
  for (const id in ROOMS) roomtone(id, sr, seeded(4), 6).forEach(x => sound(x, id, true))
  assert.equal(peak(bubbles(sr, { columns: 0, rate: 1, size: 1 }, seeded(1), 2)[0]), 0)
})
test('single sounds end in silence', () => { for (const k in ONCE) for (let s = 0; s < 12; s++) { const [x] = ONCE[k](sr, seeded(s)); sound(x, k); assert.ok(Math.abs(x[x.length - 1]) < 1e-3, k + ' is cut off') } })
test('every room has a tone and an echo', () => { for (const id in ECHO) echo(id, sr, seeded(1)).forEach(x => assert.ok(x.every(Number.isFinite))); assert.deepEqual(Object.keys(ECHO).sort(), Object.keys(ROOMS).sort()) })
