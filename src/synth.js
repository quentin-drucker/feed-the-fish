// Sounds computed from how the things that make them behave. No browser needed: everything returns plain samples.
// Bubbles ring at the Minnaert frequency and die away by van den Doel's damping (a little faster, being in a crowd), so size sets pitch and length.
const TAU = Math.PI * 2
export const seeded = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
const normal = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(TAU * r())
const db = v => 10 ** (v / 20)

/** Biquad filter, in place. */
function pass(x, type, f, q, sr) {
  const w = TAU * Math.min(f, sr * .45) / sr, c = Math.cos(w), a = Math.sin(w) / (2 * q), k = 1 + a
  const [b0, b1, b2] = type === 'low' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : type === 'high' ? [(1 + c) / 2, -1 - c, (1 + c) / 2] : [a, 0, -a]
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  for (let i = 0; i < x.length; i++) { const v = x[i], y = (b0 * v + b1 * x1 + b2 * x2 + 2 * c * y1 - (1 - a) * y2) / k; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y }
  return x
}
/** Band of noise whose center moves: f(t in 0-1) in Hz. */
function sweep(x, f, q, sr) { let lo = 0, bp = 0; const n = x.length; for (let i = 0; i < n; i++) { const g = 2 * Math.sin(Math.PI * f(i / n) / sr), hp = x[i] - lo - bp / q; bp += g * hp; lo += g * bp; x[i] = bp / q } return x }
const white = (n, r) => { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = r() * 2 - 1; return x }
/** Noise that repeats without a seam: the overhang is crossfaded into the start. */
function endless(n, sr, r, shape) { const k = sr >> 1, x = shape(white(n + k, r)); for (let i = 0; i < k; i++) { const w = i / k; x[i] = x[i] * Math.sqrt(w) + x[n + i] * Math.sqrt(1 - w) } return x.slice(0, n) }
/** A slow random curve from 0 to 1 that also repeats without a seam. */
function drift(n, hz, sr, r) { const m = Math.max(2, Math.round(n / sr * hz)), p = Array.from({ length: m }, r); return i => { const u = i / n * m, k = Math.floor(u), t = u - k, s = t * t * (3 - 2 * t); return p[k % m] * (1 - s) + p[(k + 1) % m] * s } }
const mix = (a, b, g = 1, at = 0) => { for (let i = 0; i < b.length; i++) a[(at + i) % a.length] += b[i] * g; return a }
const shaped = (x, f) => { for (let i = 0; i < x.length; i++) x[i] *= f(i); return x }
export const rms = x => { let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / x.length) }
export const peak = x => { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); return m }
const level = (ch, want, of = rms) => { const g = db(want) / (Math.max(...ch.map(of)) || 1); ch.forEach(x => shaped(x, () => g)); return ch }

/** One bubble of radius r meters, added to `out` (wrapping round). `rise`: how much the pitch climbs as it nears the surface. */
function bubble(out, at, r, gain, rise, sr) {
  const f = 3.26 / r, d = 1.6 * (.13 / r + .0072 * r ** -1.5), soft = Math.exp(-2.2 * f / sr); let up = 1; if (f > sr * .4) return
  const n = Math.floor(5.5 / d * sr), w = TAU * f / sr, dw = w * rise * d / sr, k = Math.exp(-d / sr); let c = 1, s = 0, e = gain, cr = Math.cos(w), sr1 = Math.sin(w); const cd = Math.cos(dw), sd = Math.sin(dw), N = out.length
  for (let i = 0; i < n; i++) { out[(at + i) % N] += s * e * (1 - up); e *= k; up *= soft; const t = c * cr - s * sr1; s = s * cr + c * sr1; c = t; const u = cr * cd - sr1 * sd; sr1 = sr1 * cd + cr * sd; cr = u }
}
/** Something solid being struck: each mode is [Hz, seconds to fade, strength]. */
function strike(out, at, modes, gain, sr) { for (const [f, d, a] of modes) { const n = Math.floor(d * sr), w = TAU * f / sr; for (let i = 0; i < n; i++) out[(at + i) % out.length] += Math.sin(w * i) * Math.exp(-6.9 * i / n) * Math.min(1, i / 12) * a * gain } }
/** A very short burst of filtered noise: contact, crackle, spray. */
const burst = (sec, type, f, q, r, sr, up = .0004) => { const n = Math.ceil(sec * sr * 1.4), x = pass(white(n, r), type, f, q, sr); return shaped(x, i => Math.min(1, i / sr / up) * Math.exp(-5 * i / sr / sec)) }
const pair = n => [new Float32Array(n), new Float32Array(n)]
const placed = (out, pan, add) => { const g = [Math.cos((pan + 1) * Math.PI / 4), Math.sin((pan + 1) * Math.PI / 4)]; out.forEach((x, i) => add(x, g[i])) }

/** Air stones: hundreds of small bubbles a second, coming in uneven streams, with now and then a fat one. */
export function bubbles(sr, { columns, rate, size }, r = Math.random, sec = 11) {
  const n = sr * sec, out = pair(n); if (!columns) return out
  for (let c = 0; c < columns; c++) {
    const pan = columns > 1 ? (c / (columns - 1) - .5) * 1.1 : .25, fast = drift(n, 9, sr, r), slow = drift(n, .7, sr, r), count = sec * (170 + 520 * rate)
    for (let i = 0; i < count; i++) {
      const at = Math.floor(r() * n); if (r() > .15 + .85 * fast(at) * (.4 + .6 * slow(at))) continue
      const R = Math.min(.0036 + .0022 * r(), Math.max(.0006, .0015 * Math.sqrt(size) * Math.exp(.45 * normal(r)))), g = (R / .002) ** .9 * r() ** 2, up = r() < .2 ? .05 * r() : .01
      placed(out, pan + (r() - .5) * .3, (x, k) => bubble(x, at, R, g * k, up, sr))
    }
    for (let i = 0; i < sec * (.5 + 1.3 * rate); i++) {        // a gulp of air: a few large ones tumbling after each other
      let at = Math.floor(r() * n), R = (.0030 + .0030 * r()) * Math.sqrt(size); const m = 4 + Math.floor(r() * 6)
      for (let j = 0; j < m; j++) { const g = .75 * (.25 + .75 * r()), R1 = R; placed(out, pan, (x, k) => bubble(x, at % n, R1, g * k, .03 * r(), sr)); at += Math.floor(sr * (.008 + .045 * r())); R = Math.max(.0012, R * (.62 + .45 * r())) }
    }
  }
  out.forEach(x => { const f = drift(n, 7, sr, r), fizz = shaped(endless(n, sr, r, y => pass(pass(y, 'high', 2600, .6, sr), 'low', 7500, .6, sr)), i => .3 + f(i)); mix(x, fizz, .30 * rms(x) / rms(fizz)) })   // bubbles bursting at the surface
  return level(out, -36 + 5 * rate + 1.2 * (columns - 2))
}

/** The filter's return: water sliding into water, soft swells lapping the glass, and the pump underneath. */
export function water(sr, r = Math.random, sec = 17) {
  const n = sr * sec, out = pair(n)
  out.forEach(x => {
    const a = drift(n, 5, sr, r), b = drift(n, .45, sr, r), pour = shaped(endless(n, sr, r, y => pass(pass(y, 'band', 950, .45, sr), 'low', 3800, .6, sr)), i => .55 + .3 * a(i) + .35 * b(i))
    const s = drift(n, .30, sr, r), lap = shaped(endless(n, sr, r, y => sweepLoop(y, sr, r)), i => s(i) ** 2.2)
    mix(x, pour, .055 / rms(pour)); mix(x, lap, .055 / rms(lap)); mix(x, shaped(endless(n, sr, r, y => pass(y, 'low', 170, .6, sr)), () => 1), .10)
  })
  const f = drift(n, 6, sr, r)
  for (let i = 0; i < sec * 120; i++) { const at = Math.floor(r() * n); if (r() > f(at)) continue; const R = .0009 + .0028 * r() ** 2, g = .10 * (R / .002) * r() ** 1.5; placed(out, .5 + (r() - .5) * .5, (x, k) => bubble(x, at, R, g * k, .015, sr)) }
  for (const x of out) for (const [h, g] of [[1, .010], [2, .013], [3, .003]]) for (let i = 0, w = TAU * 60 * h / sr; i < n; i++) x[i] += g * Math.sin(w * i)
  return level(out, -35)
}
const sweepLoop = (y, sr, r) => { const c = drift(y.length, .35, sr, r); return sweep(y, t => 240 + 420 * c(Math.min(y.length - 1, t * y.length)), 1.1, sr) }

const WOOD = [[410, .06, 1], [930, .035, .7], [1870, .02, .5], [3150, .012, .35]]
const wind = (n, sr, r, lo, hi) => { const g = drift(n, .22, sr, r), f = drift(n, 1.1, sr, r); return shaped(endless(n, sr, r, y => { const m = y.length; return sweep(y, t => lo + (hi - lo) * g(Math.min(n - 1, t * m)), 1.2, sr) }), i => (.15 + g(i)) ** 2 * (.8 + .4 * f(i))) }
/** What each room does when nobody is making a sound. */
export const ROOMS = {
  library(sr, r, n) {        // thick walls, and a tall clock
    const out = pair(n).map(() => { const s = drift(n, .2, sr, r); return shaped(endless(n, sr, r, y => pass(pass(y, 'low', 260, .5, sr), 'low', 700, .5, sr)), i => .7 + .5 * s(i)) }); level(out, -42)
    for (let s = 0; s < n / sr; s++) { const at = s * sr + Math.floor(.01 * sr * r()), k = s % 2 ? .86 : 1, g = db(-25) * (.9 + .2 * r()); for (const [d, a] of [[0, .45], [.017, 1]]) placed(out, -.45, (x, p) => { strike(x, at + Math.floor(d * sr), WOOD.map(([f, t, m]) => [f * k, t, m]), g * a * p * .5, sr); mix(x, burst(.003, 'band', 3300 * k, 1.2, r, sr), g * a * p * .8, at + Math.floor(d * sr)) }) }
    return out
  },
  cabin(sr, r, n) { const out = pair(n).map(() => { const x = wind(n, sr, r, 170, 560); return mix(x, endless(n, sr, r, y => pass(y, 'low', 120, .6, sr)), rms(x) * 1.2) }); return level(out, -37) },
  loft(sr, r, n) {           // the city below, through tall glass
    const cars = [0, 1, 2].map(i => [(i + .2 + .6 * r()) / 3, .09 + .06 * r(), r() * 2 - 1])
    const out = pair(n).map((_, c) => { const s = drift(n, .15, sr, r), x = shaped(endless(n, sr, r, y => pass(pass(y, 'low', 210, .5, sr), 'high', 45, .7, sr)), i => .6 + .7 * s(i)), tire = endless(n, sr, r, y => pass(pass(y, 'band', 520, .7, sr), 'low', 1100, .6, sr)), k = .6 * rms(x) / rms(tire)
      return mix(x, shaped(tire, i => { let v = 0; for (const [t, w, p] of cars) { const d = Math.abs(i / n - t), e = Math.min(d, 1 - d) / w; if (e < 3) v += Math.exp(-e * e * 2) * (c ? 1 + p * .5 : 1 - p * .5) } return v * k })) })
    return level(out, -35)
  },
  clinic(sr, r, n) {         // air vent, lights, a cheap wall clock
    const out = pair(n).map(() => { const s = drift(n, .3, sr, r), x = shaped(endless(n, sr, r, y => pass(pass(y, 'band', 330, .35, sr), 'low', 1500, .6, sr)), i => .9 + .2 * s(i)); return x }); level(out, -38)
    for (const x of out) for (const [f, g] of [[120, -56], [240, -62], [360, -68]]) for (let i = 0, w = TAU * f / sr; i < n; i++) x[i] += db(g) * Math.sin(w * i)
    for (let s = 0; s < n / sr; s++) placed(out, .35, (x, p) => { mix(x, burst(.0022, 'band', 3900, 1.6, r, sr), db(-30) * p, s * sr); strike(x, s * sr, [[1450, .014, 1], [2700, .009, .6]], db(-37) * p, sr) })
    return out
  },
}
export const roomtone = (id, sr, r = Math.random, sec = 20) => ROOMS[id](sr, r, sr * sec)

/** A log fire: a low breathing roar, and crackles whose sizes run from specks to the odd loud snap. */
export function hearth(sr, r = Math.random, sec = 19) {
  const n = sr * sec, out = pair(n).map(() => { const a = drift(n, 6, sr, r), b = drift(n, .6, sr, r); return shaped(endless(n, sr, r, y => pass(pass(y, 'low', 340, .5, sr), 'high', 40, .7, sr)), i => .5 + .5 * a(i) + .5 * b(i)) }); level(out, -36)
  const lively = drift(n, .8, sr, r)
  for (let i = 0; i < sec * 26; i++) {
    const at = Math.floor(r() * n); if (r() > .2 + lively(at) ** 2) continue; const big = Math.min(1, .03 * r() ** -.75), pan = (r() - .5) * .7, t = .0006 + .004 * big + .002 * r(), x = burst(t, 'band', 900 + 4200 * r() * (1.15 - big), .6, r, sr, .0001)
    placed(out, pan, (y, p) => { mix(y, x, db(-8) * big ** .8 * p * 1.6, at); if (big > .3) strike(y, at, WOOD.map(([f, d, m]) => [f * (.7 + .3 * r()), d * .6, m]), db(-27) * big * p, sr) })
  }
  return out
}

// ---------- things that happen once ----------
const one = (sec, sr, want, make) => { const x = new Float32Array(Math.floor(sec * sr)); make(x); const n = Math.floor(.02 * sr); for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n; return level([x], want, peak) }
const put = (x, y, g, sec, sr) => { const at = Math.floor(sec * sr); for (let i = 0; i < y.length && at + i < x.length; i++) x[at + i] += y[i] * g }
/** Notes that would run past the end are left out rather than wrapped. */
const pop = (x, sec, R, g, rise, sr) => { if (sec * sr + 3.5 / (.13 / R + .0072 * R ** -1.5) * sr < x.length) bubble(x, Math.floor(sec * sr), R, g, rise, sr) }
export const ONCE = {
  /** Paper-light flakes shaken out of a tub. */
  shake: (sr, r) => one(.62, sr, -9, x => { const hits = 2 + Math.round(r()); for (let h = 0; h < hits; h++) { const t0 = .03 + h * (.15 + .03 * r()); for (let i = 0; i < 42; i++) put(x, burst(.0012 + .003 * r(), 'band', 1900 + 5200 * r(), .9, r, sr), r() ** 2 * (h ? 1 : .7), t0 + .085 * r() ** 1.6, sr); const thud = burst(.02, 'low', 420, .8, r, sr, .002); put(x, thud, .5, t0, sr) } }),
  /** One flake meeting the water: hardly anything, sometimes with a bead of trapped air. */
  flake: (sr, r) => one(.09, sr, -19 - 5 * r(), x => { put(x, burst(.003 + .003 * r(), 'band', 1500 + 1800 * r(), .6, r, sr), 1, .001, sr); put(x, burst(.010, 'low', 700, .7, r, sr, .001), .9, .001, sr); if (r() < .45) pop(x, .006 + .012 * r(), .0008 + .0009 * r(), .3, .03, sr) }),
  /** A mouth breaking the surface: suck of air, small spray, drops falling back. */
  gulp: (sr, r) => one(.5, sr, -7 - 4 * r(), x => {
    const t = .025 + .02 * r(); put(x, burst(.06 + .04 * r(), 'band', 1300 + 900 * r(), .4, r, sr, .010), 1.1, 0, sr); put(x, burst(.09 + .05 * r(), 'high', 2600, .6, r, sr, .015), .20, .015, sr); put(x, burst(.05, 'low', 420, .7, r, sr, .006), 1.2, t * .6, sr)
    for (let i = 0, m = 14 + Math.floor(r() * 10); i < m; i++) pop(x, t + .13 * r() ** 1.7, .0011 + .0036 * r() ** 1.8, .30 * (.15 + r() ** 2), .02 * r(), sr)
    for (let i = 0; i < 9; i++) pop(x, .10 + .30 * r(), .0007 + .0013 * r(), .16 * r(), .015, sr)
  }),
  /** The same thing heard through the water: dull and close. */
  nip: (sr, r) => one(.16, sr, -16 - 5 * r(), x => { put(x, pass(burst(.012, 'band', 700 + 500 * r(), .7, r, sr, .001), 'low', 1400, .6, sr), 1, 0, sr); for (let i = 0; i < 4; i++) pop(x, .004 + .05 * r(), .0012 + .0018 * r(), .05 * r(), .01, sr) }),
  /** A body turning fast under water. */
  swish: (sr, r) => { const f = 230 + 120 * r(), d = .45 + .35 * r(); return one(d, sr, -14, x => { const y = pass(sweep(white(x.length, r), t => f + 520 * Math.sin(Math.PI * t ** .7), .9, sr), 'low', 1500, .6, sr); x.set(shaped(y, i => { const t = i / y.length; return Math.sin(Math.PI * t ** .55) ** 2 })); const g = peak(x); for (let i = 0; i < 6; i++) pop(x, .05 + (d - .25) * r(), .0014 + .0022 * r(), .16 * g * r(), .01, sr) }) },
  /** A fingertip on thick glass with a hundred kilos of water behind it. */
  tap: (sr, r) => { const k = .97 + .06 * r(); return one(.4, sr, -6, x => { strike(x, 0, [[128, .12, .6], [214, .10, .8], [365, .08, .8], [590, .06, .55], [960, .04, .32], [1710, .022, .2]].map(([f, d, a]) => [f * k, d, a * (.8 + .4 * r())]), .5, sr); put(x, burst(.004, 'low', 1900, .7, r, sr, .0006), .8, 0, sr) }) },
}

/** How a room answers back: decaying noise that loses its treble first. [seconds, brightness in Hz] */
export const ECHO = { library: [.42, 2600], cabin: [.38, 2200], loft: [1.25, 4200], clinic: [.7, 5200] }
export function echo(id, sr, r = Math.random) {
  const [sec, hz] = ECHO[id], n = Math.floor(sec * sr * 1.1)
  return level([0, 1].map(() => { const a = white(n, r), b = pass(Float32Array.from(a), 'low', hz * .35, .5, sr); pass(a, 'low', hz, .5, sr); return a.map((v, i) => { const t = i / sr / sec, m = Math.min(1, t * 2); return i / sr < .004 ? 0 : (v * (1 - m) + b[i] * m * 1.6) * Math.exp(-6.9 * t) }) }), 0, x => rms(x) * Math.sqrt(x.length))
}
