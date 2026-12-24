// Plays the room: loops for water, bubbles, fire and the space itself, and single sounds where things happen.
const SHOTS = { shake: 4, flake: 10, gulp: 10, nip: 6, swish: 6, tap: 5 }

export class Sound {
  constructor() { this.on = false; this.jobs = new Map(); this.beds = {}; this.keys = {}; this.shots = {}; this.last = {} }
  start(mix) {
    if (!this.ac) {
      const ac = this.ac = new AudioContext(), gain = (to, v = 1) => { const g = ac.createGain(); g.gain.value = v; g.connect(to); return g }
      const safe = ac.createDynamicsCompressor(); safe.threshold.value = -9; safe.knee.value = 6; safe.ratio.value = 12; safe.attack.value = .003; safe.release.value = .2; safe.connect(gain(ac.destination, .72))        // the limiter adds gain of its own
      this.out = gain(safe, 0); this.echo = ac.createConvolver(); this.echo.normalize = false; this.echo.connect(gain(this.out, .30))
      // the tank is a place in the room: farther away it is quieter and duller, and more of it is echo
      this.near = ac.createBiquadFilter(); this.near.type = 'lowpass'; this.near.Q.value = .3; this.near.connect(this.tank = gain(this.out)); this.near.connect(this.echo)
      this.bus = { water: gain(this.near), bubbles: gain(this.near), food: gain(this.near), room: gain(this.out) }; this.flame = gain(this.bus.room, 0)
      this.worker = new Worker(new URL('./synth.worker.js', import.meta.url), { type: 'module' })
      this.worker.onmessage = ({ data: [id, ch] }) => { const b = ac.createBuffer(ch.length, ch[0].length, ac.sampleRate); ch.forEach((x, i) => b.copyToChannel(x, i)); this.jobs.get(id)(b); this.jobs.delete(id) }
      for (const k in SHOTS) { this.shots[k] = []; for (let i = 0; i < SHOTS[k]; i++) this.make('ONCE', [k, ac.sampleRate]).then(b => this.shots[k].push(b)) }
    }
    this.ac.resume(); this.on = true; this.mix(mix)
  }
  stop() { this.on = false; this.out?.gain.setTargetAtTime(0, this.ac.currentTime, .12) }
  make(what, args) { return new Promise(done => { const id = this.id = (this.id || 0) + 1; this.jobs.set(id, done); this.worker.postMessage([id, what, args]) }) }
  /** Set the balance. Sliders are squared, which is closer to how loudness is heard. */
  mix(m) { if (!this.on) return; const t = this.ac.currentTime; this.out.gain.setTargetAtTime(1.25 * m.all ** 2, t, .12); for (const k in this.bus) this.bus[k].gain.setTargetAtTime(m[k] ** 2, t, .08) }

  /** Keep one loop per name; when `key` changes, compute the new one and fade across. */
  async bed(name, key, to, what, args) {
    if (this.keys[name] === key) return; this.keys[name] = key; const b = key === null ? null : await this.make(what, args); if (this.keys[name] !== key) return
    const { ac } = this, t = ac.currentTime, old = this.beds[name]; if (old) { old.g.gain.setTargetAtTime(0, t, .4); old.s.stop(t + 3); this.beds[name] = null } if (!b) return
    const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; g.gain.setTargetAtTime(1, t, .5); s.connect(g).connect(to); s.start(t, Math.random() * b.duration); this.beds[name] = { s, g }
  }
  /** One of the prepared sounds, never the same twice running. */
  play(kind, pan = 0, gain = 1, wait = 0) {
    const list = this.shots[kind]; if (!this.on || !list?.length) return; let i = Math.floor(Math.random() * list.length); if (i === this.last[kind]) i = (i + 1) % list.length; this.last[kind] = i
    const { ac } = this, s = ac.createBufferSource(), g = ac.createGain(), p = ac.createStereoPanner(); s.buffer = list[i]; s.playbackRate.value = .9 + .2 * Math.random(); g.gain.value = gain * (.75 + .5 * Math.random()); p.pan.value = Math.max(-.8, Math.min(.8, pan)); s.connect(g).connect(p).connect(this.bus.food); s.start(ac.currentTime + wait)
  }
  shake() { this.play('shake', .3) }
  flake(pan) { this.play('flake', pan) }
  /** A fish takes a flake, at the surface or below it. */
  eat(pan, floating) { const t = this.ac?.currentTime || 0; if (t - (this.ate || 0) < .05) return; this.ate = t; this.play(floating ? 'gulp' : 'nip', pan); if (floating && Math.random() < .35) this.play('swish', pan, .5, .04) }
  /** Knuckle on the glass; `moved`: how many fish bolted. */
  tap(pan, moved) { this.play('tap', pan); for (let i = 0; i < Math.min(3, moved); i++) this.play('swish', pan + Math.random() * .6 - .3, .9, .05 + .09 * i) }

  update({ air, room, distance }) {
    if (!this.on) return; const { ac, near } = this, sr = ac.sampleRate, t = ac.currentTime, away = Math.max(0, Math.min(1, (distance - .8) / 3.4))
    near.frequency.setTargetAtTime(16000 * (1 - away) ** 1.5 + 3200, t, .15); this.tank.gain.setTargetAtTime(1.15 - .65 * away, t, .15)
    const stones = air.columns ? [air.columns, air.rate.toFixed(2), air.size.toFixed(2)].join() : null
    if (stones !== this.asked) { this.asked = stones; clearTimeout(this.soon); this.soon = setTimeout(() => this.bed('bubbles', stones, this.bus.bubbles, 'bubbles', [sr, { columns: air.columns, rate: air.rate, size: air.size }]), this.beds.bubbles ? 250 : 0) }
    this.bed('water', 1, this.bus.water, 'water', [sr]); this.bed('room', room.id, this.bus.room, 'roomtone', [room.id, sr]); this.bed('fire', room.id === 'cabin' ? 1 : null, this.flame, 'hearth', [sr])
    this.flame.gain.setTargetAtTime(Math.min(1.2, room.lamps), t, .4)
    if (this.place !== room.id) { const id = this.place = room.id; this.make('echo', [id, sr]).then(b => { if (this.place === id) this.echo.buffer = b }) }
  }
}
