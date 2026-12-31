import * as THREE from 'three/webgpu'
import { attribute, vec3, step, abs } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { StreetPath } from './path.js'

// The runaway: a small machine with four rotors and one teal eye that weaves between the towers.
// Touch it to catch it. Twice it slips away at the last moment; the third time it has nothing left.

export const DRONE = {
  dodges: 2,
  time: 90,
  near: 23,
  far: 7,
  slip: 15, // extra speed while it dodges
  slipTime: 1.0,
  scare: 8.5, // it dodges when he gets this close
  reach: 3.8, // how close counts as a catch
  pull: 20,
}

const _a = new THREE.Vector3()
const _d = new THREE.Vector3()
const _m = new THREE.Matrix4()
const _r = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)
const lerp = (a, b, k) => a + (b - a) * Math.min(1, Math.max(0, k))
const ARMS = [[-0.95, -0.8], [0.95, -0.8], [-0.95, 0.8], [0.95, 0.8]]

// facing +z. part: 0 dark shell, 1 the eye and lamps, 2 pale trim
function bodyGeometry() {
  const parts = []
  const tag = (g, part) => {
    g.deleteAttribute('uv')
    g.setAttribute('part', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(part), 1))
    parts.push(g.index ? g.toNonIndexed() : g)
  }
  tag(new THREE.OctahedronGeometry(1).scale(0.56, 0.3, 1.05), 0)
  tag(new THREE.BoxGeometry(0.5, 0.34, 0.9).translate(0, 0.02, -0.05), 0)
  tag(new THREE.SphereGeometry(0.21, 10, 8).translate(0, -0.02, 0.66), 1)
  tag(new THREE.TorusGeometry(0.25, 0.045, 5, 14).translate(0, -0.02, 0.62), 2)
  tag(new THREE.BoxGeometry(0.06, 0.42, 0.5).rotateX(-0.5).translate(0, 0.32, -0.72), 2)
  for (const [x, z] of ARMS) {
    const len = Math.hypot(x, z)
    tag(new THREE.BoxGeometry(0.09, 0.07, len).translate(0, 0, len / 2).rotateY(Math.atan2(x, z)), 0)
    tag(new THREE.TorusGeometry(0.52, 0.035, 5, 20).rotateX(Math.PI / 2).translate(x, 0.08, z), 1)
    tag(new THREE.CylinderGeometry(0.09, 0.07, 0.2, 7).translate(x, 0.03, z), 2)
  }
  for (const x of [-0.3, 0.3]) tag(new THREE.BoxGeometry(0.05, 0.05, 0.9).translate(x, -0.32, 0), 2)
  return mergeGeometries(parts)
}

export class Drone {
  constructor(scene) {
    const part = attribute('part', 'float'), is = (v) => step(abs(part.sub(v)), 0.5)
    const shell = new THREE.MeshStandardNodeMaterial()
    shell.colorNode = vec3(0.16, 0.15, 0.22).mul(is(0)).add(vec3(0.55, 0.55, 0.6).mul(is(2)))
    shell.emissiveNode = vec3(0.08, 1.9, 1.5).mul(is(1))
    this.body = new THREE.Mesh(bodyGeometry(), shell)
    this.blades = new THREE.InstancedMesh(new THREE.BoxGeometry(0.96, 0.02, 0.08), new THREE.MeshBasicNodeMaterial({ color: 0xb8b4c8 }), 4)
    this.blades.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    for (const mesh of [this.body, this.blades]) {
      mesh.frustumCulled = false
      mesh.visible = false
      scene.add(mesh)
    }
    this.at = { x: 0, z: 0, dx: 0, dz: 1, turn: 0 }
    this.pos = new THREE.Vector3()
    this.prev = new THREE.Vector3()
    this.vel = new THREE.Vector3()
    this.tail = new THREE.Vector3()
    this.lean = new THREE.Vector3()
    this.state = 'off'
  }

  place(k, l, toward, random) {
    this.path = new StreetPath(k, l, toward, random, { radius: 16, run: [2, 3] })
    this.random = random
    this.s = 0
    this.v = 0
    this.slips = 0
    this.fright = 0
    this.cool = 0
    this.jump = this.jumpTo = 0 // how far a dodge has thrown it up or down
    this.phase = random() * 6
    this.state = 'wait'
    this.where(this.pos)
    this.prev.copy(this.pos)
    this.vel.set(0, 0, 0)
    this.lean.set(0, 0, 0)
    this.body.visible = this.blades.visible = true
  }

  go() {
    this.state = 'run'
    this.v = 14
  }

  get goal() {
    return DRONE.dodges + 1
  }
  get done() {
    return this.state === 'caught' ? this.goal : this.slips
  }

  where(out) {
    const a = this.path.at(this.s, this.at), s = this.s
    const side = Math.sin(s * 0.06) * 2.8
    return out.set(a.x - a.dz * side, 50 + 13 * Math.sin(s * 0.021 + this.phase) + 5 * Math.sin(s * 0.055) + this.jump, a.z + a.dx * side)
  }

  // one physics step. Returns 'dodge' or 'won' when something happened
  step(dt, player) {
    const c = DRONE
    this.prev.copy(this.pos)
    this.cool -= dt
    this.fright -= dt
    if (this.state === 'run' || this.state === 'gone') {
      const d = this.pos.distanceTo(player.pos)
      let want = this.state === 'gone' ? 45 : d < 25 ? c.near - this.slips * 1.5 : d < 60 ? lerp(c.near, 15, (d - 25) / 35) : lerp(15, c.far, (d - 60) / 45)
      if (this.fright > 0) want += c.slip
      this.v += Math.max(-20 * dt, Math.min((this.fright > 0 ? 60 : 14) * dt, want - this.v))
      this.s += this.v * dt
    }
    if (this.fright <= 0) this.jumpTo *= Math.exp(-0.7 * dt)
    this.jump += (this.jumpTo - this.jump) * (1 - Math.exp(-3.2 * dt))
    this.where(this.pos)
    if (dt > 0) this.vel.subVectors(this.pos, this.prev).divideScalar(dt)
    if (this.state !== 'run') return null
    player.chest(_a)
    const d = _a.distanceTo(this.pos)
    if (this.slips < c.dodges) {
      if (d < c.scare && this.cool <= 0) {
        this.slips++
        this.fright = c.slipTime
        this.cool = 2.2
        // away from him: over his head if he comes from below, under his feet if from above
        this.jumpTo = (this.pos.y > _a.y || this.pos.y < 38 ? 1 : -1) * (9 + this.random() * 4)
        return 'dodge'
      }
    } else if (d < c.reach) {
      this.hide()
      this.state = 'caught'
      return 'won'
    }
    this.draw(dt, player, d)
    return null
  }

  // in the air close behind it, his path bends a little toward where it is going
  draw(dt, player, d) {
    const k = player.assist ?? 1
    if (k <= 0 || d > 32 || this.fright > 0 || player.state === 'ground' || player.state === 'wall') return
    const closing = _d.subVectors(player.vel, this.vel).dot(_a.subVectors(this.pos, _a).normalize())
    if (closing < 2) return
    const t = Math.min(1.4, d / closing)
    player.chest(_a)
    _d.copy(this.pos).addScaledVector(this.vel, t).sub(_a).addScaledVector(player.vel, -t)
    const off = _d.length()
    if (off < 0.3 || off > 16) return
    player.vel.addScaledVector(_d, (Math.min(DRONE.pull, off * 3) * k * dt) / off)
  }

  escape() {
    this.state = 'gone'
  }

  hide() {
    this.body.visible = this.blades.visible = false
    this.state = 'off'
  }

  update(dt, alpha, now) {
    if (!this.body.visible) return
    const b = this.body, idle = this.state === 'wait'
    b.position.lerpVectors(this.prev, this.pos, alpha)
    if (idle) b.position.y += Math.sin(now * 2.1) * 0.5
    // it leans the way it is thrown
    const k = 1 - Math.exp(-6 * dt)
    this.lean.lerp(_d.set(this.at.turn * 0.6, Math.max(-0.5, Math.min(0.5, this.vel.y * 0.03)), 0), k)
    _m.makeRotationY(Math.atan2(this.at.dx, this.at.dz)).multiply(_r.makeRotationX(Math.min(0.35, this.v * 0.012) - this.lean.y)).multiply(_r.makeRotationZ(-this.lean.x))
    b.quaternion.setFromRotationMatrix(_m)
    b.scale.setScalar(1.5)
    b.updateMatrix()
    ARMS.forEach(([x, z], i) => {
      _q.setFromAxisAngle(_up, now * (i % 2 ? 37 : -41) + i)
      this.blades.setMatrixAt(i, _m.compose(_d.set(x, 0.12, z), _q, _s.set(1, 1, 1)).premultiply(b.matrix))
    })
    this.blades.instanceMatrix.needsUpdate = true
    this.tail.copy(b.position).addScaledVector(_d.set(this.at.dx, 0, this.at.dz), -1.3)
  }
}
