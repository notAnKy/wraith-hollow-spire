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
const _step = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)
const GAP = 0.3 // the camera keeps this far from every wall
const SHOULDER = 0.7
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const damp = (k, dt) => 1 - Math.exp(-k * dt)

// Third-person orbit camera. Yaw 0 looks down -Z.
// A phone held upright: open the view from top to bottom until its narrow side shows enough.
const NARROW = 0.5 // tangent of half the least width: about 53 degrees across
export const tall = (fov, aspect) => (aspect >= 1 ? fov : Math.max(fov, 2 * THREE.MathUtils.RAD2DEG * Math.atan(Math.min(1.25, NARROW / aspect))))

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
    this.padSens = 1
    this.focus = new THREE.Vector3()
    this.snapped = false
    this.idle = 0 // seconds since the mouse last moved
    this.punchFov = 0
    this.colDist = 6
    this.plunge = 0 // 0..1, how deep in a dive
    this.clock = 0
    this.shoulder = SHOULDER // metres to the right of his head
  }

  look(input, dt) {
    this.yaw -= input.mouseDX * this.sens
    this.pitch -= input.mouseDY * this.sens * (this.invertY ? -1 : 1)
    const kx = (input.isDown('ArrowLeft') ? 1 : 0) - (input.isDown('ArrowRight') ? 1 : 0)
    const ky = (input.isDown('ArrowUp') ? 1 : 0) - (input.isDown('ArrowDown') ? 1 : 0)
    this.yaw += kx * 2.4 * dt
    this.pitch += ky * 1.6 * dt
    const sx = input.lookX, sy = input.lookY
    if (sx || sy) {
      this.yaw -= sx * 3.4 * this.padSens * dt
      this.pitch -= sy * 2.3 * this.padSens * (this.invertY ? -1 : 1) * dt
    }
    this.pitch = clamp(this.pitch, -1.35, 1.2)
    this.idle = input.mouseDX || input.mouseDY || kx || ky || sx || sy ? 0 : this.idle + dt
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
    // a long plunge: the camera closes in, opens the lens and gets buffeted a little
    const plunge = player.state === 'air' ? clamp((-player.vel.y - 26) / 22, 0, 1) : 0
    this.plunge += (plunge - this.plunge) * damp(3, dt)
    this.clock += dt
    const flying = player.state === 'air' || player.state === 'grapple' || player.state === 'wall'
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
      const want = -0.35 - 0.48 * k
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
      this.focus.lerp(_target, damp(16 + speed * 0.45 + this.plunge * 45, dt)) // a fast fall must not leave the view behind
    }


    // close, over the shoulder; only a little further back at speed
    const base = player.perched ? 3.3 : 3.8
    const wantDist = (base + clamp((speed - 8) * 0.05, 0, 1.8) * (1 - this.plunge) - 1.0 * this.plunge) * this.distScale
    this.dist += (wantDist - this.dist) * damp(3, dt)

    // field of view: 66 at rest, up to +14 at top speed, plus a pulse on each catch (off with reduced motion)
    const wantFov = 66 + (this.reduced ? 0 : clamp((speed - 8) * 0.42, 0, 14) + this.punchFov + plunge * 3)
    this.punchFov *= Math.exp(-4 * dt)
    this.fov += (wantFov - this.fov) * damp(6, dt)
    const fov = tall(this.fov, this.camera.aspect)
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov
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
    if (player.state === 'wall' && !player.wall.up) wantRoll = player.wall.side * 0.13
    if (player.state === 'air') wantRoll = -(player.steerX ?? 0) * 0.07 * clamp(speed / 25, 0, 1) + Math.sin(this.clock * 1.3) * 0.05 * this.plunge
    this.roll += (wantRoll - this.roll) * damp(5, dt)

    this.forward(_fwd)
    this.flatRight(_right)
    const r = this.dist + 2
    const near = this.world.query ? this.world.query(pos.x - r, pos.z - r, pos.x + r, pos.z + r) : this.world.boxes
    // metres free from a point along a direction, keeping GAP clear of the wall
    const free = (from, dir, max) => {
      const hit = raycast(near, from, dir, max + GAP)
      return hit ? hit.t - GAP : max
    }
    // Start from his own head, which is never inside a wall, and only then step out: to the point the
    // camera follows, across to the shoulder, and back. Along a wall it changes shoulder by itself.
    _pivot.set(pos.x, pos.y + 1.55, pos.z)
    _step.subVectors(this.focus, _pivot)
    const lag = _step.length()
    if (lag > 1e-3) _pivot.addScaledVector(_step.divideScalar(lag), Math.max(0, free(_pivot, _step, lag)))
    const right = free(_pivot, _right, SHOULDER)
    const left = free(_pivot, _step.copy(_right).negate(), SHOULDER)
    const side = right > 0.45 || right >= left ? right : -left
    this.shoulder += (side - this.shoulder) * damp(7, dt)
    _pivot.addScaledVector(_right, clamp(this.shoulder, -left, right))

    // walls behind: pull in fast, ease back out slowly (no popping)
    _back.copy(_fwd).negate()
    const want = Math.max(0.05, free(_pivot, _back, this.dist))
    this.colDist += (want - this.colDist) * (want < this.colDist ? damp(30, dt) : damp(3.5, dt))
    const d = Math.min(this.colDist, want)
    // squeezed right up against him: look over his head instead of through it
    const lift = clamp(1.7 - d, 0, 1.2)
    if (lift > 0) _pivot.y += Math.max(0, free(_pivot, UP, lift))

    const cam = this.camera
    cam.position.copy(_pivot).addScaledVector(_back, d)
    if (this.reduced) this.shake = 0
    else if (this.plunge > 0.01) {
      const c = this.clock, a = 0.028 * this.plunge
      cam.position.addScaledVector(_right, (Math.sin(c * 31) + Math.sin(c * 47)) * a)
      cam.position.y += Math.sin(c * 39 + 1) * a
    }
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
