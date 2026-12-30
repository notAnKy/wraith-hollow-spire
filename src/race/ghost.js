import * as THREE from 'three/webgpu'
import { vec3, float, abs, dot, normalize, normalWorld, positionWorld, cameraPosition, smoothstep, step, length, fract, screenCoordinate, vec2, uniform } from 'three/tsl'
import { WraithModel } from '../hero/wraith.js'
import { groundBelow } from '../move/swing.js'

// The ghost: your best run, flown again beside you. Twenty times a second a run writes down where he
// is and what he's doing; playing it back drives a second Wraith through the same animation system,
// so the ghost swings, somersaults and rolls exactly as you did.

const RATE = 20
const MAX = RATE * 240 // four minutes; longer runs keep their time but leave no ghost
const STATES = ['ground', 'air', 'glide', 'grapple', 'wall']
const TRICKS = [null, 'frontflip', 'backflip', 'corkscrew', 'twist']
const FIELDS = 17
const _g = new THREE.Vector3()

export class Recorder {
  start() {
    this.data = []
    this.next = 0
  }

  // called every physics step with the race clock
  step(t, p) {
    if (t < this.next || this.data === null) return
    this.next += 1 / RATE
    if (this.data.length >= MAX * FIELDS) {
      this.data = null
      return
    }
    const g = p.grapple, a = g?.t.aim, w = p.wall
    const flags = (g ? 1 : 0) | (g?.mode === 'swing' ? 2 : 0) | (p.diving ? 4 : 0) | (p.perched ? 8 : 0) | (p.tucking ? 16 : 0) | (p.flaring ? 32 : 0) |
      (w?.up ? 64 : 0) | (w && w.side > 0 ? 128 : 0) | (p.rollTime > 0 ? 256 : 0) | (p.model.actor.slam > 0 ? 512 : 0)
    const i = Math.round
    this.data.push(
      i(p.pos.x * 50), i(p.pos.y * 50), i(p.pos.z * 50), i(p.vel.x * 20), i(p.vel.y * 20), i(p.vel.z * 20), i(p.heading * 500),
      Math.max(0, STATES.indexOf(p.state)), flags, i(p.bank * 200), i(p.glide.pitch * 200), p.steerX | 0, i((p.turning ?? 0) * 100),
      a ? i(a.x * 10) : 0, a ? i(a.y * 10) : 0, a ? i(a.z * 10) : 0, Math.max(0, TRICKS.indexOf(p.model.trick?.kind ?? null)),
    )
  }
}

// Flat red, cut through with a printer's screen: solid enough to chase, open enough to see past.
// Right in front of the camera the dots shrink away to nothing.
function ghostMaterial(fade) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false })
  const N = normalWorld, V = normalize(cameraPosition.sub(positionWorld))
  const edge = smoothstep(0.35, 0.75, float(1).sub(abs(dot(N, V))))
  m.colorNode = vec3(0.75, 0.02, 0.07).add(vec3(2.2, 0.35, 0.5).mul(edge))
  const near = smoothstep(2.5, 9.0, length(cameraPosition.sub(positionWorld)))
  const d = length(fract(screenCoordinate.xy.div(5)).sub(vec2(0.5)))
  m.maskNode = step(d, near.mul(fade).mul(float(0.5).add(edge.mul(0.25)))).greaterThan(0.5)
  return m
}

export class Ghost {
  constructor(scene, world, hero) {
    this.world = world
    this.fade = uniform(1)
    this.model = new WraithModel(scene, hero)
    this.mat = ghostMaterial(this.fade)
    for (const root of [this.model.root, this.model.cape.mesh]) {
      root.traverse((o) => {
        if (!o.isMesh && !o.isLine) return
        if (o.isLine) o.visible = false
        else o.material = this.mat
      })
    }
    // what the hero model reads off a player
    this.p = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), heading: 0, state: 'ground', bank: 0, glide: { pitch: 0, s: 0 }, grapple: null, wall: null, rollTime: 0 }
    this.line = { mode: 'swing', t: { aim: new THREE.Vector3() } }
    this.side = { up: false, side: 1 }
    this.data = null
    this.show(false)
  }

  show(on) {
    this.model.root.visible = this.model.cape.mesh.visible = on
    this.on = on
  }

  load(data) {
    this.data = data && data.length >= FIELDS * 2 ? data : null
  }

  start() {
    this.trick = 0
    this.fade.value = 1
    this.model.cape.fresh = true
    this.model.trick = null
    this.show(!!this.data)
  }

  // t: the race clock
  update(dt, t) {
    if (!this.on || !this.data) return
    const D = this.data, n = D.length / FIELDS
    const f = Math.min(n - 1.0001, Math.max(0, t * RATE)), k = Math.floor(f), u = f - k
    const a = k * FIELDS, b = a + FIELDS, p = this.p
    // past the finish he runs on for a moment and dissolves
    const over = t - (n - 1) / RATE
    this.fade.value = over > 0 ? Math.max(0, 1 - over * 1.6) : 1
    if (this.fade.value === 0) return this.show(false)
    // a curve through the samples that respects the speed at each: smooth at any frame rate
    const u2 = u * u, u3 = u2 * u, h = 1 / RATE
    for (const [i, c] of ['x', 'y', 'z'].entries()) {
      const p0 = D[a + i] / 50, p1 = D[b + i] / 50, v0 = D[a + 3 + i] / 20, v1 = D[b + 3 + i] / 20
      p.pos[c] = Math.abs(p1 - p0) > 6 ? p1 : (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * h * v0 + (3 * u2 - 2 * u3) * p1 + (u3 - u2) * h * v1
      p.vel[c] = v0 + (v1 - v0) * u
    }
    const h0 = D[a + 6] / 500, h1 = D[b + 6] / 500
    p.heading = h0 + Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0)) * u
    p.state = STATES[D[a + 7]]
    const fl = D[a + 8]
    p.diving = !!(fl & 4)
    p.perched = !!(fl & 8)
    p.tucking = !!(fl & 16)
    p.flaring = !!(fl & 32)
    p.rollTime = fl & 256 ? 0.1 : 0
    p.bank = D[a + 9] / 200
    p.glide.pitch = D[a + 10] / 200
    p.steerX = D[a + 11]
    p.turning = D[a + 12] / 100
    this.side.up = !!(fl & 64)
    this.side.side = fl & 128 ? 1 : -1
    p.wall = p.state === 'wall' ? this.side : null
    this.line.mode = fl & 2 ? 'swing' : 'zip'
    this.line.t.aim.set(D[a + 13] / 10, D[a + 14] / 10, D[a + 15] / 10)
    p.grapple = fl & 1 ? this.line : null
    if (fl & 512 && !(this.was & 512)) this.model.slam()
    this.was = fl
    const tr = D[a + 16]
    if (tr && tr !== this.trick) this.model.startTrick(TRICKS[tr])
    this.trick = tr
    _g.copy(p.pos)
    this.model.update(dt, p, _g, _g.y - groundBelow(this.world, _g.x, _g.y + 0.3, _g.z))
  }
}
