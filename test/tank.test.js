import test from 'node:test'
import assert from 'node:assert/strict'
import { COMPACT, SHAPES, footprint } from '../src/tank.js'

test('every tank keeps growing over the whole range of its size slider', () => {
  for (const shape of SHAPES) {
    const c = COMPACT[shape], top = c ? c[1] / c[0] : 2, w = [0, .5, .9, 1].map(k => footprint({ shape, length: 1 + (top - 1) * k, depth: .58 }).ex)
    for (let i = 1; i < w.length; i++) assert.ok(w[i] > w[i - 1] + .005, `${shape}: ${w}`)
    if (!c) assert.ok(footprint({ shape, length: 1.5, depth: .7 }).ez > footprint({ shape, length: 1.5, depth: .5 }).ez)
  }
})
