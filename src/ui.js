// The interface: a living waterline with the sections floating on it, and one pane of glass for whatever you are changing.
import * as THREE from 'three'
import '@fontsource-variable/commissioner/full.css'
import { ROOMS } from './room.js'
import { SCAPES, GROUNDS } from './scape.js'
import { FRAMES, STANDS, COMPACT, footprint } from './tank.js'
import { KINDS, FORMS } from './school.js'
import { SETTINGS, link, first, copy } from './state.js'
import { Sound } from './audio.js'
import { TINTS, set, become, state, rig, feed, watch, home, shoal, photo } from './main.js'

const base = import.meta.env.BASE_URL
/** el('button.big', { onclick }, child, 'text') */
const el = (tag, props = {}, ...kids) => { const [t, ...c] = tag.split('.'), e = document.createElement(t); if (c.length) e.className = c.join(' '); for (const [k, v] of Object.entries(props)) if (k in e && k !== 'style') e[k] = v; else e.setAttribute(k, v); e.append(...kids.flat().filter(x => x || x === 0)); return e }
const pct = v => Math.round(v * 100) + '%', words = (...list) => v => list.find(([m]) => v <= m)[1]
const icon = d => { const s = el('span.icon', { ariaHidden: 'true' }); s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`; return s }
const I = {
  food: '<path d="M5 9.5c2-1.6 4-1 5 .4M13 5.2c1.5-.9 3.2-.4 3.8 1M14.5 11.6c1.4-1.3 3.4-1 4.3.6"/><path d="M8 14v.01M12 17.5v.01M16 16v.01M10.5 13v.01M6.5 18.5v.01M14 21v.01" stroke-width="2.2"/>',
  sound: '<path d="M4 9.5v5h3.2L12 18.5v-13L7.2 9.5z"/><path class="wave" d="M15.2 9a4.2 4.2 0 0 1 0 6M17.8 6.4a8 8 0 0 1 0 11.2"/>', rest: '<path d="M4 9V5.5A1.5 1.5 0 0 1 5.500 4H9M15 4h3.500A1.5 1.5 0 0 1 20 5.500V9M20 15v3.500a1.5 1.5 0 0 1-1.500 1.500H15M9 20H5.500A1.5 1.5 0 0 1 4 18.500V15"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>',
  photo: '<path d="M4 8h3l1.500-2.500h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.400"/>',
}

class Line {        // the water surface that carries the navigation
  constructor() { this.c = el('canvas.waterline', { ariaHidden: 'true' }); this.x = 0; this.lift = 0; this.want = 0; this.fill = 0; this.level = 0; this.t = 0; this.kick = 0; this.calm = matchMedia('(prefers-reduced-motion: reduce)') }
  size() { const d = Math.min(2, devicePixelRatio); this.w = innerWidth; this.h = innerHeight; if (this.c.width !== Math.round(this.w * d) || this.c.height !== Math.round(this.h * d)) { this.c.width = Math.round(this.w * d); this.c.height = Math.round(this.h * d) } this.d = d }
  draw(dt, rest, loading) {
    this.size(); if (!this.calm.matches) this.t += dt; const g = this.c.getContext('2d'), { w, h, t } = this, k = 1 - Math.exp(-dt * 7); this.x += (this.at - this.x || 0) * k; this.lift += (this.want - this.lift) * k; this.kick *= Math.exp(-dt * 2.2)
    this.level += (this.fill - this.level) * (1 - Math.exp(-dt * 3)); const y0 = loading ? h * (1.02 - 1.08 * this.level) : rest, A = loading ? 5 : 1.5 + 5 * this.kick
    const Y = x => y0 + A * (Math.sin(x * .011 + t * 1.1) + .6 * Math.sin(x * .023 - t * 1.7) + .35 * Math.sin(x * .051 + t * 2.3)) - this.lift * 13 * Math.exp(-(((x - this.x) / 58) ** 2))
    g.setTransform(this.d, 0, 0, this.d, 0, 0); g.clearRect(0, 0, w, h); if (!loading && this.hidden) return
    g.beginPath(); for (let x = 0; x <= w + 6; x += 6) g.lineTo(x, Y(x)); g.save(); g.lineTo(w + 6, h + 4); g.lineTo(-6, h + 4); g.closePath()
    const s = g.createLinearGradient(0, y0, 0, h); if (loading) { s.addColorStop(0, '#2f6f73'); s.addColorStop(.35, '#123f48'); s.addColorStop(1, '#06171d') } else { s.addColorStop(0, 'rgba(8,26,30,.30)'); s.addColorStop(1, 'rgba(4,14,18,.80)') } g.fillStyle = s; g.fill(); g.restore()
    g.beginPath(); for (let x = 0; x <= w + 6; x += 6) g.lineTo(x, Y(x)); g.lineWidth = 1.25; const e = g.createLinearGradient(0, 0, w, 0); e.addColorStop(0, 'rgba(205,240,232,.10)'); e.addColorStop(.5, 'rgba(225,250,244,.75)'); e.addColorStop(1, 'rgba(205,240,232,.10)'); g.strokeStyle = e; g.stroke()
  }
}

const VIEWS = { scenes: { a: .42, p: 1.40, r: 2.9 }, room: { a: .75, p: 1.42, r: 4.1 }, tank: { a: .55, p: 1.28, r: 2.7 }, scape: { a: .25, p: 1.36, r: 1.6 }, fish: { a: .05, p: 1.5, r: 1.35 }, water: { a: .35, p: 1.62, r: 1.25 }, light: { a: -.35, p: 1.48, r: 2.2 }, air: { a: -.2, p: 1.5, r: 1.3 }, hearing: null, camera: null, reset: null }
const NAMES = { scenes: 'Scenes', room: 'Room', tank: 'Tank', scape: 'Scape', fish: 'Fish', water: 'Water', light: 'Light', air: 'Bubbles', hearing: 'Sound', camera: 'Camera', reset: 'Reset' }

export class UI {
  constructor() {
    this.sound = new Sound(); this.line = new Line(); this.root = document.getElementById('ui'); this.eaten = 0
    this.nav = el('nav.sections', { ariaLabel: 'Aquarium settings' }, Object.entries(NAMES).map(([k, n]) => el('button', { type: 'button', onclick: () => this.open(this.section === k ? null : k), 'data-k': k, ariaExpanded: 'false' }, n)))
    this.feedBtn = el('button.feed', { type: 'button', onclick: () => this.feedMode(!this.feeding), ariaPressed: 'false', title: 'Feed the fish (F)' }, icon(I.food), el('span', {}, 'Feed'))
    this.soundBtn = el('button.tool', { type: 'button', onclick: () => this.setSound(!this.sound.on), ariaPressed: 'false', ariaLabel: 'Sound on', title: 'Sound (M)' }, icon(I.sound))
    this.tools = el('div.tools', {}, el('button.tool', { type: 'button', onclick: () => photo(), ariaLabel: 'Take a photo', title: 'Take a photo (P)' }, icon(I.photo)), this.soundBtn, el('button.tool', { type: 'button', onclick: () => this.rest(true), ariaLabel: 'Hide the controls', title: 'Hide the controls (H)' }, icon(I.rest)))
    this.pane = el('section.pane', { ariaLabel: 'Settings', inert: true }); this.note = el('p.note', { role: 'status' })
    this.gate = el('div.gate', {}, el('h1', {}, 'Feed the Fish'), this.wait = el('p', { role: 'status' }, 'Filling the tank'))
    this.root.append(this.line.c, this.pane, this.nav, el('div.right', {}, this.feedBtn), this.tools, this.note, this.gate)
    THREE.DefaultLoadingManager.onProgress = (_, a, b) => { this.line.fill = Math.max(this.line.fill, Math.min(.62, a / Math.max(b, 30) * .62)) }
    let t = performance.now(); const spin = n => { if (this.live) return; this.line.draw(Math.min(.05, (n - t) / 1000), 0, true); t = n; requestAnimationFrame(spin) }; requestAnimationFrame(spin)
    addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey || !this.live || (e.target.matches?.('input, select') && e.key !== 'Escape')) return; const k = e.key.toLowerCase()
      if (this.resting && (k === 'escape' || k === 'h')) this.rest(false); else if (k === 'f') { feed(); this.line.kick = 1 } else if (k === 'h') this.rest(true); else if (k === 'm') this.setSound(!this.sound.on); else if (k === 'p') photo()
      else if (k === 'escape') { if (this.feeding) this.feedMode(false); else if (rig.follow) watch(null); else { const s = this.section; this.open(null); this.nav.querySelector(`[data-k=${s}]`)?.focus() } }
      else if (document.activeElement?.id === 'view' && /^arrow/.test(k)) { rig.idle = 0; if (k === 'arrowleft') rig.want.a -= .18; if (k === 'arrowright') rig.want.a += .18; if (k === 'arrowup') rig.zoom(.88); if (k === 'arrowdown') rig.zoom(1.14) }
    })
    addEventListener('resize', () => this.settle())
    document.getElementById('view').addEventListener('pointerdown', () => { if (this.resting) this.woke = performance.now() })
  }

  // ---------- arriving ----------
  ready() {
    document.body.classList.add('ready'); this.line.fill = .66; this.wait.remove()
    const go = (label, s, c) => el('button' + c, { type: 'button', onclick: () => this.enter(s) }, label); const b = go('Step inside', true, '.enter')
    this.gate.append(el('p', {}, 'A living tank to furnish, light and look after.'), el('div.ways', {}, b, go('Enter without sound', false, '.quiet'))); b.focus({ preventScroll: true })
  }
  enter(sound) { if (this.live) return; this.live = true; document.body.classList.add('inside'); this.line.kick = 1.6; this.gate.inert = true; if (sound) this.setSound(true); setTimeout(() => this.gate.remove(), 1600); this.settle(); this.say('Drag to look around. Tap the glass, or double-click a fish to follow it.', 7) }
  fail(e) { this.wait.textContent = `The tank could not be set up: ${e.message}. Reload the page to try again. If it keeps happening, check that your browser supports WebGL 2.`; this.line.fill = .1 }
  tick(dt) {
    if (!this.live) return
    if (this.level === undefined) this.level = 0; const h = innerHeight, rest = innerWidth < 760 ? h - 74 : h - 66; this.line.hidden = this.resting; this.line.draw(dt, rest, false)
    this.sound.update({ air: state.air, room: state.room, distance: rig.cam.position.distanceTo(home()) })
  }
  say(text, s = 4) { this.note.textContent = text; this.note.classList.add('on'); clearTimeout(this.hush); this.hush = setTimeout(() => this.note.classList.remove('on'), s * 1000) }
  setSound(on) { try { on ? this.sound.start(state.sound) : this.sound.stop() } catch { this.say('This browser would not start sound.'); return } this.soundBtn.ariaPressed = String(on); if (this.section === 'hearing') this.paint() }
  feedMode(on) { this.feeding = on; this.feedBtn.ariaPressed = String(on); document.body.classList.toggle('feeding', on); if (on) { feed(); this.line.kick = 1; this.say('Click or drag over the tank to drop more flakes.', 5) } }
  rest(on) { this.resting = on; if (on) { this.open(null); this.feedMode(false); this.say('Press H, or tap twice, to bring the controls back.', 3.5) } document.body.classList.toggle('resting', on) }
  fed() { this.eaten++ }
  watching(f) { if (f) this.say(`Following a ${KINDS[f.kind].name.toLowerCase()}. Press Escape or double-click the room to stop.`, 5) }
  ring(x, y) { if (this.resting) { const n = performance.now(); if (n - (this.lastTap || 0) < 400) this.rest(false); this.lastTap = n } const r = el('i.ring', { style: `left:${x}px;top:${y}px` }); this.root.append(r); setTimeout(() => r.remove(), 700) }

  // ---------- the pane ----------
  open(k) {
    this.section = k; for (const b of this.nav.children) { const on = b.dataset.k === k; b.ariaExpanded = String(on); if (on) b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }) }
    document.body.classList.toggle('open', !!k); this.pane.inert = !k; if (k) { this.paint(); this.pane.scrollTop = 0; const v = VIEWS[k]; if (v) rig.go({ ...v, t: home() }) } this.line.kick = Math.max(this.line.kick, .5); this.settle()
  }
  settle() {
    const b = this.nav.querySelector('[aria-expanded=true]'), wide = innerWidth >= 760; this.line.want = b ? 1 : 0
    const place = () => { if (b) { const r = b.getBoundingClientRect(); this.line.at = r.left + r.width / 2 } }; place(); setTimeout(place, 350); if (this.line.at === undefined) this.line.at = innerWidth / 2
    rig.shiftTo(this.section && wide ? this.pane.offsetWidth * .46 : 0, this.section && !wide ? innerHeight * .24 : 0)
  }
  paint() {
    const y = this.pane.scrollTop, had = document.activeElement?.dataset?.id; this.pane.replaceChildren(el('header', {}, el('h2', {}, NAMES[this.section]), el('button.tool', { type: 'button', ariaLabel: 'Close', onclick: () => this.open(null) }, icon(I.close))), el('div.body', {}, this[this.section]())); this.pane.scrollTop = y
    if (had) this.pane.querySelector(`[data-id="${had}"]`)?.focus({ preventScroll: true })
  }
  put(section, patch) { set(section, patch); this.paint() }
  group(title, ...kids) { return el('fieldset', {}, title && el('legend', {}, title), ...kids) }
  slider(label, section, key, min, max, show = pct, o = {}) {
    const t = o.of || state[section], out = el('output', {}, show(t[key])), i = el('input' + (o.cls ? '.' + o.cls : ''), { type: 'range', min, max, step: o.step || (max - min) / 200, id: 's-' + section + key, 'data-id': section + key }); i.value = t[key]
    const paint = () => { i.style.setProperty('--at', (i.value - min) / (max - min) * 100 + '%'); out.textContent = show(+i.value); i.setAttribute('aria-valuetext', out.textContent) }; paint()
    let wait = 0; i.oninput = () => { paint(); const go = () => { if (o.of) { t[key] = +i.value; set('fish') } else set(section, { [key]: +i.value }) }; clearTimeout(wait); if (o.slow) wait = setTimeout(go, 140); else go() }
    return el('label.slide', { htmlFor: i.id }, el('span', {}, label), out, i)
  }
  /** Pictures or swatches where exactly one is chosen. */
  choose(name, cls, list, now, pick) { return el('div.' + cls, { role: 'radiogroup', ariaLabel: name }, list.map(([id, label, art, sub]) => el('button', { type: 'button', role: 'radio', ariaChecked: String(id === now), 'data-id': name + id, onclick: () => pick(id) }, art, el('span.t', {}, label, sub && el('small', {}, sub))))) }
  toggle(label, on, flip) { return el('button.switch', { type: 'button', role: 'switch', ariaChecked: String(on), 'data-id': label, onclick: () => { flip(!on); this.paint() } }, el('span', {}, label), el('i')) }
  img(src) { return el('img', { src: base + src, alt: '', loading: 'lazy', decoding: 'async' }) }
  dot(css) { return el('i.dot', { style: 'background:' + css }) }

  async visit(s) { this.pane.classList.add('busy'); try { await become(s); rig.go({ ...VIEWS.scenes, t: home() }) } catch (e) { console.error(e); this.say('That scene could not be loaded. Check your connection and try again.') } this.pane.classList.remove('busy'); if (this.section) this.paint() }

  scenes() {
    const same = k => ['room', 'tank', 'scape'].every(s => JSON.stringify(SETTINGS[k][s]) === JSON.stringify(state[s]))
    return [this.choose('Scenes', 'pictures', Object.keys(SETTINGS).map((k, i) => [k, k, this.img(`ui/scene-${i}.webp`)]), Object.keys(SETTINGS).find(same), k => this.visit(SETTINGS[k])),
      el('div.row', {}, el('button.act', { type: 'button', onclick: () => this.visit(this.chance()) }, 'Surprise me'), el('button.act', { type: 'button', onclick: () => navigator.clipboard.writeText(link(state)).then(() => this.say('Link copied. It opens this exact aquarium.'), () => this.say('Your browser blocked copying the link.')) }, 'Copy link to this tank'))]
  }
  reset() { return [el('p.sum', {}, 'Puts the room, tank, fish, light, camera and sound levels back to how they were on your first visit.'), el('div.row', {}, el('button.act', { type: 'button', 'data-id': 'reset', onclick: () => this.startOver() }, this.undoable() ? 'Undo reset' : 'Reset all settings'))] }
  /** Undo is offered until something else is changed. */
  undoable() { return this.before && JSON.stringify(state) === JSON.stringify(first()) }
  async startOver() {
    const undo = this.undoable(), to = undo ? this.before : first(); this.before = undo ? null : copy(state)
    history.replaceState(null, '', location.pathname + location.search)        // a shared link would bring its own settings back on reload
    set('sound', to.sound); await this.visit(to); this.say(undo ? 'Your settings are back.' : 'All settings are back to default.')
  }
  chance() {
    const r = (a, b) => a + Math.random() * (b - a), one = o => { const k = Array.isArray(o) ? o : Object.keys(o); return k[Math.floor(Math.random() * k.length)] }, s = structuredClone(state), sea = Math.random() < .45
    s.room = { id: one(ROOMS), hour: r(0, 1), lamps: r(.3, 1.2), warmth: r(2500, 4200) }; Object.assign(s.tank, { shape: one(['panorama', 'cube', 'bow', 'cylinder', 'hexagon']), length: r(1.2, 1.8), height: r(.55, .8), depth: r(.5, .7), frame: one(FRAMES), stand: one(STANDS) })
    Object.assign(s.water, { tint: one(sea ? ['clear', 'lagoon'] : ['clear', 'emerald', 'tea']), depth: r(.2, .6), haze: r(0, .3) }); Object.assign(s.light, { power: r(.85, 1.2), kelvin: sea ? r(9000, 15000) : r(5500, 8500), hue: null })
    Object.assign(s.scape, { style: sea ? 'reef' : one(['river', 'stone', 'wreck']), ground: one(sea ? ['coral', 'sand', 'black'] : GROUNDS), corals: one(['reef', 'ember', 'dusk']), plants: r(.7, 1.2), leaf: 0, seed: Math.ceil(Math.random() * 9999) }); s.air.columns = Math.floor(r(1, 4))
    const pool = sea ? ['clownfish', 'yellow-tang', 'blue-tang', 'royal-gramma'] : ['neon-tetra', 'angelfish', 'discus', 'goldfish', 'corydoras', 'betta']
    for (const k in s.fish) Object.assign(s.fish[k], { n: 0, form: one(FORMS[k]), hue: 0, sat: 1, lum: 1, size: 1 }); for (let i = 0; i < 3; i++) { const k = one(pool); s.fish[k].n = Math.ceil(KINDS[k].max * r(.25, .6)) } return s
  }
  room() {
    const h = words([.07, 'Midnight'], [.17, 'Night'], [.27, 'Blue hour'], [.40, 'Sunset'], [.58, 'Golden hour'], [.82, 'Afternoon'], [9, 'Midday'])
    return [this.choose('Room', 'pictures', Object.entries(ROOMS).map(([k, r]) => [k, r.name, this.img(`ui/room-${k}.webp`), r.note]), state.room.id, id => this.put('room', { id })),
      this.group('Time and lamps', this.slider('Time of day', 'room', 'hour', 0, 1, h, { cls: 'sky' }), this.slider('Lamps', 'room', 'lamps', 0, 1.6, v => v < .02 ? 'Off' : pct(v)), this.slider('Lamp color', 'room', 'warmth', 1800, 6500, words([2300, 'Candle'], [3000, 'Warm'], [4000, 'Soft white'], [5200, 'Neutral'], [9e9, 'Cool']), { cls: 'warm' }))]
  }
  tank() {
    const plan = { panorama: '<rect x="6" y="17" width="48" height="16" rx="1"/>', cube: '<rect x="17" y="12" width="26" height="26" rx="1"/>', bow: '<path d="M7 16h46v14Q30 42 7 30z"/>', cylinder: '<circle cx="30" cy="25" r="14.500"/>', hexagon: '<path d="M21 11h18l10 14-10 14H21L11 25z"/>' }
    const names = { panorama: 'Long', cube: 'Cube', bow: 'Bow front', cylinder: 'Cylinder', hexagon: 'Hexagon' }, art = k => { const s = el('i.plan'); s.innerHTML = `<svg viewBox="0 0 60 50">${plan[k]}</svg>`; return s }, m = v => Math.round(v * 100) + ' cm', t = state.tank, c = COMPACT[t.shape]
    const skin = { oak: '#a77a4c', walnut: '#5b3825', ebony: '#1d1a19', chalk: '#d9d5cb', concrete: '#85837f', forest: '#24443a', oxblood: '#5c1c20', steel: 'linear-gradient(135deg,#767c80,#e8ecee 50%,#83898d)', copper: 'linear-gradient(135deg,#7c3a22,#dd9a74 50%,#85422a)', rimless: 'linear-gradient(135deg,#d7efe8 0 46%,#7fb3a4 46% 54%,#d7efe8 54%)', black: '#17181a', white: '#eceae4', brass: 'linear-gradient(135deg,#7f5c25,#e2c17c 50%,#8a6428)' }
    const opts = o => Object.entries(o).map(([k, v]) => [k, v?.name || k[0].toUpperCase() + k.slice(1), this.dot(skin[k] || '#888')])
    return [this.choose('Shape', 'plans', Object.keys(plan).map(k => [k, names[k], art(k)]), t.shape, shape => this.put('tank', { shape })),
      this.group('Size', c ? this.slider('Width', 'tank', 'length', 1, c[1] / c[0], v => m(footprint({ ...t, length: v }).ex * 2), { slow: 1 }) : this.slider('Length', 'tank', 'length', 1, 2, m, { slow: 1 }), this.slider('Height', 'tank', 'height', .45, .9, m, { slow: 1 }), !c && this.slider('Depth', 'tank', 'depth', .4, .75, m, { slow: 1 })),
      this.group('Frame', this.choose('Frame', 'swatches', opts(FRAMES), t.frame, frame => this.put('tank', { frame }))), this.group('Cabinet', this.choose('Cabinet', 'swatches', opts(STANDS), t.stand, stand => this.put('tank', { stand }))),
      this.group('', this.toggle('Hanging lamp', t.lamp !== 'none', v => set('tank', { lamp: v ? 'bar' : 'none' })))]
  }
  scape() {
    const s = state.scape, sea = s.style === 'reef', green = ['river', 'stone', 'wreck'].includes(s.style)
    return [this.choose('Layout', 'pictures.small', Object.entries(SCAPES).map(([k, n]) => [k, n, this.img(`ui/scape-${k}.webp`)]), s.style, style => this.put('scape', { style })),
      s.style !== 'bare' && el('div.row', {}, el('button.act', { type: 'button', onclick: () => this.put('scape', { seed: 1 + Math.floor(Math.random() * 9998) }) }, 'Rearrange everything')),
      this.group('Substrate', this.choose('Substrate', 'swatches', Object.entries(GROUNDS).map(([k, g]) => [k, g.name, el('i.dot', { style: `background:#${g.color.toString(16).padStart(6, '0')} url(${base}ground/${g.tex}_diff.webp) center/90px; background-blend-mode:multiply; filter:brightness(${(g.gain || 1) ** .45})` })]), s.ground, ground => this.put('scape', { ground }))),
      sea && this.group('Coral colors', this.choose('Coral colors', 'swatches', [['reef', 'Mixed reef', this.dot('conic-gradient(#8a5cc0,#c0683a,#4a9a5c,#c04a78,#3a86b4,#8a5cc0)')], ['ember', 'Ember', this.dot('conic-gradient(#c4481c,#a82a3c,#c98a1e,#8a3a6a,#c4481c)')], ['dusk', 'Dusk', this.dot('conic-gradient(#7a3fa8,#2f6fb0,#b03a7a,#3a9a86,#7a3fa8)')]], s.corals, corals => this.put('scape', { corals }))),
      s.style !== 'bare' && this.group('Growth', this.slider(sea ? 'Coral cover' : 'Planting', 'scape', 'plants', 0, 1.5, words([.02, 'None'], [.6, 'Sparse'], [1.1, 'Full'], [9, 'Overgrown']), { slow: 1 }), green && this.slider('Leaf color', 'scape', 'leaf', -1, 1, words([-.35, 'Blue-green'], [.3, 'Natural'], [9, 'Red']), { cls: 'leaf' }))]
  }
  fish() {
    const total = Object.values(state.fish).reduce((a, f) => a + f.n, 0), water = ['river', 'stone', 'wreck']
    const row = k => {
      const f = state.fish[k], K = KINDS[k], on = this.kind === k, add = d => { const n = Math.min(K.max, Math.max(0, f.n + d)); if (n === f.n) return; f.n = n; if (n) this.kind = k; set('fish'); this.paint() }
      return el('li' + (on ? '.on' : '') + (f.n ? '' : '.none'), {}, el('button.who', { type: 'button', ariaExpanded: String(on), 'data-id': 'who' + k, onclick: () => { this.kind = on ? null : k; this.paint() } }, this.img(`fish/${k}-${f.form}-portrait.webp`), el('span.t', {}, K.name, el('small', { lang: 'la' }, K.latin))),
        el('div.count', {}, el('button', { type: 'button', ariaLabel: `Remove a ${K.name}`, 'data-id': 'less' + k, onclick: () => add(-1), disabled: !f.n }, '−'), el('b', {}, String(f.n)), el('button', { type: 'button', ariaLabel: `Add a ${K.name}`, 'data-id': 'more' + k, onclick: () => add(1), disabled: f.n >= K.max }, '+')),
        on && el('div.more', {}, this.choose('Variety', 'forms', Object.entries(FORMS[k]).map(([id, n]) => [id, n, this.img(`fish/${k}-${id}-portrait.webp`)]), f.form, form => { f.form = form; set('fish'); this.paint() }),
          this.slider('Size', 'fish' + k, 'size', .6, 1.5, v => pct(v), { of: f }), this.slider('Hue', 'fish' + k, 'hue', -.5, .5, v => Math.abs(v) < .01 ? 'Natural' : (v > 0 ? '+' : '−') + Math.abs(Math.round(v * 360)) + '°', { of: f, cls: 'hue' }), this.slider('Vividness', 'fish' + k, 'sat', 0, 1.6, pct, { of: f }), this.slider('Brightness', 'fish' + k, 'lum', .5, 1.5, pct, { of: f }),
          f.n > 0 && el('button.act', { type: 'button', onclick: () => { const all = shoal.school.fish.filter(o => o.kind === k); watch(all[Math.floor(Math.random() * all.length)]) } }, 'Follow one')))
    }
    const river = ['neon-tetra', 'angelfish', 'discus', 'goldfish', 'corydoras', 'betta'], reef = ['clownfish', 'yellow-tang', 'blue-tang', 'royal-gramma'], a = [this.group('Freshwater', el('ul.stock', {}, river.map(row))), this.group('Saltwater', el('ul.stock', {}, reef.map(row)))]
    const life = this.slider('Temperament', 'life', 'life', 0, 2, words([.5, 'Drowsy'], [1.3, 'Relaxed'], [9, 'Restless']), { of: state })
    return [el('p.sum', {}, total ? `${total} fish in the tank` : 'The tank is empty. Add a few fish below.'), life, ...(water.includes(state.scape.style) ? a : a.reverse())]
  }
  water() {
    const c = t => `rgb(${t.scatter.map(v => Math.round(255 * Math.min(1, v * 1.25) ** .6))})`
    return [this.group('Tint', this.choose('Tint', 'swatches', Object.entries(TINTS).map(([k, t]) => [k, t.name, this.dot(c(t))]), state.water.tint, tint => this.put('water', { tint }))),
      this.group('Character', this.slider('Depth of color', 'water', 'depth', 0, 1), this.slider('Haze', 'water', 'haze', 0, 1, words([.08, 'Crystal'], [.35, 'Clear'], [.7, 'Misty'], [9, 'Murky'])), this.slider('Surface ripple', 'water', 'ripple', 0, 2.5, words([.2, 'Still'], [1.2, 'Gentle'], [9, 'Choppy'])))]
  }
  light() {
    const l = state.light, white = l.hue === null
    return [this.group('Tank light', this.slider('Brightness', 'light', 'power', 0, 1.8), this.toggle('Colored light', !white, v => set('light', { hue: v ? .58 : null })),
      white ? this.slider('White balance', 'light', 'kelvin', 3000, 20000, v => Math.round(v / 100) * 100 + ' K', { cls: 'kelvin' }) : this.slider('Color', 'light', 'hue', 0, 1, words([.04, 'Red'], [.12, 'Orange'], [.2, 'Yellow'], [.42, 'Green'], [.55, 'Cyan'], [.7, 'Blue'], [.82, 'Violet'], [.94, 'Magenta'], [9, 'Red']), { cls: 'hue' })),
      this.group('In the water', this.slider('Light shafts', 'light', 'shafts', 0, 1.5), this.slider('Ripples of light on the sand', 'light', 'caustics', 0, 1.5))]
  }
  air() { return [this.group('Bubble columns', this.slider('Columns', 'air', 'columns', 0, 5, v => v ? String(v) : 'None', { step: 1 }), this.slider('Flow', 'air', 'rate', 0, 1), this.slider('Bubble size', 'air', 'size', .5, 2, words([.8, 'Fine'], [1.3, 'Medium'], [9, 'Large']))), this.group('Floating particles', this.slider('Drifting specks', 'air', 'motes', 0, 1, v => v < .01 ? 'None' : pct(v)))] }
  hearing() {
    const s = (label, k) => this.slider(label, 'sound', k, 0, 1.5, v => v < .01 ? 'Off' : pct(v)), food = s('Food and fish', 'food'), hear = { library: 'a tall clock in a hushed room', cabin: 'the fire, and wind outside', loft: 'the city far below', clinic: 'the air vent and a wall clock' }[state.room.id]
    food.querySelector('input').addEventListener('change', () => { this.sound.shake(); this.sound.eat(0, true) })
    return [this.group('', this.toggle('Sound', this.sound.on, on => this.setSound(on)), s('Overall volume', 'all')), this.group('In the tank', s('Water', 'water'), s('Bubbles', 'bubbles'), food), this.group('Around it', s('Room', 'room'), el('p.sum', {}, `You hear ${hear}.`))]
  }
  camera() {
    return [this.group('Lens', this.slider('Background blur', 'lens', 'blur', 0, 1), this.slider('Exposure', 'lens', 'exposure', .5, 1.8), this.slider('Film grain', 'lens', 'grain', 0, 1), this.toggle('Drift when idle', state.lens.drift, drift => set('lens', { drift }))),
      this.group('Views', el('div.row', {}, ...[['Front', { a: 0, p: 1.5, r: 1.9 }], ['Corner', { a: .72, p: 1.3, r: 2.4 }], ['Above', { a: .3, p: .62, r: 1.7 }], ['Across the room', { a: .5, p: 1.42, r: 4.1 }]].map(([n, w]) => el('button.act', { type: 'button', onclick: () => rig.go({ ...w, t: home() }) }, n)))),
      this.group('Shortcuts', el('dl.keys', {}, ...[['F', 'Drop a pinch of food'], ['H', 'Hide or show the controls'], ['P', 'Take a photo'], ['M', 'Sound on or off'], ['Esc', 'Step back']].flatMap(([k, d]) => [el('dt', {}, el('kbd', {}, k)), el('dd', {}, d)])))]
  }
}
