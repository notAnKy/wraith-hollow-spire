import * as THREE from 'three/webgpu'
import { raycast } from '../world/collide.js'

const _fwd = new THREE.Vector3()
const _right = new THREE.Vector3()
const _pivot = new THREE.Vector3()
const _target = new THREE.Vector3()
const _back = new THREE.Vector3()
const _look = new THREE.Vector3()
const _rope = new THREE.Vector3()
const _lead = new THREE.Vector3()
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const damp = (k, dt) => 1 - Math.exp(-k * dt)

// Third-person orbit camera. Yaw 0 looks down -Z.
export class CameraRig {
  constructor(camera, world) {
    this.camera = camera
    this.world = world
    this.yaw = 0
    this.pitch = -0.22
    this.dist = 4
    this.distScale = 1 // the CAMERA DISTANCE setting
    this.fov = 70
    this.roll = 0
    this.shake = 0
    this.sens = 0.0022
    this.focus = new THREE.Vector3()
    this.snapped = false
    this.idle = 0 // seconds since the mouse last moved
    this.punchFov = 0
    this.colDist = 6
  }

  look(input, dt) {
    this.yaw -= input.mouseDX * this.sens
    this.pitch -= input.mouseDY * this.sens * (this.invertY ? -1 : 1)
    const kx = (input.isDown('ArrowLeft') ? 1 : 0) - (input.isDown('ArrowRight') ? 1 : 0)
    const ky = (input.isDown('ArrowUp') ? 1 : 0) - (input.isDown('ArrowDown') ? 1 : 0)
    this.yaw += kx * 2.4 * dt
    this.pitch += ky * 1.6 * dt
    this.pitch = clamp(this.pitch, -1.35, 1.2)
    this.idle = input.mouseDX || input.mouseDY || kx || ky ? 0 : this.idle + dt
  }

  // a brief widening of the view: a release, a boost
  punch(deg) {
    this.punchFov = Math.max(this.punchFov, deg)
  }

  forward(out) {
    const cp = Math.cos(this.pitch)
    return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp)
  }

  flatForward(out) {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw))
  }

  flatRight(out) {
    return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw))
  }

  kick(amount) {
    this.shake = Math.max(this.shake, amount)
  }

  snap() {
    this.snapped = false
  }

  follow(dt, player, pos) {
    const speed = player.vel.length()
    const flying = player.state === 'air' || player.state === 'grapple'
    // lead the hero a little along his velocity, so speed reads as going somewhere
    _lead.copy(player.vel).multiplyScalar(flying ? 0.05 : 0)
    if (_lead.length() > 2.5) _lead.setLength(2.5)
    _target.set(pos.x + _lead.x, pos.y + 1.55 + _lead.y * 0.4, pos.z + _lead.z)
    // Hands off the mouse while swinging or flying fast: the view eases round to where you're
    // heading, the way swing games carry the camera through a chain. Any mouse movement wins.
    const hs = Math.hypot(player.vel.x, player.vel.z)
    if (player.state === 'grapple' && player.grapple?.mode === 'swing' && this.idle > 0.6) {
      const arc = Math.atan2(player.vel.y, Math.max(1, hs))
      const want = clamp(arc * 0.45 - 0.16, -0.75, 0.25)
      this.pitch += (want - this.pitch) * damp(1.4, dt) * clamp((this.idle - 0.6) * 2, 0, 1)
    }
    // Dropping, hands off the mouse: the view tips down to watch the city come up at you.
    if (player.state === 'air' && player.vel.y < -9 && this.idle > 0.25) {
      const k = clamp((-player.vel.y - 9) / 18, 0, 1)
      const want = -0.35 - 0.62 * k
      if (this.pitch > want) this.pitch += (want - this.pitch) * damp(2.4, dt) * k
    }
    if (flying && hs > 12 && this.idle > 0.45) {
      const want = Math.atan2(-player.vel.x, -player.vel.z)
      const k = clamp((hs - 12) / 18, 0, 1) * clamp((this.idle - 0.45) * 2, 0, 1)
      this.yaw += wrap(want - this.yaw) * damp(1.6, dt) * k
    }
    if (!this.snapped) {
      this.focus.copy(_target)
      this.snapped = true
    } else {
      this.focus.lerp(_target, damp(16, dt))
    }

    // close, over the shoulder; only a little further back at speed
    const base = player.perched ? 3.3 : 3.8
    const wantDist = (base + clamp((speed - 8) * 0.05, 0, 1.8)) * this.distScale
    this.dist += (wantDist - this.dist) * damp(3, dt)

    // field of view: 66 at rest, up to +14 at top speed, plus a pulse on each catch (off with reduced motion)
    const wantFov = 66 + (this.reduced ? 0 : clamp((speed - 8) * 0.42, 0, 14) + this.punchFov)
    this.punchFov *= Math.exp(-4 * dt)
    this.fov += (wantFov - this.fov) * damp(6, dt)
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov
      this.camera.updateProjectionMatrix()
    }

    let wantRoll = player.state === 'glide' ? -player.bank * 0.22 : 0
    // on the line, bank into the arc: the grip's side of the screen dips toward it
    const grip = player.state === 'grapple' && player.grapple?.mode === 'swing' ? player.grapple.t.aim : null
    if (grip) {
      this.flatRight(_right)
      _rope.subVectors(grip, pos).normalize()
      wantRoll = clamp(_rope.dot(_right), -1, 1) * 0.2 * clamp(speed / 30, 0, 1)
    }
    this.roll += (wantRoll - this.roll) * damp(5, dt)

    this.forward(_fwd)
    this.flatRight(_right)
    _pivot.copy(this.focus).addScaledVector(_right, 0.7)

    _back.copy(_fwd).negate()
    // walls behind: only nearby boxes are tested; pull in fast, ease back out slowly (no popping)
    const r = this.dist + 1
    const near = this.world.query ? this.world.query(_pivot.x - r, _pivot.z - r, _pivot.x + r, _pivot.z + r) : this.world.boxes
    const hit = raycast(near, _pivot, _back, this.dist + 0.3)
    const want = hit ? Math.max(0.5, hit.t - 0.3) : this.dist
    this.colDist += (want - this.colDist) * (want < this.colDist ? damp(30, dt) : damp(3.5, dt))
    const d = Math.min(this.colDist, want < this.colDist ? want : this.colDist)

    const cam = this.camera
    cam.position.copy(_pivot).addScaledVector(_back, d)
    if (this.reduced) this.shake = 0
    if (this.shake > 0.001) {
      const s = this.shake * this.shake
      cam.position.x += (Math.random() - 0.5) * s
      cam.position.y += (Math.random() - 0.5) * s
      cam.position.z += (Math.random() - 0.5) * s
      this.shake *= Math.exp(-7 * dt)
    }
    _look.copy(_pivot).addScaledVector(_fwd, 10)
    cam.up.set(0, 1, 0)
    cam.lookAt(_look)
    cam.rotateZ(this.reduced ? 0 : this.roll)
  }
}
