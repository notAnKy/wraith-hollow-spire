import * as THREE from 'three/webgpu'
import { attribute, vec3, step, abs, fract, select, positionLocal, time } from 'three/tsl'
import { carGeometry, carSurface, CAR_SIZE } from '../render/traffic.js'
import { StreetPath } from './path.js'

// The getaway: a teal car with a glow under it tears through the streets with two patrol cars behind it.
// Drop on its roof three times to stop it. Each hit throws Wraith back up, high enough to find a new
// grip, and frightens the driver into a burst of speed.

export const CHASE = {
  hits: 3,
  time: 90, // seconds before it gets away
  near: 22.5, // m/s with him close by
  far: 8, // and when he has fallen well behind: it never simply vanishes
  corner: 16,
  burst: 33, // after a hit
  burstTime: 1.5,
  up: 19, // how hard the roof throws him back up
  pull: 26, // m/s²: how strongly a fall is drawn onto the roof, times the assist setting
}

const [HL, HW, ROOF] = CAR_SIZE.sedan
const G = 24 // about what he falls with
const _q = new THREE.Quaternion()
const _e = new THREE.Euler(0, 0, 0, 'YXZ')
const _m = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _one = new THREE.Vector3(1, 1, 1)
const spot = () => ({ x: 0, z: 0, dx: 0, dz: 1, turn: 0 })
const lerp = (a, b, k) => a + (b - a) * Math.min(1, Math.max(0, k))

export class Chase {
  constructor(scene) {
    const teal = vec3(0.06, 1.7, 1.35)
    const paint = new THREE.MeshStandardNodeMaterial()
    carSurface(paint, vec3(0.03, 0.4, 0.36), vec3(7.0, 6.4, 5.4), teal, vec3(0.1, 3.0, 2.4))
    this.car = new THREE.Mesh(carGeometry({ glow: true }), paint)

    const white = new THREE.MeshStandardNodeMaterial()
    const doors = step(abs(positionLocal.z.add(0.2)), 1.05)
    carSurface(white, select(doors.greaterThan(0.5), vec3(0.62, 0.62, 0.64), vec3(0.035, 0.04, 0.07)), vec3(7.0, 6.4, 5.4), vec3(0))
    const part = attribute('part', 'float'), is = (v) => step(abs(part.sub(v)), 0.5)
    const flash = step(0.5, fract(time.mul(2.1)))
    white.emissiveNode = white.emissiveNode.add(vec3(0.3, 0.9, 6.0).mul(is(9)).mul(flash)).add(vec3(5.0, 2.6, 0.3).mul(is(10)).mul(flash.oneMinus()))
    this.patrol = new THREE.InstancedMesh(carGeometry({ patrol: true }), white, 2)
    this.patrol.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    for (const mesh of [this.car, this.patrol]) {
      mesh.frustumCulled = false
      mesh.visible = false
      scene.add(mesh)
    }
    this.here = spot()
    this.ahead = spot()
    this.seen = [spot(), spot(), spot()] // the car and the patrols, as drawn
    this.nose = spot()
    this.pos = new THREE.Vector3()
    this.vel = new THREE.Vector3()
    this.tail = new THREE.Vector3() // where the ribbon starts
    this.box = { min: [0, 0, 0], max: [0, 0, 0], kind: 'car', vx: 0, vz: 0 }
    this.roll = 0
  }

  // waiting at the crossing, engine running
  place(k, l, toward, random) {
    this.path = new StreetPath(k, l, toward, random)
    this.s = this.was = 0
    this.v = 0
    this.hits = 0
    this.cool = 0
    this.fright = 0
    this.state = 'wait' // wait, run, stopped, gone
    this.back = [-95, -112]
    this.car.visible = true
    this.patrol.visible = false
    this.path.at(0, this.here)
    this.pos.set(this.here.x, 1, this.here.z)
  }

  go() {
    this.state = 'run'
    this.v = 8
    this.patrol.visible = true
  }

  get goal() {
    return CHASE.hits
  }
  get done() {
    return this.hits
  }

  // one physics step. Returns 'hit' or 'won' when something happened
  step(dt, player) {
    const c = CHASE, at = this.here
    this.was = this.s
    this.cool -= dt
    this.fright -= dt
    if (this.state === 'run' || this.state === 'gone') {
      const d = Math.hypot(player.pos.x - this.pos.x, player.pos.z - this.pos.z) + Math.abs(player.pos.y) * 0.25
      let want = this.state === 'gone' ? 38 : d < 30 ? c.near : d < 75 ? lerp(c.near, 15, (d - 30) / 45) : lerp(15, c.far, (d - 75) / 45)
      if (this.fright > 0) want = c.burst
      this.path.at(this.s + this.v * 0.6, this.ahead)
      if (at.turn || this.ahead.turn) want = Math.min(want, c.corner)
      this.v += Math.max(-26 * dt, Math.min((this.fright > 0 ? 34 : 11) * dt, want - this.v))
    } else if (this.state === 'stopped') this.v = Math.max(0, this.v - 24 * dt)
    this.s += this.v * dt
    this.path.at(this.s, at)
    this.pos.set(at.x, 1, at.z)
    this.vel.set(at.dx * this.v, 0, at.dz * this.v)
    if (this.state === 'run' || this.state === 'gone' || this.state === 'stopped') {
      for (let i = 0; i < 2; i++) {
        const gap = this.s - this.back[i] - (this.state === 'stopped' ? 8.5 : 13) * (i + 1)
        this.back[i] += Math.max(0, Math.min(34, gap * 1.6)) * dt
      }
    }
    if (this.state !== 'run') return null
    this.draw(dt, player)
    if (this.cool > 0) return null
    // did he come down on it?
    const rx = player.pos.x - at.x, rz = player.pos.z - at.z, h = player.pos.y - ROOF
    if (Math.abs(rx * at.dx + rz * at.dz) > HL + 1.2 || Math.abs(rx * at.dz - rz * at.dx) > HW + 1.1 || h > 1.1 || h < -ROOF - 0.5) return null
    this.hits++
    this.cool = 0.9
    const last = this.hits >= c.hits
    const carry = last ? this.v * 0.5 : this.v + 5
    player.strike(at.dx * carry, last ? 13 : c.up, at.dz * carry, this.hits)
    if (!last) {
      this.fright = c.burstTime
      return 'hit'
    }
    this.state = 'stopped'
    return 'won'
  }

  // While he falls toward the street near the car, work out where he'd come down and where the car
  // will be by then, and bring the two together.
  draw(dt, player) {
    const k = player.assist ?? 1, h = player.pos.y - ROOF
    if (k <= 0 || player.state !== 'air' || player.vel.y > 1 || h < 0.3 || h > 42) return
    const vy = player.vel.y, t = (vy + Math.sqrt(vy * vy + 2 * G * h)) / G
    this.path.at(this.s + this.v * t, this.ahead)
    const mx = this.ahead.x - player.pos.x - player.vel.x * t, mz = this.ahead.z - player.pos.z - player.vel.z * t
    const off = Math.hypot(mx, mz)
    if (off < 0.2 || off > 7 + h * 0.6) return
    const a = (Math.min(CHASE.pull, (1.8 * off) / (t * t + 0.01)) * k * dt) / off
    player.vel.x += mx * a
    player.vel.z += mz * a
  }

  escape() {
    this.state = 'gone'
  }

  hide() {
    this.car.visible = this.patrol.visible = false
    this.state = 'off'
  }

  // every frame: draw them between two steps, tell the traffic, lend the stopped car a solid box
  update(dt, alpha, now, guests) {
    if (this.state === 'off') return
    const s = this.was + (this.s - this.was) * alpha
    this.pose(s, this.seen[0], this.car.position, this.car.quaternion, dt, this.v)
    this.car.position.y = this.v > 2 ? Math.abs(Math.sin(now * 17)) * 0.03 : Math.sin(now * 40) * 0.006 + 0.006
    this.tail.set(this.car.position.x - this.seen[0].dx * HL, 0.75, this.car.position.z - this.seen[0].dz * HL)
    guests.avoid.push(this.seen[0])
    if (this.patrol.visible) {
      for (let i = 0; i < 2; i++) {
        this.pose(this.back[i], this.seen[i + 1], _p, _q, 0, 20)
        this.patrol.setMatrixAt(i, _m.compose(_p, _q, _one))
        guests.avoid.push(this.seen[i + 1])
      }
      this.patrol.instanceMatrix.needsUpdate = true
    }
    if (this.state === 'stopped' && this.v < 1) {
      const a = this.seen[0], ex = Math.abs(a.dx) * HL + Math.abs(a.dz) * HW, ez = Math.abs(a.dz) * HL + Math.abs(a.dx) * HW
      this.box.min[0] = a.x - ex
      this.box.min[2] = a.z - ez
      this.box.max[0] = a.x + ex
      this.box.max[1] = ROOF
      this.box.max[2] = a.z + ez
      guests.boxes.push(this.box)
    }
  }

  // the nose looks a little further along the road than the car is, so it slides through corners
  pose(s, at, pos, quat, dt, v) {
    this.path.at(s, at)
    this.path.at(s + 2.2, this.nose)
    pos.set(at.x, 0, at.z)
    if (dt) this.roll += (at.turn * Math.min(0.09, v * 0.005) - this.roll) * (1 - Math.exp(-7 * dt))
    _e.set(0, Math.atan2(this.nose.dx, this.nose.dz), dt ? this.roll : 0)
    quat.setFromEuler(_e)
  }
}
