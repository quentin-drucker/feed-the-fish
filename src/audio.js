// The room's sound, made on the spot: filter hum, bubbles, and whatever the room itself does.
export class Sound {
  constructor() { this.on = false; this.level = .7 }
  start() {
    if (!this.ac) {
      const ac = this.ac = new AudioContext(); this.out = ac.createGain(); this.out.gain.value = 0; this.out.connect(ac.destination)
      const n = ac.sampleRate * 6, b = this.noise = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); let l = 0
      for (let i = 0; i < n; i++) { l = (l + .02 * (Math.random() * 2 - 1)) / 1.02; d[i] = l * 3.5 } for (let i = 0; i < 4000; i++) { const k = i / 4000; d[i] = d[i] * k + d[n - 4000 + i] * (1 - k) }
      const bed = (type, f, q, g) => { const s = ac.createBufferSource(); s.buffer = b; s.loop = true; s.loopEnd = 6 - 4000 / ac.sampleRate; const F = ac.createBiquadFilter(); F.type = type; F.frequency.value = f; F.Q.value = q; const G = ac.createGain(); G.gain.value = g; s.connect(F).connect(G).connect(this.out); s.start(); return G }
      bed('lowpass', 190, .4, .22); bed('bandpass', 900, .5, .10); this.fire = bed('bandpass', 420, .4, 0)
      const h = ac.createOscillator(), hg = ac.createGain(); h.frequency.value = 60; hg.gain.value = .010; h.connect(hg).connect(this.out); h.start()
    }
    this.ac.resume(); this.on = true; this.volume(this.level)
  }
  volume(v) { this.level = v; this.out?.gain.setTargetAtTime(this.on ? v : 0, this.ac.currentTime, .25) }
  stop() { this.on = false; this.volume(this.level) }
  /** One short tone: frequency glides from f0 to f1. */
  tone(f0, f1, len, gain, pan = 0) { if (!this.on) return; const { ac } = this, t = ac.currentTime + Math.random() * .02, o = ac.createOscillator(), g = ac.createGain(), p = ac.createStereoPanner(); p.pan.value = pan; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + .004); g.gain.exponentialRampToValueAtTime(1e-4, t + len); o.connect(g).connect(p).connect(this.out); o.start(t); o.stop(t + len + .02) }
  hiss(f, len, gain, q = 1) { if (!this.on) return; const { ac } = this, t = ac.currentTime, s = ac.createBufferSource(), F = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = this.noise; F.type = 'bandpass'; F.frequency.value = f; F.Q.value = q; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(1e-4, t + len); s.connect(F).connect(g).connect(this.out); s.start(t, Math.random() * 5, len + .05) }
  blip() { this.tone(260, 620, .06, .09, Math.random() - .5); this.hiss(1800, .03, .5) }
  tap() { this.tone(210, 120, .13, .35); this.hiss(700, .05, 2) }
  sprinkle() { for (let i = 0; i < 7; i++) setTimeout(() => this.hiss(3800 + Math.random() * 2500, .03, 1.6, 3), i * 34 + Math.random() * 30) }
  update(dt, { rate, columns, room, lamps }) {
    if (!this.on) return
    if (columns && Math.random() < dt * (2 + 22 * rate) * Math.min(1, columns / 2)) { const f = 380 + Math.random() ** 2 * 1500; this.tone(f, f * (1.25 + .5 * Math.random()), .03 + .05 * Math.random(), .012 + .03 * Math.random(), Math.random() * 1.2 - .6) }
    this.fire.gain.setTargetAtTime(room === 'cabin' ? .28 * Math.min(1, lamps) : 0, this.ac.currentTime, .5)
    if (room === 'cabin' && Math.random() < dt * 4 * lamps) this.hiss(1500 + Math.random() * 3000, .01 + .02 * Math.random(), 1 + Math.random() * 3, 2)
    if (room === 'library') { this.clock = (this.clock || 0) + dt; if (this.clock > 1) { this.clock -= 1; this.tick = !this.tick; this.hiss(this.tick ? 2600 : 2100, .02, .55, 6) } }
  }
}
