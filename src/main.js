import * as THREE from 'three'
import './style.css'
import { U } from './materials.js'
import { Pipeline, LAYER } from './pipeline.js'
import { Tank, SHAPES, FRAMES, STANDS } from './tank.js'
import { Room, ROOMS, kelvin } from './room.js'
import { Scape, SCAPES, GROUNDS } from './scape.js'
import { Shoal } from './fish.js'
import { Particles } from './particles.js'
import { Rig } from './camera.js'
import { restore, save, copy } from './state.js'
import { UI } from './ui.js'

// absorb: per meter, by channel. scatter: the color the water itself takes on
export const TINTS = {
  clear: { name: 'Spring clear', absorb: [.24, .07, .06], scatter: [.30, .52, .56] }, lagoon: { name: 'Lagoon', absorb: [1.05, .24, .06], scatter: [.06, .34, .62] },
  emerald: { name: 'Green pond', absorb: [.95, .16, .62], scatter: [.16, .44, .22] }, tea: { name: 'Blackwater', absorb: [.22, .62, 1.7], scatter: [.50, .27, .08] },
  dusk: { name: 'Violet hour', absorb: [.42, .85, .12], scatter: [.30, .14, .55] },
}
const span = (min, max) => ({ min, max })
export const CHECKS = {
  'room.id': Object.keys(ROOMS), 'room.hour': span(0, 1), 'room.lamps': span(0, 2), 'room.warmth': span(1800, 7000), 'tank.shape': SHAPES, 'tank.length': span(1, 2), 'tank.height': span(.45, .9), 'tank.depth': span(.4, .75), 'tank.frame': Object.keys(FRAMES), 'tank.stand': Object.keys(STANDS), 'tank.lamp': ['bar', 'none'],
  'water.tint': Object.keys(TINTS), 'water.depth': span(0, 1), 'water.haze': span(0, 1), 'water.ripple': span(0, 2.5), 'light.power': span(0, 2), 'light.kelvin': span(3000, 20000), 'light.hue': span(0, 1), 'light.shafts': span(0, 1.5), 'light.caustics': span(0, 1.5),
  'air.columns': span(0, 5), 'air.rate': span(0, 1), 'air.size': span(.5, 2), 'air.motes': span(0, 1), 'scape.style': Object.keys(SCAPES), 'scape.ground': Object.keys(GROUNDS), 'scape.plants': span(0, 1.5), 'scape.leaf': span(-1, 1), 'scape.corals': ['reef', 'ember', 'dusk'], 'scape.seed': span(1, 9999),
  life: span(0, 2), ...Object.fromEntries(['all', 'water', 'bubbles', 'food', 'room'].map(k => ['sound.' + k, span(0, 1.5)])), 'lens.blur': span(0, 1), 'lens.exposure': span(.5, 1.8), 'lens.grain': span(0, 1),
}

const canvas = document.getElementById('view')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false })
renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 1, .05, 60)
const pipe = new Pipeline(renderer, scene), room = new Room(renderer, scene), tank = new Tank(scene), scape = new Scape(scene), shoal = new Shoal(scene), bits = new Particles(scene), rig = new Rig(cam, canvas)
const sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .004; sun.shadow.radius = 3
sun.layers.enableAll(); sun.shadow.camera.layers.enable(LAYER.TANK); scene.add(sun, sun.target)

const state = restore(CHECKS), v3 = new THREE.Vector3()
let tap = 0
const side = p => v3.copy(p).project(cam).x * .6        // where something is heard, left to right
const land = p => { if (Math.random() < .3) splash(p.x, p.z, .5); ui.sound?.flake(side(p)) }
const splash = (x, z, k = 1) => { U.uTaps.value[tap++ % 8].set(x, z, U.uTime.value, k) }
shoal.school.onEat = (f, c) => { bits.crumble(c.pos); if (c.floating) splash(c.pos.x, c.pos.z, 1.2); ui.sound?.eat(side(c.pos), c.floating); ui.fed?.() }

// ---------- applying settings ----------
let probeAt = 0
const lookAgain = () => { probeAt = performance.now() + 120 }          // refresh reflections once changes settle
const apply = {
  async room() { const id = state.room.id; if (room.now?.root !== (await room.cache[id])?.root || room.want !== id) { if (!await room.load(id)) return; rig.half = room.now.meta.half } apply.light() },
  light() {
    const l = state.light, w = state.water, t = TINTS[w.tint], key = l.hue === null ? kelvin(l.kelvin) : new THREE.Color().setHSL(l.hue, .85, .60), p = l.power, on = state.tank.lamp === 'none' ? .55 : 1
    room.light(state.room, p * on * 1.5, new THREE.Color(...t.scatter).lerp(new THREE.Color(1, 1, 1), 1 - w.depth * .8).multiply(key))
    sun.color.copy(key); sun.intensity = 10.5 * p * on; bits.key.value.copy(key).multiplyScalar(1.4 * p * on)
    const dens = .25 + 1.6 * w.depth; U.uAbsorb.value.set(...t.absorb).multiplyScalar(dens)
    const sc = new THREE.Color(...t.scatter), amb = new THREE.Color(); if (room.now) amb.copy(room.k[0]).multiplyScalar(.10 / room.now.meta.range.window * 1.2).add(new THREE.Color().copy(room.k[1]).multiplyScalar(.05 / room.now.meta.range.lamps))
    U.uAmbTop.value.copy(sc).lerp(new THREE.Color(1, 1, 1), .35).multiply(key).multiplyScalar(.36 * p * on).add(amb); U.uAmbBottom.value.copy(sc).lerp(new THREE.Color(.8, .7, .55), .5).multiply(key).multiplyScalar(.17 * p * on).add(amb)
    U.uCausticGain.value = l.caustics; U.uWave.value = w.ripple
    const v = pipe.volume.uniforms; v.uTurbid.value = .02 + .5 * w.haze ** 2; v.uScatter.value.copy(sc).multiply(key).multiplyScalar((.05 + .36 * w.depth) * p * on).add(amb.multiplyScalar(.3)); v.uShaft.value.copy(key).lerp(sc, .35).multiplyScalar(1.5 * l.shafts * p * on)
    tank.lampGlow.color.copy(key).multiplyScalar(.2 + 3.2 * p); lookAgain()
  },
  tank() { tank.build(state.tank, pipe.volume); sun.shadow.camera.near = .1; sun.shadow.camera.far = 3; const f = tank.foot, s = Math.hypot(f.ex, f.ez) + .08, c = sun.shadow.camera; c.left = c.bottom = -s; c.right = c.top = s; c.updateProjectionMatrix(); sun.position.copy(U.uSun.value).multiplyScalar(1.5).add(v3.set(0, tank.level, 0)); sun.target.position.set(0, tank.level, 0); sun.target.updateMatrixWorld(); rig.want.t.y = tank.y0 + tank.H * .47; return apply.scape() },
  async scape() {
    if (!await scape.build(state.scape, tank.foot, tank.y0, tank.level)) return
    apply.leaf(); shoal.school.setTank(tank.foot, scape.floor, tank.level, scape.rocks, scape.home); bits.food = []; apply.air()
  },
  leaf() { const h = state.scape.leaf; scape.leaf.uLeaf.value.setRGB(1 + Math.max(0, h) * 1.5 - Math.max(0, -h) * .35, 1 - Math.max(0, h) * .45, 1 - Math.max(0, h) * .3 + Math.max(0, -h) * 1.6) },
  air() {
    const a = state.air, f = tank.foot, spots = [], r = i => { const s = Math.sin(i * 91.7 + state.scape.seed * 13.1) * 9631.7; return s - Math.floor(s) }
    for (let i = 0, k = 0; spots.length < a.columns && k < 400; k++) { const x = (r(k) * 2 - 1) * f.ex, z = (r(k + 500) * 2 - 1) * f.ez * .8; if (f.inside(x, z) < .07 || (k < 300 && !scape.clear(x, z, .02)) || spots.some(s => Math.hypot(s.x - x, s.z - z) < .16)) continue; spots.push({ x, z }) }
    bits.bubbles(spots, a, scape.floor, tank.level); bits.motes(a.motes, f, scape.floor, tank.level)
  },
  fish() { shoal.school.liveliness = state.life; return shoal.stock(state.fish) },
  sound() { ui.sound?.mix(state.sound) },
  lens() { const l = state.lens; pipe.focus.uniforms.uAperture.value = l.blur ** 1.5 * 3.2; pipe.grade.uniforms.uExposure.value = l.exposure * 1.55; pipe.grade.uniforms.uGrain.value = l.grain * .07; rig.drift = l.drift },
}
/** Change settings and re-apply only what depends on them. */
export function set(section, patch) { if (patch) Object.assign(section === 'life' ? state : state[section], patch); const f = { water: 'light', life: 'fish' }[section] || section; if (section === 'scape' && Object.keys(patch).join() === 'leaf') apply.leaf(); else if (section === 'tank' && Object.keys(patch).join() === 'lamp') { tank.build(state.tank, pipe.volume); apply.light() } else apply[f](); keep() }
let kept; const keep = () => { clearTimeout(kept); kept = setTimeout(() => save(state), 400) }
export async function become(s) { Object.assign(state, copy(s), { sound: state.sound }); keep(); apply.lens(); await Promise.all([apply.room(), apply.tank().then(apply.fish)]) ; apply.light() }

// ---------- touching the tank ----------
const ray = new THREE.Raycaster()
function aim(e) {
  ray.setFromCamera(v3.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2, 0), cam); const { origin: o, direction: d } = ray.ray, f = tank.foot
  for (let t = .05; t < 7; t += .008) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (y < tank.y0 + tank.H + .28 && y > tank.y0 - .02 && f.inside(x, z) > 0) return { x, y, z } }
  return null
}
const drop = p => { const n = {}, d = tank.foot.inside(p.x, p.z, n); if (d < .09) { p.x += n.x * (.09 - d); p.z += n.z * (.09 - d) } bits.pinch(p.x, p.z, tank.foot, tank.level) }
export function feed(p) { drop(p || { x: scape.focus.x * .4 + (Math.random() - .5) * tank.foot.ex * .7, z: tank.foot.ez * (Math.random() - .5) }); ui.sound?.shake() }
let last = 0
rig.grab = e => { if (!ui.feeding) return false; const p = aim(e); if (p) feed(p); last = performance.now(); return !!p }
rig.pull = e => { if (performance.now() - last < 130) return; const p = aim(e); if (p) { last = performance.now(); feed(p) } }
rig.click = e => { const p = aim(e); if (!p) return; const q = new THREE.Vector3(p.x, Math.min(p.y, tank.level), p.z); shoal.school.startle(q); splash(p.x, p.z, 1.6); ui.sound?.tap(side(q), shoal.school.fish.filter(f => f.dash === 1).length); ui.ring(e.clientX, e.clientY) }
canvas.addEventListener('dblclick', e => {
  ray.setFromCamera(v3.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2, 0), cam); let best = .05, hit = null
  for (const f of shoal.school.fish) { const d = ray.ray.distanceToPoint(f.pos) - f.k.len * .35; if (d < best) { best = d; hit = f } } if (hit) watch(hit)
})
export function watch(f) { rig.follow = f; rig.near = f ? .34 + f.k.len * 2.2 : null; if (!f) rig.go({ r: 2.4, t: home() }); ui.watching?.(f) }
export const home = () => new THREE.Vector3(0, tank.y0 + tank.H * .47, 0)
export { state, rig, shoal, tank, room }

/** Save the current view without the controls. */
export function photo() { frame(prev, 1e-4); canvas.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'feed-the-fish.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); ui.say('Photo saved to your downloads.') }) }

// ---------- frame ----------
let scale = 1, slow = 0, quick = 0, prev = 0
const fit = () => { const d = Math.min(devicePixelRatio, 2) * scale; pipe.setSize(innerWidth * d, innerHeight * d); renderer.setPixelRatio(1); renderer.setSize(pipe.w, pipe.h, false); cam.aspect = innerWidth / innerHeight; cam.fov = innerWidth < innerHeight ? 56 : 38; cam.updateProjectionMatrix() }
addEventListener('resize', fit); fit()
function frame(now, step) {
  const dt = step ?? Math.min((now - prev) / 1000, .1); prev = now
  // hold a steady frame rate by trading resolution
  if (!step && dt > 0) { slow = dt > .024 ? slow + 1 : Math.max(0, slow - .5); quick = dt < .0125 ? quick + 1 : 0; if (slow > 40 && scale > .5) { scale = Math.max(.5, scale * .85); slow = 0; quick = 0; fit() } else if (quick > 400 && scale < 1) { scale = Math.min(1, scale * 1.1); quick = -1500; fit() } }
  U.uTime.value += dt; bits.update(dt, tank.foot, scape.floor, tank.level, land); shoal.school.food = bits.food; ui.tick?.(dt); shoal.update(dt); room.update(U.uTime.value)
  if (bits.spots?.length && Math.random() < dt * 9 * state.air.rate) { const s = bits.spots[Math.floor(Math.random() * bits.spots.length)]; splash(s.x + (Math.random() - .5) * .05, s.z + (Math.random() - .5) * .05, .1) }
  rig.update(dt, tank.foot, tank.y0 + tank.H)
  if (probeAt && now > probeAt && room.now) { probeAt = 0; room.capture([tank.group, scape.group, shoal.group, bits.group]); pipe.volume.uniforms.tEnv.value = room.cube.texture }
  const f = pipe.focus.uniforms.uFocus, want = rig.follow ? cam.position.distanceTo(rig.follow.pos) : Math.max(.25, rig.now.r - .1); f.value += (want - f.value) * Math.min(1, dt * 4)
  pipe.render(cam); ui.frame?.(dt)
}
rig.shiftTo = (x, y) => { rig.shift = x; rig.shiftY = y }
const ui = new UI()
become(state).then(() => { ui.ready(); renderer.setAnimationLoop(frame) }).catch(e => { console.error(e); ui.fail(e) })
if (import.meta.env.DEV) window.app = { state, set, become, rig, shoal, bits, tank, room, scape, pipe, renderer, feed, watch, U, cam, ui, frame, THREE, scene, stats: () => ({ scale, w: pipe.w, h: pipe.h }) }
