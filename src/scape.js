// Everything rooted in the tank: sand, stone, wood, plants, corals and curios. Layouts are seeded, so a number always gives the same scape.
import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { wet, U } from './materials.js'
import { LAYER } from './pipeline.js'
import { ground } from './tank.js'
import { gltf } from './fish.js'

export const SCAPES = { river: 'Rooted river', stone: 'Stone garden', reef: 'Living reef', wreck: 'The wreck', bare: 'Open water' }
export const GROUNDS = {
  sand: { name: 'Pale sand', tex: 'coast_sand_05', color: 0xfff0dc, gain: 2.6, rep: 2.6 }, amber: { name: 'Amber river sand', tex: 'gravelly_sand', color: 0xe8c79a, gain: 1.4, rep: 2.6 }, black: { name: 'Volcanic black', tex: 'gravelly_sand', color: 0x34343a, rep: 2.8 },
  pebble: { name: 'River pebbles', tex: 'ganges_river_pebbles', color: 0xffffff, rep: 2.4 }, coral: { name: 'Crushed coral', tex: 'coral_gravel', color: 0xfff4ea, rep: 2.2 },
}
const TAU = Math.PI * 2, V = (x, y, z) => new THREE.Vector3(x, y, z)
const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s) }
const smooth = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v }
const files = {}, props = f => files[f] ??= gltf.loadAsync(`${import.meta.env.BASE_URL}props/${f}.glb`).then(g => { const o = {}; g.scene.updateMatrixWorld(true); g.scene.traverse(m => { if (m.isMesh) { const n = (m.parent.isMesh || m.parent === g.scene ? m : m.parent).name || m.name; (o[n.replace(/\.\d+$/, '')] ??= []).push(m) } }); return o })

/** Merge a prop's parts into one drawable per material, in unit space. */
function parts(list) {
  return list.map(m => { const g = m.geometry.clone(); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k)
    for (const k of Object.keys(g.attributes)) { const a = g.attributes[k], n = a.itemSize, f = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) for (let j = 0; j < n; j++) f[i * n + j] = a.getComponent(i, j); g.setAttribute(k, new THREE.BufferAttribute(f, n)) }
    g.applyMatrix4(m.matrixWorld); return { g, mat: m.material } })
}

const NOISE = /* glsl */`
float h3(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm3(vec3 p) { return n3(p) * .5 + n3(p * 2.1) * .25 + n3(p * 4.3) * .125 + n3(p * 8.7) * .0625; }`

// ---------- plant geometry (unit height, root at the origin) ----------
function ribbon(w, segs, curl, tip = 1.4) {
  const p = [], uv = [], ix = []
  for (let i = 0; i <= segs; i++) { const t = i / segs, W = w * Math.min(1, (1 - t) * 5) ** .5 * (1 - .25 * t ** tip); for (const s of [-1, 0, 1]) { p.push(s * W, t, curl * t * t + (s ? 0 : -.18 * W)); uv.push(s * .5 + .5, t) } }
  for (let i = 0; i < segs; i++) for (const c of [0, 1]) { const a = i * 3 + c; ix.push(a, a + 1, a + 4, a, a + 4, a + 3) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g
}
function stemPlant(rand) {               // whorls of small leaves up a stem, like Rotala
  const gs = [], stem = new THREE.CylinderGeometry(.006, .009, 1, 5, 8); stem.translate(0, .5, 0); gs.push(stem)
  for (let i = 0; i < 26; i++) { const t = .06 + i / 26 * .94, l = .12 * (1 - .45 * t) * (.8 + .4 * rand()); for (let k = 0; k < 3; k++) {
    const g = ribbon(.17, 3, .55, 1); g.scale(l, l, l); g.rotateX(1.05 - .75 * t); g.rotateY(k * TAU / 3 + i * 1.05 + rand() * .3); g.translate(0, t, 0); gs.push(g) } }
  return mergeGeometries(gs.map(g => { const h = g.index ? g.toNonIndexed() : g; return h }))
}
function tuft(rand, n, w, spread) { return mergeGeometries(Array.from({ length: n }, () => { const g = ribbon(w * (.7 + .6 * rand()), 2, .15 + spread * rand()); const h = .55 + .45 * rand(); g.scale(1, h, 1); g.rotateY(rand() * TAU); g.translate((rand() - .5) * .5, 0, (rand() - .5) * .5); return g })) }

// ---------- coral geometry ----------
function branching(rand, { depth = 5, r = .05, len = .26, spread = .62, up = .35, flat = 1, kids = [2, 3] } = {}) {
  const gs = [], N = 7
  const grow = (o, d, r, l, k) => {
    const e = o.clone().addScaledVector(d, l), r2 = r * (k ? .74 : .55), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d)
    const g = new THREE.CylinderGeometry(r2, r, l, N, 3, true); g.translate(0, l / 2, 0); g.applyQuaternion(q); g.translate(o.x, o.y, o.z)
    const age = (y) => 1 - (k + 1 - y) / (depth + 1), c = []; for (let i = 0; i < g.attributes.position.count; i++) c.push(age(1 - g.attributes.uv.getY(i)), 0, 0); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); gs.push(g)
    const s = new THREE.SphereGeometry(r2 * 1.02, N, 5); s.applyQuaternion(q); s.translate(e.x, e.y, e.z); s.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: s.attributes.position.count }, () => [age(1), 0, 0]).flat(), 3)); gs.push(s)
    if (!k) return
    const n = kids[0] + Math.floor(rand() * (kids[1] - kids[0] + 1)), a0 = rand() * TAU
    for (let i = 0; i < n; i++) { const a = a0 + i / n * TAU + rand() * .5, nd = d.clone().add(V(Math.cos(a) * spread, up * rand(), Math.sin(a) * spread * flat)).normalize(); grow(e, nd, r2, l * (.72 + .3 * rand()), k - 1) }
  }
  for (let i = 0; i < 3; i++) grow(V(0, -.02, 0), V((rand() - .5) * 1.1, 1, (rand() - .5) * 1.1 * flat).normalize(), r, len, depth - 1)
  const g = mergeGeometries(gs), b = new THREE.Box3().setFromBufferAttribute(g.attributes.position), k = 1 / Math.max(b.max.y, .01); g.scale(k, k, k); return g
}
function dome(rand, squash = .7) {
  const g = mergeVertices(new THREE.IcosahedronGeometry(.5, 24)), p = g.attributes.position, s = rand() * 50
  for (let i = 0; i < p.count; i++) { const v = V().fromBufferAttribute(p, i), k = 1 + .22 * (smooth(v.x * 4 + s, v.z * 4 + v.y * 3) - .5); p.setXYZ(i, v.x * k, Math.max(v.y * k * squash + .22, -.05), v.z * k) }
  g.computeVertexNormals(); return g
}
function plate(rand) {                    // ruffled shelf
  const p = [], uv = [], ix = [], R = 22, A = 90, s = rand() * 9
  for (let i = 0; i <= R; i++) for (let j = 0; j <= A; j++) { const r = i / R, a = j / A * TAU, e = .5 * (1 + .16 * Math.sin(a * 3 + s) + .07 * Math.sin(a * 7 + s * 2)); p.push(Math.cos(a) * r * e, .30 * r ** 1.5 + r ** 3 * .07 * Math.sin(a * 11 + s) - .05, Math.sin(a) * r * e); uv.push(r, a) }
  for (let i = 0; i < R; i++) for (let j = 0; j < A; j++) { const a = i * (A + 1) + j, b = a + A + 1; ix.push(a, a + 1, b, a + 1, b + 1, b) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g
}
function tentacle() {
  const g = new THREE.CapsuleGeometry(.5, 1, 6, 9, 9), p = g.attributes.position; g.computeBoundingBox()
  for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + 1) / 2, bulb = 1 + .55 * Math.exp(-(((t - .93) / .08) ** 2)), w = .075 * (1 - .42 * t) * bulb; p.setXYZ(i, p.getX(i) * w, t, p.getZ(i) * w) }
  g.computeVertexNormals(); return g
}

const coralMat = (a, b, kind, o = {}) => wet(new THREE.MeshStandardMaterial({ roughness: .72, side: THREE.DoubleSide, vertexColors: false }), {
  key: 'coral' + kind, sway: o.sway || 0, glow: o.glow ?? .16, uniforms: { cA: { value: new THREE.Color(a) }, cB: { value: new THREE.Color(b) } },
  vertHead: 'varying vec3 vP; varying float vTip;' + (kind === 0 ? 'attribute vec3 color;' : ''), vert: `vP = position; vTip = ${kind === 0 ? 'color.r' : kind === 3 ? 'position.y' : kind === 2 ? 'uv.x' : '0.'};`,
  fragHead: 'varying vec3 vP; varying float vTip; uniform vec3 cA, cB;' + NOISE, frag: [
    // branching: pale growing tips, stippled polyps
    `{ float q = n3(vP * 95.); float t = smoothstep(.55, 1., vTip); diffuseColor.rgb = mix(cA, cB, t) * (.62 + .62 * q); }`,
    // brain: meandering ridges
    `{ vec3 p = vP * 30. + 1.9 * vec3(n3(vP * 9.), n3(vP * 9. + 7.), n3(vP * 9. + 13.)); float q = sin(p.x * 2.2 + 2.6 * n3(p * .9)) * cos(p.z * 2.1 + 2.4 * n3(p * .9 + 5.)); float g = smoothstep(-.45, .5, q); diffuseColor.rgb = mix(cA * .62, mix(cA, cB, .16), g) * (.8 + .4 * n3(vP * 120.)); }`,
    // plate: growth rings and a bright lip
    `{ float q = n3(vP * 80.); diffuseColor.rgb = mix(cA * (.65 + .5 * q) * (.88 + .12 * sin(vTip * 60.)), cB, smoothstep(.90, .985, vTip)); }`,
    // tentacle
    `{ diffuseColor.rgb = mix(cA * .55, cA, smoothstep(0., .6, vTip)); diffuseColor.rgb = mix(diffuseColor.rgb, cB, smoothstep(.86, .95, vTip)); }`,
  ][kind],
})

export class Scape {
  constructor(scene) { this.group = new THREE.Group(); scene.add(this.group); this.leaf = { uLeaf: { value: new THREE.Color(1, 1, 1) } } }

  async build(cfg, foot, y0, level) {
    const ticket = this.ticket = {}
    const need = { river: ['wood', 'stone', 'leaf'], stone: ['slate', 'leaf'], reef: ['stone', 'ruin'], wreck: ['ruin', 'stone', 'leaf'], bare: [] }[cfg.style]
    const P = Object.assign({}, ...await Promise.all(need.map(props))); if (ticket !== this.ticket) return null
    this.group.traverse(o => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose() }); this.group.clear()
    const rand = this.rand = mulberry(cfg.seed * 7919 + 13), S = Math.min(foot.ex, foot.ez * 2.2), H = level - y0
    this.foot = foot; this.y0 = y0; this.rocks = []; this.home = null; this.S = S; this.H = H
    const long = foot.ex > foot.ez * 1.5, s0 = rand() * 40, base = .045, lift = cfg.style === 'bare' ? .012 : .05
    const cx = long ? (rand() < .5 ? -1 : 1) * foot.ex * .26 : 0; this.focus = V(cx, 0, 0)
    this.floor = (x, z) => { const d = Math.exp(-((x - cx) ** 2 / (foot.ex * .5) ** 2 + z * z / (foot.ez * .75) ** 2)); return y0 + base + lift * d + .012 * (smooth(x * 7 + s0, z * 7) - .5) + .004 * (smooth(x * 26 + s0, z * 26) - .5) }
    this.sand(cfg)
    if (cfg.style !== 'bare') this[cfg.style](P, rand, cfg)
    const box = new THREE.Box3(); this.group.updateMatrixWorld(true)
    this.group.traverse(o => { o.layers.set(LAYER.TANK); if (o.isMesh) { o.frustumCulled = false; if (!o.isInstancedMesh && box.setFromObject(o).max.y > level) o.layers.enable(LAYER.AIR); o.castShadow = o.userData.shade !== false; o.receiveShadow = true } })
    return this
  }

  sand(cfg) {
    const G = GROUNDS[cfg.ground], tone = new THREE.Color(G.color).multiplyScalar(G.gain || 1), { foot, y0 } = this, nx = 150, nz = Math.max(40, Math.round(150 * foot.ez / foot.ex)), p = [], uv = [], ix = []
    const n = {}, put = (x, z) => { for (let i = 0; i < 3; i++) { const g = foot.inside(x, z, n) - .0015; if (g < 0) { x -= n.x * g; z -= n.z * g } } return [x, z] }
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const [x, z] = put((i / nx * 2 - 1) * foot.ex, (j / nz * 2 - 1) * foot.ez); p.push(x, this.floor(x, z), z); uv.push(x * G.rep, z * G.rep) }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; ix.push(a, b, a + 1, a + 1, b, b + 1) }
    const top = new THREE.BufferGeometry(); top.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); top.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); top.setIndex(ix); top.computeVertexNormals()
    // the cut face seen through the glass
    const sp = [], su = [], sn = [], pts = foot.pts; let run = 0
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(l / .03))
      for (let j = 0; j < k; j++) { const at = t => put(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t), [x, z] = at(j / k), [X, Z] = at((j + 1) / k), y = this.floor(x, z), Y = this.floor(X, Z), u = (run + l * j / k) * G.rep, W = (run + l * (j + 1) / k) * G.rep, nn = [-(b[1] - a[1]) / l, 0, (b[0] - a[0]) / l]
        sp.push(x, y0, z, X, y0, Z, X, Y, Z, x, y0, z, X, Y, Z, x, y, z); su.push(u, 0, W, 0, W, (Y - y0) * G.rep, u, 0, W, (Y - y0) * G.rep, u, (y - y0) * G.rep); for (let q = 0; q < 6; q++) sn.push(...nn) }
      run += l
    }
    const side = new THREE.BufferGeometry(); side.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); side.setAttribute('uv', new THREE.Float32BufferAttribute(su, 2)); side.setAttribute('normal', new THREE.Float32BufferAttribute(sn, 3))
    const m = wet(new THREE.MeshStandardMaterial({ map: ground(G.tex, 'diff'), normalMap: ground(G.tex, 'nor'), roughnessMap: ground(G.tex, 'arm'), color: tone, normalScale: new THREE.Vector2(1.3, 1.3) }), { key: 'sand' })
    const ms = wet(new THREE.MeshStandardMaterial({ map: ground(G.tex, 'diff'), color: tone.clone().multiplyScalar(.6), roughness: 1, side: THREE.DoubleSide }), { key: 'sand' })
    this.group.add(new THREE.Mesh(top, m), new THREE.Mesh(side, ms))
  }

  /** Stand a prop on the sand. s: size of its largest side. */
  put(P, name, x, z, s, { y = 0, ry = 0, rx = 0, rz = 0, tint, sink = .08, block = 1, sway = 0, coat, bend } = {}) {
    const g = new THREE.Group(); let hi = 0
    for (const { g: geo, mat } of parts(P[name])) {
      const m = mat.clone(); if (tint) m.color.set(tint); m.envMapIntensity = 1
      const leafy = sway > 0; if (leafy) { m.side = THREE.DoubleSide; m.alphaTest = .45; m.transparent = false }
      wet(m, { key: 'prop' + (coat || '') + (leafy ? 'l' : ''), sway, glow: leafy ? .55 : 0, uniforms: leafy ? this.leaf : {},
        fragHead: (coat || leafy ? NOISE : '') + (leafy ? 'uniform vec3 uLeaf;' : ''), frag: leafy ? 'diffuseColor.rgb *= uLeaf;' : coat === 'reef' ? `
          { float a = fbm3(vWP * 26.), b = fbm3(vWP * 60. + 9.), g = dot(diffuseColor.rgb, vec3(.33)); vec3 c = mix(vec3(.42, .36, .34), vec3(.42, .22, .30), smoothstep(.42, .58, a));
            c = mix(c, vec3(.40, .42, .20), smoothstep(.52, .66, b) * .7); c = mix(c, vec3(.80, .52, .50), smoothstep(.62, .72, fbm3(vWP * 90.)) * .5); c *= .55 + .9 * n3(vWP * 210.); diffuseColor.rgb = c * (.30 + 1.3 * g); }` : coat === 'slate' ? `
          { vec3 p = vWP; float bed = sin((p.y + .25 * p.x + .05 * fbm3(p * 9.)) * 150.) * .5 + .5, a = fbm3(p * 14.), v = smoothstep(.46, .5, a) * smoothstep(.54, .5, a); vec3 c = mix(vec3(.105, .115, .125), vec3(.23, .225, .21), smoothstep(.25, .7, fbm3(p * 22. + 4.)));
            c *= .62 + .38 * smoothstep(.0, .45, bed); c = mix(c, vec3(.62, .60, .55), v * .22 * smoothstep(.4, .6, n3(p * 11.))); c = mix(c, vec3(.16, .20, .07), smoothstep(.50, .68, fbm3(p * 30. + 2.)) * .6); diffuseColor.rgb = c * (.45 + 1.7 * dot(diffuseColor.rgb, vec3(.33))) * (.75 + .5 * n3(p * 260.)); }` : coat === 'moss' ? `
          { float a = fbm3(vWP * 34.), t = smoothstep(.35, .62, a + (vWP.y - uFloorY) * .6 - .12); vec3 c = vec3(.10, .16, .035) * (.6 + 1.3 * n3(vWP * 320.)); diffuseColor.rgb = mix(diffuseColor.rgb, c, t * .75); }`.replace('uFloorY', this.y0.toFixed(3)) : '' })
      const mesh = new THREE.Mesh(geo, m); geo.computeBoundingBox(); hi = Math.max(hi, geo.boundingBox.max.y); g.add(mesh)
    }
    const fy = this.floor(x, z); g.scale.setScalar(s); g.rotation.set(rx, ry, rz, 'YXZ'); g.position.set(x, fy + y - s * sink, z); this.group.add(g); g.updateMatrixWorld(true)
    if (block) { const b = new THREE.Box3().setFromObject(g, true), c = b.getCenter(V()), e = b.getSize(V()), r = Math.min(e.x, e.y, e.z) * .5, L = Math.max(e.x, e.y, e.z), n = Math.min(5, Math.max(1, Math.round(L / (r * 1.6)))), ax = L === e.x ? 'x' : L === e.y ? 'y' : 'z'
      for (let i = 0; i < n; i++) { const p = c.clone(); p[ax] += (n === 1 ? 0 : (i / (n - 1) - .5) * (L - 2 * r)); this.rocks.push(Object.assign(p, { r: r * .82 * block })) } }
    return g
  }

  /** Scatter copies of a unit-high geometry. place(i) returns {x, z, h, y?, ry?, tilt?, c?} or null. */
  field(geo, mat, n, place, w = 1) {
    const mesh = new THREE.InstancedMesh(geo, mat, n), o = new THREE.Object3D(), c = new THREE.Color(); let k = 0
    for (let i = 0; i < n; i++) { const p = place(i); if (!p) continue; const m = p.w ?? w; o.position.set(p.x, (p.y ?? this.floor(p.x, p.z)) - .004, p.z); o.rotation.set((p.tilt || 0) * Math.cos(p.ry || 0), p.ry ?? this.rand() * TAU, (p.tilt || 0), 'YXZ'); o.scale.set(p.h * m, p.h, p.h * m); o.updateMatrix(); mesh.setMatrixAt(k, o.matrix); mesh.setColorAt(k, p.c ? c.set(p.c) : c.setScalar(.75 + .5 * this.rand())); k++ }
    mesh.count = k; mesh.frustumCulled = false; mesh.material.side = THREE.DoubleSide; this.group.add(mesh); return mesh
  }
  leafMat(color, sway, tip) {
    return wet(new THREE.MeshStandardMaterial({ color, roughness: .55 }), { key: 'leaf' + !!tip, sway, glow: .5, uniforms: { ...this.leaf, uTip: { value: new THREE.Color(tip || color) } }, vertHead: 'varying vec2 vL;', vert: 'vL = vec2(uv.x, position.y);',
      fragHead: 'varying vec2 vL; uniform vec3 uLeaf, uTip;' + NOISE, frag: 'diffuseColor.rgb = mix(diffuseColor.rgb, uTip, smoothstep(.25, 1., vL.y)) * uLeaf * (.72 + .28 * smoothstep(0., .5, vL.y)) * (.9 + .2 * n3(vWP * 90.)) * (.86 + .14 * smoothstep(.02, .12, abs(vL.x - .5)));' })
  }
  where(m = .03, test) { const { foot, rand } = this; for (let i = 0; i < 30; i++) { const x = (rand() * 2 - 1) * foot.ex, z = (rand() * 2 - 1) * foot.ez; if (foot.inside(x, z) > m && (!test || test(x, z))) return { x, z } } return null }
  clear(x, z, pad = 0) { return !this.rocks.some(r => r.y - r.r < this.floor(x, z) + .03 && Math.hypot(r.x - x, r.z - z) < r.r * .85 + pad) }

  carpet(n, h, color = 0x48671f, dens = () => 1) {
    this.field(tuft(this.rand, 8, .035, .5), this.leafMat(color, .004, 0x6d8c33), n, () => { const p = this.where(.012, (x, z) => this.clear(x, z) && this.rand() < dens(x, z)); return p && { ...p, h: h * (.6 + .7 * this.rand()), w: 1.5 } }).userData.shade = false
  }
  vallis(n, groves, color = 0x33531a) {
    this.field(ribbon(.0075, 14, .16), this.leafMat(color, .05, 0x64822e), n, i => {
      const g = groves[i % groves.length], a = this.rand() * TAU, r = Math.sqrt(this.rand()) * g.r, x = g.x + Math.cos(a) * r, z = g.z + Math.sin(a) * r * .5; if (this.foot.inside(x, z) < .025) return null
      return { x, z, h: this.H * (.45 + .5 * this.rand()) * (g.h || 1), tilt: (this.rand() - .5) * .3, w: 1.1 } })
  }

  river(P, rand, cfg) {
    const { S, H, foot, focus: c } = this, d = cfg.plants, flip = c.x > 0 ? -1 : 1, zs = foot.ez
    this.put(P, 'dead_quiver_branch_01', c.x, 0, Math.min(H * 1.02, S * .92), { ry: rand() * TAU, rz: .42 * flip, rx: .15, tint: 0x8c6a4c, coat: 'moss', sink: .10 })
    this.put(P, 'dead_quiver_branch_02', c.x + .14 * S * flip, zs * .12, Math.min(H * .85, S * .8), { ry: rand() * TAU, rz: -.85 * flip, rx: -.2, tint: 0x7c5a3f, coat: 'moss', sink: .08 })
    for (let i = 0; i < 3; i++) this.put(P, 'dry_branches_medium_01_' + i, c.x + (rand() - .4) * S * .55 * flip, (rand() - .5) * zs * .9, S * (.5 + .25 * rand()), { ry: rand() * TAU, rx: -.5 - rand() * .5, tint: 0x80604a, sink: .02, y: .02, block: .6 })
    const st = ['namaqualand_boulder_04', 'rock_09', 'stone_01', 'namaqualand_boulder_05', 'rock_07']
    for (let i = 0; i < 9; i++) { const a = rand() * TAU, r = (.12 + .5 * rand()) * S, x = c.x + Math.cos(a) * r, z = Math.sin(a) * Math.min(r, zs * .7), s = S * (.10 + .20 * rand() ** 2); if (foot.inside(x, z) > s * .45) this.put(P, st[i % 5], x, z, s, { ry: rand() * TAU, rx: (rand() - .5) * .5, tint: 0xa89c90, coat: 'moss', sink: .16 }) }
    for (let i = 0; i < Math.round(26 * d); i++) {              // broadleaf and fern tucked around the wood
      const a = rand() * TAU, r = (.05 + .5 * rand()) * S, x = c.x + Math.cos(a) * r, z = Math.sin(a) * Math.min(r, zs * .8), s = S * (.16 + .16 * rand()); if (foot.inside(x, z) < s * .42) continue
      this.put(P, rand() < .58 ? 'anthurium_botany_01_' + Math.floor(rand() * 6) : 'fern_02_' + Math.floor(rand() * 4), x, z, s, { ry: rand() * TAU, sway: .018, tint: rand() < .5 ? 0x9cba66 : 0x7ea25a, block: 0, sink: .03, y: rand() < .35 && r < .2 * S ? .05 : 0 })
    }
    this.vallis(Math.round(300 * d), [{ x: c.x - .42 * S * flip, z: -zs * .62, r: S * .24 }, { x: -c.x * 1.9, z: -zs * .5, r: S * .2, h: .8 }, { x: c.x + .1, z: -zs * .72, r: S * .28 }])
    const rot = this.leafMat(0x56601f, .03, 0x9a3626), stem = stemPlant(rand)
    this.field(stem, rot, Math.round(110 * d), i => { const g = [[-c.x * 1.0, -zs * .5], [c.x + .62 * S * flip, -zs * .62]][i % 2], a = rand() * TAU, r = Math.sqrt(rand()) * S * .15, x = g[0] + Math.cos(a) * r, z = g[1] + Math.sin(a) * r * .7; return foot.inside(x, z) > .03 && { x, z, h: H * (.30 + .28 * rand()), tilt: (rand() - .5) * .16, w: 1 } })
    this.carpet(Math.round(1500 * d), .022, 0x466820, (x, z) => .25 + .75 * smooth(x * 9 + 3, z * 9))
  }

  stone(P, rand, cfg) {
    const { S, foot, focus: c, H } = this, f = c.x > 0 ? -1 : 1, zs = foot.ez
    this.put(P, 'moon_rock_05', c.x, 0, Math.min(H * .84, S * .66), { ry: .6 + rand(), rx: .16, rz: .30 * f, tint: 0xffffff, coat: 'slate', sink: .10 })
    this.put(P, 'moon_rock_03', c.x + .40 * S * f, zs * .22, S * .44, { ry: rand() * TAU, rz: .3 * f, tint: 0xffffff, coat: 'slate', sink: .10 }); this.put(P, 'moon_rock_01', c.x - .34 * S * f, -zs * .16, S * .46, { ry: rand() * TAU, rz: -.2 * f, tint: 0xffffff, coat: 'slate' })
    this.put(P, 'moon_rock_05', c.x + .82 * S * f, -zs * .1, S * .34, { ry: rand() * TAU, rz: .35 * f, tint: 0xffffff, coat: 'slate' })
    for (let i = 0; i < 16; i++) { const a = rand() * TAU, r = (.2 + .7 * rand()) * S, x = c.x + Math.cos(a) * r, z = Math.sin(a) * Math.min(r, zs * .75), s = S * (.03 + .10 * rand() ** 2); if (foot.inside(x, z) > s * .5) this.put(P, ['moon_rock_03', 'moon_rock_01'][i % 2], x, z, s, { ry: rand() * TAU, tint: 0xffffff, coat: 'slate', sink: .2, block: .5 }) }
    this.put(P, 'moon_rock_05', c.x - .16 * S * f, zs * .30, S * .30, { ry: rand() * TAU, rz: .42 * f, tint: 0xffffff, coat: 'slate' }); this.put(P, 'moon_rock_03', -c.x * 1.9, zs * .1, S * .26, { ry: rand() * TAU, rz: .3 * f, tint: 0xffffff, coat: 'slate' })
    this.carpet(Math.round(3600 * cfg.plants), .028, 0x466c1e, (x, z) => { const p = smooth(x * 3 + 9, z * 5); return p > .42 ? 1 : .08 })
  }

  reef(P, rand, cfg) {
    const { S, foot, focus: c, H } = this, zs = foot.ez, f = c.x > 0 ? -1 : 1, d = cfg.plants, spots = []
    const names = ['namaqualand_boulder_05', 'namaqualand_boulder_04', 'stone_01', 'namaqualand_boulder_05', 'rock_09', 'namaqualand_boulder_04']
    const pile = (x, z, n, R) => { for (let i = 0; i < n; i++) { const lay = i < n * .55 ? 0 : i < n * .85 ? 1 : 2, a = rand() * TAU, r = R * (1 - lay * .36) * (.2 + .7 * rand()), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * Math.min(r, zs * .55), s = S * (.42 - lay * .07) * (.7 + .5 * rand()); if (foot.inside(px, pz) < s * .40) continue
      const y = lay * H * .19; this.put(P, names[i % 6], px, pz, s, { y, ry: rand() * TAU, rx: (rand() - .5), rz: (rand() - .5), coat: 'reef', sink: .14 }); spots.push([px, pz, s, y]) } }
    pile(c.x, 0, 13, S * .46); if (foot.ex > .55) pile(-c.x * 1.75, zs * .1, 6, S * .27)
    // corals settle on whatever rock is underneath them
    this.group.updateMatrixWorld(true); const rocks = this.group.children.filter(o => o.isGroup), ray = new THREE.Raycaster(), hits = []
    for (let i = 0; i < 90 && hits.length < 60; i++) { const [x, z, s] = spots[Math.floor(rand() * spots.length)] || [0, 0, .1], px = x + (rand() - .5) * s * .9, pz = z + (rand() - .5) * s * .9; if (foot.inside(px, pz) < .05) continue; ray.set(V(px, this.y0 + H, pz), V(0, -1, 0)); const h = ray.intersectObjects(rocks, true)[0]; if (h && h.point.y < this.y0 + H * .74 && !hits.some(q => q.point.distanceTo(h.point) < .042)) { h.n = h.face.normal.clone().transformDirection(h.object.matrixWorld); if (h.n.y < 0) h.n.negate(); hits.push(h) } }
    hits.sort((a, b) => b.point.y - a.point.y)
    const pal = cfg.corals === 'dusk' ? [['#7a3fa8', '#ffd0ff'], ['#2f6fb0', '#c8f0ff'], ['#b03a7a', '#ffc0d8'], ['#3a9a86', '#d8ffe8'], ['#5c4aa8', '#c0c8ff']] : cfg.corals === 'ember' ? [['#c4481c', '#ffd890'], ['#a82a3c', '#ffb0a0'], ['#c98a1e', '#fff0a0'], ['#8a3a6a', '#ffb8d0'], ['#b8602c', '#ffe0b0']] : [['#8a5cc0', '#f0d8ff'], ['#c0683a', '#ffe0a8'], ['#4a9a5c', '#e0ffb8'], ['#c04a78', '#ffd0dc'], ['#3a86b4', '#c8f4ff']]
    const stand = (geo, mat, h, s, lean = .5) => { const m = new THREE.Mesh(geo, mat); m.position.copy(h.point).addScaledVector(h.n, -.006); m.quaternion.setFromUnitVectors(V(0, 1, 0), V(0, 1, 0).lerp(h.n, lean).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), rand() * TAU)); m.scale.setScalar(Math.min(s, (this.y0 + H * .95 - h.point.y))); this.group.add(m); return m }
    const bush = [0, 1, 2].map(() => branching(rand, { depth: 5 })), finger = branching(rand, { depth: 3, r: .10, len: .34, spread: .45, kids: [2, 3] }), table = branching(rand, { depth: 5, r: .06, len: .24, spread: .95, up: .5 }), brain = [dome(rand), dome(rand, .55)], shelf = plate(rand)
    const n = Math.min(hits.length, Math.round(34 * d)), at = hits.filter((_, i) => i % 1 === 0)
    const anem = at.find(h => h.n.y > .75 && h.point.y < this.y0 + H * .5) || at[at.length >> 1]
    at.slice(0, n).forEach((h, i) => {
      if (h === anem || (anem && h.point.distanceTo(anem.point) < .10)) return
      const [a, b] = pal[Math.floor(rand() * 5)], t = rand(), k = S * (.6 + .6 * rand())
      if (t < .40) stand(bush[i % 3], coralMat(a, b, 0), h, k * .20); else if (t < .54) stand(finger, coralMat(a, b, 0, { sway: .012 }), h, k * .17); else if (t < .64) stand(table, coralMat(a, b, 0), h, k * .15, .2)
      else if (t < .82) stand(brain[i % 2], coralMat(a, b, 1), h, k * .17, .9); else stand(shelf, coralMat(a, b, 2), h, k * .24, .8)
    })
    for (let i = 0; i < Math.round(3 * d); i++) { const h = at[(i * 7 + 3) % at.length]; if (h && h !== anem) stand(branching(rand, { depth: 7, r: .018, len: .17, spread: .55, flat: .05, up: .25, kids: [2, 2] }), coralMat(...pal[(i * 2 + 3) % 5], 0, { sway: .03 }), h, S * .36, .1) }
    if (anem) {                                                  // a home for the clownfish
      this.home = anem.point.clone(); const R = S * .13, foam = coralMat('#a8906a', cfg.corals === 'ember' ? '#e8a0a0' : '#c8a0e0', 3, { sway: .16, glow: .7 })
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), anem.n), o = new THREE.Object3D(), N = 330, m = new THREE.InstancedMesh(tentacle(), foam, N)
      for (let i = 0; i < N; i++) { const r = Math.sqrt((i + .5) / N), a = i * 2.39996, out = V(Math.cos(a) * r, 0, Math.sin(a) * r); o.position.copy(out).multiplyScalar(R).add(V(0, -.012 + .02 * (1 - r * r), 0)).applyQuaternion(q).add(anem.point); o.quaternion.copy(q).multiply(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), V(out.x * 1.1 + (rand() - .5) * .5, .85, out.z * 1.1 + (rand() - .5) * .5).normalize())); const l = S * (.085 + .035 * rand()); o.scale.set(l * .85, l, l * .85); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, new THREE.Color(1, 1, 1)) }
      m.frustumCulled = false; this.group.add(m)
    }
    const p = this.where(.08, (x, z) => this.clear(x, z, .05)); if (p) this.put(P, 'lambis_shell', p.x, p.z, S * .13, { ry: rand() * TAU, sink: .06, block: .5 })
  }

  wreck(P, rand, cfg) {
    const { S, foot, focus: c, H } = this, zs = foot.ez, f = c.x > 0 ? -1 : 1, d = cfg.plants, long = foot.ex > foot.ez * 1.5
    this.put(P, 'ship_pinnace', c.x * .3, -zs * .05, long ? Math.min(foot.ex * 1.15, H * 1.5) : S * 1.05, { ry: long ? Math.PI / 2 + .22 * f : .5, rz: .30, rx: -.13, tint: 0x8f8676, coat: 'moss', sink: .045, block: .8 })
    this.put(P, 'treasure_chest', c.x + .62 * S * f, zs * .42, S * .22, { ry: -.5 * f, rz: .09, tint: 0xb8a48c, sink: .05 }); this.put(P, 'antique_ceramic_vase_01', c.x - .5 * S * f, zs * .45, S * .24, { ry: 1, rz: 1.35, tint: 0xd8d4c4, sink: -.12 })
    const b = this.where(.09, (x, z) => this.clear(x, z, .07) && Math.hypot(x - c.x * .3, z) > S * .5) || { x: -c.x * 2.2, z: zs * .1 }; this.put(P, 'marble_bust_01', b.x, b.z, S * .36, { ry: .5 * f, rz: -.16 * f, tint: 0xc4c2b2, coat: 'moss', sink: .05 }); this.put(P, 'planter_pot_clay', -c.x * 1.3, -zs * .5, S * .2, { rz: 1.2, ry: 2, tint: 0xc09878, sink: -.18 })
    for (let i = 0; i < 12; i++) { const p = this.where(.06, (x, z) => this.clear(x, z)); if (p) this.put(P, ['rock_09', 'stone_01', 'namaqualand_boulder_04'][i % 3], p.x, p.z, S * (.05 + .13 * rand() ** 2), { ry: rand() * TAU, tint: 0x958c80, coat: 'moss', sink: .2, block: .6 }) }
    this.vallis(Math.round(260 * d), [{ x: c.x - .5 * S * f, z: -zs * .4, r: S * .18, h: .8 }, { x: -c.x * 1.5, z: -zs * .3, r: S * .2 }, { x: c.x + .75 * S * f, z: -zs * .2, r: S * .14, h: .7 }])
    for (let i = 0; i < Math.round(9 * d); i++) { const p = this.where(.07); if (p) this.put(P, 'fern_02_' + i % 4, p.x, p.z, S * (.14 + .1 * rand()), { ry: rand() * TAU, sway: .02, tint: 0x86a45e, block: 0 }) }
  }
}
