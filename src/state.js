// Everything the visitor can change, in one plain object that is saved locally and can be shared as a link.
import { KINDS, FORMS } from './school.js'

const fish = (n = {}) => Object.fromEntries(Object.keys(KINDS).map(k => { const [c, form] = [].concat(n[k] ?? 0); return [k, { n: c, form: form || Object.keys(FORMS[k])[0], size: 1, hue: 0, sat: 1, lum: 1 }] }))
const make = o => ({
  room: { id: 'library', hour: .15, lamps: 1.1, warmth: 3100, ...o.room },
  tank: { shape: 'panorama', length: 1.5, height: .62, depth: .58, frame: 'rimless', stand: 'walnut', lamp: 'bar', ...o.tank },
  water: { tint: 'clear', depth: .4, haze: .15, ripple: 1, ...o.water },
  light: { power: 1, kelvin: 6200, hue: null, shafts: .6, caustics: 1, ...o.light },
  air: { columns: 2, rate: .5, size: 1, motes: .5, ...o.air },
  scape: { style: 'river', ground: 'sand', plants: 1, leaf: 0, corals: 'reef', seed: 3, ...o.scape },
  fish: fish(o.fish), life: 1,
  sound: { all: 1, water: 1, bubbles: .8, food: 1, room: 1 },
  lens: { blur: .45, exposure: 1, grain: .4, drift: true, ...o.lens },
})

export const SETTINGS = {
  'Evening study': make({ fish: { 'neon-tetra': 34, 'angelfish': 5, 'corydoras': 6 }, scape: { ground: 'sand', seed: 3 } }),
  'Snowed in': make({ room: { id: 'cabin', hour: .30, lamps: 1, warmth: 2700 }, tank: { stand: 'oak', frame: 'black', shape: 'bow' }, scape: { style: 'reef', ground: 'coral', seed: 5 }, fish: { 'clownfish': 6, 'blue-tang': 3, 'yellow-tang': 4, 'royal-gramma': 5 }, light: { kelvin: 8800, power: 1.05 }, water: { tint: 'lagoon', depth: .45 } }),
  'Above the bay': make({ room: { id: 'loft', hour: .40, lamps: .9, warmth: 3000 }, tank: { stand: 'chalk', shape: 'panorama', length: 1.6 }, scape: { style: 'stone', ground: 'sand', seed: 8 }, fish: { 'neon-tetra': [46, 'cardinal'], 'discus': 5 }, light: { kelvin: 6800 } }),
  'Now serving 47': make({ room: { id: 'clinic', hour: .9, lamps: .8, warmth: 4300 }, tank: { stand: 'chalk', shape: 'hexagon', height: .7, frame: 'white' }, scape: { style: 'wreck', ground: 'pebble', seed: 2 }, fish: { 'goldfish': 6, 'corydoras': 5 }, air: { columns: 3, rate: .7 } }),
  'After midnight': make({ room: { id: 'library', hour: .02, lamps: .12, warmth: 2500 }, tank: { shape: 'cylinder', height: .75, stand: 'ebony', frame: 'brass' }, scape: { style: 'reef', ground: 'black', corals: 'dusk', seed: 11 }, fish: { 'clownfish': [4, 'darwin'], 'royal-gramma': 6, 'yellow-tang': [2, 'violet'] }, light: { kelvin: 12000, power: .9, shafts: 1 }, water: { tint: 'lagoon', depth: .48 } }),
}

const merge = (a, b) => { for (const k in a) if (b && k in b) { if (a[k] && typeof a[k] === 'object') { if (b[k] && typeof b[k] === 'object') merge(a[k], b[k]) } else if (a[k] === null || typeof b[k] === typeof a[k]) a[k] = b[k] } return a }
export const copy = o => structuredClone(o)
export const first = () => copy(SETTINGS['Evening study'])
const KEY = 'feed-the-fish'
const pack = s => btoa(JSON.stringify(s)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
/** A link or a saved visit may be old or damaged: unknown keys are dropped, wrong types and values ignored. */
export function clean(raw, checks) {
  const s = merge(first(), raw), d = first()
  for (const [path, ok] of Object.entries(checks)) { const [a, b] = path.split('.'), t = b ? s[a] : s, k = b || a; if (Array.isArray(ok) ? !ok.includes(t[k]) : !(t[k] >= ok.min && t[k] <= ok.max)) t[k] = b ? d[a][b] : d[a] }
  for (const [k, f] of Object.entries(s.fish)) { f.n = Math.min(KINDS[k].max, Math.max(0, Math.round(+f.n || 0))); if (!(f.form in FORMS[k])) f.form = Object.keys(FORMS[k])[0]; f.size = Math.min(1.5, Math.max(.6, f.size)); f.hue = Math.min(.5, Math.max(-.5, f.hue)); f.sat = Math.min(1.6, Math.max(0, f.sat)); f.lum = Math.min(1.5, Math.max(.5, f.lum)) }
  return s
}
export function restore(checks) {
  for (const get of [() => location.hash.length > 9 && JSON.parse(atob(location.hash.slice(1).replaceAll('-', '+').replaceAll('_', '/'))), () => JSON.parse(localStorage.getItem(KEY))]) try { const s = get(); if (s) return clean(s, checks) } catch { /* unreadable: fall through to the next source */ }
  return first()
}
export const save = s => { try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* private mode: nothing to keep */ } }
/** The tank as an address. How loud you like it stays with you. */
export const link = ({ sound, ...s }) => location.href.split('#')[0] + '#' + pack(s)
