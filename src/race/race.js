import * as THREE from 'three/webgpu'
import { ROUTES } from './routes.js'
import { Gates, GATE_R } from './gates.js'
import { Ghost, Recorder } from './ghost.js'

// A race: a countdown, gates to fly through in order, a clock that counts physics steps (so a slow
// computer never costs time), and the ghost of your best run. Times live in this browser.

const HOLD = 1.65 // seconds of 3, 2, 1
const REACH = GATE_R + 1.2 // a little more than the ring itself: clipping a blade counts
const BULLSEYE = 2
const WIDE = 24 // past a gate but outside the ring, up to this far to the side: a miss
const HIGH = 60 // or this far above or below
export const MISS = 2 // seconds a miss costs. You never have to turn round
const PULL = 15 // m/s²: how hard a gate draws him in over the last stretch, times the assist setting
const KEY = 'wraith.races'
export const MEDALS = ['gold', 'silver', 'bronze']

const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _d = new THREE.Vector3()
const _z = new THREE.Vector3(0, 0, 1)

const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {
    return null
  }
}
const write = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // storage full or blocked: the race still works, it just isn't remembered
  }
}

export const clock = (t) => {
  const c = Math.floor(t * 100 + 1e-6), m = Math.floor(c / 6000), s = Math.floor(c / 100) % 60
  return `${m}:${String(s).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`
}
export const medalFor = (route, t) => MEDALS[route.medals.findIndex((m) => t <= m)] ?? null

export class Race {
  // on: { count(n), go(), gate(i, n, delta, how), finish(result) }, how: 'bullseye', 'gate' or 'miss'
  constructor(scene, world, hero, player, combo, on) {
    this.player = player
    this.combo = combo
    this.on = on
    this.gates = new Gates(scene)
    this.ghost = new Ghost(scene, world, hero)
    this.recorder = new Recorder()
    this.best = read(KEY) ?? {}
    this.state = 'off' // off, count, run, done
    this.time = 0 // the clock the ghost flies by
    this.lost = 0 // seconds added for misses
    this.i = 0
    // gates stand square to the way through them: halfway between the way in and the way out
    this.paths = new Map(ROUTES.map((r) => {
      const pts = [r.start, ...r.gates].map((p) => new THREE.Vector3(...p))
      return [r.id, r.gates.map((_, k) => {
        const pos = pts[k + 1]
        _a.subVectors(pos, pts[k]).setY(0).normalize()
        if (pts[k + 2]) _a.add(_b.subVectors(pts[k + 2], pos).setY(0).normalize())
        return { pos, dir: _a.clone().normalize(), quat: new THREE.Quaternion().setFromUnitVectors(_z, _a.normalize()) }
      })]
    }))
  }

  get active() {
    return this.state !== 'off'
  }

  // what the clock shows: time flown plus what the misses cost
  get clock() {
    return this.state === 'done' ? this.splits.at(-1) : this.time + this.lost
  }

  // the gate to fly at, or null
  get target() {
    return this.state === 'run' || this.state === 'count' ? this.path[this.i].pos : null
  }

  bestOf(route) {
    const b = this.best[route.id]
    return b && b.v === route.v ? b : null
  }

  start(id) {
    const route = (this.route = ROUTES.find((r) => r.id === id) ?? ROUTES[0])
    this.path = this.paths.get(route.id)
    this.state = 'count'
    this.time = 0
    this.lost = 0
    this.missed = 0
    this.wait = HOLD
    this.beat = 4
    this.i = 0
    this.splits = []
    this.combo.reset()
    this.recorder.start()
    const first = this.path[0].pos
    this.player.place(route.start, Math.atan2(route.start[0] - first.x, route.start[2] - first.z))
    this.gates.set(this.path, 0)
    const b = this.bestOf(route)
    this.ghost.load(b ? read(`${KEY}.${route.id}`)?.data : null)
    this.ghost.start()
  }

  leave() {
    this.state = 'off'
    this.gates.hide()
    this.ghost.show(false)
  }

  // the countdown runs on frame time, before he may move
  count(dt) {
    this.wait -= dt
    const beat = Math.ceil((this.wait / HOLD) * 3)
    if (beat < this.beat && beat > 0) {
      this.beat = beat
      this.on.count(beat)
    }
    if (this.wait <= 0) {
      this.state = 'run'
      this.on.go()
    }
  }

  // one physics step
  step(dt) {
    if (this.state !== 'run') return
    const p = this.player
    this.recorder.step(this.time, p)
    this.time += dt
    const g = this.path[this.i]
    this.draw(dt, g)
    // did the last step carry him through the ring?
    p.chest(_b)
    _a.copy(_b).add(p.prev).sub(p.pos)
    const da = _d.subVectors(_a, g.pos).dot(g.dir), db = _d.subVectors(_b, g.pos).dot(g.dir)
    if (da * db > 0 || (da === 0 && db === 0)) return
    const u = da / (da - db)
    const off = _a.lerp(_b, u).distanceTo(g.pos)
    const miss = off > REACH
    if (miss && (db < 0 || Math.abs(_a.y - g.pos.y) > HIGH || Math.hypot(_a.x - g.pos.x, _a.z - g.pos.z) > WIDE)) return
    if (miss) {
      this.lost += MISS
      this.missed++
    }
    const t = this.time - dt * (1 - u) + this.lost
    this.splits.push(t)
    const best = this.bestOf(this.route)
    const last = this.i === this.path.length - 1
    const how = miss ? 'miss' : off < BULLSEYE ? 'bullseye' : 'gate'
    if (!miss) {
      this.gates.pass(g, last)
      this.combo.add(how)
    }
    this.on.gate(this.i, this.path.length, best?.splits ? t - best.splits[this.i] : null, how, _a)
    if (last) this.finish(t)
    else this.gates.set(this.path, ++this.i)
  }

  // Nudge his flight toward the middle of the ring as he closes in: worked out from where he'd cross
  // it if nothing changed.
  draw(dt, g) {
    const p = this.player, k = p.assist ?? 1
    if (k <= 0 || p.state === 'ground' || p.state === 'wall') return
    p.chest(_b)
    const ahead = -_d.subVectors(_b, g.pos).dot(g.dir), closing = p.vel.dot(g.dir)
    if (ahead < 1 || ahead > 44 || closing < 10) return
    _d.copy(_b).addScaledVector(p.vel, ahead / closing).sub(g.pos)
    _d.addScaledVector(g.dir, -_d.dot(g.dir))
    const off = _d.length()
    if (off < 1 || off > 26) return
    p.vel.addScaledVector(_d, (-Math.min(PULL, off * 2.5) * k * dt) / off)
  }

  finish(t) {
    this.state = 'done'
    this.gates.now.g.visible = false
    const route = this.route, old = this.bestOf(route)
    const record = !old || t < old.time
    const style = this.combo.score
    if (record) write(`${KEY}.${route.id}`, { data: this.recorder.data })
    this.best[route.id] = { v: route.v, time: record ? t : old.time, splits: record ? this.splits : old.splits, style: Math.max(style, old?.style ?? 0) }
    write(KEY, this.best)
    this.on.finish({ route, time: t, record, old: old?.time ?? null, medal: medalFor(route, t), style, styleRecord: style > (old?.style ?? 0), top: this.combo.top, missed: this.missed })
  }

  // every frame
  update(dt, calm) {
    this.gates.update(dt, calm)
    if (this.active) this.ghost.update(dt, this.time)
  }

  // for building every shader while loading
  showAll(on) {
    this.gates.showAll(on)
    this.ghost.show(on)
  }
}
