import test from 'node:test'
import assert from 'node:assert/strict'
import { clean, first, SETTINGS } from '../src/state.js'

const checks = { 'room.id': ['library', 'cabin'], 'room.hour': { min: 0, max: 1 }, life: { min: 0, max: 2 } }
test('a damaged or hostile link falls back to safe values', () => {
  const s = clean({ room: { id: '../../x', hour: 1e9 }, life: null, evil: 1, fish: { 'neon-tetra': { n: 1e6, form: 'nope', size: 99, hue: 'x' }, shark: { n: 3 } }, tank: 'no' }, checks), d = first()
  assert.equal(s.room.id, d.room.id); assert.equal(s.room.hour, d.room.hour); assert.equal(s.life, d.life); assert.ok(!('evil' in s) && !('shark' in s.fish)); assert.deepEqual(s.tank, d.tank)
  assert.equal(s.fish['neon-tetra'].n, 60); assert.equal(s.fish['neon-tetra'].form, 'neon'); assert.equal(s.fish['neon-tetra'].size, 1.5); assert.equal(s.fish['neon-tetra'].hue, 0)
})
test('every built-in scene survives cleaning unchanged', () => { for (const s of Object.values(SETTINGS)) assert.deepEqual(clean(JSON.parse(JSON.stringify(s)), checks), s.room.id in { library: 1, cabin: 1 } ? s : { ...s, room: { ...s.room, id: 'library' } }) })
