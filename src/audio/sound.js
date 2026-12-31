// Every sound in Hollow Spire, made in code with Web Audio: no sound files.
// What makes it sound physical rather than synthetic:
//  - the rope is a real plucked-string model (a noise burst ringing in a tuned feedback delay), so the
//    catch is a deep taut twang, the release a lighter snap;
//  - impacts are sine thumps through soft saturation (weight, not volume);
//  - everything sits in a short city reverb instead of being bone dry;
//  - wind and the city are a quiet, dark bed underneath, never on top.
// Starts on the first click or key press (browsers require it).

import { Music, makeSamples } from './music.js'

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

export class Sound {
  constructor() {
    this.ctx = null
    this.volume = 0.8
    this.muted = false
    this.rain = false
    this.hornIn = 14
    this.sirenIn = 70
    this.quarry = null // { kind, near 0..1, speed }
    this.music = null
    this.musicVolume = 0.5
    this.band = null // the instruments, worked out while the game loads
  }

  // a tenth of a second of work: done behind the loading bar
  prepare() {
    if (window.AudioContext || window.webkitAudioContext) this.band = makeSamples()
  }

  start() {
    if (this.ctx) {
      if (this.ctx.state !== 'running') this.ctx.resume() // iPhones also say 'interrupted'
      return
    }
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    const ctx = (this.ctx = new AC())
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -18
    comp.knee.value = 12
    comp.ratio.value = 3
    this.master = ctx.createGain()
    this.master.connect(comp).connect(ctx.destination)
    this.applyVolume()
    // a short, dark city reverb: every sound sends a little into it
    this.verb = ctx.createConvolver()
    this.verb.buffer = this.impulse(1.3, 2.6)
    const verbOut = ctx.createGain()
    verbOut.gain.value = 0.5
    this.verb.connect(verbOut).connect(this.master)
    this.sfx = this.bus(0.85, 0.16)
    this.amb = this.bus(0.3, 0.35)
    // soft saturation for thumps: a tanh curve
    this.sat = ctx.createWaveShaper()
    const curve = new Float32Array(1024)
    for (let i = 0; i < 1024; i++) curve[i] = Math.tanh((i / 511.5 - 1) * 2.2)
    this.sat.curve = curve
    this.sat.connect(this.sfx)
    // noise: white, and brown (deep, rumbling)
    const n = ctx.sampleRate * 2
    this.white = ctx.createBuffer(1, n, ctx.sampleRate)
    this.brown = ctx.createBuffer(1, n, ctx.sampleRate)
    const w = this.white.getChannelData(0), b = this.brown.getChannelData(0)
    let last = 0
    for (let i = 0; i < n; i++) {
      w[i] = Math.random() * 2 - 1
      last = (last + 0.02 * w[i]) / 1.02
      b[i] = last * 3.5
    }
    // wind: brown noise through a lowpass, a soft rush that only builds at real speed
    this.wind = this.loop(this.brown, 'lowpass', 250, 0.4, this.sfx)
    // the city: a faint low hum and distant traffic; quieter the higher Wraith climbs
    this.hum = this.loop(this.brown, 'lowpass', 160, 0.5, this.amb)
    this.traffic = this.loop(this.brown, 'bandpass', 380, 0.5, this.amb)
    // whatever is being chased (src/city): an engine down in the street, or four small rotors
    this.motor = this.loop(this.brown, 'lowpass', 170, 1.2, this.sfx)
    this.rotors = this.loop(this.white, 'bandpass', 520, 3.5, this.sfx)
    this.rainL = this.loop(this.white, 'highpass', 2200, 0.4, this.amb)
    this.music = new Music(ctx, this.band ?? makeSamples(), this.master, this.verb)
    this.music.volume = this.musicVolume
    this.band = null
  }

  // stereo noise with an exponential tail: a small room the size of a street canyon
  impulse(seconds, decay) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * seconds)
    const buf = ctx.createBuffer(2, len, ctx.sampleRate)
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c)
      for (let i = 0; i < len; i++) {
        const t = i / len
        // darker as it decays
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (i < 60 ? i / 60 : 1)
      }
    }
    return buf
  }

  bus(level, send) {
    const g = this.ctx.createGain()
    g.gain.value = level
    g.connect(this.master)
    const s = this.ctx.createGain()
    s.gain.value = send
    g.connect(s).connect(this.verb)
    return g
  }

  loop(buffer, type, freq, q, out) {
    const ctx = this.ctx
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.value = freq
    filter.Q.value = q
    const gain = ctx.createGain()
    gain.gain.value = 0
    src.connect(filter).connect(gain).connect(out)
    src.start(0, Math.random() * 1.5)
    return { src, filter, gain }
  }

  applyVolume() {
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume * 0.75
  }
  setVolume(v) {
    this.volume = clamp(v, 0, 1)
    this.applyVolume()
  }
  setMusic(v) {
    this.musicVolume = clamp(v, 0, 1)
    if (this.music) this.music.volume = this.musicVolume
  }
  toggleMute() {
    this.muted = !this.muted
    this.applyVolume()
    return this.muted
  }
  setRain(on) {
    this.rain = on
  }

  // ---- voices ----
  env(g, t, peak, attack, dur) {
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(peak, t + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  }

  // filtered noise with a sweep
  noise({ dur = 0.2, type = 'bandpass', f0 = 1000, f1 = f0, q = 1, gain = 0.3, attack = 0.005, out, pan = 0, delay = 0, brown = false }) {
    if (!this.ctx) return
    const ctx = this.ctx, t = ctx.currentTime + delay
    const src = ctx.createBufferSource()
    src.buffer = brown ? this.brown : this.white
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.Q.value = q
    filter.frequency.setValueAtTime(f0, t)
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur)
    const g = ctx.createGain()
    this.env(g, t, gain, attack, dur)
    this.route(src.connect(filter).connect(g), pan, out)
    src.start(t, Math.random() * 1.5)
    src.stop(t + dur + 0.05)
  }

  // a sine thump through soft saturation: weight without harshness
  thump({ f0 = 120, f1 = 45, dur = 0.2, gain = 0.5, delay = 0 }) {
    if (!this.ctx) return
    const ctx = this.ctx, t = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    osc.frequency.setValueAtTime(f0, t)
    osc.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.8)
    const g = ctx.createGain()
    this.env(g, t, gain, 0.004, dur)
    osc.connect(g).connect(this.sat)
    osc.start(t)
    osc.stop(t + dur + 0.05)
  }

  tone({ dur = 0.2, type = 'sine', f0 = 440, f1 = f0, gain = 0.2, attack = 0.004, out, delay = 0, pan = 0 }) {
    if (!this.ctx) return
    const ctx = this.ctx, t = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(f0, t)
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur)
    const g = ctx.createGain()
    this.env(g, t, gain, attack, dur)
    this.route(osc.connect(g), pan, out)
    osc.start(t)
    osc.stop(t + dur + 0.05)
  }

  // A plucked string (Karplus-Strong): a click of noise ringing in a delay tuned to the pitch, losing
  // its top end each pass. This is the rope: low and long for the catch, high and short for a snap.
  pluck({ freq = 90, dur = 0.6, gain = 0.4, ring = 0.93, bright = 2200, delay = 0, bend = 1 }) {
    if (!this.ctx) return
    const ctx = this.ctx, t = ctx.currentTime + delay
    const src = ctx.createBufferSource()
    src.buffer = this.white
    const hit = ctx.createGain()
    hit.gain.setValueAtTime(1, t)
    hit.gain.exponentialRampToValueAtTime(0.0001, t + 0.012)
    const d = ctx.createDelay(0.1)
    d.delayTime.setValueAtTime(1 / freq, t)
    // the line tightens: pitch rises a little as it takes the load
    d.delayTime.exponentialRampToValueAtTime(1 / (freq * bend), t + Math.min(0.25, dur * 0.5))
    const fb = ctx.createGain()
    fb.gain.value = ring
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = bright
    const out = ctx.createGain()
    this.env(out, t, gain, 0.003, dur)
    src.connect(hit).connect(d)
    d.connect(lp).connect(fb).connect(d)
    lp.connect(out).connect(this.sfx)
    src.start(t, Math.random())
    src.stop(t + 0.03)
    setTimeout(() => {
      for (const node of [d, lp, fb, out]) node.disconnect()
    }, (delay + dur + 0.3) * 1000)
  }

  route(node, pan, out) {
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner()
      p.pan.value = pan
      node = node.connect(p)
    }
    node.connect(out ?? this.sfx)
  }

  // ---- what Wraith does ----
  play(type, v = 0) {
    if (!this.ctx) return
    switch (type) {
      case 'fire':
        // the line leaving the launcher: a dry click and a quick soft hiss
        this.noise({ dur: 0.014, type: 'highpass', f0: 3000, gain: 0.1 })
        this.noise({ dur: 0.14, f0: 2600, f1: 1200, q: 1.8, gain: 0.04, attack: 0.008, delay: 0.008 })
        break
      case 'catch':
        // it bites: a short, tight mechanical tchk and a low thunk. No tone, nothing that rings.
        this.noise({ dur: 0.035, type: 'bandpass', f0: 2400, f1: 1400, q: 1.6, gain: 0.09 })
        this.thump({ f0: 85, f1: 45, dur: 0.15, gain: 0.3 })
        break
      case 'release':
        // the line lets go: a soft snap and a short rush of air
        this.noise({ dur: 0.03, type: 'bandpass', f0: 2000, f1: 1200, q: 1.4, gain: 0.05 })
        this.noise({ dur: 0.28, type: 'lowpass', f0: 400, f1: 1100 + 500 * v, gain: 0.05 + 0.03 * v, attack: 0.05, brown: true })
        break
      case 'perfect':
        this.noise({ dur: 0.03, type: 'bandpass', f0: 2200, f1: 1300, q: 1.4, gain: 0.06 })
        this.noise({ dur: 0.36, type: 'lowpass', f0: 500, f1: 1700, gain: 0.09, attack: 0.05, brown: true })
        this.tone({ dur: 0.6, f0: 880, gain: 0.03, attack: 0.008, delay: 0.03 })
        this.tone({ dur: 0.7, f0: 1318, gain: 0.025, attack: 0.008, delay: 0.09 })
        break
      case 'launch':
        this.thump({ f0: 130, f1: 58, dur: 0.16, gain: 0.25 })
        this.noise({ dur: 0.36, type: 'lowpass', f0: 400, f1: 1400, gain: 0.08, attack: 0.04, brown: true })
        break
      case 'boost':
        this.thump({ f0: 80, f1: 38, dur: 0.4, gain: 0.45 })
        this.noise({ dur: 0.5, type: 'lowpass', f0: 300, f1: 1800, gain: 0.16, attack: 0.03, brown: true })
        break
      case 'noboost':
        this.tone({ dur: 0.1, type: 'triangle', f0: 220, f1: 180, gain: 0.04 })
        break
      case 'wings': // the blades unfold: two quick fabric snaps
        this.noise({ dur: 0.09, type: 'bandpass', f0: 900, f1: 500, q: 1.2, gain: 0.2 })
        this.noise({ dur: 0.11, type: 'bandpass', f0: 800, f1: 420, q: 1.2, gain: 0.16, delay: 0.07 })
        this.thump({ f0: 160, f1: 90, dur: 0.08, gain: 0.12 })
        break
      case 'fold':
        this.noise({ dur: 0.1, type: 'bandpass', f0: 600, f1: 1000, q: 1.2, gain: 0.1 })
        break
      case 'land': {
        const k = clamp(v / 20, 0.15, 1)
        this.thump({ f0: 110, f1: 40, dur: 0.22, gain: 0.55 * k })
        this.noise({ dur: 0.1, type: 'lowpass', f0: 900, f1: 250, gain: 0.12 * k, brown: true })
        break
      }
      case 'slam': // a deep drop stuck dead: one low blow, grit after it
        this.thump({ f0: 95, f1: 30, dur: 0.45, gain: 0.75 })
        this.noise({ dur: 0.35, type: 'lowpass', f0: 700, f1: 160, gain: 0.16, brown: true })
        this.noise({ dur: 0.5, type: 'bandpass', f0: 1500, f1: 500, q: 0.8, gain: 0.025, delay: 0.08 })
        break
      case 'hop':
        this.noise({ dur: 0.12, type: 'lowpass', f0: 500, f1: 900, gain: 0.05, attack: 0.02, brown: true })
        break
      case 'wall':
        this.thump({ f0: 120, f1: 60, dur: 0.1, gain: 0.25 })
        break
      case 'wallkick':
        this.thump({ f0: 135, f1: 55, dur: 0.16, gain: 0.32 })
        this.noise({ dur: 0.25, type: 'lowpass', f0: 400, f1: 1200, gain: 0.07, attack: 0.03, brown: true })
        break
      case 'roll':
        this.thump({ f0: 100, f1: 42, dur: 0.22, gain: 0.45 })
        this.noise({ dur: 0.4, type: 'bandpass', f0: 700, f1: 300, q: 0.7, gain: 0.07, attack: 0.03 })
        break
      case 'bounce':
      case 'bonk': {
        const k = clamp(v / 50, 0.3, 1)
        this.thump({ f0: 130, f1: 48, dur: 0.24, gain: 0.55 * k })
        this.noise({ dur: 0.08, type: 'lowpass', f0: 2000, f1: 400, gain: 0.12 * k })
        break
      }
      case 'flip':
        this.noise({ dur: 0.3, type: 'lowpass', f0: 400, f1: 1300, gain: 0.08, attack: 0.06, brown: true })
        break
      case 'count': // a knuckle on wood
        this.thump({ f0: 190, f1: 120, dur: 0.12, gain: 0.3 })
        this.noise({ dur: 0.03, type: 'bandpass', f0: 1500, f1: 900, q: 1.4, gain: 0.05 })
        break
      case 'go':
        this.thump({ f0: 110, f1: 42, dur: 0.4, gain: 0.5 })
        this.noise({ dur: 0.45, type: 'lowpass', f0: 400, f1: 1800, gain: 0.12, attack: 0.03, brown: true })
        break
      case 'gate': { // air through the ring and one soft bell, climbing a scale along the race
        const f = 392 * 2 ** ([0, 2, 4, 7, 9, 12][Math.round(v * 5)] / 12)
        this.noise({ dur: 0.3, type: 'lowpass', f0: 500, f1: 1600, gain: 0.07, attack: 0.03, brown: true })
        this.tone({ dur: 0.7, f0: f, gain: 0.035, attack: 0.006 })
        this.tone({ dur: 0.4, f0: f * 2, gain: 0.012, attack: 0.006 })
        break
      }
      case 'finish':
        this.thump({ f0: 90, f1: 34, dur: 0.5, gain: 0.55 })
        ;[392, 494, 587, 784].forEach((f, i) => this.tone({ dur: 1.1, f0: f, gain: 0.03, attack: 0.01, delay: i * 0.07 }))
        break
      case 'signal': // far off and low, then two soft bells
        this.thump({ f0: 62, f1: 40, dur: 0.9, gain: 0.3 })
        this.noise({ dur: 1.4, type: 'lowpass', f0: 240, f1: 620, gain: 0.07, attack: 0.5, brown: true })
        ;[294, 440].forEach((f, i) => this.tone({ dur: 1.6, f0: f, gain: 0.022, attack: 0.02, delay: 0.25 + i * 0.22 }))
        break
      case 'strike': // boots on a car roof: a dull metal boom, glass and grit
        this.thump({ f0: 150, f1: 46, dur: 0.32, gain: 0.7 })
        this.thump({ f0: 240, f1: 170, dur: 0.12, gain: 0.16 })
        this.noise({ dur: 0.16, type: 'lowpass', f0: 1900, f1: 300, gain: 0.16, brown: true })
        this.noise({ dur: 0.3, type: 'bandpass', f0: 3400, f1: 2200, q: 0.9, gain: 0.02, delay: 0.03 })
        break
      case 'screech': // tyres, short and breathy
        this.noise({ dur: 0.7, type: 'bandpass', f0: 950, f1: 620, q: 3, gain: 0.05 * v, attack: 0.06 })
        break
      case 'dodge':
        this.noise({ dur: 0.32, type: 'bandpass', f0: 500, f1: 1500, q: 1.4, gain: 0.09, attack: 0.03 })
        break
      case 'page': // a sheet snatched out of the air, and one soft bell
        this.noise({ dur: 0.09, type: 'bandpass', f0: 2600, f1: 1500, q: 0.9, gain: 0.05, attack: 0.01 })
        this.noise({ dur: 0.16, type: 'bandpass', f0: 1700, f1: 3000, q: 0.9, gain: 0.045, attack: 0.03, delay: 0.08 })
        this.tone({ dur: 0.9, f0: 587, gain: 0.028, attack: 0.008, delay: 0.1 })
        break
      case 'rustle': // paper turning in the wind close by
        for (let i = 0; i < 3; i++) this.noise({ dur: 0.07 + Math.random() * 0.05, type: 'bandpass', f0: 1700 + Math.random() * 900, f1: 2300, q: 0.8, gain: 0.016 * v, attack: 0.02, delay: i * 0.09 })
        break
      case 'unlock':
        this.thump({ f0: 84, f1: 40, dur: 0.4, gain: 0.35 })
        ;[440, 587, 740, 880].forEach((f, i) => this.tone({ dur: 1.4, f0: f, gain: 0.024, attack: 0.012, delay: 0.12 + i * 0.09 }))
        break
      case 'lost':
        ;[330, 262].forEach((f, i) => this.tone({ dur: 0.5, type: 'triangle', f0: f, gain: 0.022, attack: 0.02, delay: i * 0.16 }))
        break
      case 'splash':
        this.thump({ f0: 70, f1: 35, dur: 0.3, gain: 0.3 })
        this.noise({ dur: 0.6, type: 'lowpass', f0: 2400, f1: 300, gain: 0.18, attack: 0.01 })
        break
      case 'perch':
        this.thump({ f0: 140, f1: 70, dur: 0.1, gain: 0.2 })
        break
      case 'cancel':
        this.noise({ dur: 0.05, type: 'bandpass', f0: 1800, f1: 1200, q: 1.4, gain: 0.04 })
        break
    }
  }

  step(hard = 1) {
    this.thump({ f0: 90 + Math.random() * 25, f1: 50, dur: 0.07, gain: 0.12 * hard })
    this.noise({ dur: 0.045, type: 'lowpass', f0: 1100 + Math.random() * 500, f1: 300, gain: 0.04 * hard })
  }

  uiTick() {
    this.tone({ dur: 0.03, type: 'triangle', f0: 1200, f1: 1100, gain: 0.03 })
  }
  uiSelect() {
    this.tone({ dur: 0.05, type: 'triangle', f0: 760, f1: 700, gain: 0.04 })
    this.tone({ dur: 0.06, type: 'triangle', f0: 1140, f1: 1100, gain: 0.03, delay: 0.04 })
  }

  // ---- the quiet bed underneath, every frame ----
  update(dt, speed, altitude, inMenu) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    const set = (param, v, k = 0.12) => param.setTargetAtTime(v, t, k)
    // wind: nothing below a jog, a soft dark rush that builds only at real speed
    const s = inMenu ? 0 : clamp((speed - 15) / 60, 0, 1)
    set(this.wind.gain.gain, s * s * 0.32)
    set(this.wind.filter.frequency, 220 + 520 * s)
    // the street: a faint hum and distant traffic, fading as you climb
    const low = clamp(1 - altitude / 120, 0.15, 1)
    set(this.hum.gain.gain, 0.05 + 0.05 * low, 0.5)
    const swell = 0.5 + 0.5 * Math.sin(t * 0.31) * Math.sin(t * 0.11 + 1.7)
    set(this.traffic.gain.gain, (0.015 + 0.03 * swell) * low, 0.5)
    const q = inMenu ? null : this.quarry
    const car = q?.kind === 'chase' ? q.near : 0, drone = q?.kind === 'drone' ? q.near : 0
    set(this.motor.gain.gain, car * 0.55)
    if (car) set(this.motor.filter.frequency, 95 + q.speed * 5)
    set(this.rotors.gain.gain, drone * 0.12)
    if (drone) set(this.rotors.filter.frequency, 380 + q.speed * 9)
    set(this.rainL.gain.gain, this.rain ? 0.035 : 0, 0.6)
    // now and then a horn down on the street, and rarely a siren far off
    this.hornIn -= dt
    if (this.hornIn <= 0) {
      this.hornIn = 12 + Math.random() * 20
      if (low > 0.6 && !inMenu) this.horn()
    }
    this.sirenIn -= dt
    if (this.sirenIn <= 0) {
      this.sirenIn = 80 + Math.random() * 90
      this.siren()
    }
  }

  horn() {
    const pan = Math.random() * 1.6 - 0.8
    const f = Math.random() < 0.5 ? [392, 440] : [330, 415]
    const dur = 0.16 + Math.random() * 0.2
    for (const fr of f) this.tone({ dur, type: 'triangle', f0: fr, f1: fr * 0.99, gain: 0.012, attack: 0.01, out: this.amb, pan })
  }

  // loud: how loud at its height; long: seconds
  siren(loud = 0.012, long = 10) {
    if (!this.ctx) return
    const ctx = this.ctx, t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 0.4
    const depth = ctx.createGain()
    depth.gain.value = 160
    lfo.connect(depth).connect(osc.frequency)
    osc.frequency.value = 800
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(loud, t + long * 0.3)
    g.gain.exponentialRampToValueAtTime(0.0001, t + long)
    let node = osc.connect(g)
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner()
      p.pan.value = Math.random() * 1.4 - 0.7
      node = node.connect(p)
    }
    node.connect(this.amb)
    osc.start(t)
    lfo.start(t)
    osc.stop(t + long + 0.2)
    lfo.stop(t + long + 0.2)
  }
}
