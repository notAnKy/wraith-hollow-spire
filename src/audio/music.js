// The score: a small night-time band, written and played in code. Upright bass, brushes, vibraphone,
// plucked and bowed strings, low drums. Standing still you hear almost nothing; every instrument joins
// at its own speed, so the music is how fast he is going. In a dive the whole band drops away and only
// the wind is left; when he pulls out of it, everything lands together on the beat.
//
// The plucked and struck instruments are worked out once as samples (makeSamples), from models of a
// string, a bar and a skin. Its random numbers are its own: the game must play the same without it.

const RATE = 32000
const TEMPO = 108
const STEP = 60 / TEMPO / 4 // a sixteenth
const SWING = 0.12 // how late the off-beats fall, as part of a sixteenth
const AHEAD = 0.32 // seconds of notes kept waiting: enough to ride out a slow frame
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12)

// From which intensity each instrument is heard, where it reaches full level, and that level.
const LAYERS = {
  pad: [-1, 0.4, 0.5],
  vibes: [-1, 0.15, 0.8],
  bass: [0.1, 0.3, 0.62],
  brush: [0.26, 0.45, 0.8],
  kick: [0.4, 0.58, 0.5],
  pizz: [0.5, 0.7, 0.75],
  toms: [0.66, 0.85, 0.34],
  line: [0.76, 0.95, 0.5],
}

// Sixteen bars in D minor. Each: the bass note, then the chord above it.
const BARS = [
  [38, 57, 60, 64, 65], [38, 57, 60, 64, 65], [34, 57, 60, 62, 65], [34, 57, 60, 62, 65],
  [31, 58, 62, 65, 69], [31, 58, 62, 65, 69], [33, 55, 58, 61, 67], [33, 55, 58, 61, 64],
  [38, 57, 60, 64, 65], [36, 57, 60, 64, 65], [34, 57, 60, 62, 65], [34, 57, 60, 62, 67],
  [40, 58, 62, 64, 67], [40, 58, 62, 64, 67], [33, 55, 58, 61, 64], [33, 55, 58, 61, 67],
]
// the vibraphone: [bar, sixteenth, note, how hard]. Mostly rests.
const TUNE = [
  [0, 0, 69, 0.8], [0, 6, 72, 0.6], [0, 11, 76, 0.75], [1, 4, 74, 0.5],
  [2, 0, 72, 0.7], [2, 6, 69, 0.5], [3, 2, 77, 0.6], [3, 8, 76, 0.45],
  [4, 0, 74, 0.8], [4, 6, 70, 0.55], [5, 3, 77, 0.6],
  [6, 0, 76, 0.7], [6, 8, 73, 0.55], [7, 6, 70, 0.45],
  [8, 0, 69, 0.8], [8, 6, 72, 0.6], [8, 11, 77, 0.75], [9, 6, 76, 0.5],
  [10, 4, 74, 0.6], [11, 0, 72, 0.5], [11, 10, 81, 0.4],
  [12, 0, 79, 0.7], [12, 6, 76, 0.55], [13, 4, 74, 0.5],
  [14, 0, 73, 0.75], [14, 8, 76, 0.5], [15, 4, 70, 0.4],
]
// the bowed line over the top at full speed: [bar, note, bars it lasts]
const LINE = [[0, 74, 2], [2, 77, 1], [3, 76, 1], [4, 74, 2], [6, 73, 1], [7, 70, 1], [8, 77, 2], [10, 81, 1], [11, 79, 1], [12, 79, 1], [13, 76, 1], [14, 73, 2]]
const PLUCKS = [0, 2, 1, 3, 2, 1, 3, 2, 0, 3, 2, 1, 3, 2, 1, 2]
const ACCENT = [1, 0.4, 0.5, 0.85, 0.4, 0.5, 0.85, 0.4, 0.95, 0.4, 0.5, 0.85, 0.4, 0.5, 0.75, 0.5]

function dice(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---- the instruments, as sound ----
export function makeSamples() {
  const R = dice(1888), TAU = Math.PI * 2
  const make = (seconds, f) => {
    const out = new Float32Array(Math.floor(seconds * RATE))
    for (let i = 0; i < out.length; i++) out[i] = f(i / RATE, i)
    return out
  }
  // finish: the loudest point at 1, the last 20 ms faded to nothing
  const trim = (a) => {
    let top = 1e-6
    for (const v of a) top = Math.max(top, Math.abs(v))
    const tail = 0.02 * RATE
    for (let i = 0; i < a.length; i++) a[i] = (a[i] / top) * Math.min(1, (a.length - i) / tail)
    return a
  }
  // a string plucked a fifth of the way along: a burst of noise going round a loop that dulls it
  const string = (midi, seconds, { soft, hold, dull }) => {
    // going through the dulling filter takes time too: shorten the loop by that much, or it plays flat
    const period = RATE / hz(midi) - (1 - dull) / dull, n = Math.floor(period), part = period - n
    const loop = new Float32Array(n + 1)
    let low = 0, mean = 0
    for (let i = 0; i <= n; i++) {
      low += (R() * 2 - 1 - low) * soft
      loop[i] = low
      mean += low / (n + 1)
    }
    const comb = Math.floor(n * 0.2), first = loop.slice()
    for (let i = 0; i <= n; i++) loop[i] = first[i] - mean - 0.7 * (first[(i + n + 1 - comb) % (n + 1)] - mean)
    let at = 0, last = 0
    return make(seconds, () => {
      const a = loop[at], b = loop[(at + 1) % (n + 1)]
      const v = a + (b - a) * (1 - part) // between two samples, so it is in tune
      last += (v - last) * dull
      loop[at] = last * hold
      at = (at + 1) % (n + 1)
      return v
    })
  }
  const S = { kick: [], tom: [], tap: [], swish: [], wash: [], bass: [], pizz: [], vibes: [] }

  let ph = 0
  S.kick.push([0, trim(make(0.42, (t) => {
    ph += (46 + 62 * Math.exp(-t * 30)) / RATE
    return Math.sin(TAU * ph) * Math.exp(-t * 8.5) * Math.min(1, t * 500) + (R() - 0.5) * 0.16 * Math.exp(-t * 240)
  }))])
  ph = 0
  let skin = 0
  S.tom.push([0, trim(make(0.7, (t) => {
    ph += (74 + 26 * Math.exp(-t * 16)) / RATE
    skin += (R() * 2 - 1 - skin) * 0.12
    return (Math.sin(TAU * ph) + 0.35 * Math.sin(TAU * ph * 1.59)) * Math.exp(-t * 6.5) * Math.min(1, t * 400) + skin * 0.7 * Math.exp(-t * 45)
  }))])
  // wire brushes: noise with the bottom and the very top taken off
  const wire = (seconds, shape, bright, body = 0) => {
    let a = 0, b = 0
    return trim(make(seconds, (t) => {
      const v = R() * 2 - 1
      a += (v - a) * bright
      b += (a - b) * 0.16
      return (a - b) * shape(t) + body * Math.sin(TAU * 178 * t) * Math.exp(-t * 30)
    }))
  }
  S.tap.push([0, wire(0.24, (t) => Math.min(1, t * 260) * Math.exp(-t * 21), 0.42, 0.22)])
  S.swish.push([0, wire(0.2, (t) => Math.sin(Math.PI * Math.min(1, t / 0.2)) ** 2, 0.5)])
  S.wash.push([0, wire(2.4, (t) => Math.min(1, t * 90) * Math.exp(-t * 2.1), 0.55)])

  for (let m = 28; m <= 46; m += 3) {
    const s = string(m, 1.5, { soft: 0.2, hold: 0.9965, dull: 0.42 }), f = hz(m)
    // the big wooden body under it
    S.bass.push([m, trim(s.map((v, i) => {
      const t = i / RATE
      return (v * 1.1 + 0.32 * Math.sin(TAU * f * t) * Math.exp(-t * 2.6) * Math.min(1, t * 90)) * Math.exp(-t * 1.1)
    }))])
  }
  for (let m = 55; m <= 76; m += 3) {
    let box = 0, vel = 0
    S.pizz.push([m, trim(string(m, 0.5, { soft: 0.42, hold: 0.985, dull: 0.5 }).map((v, i) => {
      // a small box ringing at 290 Hz
      vel += (v - box * 0.0032 - vel) * 0.05
      box += vel
      return (v + box * 0.05) * Math.exp((-i / RATE) * 7)
    }))])
  }
  for (let m = 68; m <= 83; m += 3) {
    const f = hz(m)
    S.vibes.push([m, trim(make(2.6, (t) => {
      const shake = 1 - 0.2 * (0.5 - 0.5 * Math.cos(TAU * 4.6 * t))
      return Math.min(1, t * 280) * shake * (Math.sin(TAU * f * t) * Math.exp(-t * 1.7) + 0.13 * Math.sin(TAU * f * 3.98 * t) * Math.exp(-t * 7) + 0.035 * Math.sin(TAU * f * 9.6 * t) * Math.exp(-t * 30))
    }))])
  }
  return S
}

export class Music {
  // out: where it is heard. verb: the city's reverb. Works on an offline context too.
  constructor(ctx, samples, out, verb) {
    this.ctx = ctx
    this.samples = {}
    for (const [name, list] of Object.entries(samples)) {
      this.samples[name] = list.map(([midi, data]) => {
        const b = ctx.createBuffer(1, data.length, RATE)
        b.copyToChannel(data, 0)
        return [midi, b]
      })
    }
    this.master = ctx.createGain()
    this.master.gain.value = 0
    // the whole band goes through this: wide open, or closed to a rumble in a dive
    this.door = ctx.createBiquadFilter()
    this.door.type = 'lowpass'
    this.door.frequency.value = 9000
    this.door.Q.value = 0.3
    this.door.connect(this.master).connect(out)
    const send = ctx.createGain()
    send.gain.value = 0.32
    this.master.connect(send).connect(verb)
    this.lanes = {}
    const pan = { vibes: 0.28, pizz: -0.3, brush: 0.15, line: -0.12, toms: 0.1 }
    for (const name of Object.keys(LAYERS)) {
      const g = ctx.createGain()
      g.gain.value = 0
      if (pan[name] && ctx.createStereoPanner) {
        const p = ctx.createStereoPanner()
        p.pan.value = pan[name]
        g.connect(p).connect(this.door)
      } else g.connect(this.door)
      this.lanes[name] = g
    }
    // bowed strings: a mellow wave, its overtones falling away fast
    const top = 14, re = new Float32Array(top), im = new Float32Array(top)
    for (let i = 1; i < top; i++) im[i] = 1 / i ** 1.7
    this.bowed = ctx.createPeriodicWave(re, im)
    this.random = dice(77)
    this.volume = 0.5
    this.heat = 0 // the intensity, 0 to 1, following the player slowly
    this.away = 0 // seconds spent in a dive
    this.n = 0 // sixteenths played
    this.next = ctx.currentTime + 0.15
    this.want = {}
  }

  // s: { speed m/s, style 0..1, dive, floor: the least intensity, menu, paused }
  update(dt, s) {
    const t = this.ctx.currentTime
    const set = (param, v, k) => param.setTargetAtTime(v, t, k)
    const goal = s.menu ? 0.04 : Math.max(s.floor ?? 0, clamp((s.speed - 3) / 33, 0, 1) * 0.92 + (s.style ?? 0) * 0.16)
    // up in a second or two, down slowly: one bad landing doesn't stop the band
    if (!s.paused) this.heat += (Math.min(1, goal) - this.heat) * (1 - Math.exp(-dt * (goal > this.heat ? 0.75 : 0.28)))
    const dive = !!s.dive && !s.menu && !s.paused
    if (dive) this.away += dt
    else {
      if (this.away > 0.7) this.land = this.heat > 0.3
      this.away = 0
    }
    set(this.door.frequency, dive ? 130 : s.paused ? 420 : 3200 + 6500 * this.heat, dive ? 0.16 : 0.07)
    set(this.master.gain, this.volume * (dive ? 0.5 : s.paused ? 0.5 : 0.85 + 0.15 * this.heat) * 0.62, dive ? 0.2 : 0.08)
    for (const [name, [from, full, level]] of Object.entries(LAYERS)) {
      let k = clamp((this.heat - from) / (full - from), 0, 1)
      if (from < 0) k = name === 'vibes' ? 1 - 0.45 * clamp((this.heat - 0.6) / 0.4, 0, 1) : 0.55 + 0.45 * clamp(this.heat / full, 0, 1)
      this.want[name] = k * level
      set(this.lanes[name].gain, k * level, 0.25)
    }
    if (this.volume <= 0) {
      this.next = Math.max(this.next, t)
      return
    }
    // after a hidden tab or a long pause: pick up from now, not from everything that was missed
    if (this.next < t - 0.05) this.next = t + 0.06
    while (this.next < t + AHEAD) {
      this.play(this.n % 256, this.next)
      this.n++
      this.next += STEP
    }
  }

  // one sixteenth
  play(n, at) {
    const R = this.random, W = this.want
    const bar = n >> 4, s = n & 15, chord = BARS[bar], after = BARS[(bar + 1) % 16]
    const on = (lane) => W[lane] > 0.015
    let t = at + (s & 1 ? STEP * SWING : 0)
    const hit = (lane, name, midi, vel, late = 0) => on(lane) && this.strike(lane, name, midi, vel * (0.86 + R() * 0.28), t + late + R() * 0.008)

    if (this.land && s % 4 === 0) {
      // out of the dive: everyone at once
      this.land = false
      this.strike('bass', 'tom', 0, 1, t)
      this.strike('bass', 'kick', 0, 1, t)
      this.strike('bass', 'wash', 0, 0.3, t)
      this.strike('bass', 'bass', chord[0], 1, t)
    }

    if (s === 0 && on('pad')) {
      // the top note goes to the bottom of the chord, unless it would rub against a neighbour there
      const low = chord[4] - 12, rubs = chord.slice(1, 4).some((m) => Math.abs(m - low) === 1)
      for (const midi of [chord[1], chord[2], chord[3], rubs ? chord[4] : low]) this.bow('pad', midi, 0.05, t, STEP * 16, 0.45)
    }
    if (s === 0) for (const [b, midi, bars] of LINE) if (b === bar && on('line')) for (const k of [0, -12]) this.bow('line', midi + k, 0.075, t, STEP * 16 * bars - 0.1, 0.16)
    for (const [b, k, midi, vel] of TUNE) if (b === bar && k === s) hit('vibes', 'vibes', midi, vel * 0.5, 0.012)

    // the bass: root, a push, the fifth, and a step toward the next bar
    const root = chord[0]
    if (s === 0) hit('bass', 'bass', root, 1)
    else if (s === 6) hit('bass', 'bass', root, 0.62)
    else if (s === 8) hit('bass', 'bass', root + 7 > 46 ? root - 5 : root + 7, 0.8)
    else if (s === 11 && bar % 2) hit('bass', 'bass', root + 12 > 47 ? root : root + 12, 0.55)
    else if (s === 14) hit('bass', 'bass', after[0] + (after[0] > root ? -1 : 1), 0.7)

    if (s % 2 === 0) hit('brush', 'swish', 0, s % 4 === 2 ? 0.34 : 0.2)
    if (s === 4 || s === 12) hit('brush', 'tap', 0, 0.75)
    else if (s === 15 && bar % 2) hit('brush', 'tap', 0, 0.25)
    else if (s === 7) hit('brush', 'tap', 0, 0.16)

    if (s === 0 || s === 10) hit('kick', 'kick', 0, s ? 0.72 : 1)
    else if (s === 7 && bar % 2) hit('kick', 'kick', 0, 0.5)

    hit('pizz', 'pizz', chord[1 + PLUCKS[(s + bar * 3) % 16]] + 0, 0.6 * ACCENT[s])
    if (s % 4 === 3 || s === 0 || s === 8 || (bar % 4 === 3 && s > 10)) hit('toms', 'tom', 0, s === 0 ? 0.9 : 0.55)
    if (n % 128 === 0) hit('toms', 'wash', 0, 0.22)
  }

  // the sample nearest in pitch, played at the right speed
  strike(lane, name, midi, vel, t) {
    const ctx = this.ctx, src = ctx.createBufferSource(), g = ctx.createGain()
    let best = this.samples[name][0]
    for (const one of this.samples[name]) if (Math.abs(one[0] - midi) < Math.abs(best[0] - midi)) best = one
    src.buffer = best[1]
    if (midi) src.playbackRate.value = 2 ** ((midi - best[0]) / 12)
    else src.playbackRate.value = 0.97 + this.random() * 0.06
    g.gain.value = vel
    src.connect(g).connect(this.lanes[lane])
    src.start(t)
  }

  // two players on one note, never quite in tune with each other
  bow(lane, midi, vel, t, long, attack) {
    const ctx = this.ctx, g = ctx.createGain(), soft = ctx.createBiquadFilter()
    soft.type = 'lowpass'
    soft.frequency.value = Math.min(2400, hz(midi) * 3.2)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(vel, t + attack)
    g.gain.setValueAtTime(vel, t + Math.max(attack, long - 0.12))
    g.gain.linearRampToValueAtTime(0, t + long + 0.4)
    soft.connect(g).connect(this.lanes[lane])
    for (const side of [-1, 1]) {
      const o = ctx.createOscillator()
      o.setPeriodicWave(this.bowed)
      o.frequency.value = hz(midi)
      const off = side * (4 + this.random() * 4)
      o.detune.setValueAtTime(off, t)
      // the vibrato, drawn by hand: a slow, uneven wander
      for (let k = 1; k * 0.19 < long; k++) o.detune.linearRampToValueAtTime(off + (k % 2 ? 1 : -1) * (3 + this.random() * 5), t + k * 0.19)
      o.connect(soft)
      o.start(t)
      o.stop(t + long + 0.45)
    }
  }
}
