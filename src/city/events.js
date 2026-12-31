import * as THREE from 'three/webgpu'
import { mulberry32 } from '../world/course.js'
import { line } from './path.js'
import { Signal } from './signal.js'
import { Chase, CHASE } from './chase.js'
import { Drone, DRONE } from './drone.js'
import { Ribbon } from './ribbon.js'

// What happens in the city while you roam. Every so often the signal lights up over a crossing with
// trouble waiting under it. Go there and it starts: a car to stop or a drone to catch, against the
// clock. Ignore it and it simply stays lit. Nothing here runs during a race.

const FIRST = 7 // seconds of play before the first signal
const PAUSE = 22 // and between two
const COME = 58 // this close, over the ground, and it begins
const KEY = 'wraith.city'

const read = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {}
  } catch {
    return {}
  }
}

export class City {
  // on: { lit(kind), start(kind), corner(near), hit(at, n), dodge(n), won({ kind, time, best, at }), lost(kind) }
  constructor(scene, world, player, on) {
    this.world = world
    this.player = player
    this.on = on
    // its own dice: the rest of the game must play out the same with or without it
    this.random = mulberry32(Date.now() & 0xffffffff)
    this.signal = new Signal(scene)
    this.kinds = { chase: new Chase(scene), drone: new Drone(scene) }
    this.ribbon = new Ribbon(scene)
    this.saved = read()
    this.enabled = true
    this.aim = new THREE.Vector3()
    this.next = 'chase'
    this.stop()
  }

  // everything put away, and a wait before the next signal
  stop(wait = FIRST) {
    this.state = 'quiet' // quiet, lit, run, over
    this.wait = wait
    this.thing = null
    this.signal.out(true)
    this.ribbon.hide()
    for (const k in this.kinds) this.kinds[k].hide()
    this.world.guests.avoid.length = this.world.guests.boxes.length = 0
  }

  get running() {
    return this.state === 'run'
  }

  // what the arrow on screen points at, or null
  get target() {
    if (this.state === 'run') return this.thing.pos
    if (this.state !== 'lit') return null
    return this.aim.set(this.at.x, Math.min(130, Math.max(24, this.player.pos.y)), this.at.z)
  }

  get left() {
    return Math.max(0, this.limit - this.time)
  }

  // light the signal over a crossing a good swing away, ahead of him if possible
  light(kind = this.next, at = this.pick()) {
    this.kind = kind
    this.next = kind === 'chase' ? 'drone' : 'chase'
    this.at = { x: line(at[0]), z: line(at[1]) }
    this.thing = this.kinds[kind]
    this.thing.place(at[0], at[1], { x: this.at.x - this.player.pos.x, z: this.at.z - this.player.pos.z }, this.random)
    this.signal.light(this.at.x, this.at.z)
    this.state = 'lit'
    this.on.lit(kind)
  }

  pick() {
    const p = this.player.pos, fx = -Math.sin(this.player.heading), fz = -Math.cos(this.player.heading)
    let best = null, score = -Infinity
    for (let k = -6; k <= 5; k++) {
      for (let l = -6; l <= 5; l++) {
        const dx = line(k) - p.x, dz = line(l) - p.z, d = Math.hypot(dx, dz)
        const s = -Math.abs(d - 185) / 60 + ((dx * fx + dz * fz) / (d + 1)) * 1.2 + this.random() * 1.5
        if (d > 110 && s > score) {
          score = s
          best = [k, l]
        }
      }
    }
    return best
  }

  begin() {
    this.state = 'run'
    this.time = 0
    this.limit = (this.kind === 'chase' ? CHASE : DRONE).time
    this.signal.out()
    this.thing.go()
    this.thing.update(0, 1, 0, this.world.guests)
    this.ribbon.start(this.thing.tail)
    this.on.start(this.kind)
  }

  // one physics step
  step(dt) {
    if (!this.enabled) return
    if (this.state === 'quiet') {
      if ((this.wait -= dt) <= 0) this.light()
      return
    }
    const p = this.player
    if (this.state === 'lit' && Math.hypot(p.pos.x - this.at.x, p.pos.z - this.at.z) < COME) this.begin()
    const what = this.thing.step(dt, p)
    if (this.state === 'over') {
      // what is left of it stays until he has gone, so nothing disappears before his eyes
      this.wait -= dt
      if (this.wait <= 0 && (this.thing.state === 'off' || this.thing.state === 'caught' || this.thing.pos.distanceTo(p.pos) > 120)) this.stop(PAUSE)
      return
    }
    if (this.state !== 'run') return
    this.time += dt
    const turn = this.kind === 'chase' && this.thing.here.turn !== 0
    if (turn && !this.turning) this.on.corner(this.noise)
    this.turning = turn
    if (what === 'hit') this.on.hit(this.thing.pos, this.thing.hits)
    else if (what === 'dodge') this.on.dodge(this.thing.slips)
    else if (what === 'won') this.finish()
    else if (this.time >= this.limit) {
      this.thing.escape()
      this.ribbon.hide()
      this.state = 'over'
      this.wait = 7
      this.on.lost(this.kind)
    }
  }

  finish() {
    const old = this.saved[this.kind]
    const best = !old || this.time < old.best
    this.saved[this.kind] = { n: (old?.n ?? 0) + 1, best: best ? this.time : old.best }
    try {
      localStorage.setItem(KEY, JSON.stringify(this.saved))
    } catch {
      // storage full or blocked: it just isn't remembered
    }
    this.ribbon.hide()
    this.state = 'over'
    this.wait = 4
    this.on.won({ kind: this.kind, time: this.time, best: best && !!old, at: this.thing.pos })
  }

  // every frame, before the world. now: seconds, for things that shake and spin
  update(dt, alpha, now, camera, calm) {
    const g = this.world.guests
    g.avoid.length = g.boxes.length = 0
    this.signal.update(dt, camera, calm)
    if (!this.thing) return
    this.thing.update(dt, alpha, now, g)
    if (this.state === 'run') this.ribbon.update(camera, this.thing.tail, this.kind === 'chase' ? 0.2 : 0.13)
  }

  // how loud the thing is from here: 0 to 1
  get noise() {
    if (!this.thing || (this.state !== 'run' && this.state !== 'lit')) return 0
    const d = this.thing.pos.distanceTo(this.player.pos)
    return Math.max(0, 1 - d / 95) ** 2
  }
}
